-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 기록 내용 없음). 적용 전 기대: 모두 예.
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270101010000') then '예' else '아니오' end as value
union all select 'day looks applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261229120000' and name='day_looks')=1 then '예' else '아니오' end
union all select 'both tables keep RLS',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_photo_words'),to_regclass('public.app_photo_alikes')))=2 then '예' else '아니오' end
union all select 'function is the 20261229120000 text, invoker, authenticated only',case when exists(select 1 from pg_proc where oid = to_regprocedure('public.app_day_looks(date,date,boolean)') and not prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and md5(prosrc) = 'e9cc19e1161d70ad8fcbbf83ab8a18b6'
         and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
         and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') then '예' else '아니오' end;
