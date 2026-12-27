-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname in ('app_ties_map','app_ties_read','app_tie_add')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229061000'
order by 1,2,3;
