-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, p.oid::regprocedure::text as name, p.prosecdef::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || coalesce(p.proacl::text, 'default') || ':' || md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_write(text,jsonb)'), to_regprocedure('public.app_mcp_write_undo(uuid)'), to_regprocedure('private.app_mcp_write_gate(text)'), to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)'), to_regprocedure('private.app_mcp_w_report_new(uuid,text,jsonb)'))
union all select 'constraint', c.conname, pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check'
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20270115000000', '20270116000000', '20270117000000')
order by 1, 2, 3;
