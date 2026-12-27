-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, n.nspname || '.' || p.proname as name, p.prosecdef::text || ':' || md5(p.prosrc) || ':' || coalesce(p.proacl::text, 'default') as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (('public', 'app_news_share_link'), ('public', 'app_news_user_save'), ('private', 'app_reading_keep_row'))
union all select 'table acl', 'public.app_reading_items', coalesce(relacl::text, 'default') from pg_class where oid = to_regclass('public.app_reading_items')
union all select 'policy', polname::text, polcmd::text || ':' || polpermissive::text from pg_policy where polrelid = to_regclass('public.app_reading_items')
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20261122230000', '20261213100000', '20261223160000')
order by 1, 2, 3;
