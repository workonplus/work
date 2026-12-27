-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,md5(pg_get_functiondef(p.oid)) as definition from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('app_photo_find','app_photo_people_find','app_photo_people_with')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261209010000','20261224210000','20261225000000')
order by 1,2,3;
