-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname in ('app_day_looks','app_photo_find')
union all select 'policy',c.relname||'.'||pol.polname,md5(coalesce(pg_get_expr(pol.polqual,pol.polrelid),'')||coalesce(pg_get_expr(pol.polwithcheck,pol.polrelid),''))
  from pg_policy pol join pg_class c on c.oid=pol.polrelid where pol.polrelid in (to_regclass('public.app_photo_words'),to_regclass('public.app_photo_alikes'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229120000'
order by 1,2,3;
