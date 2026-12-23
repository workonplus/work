begin;
-- 텔레그램 보내기 2단계 PR7(요청 #4636, 설계 docs/design/tg-send-2.md 2.4·8.1·11절): 계획된 옛 길 정리 — 1단계 '바로 보내기' 도구 갈래를 닫는다.
--
-- 무엇:
--   1) private.app_mcp_w_tg_send(jsonb): 속 이름 web2_tg_send 갈래. 줄을 세우지 않고 늘 거절한다(허용된 연결은 USE_PREPARE, 허용 안 된 연결은 앞과 같은 거절).
--      정의는 20261215030000_tg_send_db가 마지막이다(그 뒤 migration은 이 함수를 바꾸지 않음 — 아래 md5로 확인).
--   2) private.app_tg_send_enqueue(uuid,text,bigint[]): 1)만 부르던 옛 줄 세우기 함수. authenticated 실행 권한을 거둔다(본문은 그대로, 지우지 않음).
-- 그대로: 새 2단계(초안·확인·안 보냄·보낸 기록), 화면 [보내기](app_tg_send_app_confirm), 이미 줄에 선 일(app_tg_send_claim), 도구 이름 목록·갈래·호출 기록 제약(옛 기록이 남아 있음).
-- 권한: 좁히기만 한다. 표·칸·정책·RLS·트리거·행 변경 없음.
-- 짝: docs/20261223120000_tg_send_close_old.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223120000')
     or (select count(*) from supabase_migrations.schema_migrations where version in ('20261215030000', '20261217140000', '20261218190000')) <> 3
     or to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)') is null
     or to_regprocedure('private.app_mcp_w_tg_send_confirm(jsonb)') is null
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tg_send(jsonb)') and not prosecdef and md5(prosrc) = '240bb619fa427aa891a71c3f5499b106' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_tg_send_enqueue(uuid,text,bigint[])') and prosecdef and md5(prosrc) = '6d67e102ca24aa1e77e92b6bbc721d60' and proconfig = array['search_path=""']) <> 1 then
    raise exception 'TG_SEND_CLOSE_OLD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function private.app_mcp_w_tg_send(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ready text;
begin
  -- 허용되지 않은 연결은 앞과 같은 거절(NOT_ALLOWED 등), 허용된 연결은 늘 USE_PREPARE. 아무것도 쓰지 않는다.
  v_ready := private.app_tg_send_ready(private.app_mcp_write_gate('web2_tg_send'), false);
  if v_ready <> 'ok' then
    raise exception using errcode = 'PT403', message = v_ready;
  end if;
  raise exception using errcode = 'PT403', message = 'USE_PREPARE', hint = 'tg_send_prepare로 초안을 먼저 만드세요';
end
$$;
revoke all on function private.app_mcp_w_tg_send(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tg_send(jsonb) to authenticated;

revoke all on function private.app_tg_send_enqueue(uuid, text, bigint[]) from public, anon, authenticated, service_role;

-- 마지막 확인: 어긋나면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tg_send(jsonb)') and not prosecdef and md5(prosrc) = '750c6e4b91fd00a1aecc916ac5922885' and proconfig = array['search_path=""']) <> 1
     or not has_function_privilege('authenticated', to_regprocedure('private.app_mcp_w_tg_send(jsonb)'), 'execute')
     or has_function_privilege('anon', to_regprocedure('private.app_mcp_w_tg_send(jsonb)'), 'execute')
     or has_function_privilege('service_role', to_regprocedure('private.app_mcp_w_tg_send(jsonb)'), 'execute')
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_tg_send_enqueue(uuid,text,bigint[])') and prosecdef and md5(prosrc) = '6d67e102ca24aa1e77e92b6bbc721d60' and proconfig = array['search_path=""']) <> 1
     or has_function_privilege('authenticated', to_regprocedure('private.app_tg_send_enqueue(uuid,text,bigint[])'), 'execute')
     or has_function_privilege('anon', to_regprocedure('private.app_tg_send_enqueue(uuid,text,bigint[])'), 'execute')
     or has_function_privilege('service_role', to_regprocedure('private.app_tg_send_enqueue(uuid,text,bigint[])'), 'execute') then
    raise exception 'TG_SEND_CLOSE_OLD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223120000', 'tg_send_close_old', array['TGSEND2 PR7: private.app_mcp_w_tg_send(jsonb) no longer queues anything and always refuses (USE_PREPARE for allowed connections); execute on private.app_tg_send_enqueue(uuid,text,bigint[]) revoked from authenticated. Two-step draft/confirm, app confirm, claim, tables, policies and RLS unchanged.']);
commit;
