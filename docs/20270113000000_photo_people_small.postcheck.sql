-- SELECT only. pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음). 적용 뒤 모두 예.
-- expect: history row = 예
-- expect: both functions invoker and signed-in only = 예
-- expect: count table owner only with one policy = 예
-- expect: count table closed to anon and service role = 예
-- expect: face table policy untouched = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270113000000' and name='photo_people_small')=1 then '예' else '아니오' end as value
union all select 'both functions invoker and signed-in only',case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_photo_people_known(text,text,boolean)'),to_regprocedure('public.app_photo_people_trim(jsonb)')) and not p.prosecdef and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))=2 then '예' else '아니오' end
union all select 'count table owner only with one policy',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_photo_people_scan')) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_photo_people_scan') and polroles=array[to_regrole('authenticated')::oid] and pg_get_expr(polwithcheck,polrelid) ~ 'photo_people')=1 then '예' else '아니오' end
union all select 'count table closed to anon and service role',case when not has_any_column_privilege('anon','public.app_photo_people_scan','select,insert,update') and not has_any_column_privilege('service_role','public.app_photo_people_scan','select,insert,update') and not has_table_privilege('anon','public.app_photo_people_scan','delete,truncate') and not has_table_privilege('service_role','public.app_photo_people_scan','delete,truncate') then '예' else '아니오' end
union all select 'face table policy untouched',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_photo_faces'))=1 and not has_any_column_privilege('anon','public.app_photo_faces','select,insert,update') then '예' else '아니오' end;
