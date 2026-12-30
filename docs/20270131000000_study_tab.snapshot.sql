-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 새 표·함수·정책·트리거의 있음·없음과 migration 기록을 남긴다(되돌린 뒤 같은지 대조). 기존 표는 이 migration이 바꾸지 않는다.
select 'table' as kind,c.relname::text as name,'rls='||c.relrowsecurity::text||':acl='||coalesce(c.relacl::text,'default') as definition
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname='app_study'
union all select 'index',c.relname::text,'' from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='i' and c.relname like 'app\_study\_%'
union all select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_study\_%'
union all select 'policy',p.polname::text,p.polcmd::text||':'||p.polpermissive::text from pg_policy p where p.polrelid=to_regclass('public.app_study')
union all select 'trigger',t.tgname::text,'app_study' from pg_trigger t where t.tgrelid=to_regclass('public.app_study') and not t.tgisinternal
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270131000000'
order by 1,2,3;
