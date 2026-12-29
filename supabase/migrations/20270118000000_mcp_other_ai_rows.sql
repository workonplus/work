begin;
-- MCP-다른AI(요청 #5427, 설계 docs/design/mcp-other-ai.md 5절): AI 연결에 ChatGPT 줄 넣기.
-- 사용자 결정(일상어 요약): 2026-12-29 AI 연결에 다른 AI를 더한다. 읽기·쓰기 범위와 보호 장치는 Claude 연결과 같게. 추가 요금 없음.
--   Gemini는 우리 지역에서 열릴 때까지 미룬다 — 이 파일은 ChatGPT 하나만 넣는다.
-- 무엇: Claude 연결 줄이 이미 있는 운영자 작업공간(public.app_operator_features에서 통화(calls) 기능이 켜진 작업공간) 하나의 연결 표
--   public.app_mcp_clients에, Auth 'OAuth 앱'에 미리 등록해 둔 이름 'ChatGPT' 클라이언트의 일반 줄(kind 'general', 짧은 이름 chatgpt) 하나를 넣는다.
--     다른 이름의 클라이언트(Gemini 등)는 등록돼 있어도 넣지 않는다.
--   새 줄은 **꺼진 채**(enabled false)·**쓰기 꺼짐**(write_on false)·사진 도구 꺼짐·끊은 시각 없음. 켜기는 본인이 화면(내 프로필 › AI 연결)에서 한다.
--   읽을 영역 칸은 표의 처음 값 그대로(모두 켬 — 2026-12-17 사용자 결정, Claude 줄과 같음). 연결이 꺼져 있으면 문지기가 모든 호출을 거절한다.
-- 공개 저장소: 작업공간 ID·클라이언트 ID·비밀값을 이 파일에 쓰지 않는다. 클라이언트 id와 되돌아올 주소는 적용 때 auth.oauth_clients에서 읽는다.
-- 되돌아올 주소: 등록 값 하나를 글자 그대로 옮긴다(여러 주소·와일드카드 없음 — 표 검사가 쉼표·빈칸을 거절). 여기에 더해 공식 문서에 나온
--   모양일 때만 받는다(다른 곳으로 돌아가게 잘못 등록한 클라이언트는 넣지 않고 멈춘다):
--     ChatGPT — https://chatgpt.com/connector_platform_oauth_redirect 또는 https://chatgpt.com/connector/oauth/<연결 번호>
-- 멈춤(raise): 앞 단계 기록(20261217180000_mcp_clients·20261228100000_mcp_reading_read) 없음, 이번 기록 이미 있음, 운영자 작업공간의 Claude 줄이 정확히 1개가 아님,
--   같은 이름의 클라이언트가 둘 이상, 이름은 맞는데 되돌아올 주소 모양이 다름, 넣을 클라이언트가 없음,
--   짧은 이름 chatgpt 줄이나 그 클라이언트 id의 줄이 이미 있음, redirect_uris 칸이 text가 아님.
-- 바꾸지 않는 것: 표·칸·검사·정책·권한·함수·트리거·문지기, Claude 줄·텔레그램 봇 줄·사진 연결 줄, 옛 설정 표, 기록 표. 자료 1행만 넣는다.
--   AI 연결 함수(app_mcp_*)는 하나도 다시 만들지 않는다 — 20270116000000·20270117000000이 만든 판이 적용돼 있든 아니든 그대로 남는다(사전·사후 확인의 함수 해시로 견준다).
--   자동 클라이언트 등록(DCR)은 계속 끈다. 새 anon·PUBLIC 권한 없음.
-- 나중에 다른 AI를 더 넣을 때: 이 파일을 다시 쓰지 않는다(기록이 있어 멈춤). 같은 모양의 새 번호 migration을 따로 쓴다(설계 5절).
-- 짝: docs/20270118000000_mcp_other_ai_rows.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270118000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261217180000' and name = 'mcp_clients')
           or (version = '20261228100000' and name = 'mcp_reading_read')) <> 2
     or to_regclass('public.app_mcp_clients') is null
     or to_regclass('public.app_operator_features') is null
     or to_regclass('auth.oauth_clients') is null
     or (select format_type(a.atttypid, a.atttypmod) from pg_attribute a
          where a.attrelid = to_regclass('auth.oauth_clients') and a.attname = 'redirect_uris' and a.attnum > 0 and not a.attisdropped)
        is distinct from 'text' then
    raise exception 'MCP_OTHER_AI_PREREQUISITE_CHANGED; stop';
  end if;
  if (select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w) <> 1 then
    raise exception 'MCP_OTHER_AI_OPERATOR_CLAUDE_ROW_NOT_ONE; stop';
  end if;
  if (select count(*) from auth.oauth_clients o where o.client_name = 'ChatGPT' and o.deleted_at is null) > 1 then
    raise exception 'MCP_OTHER_AI_CLIENT_NAME_NOT_UNIQUE; stop';
  end if;
  if (select count(*) from auth.oauth_clients o where o.client_name = 'ChatGPT' and o.deleted_at is null)
       <> (select count(*) from auth.oauth_clients o where (o.client_name = 'ChatGPT' and o.deleted_at is null and o.redirect_uris ~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,200})$')) then
    raise exception 'MCP_OTHER_AI_REDIRECT_NOT_EXPECTED; stop';
  end if;
  if not exists (select 1 from auth.oauth_clients o where o.client_name = 'ChatGPT' and o.deleted_at is null) then
    raise exception 'MCP_OTHER_AI_NO_CLIENT; stop';
  end if;
  if exists (select 1 from public.app_mcp_clients c where c.client_key = 'chatgpt')
     or exists (select 1 from public.app_mcp_clients c join auth.oauth_clients o on o.id::text = c.client_id where o.client_name = 'ChatGPT' and o.deleted_at is null) then
    raise exception 'MCP_OTHER_AI_ROW_ALREADY_PRESENT; stop';
  end if;
end
$$;

insert into public.app_mcp_clients (workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on, photo_on, revoked_before)
select w.workspace_id, o.id::text, 'chatgpt', o.client_name, o.redirect_uris,
       'general', false, false, false, null
  from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w
  cross join auth.oauth_clients o
 where (o.client_name = 'ChatGPT' and o.deleted_at is null and o.redirect_uris ~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,200})$');

do $$
begin
  -- 넣은 줄 수 = 등록된 클라이언트 수(1), 모두 꺼짐·쓰기 꺼짐·안 끊김·일반 줄·그 운영자 작업공간. Claude 줄은 그대로 1개.
  if (select count(*) from public.app_mcp_clients c where c.client_key = 'chatgpt')
       <> (select count(*) from auth.oauth_clients o where o.client_name = 'ChatGPT' and o.deleted_at is null)
     or (select count(*) from public.app_mcp_clients c where c.client_key = 'chatgpt') <> 1
     or exists (select 1 from public.app_mcp_clients c where c.client_key = 'chatgpt'
                  and (c.enabled or c.write_on or c.photo_on or c.revoked_before is not null or c.kind <> 'general'
                       or c.workspace_id not in (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls'))
                       or not exists (select 1 from auth.oauth_clients o where o.id::text = c.client_id and o.redirect_uris = c.redirect_uri
                                         and o.client_name = c.name and o.deleted_at is null)))
     or (select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w) <> 1 then
    raise exception 'MCP_OTHER_AI_RESULT_DIFFERS; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270118000000', 'mcp_other_ai_rows', array['MCP other AI rows: for the sole operator workspace that already has the claude general row in public.app_mcp_clients (workspace with feature calls in app_operator_features), insert one general row for the pre-registered non-deleted auth.oauth_clients row named ChatGPT (client_key chatgpt), client id and single redirect uri read at apply time and accepted only in the documented shape; the new row is disabled with write off; stops if the prerequisites are missing, the operator claude row is not exactly one, the name is registered twice, the client has an unexpected redirect uri, no client is registered, or the row already exists; no table, column, policy, privilege, routine, trigger or other row is changed']);
commit;
