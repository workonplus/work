-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음).
-- expect: new migration absent = 예
-- expect: keep faces applied = 예
-- expect: merge functions are the first version = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261224220000') then '예' else '아니오' end as value
union all select 'keep faces applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261224210000' and name='photo_people_keep_faces')=1 then '예' else '아니오' end
union all select 'merge functions are the first version',case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_photo_people_merge(uuid,uuid)'),to_regprocedure('public.app_photo_people_unmerge(jsonb)')) and not p.prosecdef and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and p.prosrc ~ 'from_nots' and p.prosrc !~ 'free_from')=2 then '예' else '아니오' end;
