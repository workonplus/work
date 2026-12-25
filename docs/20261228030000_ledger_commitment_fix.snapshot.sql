-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'trigger' as kind,tgrelid::regclass::text||'.'||tgname as name,tgenabled::text as definition from pg_trigger where tgrelid in (to_regclass('public.app_ledger_records'),to_regclass('public.app_ledger_record_sources'),to_regclass('public.app_ledger_links')) and not tgisinternal
union all select 'constraint',conrelid::regclass::text||'.'||conname,pg_get_constraintdef(oid) from pg_constraint where conrelid in (to_regclass('public.app_ledger_record_changes'),to_regclass('public.app_ledger_auto_runs')) and contype='c'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261218110100','20261228010000','20261228020000','20261228030000')
order by 1,2,3;
