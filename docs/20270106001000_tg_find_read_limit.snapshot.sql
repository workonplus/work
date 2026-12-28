-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽는다(행 값 없음).
select 'function' as kind,p.oid::regprocedure::text as name,md5(p.prosrc)||':'||p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(array_to_string(p.proacl,','),'') as definition
  from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_write_gate(text)'),to_regprocedure('private.app_mcp_gate(text)'))
union all select 'constraint',conname::text,md5(pg_get_constraintdef(oid)) from pg_constraint where conrelid=to_regclass('public.app_mcp_read_log') and conname='app_mcp_read_log_tool_check'
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270106001000'
order by 1,2;
