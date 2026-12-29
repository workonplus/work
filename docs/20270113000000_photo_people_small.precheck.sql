-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음).
-- expect: new migration absent = 예
-- expect: keep faces applied = 예
-- expect: new table and functions absent = 예
-- expect: owner and feature check functions present = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270113000000') then '예' else '아니오' end as value
union all select 'keep faces applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261224210000' and name='photo_people_keep_faces')=1 and (select count(*) from pg_class where oid in (to_regclass('public.app_photo_people'),to_regclass('public.app_photo_clusters'),to_regclass('public.app_photo_faces'),to_regclass('public.app_photo_face_nots')) and relrowsecurity)=4 then '예' else '아니오' end
union all select 'new table and functions absent',case when to_regclass('public.app_photo_people_scan') is null and not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in ('app_photo_people_known','app_photo_people_trim')) then '예' else '아니오' end
union all select 'owner and feature check functions present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) then '예' else '아니오' end;
