-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'trigger' as kind,tgrelid::regclass::text||'.'||tgname as name,tgenabled::text as definition from pg_trigger where tgrelid in (to_regclass('public.app_feed_items'),to_regclass('public.app_call_personal')) and not tgisinternal
union all select 'function',n.nspname||'.'||p.proname,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname like 'app\_call\_%'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261215160000','20261228200000','20261228210000')
order by 1,2,3;
