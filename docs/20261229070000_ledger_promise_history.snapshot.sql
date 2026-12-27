-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname in ('app_ledger_promise_history','app_ledger_promise_due','app_ledger_commitment_close','app_ledger_commitment_close_undo')
union all select 'table acl',c.relname::text,coalesce(c.relacl::text,'default') from pg_class c where c.oid in (to_regclass('public.app_ledger_records'),to_regclass('public.app_ledger_record_sources'),to_regclass('public.app_ledger_sources'))
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_ledger_records')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261221193000','20261229070000')
order by 1,2,3;
