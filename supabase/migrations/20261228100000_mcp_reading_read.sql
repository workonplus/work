begin;
-- MCP 저장한 글 읽기(요청 #4994, 설계 docs/design/mcp-claude-read.md 18절): AI 연결 읽기 도구 2개 — 저장한 글 목록·저장한 글 한 건.
-- 바탕: 지금 main의 마지막 판 위에 더하기만 한다(옛 판을 이어받지 않는다). 다시 만드는 것마다 마지막으로 정의한 migration은
--   문지기 private.app_mcp_gate = 20261227070000_slim_users_write_gate(봇 20261226000000_tg_bot_db 판 + 전체 기능 full_app 확인),
--   기록 표 도구 이름 검사 app_mcp_read_log_tool_check = 20261226000000_tg_bot_db(36개: 읽기 21 + 봇 읽기 15),
--   옮기기 트리거 함수 private.app_mcp_settings_sync = 20261217180000_mcp_clients 이다. 셋 모두 앞 판 원문과 다르면(해시·이름 수) 아무것도 바꾸지 않고 멈춘다.
-- 무엇:
--   영역 칸 area_reading(기본 켬)을 연결 표 app_mcp_clients와 옛 설정 표 app_mcp_settings에 더한다. 화면(일반 로그인)만 고친다(다른 영역 칸과 같은 칸 단위 권한,
--     위임 열쇠는 기존 정책이 거절). 옛 설정 표 → 연결 줄 옮기기 트리거 함수는 같은 본문에 이 칸만 더해 다시 만든다(INVOKER 그대로, 실행권 없음 그대로).
--   기록 표 app_mcp_read_log 도구 이름 검사 36개 → 38개(reading_list·reading_get). 같은 이름 검사로 다시 만든다(앞 36개는 글자 그대로).
--   문지기 private.app_mcp_gate 교체(같은 이름·인자·DEFINER·search_path ''·실행권 그대로 — 다시 주지 않는다). 앞 판(20261227070000) 본문 그대로에
--     ① 허용 도구 이름 2개 ② 두 도구의 영역 = reading(영역 스위치 area_reading이 꺼져 있으면 AREA_OFF)만 더한다.
--     위임 열쇠만·주인 작업공간 하나·전체 기능(full_app) 작업공간만·연결 줄(일반·봇)·봇 도구는 봇 연결만·스위치·끊기·운영자 기능·앱 잠금·상한·기록은 한 줄도 빼지 않는다.
--   읽기 함수 public.app_mcp_reading_list(낱말·안 읽은 것만·건수)·public.app_mcp_reading_get(저장한 글 ID·쪽)
--     — SECURITY INVOKER·search_path ''·authenticated만 실행. 입력 검사 뒤 첫 일로 문지기를 부르고(작업공간은 문지기가 위임 열쇠로 정함, 입력으로 받지 않음),
--     표 읽기는 기존 주인 RLS + 휴지통 숨김 정책이 그대로 걸린다. 칸은 함수 안 고정 목록만 내보낸다.
--     목록에는 본문이 없다(제목·출처·주소·저장한 날·읽음·본문 글자 수·밑줄 수·메모 수). 한 건은 본문을 8,000자 쪽으로 나누고, 첫 쪽에만 내 밑줄(40개까지)·메모(20개까지)를 싣는다.
--     읽기만 한다: 읽음 시각(read_at)을 포함해 어떤 줄도 고치지 않는다. 직접 쓴 글(노트가 원본인 줄)은 내보내지 않는다(노트 도구의 잠금 판정을 그대로 쓰게).
-- 안 하는 것: 표·정책·기존 칸·자료 변경, 쓰기 도구, anon·PUBLIC·service_role 권한, rtw 객체. 공유(app_collab_*) 길 없음(내 작업공간만).
-- 요청 전 함수(L1)의 허용 RPC 이름 목록은 SQL Editor 파일 docs/ops/mcp-claude-reading-guard.*.sql로 넓힌다(이 두 함수만).
-- 이 뒤에 문지기를 다시 만드는 migration은 이 파일의 도구 이름 둘과 영역 reading 두 줄을 그대로 실어야 한다.
-- 짝: docs/20261228100000_mcp_reading_read.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261228100000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261217180000' and name = 'mcp_clients')
           or (version = '20261217193000' and name = 'reading_note') or (version = '20261213100000' and name = 'reading_trash')
           or (version = '20261226000000' and name = 'tg_bot_db') or (version = '20261227070000' and name = 'slim_users_write_gate')) <> 5
     -- 문지기: 지금 main의 마지막 판(20261227070000 — 봇 판 + 전체 기능 확인) 원문 그대로여야 한다. 실행권도 그대로(authenticated만).
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)') and prosecdef and proconfig = array['search_path=""']
                     and md5(prosrc) = '675ee748e0bb5183a5b03343ea5270ce')
     or not has_function_privilege('authenticated', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('anon', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('service_role', 'private.app_mcp_gate(text)', 'execute')
     -- 기록 표 도구 이름 검사: 봇 판 36개(따옴표 72개).
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_read_log') and c.conname = 'app_mcp_read_log_tool_check'
           and pg_get_constraintdef(c.oid) like '%web2_bargaining_case_get%' and pg_get_constraintdef(c.oid) like '%tgb_google_read%'
           and pg_get_constraintdef(c.oid) not like '%reading%'
           and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 72) <> 1
     or to_regprocedure('public.app_mcp_reading_list(text,boolean,integer)') is not null
     or to_regprocedure('public.app_mcp_reading_get(text,integer)') is not null
     -- 옮기기 트리거 함수: 연결 표 판(20261217180000) 원문 그대로, INVOKER, 실행권 없음.
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_settings_sync()') and not prosecdef and proconfig = array['search_path=""']
                     and md5(prosrc) = 'ecbabcc96a9a467df5206cf6756cf9f2')
     or exists (select 1 from pg_attribute a where a.attrelid in (to_regclass('public.app_mcp_clients'), to_regclass('public.app_mcp_settings'))
                  and a.attname = 'area_reading' and not a.attisdropped)
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_mcp_clients') and not a.attisdropped
           and a.attname in ('workspace_id', 'client_id', 'client_key', 'kind', 'enabled', 'area_telegram', 'revoked_before')) <> 7
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_mcp_settings') and not a.attisdropped
           and a.attname in ('workspace_id', 'enabled', 'allowed_client_id', 'area_telegram', 'write_enabled')) <> 5
     or to_regprocedure('private.app_mcp_tgb_read_tools()') is null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or to_regprocedure('private.app_mcp_locked_areas()') is null
     or to_regprocedure('private.app_mcp_gate_done(text,integer,integer)') is null
     or to_regprocedure('private.app_mcp_clip(text,integer)') is null
     or to_regprocedure('private.app_mcp_arg(text,integer)') is null
     or to_regprocedure('private.app_mcp_uuid(text)') is null
     or to_regprocedure('private.app_mcp_page(text,integer)') is null
     or to_regprocedure('private.app_mcp_words(text)') is null
     or to_regprocedure('private.app_mcp_hit(text,text[])') is null
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_reading_items') and not attisdropped
           and attname in ('id', 'workspace_id', 'url', 'title', 'site', 'saved_at', 'read_at', 'body', 'body_state', 'origin',
                           'news_article_id', 'outside_article_id', 'note_id', 'deleted_at')) <> 14
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_news_highlights') and not attisdropped
           and attname in ('id', 'workspace_id', 'source_type', 'source_id', 'quote', 'memo', 'created_at')) <> 7
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_memos') and not attisdropped
           and attname in ('id', 'workspace_id', 'target_type', 'target_id', 'body', 'quote', 'created_at')) <> 7
     or exists (select 1 from pg_class where oid in (to_regclass('public.app_reading_items'), to_regclass('public.app_news_highlights'), to_regclass('public.app_memos'))
                and not relrowsecurity) then
    raise exception 'MCP_READING_READ_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 영역 칸 ------------------------------------------------------------------------------------------
alter table public.app_mcp_clients add column area_reading boolean not null default true;
grant update (area_reading) on table public.app_mcp_clients to authenticated;
alter table public.app_mcp_settings add column area_reading boolean not null default true;
grant update (area_reading) on table public.app_mcp_settings to authenticated;

-- 옛 설정 표 → 연결 줄 옮기기: 마지막 판(20261217180000_mcp_clients) 본문 그대로에 area_reading 칸만 더한다.
create or replace function private.app_mcp_settings_sync()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.app_mcp_clients c
     set enabled = new.enabled, area_diary = new.area_diary, area_calls = new.area_calls, area_recordings = new.area_recordings,
         area_basket = new.area_basket, area_family = new.area_family, area_telegram = new.area_telegram, area_reading = new.area_reading,
         write_on = new.write_enabled, updated_at = pg_catalog.now()
   where c.workspace_id = new.workspace_id and c.client_id = new.allowed_client_id and c.kind = 'general'
     and (c.enabled, c.area_diary, c.area_calls, c.area_recordings, c.area_basket, c.area_family, c.area_telegram, c.area_reading, c.write_on)
         is distinct from (new.enabled, new.area_diary, new.area_calls, new.area_recordings, new.area_basket, new.area_family, new.area_telegram, new.area_reading, new.write_enabled);
  if new.revoked_before is not null and new.revoked_before is distinct from old.revoked_before then
    update public.app_mcp_clients c
       set revoked_before = new.revoked_before, updated_at = pg_catalog.now()
     where c.workspace_id = new.workspace_id and (c.revoked_before is null or c.revoked_before < new.revoked_before);
  end if;
  return new;
end
$$;
revoke all on function private.app_mcp_settings_sync() from public, anon, authenticated, service_role;

-- 기록 표 도구 이름 검사(앞 판 36개 = 읽기 21 + 봇 읽기 15, 거기에 2개) ----------------------------------------------
alter table public.app_mcp_read_log drop constraint app_mcp_read_log_tool_check;
alter table public.app_mcp_read_log add constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status', 'ledger_search', 'ledger_get', 'web2_notes_search',
    'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list',
    'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get', 'web2_tg_search',
    'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get',
    'tgb_alerts_due', 'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file',
    'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_google_read',
    'reading_list', 'reading_get'));

-- 문지기 교체. 앞 판(20261227070000_slim_users_write_gate) 검사 한 줄도 빼지 않고, 저장한 글 도구 이름 2개와 영역 reading만 더한다. 실행 권한은 그대로(다시 주지 않는다).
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

-- 읽기 함수 ---------------------------------------------------------------------------------------

-- reading_list: 저장한 글 목록. 최근 저장순, 낱말(제목·출처·주소·본문에 모두 들어 있는 것)·안 읽은 것만. 본문은 싣지 않는다. 휴지통·직접 쓴 글 제외.
create function public.app_mcp_reading_list(p_query text default null, p_unread boolean default null, p_limit integer default 20)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_q text := private.app_mcp_arg(p_query, 100);
  v_limit integer := coalesce(p_limit, 20);
  v_words text[];
  v_ws uuid;
  v_total integer;
  v_records jsonb;
begin
  if v_limit < 1 or v_limit > 50 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_words := private.app_mcp_words(v_q);
  v_ws := private.app_mcp_gate('reading_list');
  with hits as (
    select r.id, r.title, r.site, r.url, r.saved_at, r.read_at, r.body, r.body_state, r.origin, r.news_article_id, r.outside_article_id
      from public.app_reading_items r
     where r.workspace_id = v_ws and r.deleted_at is null and r.note_id is null
       and (p_unread is not true or r.read_at is null)
       and private.app_mcp_hit(coalesce(r.title, '') || ' ' || coalesce(r.site, '') || ' ' || coalesce(r.url, '') || ' ' || coalesce(r.body, ''), v_words)
  )
  select pg_catalog.count(*)::integer,
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'type', 'reading', 'id', k.id, 'title', private.app_mcp_clip(k.title, 300), 'site', private.app_mcp_clip(k.site, 120),
             'url', private.app_mcp_clip(k.url, 2000), 'saved_on', (k.saved_at at time zone 'Asia/Seoul')::date, 'read', k.read_at is not null,
             'body_state', k.body_state, 'length', pg_catalog.char_length(coalesce(k.body, '')),
             'highlight_count', (select pg_catalog.count(*)::integer from public.app_news_highlights h
                                  where h.workspace_id = v_ws and ((h.source_type = 'reading' and h.source_id = k.id)
                                     or (h.source_type = 'news' and h.source_id = k.news_article_id)
                                     or (h.source_type = 'outside' and h.source_id = k.outside_article_id))),
             'memo_count', (select pg_catalog.count(*)::integer from public.app_memos m
                             where m.workspace_id = v_ws and ((m.target_type = 'reading' and m.target_id = k.id)
                                or (m.target_type = 'news' and m.target_id = k.news_article_id)
                                or (m.target_type = 'outside' and m.target_id = k.outside_article_id))))
             order by k.saved_at desc, k.id)
           from (select h2.* from hits h2 order by h2.saved_at desc, h2.id limit v_limit) k), '[]'::jsonb)
    into v_total, v_records
    from hits;
  perform private.app_mcp_gate_done('reading_list', pg_catalog.jsonb_array_length(v_records), 0);
  return pg_catalog.jsonb_build_object('records', v_records, 'truncated', v_total > v_limit, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_reading_list(text, boolean, integer) from public, anon, service_role;
grant execute on function public.app_mcp_reading_list(text, boolean, integer) to authenticated;

-- reading_get: 저장한 글 한 건 — 본문(쪽 나눔). 첫 쪽에만 내 밑줄(40개까지, 글 300자·메모 300자)과 메모(20개까지, 글 600자·인용 200자)를 싣는다.
create function public.app_mcp_reading_get(p_item_id text, p_page integer default 1)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := private.app_mcp_uuid(p_item_id);
  v_page integer := coalesce(p_page, 1);
  v_ws uuid;
  v_records jsonb := '[]'::jsonb;
begin
  if v_page < 1 or v_page > 200 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ws := private.app_mcp_gate('reading_get');
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'type', 'reading', 'id', k.id, 'title', private.app_mcp_clip(k.title, 300), 'site', private.app_mcp_clip(k.site, 120),
      'url', private.app_mcp_clip(k.url, 2000), 'saved_on', (k.saved_at at time zone 'Asia/Seoul')::date, 'read', k.read_at is not null,
      'body_state', k.body_state, 'body', private.app_mcp_page(k.body, v_page),
      'highlight_count', (select pg_catalog.count(*)::integer from public.app_news_highlights h
                           where h.workspace_id = v_ws and ((h.source_type = 'reading' and h.source_id = k.id)
                              or (h.source_type = 'news' and h.source_id = k.news_article_id)
                              or (h.source_type = 'outside' and h.source_id = k.outside_article_id))),
      'memo_count', (select pg_catalog.count(*)::integer from public.app_memos m
                      where m.workspace_id = v_ws and ((m.target_type = 'reading' and m.target_id = k.id)
                         or (m.target_type = 'news' and m.target_id = k.news_article_id)
                         or (m.target_type = 'outside' and m.target_id = k.outside_article_id))),
      'highlights', case when v_page = 1 then coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'quote', private.app_mcp_clip(x.quote, 300), 'memo', private.app_mcp_clip(x.memo, 300), 'on', (x.created_at at time zone 'Asia/Seoul')::date)
            order by x.created_at, x.id)
          from (select h.id, h.quote, h.memo, h.created_at from public.app_news_highlights h
                 where h.workspace_id = v_ws and ((h.source_type = 'reading' and h.source_id = k.id)
                    or (h.source_type = 'news' and h.source_id = k.news_article_id)
                    or (h.source_type = 'outside' and h.source_id = k.outside_article_id))
                 order by h.created_at, h.id limit 40) x), '[]'::jsonb) end,
      'memos', case when v_page = 1 then coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'body', private.app_mcp_clip(x.body, 600), 'quote', private.app_mcp_clip(x.quote, 200), 'on', (x.created_at at time zone 'Asia/Seoul')::date)
            order by x.created_at, x.id)
          from (select m.id, m.body, m.quote, m.created_at from public.app_memos m
                 where m.workspace_id = v_ws and ((m.target_type = 'reading' and m.target_id = k.id)
                    or (m.target_type = 'news' and m.target_id = k.news_article_id)
                    or (m.target_type = 'outside' and m.target_id = k.outside_article_id))
                 order by m.created_at, m.id limit 20) x), '[]'::jsonb) end)), '[]'::jsonb)
    into v_records
    from public.app_reading_items k
   where k.id = v_id and k.workspace_id = v_ws and k.deleted_at is null and k.note_id is null;
  perform private.app_mcp_gate_done('reading_get', pg_catalog.jsonb_array_length(v_records), 0);
  return pg_catalog.jsonb_build_object('records', v_records, 'truncated', false, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_reading_get(text, integer) from public, anon, service_role;
grant execute on function public.app_mcp_reading_get(text, integer) to authenticated;

-- 적용 안 사후 확인: 어긋나면 통째로 취소된다.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)')
        and prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = '088a872581374495b5cb1db0d095918f'
        and proacl::text !~ '(^|[{,])(anon|service_role)?=') <> 1
     or not has_function_privilege('authenticated', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('anon', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('service_role', 'private.app_mcp_gate(text)', 'execute')
     or (select count(*) from pg_proc where oid in (to_regprocedure('public.app_mcp_reading_list(text,boolean,integer)'), to_regprocedure('public.app_mcp_reading_get(text,integer)'))
           and not prosecdef and proconfig = array['search_path=""'] and proacl::text !~ '(^|[{,])(anon|service_role)?=') <> 2
     or has_function_privilege('anon', 'public.app_mcp_reading_list(text,boolean,integer)', 'execute')
     or has_function_privilege('service_role', 'public.app_mcp_reading_list(text,boolean,integer)', 'execute')
     or has_function_privilege('anon', 'public.app_mcp_reading_get(text,integer)', 'execute')
     or has_function_privilege('service_role', 'public.app_mcp_reading_get(text,integer)', 'execute')
     or has_function_privilege('authenticated', 'private.app_mcp_settings_sync()', 'execute')
     or has_function_privilege('anon', 'private.app_mcp_settings_sync()', 'execute')
     or has_function_privilege('service_role', 'private.app_mcp_settings_sync()', 'execute')
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_read_log') and c.conname = 'app_mcp_read_log_tool_check' and c.convalidated
           and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 76) <> 1
     or has_column_privilege('anon', 'public.app_mcp_clients', 'area_reading', 'update')
     or has_column_privilege('anon', 'public.app_mcp_settings', 'area_reading', 'update') then
    raise exception 'MCP_READING_READ_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261228100000', 'mcp_reading_read', array['MCP reading read on top of the latest gate edition (20261227070000): app_mcp_clients and app_mcp_settings get boolean column area_reading (default true) with column-level update grant to authenticated like the other area columns; private.app_mcp_settings_sync replaced with the same body plus that column; app_mcp_read_log tool check widened from 36 to 38 names (reading_list, reading_get); private.app_mcp_gate replaced with the same name, signature, SECURITY DEFINER, empty search_path and unchanged grants, keeping every check of the previous edition (delegated key, single owner workspace, full_app, connection row, bot rules, switch, revoke, areas, caps, log) and adding the two tool names plus area reading for them; public SECURITY INVOKER read RPCs app_mcp_reading_list(text,boolean,integer) and app_mcp_reading_get(text,integer) with fixed column lists, authenticated execute only, no row is updated (read_at untouched); no policy, existing column or row change; no anon, PUBLIC or service_role privilege; pre-request allow list widening is a separate SQL Editor file']);
commit;
