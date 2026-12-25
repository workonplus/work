begin;
-- 20261226010000_tgb_alerts의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표·함수 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 먼저 할 것: 예약 web2_tgb_alert_tick이 있으면 20261226010100_tgb_alert_cron의 rollback을 먼저 실행한다(있으면 여기서 멈춘다).
-- 하는 것: 도구 함수 여덟 개를 앞 단계(20261226000000)의 NOT_READY 자리로 되돌리고, 깨우기 함수와 알림 장부 표 셋을 지우고, 기록 1행을 지운다.
-- 사라지는 것: 알림 설정·예약된 알림(알림 HH:MM 글)·보냄 표시·하루치 복사본. 노트·조직·원장·구글 할 일·일정은 바뀌지 않는다.
--   이미 [지킴]·[됐어]로 닫은 약속은 원장에 그대로 남는다(되돌리려면 앱에서).
-- 예약된 알림이 남아 있으면 멈춘다. 지워도 된다고 정한 뒤 아래 확인 줄을 고쳐 다시 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226010000' and name = 'tgb_alerts') <> 1 then
    raise exception 'TGB_ALERTS_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226010100')
     or exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick') then
    raise exception 'TGB_ALERTS_ROLLBACK_BLOCKED: roll back 20261226010100_tgb_alert_cron first';
  end if;
  -- 지난 약속 봇 단추 열기(20261226060000)가 이 파일의 함수 셋과 스위치 칸을 고쳤다. 그 되돌리기가 먼저다.
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226060000') then
    raise exception 'TGB_ALERTS_ROLLBACK_BLOCKED: roll back 20261226060000_tgb_commitment_close_open first';
  end if;
  -- 일정 전 한 장(20261229080000)이 tgb_meeting_brief를 넓혔다. 그 되돌리기가 먼저다.
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229080000') then
    raise exception 'TGB_ALERTS_ROLLBACK_BLOCKED: roll back 20261229080000_tgb_event_sheet first';
  end if;
  lock table public.app_tg_bot_alert_items in access exclusive mode;
  if exists (select 1 from public.app_tg_bot_alert_items where state = 'waiting') then
    raise exception 'TGB_ALERTS_ROLLBACK_BLOCKED: waiting alerts exist';
  end if;
end
$$;

-- 도구 함수 여덟 개를 NOT_READY 자리로(앞 단계와 같은 모양: 문지기를 먼저 지나고 PT503).
create or replace function private.app_mcp_w_tgb_alerts_get(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_alerts_get');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_alerts_due(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_alerts_due');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_waiting_list(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_waiting_list');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_meeting_brief(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_meeting_brief');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_alerts_set(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_write_gate('tgb_alerts_set');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_alert_time_set(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_write_gate('tgb_alert_time_set');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_alert_mark(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_write_gate('tgb_alert_mark');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
create or replace function private.app_mcp_w_tgb_commitment_close(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.app_mcp_write_gate('tgb_commitment_close');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;

drop function if exists public.app_tg_bot_alerts_wake();
drop table if exists public.app_tg_bot_alert_sent;
drop table if exists public.app_tg_bot_alert_items;
drop table if exists public.app_tg_bot_alert_state;
delete from supabase_migrations.schema_migrations where version = '20261226010000' and name = 'tgb_alerts';
commit;
