begin;
-- 20261226040000_tg_bot_life의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 봇 Edge(tg-bot)가 생활 명령을 쓰고 있으면 먼저 Edge를 되돌린다.
-- 하는 것: 되돌리기 함수(tgb_undo)를 바탕 판 원문으로 되살리고, 도구 함수 다섯을 20261226000000이 만든 것과 같은 'NOT_READY' 자리로 되돌리고(같은 이름·인자·INVOKER·search_path ''·실행권), 도우미 둘과 기록 1행을 지운다.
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

-- 되돌리기(tgb_undo)를 바탕 판(20261226000000) 원문 그대로 되살린다(습관·식물은 다시 NOT_READY).
create or replace function private.app_mcp_w_tgb_undo(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_kind text;
  v_id uuid;
  v_log public.app_mcp_write_log%rowtype;
  v_n integer := 0;
begin
  perform private.app_mcp_w_keys(p_args, array['kind', 'id', 'version', 'day']);
  v_ws := private.app_mcp_write_gate('tgb_undo');
  v_kind := private.app_mcp_w_text(p_args, 'kind', 20, false);
  -- 습관·식물 기록 줄의 되돌리기는 그 표를 아는 생활 migration이 채운다(이 판에는 없다).
  if v_kind in ('habit', 'plant_record') then
    raise exception using errcode = 'PT503', message = 'NOT_READY';
  end if;
  if v_kind is null or v_kind not in ('note', 'update', 'org_record', 'business_record', 'report') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
  -- 이 연결(client_key)이 만든 기록의 가장 새 만들기 줄. 10분이 지났거나 다른 연결·앱이 만든 것은 없는 것으로 답한다.
  select l.* into v_log
    from public.app_mcp_write_log l
    join public.app_mcp_clients c on c.workspace_id = l.workspace_id and c.client_key = l.client_key
   where l.workspace_id = v_ws and l.target_id = v_id and l.kind = v_kind and l.action = 'create'
     and l.undone_at is null and l.after_version is not null
     and l.called_at > pg_catalog.now() - interval '10 minutes'
     and c.client_id = coalesce((select auth.jwt()) ->> 'client_id', '') and c.kind = 'bot'
   order by l.called_at desc limit 1;
  if v_log.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- 가로챈 삭제(휴지통 트리거)는 0줄로 세어지므로, 지우기 전에 그 판의 기록이 보이는지 세고 지운 뒤에도 그 판이 보이면 바뀐 것으로 본다(앱 되돌리기와 같은 길).
  if v_kind in ('note', 'update') then
    select pg_catalog.count(*)::integer into v_n from public.app_notes n
     where n.id = v_id and n.workspace_id = v_ws and n.deleted_at is null and n.updated_at = v_log.after_version
       and n.kind = case v_kind when 'note' then 'note' else 'basket' end;
    if v_n = 1 then
      delete from public.app_notes n where n.id = v_id and n.workspace_id = v_ws and n.updated_at = v_log.after_version;
      if exists (select 1 from public.app_notes n where n.id = v_id and n.deleted_at is null) then v_n := 0; end if;
    end if;
  elsif v_kind = 'org_record' then
    select pg_catalog.count(*)::integer into v_n from public.app_suborganization_updates u
     where u.id = v_id and u.deleted_at is null and u.updated_at = v_log.after_version;
    if v_n = 1 then
      delete from public.app_suborganization_updates u where u.id = v_id and u.updated_at = v_log.after_version;
      if exists (select 1 from public.app_suborganization_updates u where u.id = v_id and u.deleted_at is null) then v_n := 0; end if;
    end if;
  elsif v_kind = 'report' then
    -- 사업 보고(회의 한 건): 앱 [삭제]와 같은 길 — 삭제 가로채기 트리거가 휴지통으로 보낸다.
    select pg_catalog.count(*)::integer into v_n from public.app_meetings m
     where m.id = v_id and m.workspace_id = v_ws and m.deleted_at is null and m.updated_at = v_log.after_version;
    if v_n = 1 then
      delete from public.app_meetings m where m.id = v_id and m.workspace_id = v_ws and m.updated_at = v_log.after_version;
      if exists (select 1 from public.app_meetings m where m.id = v_id and m.deleted_at is null) then v_n := 0; end if;
    end if;
  else
    select pg_catalog.count(*)::integer into v_n from public.app_business_records r
     where r.id = v_id and r.workspace_id = v_ws and r.deleted_at is null and r.updated_at = v_log.after_version;
    if v_n = 1 then
      delete from public.app_business_records r where r.id = v_id and r.workspace_id = v_ws and r.updated_at = v_log.after_version;
      if exists (select 1 from public.app_business_records r where r.id = v_id and r.deleted_at is null) then v_n := 0; end if;
    end if;
  end if;
  if v_n <> 1 then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  perform private.app_mcp_write_note(v_ws, 'tgb_undo', v_kind, v_id, null, 'undo', null, 0, 0, v_log.after_version);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'action', 'undo'));
end
$$;
revoke all on function private.app_mcp_w_tgb_undo(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_undo(jsonb) to authenticated;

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
