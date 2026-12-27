begin;
-- 20261226060000_tgb_commitment_close_open의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 다시 만들기라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 것: 네 함수를 앞 migration(20261226000000·20261226010000)의 글자 그대로 되돌리고, 스위치 칸 처음 값과 있는 줄을 꺼짐으로 돌리고, 기록 1행을 지운다.
-- 그 뒤: 봇의 [지킴]·[됐어]는 다시 닫힌다(문지기 NOT_ALLOWED). 앱 단추는 그대로다.
-- 사라지는 것: 없음. 이미 봇에서 닫은 약속은 원장에 그대로 남는다(되돌리려면 앱에서). 쓰기 기록(app_mcp_write_log)도 그대로 남는다.
-- 순서: 이 파일을 20261226010000_tgb_alerts·20261226000000_tg_bot_db의 rollback보다 먼저 실행한다(둘 다 이 기록이 있으면 멈춘다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226060000' and name = 'tgb_commitment_close_open') <> 1 then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version > '20261226060000' and version < '20261227000000' and (name like 'tg\_bot%' or name like 'tgb\_%')) then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_ROLLBACK_BLOCKED: later bot migrations applied';
  end if;
  if not ((select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_write_gate(text)')) = '446f054c4b71df6b63004cad81d3b79c' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_alerts_due(jsonb)')) = 'aac733e14419edb27cfa0a59e6df9c8e' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_waiting_list(jsonb)')) = '2b4d2317b188459cd134bb18826bfcdf' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_commitment_close(jsonb)')) = '5062dd27009b53288b49259d319b9a27') then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_ROLLBACK_BLOCKED: function source changed after this migration';
  end if;
end
$$;

create or replace function private.app_mcp_write_gate(p_tool text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c jsonb;
  v_ws uuid;
  v_key text;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if p_tool is null or (p_tool not in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit',
      'web2_trash', 'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit',
      'web2_attach_file', 'web2_attach_drive_file') and not (p_tool = any (private.app_mcp_write_ext_tools()))) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 읽기만 하는 봇 도구는 읽기 문지기로 넘긴다(읽기 기록·읽기 상한, 쓰기 스위치·쓰기 상한과 무관).
  if p_tool = any (private.app_mcp_tgb_read_tools()) then
    return private.app_mcp_gate(p_tool);
  end if;
  v_c := private.app_mcp_write_check(true);
  -- 봇 도구(tgb_*)는 봇 연결만(다른 연결에는 없는 도구와 같다). 봇 연결은 봇이 쓸 쓰기 도구 목록만(원장 쓰기·통화 고치기·텔레그램 보내기는 목록 밖).
  if (pg_catalog.left(p_tool, 4) = 'tgb_' and coalesce(v_c ->> 'kind', '') <> 'bot')
     or (v_c ->> 'kind' = 'bot' and not (p_tool = any (private.app_mcp_bot_write_tools()))) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if v_c ->> 'status' <> 'ok' then
    raise exception using errcode = 'PT403', message = v_c ->> 'status';
  end if;
  -- 지난 약속 닫기의 봇 판은 서버 스위치(운영자 기능 표의 같은 이름 줄, SQL로만)가 있는 작업공간만. 지금은 그 이름을 표가 받지 않아 모두 닫혀 있다.
  if p_tool = 'tgb_commitment_close' and not private.app_workspace_has_feature((v_c ->> 'workspace_id')::uuid, 'tgb_commitment_close') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := (v_c ->> 'workspace_id')::uuid;
  v_key := v_c ->> 'client_key';
  if (select pg_catalog.count(*) from public.app_mcp_write_log l
       where l.workspace_id = v_ws and l.client_key = v_key and l.called_at > pg_catalog.now() - interval '1 minute') >= 10
     or (select pg_catalog.count(*) from public.app_mcp_write_log l
       where l.workspace_id = v_ws and l.client_key = v_key and l.called_at >= v_day_start) >= 100 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return v_ws;
end
$$;
revoke all on function private.app_mcp_write_gate(text) from public, anon, service_role;
grant execute on function private.app_mcp_write_gate(text) to authenticated;

create or replace function private.app_mcp_w_tgb_alerts_due(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  s public.app_tg_bot_alert_state%rowtype;
  v_items jsonb;
  v_sent jsonb;
  v_fresh jsonb;
  v_count integer;
  v_hidden integer;
  v_last timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array[]::text[]);
  v_ws := private.app_mcp_tgb_read_gate('tgb_alerts_due');
  select st.* into s from public.app_tg_bot_alert_state st where st.workspace_id = v_ws;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'kind', k.kind, 'text', k.body, 'task_id', k.task_id, 'at', k.due_at)
           order by k.due_at), '[]'::jsonb) into v_items
    from (select i.id, i.kind, i.body, i.task_id, i.due_at from public.app_tg_bot_alert_items i
           where i.workspace_id = v_ws and i.state = 'waiting' and i.due_at <= pg_catalog.now() + interval '2 days'
           order by i.due_at limit 100) k;
  select coalesce(pg_catalog.jsonb_agg(k.alert_key), '[]'::jsonb) into v_sent
    from (select t.alert_key from public.app_tg_bot_alert_sent t
           where t.workspace_id = v_ws and t.state <> 'failed'
             and (t.at > pg_catalog.now() - interval '3 days' or t.alert_key like 'promise:%')
           order by t.at desc limit 1000) k;
  select pg_catalog.count(*)::integer into v_count
    from public.app_ledger_records r
   where r.workspace_id = v_ws and r.kind = 'commitment' and r.commitment_status = 'waiting'
     and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.follow_up_on < v_today;
  select pg_catalog.count(*) filter (where k.sensitivity = 'S2')::integer,
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title', private.app_mcp_clip(k.title, 200),
           'who', private.app_mcp_clip(k.counterparty, 40), 'due', k.follow_up_on) order by k.follow_up_on desc) filter (where k.sensitivity <> 'S2'), '[]'::jsonb)
    into v_hidden, v_fresh
    from (select r.id, r.title, r.counterparty, r.follow_up_on, r.sensitivity from public.app_ledger_records r
           where r.workspace_id = v_ws and r.kind = 'commitment' and r.commitment_status = 'waiting'
             and r.validity in ('current', 'needs_check') and r.superseded_by is null
             and r.follow_up_on < v_today and r.follow_up_on >= v_today - 14
             and not exists (select 1 from public.app_tg_bot_alert_sent t where t.workspace_id = v_ws and t.alert_key = 'promise:' || r.id::text)
           order by r.follow_up_on desc limit 20) k;
  select l.last_direct_at into v_last from public.app_tg_bot_links l where l.workspace_id = v_ws;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true,
    'prefs', coalesce(s.prefs, '{}'::jsonb), 'muted', coalesce(s.muted, '[]'::jsonb), 'items', v_items, 'sent', v_sent,
    'cache', case when s.day is null then null else pg_catalog.jsonb_build_object('day', s.day, 'fetched_at', s.day_fetched_at,
      'stale', s.day_stale, 'snapshot', s.day_snapshot) end,
    'waiting', pg_catalog.jsonb_build_object('count', v_count, 'hidden', coalesce(v_hidden, 0), 'fresh', v_fresh, 'can_close', coalesce(s.promise_close_on, false)),
    'last_direct_at', v_last));
end
$$;
revoke all on function private.app_mcp_w_tgb_alerts_due(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alerts_due(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_waiting_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_rows jsonb;
  v_count integer;
  v_hidden integer;
  v_on boolean;
begin
  perform private.app_mcp_w_keys(p_args, array[]::text[]);
  v_ws := private.app_mcp_tgb_read_gate('tgb_waiting_list');
  select pg_catalog.count(*) filter (where r.sensitivity <> 'S2')::integer, pg_catalog.count(*) filter (where r.sensitivity = 'S2')::integer
    into v_count, v_hidden
    from public.app_ledger_records r
   where r.workspace_id = v_ws and r.kind = 'commitment' and r.commitment_status = 'waiting'
     and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.follow_up_on < v_today;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title', private.app_mcp_clip(k.title, 200),
           'who', private.app_mcp_clip(k.counterparty, 40), 'due', k.follow_up_on) order by k.follow_up_on), '[]'::jsonb) into v_rows
    from (select r.id, r.title, r.counterparty, r.follow_up_on from public.app_ledger_records r
           where r.workspace_id = v_ws and r.kind = 'commitment' and r.commitment_status = 'waiting'
             and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.follow_up_on < v_today and r.sensitivity <> 'S2'
           order by r.follow_up_on limit 20) k;
  select st.promise_close_on into v_on from public.app_tg_bot_alert_state st where st.workspace_id = v_ws;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'rows', v_rows, 'count', coalesce(v_count, 0),
    'hidden', coalesce(v_hidden, 0), 'can_close', coalesce(v_on, false)));
end
$$;
revoke all on function private.app_mcp_w_tgb_waiting_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_waiting_list(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_commitment_close(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_to text;
  v_out jsonb;
  v_after timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array['id', 'to']);
  v_ws := private.app_mcp_write_gate('tgb_commitment_close');
  v_to := private.app_mcp_w_text(p_args, 'to', 12, false);
  if pg_catalog.jsonb_typeof(p_args -> 'id') is distinct from 'string'
     or (p_args ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or v_to is null or v_to not in ('fulfilled', 'cancelled') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_id := (p_args ->> 'id')::uuid;
  if not coalesce((select s.promise_close_on from public.app_tg_bot_alert_state s where s.workspace_id = v_ws), false) then
    raise exception using errcode = 'PT403', message = 'CLOSED';
  end if;
  -- 이 연결의 작업공간 것인지와 아직 닫을 수 있는지 먼저 본다(답을 봇 코드로 주려고. 같은 검사를 기존 함수가 잠금 뒤에 다시 한다).
  if not exists (select 1 from public.app_ledger_records r where r.id = v_id and r.workspace_id = v_ws) then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if not exists (select 1 from public.app_ledger_records r where r.id = v_id and r.workspace_id = v_ws and r.kind = 'commitment'
                  and r.commitment_status = 'waiting' and r.superseded_by is null and r.validity in ('current', 'needs_check')) then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  v_out := public.app_ledger_commitment_close(v_id, v_to);
  select r.updated_at into v_after from public.app_ledger_records r where r.id = (v_out ->> 'id')::uuid and r.workspace_id = v_ws;
  perform private.app_mcp_write_note(v_ws, 'tgb_commitment_close', 'commitment', (v_out ->> 'id')::uuid, null, 'close', null, 0, 0, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'commitment', 'id', v_out ->> 'id',
    'ledger_id', v_out ->> 'ledger_id', 'replaced', v_out ->> 'replaced', 'status', v_to, 'version', v_after, 'action', 'close'));
end
$$;
revoke all on function private.app_mcp_w_tgb_commitment_close(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_commitment_close(jsonb) to authenticated;

alter table public.app_tg_bot_alert_state alter column promise_close_on set default false;
update public.app_tg_bot_alert_state set promise_close_on = false where promise_close_on is distinct from false;

do $$
begin
  if not ((select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_write_gate(text)')) = '944a0c716cd7588052bdfa0eb656116a' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_alerts_due(jsonb)')) = 'a83b4489147409b00ca55afb2b29df03' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_waiting_list(jsonb)')) = 'caf1ce5a7019ffca74f7985c2a0adb73' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_commitment_close(jsonb)')) = 'ca702d748700df0bdbf8d624b28e6615') then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_ROLLBACK_FAILED: function source';
  end if;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20261226060000' and name = 'tgb_commitment_close_open';
commit;
