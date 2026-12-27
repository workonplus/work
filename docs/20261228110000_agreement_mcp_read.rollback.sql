begin;
-- 20261228110000_agreement_mcp_read의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 먼저 docs/ops/mcp-claude-agreement-guard.rollback.sql로 요청 전 함수(L1) 목록을 되돌린 뒤 실행한다(안 그러면 목록에 없는 함수 이름이 남는다 — 해는 없지만 순서를 지킨다).
-- 되돌리는 것: 읽기 함수 셋·도우미 다섯 삭제, 교섭 건 읽기 도우미 둘을 20261216220000 원문으로, 문지기를 바로 앞 판(20261228100000_mcp_reading_read가 만든 본문: 봇 20261226000000 + 전체 기능 확인 20261227070000 + 저장한 글 — 적용 전 사전 조건이 해시로 확인한 그 원문)으로, 도구 이름 검사를 앞 판 38개(봇 36 + 저장한 글 2)로, 기록 1행.
-- 호출 기록에 합의서 도구 이름이 한 줄이라도 있으면 멈춘다(검사를 좁힐 수 없다) — 그때는 그 기록 줄을 먼저 지운 뒤(기록 표 정리 절차) 다시 실행하거나, 되돌리지 말고 기능을 끈다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261228110000' and name = 'agreement_mcp_read') <> 1 then
    raise exception 'AGREEMENT_MCP_READ_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)') and md5(prosrc) = 'd9a9bd417ad2407cf7f7058a8c536089') then
    raise exception 'AGREEMENT_MCP_READ_ROLLBACK_BLOCKED: gate was replaced again by a later migration';
  end if;
  if exists (select 1 from public.app_mcp_read_log where tool in ('web2_agreement_outline', 'web2_agreement_clauses_find', 'web2_agreement_clause_get')) then
    raise exception 'AGREEMENT_MCP_READ_ROLLBACK_BLOCKED: call log rows exist';
  end if;
end
$$;

drop function if exists public.app_mcp_agreement_outline(text, text, integer);
drop function if exists public.app_mcp_agreement_clauses_find(text, text, text, text, text, text, integer);
drop function if exists public.app_mcp_agreement_clause_get(text[], text, text, integer);
drop function if exists private.app_mcp_agreement_day(text);
drop function if exists private.app_mcp_agreement_clause(uuid, date, integer);
drop function if exists private.app_mcp_agreement_doc(uuid, date);
drop function if exists private.app_mcp_agreement_label(text, boolean, text, text);
drop function if exists private.app_mcp_agreement_kind(text);

alter table public.app_mcp_read_log drop constraint app_mcp_read_log_tool_check;
alter table public.app_mcp_read_log add constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status', 'ledger_search', 'ledger_get', 'web2_notes_search',
    'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list',
    'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get', 'web2_tg_search',
    'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get',
    'tgb_alerts_due', 'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file',
    'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_google_read',
    'reading_list', 'reading_get'));

create or replace function private.app_mcp_gate(p_tool text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claims jsonb := coalesce((select auth.jwt()), '{}'::jsonb);
  v_client text;
  v_session text;
  v_owned integer;
  v_ws uuid;
  v_enabled boolean;
  v_revoked timestamptz;
  v_started timestamptz;
  v_area text;
  v_area_on boolean;
  v_c public.app_mcp_clients%rowtype;
  v_tgb boolean;
  v_per_min integer;
  v_per_day integer;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  v_client := coalesce(v_claims ->> 'client_id', '');
  v_session := coalesce(v_claims ->> 'session_id', '');
  if p_tool is null or p_tool not in ('web2_org_status', 'web2_business_reports', 'web2_project_status',
      'ledger_search', 'ledger_get', 'web2_notes_search', 'google_where',
      'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list', 'web2_recording_get',
      'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get',
      'web2_tg_search', 'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get',
      'reading_list', 'reading_get')
     and not (p_tool = any (private.app_mcp_tgb_read_tools())) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 1. 로그인 + OAuth 클라이언트 열쇠(일반 Web2 로그인 열쇠는 client_id가 없어 거절).
  if v_uid is null or v_client = '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 2. 부른 사람이 owner인 작업공간이 정확히 하나. 작업공간은 이 결과만 쓴다.
  select pg_catalog.count(*)::integer, (pg_catalog.array_agg(m.workspace_id))[1] into v_owned, v_ws
    from public.app_workspace_members m
   where m.user_id = v_uid and m.role = 'owner';
  if v_owned <> 1 or v_ws is null or not private.app_is_workspace_owner(v_ws) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 2-1. 이용자 기능 줄이기(이슈 #5071): AI 연결 읽기는 전체 기능(full_app) 작업공간만. 연결 줄·스위치를 보기 전에 닫는다(기록도 남기지 않음).
  if not private.app_workspace_has_feature(v_ws, 'full_app') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 1(이어서). 그 작업공간에 이 열쇠의 연결 줄이 있는지(없으면 등록하지 않은 연결). 줄을 잠가 같은 연결의 동시 호출을 한 줄로 세운다(상한 셈이 겹치지 않게).
  --   사진 전용 연결(kind photo)은 읽기 도구를 못 쓴다. 봇 연결(kind bot)은 읽기 도구를 쓰고, 봇 읽기 도구(tgb_*)는 봇 연결만 쓴다.
  select c.* into v_c
    from public.app_mcp_clients c
   where c.workspace_id = v_ws and c.client_id = v_client
     for update;
  v_tgb := p_tool = any (private.app_mcp_tgb_read_tools());
  if v_c.workspace_id is null or v_c.kind not in ('general', 'bot') or (v_tgb and v_c.kind <> 'bot')
     or (v_c.kind = 'bot' and not private.app_workspace_has_feature(v_ws, 'tg_bot')) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_enabled := v_c.enabled;
  v_revoked := v_c.revoked_before;
  -- 3. 스위치.
  if v_enabled is not true then
    raise exception using errcode = 'PT403', message = 'DISCONNECTED';
  end if;
  -- 4. [이 연결 끊기]·[모든 연결 끊기]: 열쇠의 로그인 세션이 그 시각 뒤에 만들어졌어야 한다.
  if v_revoked is not null then
    if v_session !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception using errcode = 'PT403', message = 'DISCONNECTED';
    end if;
    select se.created_at into v_started
      from auth.sessions se
     where se.id = v_session::uuid and se.user_id = v_uid;
    if v_started is null or v_started <= v_revoked then
      raise exception using errcode = 'PT403', message = 'DISCONNECTED';
    end if;
  end if;
  -- 4-1. 영역 도구: 영역 스위치(연결 줄)·운영자 기능·앱 잠금.
  v_area := case
    when p_tool in ('web2_day_list', 'web2_day_get') then 'diary'
    when p_tool in ('web2_calls_list', 'web2_call_get') then 'calls'
    when p_tool in ('web2_recordings_list', 'web2_recording_get') then 'recordings'
    when p_tool in ('web2_basket_search', 'web2_basket_get') then 'basket'
    when p_tool in ('web2_family_list', 'web2_family_get') then 'family'
    when p_tool in ('web2_tg_search', 'web2_tg_get') then 'telegram'
    when p_tool in ('reading_list', 'reading_get') then 'reading'
  end;
  if v_area is not null then
    if (v_area = 'calls' and not private.app_workspace_has_feature(v_ws, 'calls'))
       or (v_area = 'family' and not private.app_workspace_has_feature(v_ws, 'family'))
       or (v_area = 'telegram' and not private.app_workspace_has_feature(v_ws, 'telegram')) then
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    v_area_on := case v_area
      when 'diary' then v_c.area_diary when 'calls' then v_c.area_calls when 'recordings' then v_c.area_recordings
      when 'basket' then v_c.area_basket when 'family' then v_c.area_family when 'telegram' then v_c.area_telegram
      when 'reading' then v_c.area_reading end;
    if v_area_on is not true or v_area = any (private.app_mcp_locked_areas()) then
      raise exception using errcode = 'PT403', message = 'AREA_OFF';
    end if;
  end if;
  -- 4-2. 교섭 건 도구: 운영자 기능 bargaining을 켠 작업공간만.
  if p_tool in ('web2_bargaining_cases', 'web2_bargaining_case_get') and not private.app_workspace_has_feature(v_ws, 'bargaining') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 5. 상한(이 연결만 센다): 최근 1분 20번 미만, 오늘(KST) 300번 미만(통과한 호출만). 봇 연결은 1분 60번(목록 넘기기)이고 하루는 같은 300번이다 — 예약은 깰 시각이 된 사람만 돌려(app_tg_bot_alerts_wake) 하루 몫을 넘지 않는다.
  v_per_min := case when v_c.kind = 'bot' then 60 else 20 end;
  v_per_day := 300;
  if (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at > pg_catalog.now() - interval '1 minute') >= v_per_min
     or (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at >= v_day_start) >= v_per_day then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  -- 6. 기록 1행(연결 이름은 기록 표 트리거가 채움. 실패하면 읽기도 실패).
  insert into public.app_mcp_read_log(workspace_id, tool, status) values (v_ws, p_tool, 'ok');
  return v_ws;
end
$$;
revoke all on function private.app_mcp_gate(text) from public, anon, service_role;
grant execute on function private.app_mcp_gate(text) to authenticated;

create or replace function private.app_mcp_bargain_row(p_case_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  c public.app_bargaining_cases%rowtype;
  v_org text;
  v_last record;
  v_conclude date;
  v_warn jsonb := '[]'::jsonb;
  v_bad text[] := '{}';
  v_names text[] := array['요구안 전달', '1차 본교섭', '결렬', '쟁의권 확보', '잠정합의', '조인'];
  v_days date[];
  v_files jsonb;
  i integer;
  j integer;
begin
  select * into c from public.app_bargaining_cases b where b.id = p_case_id;
  if c.id is null then
    return null;
  end if;
  select o.name into v_org from public.app_suborganizations o where o.id = c.organization_id;
  select r.round, r.voted, r.yes, r.result into v_last from public.app_bargaining_ratifications r where r.case_id = c.id order by r.round desc limit 1;
  select pg_catalog.min(m.issued_on) into v_conclude from public.app_bargaining_mandates m where m.case_id = c.id and m.kind = 'conclude' and m.issued_on is not null;
  if c.signed_on is not null and v_conclude is not null and c.signed_on < v_conclude then
    v_warn := v_warn || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'signed-before-mandate',
      'text', pg_catalog.format('조인일(%s.%s)이 체결권 위임장 날짜(%s.%s)보다 빨라요.',
        pg_catalog.date_part('month', c.signed_on)::int, pg_catalog.date_part('day', c.signed_on)::int,
        pg_catalog.date_part('month', v_conclude)::int, pg_catalog.date_part('day', v_conclude)::int)));
  end if;
  v_days := array[c.demand_sent_on, c.first_session_on, c.broke_off_on, c.strike_right_on, c.tentative_on, c.signed_on];
  for i in 1..6 loop
    for j in (i + 1)..6 loop
      if v_days[i] is not null and v_days[j] is not null and v_days[j] < v_days[i] then
        if not (v_names[i] = any (v_bad)) then v_bad := v_bad || v_names[i]; end if;
        if not (v_names[j] = any (v_bad)) then v_bad := v_bad || v_names[j]; end if;
      end if;
    end loop;
  end loop;
  if pg_catalog.cardinality(v_bad) > 0 then
    select pg_catalog.array_agg(n order by pg_catalog.array_position(v_names, n)) into v_bad from pg_catalog.unnest(v_bad) n;
    v_warn := v_warn || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'date-order',
      'text', '날짜 순서가 어긋나요: ' || pg_catalog.array_to_string(v_bad, ' · ')));
  end if;
  select coalesce(pg_catalog.jsonb_object_agg(k.file_kind, k.n), '{}'::jsonb) into v_files
    from (select f.file_kind, pg_catalog.count(*)::int n from public.app_bargaining_case_files f where f.case_id = c.id group by f.file_kind) k;
  return pg_catalog.jsonb_build_object(
    'type', 'bargaining_case', 'id', c.id,
    'organization', pg_catalog.jsonb_build_object('id', c.organization_id, 'name', private.app_mcp_clip(v_org, 100)),
    'title', private.app_mcp_clip(c.title, 60), 'year', c.year,
    'kind', case c.kind when 'wage' then '임협' when 'collective' then '단협' when 'supplement' then '보충협약' when 'subcontract' then '원하청' end,
    'counterpart', private.app_mcp_clip(c.counterpart, 80),
    'status', case c.status when 'preparing' then '준비중' when 'bargaining' then '교섭진행중' when 'tentative' then '잠정합의' when 'concluded' then '체결' end,
    'start_day', coalesce(c.first_session_on, c.demand_sent_on), 'tentative_on', c.tentative_on, 'signed_on', c.signed_on,
    'approval_rate', case when v_last.voted > 0 and v_last.yes is not null then pg_catalog.round(v_last.yes::numeric * 100 / v_last.voted, 1) end,
    'last_round', case when v_last.round is not null then pg_catalog.jsonb_build_object('round', v_last.round,
      'result', case v_last.result when 'passed' then '가결' when 'failed' then '부결' end) end,
    'valid_from', c.valid_from, 'valid_to', c.valid_to,
    'demand_summary', private.app_mcp_clip(c.demand_summary, 1000), 'employer_summary', private.app_mcp_clip(c.employer_summary, 1000),
    'agreed_summary', private.app_mcp_clip(c.agreed_summary, 1000),
    'warnings', v_warn, 'file_counts', v_files);
end
$$;
revoke all on function private.app_mcp_bargain_row(uuid) from public, anon, service_role;
grant execute on function private.app_mcp_bargain_row(uuid) to authenticated;

create or replace function private.app_mcp_bargain_code(p_text text, p_what text)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v text := private.app_mcp_arg(p_text, 20);
  r text;
begin
  if v is null then
    return null;
  end if;
  if p_what = 'kind' then
    r := case v when '임협' then 'wage' when '단협' then 'collective' when '보충협약' then 'supplement' when '원하청' then 'subcontract'
                when 'wage' then 'wage' when 'collective' then 'collective' when 'supplement' then 'supplement' when 'subcontract' then 'subcontract' end;
  else
    r := case v when '준비중' then 'preparing' when '교섭진행중' then 'bargaining' when '잠정합의' then 'tentative' when '체결' then 'concluded'
                when 'preparing' then 'preparing' when 'bargaining' then 'bargaining' when 'tentative' then 'tentative' when 'concluded' then 'concluded' end;
  end if;
  if r is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  return r;
end
$$;
revoke all on function private.app_mcp_bargain_code(text, text) from public, anon, service_role;
grant execute on function private.app_mcp_bargain_code(text, text) to authenticated;

delete from supabase_migrations.schema_migrations where version = '20261228110000' and name = 'agreement_mcp_read';
commit;
