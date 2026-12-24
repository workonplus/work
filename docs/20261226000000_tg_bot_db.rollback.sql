begin;
-- 20261226000000_tg_bot_db의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표·예약 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 예약 'web2_tg_bot_cleanup' 지움, 문지기·목록 여덟을 바로 앞 판 본문 그대로 되살림, 봇 도구 함수·서버 함수·봇 표 아홉 지움,
--   호출 기록 표 제약과 연결 표 종류 제약을 앞 판으로, 기록 1행 지움.
-- 멈추는 때: 기능 migration(20261226010000~20261226050000)이 적용돼 있음 / 봇 연결 줄이 남아 있음 / 봇 도구 호출 기록이 남아 있음
--   (제약을 되돌릴 수 없다 — 운영에서 그 줄을 먼저 정리한 뒤 다시 실행). 봇 표의 줄(연결·열쇠 암호문 포함)은 표와 함께 사라진다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000' and name = 'tg_bot_db') <> 1 then
    raise exception 'TG_BOT_DB_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version > '20261226000000' and version <= '20261226060000') then
    raise exception 'TG_BOT_DB_ROLLBACK_BLOCKED: feature migrations applied';
  end if;
  -- 운영자 기능 이름 목록이 이 migration 직후 그대로(25개)일 때만 앞 목록(24개)으로 되돌린다. 뒤에 다른 이름이 더해졌으면 멈춘다.
  if (select count(*) from pg_constraint where conrelid = to_regclass('public.app_operator_features')
        and conname = 'app_operator_features_feature_check'
        and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 50) <> 1 then
    raise exception 'TG_BOT_DB_ROLLBACK_BLOCKED: operator feature list changed later';
  end if;
  lock table public.app_mcp_clients in access exclusive mode;
  if exists (select 1 from public.app_mcp_clients where kind = 'bot') then
    raise exception 'TG_BOT_DB_ROLLBACK_BLOCKED: bot connection rows exist';
  end if;
  if exists (select 1 from public.app_operator_features where feature = 'tg_bot') then
    raise exception 'TG_BOT_DB_ROLLBACK_BLOCKED: bot feature rows exist';
  end if;
  if exists (select 1 from public.app_mcp_read_log where tool like 'tgb\_%') or exists (select 1 from public.app_mcp_write_log where tool like 'tgb\_%') then
    raise exception 'TG_BOT_DB_ROLLBACK_BLOCKED: bot tool log rows exist';
  end if;
  if exists (select 1 from cron.job where jobname = 'web2_tg_bot_cleanup') then
    perform cron.unschedule('web2_tg_bot_cleanup');
  end if;
end
$$;

-- 문지기·목록을 바로 앞 판 본문 그대로 되살린다(20261217180000·20261217140000 원문).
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
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  v_client := coalesce(v_claims ->> 'client_id', '');
  v_session := coalesce(v_claims ->> 'session_id', '');
  if p_tool is null or p_tool not in ('web2_org_status', 'web2_business_reports', 'web2_project_status',
      'ledger_search', 'ledger_get', 'web2_notes_search', 'google_where',
      'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list', 'web2_recording_get',
      'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get',
      'web2_tg_search', 'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get') then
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
  -- 1(이어서). 그 작업공간에 이 열쇠의 연결 줄이 있는지(없으면 등록하지 않은 연결). 줄을 잠가 같은 연결의 동시 호출을 한 줄로 세운다(상한 셈이 겹치지 않게).
  --   사진 전용 연결(kind photo)은 읽기 도구를 못 쓴다.
  select c.* into v_c
    from public.app_mcp_clients c
   where c.workspace_id = v_ws and c.client_id = v_client
     for update;
  if v_c.workspace_id is null or v_c.kind <> 'general' then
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
  -- 5. 상한(이 연결만 센다): 최근 1분 20번 미만, 오늘(KST) 300번 미만(통과한 호출만).
  if (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at > pg_catalog.now() - interval '1 minute') >= 20
     or (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at >= v_day_start) >= 300 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  -- 6. 기록 1행(연결 이름은 기록 표 트리거가 채움. 실패하면 읽기도 실패).
  insert into public.app_mcp_read_log(workspace_id, tool, status) values (v_ws, p_tool, 'ok');
  return v_ws;
end
$$;
create or replace function private.app_mcp_write_check(p_lock boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claims jsonb := coalesce((select auth.jwt()), '{}'::jsonb);
  v_client text := coalesce(v_claims ->> 'client_id', '');
  v_session text := coalesce(v_claims ->> 'session_id', '');
  v_owned integer;
  v_ws uuid;
  v_c public.app_mcp_clients%rowtype;
  v_info jsonb;
  v_started timestamptz;
begin
  -- 1. 로그인 + OAuth 클라이언트 열쇠(일반 로그인 열쇠는 client_id가 없어 거절).
  if v_uid is null or v_client = '' then
    return pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  -- 2. 부른 사람이 owner인 작업공간이 정확히 하나.
  select pg_catalog.count(*)::integer, (pg_catalog.array_agg(m.workspace_id))[1] into v_owned, v_ws
    from public.app_workspace_members m
   where m.user_id = v_uid and m.role = 'owner';
  if v_owned <> 1 or v_ws is null or not private.app_is_workspace_owner(v_ws) then
    return pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  if p_lock then
    select c.* into v_c from public.app_mcp_clients c where c.workspace_id = v_ws and c.client_id = v_client for update;
  else
    select c.* into v_c from public.app_mcp_clients c where c.workspace_id = v_ws and c.client_id = v_client;
  end if;
  -- 등록한 연결 줄이 있어야 한다.
  if v_c.workspace_id is null then
    return pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  v_info := pg_catalog.jsonb_build_object('kind', v_c.kind, 'photo', v_c.kind = 'photo' or v_c.photo_on);
  -- 일반 연결만·운영자 기능(SQL로만 넣는 허용 표).
  if v_c.kind <> 'general' or not private.app_workspace_has_feature(v_ws, 'mcp_write') then
    return v_info || pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  -- 3. 연결 스위치. 4. [이 연결 끊기]·[모든 연결 끊기].
  if v_c.enabled is not true then
    return v_info || pg_catalog.jsonb_build_object('status', 'DISCONNECTED');
  end if;
  if v_c.revoked_before is not null then
    if v_session !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return v_info || pg_catalog.jsonb_build_object('status', 'DISCONNECTED');
    end if;
    select se.created_at into v_started from auth.sessions se where se.id = v_session::uuid and se.user_id = v_uid;
    if v_started is null or v_started <= v_c.revoked_before then
      return v_info || pg_catalog.jsonb_build_object('status', 'DISCONNECTED');
    end if;
  end if;
  -- 쓰기 스위치(화면, 기본 꺼짐).
  if v_c.write_on is not true then
    return v_info || pg_catalog.jsonb_build_object('status', 'WRITE_OFF');
  end if;
  return v_info || pg_catalog.jsonb_build_object('status', 'ok', 'workspace_id', v_ws, 'client_key', v_c.client_key);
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
  v_c := private.app_mcp_write_check(true);
  if v_c ->> 'status' <> 'ok' then
    raise exception using errcode = 'PT403', message = v_c ->> 'status';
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
create or replace function private.app_mcp_w_area_open(p_area text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_area in ('calls', 'family'), false)
     and (select pg_catalog.count(*) from public.app_workspace_members m where m.user_id = (select auth.uid()) and m.role = 'owner') = 1
     and exists (
       select 1 from public.app_workspace_members m
         join public.app_mcp_clients c on c.workspace_id = m.workspace_id
        where m.user_id = (select auth.uid()) and m.role = 'owner'
          and c.client_id = coalesce((select auth.jwt()) ->> 'client_id', '') and c.kind = 'general'
          and private.app_workspace_has_feature(m.workspace_id, p_area)
          and (case p_area when 'calls' then c.area_calls when 'family' then c.area_family end) is true)
     and not (p_area = any (private.app_mcp_locked_areas()))
$$;
create or replace function public.app_mcp_attach_commit(p_log_id uuid, p_user_id uuid, p_base timestamptz, p_file jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_c public.app_mcp_clients%rowtype;
  v_note public.app_notes%rowtype;
  v_size bigint;
  v_bytes bigint;
  v_after timestamptz;
  v_att jsonb;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if p_log_id is null or p_user_id is null or p_base is null or pg_catalog.jsonb_typeof(p_file) is distinct from 'object'
     or exists (select 1 from pg_catalog.jsonb_object_keys(p_file) k where k not in ('drive_file_id', 'file_name', 'mime_type', 'size_bytes'))
     or coalesce(p_file ->> 'drive_file_id', '') !~ '^[A-Za-z0-9_-]{1,255}$'
     or pg_catalog.jsonb_typeof(p_file -> 'file_name') is distinct from 'string'
     or pg_catalog.char_length(p_file ->> 'file_name') not between 1 and 255
     or coalesce(p_file ->> 'mime_type', '') !~ '^[^/[:space:]]{1,127}/[^/[:space:]]{1,127}$'
     or pg_catalog.jsonb_typeof(p_file -> 'size_bytes') is distinct from 'number' or (p_file ->> 'size_bytes') !~ '^[0-9]{1,10}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_size := (p_file ->> 'size_bytes')::bigint;
  if v_size < 1 or v_size > 104857600 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;

  select l.* into v_log from public.app_mcp_write_log l where l.id = p_log_id for update;
  if v_log.id is null or v_log.action <> 'attach' or v_log.files is not null or v_log.after_version is not null
     or v_log.undone_at is not null or v_log.called_at < pg_catalog.now() - interval '10 minutes' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_log.tool = 'web2_attach_file' and v_size > 8388608 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;
  -- 부른 사람(basket-files가 Auth로 확인한 사용자)이 그 기록 작업공간의 owner, 허용·스위치가 아직 켜져 있음.
  if not exists (select 1 from public.app_workspace_members m
                  where m.workspace_id = v_log.workspace_id and m.user_id = p_user_id and m.role = 'owner')
     -- 서버 키 호출이라 auth.uid()가 없다: 운영자 기능은 허용 표를 직접 본다(private.app_workspace_has_feature는 부른 사람 owner 확인을 겸함).
     or not exists (select 1 from public.app_operator_features f where f.workspace_id = v_log.workspace_id and f.feature = 'mcp_write') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 확인 때의 연결 줄(같은 작업공간·같은 연결 이름). 서버 키 호출이라 열쇠 client_id가 없어 기록 행의 연결 이름으로 찾는다.
  select c.* into v_c from public.app_mcp_clients c
   where c.workspace_id = v_log.workspace_id and c.client_key = v_log.client_key
     for update;
  if v_c.workspace_id is null or v_c.kind <> 'general' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if v_c.enabled is not true
     or (v_c.revoked_before is not null and v_c.revoked_before >= v_log.called_at) then
    raise exception using errcode = 'PT403', message = 'DISCONNECTED';
  end if;
  if v_c.write_on is not true then
    raise exception using errcode = 'PT403', message = 'WRITE_OFF';
  end if;
  select coalesce(pg_catalog.sum(l.file_bytes), 0) into v_bytes from public.app_mcp_write_log l
   where l.workspace_id = v_log.workspace_id and l.action = 'attach' and l.called_at >= v_day_start and l.id <> v_log.id;
  if v_bytes + v_size > 1073741824 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;

  select n.* into v_note from public.app_notes n
   where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.deleted_at is null
     and n.kind = case v_log.kind when 'note' then 'note' else 'basket' end
   for update;
  if v_note.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_note.updated_at <> p_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  if pg_catalog.jsonb_typeof(v_note.attachments) <> 'array' or pg_catalog.jsonb_array_length(v_note.attachments) >= 20 then
    raise exception using errcode = '22023', message = 'TOO_MANY';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(v_note.attachments) a where a ->> 'drive_file_id' = p_file ->> 'drive_file_id') then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  v_att := v_note.attachments || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'drive_file_id', p_file ->> 'drive_file_id', 'file_name', p_file ->> 'file_name', 'mime_type', p_file ->> 'mime_type', 'size_bytes', v_size));
  update public.app_notes n set attachments = v_att, updated_at = pg_catalog.clock_timestamp()
   where n.id = v_note.id and n.workspace_id = v_log.workspace_id and n.updated_at = p_base and n.deleted_at is null
   returning n.updated_at into v_after;
  if v_after is null then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  -- 기록에는 이름 없이 id·종류·크기만.
  update public.app_mcp_write_log l
     set files = pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('drive_file_id', p_file ->> 'drive_file_id', 'mime_type', p_file ->> 'mime_type', 'size_bytes', v_size)),
         file_bytes = v_size, after_version = v_after, chars_before = null, chars_after = null
   where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('ok', true, 'kind', v_log.kind, 'id', v_note.id, 'version', v_after, 'action', 'attach', 'attachments', v_att);
end
$$;
create or replace function public.app_mcp_write_tools()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_c jsonb := private.app_mcp_write_check(false);
  v_ok boolean := coalesce(v_c ->> 'status', '') = 'ok';
begin
  return pg_catalog.jsonb_build_object('allowed', v_ok,
    'tg_send', v_ok and coalesce(private.app_tg_send_ready((v_c ->> 'workspace_id')::uuid, false) = 'ok', false),
    'kind', v_c ->> 'kind',
    'photo', coalesce((v_c ->> 'photo')::boolean, false));
end
$$;
create or replace function private.app_mcp_write_ext_tools()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set',
               'web2_tg_recipients_find', 'web2_tg_send', 'web2_tg_sends_list',
               'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare', 'web2_tg_send_confirm', 'web2_tg_send_cancel']::text[]
$$;
create or replace function private.app_mcp_write_ext(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_tool = 'web2_ledger_add' then
    return private.app_mcp_w_ledger_add(p_args);
  elsif p_tool = 'web2_ledger_supersede' then
    return private.app_mcp_w_ledger_supersede(p_args);
  elsif p_tool = 'web2_call_edit' then
    return private.app_mcp_w_call_edit(p_args);
  elsif p_tool = 'web2_family_line_set' then
    return private.app_mcp_w_family_line_set(p_args);
  elsif p_tool = 'web2_tg_recipients_find' then
    return private.app_mcp_w_tg_find(p_args);
  elsif p_tool = 'web2_tg_send' then
    return private.app_mcp_w_tg_send(p_args);
  elsif p_tool = 'web2_tg_sends_list' then
    return private.app_mcp_w_tg_sends_list(p_args);
  elsif p_tool = 'web2_tg_contacts_resolve' then
    return private.app_mcp_w_tg_contacts_resolve(p_args);
  elsif p_tool = 'web2_tg_contact_save' then
    return private.app_mcp_w_tg_contact_save(p_args);
  elsif p_tool = 'web2_tg_contact_trash' then
    return private.app_mcp_w_tg_contact_trash(p_args);
  elsif p_tool = 'web2_tg_send_prepare' then
    return private.app_mcp_w_tg_send_prepare(p_args);
  elsif p_tool = 'web2_tg_send_confirm' then
    return private.app_mcp_w_tg_send_confirm(p_args);
  elsif p_tool = 'web2_tg_send_cancel' then
    return private.app_mcp_w_tg_send_cancel(p_args);
  end if;
  raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
end
$$;

drop function if exists private.app_mcp_w_tgb_names_find(jsonb);
drop function if exists private.app_mcp_w_tgb_recent_targets(jsonb);
drop function if exists private.app_mcp_w_tgb_alerts_get(jsonb);
drop function if exists private.app_mcp_w_tgb_alerts_due(jsonb);
drop function if exists private.app_mcp_w_tgb_waiting_list(jsonb);
drop function if exists private.app_mcp_w_tgb_meeting_brief(jsonb);
drop function if exists private.app_mcp_w_tgb_library_list(jsonb);
drop function if exists private.app_mcp_w_tgb_library_find(jsonb);
drop function if exists private.app_mcp_w_tgb_library_file(jsonb);
drop function if exists private.app_mcp_w_tgb_note_folders(jsonb);
drop function if exists private.app_mcp_w_tgb_notes_list(jsonb);
drop function if exists private.app_mcp_w_tgb_note_open(jsonb);
drop function if exists private.app_mcp_w_tgb_habits_week(jsonb);
drop function if exists private.app_mcp_w_tgb_plants_list(jsonb);
drop function if exists private.app_mcp_w_tgb_undo(jsonb);
drop function if exists private.app_mcp_w_tgb_google_gate(jsonb);
drop function if exists private.app_mcp_w_tgb_alerts_set(jsonb);
drop function if exists private.app_mcp_w_tgb_alert_time_set(jsonb);
drop function if exists private.app_mcp_w_tgb_alert_mark(jsonb);
drop function if exists private.app_mcp_w_tgb_commitment_close(jsonb);
drop function if exists private.app_mcp_w_tgb_library_file_add(jsonb);
drop function if exists private.app_mcp_w_tgb_reading_add(jsonb);
drop function if exists private.app_mcp_w_tgb_habit_set(jsonb);
drop function if exists private.app_mcp_w_tgb_plant_add(jsonb);
drop function if exists private.app_mcp_w_tgb_plant_record_add(jsonb);
drop function if exists private.app_mcp_w_tgb_report_add(jsonb);
drop function if exists private.app_mcp_tgb_read_gate(text);
drop function if exists private.app_mcp_bot_write_tools();
drop function if exists private.app_mcp_tgb_read_tools();
drop function if exists public.app_tg_bot_code_take(text, text);
drop function if exists public.app_tg_bot_link_save(uuid, text, text);
drop function if exists public.app_tg_bot_pair_claim(text, bigint, bigint);
drop function if exists public.app_tg_bot_link_find(bigint, bigint);
drop function if exists public.app_tg_bot_links_active();
drop function if exists public.app_tg_bot_update_claim(uuid, bigint, boolean);
drop function if exists public.app_tg_bot_update_done(uuid, bigint, text);
drop function if exists public.app_tg_bot_create_claim(uuid, bigint);
drop function if exists public.app_tg_bot_create_release(uuid, bigint);
drop function if exists public.app_tg_bot_key_take(uuid);
drop function if exists public.app_tg_bot_key_save(uuid, uuid, text);
drop function if exists public.app_tg_bot_key_release(uuid, uuid);
drop function if exists public.app_tg_bot_key_broken(uuid);
drop function if exists public.app_tg_bot_buttons_make(uuid, jsonb);
drop function if exists public.app_tg_bot_button_use(bigint, bigint, text);
drop function if exists public.app_tg_bot_expect_set(uuid, text, jsonb, integer);
drop function if exists public.app_tg_bot_expect_take(uuid);
drop function if exists public.app_tg_bot_expect_clear(uuid);
drop function if exists public.app_tg_bot_hold_put(uuid, jsonb);
drop function if exists public.app_tg_bot_hold_take(uuid, uuid, boolean);
drop function if exists public.app_tg_bot_message_save(uuid, bigint, jsonb);
drop function if exists public.app_tg_bot_message_find(uuid, bigint);
drop function if exists public.app_tg_bot_status();
drop function if exists public.app_tg_bot_code_start(text);
drop function if exists public.app_tg_bot_unlink();
drop function if exists private.app_tg_bot_cleanup();
drop function if exists private.app_tg_bot_shape_ok(text, jsonb);
drop function if exists private.app_tg_bot_lock(uuid);
drop function if exists private.app_tg_bot_wipe(uuid, boolean);
drop function if exists private.app_tg_bot_on(uuid);
drop function if exists private.app_tg_bot_allowed(uuid);
drop function if exists private.app_tg_bot_ws(uuid);
drop table if exists public.app_tg_bot_messages;
drop table if exists public.app_tg_bot_holds;
drop table if exists public.app_tg_bot_expect;
drop table if exists public.app_tg_bot_buttons;
drop table if exists public.app_tg_bot_creates;
drop table if exists public.app_tg_bot_updates;
drop table if exists public.app_tg_bot_codes;
drop table if exists public.app_tg_bot_keys;
drop table if exists public.app_tg_bot_links;

alter table public.app_mcp_read_log drop constraint app_mcp_read_log_tool_check;
alter table public.app_mcp_read_log add constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status', 'ledger_search', 'ledger_get', 'web2_notes_search',
    'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list',
    'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get', 'web2_tg_search',
    'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger',
    'call', 'family_line', 'tg_send', 'tg_contact'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_action_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_action_check check (action in ('read', 'create', 'edit', 'trash', 'append', 'attach',
    'supersede', 'find', 'send', 'prepare', 'confirm', 'cancel'));
alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report', 'ai_on', 'full_app'));

drop index if exists public.app_mcp_clients_one_bot_idx;
alter table public.app_mcp_clients drop constraint app_mcp_clients_bot_photo_check;
alter table public.app_mcp_clients drop constraint app_mcp_clients_photo_kind_check;
alter table public.app_mcp_clients add constraint app_mcp_clients_photo_kind_check check (kind = 'general' or not write_on);
alter table public.app_mcp_clients drop constraint app_mcp_clients_kind_check;
alter table public.app_mcp_clients add constraint app_mcp_clients_kind_check check (kind in ('general', 'photo'));

delete from supabase_migrations.schema_migrations where version = '20261226000000' and name = 'tg_bot_db';
commit;
