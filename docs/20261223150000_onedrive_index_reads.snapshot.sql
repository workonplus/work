-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') as definition
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
  ('app_onedrive_visible_folders','app_onedrive_months','app_onedrive_month_rows','app_onedrive_recent','app_onedrive_folder_counts')
union all select 'table acl',relname::text,relrowsecurity::text||':'||coalesce(relacl::text,'default') from pg_class where oid in (to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos'))
union all select 'index',c.relname::text,pg_get_indexdef(i.indexrelid) from pg_index i join pg_class c on c.oid=i.indexrelid
 where i.indrelid in (to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261028010000','20261028220000','20261030150000','20261223150000')
order by 1,2,3;
