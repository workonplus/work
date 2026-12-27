-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 기록 내용 없음). 적용 뒤 모두 예. 되돌린 뒤에는 아니오.
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270101010000' and name='day_looks_both_ways')=1 then '예' else '아니오' end as value
union all select 'function is the new text, invoker, authenticated only',case when exists(select 1 from pg_proc where oid = to_regprocedure('public.app_day_looks(date,date,boolean)') and not prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and md5(prosrc) = 'ae30cb7fb76265c0c8de199058aabe6e'
         and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
         and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') then '예' else '아니오' end;
