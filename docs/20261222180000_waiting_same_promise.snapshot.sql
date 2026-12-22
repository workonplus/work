-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, n.nspname || '.' || p.proname as name, p.prosecdef::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || coalesce(p.proacl::text, 'default') as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (('public', 'app_waiting_save'), ('private', 'app_waiting_same_text'), ('private', 'app_waiting_person'), ('private', 'app_waiting_feature_guard'))
union all select 'table acl', 'public.app_waiting_items', coalesce(relacl::text, 'default') from pg_class where oid = to_regclass('public.app_waiting_items')
union all select 'column', attname::text, format_type(atttypid, atttypmod) || ':' || coalesce(attacl::text, 'default') from pg_attribute where attrelid = to_regclass('public.app_waiting_items') and attnum > 0 and not attisdropped
union all select 'constraint', conname::text, pg_get_constraintdef(oid) from pg_constraint where conrelid = to_regclass('public.app_waiting_items')
union all select 'policy', polname::text, polcmd::text || ':' || polpermissive::text from pg_policy where polrelid = to_regclass('public.app_waiting_items')
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20261216200000', '20261222180000')
order by 1, 2, 3;
