-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 표 칸·검사·정책·권한과 잇기 함수 여덟(본문은 md5만)을 남긴다(되돌린 뒤 같은지 대조).
select 'column' as kind,a.attname::text as name,format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text||':'||coalesce(a.attacl::text,'') as definition
  from pg_attribute a where a.attrelid=to_regclass('public.app_record_ties') and a.attnum>0 and not a.attisdropped
union all select 'constraint',c.conname::text,pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid=to_regclass('public.app_record_ties')
union all select 'table acl','public.app_record_ties',coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_record_ties')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_record_ties')
union all select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and (p.proname like 'app\_tie\_%' or p.proname like 'app\_ties\_%')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261222233000','20261224090000')
order by 1,2,3;
