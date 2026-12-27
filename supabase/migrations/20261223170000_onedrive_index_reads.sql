begin;
-- 원드라이브 사진 색인을 서버 함수가 통째로 읽지 않게 한다(요청 #4954, 나가는 데이터 줄이기).
-- 지금: 사진 화면이 한 쪽(120장)·달별 장수·한 달을 물을 때마다 Edge 함수 onedrive-photos가 폴더 줄 전부와 사진 줄 1,000줄~전부를 받은 뒤 거의 다 버린다.
--
-- 무엇: 읽기 함수 다섯. 답은 Edge 함수가 지금 계산하는 것과 같다(시험 tests/auth-handoff/onedrive-index-reads-db.test.mjs).
--  1) app_onedrive_visible_folders(작업공간, 맨 위 폴더, 전체 보기): 맨 위에서 이어진 폴더와 보임 여부(handler.ts folderTree의 reach와 같은 규칙).
--     맨 위 자신·부모 없는 줄·휴지통 줄(role='trash')은 잇지 않는다. 깊이 64까지. 전체 보기가 아니면 맨 위는 늘 보이고 아래는 위가 보이고 자신이 켜졌을 때,
--     전체 보기면 폴더마다 제 스위치만(맨 위 줄이 없으면 안 보임).
--  2) app_onedrive_months: 보이는 폴더의 달별 장수. 3) app_onedrive_month_rows: 보이는 폴더의 한 달 줄.
--  4) app_onedrive_recent: 찍은 시각 내림차순(같으면 id 글자 차례 내림차순, collate ucs_basic = 글자 번호 차례, "C"와 같음)으로 앞 쪽 끝 다음 줄을 p_limit개.
--     p_folder를 주면 그 폴더가 나무 안에 있을 때만 그 폴더 바로 안 줄(꺼져 있어도).
--  5) app_onedrive_folder_counts: 폴더마다 바로 안 사진 장수(휴지통 표시와 상관없이, 지금 folders-tree와 같음).
-- 권한: SECURITY INVOKER·STABLE·search_path 빈칸. PUBLIC·anon·authenticated 실행권 회수, service_role만 실행(색인 표 권한과 같음, 표 권한은 그대로).
--   service_role은 RLS를 건너뛰므로 모든 함수가 p_workspace 줄만 본다(작업공간 id는 Edge 함수가 로그인 확인 뒤 넣는다).
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·표 권한·행 변경.
-- 짝: docs/20261223170000_onedrive_index_reads.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223170000')
     or (select count(*) from supabase_migrations.schema_migrations where version in ('20261028010000', '20261028220000', '20261030150000')) <> 3
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in
         ('app_onedrive_visible_folders', 'app_onedrive_months', 'app_onedrive_month_rows', 'app_onedrive_recent', 'app_onedrive_folder_counts'))
     or (select count(*) from pg_class where relrowsecurity
         and oid in (to_regclass('public.app_onedrive_folders'), to_regclass('public.app_onedrive_photos'))) <> 2
     or to_regclass('public.app_onedrive_photos_recent_idx') is null
     or to_regclass('public.app_onedrive_photos_day_idx') is null then
    raise exception 'ONEDRIVE_INDEX_READS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_onedrive_visible_folders(p_workspace uuid, p_top text, p_whole boolean)
returns table (folder_id text, visible boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  -- 폴더 줄은 부모가 하나뿐이고 맨 위 줄은 다시 잇지 않으므로 같은 폴더가 두 번 나오지 않는다. 서로 도는 줄은 맨 위에서 닿지 않는다.
  with recursive tree as (
    select p_top as id, 0 as depth,
           case when p_whole
                then coalesce((select t.enabled from public.app_onedrive_folders t where t.workspace_id = p_workspace and t.item_id = p_top), false)
                else true end as shown
    union all
    select f.item_id, tree.depth + 1, (p_whole or tree.shown) and f.enabled
      from tree
      join public.app_onedrive_folders f on f.workspace_id = p_workspace and f.parent_id = tree.id
     where tree.depth < 64 and f.item_id <> p_top and f.role is distinct from 'trash'
  )
  select tree.id, tree.shown from tree order by tree.id;
$$;

create function public.app_onedrive_months(p_workspace uuid, p_top text, p_whole boolean, p_filter text, p_photo_only boolean)
returns table (month text, photos integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_folders text[];
begin
  if p_workspace is null or p_top is null or p_whole is null or p_photo_only is null
     or p_filter is null or p_filter not in ('all', 'video', 'shot') then
    raise exception using errcode = '22023', message = 'ONEDRIVE_INDEX_BAD_INPUT';
  end if;
  v_folders := array(select v.folder_id from public.app_onedrive_visible_folders(p_workspace, p_top, p_whole) v where v.visible);
  return query
    select pg_catalog.to_char(d.taken_day, 'YYYY-MM'), pg_catalog.sum(d.n)::integer
      from (select p.taken_day, count(*) as n
              from public.app_onedrive_photos p
             where p.workspace_id = p_workspace and p.trashed_at is null and p.parent_id = any (v_folders)
               and (p_filter = 'all' or (p_filter = 'video' and p.kind = 'video') or (p_filter = 'shot' and p.screenshot))
               and (not p_photo_only or p.kind = 'photo')
             group by p.taken_day) d
     group by 1
     order by 1;
end
$$;

create function public.app_onedrive_month_rows(p_workspace uuid, p_top text, p_whole boolean, p_month date, p_filter text, p_photo_only boolean)
returns table (item_id text, parent_id text, name text, taken_at timestamptz, approx boolean, taken_day date, lat double precision, lon double precision,
  kind text, screenshot boolean)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_folders text[];
begin
  if p_workspace is null or p_top is null or p_whole is null or p_photo_only is null
     or p_month is null or p_month <> pg_catalog.date_trunc('month', p_month::timestamp)::date
     or p_filter is null or p_filter not in ('all', 'video', 'shot') then
    raise exception using errcode = '22023', message = 'ONEDRIVE_INDEX_BAD_INPUT';
  end if;
  v_folders := array(select v.folder_id from public.app_onedrive_visible_folders(p_workspace, p_top, p_whole) v where v.visible);
  return query
    select p.item_id, p.parent_id, p.name, p.taken_at, p.approx, p.taken_day, p.lat, p.lon, p.kind, p.screenshot
      from public.app_onedrive_photos p
     where p.workspace_id = p_workspace and p.trashed_at is null and p.parent_id = any (v_folders)
       and p.taken_day >= p_month and p.taken_day < (p_month + interval '1 month')::date
       and (p_filter = 'all' or (p_filter = 'video' and p.kind = 'video') or (p_filter = 'shot' and p.screenshot))
       and (not p_photo_only or p.kind = 'photo')
     order by p.item_id;
end
$$;

create function public.app_onedrive_recent(p_workspace uuid, p_top text, p_whole boolean, p_filter text, p_folder text,
  p_before_at timestamptz, p_before_id text, p_limit integer)
returns table (item_id text, parent_id text, name text, taken_at timestamptz, approx boolean, taken_day date, kind text, mime text, width integer,
  height integer, duration_ms bigint, screenshot boolean, size_bytes bigint, uploaded_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_folders text[];
begin
  if p_workspace is null or p_top is null or p_whole is null or p_filter is null or p_filter not in ('all', 'video', 'shot')
     or (p_before_at is null) <> (p_before_id is null) or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception using errcode = '22023', message = 'ONEDRIVE_INDEX_BAD_INPUT';
  end if;
  v_folders := array(select v.folder_id from public.app_onedrive_visible_folders(p_workspace, p_top, p_whole) v
                      where case when p_folder is null then v.visible else v.folder_id = p_folder end);
  return query
    select p.item_id, p.parent_id, p.name, p.taken_at, p.approx, p.taken_day, p.kind, p.mime, p.width, p.height, p.duration_ms, p.screenshot,
           p.size_bytes, p.uploaded_at
      from public.app_onedrive_photos p
     where p.workspace_id = p_workspace and p.trashed_at is null and p.parent_id = any (v_folders)
       and (p_filter = 'all' or (p_filter = 'video' and p.kind = 'video') or (p_filter = 'shot' and p.screenshot))
       -- (찍은 시각, id)가 앞 쪽 끝보다 뒤인 줄. 앞 조건은 최신순 색인이 바로 그 자리에서 시작하게 한다.
       and p.taken_at <= coalesce(p_before_at, 'infinity'::timestamptz)
       and (p.taken_at < coalesce(p_before_at, 'infinity'::timestamptz) or p.item_id collate ucs_basic < p_before_id collate ucs_basic)
     order by p.taken_at desc, p.item_id collate ucs_basic desc
     limit p_limit;
end
$$;

create function public.app_onedrive_folder_counts(p_workspace uuid)
returns table (parent_id text, photos integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.parent_id, count(*)::integer from public.app_onedrive_photos p where p.workspace_id = p_workspace group by p.parent_id order by p.parent_id;
$$;

revoke all on function public.app_onedrive_visible_folders(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.app_onedrive_months(uuid, text, boolean, text, boolean) from public, anon, authenticated;
revoke all on function public.app_onedrive_month_rows(uuid, text, boolean, date, text, boolean) from public, anon, authenticated;
revoke all on function public.app_onedrive_recent(uuid, text, boolean, text, text, timestamptz, text, integer) from public, anon, authenticated;
revoke all on function public.app_onedrive_folder_counts(uuid) from public, anon, authenticated;
grant execute on function public.app_onedrive_visible_folders(uuid, text, boolean) to service_role;
grant execute on function public.app_onedrive_months(uuid, text, boolean, text, boolean) to service_role;
grant execute on function public.app_onedrive_month_rows(uuid, text, boolean, date, text, boolean) to service_role;
grant execute on function public.app_onedrive_recent(uuid, text, boolean, text, text, timestamptz, text, integer) to service_role;
grant execute on function public.app_onedrive_folder_counts(uuid) to service_role;

-- 사후 확인: 다섯 함수 모두 INVOKER·STABLE·search_path 빈칸·service_role만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
        ('app_onedrive_visible_folders', 'app_onedrive_months', 'app_onedrive_month_rows', 'app_onedrive_recent', 'app_onedrive_folder_counts')
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('service_role', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('authenticated', oid, 'execute')
        and coalesce(proacl::text, '=X') !~ '(^|[{,])(anon|authenticated)?=') <> 5 then
    raise exception 'ONEDRIVE_INDEX_READS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223170000', 'onedrive_index_reads', array['OneDrive photo index egress (request 4954): five read functions public.app_onedrive_visible_folders, app_onedrive_months, app_onedrive_month_rows, app_onedrive_recent, app_onedrive_folder_counts. STABLE, SECURITY INVOKER, empty search_path, every read limited to p_workspace, execute for service_role only (no PUBLIC/anon/authenticated). No table, column, index, grant on tables, policy, RLS, trigger or row change.']);
commit;
