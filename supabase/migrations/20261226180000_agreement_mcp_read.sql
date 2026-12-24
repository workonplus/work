begin;
-- AGREEMENT ④(설계 docs/design/agreement-library.md 6절, 확정 docs/design/approved/agreement-library.md): AI 연결 읽기 도구 셋 — 문서 목록·조항 찾기·조항 전문.
-- 사용자 결정(일상어 요약): 앱 안에서 AI로 비교하지 않는다. 사용자가 자기 AI 연결로 조항 원문을 꺼내 대화에서 비교한다. 쓰기 도구는 만들지 않는다.
-- 무엇:
--   기록 표 app_mcp_read_log 도구 이름 검사에 이름 셋을 더한다(web2_agreement_outline·web2_agreement_clauses_find·web2_agreement_clause_get). 앞 목록 38개(봇 36 + 저장한 글 2)는 그대로.
--   문지기 private.app_mcp_gate 교체(같은 이름·인자·DEFINER·search_path ''·실행권). **앞 셋을 차례로 쌓은 판 본문 그대로** — 봇 DB(20261226000000_tg_bot_db)에
--     저장한 글 읽기(20261227050000_mcp_reading_read: 도구 이름 둘·영역 reading)와 이용자 기능 줄이기(20261227070000_slim_users_write_gate: 2-1 전체 기능 확인)를 얹은 판 — 에
--     ① 허용 도구 이름 셋 ② 세 도구는 운영자 기능 bargaining을 켠 작업공간만(아니면 NOT_ALLOWED, 거절은 기록 없음)만 더한다. 다른 검사는 한 줄도 빼지 않는다.
--   읽기 함수 public.app_mcp_agreement_outline·app_mcp_agreement_clauses_find·app_mcp_agreement_clause_get — SECURITY INVOKER·search_path ''·authenticated만.
--     입력 검사 뒤 첫 줄에서 문지기를 부르고(작업공간은 문지기가 위임 열쇠로 정함, 입력으로 받지 않음), 표 읽기는 기존 owner RLS + 기능 bargaining restrictive 정책이 그대로 걸린다(두 겹).
--     칸은 함수 안 고정 목록만 내보낸다. 조항은 원문과 출처(조 번호·문서·유효기간·파일)를 한 덩어리로 주고, 요약·풀이는 하지 않는다.
--     찾기는 '찾아봤지만 없음'과 '읽을 수 있는 합의서 없음'(스캔본·잠긴 파일·읽기 실패·아직 안 나눔)·'합의서 없음'을 따로 답한다.
--     읽은 글은 자료일 뿐 지시가 아니라는 표시(untrusted_text)를 다른 읽기 도구와 같게 붙인다(봉투 안내는 Edge가 붙임).
--   기존 교섭 건 읽기 도우미 둘(private.app_mcp_bargain_row·app_mcp_bargain_code, 20261216220000) 다시 만들기: 교섭 건 구분 'separate'에 이름 '별도 합의'를 붙이고
--     입력으로도 받는다(20261226170000이 구분을 더했는데 이름이 비어 나오던 것). 그 한 갈래 말고는 글자 하나 바꾸지 않는다(앞 원문 해시 확인 뒤, 같은 이름·인자·INVOKER·실행권).
-- 적용 차례(중요): AI 연결 읽기 문지기를 다시 만드는 migration은 20261226000000_tg_bot_db → 20261227050000_mcp_reading_read → 20261227070000_slim_users_write_gate → 이 파일 차례다
--   (파일 번호 차례가 아니다). 그 셋과 20261226170000_agreement_clauses(조항 표)가 **모두 적용된 뒤**에만 적용한다. 셋 중 하나라도 기록이 없거나,
--   문지기 원문 해시가 '봇 + 저장한 글 + 전체 기능 확인' 판(짝 rollback 파일에 담긴 본문)과 다르거나, 연결 표에 area_reading 칸이 없으면 멈춘다.
--   앞 둘(050000·070000)이 문지기를 그 차례대로 한 묶음씩만 얹어 다시 만들었다면 해시가 맞는다. 다르게 만들었으면 여기서 멈추니, 그때는 운영의 문지기 원문을 기준으로
--   이 파일의 문지기·해시(사전·사후·rollback)를 다시 만든다 — 사전 조건을 고쳐서 넘기지 말 것.
--   20261226060000_tgb_commitment_close_open은 쓰기 문지기(app_mcp_write_gate)만 다시 만들고 읽기 문지기는 건드리지 않는다 — 그 앞뒤 어느 쪽에 적용해도 된다.
--   이 뒤에 문지기를 다시 만드는 migration은 이 파일의 도구 이름 셋과 4-2 줄을 그대로 실어야 한다.
-- 안 하는 것: 표·칸·정책·표 권한·자료 변경, 쓰기 도구, anon·PUBLIC·service_role 권한, rtw 객체. 공유(app_collab_*) 길 없음(내 작업공간만).
-- 요청 전 함수(L1)의 허용 RPC 이름 목록은 SQL Editor 파일 docs/ops/mcp-claude-agreement-guard.*.sql로 넓힌다(이 세 함수만).
-- 짝: docs/20261226180000_agreement_mcp_read.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226180000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261226000000' and name = 'tg_bot_db')
           or (version = '20261227050000' and name = 'mcp_reading_read') or (version = '20261227070000' and name = 'slim_users_write_gate')
           or (version = '20261226170000' and name = 'agreement_clauses') or (version = '20261216220000' and name = 'bargaining_mcp_read')) <> 5
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)') and prosecdef and proconfig = array['search_path=""']
                     and md5(prosrc) = '088a872581374495b5cb1db0d095918f')
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_read_log') and c.conname = 'app_mcp_read_log_tool_check'
           and pg_get_constraintdef(c.oid) like '%tgb_google_read%' and pg_get_constraintdef(c.oid) like '%''reading_list''%'
           and pg_get_constraintdef(c.oid) like '%''reading_get''%' and pg_get_constraintdef(c.oid) not like '%agreement%'
           and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 76) <> 1
     or not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_mcp_clients') and a.attname = 'area_reading'
                     and a.atttypid = 'boolean'::regtype and not a.attisdropped)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_bargain_row(uuid)') and not prosecdef and proconfig = array['search_path=""']
                     and md5(prosrc) = '624933cba49e424e1490d1f746a52606')
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_bargain_code(text,text)') and not prosecdef and proconfig = array['search_path=""']
                     and md5(prosrc) = 'a19ea88be05a1698e439f3a5e0991e10')
     or to_regprocedure('public.app_mcp_agreement_outline(text,text,integer)') is not null
     or to_regprocedure('public.app_mcp_agreement_clauses_find(text,text,text,text,text,text,integer)') is not null
     or to_regprocedure('public.app_mcp_agreement_clause_get(text[],text,text,integer)') is not null
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'app\_mcp\_agreement\_%')
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or to_regprocedure('private.app_mcp_gate_done(text,integer,integer)') is null
     or to_regprocedure('private.app_mcp_clip(text,integer)') is null
     or to_regprocedure('private.app_mcp_arg(text,integer)') is null
     or to_regprocedure('private.app_mcp_uuid(text)') is null
     or to_regprocedure('private.app_mcp_tgb_read_tools()') is null
     or to_regclass('public.app_bargaining_clauses') is null
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_bargaining_case_files') and not attisdropped
           and attname in ('doc_kind', 'valid_from', 'valid_to', 'text_state', 'text_chars')) <> 5
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_documents') and not attisdropped
           and attname in ('id', 'workspace_id', 'title', 'file_name', 'file_id')) <> 5
     or exists (select 1 from pg_class where oid in (to_regclass('public.app_bargaining_cases'), to_regclass('public.app_bargaining_case_files'), to_regclass('public.app_bargaining_clauses'))
                and not relrowsecurity)
     or (select count(*) from pg_policy where polname in ('bargaining_cases_feature', 'bargaining_case_files_feature', 'bargaining_clauses_feature') and not polpermissive) <> 3 then
    raise exception 'AGREEMENT_MCP_READ_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 기록 표 도구 이름 검사(앞 판 38개 = 봇 36 + 저장한 글 2, 거기에 3개) -------------------------------------------------------------------
alter table public.app_mcp_read_log drop constraint app_mcp_read_log_tool_check;
alter table public.app_mcp_read_log add constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status', 'ledger_search', 'ledger_get', 'web2_notes_search',
    'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list',
    'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get', 'web2_tg_search',
    'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get',
    'tgb_alerts_due', 'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file',
    'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_google_read',
    'reading_list', 'reading_get',
    'web2_agreement_outline', 'web2_agreement_clauses_find', 'web2_agreement_clause_get'));

-- 문지기 교체. 앞 판(봇 20261226000000 + 저장한 글 20261227050000 + 전체 기능 확인 20261227070000) 검사 한 줄도 빼지 않고, 합의서 모음 도구 이름 셋과 기능 bargaining 확인만 더한다.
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

-- 기존 교섭 건 읽기 도우미 둘: 구분 'separate' = '별도 합의' 한 갈래만 더한다(나머지 글자는 20261216220000 원문 그대로) ------------------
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
    'kind', case c.kind when 'wage' then '임협' when 'collective' then '단협' when 'supplement' then '보충협약' when 'subcontract' then '원하청' when 'separate' then '별도 합의' end,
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
    r := case v when '임협' then 'wage' when '단협' then 'collective' when '보충협약' then 'supplement' when '원하청' then 'subcontract' when '별도 합의' then 'separate'
                when 'wage' then 'wage' when 'collective' then 'collective' when 'supplement' then 'supplement' when 'subcontract' then 'subcontract' when 'separate' then 'separate' end;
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

-- 도우미(INVOKER, authenticated만 — 세 읽기 함수 안에서만 쓴다) ---------------------------------------------
-- 문서 종류 이름. 연결 줄의 종류가 비면 교섭 건 구분을 따른다(화면 app/agreement-model.mjs와 같은 규칙).
create function private.app_mcp_agreement_kind(p_code text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case p_code when 'collective' then '단체협약' when 'wage' then '임금협약' when 'supplement' then '보충협약'
                     when 'separate' then '별도 합의서' when 'subcontract' then '원하청 합의서' end
$$;
revoke all on function private.app_mcp_agreement_kind(text) from public, anon, service_role;
grant execute on function private.app_mcp_agreement_kind(text) to authenticated;

-- 조항 이름: '제6조(제목)', '부칙 제1조(제목)', '제4조의2(제목)', '2.', '전문', '서명', '별표', '못 나눔'(화면·나누기 모듈 pieceCite와 같은 글자).
create function private.app_mcp_agreement_label(p_type text, p_addendum boolean, p_no text, p_title text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case p_type
    when 'article' then case when p_addendum then '부칙 ' else '' end || '제' || pg_catalog.regexp_replace(coalesce(p_no, ''), '^(\d+)(의\d+)?$', '\1조\2')
                        || case when coalesce(p_title, '') <> '' then '(' || p_title || ')' else '' end
    when 'item' then coalesce(p_no, '') || '.'
    when 'preamble' then '전문' when 'sign' then '서명' when 'annex' then '별표' else '못 나눔' end
$$;
revoke all on function private.app_mcp_agreement_label(text, boolean, text, text) from public, anon, service_role;
grant execute on function private.app_mcp_agreement_label(text, boolean, text, text) to authenticated;

-- 합의서 문서 한 건의 머리(문서 목록·조항 출처 공통). 휴지통에 든 교섭 건의 문서·합의서가 아닌 파일 줄은 null.
--   유효기간: 연결 줄에 둘 다 비어 있으면 교섭 건의 값. 판 구별(기준일): 날짜가 하나라도 비면 '기간 모름', 끝난 뒤 '지난 판', 시작 전 '시행 전', 그 사이 '현행'.
create function private.app_mcp_agreement_doc(p_file_id uuid, p_as_of date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'doc_id', f.id,
    'organization', pg_catalog.jsonb_build_object('id', c.organization_id, 'name', private.app_mcp_clip(o.name, 100)),
    'title', private.app_mcp_clip(coalesce(d.title, d.file_name), 200),
    'doc_kind', private.app_mcp_agreement_kind(coalesce(f.doc_kind, c.kind)),
    'year', c.year,
    'case', pg_catalog.jsonb_build_object('id', c.id, 'title', private.app_mcp_clip(c.title, 60)),
    'valid_from', v.vf, 'valid_to', v.vt,
    'validity', case when v.vf is null or v.vt is null then '기간 모름' when v.vt < p_as_of then '지난 판' when v.vf > p_as_of then '시행 전' else '현행' end,
    'text_state', case f.text_state when 'ready' then '글 있음' when 'scan' then '스캔본' when 'locked' then '잠긴 파일' when 'error' then '읽기 실패' else '아직 안 나눔' end,
    'file', pg_catalog.jsonb_build_object('name', private.app_mcp_clip(d.file_name, 200), 'drive_file_id', private.app_mcp_clip(d.file_id, 200)))
    from public.app_bargaining_case_files f
    join public.app_bargaining_cases c on c.id = f.case_id and c.deleted_at is null
    join public.app_documents d on d.id = f.document_id
    left join public.app_suborganizations o on o.id = c.organization_id
   cross join lateral (select case when f.valid_from is null and f.valid_to is null then c.valid_from else f.valid_from end as vf,
                              case when f.valid_from is null and f.valid_to is null then c.valid_to else f.valid_to end as vt) v
   where f.id = p_file_id and f.file_kind = 'agreement'
$$;
revoke all on function private.app_mcp_agreement_doc(uuid, date) from public, anon, service_role;
grant execute on function private.app_mcp_agreement_doc(uuid, date) to authenticated;

-- 조항 한 건: 원문과 출처(조 번호·문서·유효기간·파일)를 한 덩어리로. p_excerpt가 있으면 앞 그만큼만(excerpt + cut), 없으면 원문 전체(text).
--   원문은 저장된 글 그대로다(요약·풀이 없음). 사람이 쓴 글은 값 칸에만 싣는다.
create function private.app_mcp_agreement_clause(p_clause_id uuid, p_as_of date, p_excerpt integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
      'type', 'agreement_clause', 'clause_id', c.id,
      'cite', pg_catalog.concat_ws(' ', d.j -> 'organization' ->> 'name', d.j ->> 'year', d.j ->> 'doc_kind',
                private.app_mcp_agreement_label(c.piece_type, c.in_addendum, c.article_no, c.title)),
      'label', private.app_mcp_agreement_label(c.piece_type, c.in_addendum, c.article_no, c.title),
      'chapter', c.chapter, 'article_no', c.article_no, 'title', c.title, 'topics', pg_catalog.to_jsonb(c.topics),
      'chars', pg_catalog.char_length(c.body),
      'needs_check', c.flag <> 'ok', 'check_reason', case when c.flag <> 'ok' then coalesce(c.flag_reason, case c.flag when 'unsplit' then '못 나눈 글' else '확인 필요' end) end,
      'document', d.j - 'case' - 'text_state')
    || case when p_excerpt is null then pg_catalog.jsonb_build_object('text', c.body)
            else pg_catalog.jsonb_build_object('excerpt', pg_catalog.left(c.body, p_excerpt), 'cut', pg_catalog.char_length(c.body) > p_excerpt) end
    from public.app_bargaining_clauses c
   cross join lateral (select private.app_mcp_agreement_doc(c.case_file_id, p_as_of) as j) d
   where c.id = p_clause_id and d.j is not null
$$;
revoke all on function private.app_mcp_agreement_clause(uuid, date, integer) from public, anon, service_role;
grant execute on function private.app_mcp_agreement_clause(uuid, date, integer) to authenticated;

-- 기준일 입력(YYYY-MM-DD, 비면 오늘 서울 날짜). 모양이 틀리거나 없는 날짜는 BAD_INPUT.
create function private.app_mcp_agreement_day(p_text text)
returns date
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v text := private.app_mcp_arg(p_text, 10);
begin
  if v is null then
    return (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  begin
    return v::date;
  exception when others then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end;
end
$$;
revoke all on function private.app_mcp_agreement_day(text) from public, anon, service_role;
grant execute on function private.app_mcp_agreement_day(text) to authenticated;

-- 읽기 함수 ---------------------------------------------------------------------------------------

-- web2_agreement_outline: 문서 목록(p_doc_id 없음) 또는 한 문서의 조항 목록(p_doc_id 있음). 원문은 없다(조 번호·제목·글자 수·주제·확인 표시).
--   문서 목록의 첫 줄에는 빠진 것(조직·종류별 없는 해 — 최근 5년, 단체협약·임금협약만 / 체결했는데 합의서 파일이 없는 교섭 건)을 싣는다.
--   한 해를 '덮었다'고 보는 규칙은 화면 점검표와 같다: 그해 교섭 건의 문서이거나, 유효기간이 그해 6월 30일을 포함.
create function public.app_mcp_agreement_outline(p_doc_id text default null, p_as_of text default null, p_page integer default 1)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_doc uuid := case when private.app_mcp_arg(p_doc_id, 36) is null then null else private.app_mcp_uuid(p_doc_id) end;
  v_as_of date := private.app_mcp_agreement_day(p_as_of);
  v_page integer := coalesce(p_page, 1);
  v_size integer;
  v_ws uuid;
  v_total integer := 0;
  v_head jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_missing jsonb := '[]'::jsonb;
  v_nofile jsonb := '[]'::jsonb;
  v_y integer := pg_catalog.date_part('year', v_as_of)::integer;
begin
  if v_page < 1 or v_page > 200 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ws := private.app_mcp_gate('web2_agreement_outline');
  if v_doc is null then
    v_size := 60;
    select pg_catalog.count(*)::integer into v_total
      from public.app_bargaining_case_files f join public.app_bargaining_cases c on c.id = f.case_id and c.deleted_at is null
      join public.app_documents d on d.id = f.document_id -- 휴지통에 든 자료는 정책이 가린다(문서 머리도 null) — 목록·개수에서 함께 뺀다
     where f.workspace_id = v_ws and f.file_kind = 'agreement';
    select coalesce(pg_catalog.jsonb_agg(k.j order by k.ord), '[]'::jsonb) into v_rows
      from (select pg_catalog.jsonb_build_object('type', 'agreement_document') || private.app_mcp_agreement_doc(f.id, v_as_of)
                   || pg_catalog.jsonb_build_object('text_chars', f.text_chars,
                        'articles', (select pg_catalog.count(*) from public.app_bargaining_clauses x where x.case_file_id = f.id and x.piece_type in ('article', 'item')),
                        'needs_check', (select pg_catalog.count(*) from public.app_bargaining_clauses x where x.case_file_id = f.id and x.flag <> 'ok'),
                        'unsplit', exists (select 1 from public.app_bargaining_clauses x where x.case_file_id = f.id and x.flag = 'unsplit')
                                   and not exists (select 1 from public.app_bargaining_clauses x where x.case_file_id = f.id and x.piece_type in ('article', 'item'))) as j,
                   pg_catalog.row_number() over (order by o.name, c.year desc, f.created_at desc, f.id) as ord
              from public.app_bargaining_case_files f
              join public.app_bargaining_cases c on c.id = f.case_id and c.deleted_at is null
              join public.app_documents d on d.id = f.document_id
              left join public.app_suborganizations o on o.id = c.organization_id
             where f.workspace_id = v_ws and f.file_kind = 'agreement') k
     where k.ord > (v_page - 1) * v_size and k.ord <= v_page * v_size;
    if v_page = 1 then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('organization', private.app_mcp_clip(g.name, 100), 'doc_kind', private.app_mcp_agreement_kind(g.kind),
               'missing_years', g.years) order by g.name, g.kind), '[]'::jsonb) into v_missing
        from (select o.name, kd.kind, pg_catalog.to_jsonb(pg_catalog.array_agg(y.y order by y.y)) as years
                from public.app_suborganizations o
               cross join (values ('collective'), ('wage')) kd(kind)
               cross join pg_catalog.generate_series(v_y - 4, v_y) y(y)
               where o.workspace_id = v_ws and o.deleted_at is null
                 and exists (select 1 from public.app_bargaining_cases c0 where c0.organization_id = o.id and c0.deleted_at is null)
                 and not exists (
                   select 1 from public.app_bargaining_case_files f join public.app_bargaining_cases c on c.id = f.case_id and c.deleted_at is null
                     join public.app_documents d on d.id = f.document_id
                    where c.organization_id = o.id and f.file_kind = 'agreement' and coalesce(f.doc_kind, c.kind) = kd.kind
                      and (c.year = y.y
                           or (case when f.valid_from is null and f.valid_to is null then c.valid_from else f.valid_from end <= pg_catalog.make_date(y.y, 6, 30)
                               and case when f.valid_from is null and f.valid_to is null then c.valid_to else f.valid_to end >= pg_catalog.make_date(y.y, 6, 30))))
               group by o.name, kd.kind
               order by o.name, kd.kind limit 100) g;
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('organization', private.app_mcp_clip(n.name, 100), 'year', n.year,
               'case', pg_catalog.jsonb_build_object('id', n.id, 'title', private.app_mcp_clip(n.title, 60))) order by n.name, n.year desc), '[]'::jsonb) into v_nofile
        from (select c.id, c.title, c.year, o.name
                from public.app_bargaining_cases c left join public.app_suborganizations o on o.id = c.organization_id
               where c.workspace_id = v_ws and c.deleted_at is null and c.status = 'concluded'
                 and not exists (select 1 from public.app_bargaining_case_files f join public.app_documents d on d.id = f.document_id where f.case_id = c.id and f.file_kind = 'agreement')
               order by o.name, c.year desc limit 60) n;
    end if;
    v_head := pg_catalog.jsonb_build_object('type', 'agreement_outline', 'as_of', v_as_of, 'documents_total', v_total, 'page', v_page,
      'next_page', case when v_total > v_page * v_size then v_page + 1 end,
      'missing', v_missing, 'concluded_without_file', v_nofile);
  else
    v_size := 150;
    v_head := private.app_mcp_agreement_doc(v_doc, v_as_of);
    if v_head is null or not exists (select 1 from public.app_bargaining_case_files f where f.id = v_doc and f.workspace_id = v_ws) then
      perform private.app_mcp_gate_done('web2_agreement_outline', 0, 0);
      return pg_catalog.jsonb_build_object('records', '[]'::jsonb, 'truncated', false, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
    end if;
    select pg_catalog.count(*)::integer into v_total from public.app_bargaining_clauses c where c.case_file_id = v_doc;
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'agreement_clause_line', 'clause_id', c.id,
             'label', private.app_mcp_agreement_label(c.piece_type, c.in_addendum, c.article_no, c.title),
             'chapter', c.chapter, 'chars', pg_catalog.char_length(c.body), 'topics', pg_catalog.to_jsonb(c.topics),
             'needs_check', c.flag <> 'ok', 'check_reason', case when c.flag <> 'ok' then c.flag_reason end) order by c.seq), '[]'::jsonb) into v_rows
      from public.app_bargaining_clauses c
     where c.case_file_id = v_doc and c.seq > (v_page - 1) * v_size and c.seq <= v_page * v_size;
    v_head := pg_catalog.jsonb_build_object('type', 'agreement_document') || v_head || pg_catalog.jsonb_build_object('as_of', v_as_of, 'clauses_total', v_total,
      'needs_check', (select pg_catalog.count(*) from public.app_bargaining_clauses c where c.case_file_id = v_doc and c.flag <> 'ok'),
      'page', v_page, 'next_page', case when exists (select 1 from public.app_bargaining_clauses c where c.case_file_id = v_doc and c.seq > v_page * v_size) then v_page + 1 end);
  end if;
  perform private.app_mcp_gate_done('web2_agreement_outline', pg_catalog.jsonb_array_length(v_rows), 0);
  return pg_catalog.jsonb_build_object('records', pg_catalog.jsonb_build_array(v_head) || v_rows,
    'truncated', (v_head ->> 'next_page') is not null, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_agreement_outline(text, text, integer) from public, anon, service_role;
grant execute on function public.app_mcp_agreement_outline(text, text, integer) to authenticated;

-- web2_agreement_clauses_find: 조항 찾기. 주제(이름표)·낱말(제목+원문, 띄어쓰기 무시, 6개까지 모두 포함) 중 하나 이상.
--   담당조직마다 한 줄씩 답한다(한 쪽 6곳): 있으면 조항(조직당 4개까지, 현행·새 판 먼저, 원문 앞 700자), 없으면 found false + 까닭.
--   까닭은 셋으로 가른다: '찾아봤지만 없음'(읽을 수 있는 문서를 찾아봄) / '읽을 수 있는 합의서 없음'(스캔본·잠긴 파일·읽기 실패·아직 안 나눔뿐) / '합의서 없음'.
--   기본 범위(scope current)는 현행과 기간 모름. 지난 판·시행 전은 scope all일 때만 찾고, 빠진 문서 수를 out_of_scope로 알린다.
create function public.app_mcp_agreement_clauses_find(p_topic text default null, p_query text default null, p_organization text default null,
                                                      p_doc_kind text default null, p_scope text default null, p_as_of text default null, p_page integer default 1)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_topic text := private.app_mcp_arg(p_topic, 20);
  v_query text := private.app_mcp_arg(p_query, 100);
  v_q text := private.app_mcp_arg(p_organization, 50);
  v_kind_in text := private.app_mcp_arg(p_doc_kind, 20);
  v_kind text;
  v_scope text := coalesce(private.app_mcp_arg(p_scope, 10), 'current');
  v_as_of date := private.app_mcp_agreement_day(p_as_of);
  v_page integer := coalesce(p_page, 1);
  v_size constant integer := 6;
  v_words text[];
  v_ws uuid;
  v_orgs uuid[];
  v_total integer;
  v_org record;
  v_docs jsonb;
  v_found jsonb;
  v_n integer;
  v_rows jsonb := '[]'::jsonb;
  v_hits integer := 0;
  v_ex integer := 700;
  v_len integer := 0;
  v_rec jsonb;
begin
  if v_kind_in is not null then
    v_kind := case v_kind_in when '단체협약' then 'collective' when '임금협약' then 'wage' when '보충협약' then 'supplement' when '별도 합의서' then 'separate'
                             when 'collective' then 'collective' when 'wage' then 'wage' when 'supplement' then 'supplement' when 'separate' then 'separate' end;
  end if;
  if (v_topic is null and v_query is null) or v_scope not in ('current', 'all') or v_page < 1 or v_page > 200
     or (v_kind_in is not null and v_kind is null) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_query is not null then
    select pg_catalog.array_agg(distinct pg_catalog.lower(w)) into v_words
      from pg_catalog.regexp_split_to_table(v_query, '\s+') w where w <> '';
    if v_words is null or pg_catalog.cardinality(v_words) > 6 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
  end if;
  v_ws := private.app_mcp_gate('web2_agreement_clauses_find');
  if v_q is not null then
    select pg_catalog.array_agg(o.id order by o.name) into v_orgs
      from public.app_suborganizations o
     where o.workspace_id = v_ws and o.deleted_at is null
       and (o.id::text = pg_catalog.lower(v_q) or pg_catalog.lower(o.name) = pg_catalog.lower(v_q)
            or exists (select 1 from pg_catalog.unnest(coalesce(o.aliases, '{}'::text[])) x where pg_catalog.lower(x) = pg_catalog.lower(v_q)));
    if v_orgs is null then
      select pg_catalog.array_agg(k.id order by k.name) into v_orgs
        from (select o.id, o.name from public.app_suborganizations o
               where o.workspace_id = v_ws and o.deleted_at is null
                 and pg_catalog.strpos(pg_catalog.lower(o.name), pg_catalog.lower(v_q)) > 0
               order by o.name limit 6) k;
    end if;
  else
    select pg_catalog.array_agg(o.id order by o.name, o.id) into v_orgs
      from public.app_suborganizations o where o.workspace_id = v_ws and o.deleted_at is null;
  end if;
  v_orgs := coalesce(v_orgs, '{}'::uuid[]);
  v_total := pg_catalog.cardinality(v_orgs);
  for v_org in
    select o.id, o.name from pg_catalog.unnest(v_orgs[(v_page - 1) * v_size + 1 : v_page * v_size]) with ordinality u(id, ord)
      join public.app_suborganizations o on o.id = u.id order by u.ord
  loop
    -- 이 조직의 합의서 문서(종류 거르기 뒤): 머리 + 글 상태 + 범위 안인지.
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', f.id, 'state', f.text_state, 'head', h.j,
             'in_scope', v_scope = 'all' or (h.j ->> 'validity') in ('현행', '기간 모름'),
             'unsplit', exists (select 1 from public.app_bargaining_clauses x where x.case_file_id = f.id and x.flag = 'unsplit')
                        and not exists (select 1 from public.app_bargaining_clauses x where x.case_file_id = f.id and x.piece_type in ('article', 'item')))
             order by c.year desc, f.created_at desc, f.id), '[]'::jsonb) into v_docs
      from public.app_bargaining_case_files f
      join public.app_bargaining_cases c on c.id = f.case_id and c.deleted_at is null
     cross join lateral (select private.app_mcp_agreement_doc(f.id, v_as_of) as j) h
     where f.workspace_id = v_ws and c.organization_id = v_org.id and f.file_kind = 'agreement' and h.j is not null
       and (v_kind is null or coalesce(f.doc_kind, c.kind) = v_kind);
    select pg_catalog.count(*)::integer,
           coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_set(k.j, '{document}', (k.j -> 'document') - 'organization') - 'type' order by m.rk) filter (where m.rk <= 4), '[]'::jsonb)
      into v_n, v_found
      from (select c.id, pg_catalog.row_number() over (order by case d.x -> 'head' ->> 'validity' when '현행' then 0 when '기간 모름' then 1 when '시행 전' then 2 else 3 end,
                     (d.x -> 'head' ->> 'valid_from') desc nulls last, (d.x -> 'head' ->> 'year')::integer desc, c.case_file_id, c.seq) as rk
              from pg_catalog.jsonb_array_elements(v_docs) d(x)
              join public.app_bargaining_clauses c on c.case_file_id = (d.x ->> 'id')::uuid
             where (d.x ->> 'in_scope')::boolean and d.x ->> 'state' = 'ready'
               and (v_topic is null or v_topic = any (c.topics))
               and (v_words is null or not exists (
                     select 1 from pg_catalog.unnest(v_words) w
                      where pg_catalog.strpos(pg_catalog.lower(pg_catalog.regexp_replace(coalesce(c.title, '') || c.body, '\s+', '', 'g')), w) = 0))) m
      left join lateral (select private.app_mcp_agreement_clause(m.id, v_as_of, v_ex) as j) k on m.rk <= 4;
    v_hits := v_hits + least(v_n, 4);
    v_rec := pg_catalog.jsonb_build_object(
      'type', 'agreement_find', 'organization', pg_catalog.jsonb_build_object('id', v_org.id, 'name', private.app_mcp_clip(v_org.name, 100)),
      'found', v_n > 0,
      'why_not', case when v_n > 0 then null
        when not exists (select 1 from pg_catalog.jsonb_array_elements(v_docs) d(x) where (d.x ->> 'in_scope')::boolean)
          then case when pg_catalog.jsonb_array_length(v_docs) = 0 then '합의서 없음' else '범위 안 합의서 없음(지난 판·시행 전만 있음)' end
        when not exists (select 1 from pg_catalog.jsonb_array_elements(v_docs) d(x) where (d.x ->> 'in_scope')::boolean and d.x ->> 'state' = 'ready')
          then '읽을 수 있는 합의서 없음'
        else '찾아봤지만 없음' end,
      'clauses', v_found, 'more', greatest(v_n - 4, 0),
      'searched', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc_id', s.x ->> 'id', 'title', s.x -> 'head' -> 'title', 'doc_kind', s.x -> 'head' -> 'doc_kind',
                     'validity', s.x -> 'head' -> 'validity', 'valid_to', s.x -> 'head' -> 'valid_to') || case when (s.x ->> 'unsplit')::boolean then pg_catalog.jsonb_build_object('unsplit', true) else '{}'::jsonb end)
                   from (select d.x from pg_catalog.jsonb_array_elements(v_docs) with ordinality d(x, ord)
                          where (d.x ->> 'in_scope')::boolean and d.x ->> 'state' = 'ready' order by d.ord limit 8) s), '[]'::jsonb),
      'unread', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc_id', s.x ->> 'id', 'title', s.x -> 'head' -> 'title', 'doc_kind', s.x -> 'head' -> 'doc_kind',
                     'state', s.x -> 'head' -> 'text_state', 'validity', s.x -> 'head' -> 'validity'))
                   from (select d.x from pg_catalog.jsonb_array_elements(v_docs) with ordinality d(x, ord)
                          where (d.x ->> 'in_scope')::boolean and d.x ->> 'state' <> 'ready' order by d.ord limit 8) s), '[]'::jsonb),
      'out_of_scope', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_docs) d(x) where not (d.x ->> 'in_scope')::boolean));
    v_rows := v_rows || pg_catalog.jsonb_build_array(v_rec);
    -- 응답 상한(Edge 봉투 61,440자)을 넘지 않게: 이 쪽에 실은 글이 40,000자를 넘으면 뒤 조직의 발췌는 250자로 줄인다(cut true — 전체는 agreement_clause_get).
    v_len := v_len + pg_catalog.char_length(v_rec::text);
    if v_len > 40000 then
      v_ex := 250;
    end if;
  end loop;
  perform private.app_mcp_gate_done('web2_agreement_clauses_find', v_hits, 0);
  return pg_catalog.jsonb_build_object(
    'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'agreement_find_summary', 'as_of', v_as_of, 'scope', v_scope,
        'organizations_total', v_total, 'page', v_page, 'next_page', case when v_total > v_page * v_size then v_page + 1 end)) || v_rows,
    'truncated', v_total > v_page * v_size, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_agreement_clauses_find(text, text, text, text, text, text, integer) from public, anon, service_role;
grant execute on function public.app_mcp_agreement_clauses_find(text, text, text, text, text, text, integer) to authenticated;

-- web2_agreement_clause_get: 조항 원문 전체. 조항 ID 1~10개(준 차례대로) 또는 문서 ID + 쪽(문서를 처음부터 차례로).
--   한 번에 원문 합 30,000자까지. ID로 부른 것 중 넘친 것은 not_returned에 ID로, 문서로 부른 것은 next_page로 잇는다.
create function public.app_mcp_agreement_clause_get(p_clause_ids text[] default null, p_doc_id text default null, p_as_of text default null, p_page integer default 1)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_doc uuid := case when private.app_mcp_arg(p_doc_id, 36) is null then null else private.app_mcp_uuid(p_doc_id) end;
  v_as_of date := private.app_mcp_agreement_day(p_as_of);
  v_page integer := coalesce(p_page, 1);
  v_budget constant integer := 30000;
  v_ids uuid[] := '{}';
  v_ws uuid;
  v_rows jsonb := '[]'::jsonb;
  v_left jsonb := '[]'::jsonb;
  v_missing jsonb := '[]'::jsonb;
  v_sum integer := 0;
  v_cur integer := 1;
  v_pages integer := 1;
  v_len integer;
  v_j jsonb;
  r record;
  t text;
begin
  if v_page < 1 or v_page > 200 or (p_clause_ids is null) = (v_doc is null)
     or (p_clause_ids is not null and (pg_catalog.cardinality(p_clause_ids) < 1 or pg_catalog.cardinality(p_clause_ids) > 10 or v_page <> 1)) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_clause_ids is not null then
    foreach t in array p_clause_ids loop
      v_ids := v_ids || private.app_mcp_uuid(t);
    end loop;
  end if;
  v_ws := private.app_mcp_gate('web2_agreement_clause_get');
  if v_doc is null then
    for r in select u.id, u.ord, c.id as found, pg_catalog.char_length(c.body) as n, c.case_file_id, c.seq
               from pg_catalog.unnest(v_ids) with ordinality u(id, ord)
               left join public.app_bargaining_clauses c on c.id = u.id and c.workspace_id = v_ws
              order by u.ord
    loop
      v_j := case when r.found is null then null else private.app_mcp_agreement_clause(r.id, v_as_of, null) end;
      if v_j is null then
        v_missing := v_missing || pg_catalog.to_jsonb(r.id);
      elsif v_sum + r.n > v_budget and v_sum > 0 then
        v_left := v_left || pg_catalog.to_jsonb(r.id);
      else
        v_sum := v_sum + r.n;
        v_rows := v_rows || pg_catalog.jsonb_build_array(v_j || pg_catalog.jsonb_build_object(
          'prev', (select private.app_mcp_agreement_label(p.piece_type, p.in_addendum, p.article_no, p.title) from public.app_bargaining_clauses p where p.case_file_id = r.case_file_id and p.seq = r.seq - 1),
          'next', (select private.app_mcp_agreement_label(p.piece_type, p.in_addendum, p.article_no, p.title) from public.app_bargaining_clauses p where p.case_file_id = r.case_file_id and p.seq = r.seq + 1)));
      end if;
    end loop;
    perform private.app_mcp_gate_done('web2_agreement_clause_get', pg_catalog.jsonb_array_length(v_rows), 0);
    return pg_catalog.jsonb_build_object(
      'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'agreement_clause_get', 'as_of', v_as_of, 'returned', pg_catalog.jsonb_array_length(v_rows),
          'not_returned', v_left, 'not_found', v_missing)) || v_rows,
      'truncated', pg_catalog.jsonb_array_length(v_left) > 0, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
  end if;
  v_j := private.app_mcp_agreement_doc(v_doc, v_as_of);
  if v_j is null or not exists (select 1 from public.app_bargaining_case_files f where f.id = v_doc and f.workspace_id = v_ws) then
    perform private.app_mcp_gate_done('web2_agreement_clause_get', 0, 0);
    return pg_catalog.jsonb_build_object('records', '[]'::jsonb, 'truncated', false, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
  end if;
  -- 문서를 처음부터: 조항을 차례로 담다가 원문 합이 예산을 넘으면 다음 쪽으로 넘긴다.
  for r in select c.id, pg_catalog.char_length(c.body) as n from public.app_bargaining_clauses c where c.case_file_id = v_doc order by c.seq loop
    if v_sum + r.n > v_budget and v_sum > 0 then
      v_cur := v_cur + 1;
      v_sum := 0;
    end if;
    v_sum := v_sum + r.n;
    if v_cur = v_page then
      v_rows := v_rows || pg_catalog.jsonb_build_array(private.app_mcp_agreement_clause(r.id, v_as_of, null) - 'document');
    end if;
  end loop;
  v_pages := v_cur;
  perform private.app_mcp_gate_done('web2_agreement_clause_get', pg_catalog.jsonb_array_length(v_rows), 0);
  return pg_catalog.jsonb_build_object(
    'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'agreement_document') || v_j
        || pg_catalog.jsonb_build_object('as_of', v_as_of, 'page', v_page, 'pages', v_pages, 'next_page', case when v_page < v_pages then v_page + 1 end)) || v_rows,
    'truncated', v_page < v_pages, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_agreement_clause_get(text[], text, text, integer) from public, anon, service_role;
grant execute on function public.app_mcp_agreement_clause_get(text[], text, text, integer) to authenticated;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226180000', 'agreement_mcp_read', array['AGREEMENT 4: app_mcp_read_log tool check widened by three names (web2_agreement_outline, web2_agreement_clauses_find, web2_agreement_clause_get); private.app_mcp_gate replaced with the same name, signature, SECURITY DEFINER, empty search_path and grants, keeping every tg_bot_db edition check and adding the three tool names plus the operator feature bargaining check for them; private SECURITY INVOKER helpers app_mcp_bargain_row(uuid) and app_mcp_bargain_code(text,text) replaced adding only the separate kind name; new private SECURITY INVOKER helpers app_mcp_agreement_kind, app_mcp_agreement_label, app_mcp_agreement_doc, app_mcp_agreement_clause, app_mcp_agreement_day; public SECURITY INVOKER read RPCs app_mcp_agreement_outline(text,text,integer), app_mcp_agreement_clauses_find(text,text,text,text,text,text,integer), app_mcp_agreement_clause_get(text[],text,text,integer) with fixed column lists, authenticated execute only; no table, column, policy, table grant or row change; no write tool; no anon, PUBLIC or service_role privilege; pre-request allow list widening is a separate SQL Editor file']);
commit;
