begin;
-- 20261228100000_mcp_reading_read의 짝 되돌리기. SQL Editor 경로 전용(확장 규칙 migration이라 workflow rollback 모드 밖).
-- 순서: 먼저 요청 전 함수 목록 되돌리기(docs/ops/mcp-claude-reading-guard.rollback.sql)를 실행한 뒤 이 파일.
--   이 뒤에 문지기를 다시 만든 migration(예: 합의서 AI 읽기 20261228110000)이 적용돼 있으면 그쪽을 먼저 되돌린다 — 문지기가 이 파일이 만든 판이 아니면 멈춘다.
-- 무엇: 새 읽기 함수 2개를 지우고, 문지기를 지금 main의 앞 판(20261227070000_slim_users_write_gate — 봇 판 + 전체 기능 full_app 확인) 본문 그대로로,
--   옮기기 트리거 함수를 연결 표 판(20261217180000) 본문 그대로로, 기록 표 도구 이름 검사를 봇 판 36개(20261226000000)로 돌리고,
--   영역 칸 area_reading을 두 표에서 지우고(칸 권한도 함께 사라짐 — 켬·끔 값만 없어지고 다른 칸·줄은 그대로), 기록 1행을 지운다.
--   옛 판(연결 표 판·교섭 건 판) 문지기로 돌아가지 않는다 — 전체 기능 확인·봇 연결 검사·봇 상한은 되돌린 뒤에도 그대로 있다.
-- 멈춤: 저장한 글 도구 호출 기록 행이 있으면(이름 검사를 36개로 돌릴 수 없음) 멈춘다 — 그때는 Edge mcp-read를 이전 운영 SHA로 다시 배포해 도구만 내린다.
-- 화면: 되돌리기 전에 앱이 이 칸을 읽고 있으면(설정 화면의 '저장한 글' 줄) 앱은 칸 없는 모양으로 다시 읽는다(app/mcp-read-settings.js).
-- 자료(저장한 글·밑줄·메모)·표 정책은 이 migration이 바꾸지 않았으므로 건드리지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261228100000' and name = 'mcp_reading_read') <> 1 then
    raise exception 'MCP_READING_READ_ROLLBACK_NOT_APPLIED; stop';
  end if;
  if to_regprocedure('public.app_mcp_pre_request()') is not null
     and pg_get_functiondef(to_regprocedure('public.app_mcp_pre_request()')) like '%reading\_%' then
    raise exception 'MCP_READING_READ_ROLLBACK_GUARD_FIRST; stop';
  end if;
  if not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)') and md5(prosrc) = '088a872581374495b5cb1db0d095918f') then
    raise exception 'MCP_READING_READ_ROLLBACK_GATE_CHANGED; stop';
  end if;
  if exists (select 1 from public.app_mcp_read_log where tool in ('reading_list', 'reading_get')) then
    raise exception 'MCP_READING_READ_ROLLBACK_LOG_ROWS; stop';
  end if;
end
$$;

drop function public.app_mcp_reading_get(text, integer);
drop function public.app_mcp_reading_list(text, boolean, integer);

-- 기록 표 도구 이름 검사: 봇 판 36개 그대로(20261226000000).
alter table public.app_mcp_read_log drop constraint app_mcp_read_log_tool_check;
alter table public.app_mcp_read_log add constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status', 'ledger_search', 'ledger_get', 'web2_notes_search',
    'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list',
    'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get', 'web2_tg_search',
    'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get',
    'tgb_alerts_due', 'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file',
    'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_google_read'));

-- 문지기: 앞 판 본문 그대로(20261227070000_slim_users_write_gate). 실행 권한은 그대로(다시 주지 않는다).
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
      'web2_tg_search', 'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get')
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
  end;
  if v_area is not null then
    if (v_area = 'calls' and not private.app_workspace_has_feature(v_ws, 'calls'))
       or (v_area = 'family' and not private.app_workspace_has_feature(v_ws, 'family'))
       or (v_area = 'telegram' and not private.app_workspace_has_feature(v_ws, 'telegram')) then
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    v_area_on := case v_area
      when 'diary' then v_c.area_diary when 'calls' then v_c.area_calls when 'recordings' then v_c.area_recordings
      when 'basket' then v_c.area_basket when 'family' then v_c.area_family when 'telegram' then v_c.area_telegram end;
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

-- 옮기기 트리거 함수: 연결 표 판 본문 그대로(20261217180000).
create or replace function private.app_mcp_settings_sync()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.app_mcp_clients c
     set enabled = new.enabled, area_diary = new.area_diary, area_calls = new.area_calls, area_recordings = new.area_recordings,
         area_basket = new.area_basket, area_family = new.area_family, area_telegram = new.area_telegram,
         write_on = new.write_enabled, updated_at = pg_catalog.now()
   where c.workspace_id = new.workspace_id and c.client_id = new.allowed_client_id and c.kind = 'general'
     and (c.enabled, c.area_diary, c.area_calls, c.area_recordings, c.area_basket, c.area_family, c.area_telegram, c.write_on)
         is distinct from (new.enabled, new.area_diary, new.area_calls, new.area_recordings, new.area_basket, new.area_family, new.area_telegram, new.write_enabled);
  if new.revoked_before is not null and new.revoked_before is distinct from old.revoked_before then
    update public.app_mcp_clients c
       set revoked_before = new.revoked_before, updated_at = pg_catalog.now()
     where c.workspace_id = new.workspace_id and (c.revoked_before is null or c.revoked_before < new.revoked_before);
  end if;
  return new;
end
$$;
revoke all on function private.app_mcp_settings_sync() from public, anon, authenticated, service_role;

alter table public.app_mcp_clients drop column area_reading;
alter table public.app_mcp_settings drop column area_reading;

do $$
begin
  if not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)') and prosecdef and proconfig = array['search_path=""']
                  and md5(prosrc) = '675ee748e0bb5183a5b03343ea5270ce')
     or not has_function_privilege('authenticated', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('anon', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('service_role', 'private.app_mcp_gate(text)', 'execute') then
    raise exception 'MCP_READING_READ_ROLLBACK_CHECK_FAILED; stop';
  end if;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20261228100000' and name = 'mcp_reading_read';
commit;
