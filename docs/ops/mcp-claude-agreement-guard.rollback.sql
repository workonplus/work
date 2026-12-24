begin;
-- AGREEMENT ④ L1 되돌리기. SQL Editor(폰 경로 C) 전용. 요청 전 함수의 허용 목록을 앞 판의 26개(저장한 글 읽기 판, mcp-claude-reading-guard.apply.sql 본문과 같음)로 되돌린다.
-- 20261226180000_agreement_mcp_read의 rollback보다 먼저 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if to_regprocedure('public.app_mcp_pre_request()') is null
     or pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) not like '%(org_status|business_reports|project_status|ledger_search|ledger_get|notes_search|google_where|day_list|day_get|calls_list|call_get|recordings_list|recording_get|basket_search|basket_get|family_list|family_get|write|write_tools|attach_check|tg_search|tg_get|bargaining_cases|bargaining_case_get|reading_list|reading_get|agreement_outline|agreement_clauses_find|agreement_clause_get)$%' then
    raise exception 'MCP_CLAUDE_AGREEMENT_GUARD_ROLLBACK_BLOCKED: function absent or not the agreement list';
  end if;
end
$$;

create or replace function public.app_mcp_pre_request()
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_claims text := nullif(current_setting('request.jwt.claims', true), '');
  v_client text;
begin
  if v_claims is null then
    return;
  end if;
  v_client := coalesce(v_claims::jsonb ->> 'client_id', '');
  if v_client = '' then
    return;
  end if;
  if coalesce(current_setting('request.method', true), '') <> 'POST'
     or coalesce(current_setting('request.path', true), '')
        !~ '^/rpc/app_mcp_(org_status|business_reports|project_status|ledger_search|ledger_get|notes_search|google_where|day_list|day_get|calls_list|call_get|recordings_list|recording_get|basket_search|basket_get|family_list|family_get|write|write_tools|attach_check|tg_search|tg_get|bargaining_cases|bargaining_case_get|reading_list|reading_get)$' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
end
$$;
revoke all on function public.app_mcp_pre_request() from public;
grant execute on function public.app_mcp_pre_request() to anon, authenticated, service_role;


notify pgrst, 'reload config';
commit;
