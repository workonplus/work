begin;
-- 20270118000000_mcp_other_ai_rows의 짝 되돌리기. 운영자 작업공간의 ChatGPT·Gemini 연결 줄(짧은 이름 chatgpt·gemini)과 기록 1행을 지운다.
-- 줄이 없으면 문지기(private.app_mcp_gate·app_mcp_write_check)가 그 열쇠의 모든 호출을 NOT_ALLOWED로 거절한다(등록 전과 같음).
-- 그 사이 본인이 화면에서 켰더라도 지운다(= 그 연결 끊김). Claude 줄·텔레그램 봇 줄·사진 연결 줄, 표·정책·권한·함수, 호출 기록 표는 건드리지 않는다
--   (기록 표의 옛 줄은 짧은 이름만 남아 있고 연결 줄을 가리키는 묶임이 없다).
-- Auth 'OAuth 앱'의 클라이언트는 이 파일이 지우지 않는다(대시보드에서 따로 — 설계 docs/design/mcp-other-ai.md 7절).
-- SQL Editor(폰 경로 C) 전용이다(승인형 DB workflow rollback 모드는 기록 행 DELETE 말고 자료 DELETE를 받지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270118000000' and name = 'mcp_other_ai_rows') <> 1
     or (select count(*) from public.app_mcp_clients c where c.client_key in ('chatgpt', 'gemini')) not between 1 and 2
     or exists (select 1 from public.app_mcp_clients c where c.client_key in ('chatgpt', 'gemini')
                  and (c.kind <> 'general' or c.workspace_id not in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls'))) then
    raise exception 'MCP_OTHER_AI_ROLLBACK_BLOCKED: state differs';
  end if;
end
$$;

delete from public.app_mcp_clients
 where client_key in ('chatgpt', 'gemini') and kind = 'general'
   and workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls');

delete from supabase_migrations.schema_migrations
  where version = '20270118000000' and name = 'mcp_other_ai_rows';
commit;
