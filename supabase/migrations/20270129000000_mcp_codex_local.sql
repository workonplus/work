begin;
-- MCP-다른AI Codex(설계 docs/design/mcp-other-ai.md 10절): AI 연결에 '이 PC에서 도는 Codex' 줄 넣기.
-- 사용자 결정(일상어 요약): 2026-12-30 PC의 Codex도 AI 연결에 더한다. 읽기·쓰기 범위와 보호 장치는 다른 AI 연결과 같게.
-- 무엇 ① 되돌아올 주소 검사(app_mcp_clients_redirect_check)에 예외 하나를 더한다: 짧은 이름 codex인 일반 줄(kind 'general')의 이 PC 안 주소 하나.
--     왜: Codex는 PC에서 도는 프로그램이라 로그인 뒤 돌아갈 곳이 그 PC 안(127.0.0.1)이다. 표는 지금까지 https만 받아 이 줄을 넣을 수 없다.
--     주소는 정규식이 아니라 글자 전체(번호·길까지)를 = 로 견준다 — 다른 번호·localhost·뒤에 / 하나 더한 것도 거절. 다른 짧은 이름은 전처럼 https만이다.
--     앞쪽 조건(9~500자·https·쉼표와 빈칸 없음)은 20261217180000 원본 글자 그대로다.
-- 무엇 ② Claude 연결 줄이 이미 있는 운영자 작업공간(public.app_operator_features에서 통화(calls) 기능이 켜진 작업공간) 하나의 연결 표에,
--     Auth 'OAuth 앱'에 미리 등록해 둔 이름 'Codex' 클라이언트의 일반 줄(kind 'general', 짧은 이름 codex) 하나를 넣는다.
--   새 줄은 **꺼진 채**(enabled false)·**쓰기 꺼짐**(write_on false)·사진 도구 꺼짐·끊은 시각 없음. 켜기는 본인이 화면(내 프로필 › AI 연결)에서 한다.
--   읽을 영역 칸은 표의 처음 값 그대로(Claude·ChatGPT 줄과 같음). 연결이 꺼져 있으면 문지기가 모든 호출을 거절한다.
-- 공개 저장소: 작업공간 ID·클라이언트 ID·비밀값을 이 파일에 쓰지 않는다. 클라이언트 id는 적용 때 auth.oauth_clients에서 읽는다.
-- 멈춤(raise):
--   앞 단계 기록(20261217180000_mcp_clients·20261228100000_mcp_reading_read) 없음·이번 기록 이미 있음·redirect_uris 칸이 text가 아님 — 딛고 선 모양이 다름,
--   주소 검사가 원본과 글자 하나라도 다름 — 다른 migration이 먼저 바꿨으면 그 판을 덮어쓰지 않는다,
--   운영자 작업공간의 Claude 줄이 정확히 1개가 아님 — 어느 작업공간인지 정할 수 없음,
--   이름 'Codex' 클라이언트가 둘 이상 — 어느 것인지 짐작하지 않음, 주소가 정한 글자와 다름 — 다른 곳으로 돌아가게 잘못 등록한 것, 클라이언트가 없음,
--   짧은 이름 codex 줄이나 그 클라이언트 id의 줄이 이미 있음.
-- 바꾸지 않는 것: 표의 칸·나머지 검사·정책·권한·함수·트리거·문지기, Claude·ChatGPT·텔레그램 봇·사진 연결 줄, 옛 설정 표, 기록 표(사전·사후 확인의 해시로 견준다).
--   자동 클라이언트 등록(DCR)은 계속 끈다. 새 anon·PUBLIC 권한 없음.
-- 잠금: 검사를 보고 바꾸는 사이 다른 쓰기가 끼지 않게 연결 표만 짧게 잠근다. 5초 안에 못 잡으면 멈춘다(그대로 다시 실행하면 됨).
-- 짝: docs/20270129000000_mcp_codex_local.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_mcp_clients in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270129000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261217180000' and name = 'mcp_clients') or (version = '20261228100000' and name = 'mcp_reading_read')) <> 2
     or to_regclass('public.app_operator_features') is null
     or to_regclass('auth.oauth_clients') is null
     or (select format_type(a.atttypid, a.atttypmod) from pg_attribute a
          where a.attrelid = to_regclass('auth.oauth_clients') and a.attname = 'redirect_uris' and a.attnum > 0 and not a.attisdropped)
        is distinct from 'text' then
    raise exception 'MCP_CODEX_PREREQUISITE_CHANGED; stop';
  end if;
  if not ((select count(*) from pg_constraint k where k.conrelid = to_regclass('public.app_mcp_clients') and k.conname = 'app_mcp_clients_redirect_check' and k.contype = 'c' and k.convalidated and pg_get_constraintdef(k.oid) = 'CHECK ((((char_length(redirect_uri) >= 9) AND (char_length(redirect_uri) <= 500)) AND (redirect_uri ~ ''^https://[^[:space:][:cntrl:],]+$''::text)))') = 1) then
    raise exception 'MCP_CODEX_REDIRECT_CHECK_CHANGED; stop';
  end if;
  if (select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w) <> 1 then
    raise exception 'MCP_CODEX_OPERATOR_CLAUDE_ROW_NOT_ONE; stop';
  end if;
  if (select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null) > 1 then
    raise exception 'MCP_CODEX_CLIENT_NAME_NOT_UNIQUE; stop';
  end if;
  if (select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null)
       <> (select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null and o.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA') then
    raise exception 'MCP_CODEX_REDIRECT_NOT_EXPECTED; stop';
  end if;
  if not exists (select 1 from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null) then
    raise exception 'MCP_CODEX_NO_CLIENT; stop';
  end if;
  if exists (select 1 from public.app_mcp_clients c where c.client_key = 'codex')
     or exists (select 1 from public.app_mcp_clients c join auth.oauth_clients o on o.id::text = c.client_id where o.client_name = 'Codex' and o.deleted_at is null) then
    raise exception 'MCP_CODEX_ROW_ALREADY_PRESENT; stop';
  end if;
end
$$;

-- 앞 조건은 원본 그대로, or 뒤가 이번에 더한 예외 하나. 새 검사는 있는 줄 전부를 다시 본다(not valid 없음).
alter table public.app_mcp_clients drop constraint app_mcp_clients_redirect_check;
alter table public.app_mcp_clients add constraint app_mcp_clients_redirect_check check (
  (char_length(redirect_uri) between 9 and 500 and redirect_uri ~ '^https://[^[:space:][:cntrl:],]+$')
  or (client_key = 'codex' and kind = 'general' and redirect_uri = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA'));

insert into public.app_mcp_clients (workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on, photo_on, revoked_before)
select w.workspace_id, o.id::text, 'codex', o.client_name, o.redirect_uris,
       'general', false, false, false, null
  from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w
  cross join auth.oauth_clients o
 where o.client_name = 'Codex' and o.deleted_at is null and o.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA';

do $$
begin
  -- 넣은 줄 정확히 1개, 꺼짐·쓰기 꺼짐·안 끊김·일반 줄·그 운영자 작업공간·Auth 등록 값과 같음. 주소 검사는 기대한 글자. Claude 줄은 그대로 1개.
  if (select count(*) from public.app_mcp_clients c where c.client_key = 'codex') <> 1
     or exists (select 1 from public.app_mcp_clients c where c.client_key = 'codex'
                  and (c.enabled or c.write_on or c.photo_on or c.revoked_before is not null or c.kind <> 'general'
                       or c.workspace_id not in (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls'))
                       or not exists (select 1 from auth.oauth_clients o where o.id::text = c.client_id and o.redirect_uris = c.redirect_uri
                                         and o.client_name = c.name and o.deleted_at is null)))
     or not ((select count(*) from pg_constraint k where k.conrelid = to_regclass('public.app_mcp_clients') and k.conname = 'app_mcp_clients_redirect_check' and k.contype = 'c' and k.convalidated and pg_get_constraintdef(k.oid) = 'CHECK (((((char_length(redirect_uri) >= 9) AND (char_length(redirect_uri) <= 500)) AND (redirect_uri ~ ''^https://[^[:space:][:cntrl:],]+$''::text)) OR ((client_key = ''codex''::text) AND (kind = ''general''::text) AND (redirect_uri = ''http://127.0.0.1:55437/callback/Xr0K-B7IDGHA''::text))))') = 1)
     or (select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w) <> 1 then
    raise exception 'MCP_CODEX_RESULT_DIFFERS; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270129000000', 'mcp_codex_local', array['MCP Codex on this PC: replace the check app_mcp_clients_redirect_check on public.app_mcp_clients with the original https-only condition or one exact loopback callback address for a general row with client_key codex, after comparing the stored definition with the original; for the sole operator workspace that already has the claude general row (workspace with feature calls in app_operator_features), insert one general row for the pre-registered non-deleted auth.oauth_clients row named Codex, client id read at apply time and accepted only with that exact address; the new row is disabled with write off; stops if the prerequisites or the stored check differ, the operator claude row is not exactly one, the name is registered twice, the client has another redirect uri, no client is registered, or the row already exists; no column, policy, privilege, routine, trigger, other check or other row is changed']);
commit;
