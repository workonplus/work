begin;
-- TGBOT 지난 약속 [지킴]·[됐어] 봇 단추 열기(2026-12-24 사용자 결정). 설계: docs/design/tg-bot-db.md 13절, docs/design/ledger-commitment-auto.md A3.1.
-- 하는 것(넷, 모두 함수 다시 만들기 + 칸 처음 값 하나):
--   1) private.app_mcp_write_gate: 'tgb_commitment_close'만 따로 막던 줄(운영자 기능 표에 같은 이름 줄이 있어야 함 — 그 이름을 표가 받지 않아
--      모두 닫혀 있었다)을 뺀다. 별도 기능 이름은 만들지 않는다. 까닭: 이 도구는 봇 연결(kind='bot', 줄·켜기·쓰기 스위치 모두 SQL로만)만 쓰고,
--      봇 연결은 기능 키 tg_bot이 있는 작업공간에서만 문지기를 지난다 — 이미 운영자 작업공간 하나로 묶여 있다. 새 이름을 더하려면
--      기능 키 제약을 통째로 다시 만들어야 해서(25개 하나도 빼지 않기) 다른 migration과 엇갈릴 위험만 는다. 나머지 문지기 글자는 그대로다.
--   2) public.app_tg_bot_alert_state.promise_close_on: 처음 값을 켜짐으로, 있는 줄도 켜짐으로. 이 칸은 '끄는 스위치'로 남는다
--      (API 역할은 여전히 못 고친다 — SQL로 false를 넣은 작업공간만 CLOSED).
--   3) tgb_alerts_due·tgb_waiting_list: 줄이 없을 때 can_close를 켜짐으로(글자 하나씩).
--   4) tgb_commitment_close: 줄이 없으면 열림 + 되돌리기(to='undo', id = 닫을 때 받은 새 약속 id, 이 봇 연결이 10분 안에 닫은 것만).
--      실제 처리는 앱 단추와 같은 public.app_ledger_commitment_close / public.app_ledger_commitment_close_undo만 부른다
--      (주인만·기다리는 약속만·대체 아닌 것만, 옛 줄은 대체됨으로 남기고 새 줄을 더함, 지우기 없음). 원장 표를 이 함수가 직접 고치지 않는다.
-- 바뀌지 않는 것: 원장 표·정책·권한, 앱 단추, 봇이 아닌 연결(계속 NOT_ALLOWED), 함수 권한(앞 migration과 같은 회수·부여 줄을 그대로 다시 적는다), 기능 키 제약.
-- 승인형 DB workflow 확장 규칙 대상. 짝: docs/20261226060000_tgb_commitment_close_open.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version in ('20261226000000', '20261226010000')) <> 2
     or exists (select 1 from supabase_migrations.schema_migrations where version = '20261226060000') then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_PREREQUISITE_CHANGED: migration records; stop';
  end if;
  -- 다시 만들 네 함수가 앞 migration의 글자 그대로인지(그사이 다른 변경이 끼었으면 멈춘다).
  if not ((select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_write_gate(text)')) = '944a0c716cd7588052bdfa0eb656116a' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_alerts_due(jsonb)')) = 'a83b4489147409b00ca55afb2b29df03' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_waiting_list(jsonb)')) = 'caf1ce5a7019ffca74f7985c2a0adb73' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_commitment_close(jsonb)')) = 'ca702d748700df0bdbf8d624b28e6615') then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_PREREQUISITE_CHANGED: function source; stop';
  end if;
  if pg_catalog.to_regprocedure('public.app_ledger_commitment_close(uuid,text)') is null
     or pg_catalog.to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') is null then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_PREREQUISITE_CHANGED: ledger close functions; stop';
  end if;
end
$$;

-- 1) 쓰기 문지기: 'tgb_commitment_close' 따로 막기 줄만 뺀다.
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
  -- 지난 약속 닫기의 봇 판(tgb_commitment_close)은 따로 기능 이름을 두지 않는다. 봇 연결 줄 + 기능 키 tg_bot(위 검사)이 이미 운영자 작업공간 하나로 묶는다.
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

-- 2) 끄는 스위치: 처음 값 켜짐, 있는 줄도 켜짐(이 migration 전에는 문지기가 닫혀 있어 켜 둘 까닭이 없었다).
alter table public.app_tg_bot_alert_state alter column promise_close_on set default true;
update public.app_tg_bot_alert_state set promise_close_on = true where promise_close_on is distinct from true;

-- 3) 읽기 둘: 줄이 없을 때 can_close 켜짐.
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
    'waiting', pg_catalog.jsonb_build_object('count', v_count, 'hidden', coalesce(v_hidden, 0), 'fresh', v_fresh, 'can_close', coalesce(s.promise_close_on, true)),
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
    'hidden', coalesce(v_hidden, 0), 'can_close', coalesce(v_on, true)));
end
$$;
revoke all on function private.app_mcp_w_tgb_waiting_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_waiting_list(jsonb) to authenticated;

-- 4) [지킴]·[됐어]와 되돌리기.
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
  v_log_id uuid;
begin
  perform private.app_mcp_w_keys(p_args, array['id', 'to']);
  v_ws := private.app_mcp_write_gate('tgb_commitment_close');
  v_to := private.app_mcp_w_text(p_args, 'to', 12, false);
  if pg_catalog.jsonb_typeof(p_args -> 'id') is distinct from 'string'
     or (p_args ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or v_to is null or v_to not in ('fulfilled', 'cancelled', 'undo') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_id := (p_args ->> 'id')::uuid;
  -- 끄는 스위치(SQL로만 고친다). 줄이 없거나 켜져 있으면 열려 있고, 꺼 둔 작업공간만 CLOSED.
  if not coalesce((select s.promise_close_on from public.app_tg_bot_alert_state s where s.workspace_id = v_ws), true) then
    raise exception using errcode = 'PT403', message = 'CLOSED';
  end if;
  if v_to = 'undo' then
    -- 되돌리기: 이 봇 연결이 10분 안에 [지킴]·[됐어]로 만든 새 약속만(id = 닫을 때 받은 새 약속 id). 앱·다른 연결이 닫은 것, 10분 지난 것, 이미 되돌린 것은 없는 것으로 답한다.
    select l.id into v_log_id
      from public.app_mcp_write_log l
      join public.app_mcp_clients c on c.workspace_id = l.workspace_id and c.client_key = l.client_key
     where l.workspace_id = v_ws and l.target_id = v_id and l.tool = 'tgb_commitment_close' and l.kind = 'commitment' and l.action = 'close'
       and l.called_at > pg_catalog.now() - interval '10 minutes'
       and c.client_id = coalesce((select auth.jwt()) ->> 'client_id', '') and c.kind = 'bot'
       and not exists (select 1 from public.app_mcp_write_log u where u.workspace_id = v_ws and u.target_id = v_id
                        and u.tool = 'tgb_commitment_close' and u.action = 'undo')
     order by l.called_at desc limit 1;
    if v_log_id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    -- 실제 처리는 앱 알림 [되돌리기]와 같은 서버 함수 하나(새 약속은 폐기, 옛 약속은 기다림으로. 그사이 바뀌었으면 그 함수가 거절한다).
    begin
      v_out := public.app_ledger_commitment_close_undo(v_id);
    exception
      when sqlstate '55000' then raise exception using errcode = '40001', message = 'CHANGED';
      when sqlstate 'P0002' or sqlstate '42501' then raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end;
    select r.updated_at into v_after from public.app_ledger_records r where r.id = v_id and r.workspace_id = v_ws;
    perform private.app_mcp_write_note(v_ws, 'tgb_commitment_close', 'commitment', v_id, null, 'undo', null, 0, 0, v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'commitment', 'id', v_out ->> 'id',
      'ledger_id', v_out ->> 'restored', 'retired', v_out ->> 'retired', 'action', 'undo'));
  end if;
  -- 이 연결의 작업공간 것인지와 아직 닫을 수 있는지 먼저 본다(답을 봇 코드로 주려고. 같은 검사를 기존 함수가 잠금 뒤에 다시 한다).
  if not exists (select 1 from public.app_ledger_records r where r.id = v_id and r.workspace_id = v_ws) then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if not exists (select 1 from public.app_ledger_records r where r.id = v_id and r.workspace_id = v_ws and r.kind = 'commitment'
                  and r.commitment_status = 'waiting' and r.superseded_by is null and r.validity in ('current', 'needs_check')) then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  -- 실제 처리는 앱 단추와 같은 서버 함수 하나(주인만·기다리는 약속만·대체 아닌 것만, 옛 줄은 대체됨 + 새 줄 더하기).
  begin
    v_out := public.app_ledger_commitment_close(v_id, v_to);
  exception
    when sqlstate '55000' then raise exception using errcode = '40001', message = 'CHANGED';
    when sqlstate 'P0002' or sqlstate '42501' then raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end;
  select r.updated_at into v_after from public.app_ledger_records r where r.id = (v_out ->> 'id')::uuid and r.workspace_id = v_ws;
  perform private.app_mcp_write_note(v_ws, 'tgb_commitment_close', 'commitment', (v_out ->> 'id')::uuid, null, 'close', null, 0, 0, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'commitment', 'id', v_out ->> 'id',
    'ledger_id', v_out ->> 'ledger_id', 'replaced', v_out ->> 'replaced', 'status', v_to, 'version', v_after, 'action', 'close'));
end
$$;
revoke all on function private.app_mcp_w_tgb_commitment_close(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_commitment_close(jsonb) to authenticated;

do $$
begin
  if not ((select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_write_gate(text)')) = '446f054c4b71df6b63004cad81d3b79c' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_alerts_due(jsonb)')) = 'aac733e14419edb27cfa0a59e6df9c8e' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_waiting_list(jsonb)')) = '2b4d2317b188459cd134bb18826bfcdf' and (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_commitment_close(jsonb)')) = '5062dd27009b53288b49259d319b9a27') then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_POSTCHECK_FAILED: function source; stop';
  end if;
  if (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private' and p.proname in ('app_mcp_w_tgb_alerts_due', 'app_mcp_w_tgb_waiting_list', 'app_mcp_w_tgb_commitment_close')
         and not p.prosecdef and pg_catalog.has_function_privilege('authenticated', p.oid, 'execute')
         and not pg_catalog.has_function_privilege('anon', p.oid, 'execute') and not pg_catalog.has_function_privilege('service_role', p.oid, 'execute')) <> 3
     or pg_catalog.has_function_privilege('anon', 'private.app_mcp_write_gate(text)', 'execute')
     or pg_catalog.has_function_privilege('service_role', 'private.app_mcp_write_gate(text)', 'execute')
     or pg_catalog.has_column_privilege('authenticated', 'public.app_tg_bot_alert_state', 'promise_close_on', 'update')
     or pg_catalog.has_column_privilege('authenticated', 'public.app_tg_bot_alert_state', 'promise_close_on', 'insert')
     or exists (select 1 from public.app_tg_bot_alert_state s where s.promise_close_on is distinct from true) then
    raise exception 'TGB_COMMITMENT_CLOSE_OPEN_POSTCHECK_FAILED: privileges or switch; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations(version, name, statements)
values ('20261226060000', 'tgb_commitment_close_open', array['TGBOT commitment close open: write gate drops the tgb_commitment_close feature-name line (tg_bot key only), promise_close_on default true (SQL-only off switch), tgb_alerts_due/tgb_waiting_list can_close default true, tgb_commitment_close adds undo within 10 minutes through app_ledger_commitment_close_undo']);
commit;
