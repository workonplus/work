-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,n.nspname||'.'||p.proname as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='private' and p.proname like 'app\_call\_%'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261215160000','20261228010000')
order by 1,2,3;
