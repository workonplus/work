begin;
-- AI 연결 하루 상한 풀기(2026-12-28 사용자 결정): 일반 연결의 하루 읽기 300번·쓰기 100번을 없앤다. 1분 상한(읽기 20번·쓰기 10번)은 그대로라 한꺼번에 쏟아지는 호출은 막힌다.
-- 두 문지기 private.app_mcp_gate·private.app_mcp_write_gate를 바로 앞 판 원문(md5 확인)에서 하루 셈에 '일반 연결이 아닐 때만'을 더해 다시 만든다. 이름·인자·DEFINER·search_path·실행권은 같다.
-- 안 하는 것: 봇 연결의 상한, 텔레그램 보내기 하루 50통·하루 첨부 상한·보내기 확인 단계, 스위치·기능 키·위임 열쇠·영역 검사, 호출 기록, 표·칸·정책·권한·자료, anon·PUBLIC·service_role 권한, rtw 객체.
-- 짝: docs/20270104010000_mcp_no_day_limit.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270104010000')
     or (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and ((p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and md5(p.prosrc) = '446f054c4b71df6b63004cad81d3b79c')
           or (p.oid = to_regprocedure('private.app_mcp_gate(text)') and md5(p.prosrc) = 'd9a9bd417ad2407cf7f7058a8c536089'))) <> 2 then
    raise exception 'MCP_NO_DAY_LIMIT_PREREQUISITE_CHANGED; stop';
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
  -- 지난 약속 닫기의 봇 판(tgb_commitment_close)은 따로 기능 이름을 두지 않는다. 봇 연결 줄 + 기능 키 tg_bot(위 검사)이 이미 운영자 작업공간 하나로 묶는다.
  v_ws := (v_c ->> 'workspace_id')::uuid;
  v_key := v_c ->> 'client_key';
  -- 상한(이 연결만 센다): 1분 10번. 하루 100번은 일반 연결에는 없다(2026-12-28 사용자 결정) — 봇 연결만 그대로.
  if (select pg_catalog.count(*) from public.app_mcp_write_log l
       where l.workspace_id = v_ws and l.client_key = v_key and l.called_at > pg_catalog.now() - interval '1 minute') >= 10
     or (v_c ->> 'kind' is distinct from 'general') and (select pg_catalog.count(*) from public.app_mcp_write_log l
       where l.workspace_id = v_ws and l.client_key = v_key and l.called_at >= v_day_start) >= 100 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return v_ws;
end
$$;
revoke all on function private.app_mcp_write_gate(text) from public, anon, service_role;
grant execute on function private.app_mcp_write_gate(text) to authenticated;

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
      'reading_list', 'reading_get',
      'web2_agreement_outline', 'web2_agreement_clauses_find', 'web2_agreement_clause_get')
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
  -- 4-2. 교섭 건·합의서 모음 도구: 운영자 기능 bargaining을 켠 작업공간만.
  if p_tool in ('web2_bargaining_cases', 'web2_bargaining_case_get',
      'web2_agreement_outline', 'web2_agreement_clauses_find', 'web2_agreement_clause_get') and not private.app_workspace_has_feature(v_ws, 'bargaining') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 5. 상한(이 연결만 센다): 최근 1분 20번 미만, 오늘(KST) 300번 미만(통과한 호출만). 봇 연결은 1분 60번(목록 넘기기)이고 하루는 같은 300번이다 — 예약은 깰 시각이 된 사람만 돌려(app_tg_bot_alerts_wake) 하루 몫을 넘지 않는다.
  --   2026-12-28 사용자 결정: 일반 연결은 하루 상한이 없다(1분 상한만). 봇 연결의 하루 300번은 그대로.
  v_per_min := case when v_c.kind = 'bot' then 60 else 20 end;
  v_per_day := 300;
  if (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at > pg_catalog.now() - interval '1 minute') >= v_per_min
     or v_c.kind is distinct from 'general' and (select pg_catalog.count(*) from public.app_mcp_read_log l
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

do $$
begin
  if (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and ((p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and md5(p.prosrc) = '92057d79509efd35d43682dfd4da9f91')
           or (p.oid = to_regprocedure('private.app_mcp_gate(text)') and md5(p.prosrc) = '0478e77ccc68a04f7cf3150f61c4d12e'))) <> 2 then
    raise exception 'MCP_NO_DAY_LIMIT_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270104010000', 'mcp_no_day_limit', array['AI connection day caps removed for general connections: private.app_mcp_gate (300 reads) and private.app_mcp_write_gate (100 writes) keep the day count only for non-general (bot) connections; per-minute caps, switches, feature keys, delegated-key checks, logs, send and attachment caps unchanged; same names, signatures, definer, search_path and grants']);
commit;
