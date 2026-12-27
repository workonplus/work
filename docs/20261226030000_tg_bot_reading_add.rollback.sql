begin;
-- 20261226030000_tg_bot_reading_add의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 하는 것: 봇 도구 tgb_reading_add를 '아직 준비 안 됨' 자리로 되돌리고(봇에서 링크를 보내면 '준비 중'이라고 답한다), 주소 다듬기 함수와 기록 1행을 지운다.
-- 그대로 두는 것: 이미 저장한 글·메모 줄, 표·정책·권한, 다른 도구.
-- 자리 함수는 2-db(20261226000000)가 만든 것과 같은 동작(문지기 뒤 NOT_READY, SQLSTATE PT503)·같은 서명·같은 권한이다. 글자까지 같지는 않을 수 있다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226030000' and name = 'tg_bot_reading_add') <> 1 then
    raise exception 'TGB_READING_ADD_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

create or replace function private.app_mcp_w_tgb_reading_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_reading_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_reading_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_reading_add(jsonb) to authenticated;

drop function private.app_tgb_reading_url(text);
delete from supabase_migrations.schema_migrations where version = '20261226030000' and name = 'tg_bot_reading_add';
commit;
