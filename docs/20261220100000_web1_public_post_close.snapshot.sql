-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function' as kind,'public.app_public_post' as name,coalesce((select md5(pg_get_functiondef(oid))||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_public_post(text)')),'none') as value
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261220100000'
order by 1,2;
