-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음). 적용 뒤 모두 예.
-- expect: history row = 예
-- expect: weather RLS on without policy = 예
-- expect: no anon or authenticated table access = 예
-- expect: service role writes = 예
-- expect: function definer and authenticated only = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261220003000' and name='weather_days')=1 then '예' else '아니오' end as value
union all select 'weather RLS on without policy',case when exists(select 1 from pg_class c where c.oid=to_regclass('public.app_weather_days') and c.relrowsecurity and not exists(select 1 from pg_policy p where p.polrelid=c.oid)) then '예' else '아니오' end
union all select 'no anon or authenticated table access',case when not has_table_privilege('anon','public.app_weather_days','select,insert,update,delete') and not has_table_privilege('authenticated','public.app_weather_days','select,insert,update,delete') then '예' else '아니오' end
union all select 'service role writes',case when has_table_privilege('service_role','public.app_weather_days','insert') and has_table_privilege('service_role','public.app_weather_days','update') and has_table_privilege('service_role','public.app_weather_days','delete') then '예' else '아니오' end
union all select 'function definer and authenticated only',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_weather_today()') and prosecdef and proconfig=array['search_path=""'])
    and has_function_privilege('authenticated',to_regprocedure('public.app_weather_today()'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_weather_today()'),'execute') and not has_function_privilege('service_role',to_regprocedure('public.app_weather_today()'),'execute') then '예' else '아니오' end;
