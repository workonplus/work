-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
-- 바꿀 함수 둘의 정의(md5·길이 — 앞 판 원문은 짝 rollback에 있음)·권한과 이번 기록이 없음을 남긴다(되돌린 뒤 같은지 대조).
select 'function' as kind,p.oid::regprocedure::text as name,md5(pg_get_functiondef(p.oid))||':'||length(pg_get_functiondef(p.oid)) as definition from pg_proc p where p.oid in (to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'))
union all select 'function ACL',p.oid::regprocedure::text,coalesce(p.proacl::text,'none') from pg_proc p where p.oid in (to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'))
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_repeat_entries')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229150000'
order by 1,2;
