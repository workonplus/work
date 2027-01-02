begin;
-- PC 도우미 '사진 위치 적기'의 시험 차례가 폴더 하나의 할 일만 받게 하기(DB, 이슈 5619, 설계 docs/design/photo-location.md 5절).
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20270218000000_photo_user_places 뒤, 도우미 0.10.0 릴리스 앞. 없는 서버에서는 시험 차례가 아무것도 적지 않고 쉰다.
-- 무엇: 폴더 이름을 받는 app_photo_user_places_todo_folder(uuid, integer, text)를 더한다. 바로 위 폴더의 이름이 같은 사진만 내주고, 나머지 줄은 빌리지도 표시하지도 않는다.
--       값이 없으면(null) 앞 판과 같다. 있던 app_photo_user_places_todo(uuid, integer)는 부르는 모양·답이 그대로이고 새 함수에 null을 넘긴다(내용은 한 곳).
-- 권한: 문지기 private.app_photo_place_workspace()(주인 + full_app)·SECURITY DEFINER·search_path ''·authenticated만. 모두 앞 판과 같다.
-- 안 하는 것: 표·칸·행·정책·RLS·다른 함수 바꾸기.
-- 짝: docs/20270220000000_photo_places_todo_folder.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270220000000')
     or not ((select count(*) from supabase_migrations.schema_migrations where version='20270218000000' and name='photo_user_places')=1)
     or not (exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.app_photo_place_workspace()') and p.prosecdef and p.prosrc ~ 'full_app' and not has_function_privilege('authenticated',p.oid,'execute')))
     or not ((select count(*) from pg_class c where c.oid=to_regclass('public.app_photo_user_places') and c.relrowsecurity and not has_table_privilege('authenticated',c.oid,'insert,update,delete,truncate,references,trigger') and not has_table_privilege('anon',c.oid,'select') and not has_table_privilege('service_role',c.oid,'select'))=1)
     or not ((select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'app\_photo\_user\_places\_todo%')=1 and (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_user_places_todo(uuid,integer)') and p.prosecdef and p.provolatile='v' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='31d588f27fc350eaaeefad93a170f3b3' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=1) then
    raise exception 'PHOTO_PLACES_TODO_FOLDER_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 답은 앞 판과 같다: {on, root, rows: [[번호, rev, 위도|null, 경도|null, [폴더 이름…], 파일 이름, 크기, sha1|null]…]}. 원본에서 지울 줄도 같은 거르기를 지난다.
-- p_folder: 1~255자, 제어 글자·빗금 없음. 보이는 폴더 가운데 이름이 똑같은 것 바로 아래 사진만(속 폴더는 아님). 그런 폴더가 없으면 rows가 빈다.
create function public.app_photo_user_places_todo_folder(p_device uuid, p_limit integer, p_folder text) returns jsonb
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
  if p_device is null or p_limit is null or p_limit < 1 or p_limit > 20
     or pg_catalog.char_length(p_folder) not between 1 and 255 or p_folder ~ '[[:cntrl:]/\\]' then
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
  if p_folder is not null then
    v_folders := array(select f.item_id from public.app_onedrive_folders f where f.workspace_id = v_ws and f.item_id = any (v_folders) and f.name = p_folder);
  end if;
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

create or replace function public.app_photo_user_places_todo(p_device uuid, p_limit integer) returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select public.app_photo_user_places_todo_folder(p_device, p_limit, null::text)
$$;

revoke all on function public.app_photo_user_places_todo_folder(uuid,integer,text) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_user_places_todo_folder(uuid,integer,text) to authenticated;
revoke all on function public.app_photo_user_places_todo(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_user_places_todo(uuid,integer) to authenticated;

-- 사후 확인: 두 모양의 원문·실행 권한. 다르면 전체 취소.
do $$
begin
  if not ((select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'app\_photo\_user\_places\_todo%')=2 and (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_user_places_todo_folder(uuid,integer,text)') and p.prosecdef and p.provolatile='v' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='894c402e7ae2298271ab2f2e2c9ff064' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=1 and (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_user_places_todo(uuid,integer)') and p.prosecdef and p.provolatile='v' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='34998bf83497507736acb4dea256be15' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=1) then
    raise exception 'PHOTO_PLACES_TODO_FOLDER_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270220000000', 'photo_places_todo_folder', array['Photo places to-do can be limited to one folder name (issue 5619): new function public.app_photo_user_places_todo_folder(uuid,integer,text); the two-argument form stays callable and passes null; same gate, SECURITY DEFINER, empty search_path, authenticated only; no table, grant, policy or row changed']);
commit;
