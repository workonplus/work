-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,md5(p.prosrc)||':'||p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(array_to_string(p.proacl,','),'') as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='private' and p.proname in ('app_mcp_gate','app_mcp_bargain_row','app_mcp_bargain_code')) or (n.nspname in ('public','private') and p.proname like 'app\_mcp\_agreement\_%')
union all select 'constraint',conname,md5(pg_get_constraintdef(oid)) from pg_constraint where conrelid=to_regclass('public.app_mcp_read_log') and conname='app_mcp_read_log_tool_check'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261226000000','20261228100000','20261227070000','20261226170000','20261228110000')
order by 1,2,3;
