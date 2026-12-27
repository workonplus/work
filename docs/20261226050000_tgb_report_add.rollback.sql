begin;
-- 20261226050000_tgb_report_add의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 원문 되돌리기라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: private.app_mcp_w_tgb_report_add(jsonb)를 다시 NOT_READY 자리로 만들고(같은 이름·서명·INVOKER·search_path '' — 실행권 authenticated만 그대로),
--   몸통 private.app_mcp_w_report_body(uuid, text, jsonb)를 지우고, 기록 1행을 지운다. 되돌린 뒤 봇의 `보고`는 "아직 준비 중"으로 답한다.
-- 자리 원문은 20261226000000이 만든 자리와 같은 뜻(SQLSTATE PT503·NOT_READY)이다. 글자가 한 자라도 같아야 하면 그 파일의 자리 원문으로 바꿔 넣는다.
-- 그사이 봇으로 만든 보고·단 사업영역·조직 연결은 그대로 남는다(자료는 건드리지 않음 — 지울 것은 앱 휴지통에서).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226050000' and name = 'tgb_report_add') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)') and not prosecdef and md5(prosrc) = 'fe59f9de3917c58008c5121144536c3a') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)') and not prosecdef and md5(prosrc) = '1f2ee41bf9697a6a81fbfdff03d98486') <> 1 then
    raise exception 'TGB_REPORT_ADD_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
end
$$;

create or replace function private.app_mcp_w_tgb_report_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_report_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_report_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_report_add(jsonb) to authenticated;

drop function private.app_mcp_w_report_body(uuid, text, jsonb);

delete from supabase_migrations.schema_migrations where version = '20261226050000' and name = 'tgb_report_add';
commit;
