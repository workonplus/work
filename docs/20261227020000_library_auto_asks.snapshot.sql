-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') as definition
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('app_library_auto_known','app_library_auto_spots')
union all select 'table acl',relname::text,relrowsecurity::text||':'||coalesce(relacl::text,'default') from pg_class where oid in (to_regclass('public.app_documents'),to_regclass('public.app_notes'),to_regclass('public.app_library_folder_items'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261024030000','20261126150000','20261225010000','20261227020000')
order by 1,2,3;
