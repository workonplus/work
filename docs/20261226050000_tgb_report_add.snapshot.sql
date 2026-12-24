-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 이번에 바꾸는 함수(자리 함수)와 새로 만드는 몸통 함수(적용 전에는 없음)의 보안·설정·권한·정의 해시, migration 기록을 남긴다(되돌린 뒤 같은지 대조).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)'),to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261226000000','20261226050000')
order by 1,2,3;
