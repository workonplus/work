begin;
-- 자료실 드라이브 자동 등록이 부를 때마다 자료·노트 첨부·연결 줄을 통째로 읽지 않게 한다(요청 #4954 나가는 데이터 줄이기 11, 설계 docs/design/egress/11-drive-auto.md).
-- 지금: Edge 함수 library-files(drive-auto)가 자료실을 열 때·창으로 돌아올 때마다 자료 전부(옛 파일 기록 포함), 첨부 있는 노트 전부, 연결 줄 전부를 받은 뒤
--       드라이브에서 본 파일과 견주고 거의 다 버린다(새 파일은 보통 0개).
--
-- 무엇: 읽기 함수 둘. 서버가 드라이브에서 본 파일 id를 보내면 필요한 것만 돌려준다(따로 기억해 두는 상태 없음).
--  1) public.app_library_auto_known(p_workspace, p_file_ids) — service_role만 실행.
--     휴지통 자료·휴지통 노트까지 봐야 하므로(되살아날 수 있다) 지금 Edge 함수가 서비스 역할로 읽는 그 두 표를 같은 역할로 읽는다. 그 작업공간 줄만.
--     답 {fresh, noted, asked}
--      fresh  p_file_ids 가운데 등록된 적 없는 것: 어느 자료의 지금 파일(file_id)도, 옛 파일 기록(previous_files[].file_id)도 아닌 것.
--      noted  p_file_ids 가운데 노트 첨부(attachments[].drive_file_id)로 쓰이는 것.
--      asked  받은 파일 수. 서버가 보낸 수와 다르면 그 답을 쓰지 않는다.
--  2) public.app_library_auto_spots(p_workspace, p_spots, p_pairs) — authenticated만 실행(로그인한 본인 권한: owner RLS·휴지통 숨김 그대로).
--     p_spots {파일 id: 드라이브 부모 폴더 id 또는 null(부모가 하나가 아님)} · p_pairs {보이는 자료실 폴더 id: 짝 드라이브 폴더 id 또는 null}
--     답 {rows, loose, filled, asked}
--      rows   p_spots 파일로 등록된 자료 가운데 연결 줄이 있고 자리가 '이미 같음'이 아닌 것 [{d 자료 id, f 파일 id, folder 자료실 폴더 id, moved_at}] (자료 id 차례).
--             '이미 같음' = 그 폴더가 p_pairs에 있고, 부모가 하나이고, 그 폴더의 짝이 그 부모(supabase/functions/_shared/library-mirror.mjs followTarget의 same과 같은 판정).
--             그 밖의 판정(휴지통 폴더·맨 위·짝 없음·옮긴 시각)은 서버가 지금 코드 그대로 한다.
--      loose  p_spots 파일로 등록된 자료 가운데 연결 줄이 없는 것의 파일 id(자료 id 차례, 자료마다 하나).
--      filled 자료가 하나라도 든 자료실 폴더 id — p_spots가 비었을 때만(서버가 드라이브를 읽기 전에 한 번 묻는다). 아니면 빈 목록.
--      asked  받은 파일 수.
-- 빈 답은 '모두 등록된 적 없음'이나 '옮길 것 없음'으로 읽힐 수 있다. 그래서 주인이 아니거나 인자가 틀리면 빈 답이 아니라 오류로 멈춘다.
-- 권한: 둘 다 SECURITY INVOKER·STABLE·search_path 빈칸. PUBLIC·anon 실행권 없음. 표 권한·정책은 바꾸지 않는다(서비스 역할에 자료실 폴더 표 권한을 주지 않는다).
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·표 권한·행 변경.
-- 짝: docs/20261227020000_library_auto_asks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227020000')
     or (select count(*) from supabase_migrations.schema_migrations where version in ('20261024030000', '20261126150000', '20261225010000')) <> 3
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_library_auto_known', 'app_library_auto_spots'))
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_documents'),
           to_regclass('public.app_notes'), to_regclass('public.app_library_folder_items'))) <> 3 then
    raise exception 'LIBRARY_AUTO_ASKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_library_auto_known(p_workspace uuid, p_file_ids text[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if p_workspace is null or p_file_ids is null or pg_catalog.array_position(p_file_ids, null) is not null then
    raise exception using errcode = '22023', message = 'LIBRARY_AUTO_BAD_INPUT';
  end if;

  with asked as (
    select distinct a.file_id from pg_catalog.unnest(p_file_ids) a(file_id)
  ), cur as (
    select distinct d.file_id
      from public.app_documents d
     where d.workspace_id = p_workspace and d.file_id = any (p_file_ids)
  ), prev as (
    select distinct p.value ->> 'file_id' as file_id
      from public.app_documents d
     cross join lateral pg_catalog.jsonb_array_elements(
       case when pg_catalog.jsonb_typeof(d.previous_files) = 'array' then d.previous_files else '[]'::jsonb end) p
     where d.workspace_id = p_workspace and (p.value ->> 'file_id') = any (p_file_ids)
  ), noted as (
    select distinct a.value ->> 'drive_file_id' as file_id
      from public.app_notes n
     cross join lateral pg_catalog.jsonb_array_elements(
       case when pg_catalog.jsonb_typeof(n.attachments) = 'array' then n.attachments else '[]'::jsonb end) a
     where n.workspace_id = p_workspace and (a.value ->> 'drive_file_id') = any (p_file_ids)
  )
  select pg_catalog.jsonb_build_object(
    'fresh', coalesce((select pg_catalog.jsonb_agg(a.file_id order by a.file_id) from asked a
                        where not exists (select 1 from cur c where c.file_id = a.file_id)
                          and not exists (select 1 from prev p where p.file_id = a.file_id)), '[]'::jsonb),
    'noted', coalesce((select pg_catalog.jsonb_agg(n.file_id order by n.file_id) from noted n), '[]'::jsonb),
    'asked', pg_catalog.cardinality(p_file_ids))
    into v_out;
  return v_out;
end
$$;
revoke all on function public.app_library_auto_known(uuid, text[]) from public, anon, authenticated;
grant execute on function public.app_library_auto_known(uuid, text[]) to service_role;

create function public.app_library_auto_spots(p_workspace uuid, p_spots jsonb, p_pairs jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if p_workspace is null or not private.app_is_workspace_owner(p_workspace) then
    raise exception using errcode = '42501', message = 'LIBRARY_AUTO_FORBIDDEN';
  end if;
  if pg_catalog.jsonb_typeof(p_spots) is distinct from 'object' or pg_catalog.jsonb_typeof(p_pairs) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'LIBRARY_AUTO_BAD_INPUT';
  end if;

  with spots as (
    select s.key as file_id, case when pg_catalog.jsonb_typeof(s.value) = 'string' then s.value #>> '{}' end as spot
      from pg_catalog.jsonb_each(p_spots) s
  ), docs as (
    select d.id, d.file_id, i.folder_id, i.moved_at, spots.spot
      from spots
      join public.app_documents d on d.workspace_id = p_workspace and d.file_id = spots.file_id
      left join public.app_library_folder_items i on i.document_id = d.id and i.workspace_id = p_workspace
  )
  select pg_catalog.jsonb_build_object(
    'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('d', t.id, 'f', t.file_id, 'folder', t.folder_id, 'moved_at', t.moved_at) order by t.id)
                        from docs t
                       where t.folder_id is not null
                         and not (p_pairs ? t.folder_id::text and t.spot is not null and coalesce((p_pairs ->> t.folder_id::text) = t.spot, false))), '[]'::jsonb),
    'loose', coalesce((select pg_catalog.jsonb_agg(t.file_id order by t.id) from docs t where t.folder_id is null), '[]'::jsonb),
    'filled', case when p_spots = '{}'::jsonb
                then coalesce((select pg_catalog.jsonb_agg(f.folder_id order by f.folder_id)
                                 from (select distinct i.folder_id from public.app_library_folder_items i where i.workspace_id = p_workspace) f), '[]'::jsonb)
                else '[]'::jsonb end,
    'asked', (select pg_catalog.count(*) from spots))
    into v_out;
  return v_out;
end
$$;
revoke all on function public.app_library_auto_spots(uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_library_auto_spots(uuid, jsonb, jsonb) to authenticated;

do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_library_auto_known(uuid,text[])')
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('service_role', oid, 'execute')
        and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute')) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_library_auto_spots(uuid,jsonb,jsonb)')
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute')
        and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('service_role', oid, 'execute')) <> 1 then
    raise exception 'LIBRARY_AUTO_ASKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations(version, name, statements)
values ('20261227020000', 'library_auto_asks', array['issue 4954 step 11: read-only functions app_library_auto_known(uuid,text[]) (service_role execute only) and app_library_auto_spots(uuid,jsonb,jsonb) (authenticated execute only) so library drive auto-register asks only about files seen in Drive (SECURITY INVOKER, STABLE, empty search_path); no table, column, index, policy, RLS, trigger, table grant or row change']);
commit;
