-- AGREEMENT ④ L1 허용 목록 넓히기 사후 확인(SELECT만, 카탈로그만). apply 직후 SQL Editor 새 창 또는 조회 전용 MCP에서 실행한다.
-- 읽는 법: 모든 'ok' 칸이 true여야 끝이다. 하나라도 false면 짝 rollback(mcp-claude-agreement-guard.rollback.sql)을 검토한다.
-- 실행권은 앞 판과 같아야 한다(anon,authenticated,service_role — 요청 전 함수는 모든 REST 요청이 그 역할로 부르므로 anon 실행권이 빠지면 REST 전체가 멈춘다).
select
  exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole cross join lateral unnest(s.setconfig) x(v)
          where r.rolname = 'authenticator' and x.v = 'pgrst.db_pre_request=public.app_mcp_pre_request') as ok_pre_request_set_to_mcp,
  coalesce(pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) like '%(org_status|business_reports|project_status|ledger_search|ledger_get|notes_search|google_where|day_list|day_get|calls_list|call_get|recordings_list|recording_get|basket_search|basket_get|family_list|family_get|write|write_tools|attach_check|tg_search|tg_get|bargaining_cases|bargaining_case_get|reading_list|reading_get|agreement_outline|agreement_clauses_find|agreement_clause_get)$%', false) as ok_new_list,
  coalesce(pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) not like '%app\_bargaining\_%'
       and pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) not like '%bargain\_row%'
       and pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) not like '%clauses\_replace%'
       and pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) not like '%agreement\_doc%', false) as ok_no_table_or_helper_in_list,
  coalesce((select not p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.app_mcp_pre_request()')), false) as ok_still_invoker,
  coalesce((select p.proconfig @> array['search_path=""'] from pg_proc p where p.oid = to_regprocedure('public.app_mcp_pre_request()')), false) as ok_search_path_fixed,
  coalesce((select string_agg(x.grantee::regrole::text, ',' order by x.grantee::regrole::text) from pg_proc p cross join lateral aclexplode(p.proacl) x
    where p.oid = to_regprocedure('public.app_mcp_pre_request()') and x.grantee <> p.proowner and x.privilege_type = 'EXECUTE') = 'anon,authenticated,service_role', false) as ok_execute_roles_same;
