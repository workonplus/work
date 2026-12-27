-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 새로 만드는 두 함수의 있음·없음과 원장 기록 표 권한·정책 이름, migration 기록을 남긴다(되돌린 뒤 같은지 대조).
select 'function' as kind,n.nspname||'.'||p.proname as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname,p.proname) in (('public','app_ledger_commitment_close'),('public','app_ledger_commitment_close_undo'))
union all select 'table acl','public.app_ledger_records',coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_ledger_records')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_ledger_records')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261218110100','20261221193000')
order by 1,2,3;
