-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, p.oid::regprocedure::text as name, p.prosecdef::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || coalesce(p.proacl::text, 'default') || ':' || md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_write(text,jsonb)'), to_regprocedure('private.app_meetings_oneline_closed()'))
union all select 'table', c.oid::regclass::text, c.relrowsecurity::text || ':' || coalesce(c.relacl::text, 'default') from pg_class c where c.oid in (to_regclass('public.app_business_records'), to_regclass('public.app_meetings'))
union all select 'column', a.attrelid::regclass::text || '.' || a.attname, a.attacl::text from pg_attribute a where a.attrelid = to_regclass('public.app_business_records') and a.attacl is not null
union all select 'trigger', t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = to_regclass('public.app_meetings') and not t.tgisinternal
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20270110001000', '20270116000000')
order by 1, 2, 3;
