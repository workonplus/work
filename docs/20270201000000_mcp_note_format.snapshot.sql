-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, p.oid::regprocedure::text as name, p.prosecdef::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || coalesce(p.proacl::text, 'default') || ':' || md5(p.prosrc) as definition
  from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)')
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20270117000000', '20270131006000', '20270201000000')
order by 1, 2, 3;
