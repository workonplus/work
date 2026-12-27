-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'column' as kind,a.attname::text as name,format_type(a.atttypid,a.atttypmod)||' '||a.attnotnull::text||' '||coalesce(a.attacl::text,'') as definition from pg_attribute a where a.attrelid=to_regclass('public.app_photo_people') and a.attnum>0 and not a.attisdropped
union all select 'constraint',c.conname::text,pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid=to_regclass('public.app_photo_people')
union all select 'index',i.indexrelid::regclass::text,pg_get_indexdef(i.indexrelid) from pg_index i where i.indrelid=to_regclass('public.app_photo_people')
union all select 'function',p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='app_photo_people_list'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261224210000','20261224230000')
order by 1,2,3;
