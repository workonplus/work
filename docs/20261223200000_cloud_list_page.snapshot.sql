-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('app_cloud_list','app_cloud_trail','app_cloud_find_in','app_cloud_list_page','app_cloud_names_in')
union all select 'table acl',relname::text,relrowsecurity::text||':'||coalesce(relacl::text,'default') from pg_class where oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents'))
union all select 'policy',polname::text,polcmd::text||':'||coalesce(pg_get_expr(polqual,polrelid),'') from pg_policy where polrelid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'))
union all select 'index',c.relname::text,pg_get_indexdef(i.indexrelid) from pg_index i join pg_class c on c.oid=i.indexrelid where i.indrelid=to_regclass('public.app_cloud_items')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261102160000','20261223200000')
order by 1,2,3;
