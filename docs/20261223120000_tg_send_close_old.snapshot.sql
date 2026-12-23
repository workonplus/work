-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name,
       p.prosecdef::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || coalesce(p.proacl::text, 'default') || ':' || md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (('private', 'app_mcp_w_tg_send'), ('private', 'app_tg_send_enqueue'), ('private', 'app_mcp_write_ext'), ('private', 'app_mcp_write_ext_tools'),
   ('private', 'app_mcp_w_tg_send_prepare'), ('private', 'app_mcp_w_tg_send_confirm'), ('private', 'app_mcp_w_tg_send_cancel'), ('private', 'app_mcp_w_tg_sends_list'),
   ('public', 'app_tg_send_app_confirm'), ('public', 'app_tg_send_claim'))
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20261215030000', '20261217140000', '20261218190000', '20261223120000')
order by 1, 2, 3;
