-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'table' as kind,coalesce(to_regclass('public.app_plant_asks')::text,'absent') as name,'' as definition
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||':'||polroles::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'')
  from pg_policy where polrelid=to_regclass('public.app_plant_asks')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261220100000'
order by 1,2,3;
