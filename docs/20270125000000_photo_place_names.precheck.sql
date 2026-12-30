-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(사진·장소 줄 없음).
-- expect: new migration absent = 예
-- expect: onedrive index reads applied = 예
-- expect: new tables and functions absent = 예
-- expect: owner and feature check functions present = 예
-- expect: onedrive tables closed and RLS on = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270125000000') then '예' else '아니오' end as value
union all select 'onedrive index reads applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261223170000' and name='onedrive_index_reads')=1 and to_regprocedure('public.app_onedrive_visible_folders(uuid,text,boolean)') is not null then '예' else '아니오' end
union all select 'new tables and functions absent',case when to_regclass('public.app_photo_place_names') is null and to_regclass('public.app_photo_place_usage') is null and not exists(select 1 from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and proname like 'app\_photo\_place%') then '예' else '아니오' end
union all select 'owner and feature check functions present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) then '예' else '아니오' end
union all select 'onedrive tables closed and RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_onedrive_connections'),to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos')))=3 and not has_table_privilege('authenticated','public.app_onedrive_photos','select') and not has_table_privilege('anon','public.app_onedrive_photos','select') then '예' else '아니오' end;
