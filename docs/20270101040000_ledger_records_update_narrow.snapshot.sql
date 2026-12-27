-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'column acl' as kind,c.relname||'.'||a.attname as name,coalesce(a.attacl::text,'none') as definition
  from pg_attribute a join pg_class c on c.oid=a.attrelid
 where c.relnamespace='public'::regnamespace and c.relname in ('app_ledger_records','app_ledger_record_sources','app_ledger_links') and a.attnum>0 and not a.attisdropped
union all select 'table acl',c.relname::text,coalesce(c.relacl::text,'default')||':rls='||c.relrowsecurity::text from pg_class c
 where c.relnamespace='public'::regnamespace and c.relname in ('app_ledger_records','app_ledger_record_sources','app_ledger_links')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text||':'||polroles::regrole[]::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid=to_regclass('public.app_ledger_records')
union all select 'trigger',tgname::text,tgenabled::text||':'||tgtype::text||':'||tgfoid::regproc::text from pg_trigger where tgrelid=to_regclass('public.app_ledger_records') and not tgisinternal
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261021082000','20261218110000','20270101040000')
order by 1,2,3;
