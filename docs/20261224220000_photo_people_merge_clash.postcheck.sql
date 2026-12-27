-- SELECT only. pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음). 적용 뒤 모두 예.
-- expect: history row = 예
-- expect: merge functions are the new version, invoker and signed-in only = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261224220000' and name='photo_people_merge_clash')=1 then '예' else '아니오' end as value
union all select 'merge functions are the new version, invoker and signed-in only',case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_photo_people_merge(uuid,uuid)'),to_regprocedure('public.app_photo_people_unmerge(jsonb)')) and not p.prosecdef and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and p.prosrc ~ 'free_from')=2 then '예' else '아니오' end;
