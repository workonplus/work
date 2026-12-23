begin;
-- TGBOT 6-alerts: 텔레그램 봇이 먼저 알려 주기의 DB(설계 docs/design/tg-bot-commands.md 2.5절·10절, 약속 docs/design/tg-bot-build.md 2절).
-- 앞 단계: 20261226000000_tg_bot_db(봇 연결 종류 bot, tgb_* 도구 이름과 NOT_READY 자리, 읽기 문지기 private.app_mcp_tgb_read_gate,
--   표 app_tg_bot_links). 이 파일은 그 자리 여덟 개만 채우고 알림 장부 표 셋과 깨우기 함수 하나를 만든다.
--
-- 무엇:
--   표 셋(모두 RLS 켬, 주인만):
--     app_tg_bot_alert_state  작업공간마다 한 줄 — 알림 설정(바꾼 것만), '이 회의 그만' 목록, 하루치 달력·할 일 복사본, 다음에 깰 시각,
--                             [지킴]·[됐어] 스위치(promise_close_on, SQL로만 켠다 — API 역할은 이 칸을 못 고친다. 처음 값 꺼짐).
--     app_tg_bot_alert_items  예약(알림 HH:MM 글, 할 일 시각). 글은 200자까지.
--     app_tg_bot_alert_sent   보낸 알림 열쇠(종류 + 대상 + 시각) — 유일 칸으로 같은 알림을 한 번만 잡는다. 본문 없음.
--   도구 함수 여덟(자리 채우기, SECURITY INVOKER·search_path 빈칸·첫 줄 문지기):
--     읽기(private.app_mcp_tgb_read_gate): tgb_alerts_get · tgb_alerts_due · tgb_waiting_list · tgb_meeting_brief
--     쓰기(private.app_mcp_write_gate):   tgb_alerts_set · tgb_alert_time_set · tgb_alert_mark · tgb_commitment_close
--   깨우기 함수 하나: public.app_tg_bot_alerts_wake() — 서버 키 전용(SECURITY DEFINER). 깰 시각이 된 작업공간 id만 돌려준다
--     (알림 장부의 시각과 봇 연결 줄의 켜짐·마지막 직접 사용 시각만 읽는다. 기록 표·알림 글·복사본은 읽지 않는다).
--     30일 동안 직접 쓴 적이 없는 연결은 깨우지 않는다(자동 잠금 — 알림도 멈춤).
-- 예약은 읽기만: 예약 실행이 부르는 tgb_alert_mark는 알림 장부(보냄 표시·복사본·깰 시각·예약 상태)만 바꾼다. 기록 표에 쓰지 않는다.
--   그래서 쓰기 기록(app_mcp_write_log)에 남기지 않고 쓰기 상한(1분 10·하루 100)에도 세지 않는다.
--   사용자가 직접 한 tgb_alerts_set·tgb_alert_time_set·tgb_commitment_close는 쓰기 기록에 한 줄 남긴다(상한에 셈).
-- tgb_commitment_close: 앱의 public.app_ledger_commitment_close(주인만·기다리는 약속만·대체됨 방식)를 그대로 부른다. 규칙을 따로 두지 않는다.
--   CC·사용자 확인 전이라 스위치(promise_close_on)가 꺼져 있으면 CLOSED로 거절한다.
-- 가족·통화: 이 함수들은 가족·통화 표를 읽지 않는다. 약속 글은 민감도 S2면 알림에 넣지 않고 수만 센다.
-- 안 하는 것: 기존 표·칸·정책·권한·트리거·예약 변경, 문지기·입구(app_mcp_write·app_mcp_write_ext) 변경, anon·PUBLIC 권한, rtw 객체,
--   cron 예약(바깥 주소 호출이 있어 20261226010100_tgb_alert_cron — SQL Editor 전용 — 으로 나눔).
-- 짝: docs/20261226010000_tgb_alerts.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226010000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000') <> 1
     or to_regclass('public.app_tg_bot_alert_state') is not null
     or to_regclass('public.app_tg_bot_alert_items') is not null
     or to_regclass('public.app_tg_bot_alert_sent') is not null
     or to_regprocedure('public.app_tg_bot_alerts_wake()') is not null
     or to_regprocedure('private.app_mcp_tgb_read_gate(text)') is null
     or to_regprocedure('private.app_mcp_write_gate(text)') is null
     or to_regprocedure('private.app_mcp_w_keys(jsonb,text[])') is null
     or to_regprocedure('private.app_mcp_w_text(jsonb,text,integer,boolean)') is null
     or to_regprocedure('private.app_mcp_clip(text,integer)') is null
     or to_regprocedure('private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)') is null
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or to_regprocedure('public.app_ledger_commitment_close(uuid,text)') is null
     -- 채울 자리 여덟 개가 앞 단계에서 만들어져 있어야 한다.
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'private' and not p.prosecdef
            and p.proname in ('app_mcp_w_tgb_alerts_get', 'app_mcp_w_tgb_alerts_set', 'app_mcp_w_tgb_alert_time_set', 'app_mcp_w_tgb_alerts_due',
              'app_mcp_w_tgb_alert_mark', 'app_mcp_w_tgb_waiting_list', 'app_mcp_w_tgb_commitment_close', 'app_mcp_w_tgb_meeting_brief')) <> 8
     -- 봇 연결 줄의 칸(깨우기·잠금 안내가 읽음).
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_tg_bot_links') and not attisdropped
           and attname in ('workspace_id', 'enabled', 'tg_chat_id', 'linked_at', 'last_direct_at')) <> 5
     -- 쓰기 기록 표가 새 종류·동작을 받는다.
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_mcp_write_log') and contype = 'c'
           and ((conname = 'app_mcp_write_log_tool_check' and pg_get_constraintdef(oid) ~ 'tgb_commitment_close' and pg_get_constraintdef(oid) ~ 'tgb_alert_time_set')
             or (conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(oid) ~ '''alert''' and pg_get_constraintdef(oid) ~ '''commitment''')
             or (conname = 'app_mcp_write_log_action_check' and pg_get_constraintdef(oid) ~ '''set''' and pg_get_constraintdef(oid) ~ '''close'''))) <> 3
     or to_regclass('public.app_ledger_records') is null
     or to_regclass('public.app_suborganizations') is null
     or to_regclass('public.app_suborganization_updates') is null
     or to_regclass('public.app_business_records') is null
     or to_regclass('public.app_spaces') is null then
    raise exception 'TGB_ALERTS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 표 ------------------------------------------------------------------------------------------------
create table public.app_tg_bot_alert_state (
  workspace_id uuid primary key references public.app_workspaces(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  muted jsonb not null default '[]'::jsonb,
  day date,
  day_fetched_at timestamptz,
  day_stale boolean not null default false,
  day_snapshot jsonb,
  wake_at timestamptz,
  promise_close_on boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint app_tg_bot_alert_state_shape_check check (
    jsonb_typeof(prefs) = 'object' and octet_length(prefs::text) <= 2000
    and jsonb_typeof(muted) = 'array' and octet_length(muted::text) <= 20000
    and (day_snapshot is null or (jsonb_typeof(day_snapshot) = 'object' and octet_length(day_snapshot::text) <= 200000)))
);
create table public.app_tg_bot_alert_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  kind text not null,
  body text,
  task_id text,
  due_at timestamptz not null,
  state text not null default 'waiting',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_tg_bot_alert_items_kind_check check (kind in ('once', 'task')),
  constraint app_tg_bot_alert_items_state_check check (state in ('waiting', 'sent', 'done', 'cancelled', 'missed')),
  constraint app_tg_bot_alert_items_shape_check check (
    (kind = 'once' and body is not null and char_length(body) between 1 and 200 and task_id is null)
    or (kind = 'task' and body is null and task_id is not null and octet_length(task_id) between 1 and 200))
);
create index app_tg_bot_alert_items_due_idx on public.app_tg_bot_alert_items (workspace_id, state, due_at);
-- 할 일 하나에 기다리는 시각 알림 하나.
create unique index app_tg_bot_alert_items_task_unique on public.app_tg_bot_alert_items (workspace_id, task_id) where kind = 'task' and state = 'waiting';

create table public.app_tg_bot_alert_sent (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  alert_key text not null,
  state text not null default 'claimed',
  tries integer not null default 1,
  at timestamptz not null default now(),
  constraint app_tg_bot_alert_sent_pkey primary key (workspace_id, alert_key),
  constraint app_tg_bot_alert_sent_state_check check (state in ('claimed', 'failed', 'skipped')),
  constraint app_tg_bot_alert_sent_key_check check (alert_key ~ '^[a-z_]{3,12}:[A-Za-z0-9_.:@-]{1,180}$' and tries between 1 and 20)
);
create index app_tg_bot_alert_sent_at_idx on public.app_tg_bot_alert_sent (workspace_id, at);

alter table public.app_tg_bot_alert_state enable row level security;
alter table public.app_tg_bot_alert_items enable row level security;
alter table public.app_tg_bot_alert_sent enable row level security;
revoke all on table public.app_tg_bot_alert_state from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_alert_items from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_alert_sent from public, anon, authenticated, service_role;
-- 도구 함수가 SECURITY INVOKER라 주인(로그인한 사람)에게 표 권한이 있어야 한다. promise_close_on 칸은 넣기·고치기 권한에서 뺀다(SQL로만).
grant select on table public.app_tg_bot_alert_state to authenticated;
grant insert (workspace_id) on table public.app_tg_bot_alert_state to authenticated;
grant update (prefs, muted, day, day_fetched_at, day_stale, day_snapshot, wake_at, updated_at) on table public.app_tg_bot_alert_state to authenticated;
grant select, insert, update on table public.app_tg_bot_alert_items to authenticated;
grant select, insert, update, delete on table public.app_tg_bot_alert_sent to authenticated;
create policy tg_bot_alert_state_owner_all on public.app_tg_bot_alert_state for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
create policy tg_bot_alert_items_owner_all on public.app_tg_bot_alert_items for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
create policy tg_bot_alert_sent_owner_all on public.app_tg_bot_alert_sent for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));

-- 2) 읽기 도구 -------------------------------------------------------------------------------------------
-- tgb_alerts_get: 설정(바꾼 것만)과 기다리는 예약 목록. `알림`·`알림설정` 명령이 쓴다.
create or replace function private.app_mcp_w_tgb_alerts_get(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_prefs jsonb;
  v_items jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array[]::text[]);
  v_ws := private.app_mcp_tgb_read_gate('tgb_alerts_get');
  select s.prefs into v_prefs from public.app_tg_bot_alert_state s where s.workspace_id = v_ws;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'kind', k.kind, 'text', k.body, 'task_id', k.task_id, 'at', k.due_at)
           order by k.due_at), '[]'::jsonb) into v_items
    from (select i.id, i.kind, i.body, i.task_id, i.due_at from public.app_tg_bot_alert_items i
           where i.workspace_id = v_ws and i.state = 'waiting' order by i.due_at limit 50) k;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'prefs', coalesce(v_prefs, '{}'::jsonb), 'items', v_items));
end
$$;
revoke all on function private.app_mcp_w_tgb_alerts_get(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alerts_get(jsonb) to authenticated;

-- tgb_alerts_due: 예약 실행 한 판에 필요한 것 모두(한 번 읽기). 설정·그만 목록·이틀 안 예약·잡은 알림 열쇠·하루치 복사본·
--   새로 기한이 지난 약속(14일 안, 민감도 S2는 수만)·[지킴] 스위치·마지막 직접 사용 시각.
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

-- tgb_waiting_list: 기한이 지난 약속(앱 잊지 말기 '지난 약속'과 같은 조건). 민감도 S2는 글 없이 수만.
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

-- tgb_meeting_brief: 일정 제목에 이름(또는 별칭)이 들어 있는 담당조직을 찾아, 하나일 때만 그 조직의 최근 기록(기본 3개)과
--   제목에 이름이 들어 있는 사업의 가장 최근 기록 앞부분을 준다. 여럿이면 이름만 준다(짐작해 붙이지 않음).
create or replace function private.app_mcp_w_tgb_meeting_brief(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_title text;
  v_since timestamptz;
  v_limit integer;
  v_names jsonb;
  v_ids uuid[];
  v_records jsonb := '[]'::jsonb;
  v_last jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['title', 'since', 'limit']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_meeting_brief');
  v_title := pg_catalog.lower(private.app_mcp_w_text(p_args, 'title', 200, false));
  if v_title is null or (p_args ? 'since' and pg_catalog.jsonb_typeof(p_args -> 'since') <> 'string')
     or (p_args ? 'limit' and pg_catalog.jsonb_typeof(p_args -> 'limit') <> 'number') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_args ? 'since' then
    if (p_args ->> 'since') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,15}(Z|[+-][0-9]{2}:[0-9]{2})$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_since := (p_args ->> 'since')::timestamptz;
  end if;
  v_limit := greatest(1, least(coalesce((p_args ->> 'limit')::numeric::integer, 3), 8));
  select pg_catalog.array_agg(k.id order by k.name), coalesce(pg_catalog.jsonb_agg(private.app_mcp_clip(k.name, 100) order by k.name), '[]'::jsonb)
    into v_ids, v_names
    from (select o.id, o.name from public.app_suborganizations o
           where o.workspace_id = v_ws and o.deleted_at is null and o.active is not false
             and ((pg_catalog.char_length(pg_catalog.btrim(o.name)) >= 2 and pg_catalog.strpos(v_title, pg_catalog.lower(pg_catalog.btrim(o.name))) > 0)
               or exists (select 1 from pg_catalog.unnest(coalesce(o.aliases, '{}'::text[])) x
                           where pg_catalog.char_length(pg_catalog.btrim(x)) >= 2 and pg_catalog.strpos(v_title, pg_catalog.lower(pg_catalog.btrim(x))) > 0))
           order by o.name limit 5) k;
  if pg_catalog.cardinality(coalesce(v_ids, '{}'::uuid[])) = 1 then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', (k.occurred_at at time zone 'Asia/Seoul')::date,
             'text', private.app_mcp_clip(k.raw_text, 300)) order by k.occurred_at desc), '[]'::jsonb) into v_records
      from (select u.occurred_at, u.raw_text from public.app_suborganization_updates u
             where u.organization_id = v_ids[1] and u.deleted_at is null
               and u.occurred_at > coalesce(v_since, pg_catalog.now() - interval '90 days')
             order by u.occurred_at desc limit v_limit) k;
  end if;
  select pg_catalog.jsonb_build_object('date', k.day, 'text', private.app_mcp_clip(k.body, 300)) into v_last
    from (select r.day, r.body from public.app_business_records r
            join public.app_spaces sp on sp.id = r.space_id and sp.workspace_id = v_ws and sp.deleted_at is null
           where r.workspace_id = v_ws and r.deleted_at is null and r.day < (pg_catalog.now() at time zone 'Asia/Seoul')::date
             and pg_catalog.char_length(pg_catalog.btrim(sp.name)) >= 2 and pg_catalog.strpos(v_title, pg_catalog.lower(pg_catalog.btrim(sp.name))) > 0
           order by r.day desc, r.id limit 1) k;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'orgs', coalesce(v_names, '[]'::jsonb),
    'records', v_records, 'last', v_last));
end
$$;
revoke all on function private.app_mcp_w_tgb_meeting_brief(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_meeting_brief(jsonb) to authenticated;

-- 3) 쓰기 도구 -------------------------------------------------------------------------------------------
-- tgb_alerts_set: 종류 하나 켜기·끄기·시각({kind, on?, time?}) 또는 '이 회의 그만'({mute: 일정 id}). 바꾼 것만 저장한다.
create or replace function private.app_mcp_w_tgb_alerts_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_kind text;
  v_time text;
  v_mute text;
  v_one jsonb;
  v_prefs jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['kind', 'on', 'time', 'mute']);
  v_ws := private.app_mcp_write_gate('tgb_alerts_set');
  v_kind := private.app_mcp_w_text(p_args, 'kind', 20, false);
  v_time := private.app_mcp_w_text(p_args, 'time', 5, false);
  v_mute := private.app_mcp_w_text(p_args, 'mute', 180, false);
  if (v_kind is null) = (v_mute is null)
     or (v_mute is not null and (v_mute !~ '^[A-Za-z0-9_.@-]{1,180}$' or p_args ? 'on' or v_time is not null))
     or (v_kind is not null and (v_kind not in ('morning', 'prep_eve', 'prep_day', 'event', 'task', 'evening', 'waiting')
           or (not (p_args ? 'on') and v_time is null)
           or (p_args ? 'on' and pg_catalog.jsonb_typeof(p_args -> 'on') <> 'boolean')
           or (v_time is not null and (v_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or v_kind not in ('morning', 'prep_eve', 'evening', 'waiting'))))) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  insert into public.app_tg_bot_alert_state (workspace_id) values (v_ws) on conflict (workspace_id) do nothing;
  if v_mute is not null then
    -- 그만 목록은 최근 200개만 둔다(오래된 것부터 빠짐).
    update public.app_tg_bot_alert_state s
       set muted = (select coalesce(pg_catalog.jsonb_agg(k.v order by k.n), '[]'::jsonb)
                      from (select e.v, e.n from pg_catalog.jsonb_array_elements_text(s.muted) with ordinality e(v, n)
                             where e.v <> v_mute order by e.n desc limit 199) k) || pg_catalog.to_jsonb(v_mute),
           wake_at = pg_catalog.now(), updated_at = pg_catalog.now()
     where s.workspace_id = v_ws
     returning s.prefs into v_prefs;
  else
    v_one := case when p_args ? 'on' then pg_catalog.jsonb_build_object('on', p_args -> 'on') else '{}'::jsonb end
          || case when v_time is not null then pg_catalog.jsonb_build_object('time', v_time) else '{}'::jsonb end;
    update public.app_tg_bot_alert_state s
       set prefs = s.prefs || pg_catalog.jsonb_build_object(v_kind, coalesce(s.prefs -> v_kind, '{}'::jsonb) || v_one),
           wake_at = pg_catalog.now(), updated_at = pg_catalog.now()
     where s.workspace_id = v_ws
     returning s.prefs into v_prefs;
  end if;
  if v_prefs is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  perform private.app_mcp_write_note(v_ws, 'tgb_alerts_set', 'alert', null, null, 'set', null, 0, 0, null);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'alert', 'action', 'set', 'prefs', v_prefs));
end
$$;
revoke all on function private.app_mcp_w_tgb_alerts_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alerts_set(jsonb) to authenticated;

-- tgb_alert_time_set: 예약 만들기·옮기기·닫기. 사용자가 직접 한 것만 이 길로 온다(명령·단추·할 일 시각).
--   {text, at} 한 번 알림 새로 · {task_id, at} 할 일 시각(있으면 바꿈) · {id, at} 다시 걸기 · {id, plus_days} 며칠 뒤 같은 시각 ·
--   {id, state: done|cancelled} 닫기. 시각은 지금부터 366일 안, 기다리는 예약은 100개까지.
create or replace function private.app_mcp_w_tgb_alert_time_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_text text;
  v_task text;
  v_state text;
  v_at timestamptz;
  v_plus integer;
  v_out uuid;
  v_after timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array['id', 'text', 'task_id', 'at', 'plus_days', 'state']);
  v_ws := private.app_mcp_write_gate('tgb_alert_time_set');
  v_text := private.app_mcp_w_text(p_args, 'text', 200, false);
  v_task := private.app_mcp_w_text(p_args, 'task_id', 200, false);
  v_state := private.app_mcp_w_text(p_args, 'state', 12, false);
  if p_args ? 'id' then
    if pg_catalog.jsonb_typeof(p_args -> 'id') <> 'string'
       or (p_args ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_id := (p_args ->> 'id')::uuid;
  end if;
  if p_args ? 'at' then
    if pg_catalog.jsonb_typeof(p_args -> 'at') <> 'string'
       or (p_args ->> 'at') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,15}(Z|[+-][0-9]{2}:[0-9]{2})$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_at := (p_args ->> 'at')::timestamptz;
    if v_at < pg_catalog.now() - interval '1 minute' or v_at > pg_catalog.now() + interval '366 days' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
  end if;
  if p_args ? 'plus_days' then
    if pg_catalog.jsonb_typeof(p_args -> 'plus_days') <> 'number' or (p_args ->> 'plus_days') !~ '^[1-7]$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_plus := (p_args ->> 'plus_days')::integer;
  end if;
  -- 모양은 다섯 가지 중 하나여야 한다.
  if not coalesce(
       (v_id is null and v_text is not null and v_task is null and v_at is not null and v_plus is null and v_state is null)
    or (v_id is null and v_text is null and v_task is not null and v_at is not null and v_plus is null and v_state is null)
    or (v_id is not null and v_text is null and v_task is null and v_at is not null and v_plus is null and v_state is null)
    or (v_id is not null and v_text is null and v_task is null and v_at is null and v_plus is not null and v_state is null)
    or (v_id is not null and v_text is null and v_task is null and v_at is null and v_plus is null and v_state in ('done', 'cancelled')), false)
     or (v_task is not null and v_task ~ '[[:cntrl:]]') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  insert into public.app_tg_bot_alert_state (workspace_id) values (v_ws) on conflict (workspace_id) do nothing;
  if v_id is null then
    if (select pg_catalog.count(*) from public.app_tg_bot_alert_items i where i.workspace_id = v_ws and i.state = 'waiting') >= 100 then
      raise exception using errcode = '54000', message = 'FULL';
    end if;
    if v_task is not null then
      update public.app_tg_bot_alert_items i set due_at = v_at, updated_at = pg_catalog.clock_timestamp()
       where i.workspace_id = v_ws and i.kind = 'task' and i.task_id = v_task and i.state = 'waiting'
       returning i.id, i.updated_at into v_out, v_after;
    end if;
    if v_out is null then
      insert into public.app_tg_bot_alert_items (workspace_id, kind, body, task_id, due_at)
      values (v_ws, case when v_task is null then 'once' else 'task' end, v_text, v_task, v_at)
      returning id, updated_at into v_out, v_after;
    end if;
  elsif v_state is not null then
    update public.app_tg_bot_alert_items i set state = v_state, updated_at = pg_catalog.clock_timestamp()
     where i.id = v_id and i.workspace_id = v_ws and i.state in ('waiting', 'sent')
     returning i.id, i.updated_at into v_out, v_after;
  else
    -- 다시 걸기: 보낸 것·기다리는 것만. 며칠 뒤는 같은 시각으로.
    update public.app_tg_bot_alert_items i
       set due_at = coalesce(v_at, i.due_at + pg_catalog.make_interval(days => v_plus)), state = 'waiting', updated_at = pg_catalog.clock_timestamp()
     where i.id = v_id and i.workspace_id = v_ws and i.state in ('waiting', 'sent')
       and coalesce(v_at, i.due_at + pg_catalog.make_interval(days => v_plus)) > pg_catalog.now() - interval '1 minute'
     returning i.id, i.updated_at into v_out, v_after;
  end if;
  if v_out is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  update public.app_tg_bot_alert_state s set wake_at = pg_catalog.now(), updated_at = pg_catalog.now() where s.workspace_id = v_ws;
  perform private.app_mcp_write_note(v_ws, 'tgb_alert_time_set', 'alert', v_out, null, 'set', null, 0, 0, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'alert', 'id', v_out, 'version', v_after, 'action', 'set'));
end
$$;
revoke all on function private.app_mcp_w_tgb_alert_time_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alert_time_set(jsonb) to authenticated;

-- tgb_alert_mark: 알림 장부만 바꾼다(기록 표에 쓰지 않음 — 쓰기 기록·쓰기 상한에 세지 않는다). 한 번에 한 가지:
--   {claim, item?, promise?} 알림 열쇠 잡기(유일 칸 — 같은 알림은 한 번만). 예약·약속은 그 한 건이 아직 그대로인지 여기서 다시 본다.
--   {release} 보내지 못한 알림 풀기(35분 안에 잡은 것만) · {skip, item?} 시간을 넘겨 버림 · {cache:{day,snapshot}} 하루치 복사본 ·
--   {stale:true} 복사본 낡음 표시 · {wake} 다음에 깰 시각 · {item_done} 끝낸 할 일의 예약 닫기 · {item_move, at} 날짜를 옮긴 할 일의 예약 옮기기.
create or replace function private.app_mcp_w_tgb_alert_mark(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_key text;
  v_op text;
  v_item uuid;
  v_promise uuid;
  v_at timestamptz;
  v_n integer := 0;
  v_claimed boolean := false;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_time constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,15}(Z|[+-][0-9]{2}:[0-9]{2})$';
begin
  perform private.app_mcp_w_keys(p_args, array['claim', 'release', 'skip', 'item', 'promise', 'cache', 'stale', 'wake', 'item_done', 'item_move', 'at']);
  v_ws := private.app_mcp_write_gate('tgb_alert_mark');
  select pg_catalog.count(*)::integer, pg_catalog.min(k) into v_n, v_op
    from pg_catalog.jsonb_object_keys(p_args) k where k in ('claim', 'release', 'skip', 'cache', 'stale', 'wake', 'item_done', 'item_move');
  if v_n <> 1
     or exists (select 1 from pg_catalog.jsonb_each(p_args) e where e.key in ('claim', 'release', 'skip', 'item', 'promise', 'wake', 'item_done', 'item_move', 'at')
                 and pg_catalog.jsonb_typeof(e.value) <> 'string')
     or (p_args ? 'item' and (v_op not in ('claim', 'skip') or (p_args ->> 'item') !~ v_uuid))
     or (p_args ? 'promise' and (v_op <> 'claim' or (p_args ->> 'promise') !~ v_uuid))
     or (p_args ? 'at') <> (v_op = 'item_move')
     or (v_op in ('item_done', 'item_move') and (p_args ->> v_op) !~ v_uuid)
     or (v_op in ('wake', 'item_move') and (p_args ->> (case v_op when 'wake' then 'wake' else 'at' end)) !~ v_time)
     or (v_op = 'stale' and (p_args -> 'stale') <> 'true'::jsonb)
     or (v_op = 'cache' and (pg_catalog.jsonb_typeof(p_args -> 'cache') <> 'object'
           or pg_catalog.jsonb_typeof(p_args -> 'cache' -> 'snapshot') <> 'object'
           or coalesce(p_args -> 'cache' ->> 'day', '') not in (v_today::text, (v_today - 1)::text, (v_today + 1)::text))) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_key := p_args ->> v_op;
  if v_op in ('claim', 'release', 'skip') and v_key !~ '^[a-z_]{3,12}:[A-Za-z0-9_.:@-]{1,180}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_item := (p_args ->> 'item')::uuid;
  v_promise := (p_args ->> 'promise')::uuid;
  insert into public.app_tg_bot_alert_state (workspace_id) values (v_ws) on conflict (workspace_id) do nothing;

  if v_op = 'claim' then
    -- 예약: 열쇠가 그 예약의 것이고 아직 기다리는 중이어야 한다. 약속: 아직 기다리는 약속이고 기한이 지났어야 한다.
    if (v_item is not null and (pg_catalog.strpos(v_key, 'item:' || v_item::text || ':') <> 1
          or not exists (select 1 from public.app_tg_bot_alert_items i where i.id = v_item and i.workspace_id = v_ws and i.state = 'waiting'
                          and i.due_at <= pg_catalog.now() + interval '1 minute')))
       or (v_item is null and v_key like 'item:%')
       or (v_promise is not null and (v_key <> 'promise:' || v_promise::text
          or not exists (select 1 from public.app_ledger_records r where r.id = v_promise and r.workspace_id = v_ws and r.kind = 'commitment'
                          and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null
                          and r.follow_up_on < v_today)))
       or (v_promise is null and v_key like 'promise:%') then
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'claimed', false));
    end if;
    insert into public.app_tg_bot_alert_sent (workspace_id, alert_key) values (v_ws, v_key) on conflict (workspace_id, alert_key) do nothing;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      -- 보내지 못해 풀어 둔 것만 다시 잡는다(다섯 번까지).
      update public.app_tg_bot_alert_sent t set state = 'claimed', tries = t.tries + 1, at = pg_catalog.now()
       where t.workspace_id = v_ws and t.alert_key = v_key and t.state = 'failed' and t.tries < 5;
      get diagnostics v_n = row_count;
    end if;
    v_claimed := v_n = 1;
    if v_claimed and v_item is not null then
      update public.app_tg_bot_alert_items i set state = 'sent', updated_at = pg_catalog.clock_timestamp()
       where i.id = v_item and i.workspace_id = v_ws and i.state = 'waiting';
    end if;
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'claimed', v_claimed));
  elsif v_op = 'release' then
    update public.app_tg_bot_alert_sent t set state = 'failed'
     where t.workspace_id = v_ws and t.alert_key = v_key and t.state = 'claimed' and t.at > pg_catalog.now() - interval '35 minutes';
    get diagnostics v_n = row_count;
    if v_n = 1 and v_key ~ ('^item:[0-9a-f-]{36}:') then
      update public.app_tg_bot_alert_items i set state = 'waiting', updated_at = pg_catalog.clock_timestamp()
       where i.id = pg_catalog.substr(v_key, 6, 36)::uuid and i.workspace_id = v_ws and i.state = 'sent';
    end if;
    update public.app_tg_bot_alert_state s set wake_at = pg_catalog.now() where s.workspace_id = v_ws;
  elsif v_op = 'skip' then
    insert into public.app_tg_bot_alert_sent (workspace_id, alert_key, state) values (v_ws, v_key, 'skipped') on conflict (workspace_id, alert_key) do nothing;
    if v_item is not null then
      update public.app_tg_bot_alert_items i set state = 'missed', updated_at = pg_catalog.clock_timestamp()
       where i.id = v_item and i.workspace_id = v_ws and i.state = 'waiting' and i.due_at < pg_catalog.now() - interval '25 minutes';
    end if;
  elsif v_op = 'cache' then
    if pg_catalog.octet_length((p_args -> 'cache' -> 'snapshot')::text) > 200000 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    update public.app_tg_bot_alert_state s
       set day = (p_args -> 'cache' ->> 'day')::date, day_fetched_at = pg_catalog.now(), day_stale = false,
           day_snapshot = p_args -> 'cache' -> 'snapshot', updated_at = pg_catalog.now()
     where s.workspace_id = v_ws;
    -- 오래된 열쇠 청소: 약속 열쇠는 60일, 그 밖은 14일.
    delete from public.app_tg_bot_alert_sent t
     where t.workspace_id = v_ws and t.at < pg_catalog.now() - (case when t.alert_key like 'promise:%' then interval '60 days' else interval '14 days' end);
  elsif v_op = 'stale' then
    update public.app_tg_bot_alert_state s set day_stale = true, wake_at = pg_catalog.now() where s.workspace_id = v_ws;
  elsif v_op = 'wake' then
    v_at := (p_args ->> 'wake')::timestamptz;
    update public.app_tg_bot_alert_state s
       set wake_at = greatest(least(v_at, pg_catalog.now() + interval '1 day'), pg_catalog.now() + interval '1 minute')
     where s.workspace_id = v_ws;
  elsif v_op = 'item_done' then
    update public.app_tg_bot_alert_items i set state = 'done', updated_at = pg_catalog.clock_timestamp()
     where i.id = (p_args ->> 'item_done')::uuid and i.workspace_id = v_ws and i.kind = 'task' and i.state in ('waiting', 'sent');
  elsif v_op = 'item_move' then
    v_at := (p_args ->> 'at')::timestamptz;
    update public.app_tg_bot_alert_items i set due_at = v_at, state = 'waiting', updated_at = pg_catalog.clock_timestamp()
     where i.id = (p_args ->> 'item_move')::uuid and i.workspace_id = v_ws and i.kind = 'task' and i.state in ('waiting', 'sent')
       and v_at > pg_catalog.now() and v_at < pg_catalog.now() + interval '366 days';
  end if;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true));
end
$$;
revoke all on function private.app_mcp_w_tgb_alert_mark(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alert_mark(jsonb) to authenticated;

-- tgb_commitment_close: [지킴]·[됐어]. 스위치(promise_close_on, SQL로만)가 꺼져 있으면 CLOSED. 켜져 있으면 앱의 기존 함수
--   public.app_ledger_commitment_close를 그대로 부른다(주인만·기다리는 약속만·옛 약속은 대체됨 + 상태만 바꾼 새 약속). 규칙을 여기서 따로 정하지 않는다.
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

-- 4) 깨우기(서버 키 전용): 깰 시각이 된 작업공간 id 목록. 알림 장부의 시각과 봇 연결 줄의 켜짐·방 묶임·마지막 직접 사용 시각만 읽는다.
--    30일 동안 직접 보낸 명령·단추가 없으면 깨우지 않는다(자동 잠금 — 알림도 멈춤). 최대 500줄.
create function public.app_tg_bot_alerts_wake()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(k.workspace_id), '[]'::jsonb)
    from (select l.workspace_id
            from public.app_tg_bot_links l
            left join public.app_tg_bot_alert_state s on s.workspace_id = l.workspace_id
           where l.enabled is true and l.tg_chat_id is not null
             and coalesce(l.last_direct_at, l.linked_at) > pg_catalog.now() - interval '30 days'
             and (s.workspace_id is null or s.wake_at is null or s.wake_at <= pg_catalog.now())
           order by s.wake_at nulls first
           limit 500) k
$$;
revoke all on function public.app_tg_bot_alerts_wake() from public, anon, authenticated, service_role;
grant execute on function public.app_tg_bot_alerts_wake() to service_role;

-- 사후 확인: 표 셋 RLS 켬·anon 닫힘·스위치 칸은 API 역할이 못 고침, 함수 여덟은 INVOKER·search_path 빈칸·authenticated만,
-- 깨우기 함수는 DEFINER·service_role만. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class where relkind = 'r' and relrowsecurity
        and oid in (to_regclass('public.app_tg_bot_alert_state'), to_regclass('public.app_tg_bot_alert_items'), to_regclass('public.app_tg_bot_alert_sent'))) <> 3
     or (select count(*) from pg_policy where polrelid in (to_regclass('public.app_tg_bot_alert_state'), to_regclass('public.app_tg_bot_alert_items'),
          to_regclass('public.app_tg_bot_alert_sent'))) <> 3
     or has_table_privilege('anon', 'public.app_tg_bot_alert_state', 'select') or has_table_privilege('anon', 'public.app_tg_bot_alert_items', 'select')
     or has_table_privilege('anon', 'public.app_tg_bot_alert_sent', 'select') or has_table_privilege('service_role', 'public.app_tg_bot_alert_state', 'select')
     or has_column_privilege('authenticated', 'public.app_tg_bot_alert_state', 'promise_close_on', 'update')
     or has_column_privilege('authenticated', 'public.app_tg_bot_alert_state', 'promise_close_on', 'insert')
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'private' and not p.prosecdef and p.proconfig = array['search_path=""']
            and p.proname in ('app_mcp_w_tgb_alerts_get', 'app_mcp_w_tgb_alerts_set', 'app_mcp_w_tgb_alert_time_set', 'app_mcp_w_tgb_alerts_due',
              'app_mcp_w_tgb_alert_mark', 'app_mcp_w_tgb_waiting_list', 'app_mcp_w_tgb_commitment_close', 'app_mcp_w_tgb_meeting_brief')
            and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
            and not has_function_privilege('service_role', p.oid, 'execute') and p.prosrc !~ 'NOT_READY') <> 8
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_tg_bot_alerts_wake()') and prosecdef and proconfig = array['search_path=""']
           and has_function_privilege('service_role', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute')
           and not has_function_privilege('anon', oid, 'execute')) <> 1 then
    raise exception 'TGB_ALERTS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226010000', 'tgb_alerts', array['TGBOT 6-alerts: tables app_tg_bot_alert_state, app_tg_bot_alert_items, app_tg_bot_alert_sent (RLS on, owner only, switch column promise_close_on not writable by API roles); fill eight tgb_* tool functions (alerts_get, alerts_due, waiting_list, meeting_brief read; alerts_set, alert_time_set, alert_mark, commitment_close write, SECURITY INVOKER); commitment_close calls app_ledger_commitment_close and is closed until the switch is set by SQL; public.app_tg_bot_alerts_wake() for service_role only; no change to existing tables, policies, grants, gates or cron']);
commit;
