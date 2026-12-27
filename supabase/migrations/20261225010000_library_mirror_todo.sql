begin;
-- 자료실↔드라이브 맞추기가 자료·연결 줄을 통째로 읽지 않게 한다(요청 #4954 나가는 데이터 줄이기 07, 설계 docs/design/egress/plan.md 4.3절).
-- 지금: Edge 함수 workspace-drive가 맞출 때마다 연결 줄 전부와 파일 있는 자료 전부를 받은 뒤, 자리가 어긋난 0~몇 개만 쓰고 버린다.
--
-- 무엇: 읽기 함수 하나 public.app_library_mirror_todo. 서버가 드라이브에서 읽은 '지금 자리'를 받아 어긋난 자료만 돌려준다.
--  p_library    자료실 드라이브 폴더 id.
--  p_where      {드라이브 폴더 id: [그 안의 파일 id, …]} — 드라이브의 지금 자리.
--  p_pairs      {자료실 폴더 id: 짝 드라이브 폴더 id 또는 null} — 서버가 이번에 읽은 '보이는 폴더' 전부. 짝을 못 맞춘 폴더는 null.
--  p_gone_files 휴지통 폴더의 짝 안에 지금 든 파일 id.
--  답 {todo, live, asked, asked_gone}
--   todo  자리가 어긋난 자료 [{d 자료 id, f 파일 id, folder 자료실 폴더 id|null, moved_at}] (자료 id 차례).
--         판정은 supabase/functions/_shared/library-mirror.mjs 2단계와 같다: 연결 줄이 없으면 자료실 맨 위, 있으면 보이는 폴더의 짝이 가야 할 곳.
--         짝이 null이면 넣는다(서버가 대기로 센다). 보이지 않는 폴더(휴지통) 안 자료는 뺀다.
--   live  p_gone_files 가운데 살아 있는 자료의 파일 id(이것이 남은 폴더는 드라이브 휴지통으로 보내지 않는다).
--         연결 줄이 없거나, 폴더가 p_pairs에 있거나, 지금 이 순간 읽히는 폴더면 산 것으로 본다(그 사이 되살린 폴더의 자료를 지키는 쪽).
--   asked·asked_gone 받은 파일 수. 서버가 보낸 수와 다르면 그 답을 쓰지 않는다.
-- 빈 답은 '옮길 것도 지킬 것도 없음'으로 읽혀 폴더가 휴지통으로 갈 수 있다. 그래서 주인이 아니거나 인자가 틀리면 빈 답이 아니라 오류로 멈춘다.
-- 권한: SECURITY INVOKER·STABLE·search_path 빈칸. 로그인한 본인 권한(owner RLS·휴지통 숨김)으로만 읽는다. authenticated만 실행, PUBLIC·anon·service_role 없음.
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·표 권한·행 변경.
-- 짝: docs/20261225010000_library_mirror_todo.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261225010000')
     or (select count(*) from supabase_migrations.schema_migrations where version in ('20261124100000', '20261126150000', '20261211010000')) <> 3
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_library_mirror_todo')
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_documents'),
           to_regclass('public.app_library_folders'), to_regclass('public.app_library_folder_items'))) <> 3 then
    raise exception 'LIBRARY_MIRROR_TODO_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_library_mirror_todo(p_workspace uuid, p_library text, p_where jsonb, p_pairs jsonb, p_gone_files text[])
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
    raise exception using errcode = '42501', message = 'LIBRARY_MIRROR_FORBIDDEN';
  end if;
  if coalesce(p_library, '') = '' or p_gone_files is null
     or pg_catalog.jsonb_typeof(p_where) is distinct from 'object' or pg_catalog.jsonb_typeof(p_pairs) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'LIBRARY_MIRROR_BAD_INPUT';
  end if;

  with spots as (
    select f.file_id, w.key as spot
      from pg_catalog.jsonb_each(p_where) w
     cross join lateral pg_catalog.jsonb_array_elements_text(w.value) f(file_id)
  ), docs as (
    select d.id, d.file_id, i.folder_id, i.moved_at, i.document_id is null as loose
      from public.app_documents d
      left join public.app_library_folder_items i on i.document_id = d.id and i.workspace_id = p_workspace
     where d.workspace_id = p_workspace and d.file_id is not null
  ), todo as (
    select docs.id, docs.file_id, docs.folder_id, docs.moved_at
      from spots join docs on docs.file_id = spots.file_id
     where (docs.loose or p_pairs ? docs.folder_id::text)
       and (case when docs.loose then p_library else p_pairs ->> docs.folder_id::text end) is distinct from spots.spot
  ), live as (
    select distinct docs.file_id
      from docs
     where docs.file_id = any (p_gone_files)
       and (docs.loose or p_pairs ? docs.folder_id::text
            or exists (select 1 from public.app_library_folders v where v.id = docs.folder_id and v.workspace_id = p_workspace))
  )
  select pg_catalog.jsonb_build_object(
    'todo', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('d', t.id, 'f', t.file_id, 'folder', t.folder_id, 'moved_at', t.moved_at) order by t.id) from todo t), '[]'::jsonb),
    'live', coalesce((select pg_catalog.jsonb_agg(l.file_id order by l.file_id) from live l), '[]'::jsonb),
    'asked', (select pg_catalog.count(*) from spots),
    'asked_gone', pg_catalog.cardinality(p_gone_files))
    into v_out;
  return v_out;
end
$$;
revoke all on function public.app_library_mirror_todo(uuid, text, jsonb, jsonb, text[]) from public, anon, authenticated, service_role;
grant execute on function public.app_library_mirror_todo(uuid, text, jsonb, jsonb, text[]) to authenticated;

do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_library_mirror_todo(uuid,text,jsonb,jsonb,text[])')
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute')
        and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('service_role', oid, 'execute')) <> 1 then
    raise exception 'LIBRARY_MIRROR_TODO_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations(version, name, statements)
values ('20261225010000', 'library_mirror_todo', array['issue 4954 step 07: read-only function app_library_mirror_todo(uuid,text,jsonb,jsonb,text[]) returns only library documents whose Drive spot differs (SECURITY INVOKER, empty search_path, authenticated execute only); no table, column, index, policy, RLS, trigger, table grant or row change']);
commit;
