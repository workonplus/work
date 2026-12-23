-- SELECT only. Save before apply. System catalogs, cron job names and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'') as definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','private') and (p.proname like 'app\_mcp\_%' or p.proname like 'app\_tg\_bot\_%')
union all select 'constraint',c.conrelid::regclass::text||'.'||c.conname,md5(pg_get_constraintdef(c.oid)) from pg_constraint c where c.conrelid in (to_regclass('public.app_mcp_clients'),to_regclass('public.app_mcp_read_log'),to_regclass('public.app_mcp_write_log'),to_regclass('public.app_operator_features'))
union all select 'table',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','i') and (c.relname like 'app\_tg\_bot\_%' or c.relname like 'app\_mcp\_clients%')
union all select 'cron job',jobname::text,schedule||':active='||active::text||':cmd_md5='||md5(command) from cron.job
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261217140000','20261217180000','20261225020000','20261226000000')
order by 1,2,3;
