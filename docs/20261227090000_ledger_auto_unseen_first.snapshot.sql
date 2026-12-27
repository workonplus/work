-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,n.nspname||'.'||p.proname as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname,p.proname) in (('public','app_auto_ledger_unseen'),('public','app_auto_ledger_begin'),('public','app_auto_ledger_record'))
union all select 'table acl','public.app_ledger_auto_sources',coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_ledger_auto_sources')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_ledger_auto_sources')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261223090000','20261227090000')
order by 1,2,3;
