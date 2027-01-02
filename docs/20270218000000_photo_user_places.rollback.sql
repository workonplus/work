begin;
-- 20270218000000_photo_user_places의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 지도 읽기를 앞 원문(20270125000000)으로 돌리고 새 표·함수 넷과 기록 1행을 지운다.
-- 넣은 위치가 한 줄이라도 있으면 멈춘다(사용자 자료이고, 원본에 이미 적은 사진을 되돌릴 단서다). 위치 넣기 화면(2단계)이 나가 있으면 화면을 먼저 되돌린다.
-- 줄은 남기고 지도만 급히 앞 모양으로 돌릴 때는 아래 create or replace function … $$; 한 덩어리와 그다음 revoke 한 줄만 begin;·commit; 사이에 넣어 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if not ((select count(*) from supabase_migrations.schema_migrations where version='20270218000000' and name='photo_user_places')=1)
     or not ((select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_place_points(boolean,text,integer)') and p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='3be498d4e55e4913371a1c479e9b565e' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))=1) then
    raise exception 'PHOTO_USER_PLACES_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
  if exists (select 1 from public.app_photo_user_places) then
    raise exception 'PHOTO_USER_PLACES_ROLLBACK_BLOCKED: entered places saved; decide them first';
  end if;
end
$$;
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
revoke all on function public.app_photo_place_points(boolean,text,integer) from public, anon, service_role;
drop function public.app_photo_user_places_report(uuid,jsonb);
drop function public.app_photo_user_places_todo(uuid,integer);
drop function public.app_photo_user_places_put(jsonb);
drop function private.app_photo_place_ours(double precision,double precision,double precision,double precision,double precision,double precision,double precision,double precision);
drop table public.app_photo_user_places;
delete from supabase_migrations.schema_migrations where version = '20270218000000' and name = 'photo_user_places';
commit;
