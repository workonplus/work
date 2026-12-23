begin;
-- 20261226040000_tg_bot_life의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 봇 Edge(tg-bot)가 생활 명령을 쓰고 있으면 먼저 Edge를 되돌린다.
-- 하는 것: 도구 함수 다섯을 20261226000000이 만든 것과 같은 'NOT_READY' 자리로 되돌리고(같은 이름·인자·INVOKER·search_path ''·실행권), 도우미 둘과 기록 1행을 지운다.
-- 습관·식물·노트·기록 줄은 하나도 바꾸지 않는다(봇이 이미 적은 줄도 그대로 — 앱에서 보이고 고칠 수 있다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226040000' and name = 'tg_bot_life') <> 1 then
    raise exception 'TG_BOT_LIFE_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

create or replace function private.app_mcp_w_tgb_habits_week(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_habits_week(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habits_week(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_habit_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_habit_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habit_set(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_plants_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_plants_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plants_list(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_plant_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_plant_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_add(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_plant_record_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_plant_record_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_record_add(jsonb) to authenticated;

drop function private.app_mcp_w_tgb_life_day(jsonb, text);
drop function private.app_mcp_w_tgb_plant_ctx(uuid);
delete from supabase_migrations.schema_migrations where version = '20261226040000' and name = 'tg_bot_life';
commit;
