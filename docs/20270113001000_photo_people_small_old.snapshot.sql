-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'constraint' as kind,conrelid::regclass::text||'.'||conname as name,pg_get_constraintdef(c.oid) as definition from pg_constraint c where c.conrelid=to_regclass('public.app_photo_faces')
union all select 'function',p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('app_photo_people_known','app_photo_people_trim')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20270113000000','20270113001000')
order by 1,2,3;
