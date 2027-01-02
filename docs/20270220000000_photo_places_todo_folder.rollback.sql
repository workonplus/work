begin;
-- 20270220000000_photo_places_todo_folder의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 첫 줄·마지막 줄(commit;)·대상 프로젝트를 확인하고 실행한다.
-- 할 일 받기를 앞 원문(20270218000000)으로 돌리고 폴더를 받는 함수를 지운다. 넣은 위치·적은 결과는 바꾸지 않는다. 도우미의 시험 차례는 적지 않고 쉰다(다른 차례는 그대로).
-- 20270218000000까지 되돌릴 때는 이 파일을 먼저 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if not ((select count(*) from supabase_migrations.schema_migrations where version='20270220000000' and name='photo_places_todo_folder')=1)
     or not ((select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'app\_photo\_user\_places\_todo%')=2 and (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_user_places_todo_folder(uuid,integer,text)') and p.prosecdef and p.provolatile='v' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='894c402e7ae2298271ab2f2e2c9ff064' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=1 and (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_user_places_todo(uuid,integer)') and p.prosecdef and p.provolatile='v' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='34998bf83497507736acb4dea256be15' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=1) then
    raise exception 'PHOTO_PLACES_TODO_FOLDER_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
end
$$;
create or replace function public.app_photo_user_places_todo(p_device uuid, p_limit integer) returns jsonb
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
revoke all on function public.app_photo_user_places_todo(uuid,integer) from public, anon, service_role;
drop function public.app_photo_user_places_todo_folder(uuid,integer,text);
delete from supabase_migrations.schema_migrations where version = '20270220000000' and name = 'photo_places_todo_folder';
commit;
