-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'table' as kind,coalesce(to_regclass('public.app_weather_days')::text,'absent weather days') as name,'' as definition
union all select 'function',coalesce(to_regprocedure('public.app_weather_today()')::text,'absent weather today'),''
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text from pg_policy where polrelid=to_regclass('public.app_weather_days')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261220003000'
order by 1,2,3;
