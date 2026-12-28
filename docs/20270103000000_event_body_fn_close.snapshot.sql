-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function' as kind,'public.app_update_event_body(uuid, text)' as name,coalesce((select md5(pg_get_functiondef(p.oid))||':'||p.prosecdef::text||':'||coalesce(p.proacl::text,'none') from pg_proc p where p.oid=to_regprocedure('public.app_update_event_body(uuid, text)')),'none') as value
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270103000000'
order by 1,2;
