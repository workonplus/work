-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,md5(pg_get_functiondef(p.oid)) as definition from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('app_mcp_w_tgb_reading_add','app_tgb_reading_url','app_mcp_write_ext','app_mcp_write_gate')
union all select 'policy',c.relname||'.'||p.polname,md5(coalesce(pg_get_expr(p.polqual,p.polrelid),'')||'|'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')) from pg_policy p join pg_class c on c.oid=p.polrelid where c.oid in (to_regclass('public.app_reading_items'),to_regclass('public.app_memos'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261226000000','20261226030000')
order by 1,2,3;
