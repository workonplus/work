-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 새 함수의 있음·없음과 migration 기록을 남긴다(되돌린 뒤 같은지 대조). 표·정책은 이 migration이 바꾸지 않는다.
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_embed\_%'
union all select 'rls',c.relname::text,c.relrowsecurity::text from pg_class c where c.oid in (to_regclass('public.app_notes'),to_regclass('public.app_suborganization_updates'),to_regclass('public.app_suborganizations'),to_regclass('public.app_meetings'),to_regclass('public.app_reading_items'))
union all select 'policy',c.relname||'.'||p.polname,p.polcmd::text||':'||p.polpermissive::text from pg_policy p join pg_class c on c.oid=p.polrelid where c.oid in (to_regclass('public.app_notes'),to_regclass('public.app_suborganization_updates'),to_regclass('public.app_suborganizations'),to_regclass('public.app_meetings'),to_regclass('public.app_reading_items'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261224100000'
order by 1,2,3;
