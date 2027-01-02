-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'') as definition from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace) and (p.proname like 'app\_photo\_place%' or p.proname like 'app\_photo\_user\_places%')
union all select 'grants',c.oid::regclass::text,'rls '||c.relrowsecurity::text||' '||coalesce(c.relacl::text,'') from pg_class c where c.oid=to_regclass('public.app_photo_user_places')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20270218000000','20270220000000')
order by 1,2,3;
