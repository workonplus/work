-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'column' as kind,attname::text as name,format_type(atttypid,atttypmod)||':'||attnotnull::text||':'||coalesce(attacl::text,'') as definition
  from pg_attribute where attrelid=to_regclass('public.app_drive_settings') and attnum>0 and not attisdropped
union all select 'table acl','public.app_drive_settings',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_drive_settings'))
union all select 'policies','public.app_drive_settings',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_drive_settings'))
union all select 'constraint',conname::text,md5(pg_get_constraintdef(oid)) from pg_constraint where conrelid=to_regclass('public.app_drive_settings')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261227020000','20270130000000')
order by 1,2,3;
