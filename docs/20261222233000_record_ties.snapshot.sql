-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 새 표·함수의 있음·없음과 정책, migration 기록을 남긴다(되돌린 뒤 같은지 대조). 기존 표는 이 migration이 바꾸지 않는다.
select 'table' as kind,coalesce(to_regclass('public.app_record_ties')::text,'absent') as name,'' as definition
union all select 'table acl','public.app_record_ties',coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_record_ties')
union all select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and (p.proname like 'app\_tie\_%' or p.proname like 'app\_ties\_%')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_record_ties')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261222233000'
order by 1,2,3;
