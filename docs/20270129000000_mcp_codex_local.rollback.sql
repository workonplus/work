begin;
-- 20270129000000_mcp_codex_local의 짝 되돌리기. 운영자 작업공간의 Codex 연결 줄(짧은 이름 codex)과 기록 1행을 지우고, 되돌아올 주소 검사를 20261217180000 원본(https만)으로 돌린다.
-- 순서: 줄을 먼저 지운다 — Codex 줄이 남아 있으면 원본 검사를 다시 걸 수 없다.
-- 줄이 없으면 문지기(private.app_mcp_gate·app_mcp_write_check)가 그 열쇠의 모든 호출을 NOT_ALLOWED로 거절한다(넣기 전과 같음).
-- 그 사이 본인이 화면에서 켰더라도 지운다(= 그 연결 끊김). Claude·ChatGPT·텔레그램 봇·사진 연결 줄, 정책·권한·함수, 호출 기록 표는 건드리지 않는다.
-- 멈춤(raise): 기록이 없음, Codex 줄이 정확히 1개가 아님, 그 줄이 일반 줄·운영자 작업공간이 아님, 지금 검사가 이 migration이 만든 판과 다름(그 뒤 다른 migration이 또 바꿈).
-- Auth 'OAuth 앱'의 클라이언트는 이 파일이 지우지 않는다(대시보드에서 따로 — 설계 docs/design/mcp-other-ai.md 10절).
-- SQL Editor(폰 경로 C) 전용이다(승인형 DB workflow rollback 모드는 기록 행 DELETE 말고 자료 DELETE를 받지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_mcp_clients in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270129000000' and name = 'mcp_codex_local') <> 1
     or (select count(*) from public.app_mcp_clients c where c.client_key = 'codex') <> 1
     or exists (select 1 from public.app_mcp_clients c where c.client_key = 'codex'
                  and (c.kind <> 'general' or c.workspace_id not in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')))
     or not ((select count(*) from pg_constraint k where k.conrelid = to_regclass('public.app_mcp_clients') and k.conname = 'app_mcp_clients_redirect_check' and k.contype = 'c' and k.convalidated and pg_get_constraintdef(k.oid) = 'CHECK (((((char_length(redirect_uri) >= 9) AND (char_length(redirect_uri) <= 500)) AND (redirect_uri ~ ''^https://[^[:space:][:cntrl:],]+$''::text)) OR ((client_key = ''codex''::text) AND (kind = ''general''::text) AND (redirect_uri = ''http://127.0.0.1:55437/callback/Xr0K-B7IDGHA''::text))))') = 1) then
    raise exception 'MCP_CODEX_ROLLBACK_BLOCKED: state differs';
  end if;
end
$$;

delete from public.app_mcp_clients
 where client_key = 'codex' and kind = 'general'
   and workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls');

alter table public.app_mcp_clients drop constraint app_mcp_clients_redirect_check;
alter table public.app_mcp_clients add constraint app_mcp_clients_redirect_check check (char_length(redirect_uri) between 9 and 500 and redirect_uri ~ '^https://[^[:space:][:cntrl:],]+$');

delete from supabase_migrations.schema_migrations
  where version = '20270129000000' and name = 'mcp_codex_local';
commit;
