begin;
-- 사진 장소별 보기(세계 지도, 이슈 #5455, 설계 docs/design/photo-more-features.md 4절 P6a): 장소 이름을 한 번 구해 두는 표와, 지도에 올릴 원드라이브 사진 위치를 읽는 함수.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20261223170000_onedrive_index_reads 뒤(보이는 폴더 계산 함수를 그대로 쓴다). Edge 함수 photo-places와 화면보다 먼저.
-- 무엇:
--  1) app_photo_place_names: 작업공간·칸(지오해시 7글자, 약 150m)마다 자동 이름(auto_name)·받은 때(fetched_at)·내가 바꾼 이름(custom_name). 좌표·사진 번호·사진 이름은 두지 않는다.
--  2) app_photo_place_usage: 작업공간·서울 날짜마다 이름을 물은 칸 수(하루 상한 200을 서버가 센다).
--  3) app_photo_place_names_read(): 내 이름 목록 + 오늘 남은 칸 수. 받은 지 30일이 지난 자동 이름은 여기서 지운다(바꾼 이름은 사용자 자료라 남긴다).
--  4) app_photo_place_names_take(칸들): 아직 이름이 없는 칸만 골라 오늘 몫에서 먼저 뺀다(한 번 20칸·하루 200칸). 지도 서비스를 부르기 전에 Edge가 부른다.
--  5) app_photo_place_names_put(이름들): 받은 자동 이름을 넣는다. 6) app_photo_place_rename(칸, 이름): 내가 바꾼 이름(빈 값 = 자동 이름으로).
--  7) app_photo_place_points(위치 없는 것도, 다음 자리, 개수): 켠 폴더의 원드라이브 사진 중 위치 있는 줄. 지금 onedrive-photos가 달마다 주인에게 주는 값과 같은 것을 한 번에 읽는다.
-- 권한(보안 규칙 3절): 새 표 둘은 RLS 켬·정책 하나씩(authenticated, 읽기 = 주인, 질의마다 한 번만 확인). 쓰기 권한은 아무 API 역할에도 없다(쓰는 길은 함수뿐).
--   함수는 SECURITY DEFINER·search_path ''·authenticated만 실행(anon·PUBLIC·service_role 없음). 작업공간은 인자로 받지 않고 auth.uid()의 주인 줄 하나로만 정하고,
--   운영자 기능 키 full_app이 없으면 PHOTO_PLACES_OFF(42501)로 거절한다. 있는 표의 권한·정책·칸·행은 그대로다.
-- 안 하는 것: 있는 줄 고치기·지우기, 있는 표 권한 넓히기, 공유 경로, rtw_* 객체.
-- 짝: docs/20270125000000_photo_place_names.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270125000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261223170000' and name = 'onedrive_index_reads') <> 1
     or to_regclass('public.app_photo_place_names') is not null
     or to_regclass('public.app_photo_place_usage') is not null
     or exists (select 1 from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and proname like 'app\_photo\_place%')
     or to_regprocedure('public.app_onedrive_visible_folders(uuid,text,boolean)') is null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_onedrive_connections'), to_regclass('public.app_onedrive_folders'), to_regclass('public.app_onedrive_photos'))) <> 3 then
    raise exception 'PHOTO_PLACE_NAMES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_photo_place_names (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  cell text not null,
  auto_name text,
  fetched_at timestamptz,
  custom_name text,
  updated_at timestamptz not null default now(),
  constraint app_photo_place_names_pkey primary key (workspace_id, cell),
  constraint app_photo_place_names_cell_check check (cell ~ '^[0-9b-hjkmnp-z]{7}$'),
  constraint app_photo_place_names_auto_check check ((auto_name is null) = (fetched_at is null) and char_length(auto_name) <= 80),
  constraint app_photo_place_names_custom_check check (char_length(custom_name) between 1 and 60),
  constraint app_photo_place_names_some_check check (auto_name is not null or custom_name is not null)
);
create table public.app_photo_place_usage (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  day date not null,
  cells integer not null,
  constraint app_photo_place_usage_pkey primary key (workspace_id, day),
  constraint app_photo_place_usage_cells_check check (cells between 0 and 200)
);
alter table public.app_photo_place_names enable row level security;
alter table public.app_photo_place_usage enable row level security;
revoke all on table public.app_photo_place_names, public.app_photo_place_usage from public, anon, authenticated, service_role;
grant select on table public.app_photo_place_names to authenticated;
grant select on table public.app_photo_place_usage to authenticated;
create policy photo_place_names_owner_select on public.app_photo_place_names for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
create policy photo_place_usage_owner_select on public.app_photo_place_usage for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));

-- 부른 사람이 주인인 작업공간 하나(운영자 기능 full_app이 켜진 곳). 없거나 둘 이상이면 거절. 화면이 보낸 작업공간 값은 받지 않는다.
create function private.app_photo_place_workspace() returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws uuid[];
begin
  v_ws := array(select w from private.app_my_owner_workspaces() w limit 2);
  if auth.uid() is null or pg_catalog.cardinality(v_ws) <> 1 or not private.app_workspace_has_feature(v_ws[1], 'full_app') then
    raise exception 'PHOTO_PLACES_OFF' using errcode = '42501';
  end if;
  return v_ws[1];
end
$$;
revoke all on function private.app_photo_place_workspace() from public, anon, authenticated, service_role;

-- 답: {names: [[칸, 자동 이름, 바꾼 이름]…], left: 오늘 더 물을 수 있는 칸 수}. 자동 이름 '' = 물었지만 이름이 없는 곳(다시 묻지 않음), null = 아직 안 물음.
create function public.app_photo_place_names_read() returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
begin
  delete from public.app_photo_place_names n
   where n.workspace_id = v_ws and n.custom_name is null and n.fetched_at < pg_catalog.now() - interval '30 days';
  update public.app_photo_place_names n set auto_name = null, fetched_at = null, updated_at = pg_catalog.now()
   where n.workspace_id = v_ws and n.custom_name is not null and n.fetched_at < pg_catalog.now() - interval '30 days';
  return pg_catalog.jsonb_build_object(
    'names', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.cell, n.auto_name, n.custom_name) order by n.cell), '[]'::jsonb)
                from public.app_photo_place_names n where n.workspace_id = v_ws),
    'left', 200 - coalesce((select u.cells from public.app_photo_place_usage u
                where u.workspace_id = v_ws and u.day = (pg_catalog.now() at time zone 'Asia/Seoul')::date), 0));
end
$$;

-- 답: {cells: [물어도 되는 칸…], left: 남은 칸 수}. 셈은 묻기 전에 올린다(지도 서비스가 실패해도 센다 — 요금 쪽도 그렇게 셀 수 있어서).
create function public.app_photo_place_names_take(p_cells text[]) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_day constant integer := 200;
  c_once constant integer := 20;
  v_ws uuid := private.app_photo_place_workspace();
  v_day date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_used integer;
  v_cells text[];
begin
  if p_cells is null or pg_catalog.cardinality(p_cells) < 1 or pg_catalog.cardinality(p_cells) > c_once
     or pg_catalog.array_ndims(p_cells) <> 1
     or exists (select 1 from pg_catalog.unnest(p_cells) c where c is null or c !~ '^[0-9b-hjkmnp-z]{7}$') then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  delete from public.app_photo_place_usage u where u.workspace_id = v_ws and u.day < v_day - 7;
  insert into public.app_photo_place_usage (workspace_id, day, cells) values (v_ws, v_day, 0) on conflict (workspace_id, day) do nothing;
  -- 이 줄을 잠가 두 창이 함께 물어도 하루 몫을 넘지 않는다.
  select u.cells into v_used from public.app_photo_place_usage u where u.workspace_id = v_ws and u.day = v_day for update;
  v_cells := array(
    select x.c from (select c, pg_catalog.min(o) as o from pg_catalog.unnest(p_cells) with ordinality t(c, o) group by c) x
     where not exists (select 1 from public.app_photo_place_names n where n.workspace_id = v_ws and n.cell = x.c
                         and n.fetched_at >= pg_catalog.now() - interval '30 days')
     order by x.o limit greatest(c_day - v_used, 0));
  update public.app_photo_place_usage u set cells = v_used + pg_catalog.cardinality(v_cells) where u.workspace_id = v_ws and u.day = v_day;
  return pg_catalog.jsonb_build_object('cells', pg_catalog.to_jsonb(v_cells), 'left', c_day - v_used - pg_catalog.cardinality(v_cells));
end
$$;

-- p_names: [[칸, 이름]…] 20개까지. 이름 '' = 이름 없는 곳. 답 = 넣은 줄 수.
create function public.app_photo_place_names_put(p_names jsonb) returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
  v_n integer;
begin
  if p_names is null or pg_catalog.jsonb_typeof(p_names) <> 'array' then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_names) > 20
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_names) e
                 where pg_catalog.jsonb_typeof(e) <> 'array' or pg_catalog.jsonb_typeof(e -> 0) is distinct from 'string' or pg_catalog.jsonb_typeof(e -> 1) is distinct from 'string'
                    or (e ->> 0) !~ '^[0-9b-hjkmnp-z]{7}$' or pg_catalog.char_length(e ->> 1) > 80) then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  insert into public.app_photo_place_names as n (workspace_id, cell, auto_name, fetched_at)
  select distinct on (e ->> 0) v_ws, e ->> 0, pg_catalog.btrim(e ->> 1), pg_catalog.now() from pg_catalog.jsonb_array_elements(p_names) e order by e ->> 0
  on conflict (workspace_id, cell) do update set auto_name = excluded.auto_name, fetched_at = excluded.fetched_at, updated_at = pg_catalog.now()
    where n.workspace_id = v_ws;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- 이름 바꾸기. 빈 값·null = 바꾼 이름을 지우고 자동 이름으로 돌아간다. 답 = 지금 바꾼 이름(없으면 null).
create function public.app_photo_place_rename(p_cell text, p_name text) returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
  v_name text := nullif(pg_catalog.btrim(p_name), '');
begin
  if p_cell is null or p_cell !~ '^[0-9b-hjkmnp-z]{7}$' or pg_catalog.char_length(v_name) > 60 or v_name ~ '[[:cntrl:]]' then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  if v_name is null then
    delete from public.app_photo_place_names n where n.workspace_id = v_ws and n.cell = p_cell and n.auto_name is null;
    update public.app_photo_place_names n set custom_name = null, updated_at = pg_catalog.now() where n.workspace_id = v_ws and n.cell = p_cell;
    return null;
  end if;
  insert into public.app_photo_place_names as n (workspace_id, cell, custom_name) values (v_ws, p_cell, v_name)
  on conflict (workspace_id, cell) do update set custom_name = excluded.custom_name, updated_at = pg_catalog.now()
    where n.workspace_id = v_ws;
  return v_name;
end
$$;

-- 지도에 올릴 원드라이브 사진(동영상·휴지통 빼고, 켠 폴더만). 답: {on, none: 위치 없는 장수(첫 쪽만), next: 다음 자리(없으면 null),
--   rows: [[사진 번호, 이름, 찍은 때(ms), 서울 날짜, 위도, 경도, 크기, 가로, 세로, 어림]…]}. p_all = 위치 없는 줄도(위도·경도 null — 폰 사진과 같은 사진을 한 장으로 세는 데 씀).
create function public.app_photo_place_points(p_all boolean, p_after text, p_limit integer) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
  v_top text;
  v_whole boolean;
  v_folders text[];
  v_none integer;
  v_out jsonb;
begin
  if p_all is null or p_limit is null or p_limit < 1 or p_limit > 5000 or pg_catalog.char_length(p_after) > 200 then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  select c.folder_id, c.folder_path = '/drive/root:' into v_top, v_whole from public.app_onedrive_connections c where c.workspace_id = v_ws;
  if v_top is null then
    return pg_catalog.jsonb_build_object('on', false, 'none', 0, 'next', null, 'rows', '[]'::jsonb);
  end if;
  v_folders := array(select v.folder_id from public.app_onedrive_visible_folders(v_ws, v_top, v_whole) v where v.visible);
  if p_after is null then
    select pg_catalog.count(*)::integer into v_none from public.app_onedrive_photos p
     where p.workspace_id = v_ws and p.kind = 'photo' and p.trashed_at is null and p.parent_id = any (v_folders)
       and (p.lat is null or p.lon is null or (p.lat = 0 and p.lon = 0));
  end if;
  with page as (
    select p.item_id, p.name, p.taken_at, p.taken_day, p.size_bytes, p.width, p.height, p.approx,
           case when p.lat = 0 and p.lon = 0 then null else pg_catalog.round(p.lat::numeric, 5) end as lat,
           case when p.lat = 0 and p.lon = 0 then null else pg_catalog.round(p.lon::numeric, 5) end as lon
      from public.app_onedrive_photos p
     where p.workspace_id = v_ws and p.kind = 'photo' and p.trashed_at is null and p.parent_id = any (v_folders)
       and (p_after is null or p.item_id > p_after)
       and (p_all or (p.lat is not null and p.lon is not null and not (p.lat = 0 and p.lon = 0)))
     order by p.item_id
     limit p_limit
  )
  select pg_catalog.jsonb_build_object('on', true, 'none', v_none,
    'next', case when pg_catalog.count(*) = p_limit then pg_catalog.max(g.item_id) end,
    'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(g.item_id, g.name, (extract(epoch from g.taken_at) * 1000)::bigint, g.taken_day,
      case when g.lon is null then null else g.lat end, case when g.lat is null then null else g.lon end, g.size_bytes, g.width, g.height, g.approx) order by g.item_id), '[]'::jsonb))
    into v_out from page g;
  return v_out;
end
$$;

revoke all on function public.app_photo_place_names_read() from public, anon, authenticated, service_role;
revoke all on function public.app_photo_place_names_take(text[]) from public, anon, authenticated, service_role;
revoke all on function public.app_photo_place_names_put(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.app_photo_place_rename(text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_photo_place_points(boolean, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_place_names_read() to authenticated;
grant execute on function public.app_photo_place_names_take(text[]) to authenticated;
grant execute on function public.app_photo_place_names_put(jsonb) to authenticated;
grant execute on function public.app_photo_place_rename(text, text) to authenticated;
grant execute on function public.app_photo_place_points(boolean, text, integer) to authenticated;

-- 사후 확인: 새 표 둘 RLS·정책·권한, 함수 여섯의 모양과 실행 권한. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class where relrowsecurity and oid in ('public.app_photo_place_names'::regclass, 'public.app_photo_place_usage'::regclass)) <> 2
     or (select count(*) from pg_policy where polrelid in ('public.app_photo_place_names'::regclass, 'public.app_photo_place_usage'::regclass)
         and polcmd = 'r' and polroles = array['authenticated'::regrole::oid] and pg_get_expr(polqual, polrelid) ~ 'app_my_owner_workspaces') <> 2
     or exists (select 1 from unnest(array['public.app_photo_place_names', 'public.app_photo_place_usage']) t(n)
         where has_table_privilege('anon', t.n, 'select,insert,update,delete,truncate,references,trigger')
            or has_table_privilege('service_role', t.n, 'select,insert,update,delete,truncate,references,trigger')
            or has_table_privilege('authenticated', t.n, 'insert,update,delete,truncate,references,trigger')
            or not has_table_privilege('authenticated', t.n, 'select'))
     or (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'app\_photo\_place%' and prosecdef and proconfig = array['search_path=""']
         and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('service_role', oid, 'execute')) <> 5
     or (select count(*) from pg_proc where oid = 'private.app_photo_place_workspace()'::regprocedure and prosecdef and proconfig = array['search_path=""']
         and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) <> 1 then
    raise exception 'PHOTO_PLACE_NAMES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270125000000', 'photo_place_names', array['Photo places on a map (issue 5455): new owner-only tables public.app_photo_place_names (150 m cell name cache, 30 day limit on fetched names) and public.app_photo_place_usage (daily count), functions app_photo_place_names_read/take/put, app_photo_place_rename, app_photo_place_points and private.app_photo_place_workspace; SECURITY DEFINER, empty search_path, authenticated only, full_app feature required; no existing table, grant, policy or row changed']);
commit;
