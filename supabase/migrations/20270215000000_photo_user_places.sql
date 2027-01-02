begin;
-- 위치 없는 사진에 내가 위치 넣기 1단계(DB, 이슈 5619, 설계 docs/design/photo-location.md 4·5절): 넣은 위치를 두는 표와 쓰는 길 셋, 지도 읽기에 합치기.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20270125000000_photo_place_names 뒤. 화면(2단계)·PC 도우미(3단계)보다 먼저. 지금 화면은 줄 앞 열 칸만 읽으므로 이 DB만 먼저 들어가도 그대로 돈다.
-- 무엇:
--  1) app_photo_user_places: 원드라이브 사진 번호마다 내가 넣은 위치 한 줄과 '원본에 적기' 상태. 위도·경도가 빈 줄 = 지우는 중.
--     base = 넣을 때 색인에 있던 원본 위치, file = PC에 마지막으로 내준 위치. 원본 색인이 이 값들과 같으면 아직 옛 값이 보이는 것이고, 어느 것과도 다르면 밖에서 고친 것이라 원본이 앞선다.
--  2) app_photo_user_places_put(줄들): 넣기·바꾸기·지우기, 한 번 1,000줄. 답 = 넣기 전 값(그대로 되넣으면 되돌리기).
--  3) app_photo_user_places_todo(기기, 개수): PC 도우미가 할 일을 받는다(20줄까지, 10분 동안 그 기기 것).
--  4) app_photo_user_places_report(기기, 줄들): 원본에 적은 결과. rev나 기기가 다르면 버린다.
--  5) app_photo_place_points: 같은 서명으로 바꿔 넣은 위치를 합치고, 줄 끝에 '내가 넣음'(열한째 칸)을 더한다. 위치 없는 장수도 같은 기준.
-- 권한(보안 규칙 3절): 새 표는 RLS 켬·정책 하나(authenticated, 읽기 = 주인). 쓰기 권한은 아무 API 역할에도 없다. 쓰는 함수는 SECURITY DEFINER·search_path ''·authenticated만.
--   작업공간은 인자로 받지 않고 있는 문지기 private.app_photo_place_workspace()(auth.uid()의 주인 줄 + full_app)로만 정한다.
-- 안 하는 것: 사진 색인 줄 고치기, 있는 표의 권한·정책·칸·행 바꾸기, 공유 경로, rtw_* 객체.
-- 짝: docs/20270215000000_photo_user_places.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270215000000')
     or not ((select count(*) from supabase_migrations.schema_migrations where version='20270125000000' and name='photo_place_names')=1)
     or not (to_regclass('public.app_photo_user_places') is null and not exists(select 1 from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and (proname like 'app\_photo\_user\_places%' or proname='app_photo_place_ours')))
     or not (exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.app_photo_place_workspace()') and p.prosecdef and p.prosrc ~ 'full_app' and not has_function_privilege('authenticated',p.oid,'execute')) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset))
     or not ((select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_onedrive_connections'),to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos')))=3 and not has_table_privilege('authenticated','public.app_onedrive_photos','select') and not has_table_privilege('anon','public.app_onedrive_photos','select') and (select count(*) from pg_attribute where attrelid=to_regclass('public.app_onedrive_photos') and not attisdropped and attname in ('kind','trashed_at','lat','lon','approx','size_bytes','sha1'))=7)
     or not ((select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_place_points(boolean,text,integer)') and p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='e0d3cd338998dfe0e5bfdb2ce77bca13' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))=1) then
    raise exception 'PHOTO_USER_PLACES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 사진 색인을 다시 만들어도 넣은 값이 남도록 색인 표에 외래 키를 걸지 않는다.
create table public.app_photo_user_places (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  item_id text not null,
  lat double precision,
  lon double precision,
  base_lat double precision,
  base_lon double precision,
  file_lat double precision,
  file_lon double precision,
  rev uuid not null default gen_random_uuid(),
  file_state text not null default 'wait',
  file_why text,
  taken_by uuid,
  taken_until timestamptz,
  updated_at timestamptz not null default now(),
  constraint app_photo_user_places_pkey primary key (workspace_id, item_id),
  constraint app_photo_user_places_id_check check (item_id ~ '^[A-Za-z0-9!_.-]{1,200}$'),
  constraint app_photo_user_places_place_check check ((lat is null) = (lon is null) and ((lat between -90 and 90 and lon between -180 and 180 and not (lat = 0 and lon = 0)) or lat is null)),
  constraint app_photo_user_places_base_check check ((base_lat is null) = (base_lon is null) and ((base_lat between -90 and 90 and base_lon between -180 and 180 and not (base_lat = 0 and base_lon = 0)) or base_lat is null)),
  constraint app_photo_user_places_file_check check ((file_lat is null) = (file_lon is null) and ((file_lat between -90 and 90 and file_lon between -180 and 180 and not (file_lat = 0 and file_lon = 0)) or file_lat is null)),
  constraint app_photo_user_places_clear_check check (lat is not null or file_lat is not null),
  constraint app_photo_user_places_state_check check (file_state in ('wait', 'done', 'fail') and (file_state = 'fail') = (file_why is not null)
    and (file_why is null or file_why in ('not_jpeg', 'no_exif', 'xmp_location', 'too_big', 'no_file', 'changed', 'check_failed', 'write_failed'))),
  constraint app_photo_user_places_taken_check check ((taken_by is null) = (taken_until is null) and (taken_by is null or file_state = 'wait'))
);
alter table public.app_photo_user_places enable row level security;
revoke all on table public.app_photo_user_places from public, anon, authenticated, service_role;
grant select on table public.app_photo_user_places to authenticated;
create policy photo_user_places_owner_select on public.app_photo_user_places for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));

-- 색인의 원본 위치(o)가 내가 넣은 줄과 이어져 있나: 위치가 없거나, 넣은 값·넣을 때 있던 값(base)·PC에 내준 값(file) 가운데 하나와 같다(약 10m 안).
-- 아니오 = 밖에서 원본 위치를 고쳤다 → 원본이 앞선다. 한 곳에만 두고 읽기·넣기·할 일이 함께 쓴다(definer 함수 안에서만 불리고, 질의에 펼쳐지도록 설정을 걸지 않는다).
create function private.app_photo_place_ours(o_lat double precision, o_lon double precision, lat double precision, lon double precision,
  base_lat double precision, base_lon double precision, file_lat double precision, file_lon double precision) returns boolean
language sql
immutable
security invoker
as $$
  select o_lat is null or o_lon is null or (o_lat = 0 and o_lon = 0)
      or coalesce(abs(o_lat - lat) <= 0.0001 and abs(o_lon - lon) <= 0.0001, false)
      or coalesce(abs(o_lat - base_lat) <= 0.0001 and abs(o_lon - base_lon) <= 0.0001, false)
      or coalesce(abs(o_lat - file_lat) <= 0.0001 and abs(o_lon - file_lon) <= 0.0001, false)
$$;

-- p_rows: [[사진 번호, 위도|null, 경도|null]…] 1~1,000줄(같은 번호 두 번 안 됨). null = 지우기. 답: 같은 순서의 [[번호, 넣기 전 위도|null, 경도|null]…].
-- 한 줄이라도 틀리면 전부 취소: 모양·범위·(0,0) = PHOTO_PLACES_BAD_INPUT, 내 색인에 없는 사진·원본 위치가 있는 사진 = PHOTO_PLACES_NOT_ELIGIBLE.
-- 값이 그대로면 아무것도 안 바꾼다. 단 '못 적음' 줄은 같은 값을 다시 넣으면 할 일로 돌아간다([다시 하기]).
create function public.app_photo_user_places_put(p_rows jsonb) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
  v_ids text[];
  v_lat double precision[];
  v_lon double precision[];
  v_clear text[];
  v_before jsonb;
  v_ok boolean;
begin
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_rows) not between 1 and 1000
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_rows) e where case
          when pg_catalog.jsonb_typeof(e) <> 'array' then true
          when pg_catalog.jsonb_array_length(e) <> 3 or pg_catalog.jsonb_typeof(e -> 0) <> 'string' then true
          when (e ->> 0) !~ '^[A-Za-z0-9!_.-]{1,200}$' then true
          when pg_catalog.jsonb_typeof(e -> 1) = 'null' and pg_catalog.jsonb_typeof(e -> 2) = 'null' then false
          when pg_catalog.jsonb_typeof(e -> 1) <> 'number' or pg_catalog.jsonb_typeof(e -> 2) <> 'number' then true
          else pg_catalog.abs((e ->> 1)::numeric) > 90 or pg_catalog.abs((e ->> 2)::numeric) > 180
            or (pg_catalog.round((e ->> 1)::numeric, 5) = 0 and pg_catalog.round((e ->> 2)::numeric, 5) = 0) end) then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  select pg_catalog.array_agg(e ->> 0 order by o), pg_catalog.array_agg(pg_catalog.round((e ->> 1)::numeric, 5)::double precision order by o),
         pg_catalog.array_agg(pg_catalog.round((e ->> 2)::numeric, 5)::double precision order by o)
    into v_ids, v_lat, v_lon from pg_catalog.jsonb_array_elements(p_rows) with ordinality t(e, o);
  if (select pg_catalog.count(distinct i) from unnest(v_ids) i) <> pg_catalog.cardinality(v_ids) then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  -- 넣기·할 일 받기·결과 알리기는 한 작업공간에서 하나씩 돈다(넣기 전 값과 rev가 엇갈리지 않게).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_photo_user_places:' || v_ws::text, 0));
  -- 받는 것: 색인에 있는 사진이고 원본 위치가 없거나 그 위치가 내가 넣은 줄에서 온 것. 색인에서 빠졌거나 휴지통인 사진은 있는 줄을 지우는 것만.
  -- 넣은 줄과는 full join으로 잇는다: 늘 해시·정렬로만 이어지므로, 표가 비었을 때 굳은 실행 계획이 남아도 1,000줄 × 전체 줄로 느려지지 않는다.
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(x.id, u.lat, u.lon) order by x.o),
         pg_catalog.bool_and(case when x.p_id is null then x.lat is null and u.item_id is not null else private.app_photo_place_ours(x.o_lat, x.o_lon, u.lat, u.lon, u.base_lat, u.base_lon, u.file_lat, u.file_lon) end)
    into v_before, v_ok
    from (select i.id, i.lat, i.o, p.item_id as p_id, p.lat as o_lat, p.lon as o_lon from unnest(v_ids, v_lat) with ordinality i(id, lat, o)
            left join public.app_onedrive_photos p on p.workspace_id = v_ws and p.item_id = i.id and p.kind = 'photo' and p.trashed_at is null) x
    full join (select h.* from public.app_photo_user_places h where h.workspace_id = v_ws and h.item_id = any (v_ids)) u on u.item_id = x.id;
  if v_ok is not true then
    raise exception 'PHOTO_PLACES_NOT_ELIGIBLE' using errcode = '22023';
  end if;
  -- 지우기: 아직 PC에 내준 적 없으면 줄째 없앤다. 내준 적 있으면 아래에서 '지우는 중'(위도·경도 빈 값)으로 남겨 원본에서도 지운다.
  v_clear := array(select i.id from unnest(v_ids, v_lat) i(id, lat) where i.lat is null);
  delete from public.app_photo_user_places u where u.workspace_id = v_ws and u.item_id = any (v_clear) and u.file_lat is null;
  update public.app_photo_user_places u set lat = null, lon = null, rev = pg_catalog.gen_random_uuid(), file_state = 'wait', file_why = null,
      taken_by = null, taken_until = null, updated_at = pg_catalog.now(),
      (base_lat, base_lon) = (select case when p.lat = 0 and p.lon = 0 then null else p.lat end, case when p.lat = 0 and p.lon = 0 then null else p.lon end
                                from public.app_onedrive_photos p where p.workspace_id = v_ws and p.item_id = u.item_id)
   where u.workspace_id = v_ws and u.item_id = any (v_clear) and (u.lat is not null or u.file_state = 'fail');
  insert into public.app_photo_user_places as u (workspace_id, item_id, lat, lon, base_lat, base_lon)
  select v_ws, x.id, x.lat, x.lon, case when p.lat = 0 and p.lon = 0 then null else p.lat end, case when p.lat = 0 and p.lon = 0 then null else p.lon end
    from unnest(v_ids, v_lat, v_lon) x(id, lat, lon)
    join public.app_onedrive_photos p on p.workspace_id = v_ws and p.item_id = x.id
   where x.lat is not null
  on conflict (workspace_id, item_id) do update set lat = excluded.lat, lon = excluded.lon, base_lat = excluded.base_lat, base_lon = excluded.base_lon,
    rev = pg_catalog.gen_random_uuid(), file_state = 'wait', file_why = null, taken_by = null, taken_until = null, updated_at = pg_catalog.now()
    where u.workspace_id = v_ws and (u.lat is distinct from excluded.lat or u.lon is distinct from excluded.lon or u.file_state = 'fail');
  return v_before;
end
$$;

-- 답: {on, root: 고른 폴더의 원드라이브 경로('' = 맨 위), rows: [[번호, rev, 위도|null, 경도|null, [폴더 이름…], 파일 이름, 크기, sha1|null]…]}. 위도 null = 원본에서 지우기.
-- 같은 기기가 다시 물으면 받아 둔 것도 다시 준다(꺼졌다 켜진 뒤 잇기). 다른 기기는 10분이 지나야 받는다.
create function public.app_photo_user_places_todo(p_device uuid, p_limit integer) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
  v_top text;
  v_path text;
  v_folders text[];
  v_ids text[];
  v_rows jsonb;
begin
  if p_device is null or p_limit is null or p_limit < 1 or p_limit > 20 then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  select c.folder_id, c.folder_path into v_top, v_path from public.app_onedrive_connections c where c.workspace_id = v_ws;
  if v_top is null then
    return pg_catalog.jsonb_build_object('on', false, 'root', null, 'rows', '[]'::jsonb);
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_photo_user_places:' || v_ws::text, 0));
  -- 원본에서 지우기가 끝났고 색인에서도 위치가 빠진 줄은 할 일이 없으니 없앤다.
  delete from public.app_photo_user_places u using public.app_onedrive_photos p
   where u.workspace_id = v_ws and u.lat is null and u.file_state = 'done'
     and p.workspace_id = v_ws and p.item_id = u.item_id and (p.lat is null or p.lon is null);
  v_folders := array(select v.folder_id from public.app_onedrive_visible_folders(v_ws, v_top, v_path = '/drive/root:') v where v.visible);
  -- 찍은 시각이 없는 사진은 맨 뒤. 밖에서 원본 위치를 고친 사진은 내주지 않는다(원본이 앞선다).
  v_ids := array(
    select u.item_id from public.app_photo_user_places u
      join public.app_onedrive_photos p on p.workspace_id = v_ws and p.item_id = u.item_id
     where u.workspace_id = v_ws and u.file_state = 'wait' and (u.taken_until is null or u.taken_until <= pg_catalog.now() or u.taken_by = p_device)
       and p.kind = 'photo' and p.trashed_at is null and p.parent_id = any (v_folders) and private.app_photo_place_ours(p.lat, p.lon, u.lat, u.lon, u.base_lat, u.base_lon, u.file_lat, u.file_lon)
     order by p.approx, u.updated_at, u.item_id
     limit p_limit);
  update public.app_photo_user_places u set taken_by = p_device, taken_until = pg_catalog.now() + interval '10 minutes',
      file_lat = coalesce(u.lat, u.file_lat), file_lon = coalesce(u.lon, u.file_lon)
   where u.workspace_id = v_ws and u.item_id = any (v_ids);
  with recursive up as (
    select p.item_id as id, p.parent_id as folder, 0 as depth from public.app_onedrive_photos p where p.workspace_id = v_ws and p.item_id = any (v_ids)
    union all
    select up.id, f.parent_id, up.depth + 1 from up
      join public.app_onedrive_folders f on f.workspace_id = v_ws and f.item_id = up.folder
     where up.folder <> v_top and up.depth < 64
  ), dirs as (
    select up.id, pg_catalog.jsonb_agg(f.name order by up.depth desc) as names from up
      join public.app_onedrive_folders f on f.workspace_id = v_ws and f.item_id = up.folder
     where up.folder <> v_top group by up.id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(u.item_id, u.rev, u.lat, u.lon, coalesce(d.names, '[]'::jsonb), p.name, p.size_bytes, p.sha1)
           order by pg_catalog.array_position(v_ids, u.item_id)), '[]'::jsonb)
    into v_rows
    from public.app_photo_user_places u
    join public.app_onedrive_photos p on p.workspace_id = v_ws and p.item_id = u.item_id
    left join dirs d on d.id = u.item_id
   where u.workspace_id = v_ws and u.item_id = any (v_ids);
  return pg_catalog.jsonb_build_object('on', true, 'root', pg_catalog.substr(v_path, pg_catalog.length('/drive/root:') + 1), 'rows', v_rows);
end
$$;

-- p_rows: [[번호, rev, 'done'|'fail', 못 적은 까닭|null]…] 1~100줄. 답 = 받아들인 줄 수(그사이 값이 바뀌었거나 다른 기기가 가져간 줄은 조용히 버린다).
create function public.app_photo_user_places_report(p_device uuid, p_rows jsonb) returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_photo_place_workspace();
  v_n integer;
begin
  if p_device is null or p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_rows) not between 1 and 100
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_rows) e where case
          when pg_catalog.jsonb_typeof(e) <> 'array' then true
          when pg_catalog.jsonb_array_length(e) <> 4 or pg_catalog.jsonb_typeof(e -> 0) <> 'string' or pg_catalog.jsonb_typeof(e -> 1) <> 'string' then true
          when (e ->> 0) !~ '^[A-Za-z0-9!_.-]{1,200}$' or (e ->> 1) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then true
          when e -> 2 = '"done"'::jsonb then pg_catalog.jsonb_typeof(e -> 3) <> 'null'
          when e -> 2 = '"fail"'::jsonb then pg_catalog.jsonb_typeof(e -> 3) <> 'string' or (e ->> 3) not in ('not_jpeg', 'no_exif', 'xmp_location', 'too_big', 'no_file', 'changed', 'check_failed', 'write_failed')
          else true end)
     or (select pg_catalog.count(distinct e ->> 0) from pg_catalog.jsonb_array_elements(p_rows) e) <> pg_catalog.jsonb_array_length(p_rows) then
    raise exception 'PHOTO_PLACES_BAD_INPUT' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_photo_user_places:' || v_ws::text, 0));
  update public.app_photo_user_places u set file_state = e ->> 2, file_why = e ->> 3, taken_by = null, taken_until = null
    from pg_catalog.jsonb_array_elements(p_rows) e
   where u.workspace_id = v_ws and u.item_id = e ->> 0 and u.rev = (e ->> 1)::uuid and u.file_state = 'wait' and u.taken_by = p_device;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- 지도에 올릴 원드라이브 사진(20270125000000 판 + 내가 넣은 위치). 답의 모양은 그대로이고 rows의 줄 끝에 '내가 넣음'(참·거짓)만 는다:
--   [사진 번호, 이름, 찍은 때(ms), 서울 날짜, 위도, 경도, 크기, 가로, 세로, 어림, 내가 넣음]
create or replace function public.app_photo_place_points(p_all boolean, p_after text, p_limit integer) returns jsonb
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
  -- 위치 하나 정하기: 내가 넣은 줄이 있고 색인 위치가 그 줄과 이어져 있으면(app_photo_place_ours) 내가 넣은 값(지우는 중이면 없음), 아니면 원본 위치.
  if p_after is null then
    select pg_catalog.count(*)::integer into v_none
      from public.app_onedrive_photos p
      left join public.app_photo_user_places u on u.workspace_id = v_ws and u.item_id = p.item_id
     where p.workspace_id = v_ws and p.kind = 'photo' and p.trashed_at is null and p.parent_id = any (v_folders)
       and case when u.item_id is not null and private.app_photo_place_ours(p.lat, p.lon, u.lat, u.lon, u.base_lat, u.base_lon, u.file_lat, u.file_lon) then u.lat is null
                else p.lat is null or p.lon is null or (p.lat = 0 and p.lon = 0) end;
  end if;
  with page as (
    select p.item_id, p.name, p.taken_at, p.taken_day, p.size_bytes, p.width, p.height, p.approx,
           case when m.mine then u.lat when p.lat = 0 and p.lon = 0 then null else p.lat end as lat,
           case when m.mine then u.lon when p.lat = 0 and p.lon = 0 then null else p.lon end as lon,
           m.mine and u.lat is not null as mine
      from public.app_onedrive_photos p
      left join public.app_photo_user_places u on u.workspace_id = v_ws and u.item_id = p.item_id
      cross join lateral (select u.item_id is not null and private.app_photo_place_ours(p.lat, p.lon, u.lat, u.lon, u.base_lat, u.base_lon, u.file_lat, u.file_lon) as mine) m
     where p.workspace_id = v_ws and p.kind = 'photo' and p.trashed_at is null and p.parent_id = any (v_folders)
       and (p_after is null or p.item_id > p_after)
       and (p_all or case when m.mine then u.lat is not null else p.lat is not null and p.lon is not null and not (p.lat = 0 and p.lon = 0) end)
     order by p.item_id
     limit p_limit
  )
  select pg_catalog.jsonb_build_object('on', true, 'none', v_none,
    'next', case when pg_catalog.count(*) = p_limit then pg_catalog.max(g.item_id) end,
    'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(g.item_id, g.name, (extract(epoch from g.taken_at) * 1000)::bigint, g.taken_day,
      case when g.lon is null then null else pg_catalog.round(g.lat::numeric, 5) end, case when g.lat is null then null else pg_catalog.round(g.lon::numeric, 5) end,
      g.size_bytes, g.width, g.height, g.approx, g.mine) order by g.item_id), '[]'::jsonb))
    into v_out from page g;
  return v_out;
end
$$;

revoke all on function public.app_photo_place_points(boolean,text,integer) from public, anon, service_role;
revoke all on function private.app_photo_place_ours(double precision,double precision,double precision,double precision,double precision,double precision,double precision,double precision) from public, anon, authenticated, service_role;
revoke all on function public.app_photo_user_places_put(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.app_photo_user_places_todo(uuid,integer) from public, anon, authenticated, service_role;
revoke all on function public.app_photo_user_places_report(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_user_places_put(jsonb) to authenticated;
grant execute on function public.app_photo_user_places_todo(uuid,integer) to authenticated;
grant execute on function public.app_photo_user_places_report(uuid,jsonb) to authenticated;

-- 사후 확인: 새 표 RLS·정책·권한, 함수 다섯의 원문·모양·실행 권한. 다르면 전체 취소.
do $$
begin
  if not ((select count(*) from pg_class c where c.oid=to_regclass('public.app_photo_user_places') and c.relrowsecurity and has_table_privilege('authenticated',c.oid,'select') and not has_table_privilege('authenticated',c.oid,'insert,update,delete,truncate,references,trigger') and (select count(*) from pg_policy p where p.polrelid=c.oid)=1 and (select count(*) from pg_policy p where p.polrelid=c.oid and p.polcmd='r' and p.polroles=array[to_regrole('authenticated')::oid] and pg_get_expr(p.polqual,p.polrelid) ~ 'app_my_owner_workspaces')=1)=1)
     or not ((select count(*) from pg_class c where c.oid=to_regclass('public.app_photo_user_places') and not has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate,references,trigger') and not has_table_privilege('service_role',c.oid,'select,insert,update,delete,truncate,references,trigger'))=1)
     or not ((select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_photo_place_points(boolean,text,integer)'),to_regprocedure('public.app_photo_user_places_put(jsonb)'),to_regprocedure('public.app_photo_user_places_todo(uuid,integer)'),to_regprocedure('public.app_photo_user_places_report(uuid,jsonb)')) and p.prosecdef and p.proconfig=array['search_path=""'] and md5(p.prosrc) in ('3be498d4e55e4913371a1c479e9b565e','6dd708ef42da11cc283c8bf888871035','31d588f27fc350eaaeefad93a170f3b3','f07d2f81c717c7c5826be2be50622492') and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=4)
     or not (exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.app_photo_place_ours(double precision,double precision,double precision,double precision,double precision,double precision,double precision,double precision)') and not p.prosecdef and md5(p.prosrc)='41387f56eb3352a872b4aa837cf763b7' and not has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))) then
    raise exception 'PHOTO_USER_PLACES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270215000000', 'photo_user_places', array['User-entered photo places (issue 5619): new owner-only table public.app_photo_user_places, functions app_photo_user_places_put/todo/report and private.app_photo_place_ours; app_photo_place_points replaced with the same signature and grants, merging user-entered places and adding one trailing column; SECURITY DEFINER, empty search_path, authenticated only, full_app feature required; no existing table, grant, policy or row changed']);
commit;
