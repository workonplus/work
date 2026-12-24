-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 넣은 기록 함수 셋의 성질·실행권·본문 지문을 남긴다(되돌린 뒤 같은지 대조).
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_embed\_%'
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227041000'
order by 1,2,3;
