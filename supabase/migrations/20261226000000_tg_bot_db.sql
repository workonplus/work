begin;
-- TGBOT-2-db(설계 docs/design/tg-bot-db.md, docs/design/tg-bot-commands.md 10절 보안 검토 반영, docs/design/tg-bot-build.md 2절): 텔레그램 봇의 DB 바탕.
-- 사용자 결정(일상어 요약, 2026-12-24): 전용 봇과의 1:1 방에서 정해진 명령으로 읽고 쓴다. 읽기 영역은 처음부터 모두 켠다. 되돌리기는 방금 만든 것만·10분.
--   직접 보낸 명령·단추가 30일 없으면 보관 열쇠를 비운다(예약 알림은 '쓴 것'으로 세지 않음, 기록은 지우지 않음).
-- 무엇:
--   ① 연결 표 app_mcp_clients.kind에 'bot'을 더한다(줄과 enabled·write_on 스위치는 SQL로만 — 이 파일은 줄을 넣지도 켜지도 않는다. 작업공간마다 하나, 사진 도구 못 켬).
--      운영자 기능 이름에 tg_bot을 더한다(줄은 넣지 않는다). 봇은 운영자 작업공간 전용이다: 서버 함수는 그 작업공간에 tg_bot 줄과 봇 연결 줄이 둘 다 있을 때만 움직인다.
--      기준 목록은 20261225020000_slim_users_ai_off가 넓힌 24개(ai_on·full_app 포함) — 그 뒤에 적용한다.
--   ② 문지기 다시 만들기(같은 이름·인자·DEFINER/INVOKER·search_path ''·실행권, 앞 원문 md5 확인 뒤): private.app_mcp_gate·app_mcp_write_check·
--      app_mcp_write_gate·app_mcp_w_area_open, public.app_mcp_attach_commit·app_mcp_write_tools.
--      봇 연결은 기존 읽기 도구 모두 + 봇이 쓸 쓰기 도구 목록(private.app_mcp_bot_write_tools)만 통과한다 — 원장 쓰기·통화 고치기·텔레그램 보내기는 목록 밖.
--      봇 도구(tgb_*)는 봇 연결만. 읽기만 하는 봇 도구는 읽기 기록·읽기 상한으로 센다(쓰기 상한과 따로). 상한은 지금처럼 연결마다 따로 세고,
--      봇 연결의 읽기 상한은 1분 60번·하루 300번(일반 연결 20·300, 쓰기 10·100은 그대로).
--      tgb_commitment_close는 운영자 기능 표에 그 이름의 줄이 있는 작업공간만 — 지금은 그 이름을 표가 받지 않으므로 모두 닫혀 있다(여는 것은 뒤 migration).
--   ③ 묶음 도구 목록·갈래(private.app_mcp_write_ext_tools·app_mcp_write_ext)를 이번 한 번만 다시 만들어 봇 도구 이름을 모두 고정 case로 잇는다.
--      기존 열세 도구의 갈래는 그대로. 2-db가 만든 넷(tgb_names_find·tgb_recent_targets·tgb_undo·tgb_google_gate) 말고는 NOT_READY 자리.
--   ④ 봇 표 아홉(app_tg_bot_links·keys·codes·updates·creates·buttons·expect·holds·messages): RLS 켬, API 역할에 넣기·고치기·지우기 권한 없음.
--      갱신 열쇠는 Edge가 잠근 암호문만 app_tg_bot_keys에(정책 없음·API 역할 권한 없음). 암호문을 돌려주는 것은 서버 키 전용 app_tg_bot_key_take뿐.
--   ⑤ 서버 키 전용 함수(public.app_tg_bot_*, DEFINER, service_role만)와 일반 로그인 전용 함수 셋(status·code_start·unlink, 위임 열쇠 거절).
--   ⑥ 청소 예약 web2_tg_bot_cleanup(5분마다): 만료된 코드·단추·기다리는 답·맡은 글, 14일 지난 번호, 30일 지난 메시지 표, 30일 직접 안 쓴 열쇠.
-- 안 하는 것: 봇 연결 줄 넣기(운영에서 SQL로), 요청 전 함수(L1) 목록 변경, 기존 정책·표 권한 변경, 기록 표를 서버 키로 읽고 쓰는 길, rtw 객체. 새 anon·PUBLIC 권한 없음.
-- 짝: docs/20261226000000_tg_bot_db.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다(바꾸는 함수 여덟은 앞 판 원문 해시가 같아야 한다).
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261217140000' and name = 'tg_send_2_db')
           or (version = '20261217180000' and name = 'mcp_clients') or (version = '20261225020000' and name = 'slim_users_ai_off')) <> 3
     or to_regclass('public.app_mcp_clients') is null
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_mcp_clients')
           and conname in ('app_mcp_clients_kind_check', 'app_mcp_clients_photo_kind_check')) <> 2
     or exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_mcp_clients') and conname = 'app_mcp_clients_bot_photo_check')
     or (select count(*) from pg_constraint where conrelid in (to_regclass('public.app_mcp_read_log'), to_regclass('public.app_mcp_write_log'))
           and conname in ('app_mcp_read_log_tool_check', 'app_mcp_write_log_tool_check', 'app_mcp_write_log_kind_check', 'app_mcp_write_log_action_check')) <> 4
     or exists (select 1 from pg_constraint where conrelid in (to_regclass('public.app_mcp_read_log'), to_regclass('public.app_mcp_write_log'))
           and pg_catalog.pg_get_constraintdef(oid) ~ 'tgb_')
     -- 운영자 기능 이름 목록: 지금 24개(따옴표 48개). 다른 migration이 먼저 이름을 더했으면 여기서 멈춘다(개수·목록·되돌리기를 함께 고칠 것).
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_operator_features')
           and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
           and pg_get_constraintdef(oid) ~ 'full_app' and pg_get_constraintdef(oid) !~ 'tg_bot'
           and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 48) <> 1
     or (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('private.app_mcp_gate(text)') and p.prosecdef and md5(p.prosrc) = 'e84c677ea72f0049225a258d1c0bb31f')
        or (p.oid = to_regprocedure('private.app_mcp_write_check(boolean)') and p.prosecdef and md5(p.prosrc) = '8784de60a240c8a6edb77280fc7480c9')
        or (p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and p.prosecdef and md5(p.prosrc) = '245697104fb002d5d77d94363eff0778')
        or (p.oid = to_regprocedure('private.app_mcp_w_area_open(text)') and p.prosecdef and md5(p.prosrc) = 'a1ee183dbf571f6e00fd99fee455872f')
        or (p.oid = to_regprocedure('public.app_mcp_attach_commit(uuid,uuid,timestamptz,jsonb)') and p.prosecdef and md5(p.prosrc) = '8840df4f70599d1908c508b70155d956')
        or (p.oid = to_regprocedure('public.app_mcp_write_tools()') and not p.prosecdef and md5(p.prosrc) = '5a5d501926d746463e640382dae951b8')
        or (p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and md5(p.prosrc) = 'a77a7e4ed38f9c0f20064154f531ce47')
        or (p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and md5(p.prosrc) = 'a3afe815030992b1fd2412a0f3bd7355'))) <> 8
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname in ('public', 'private') and (p.proname like 'app\_tg\_bot\_%' or p.proname like 'app\_mcp\_w\_tgb\_%'
                        or p.proname like 'app\_mcp\_tgb\_%' or p.proname = 'app_mcp_bot_write_tools'))
     or exists (select 1 from pg_class cl join pg_namespace n on n.oid = cl.relnamespace where n.nspname = 'public' and cl.relname like 'app\_tg\_bot\_%')
     or exists (select 1 from public.app_mcp_clients where kind not in ('general', 'photo'))
     or to_regprocedure('private.app_mcp_w_keys(jsonb,text[])') is null
     or to_regprocedure('private.app_mcp_w_text(jsonb,text,integer,boolean)') is null
     or to_regprocedure('private.app_mcp_uuid(text)') is null
     or to_regprocedure('private.app_mcp_clip(text,integer)') is null
     or to_regprocedure('private.app_mcp_note_locks()') is null
     or to_regprocedure('private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)') is null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_suborganizations') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'name', 'deleted_at')) <> 4
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_suborganization_updates') and not a.attisdropped
           and a.attname in ('id', 'organization_id', 'occurred_at', 'updated_at', 'deleted_at')) <> 5
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_spaces') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'name', 'deleted_at')) <> 4
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_business_records') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'space_id', 'created_at', 'updated_at', 'deleted_at')) <> 6
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_meetings') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'title', 'meeting_at', 'created_at', 'updated_at', 'deleted_at')) <> 7
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_notes') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'kind', 'title', 'metadata', 'deleted_at', 'updated_at')) <> 7
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_note_folders') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'parent_id', 'table_view')) <> 4
     -- 되돌리기가 지우는 네 표에는 삭제를 가로채 휴지통으로 보내는 트리거(BEFORE DELETE, 줄마다)가 켜져 있어야 한다(완전 삭제가 되지 않게).
     or (select count(distinct tg.tgrelid) from pg_trigger tg
          where tg.tgrelid in (to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates'), to_regclass('public.app_business_records'), to_regclass('public.app_meetings'))
            and not tg.tgisinternal and tg.tgenabled = 'O' and (tg.tgtype & 1) = 1 and (tg.tgtype & 2) = 2 and (tg.tgtype & 8) = 8) <> 4
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or exists (select 1 from cron.job where jobname = 'web2_tg_bot_cleanup') then
    raise exception 'TG_BOT_DB_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- ① 연결 표: 종류에 bot을 더한다 ---------------------------------------------------------------------------
-- 봇 줄은 운영에서 SQL로만 넣는다(자동 등록 없음, 이 파일은 넣지 않는다). 넣을 때: kind 'bot', 되돌아올 주소는 Auth 등록 값과 글자까지 같게,
--   enabled false·write_on false(끊기가 도는 것을 확인한 뒤 SQL로 켠다), 읽기 영역 모두 true(사용자 결정).
-- 쓰기는 일반·봇 연결만 켤 수 있고(사진 전용은 그대로 못 켬), 봇 줄은 사진 도구를 켜지 못한다. 작업공간마다 봇 줄은 하나.
alter table public.app_mcp_clients drop constraint app_mcp_clients_kind_check;
alter table public.app_mcp_clients add constraint app_mcp_clients_kind_check check (kind in ('general', 'photo', 'bot'));
alter table public.app_mcp_clients drop constraint app_mcp_clients_photo_kind_check;
alter table public.app_mcp_clients add constraint app_mcp_clients_photo_kind_check check (kind in ('general', 'bot') or not write_on);
alter table public.app_mcp_clients add constraint app_mcp_clients_bot_photo_check check (kind <> 'bot' or not photo_on);
create unique index app_mcp_clients_one_bot_idx on public.app_mcp_clients(workspace_id) where kind = 'bot';

-- 운영자 기능 이름 하나를 더한다(24 → 25개. 줄은 넣지 않는다 — 운영에서 SQL로): tg_bot = 봇을 쓸 수 있는 작업공간(운영자 작업공간 전용 — 문지기와 서버 함수가 이 줄을 본다).
alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report', 'ai_on', 'full_app', 'tg_bot'));

-- ② 호출 기록 표가 받는 값: 봇 도구 이름·종류·동작을 더한다(앞 목록은 그대로) -------------------------------------
alter table public.app_mcp_read_log drop constraint app_mcp_read_log_tool_check;
alter table public.app_mcp_read_log add constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status', 'ledger_search', 'ledger_get', 'web2_notes_search',
    'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list',
    'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get', 'web2_tg_search',
    'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get',
    'tgb_alerts_due', 'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file',
    'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_google_read'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger',
    'call', 'family_line', 'tg_send', 'tg_contact', 'alert', 'commitment',
    'document', 'reading', 'habit', 'plant', 'plant_record', 'report',
    'google'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_action_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_action_check check (action in ('read', 'create', 'edit', 'trash', 'append', 'attach',
    'supersede', 'find', 'send', 'prepare', 'confirm', 'cancel',
    'set', 'mark', 'close', 'add', 'undo'));

-- ③ 문지기 ------------------------------------------------------------------------------------------------
-- 읽기만 하는 봇 도구 이름(고정 목록). 쓰기 상한에 세지 않고 읽기 기록·읽기 상한으로 센다. tgb_google_read = 할 일·일정 길의 읽기 쪽 기록 이름.
create function private.app_mcp_tgb_read_tools()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
               'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find',
               'tgb_library_file', 'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open',
               'tgb_habits_week', 'tgb_plants_list', 'tgb_google_read']::text[]
$$;
revoke all on function private.app_mcp_tgb_read_tools() from public, anon, service_role;
grant execute on function private.app_mcp_tgb_read_tools() to authenticated;

-- 봇 연결이 부를 수 있는 쓰기 도구(고정 목록): 기록 읽기·노트·메모·업무일지·조직 기록·사업 기록·첨부·가족 줄 + 쓰기 봇 도구.
--   목록 밖(봇 열쇠로는 NOT_ALLOWED): web2_ledger_add·web2_ledger_supersede·web2_call_edit·텔레그램 보내기 아홉(web2_tg_*).
create function private.app_mcp_bot_write_tools()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create',
               'web2_update_edit', 'web2_trash', 'web2_work_line_add', 'web2_org_record_add',
               'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
               'web2_attach_drive_file', 'web2_family_line_set', 'tgb_undo', 'tgb_google_gate',
               'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close',
               'tgb_library_file_add', 'tgb_reading_add', 'tgb_habit_set', 'tgb_plant_add',
               'tgb_plant_record_add', 'tgb_report_add']::text[]
$$;
revoke all on function private.app_mcp_bot_write_tools() from public, anon, service_role;
grant execute on function private.app_mcp_bot_write_tools() to authenticated;

-- 읽기 문지기 교체(앞 판 20261217180000 본문에서 바뀐 것): 도구 목록에 봇 읽기 도구, 연결 종류 general·bot 통과(봇 읽기 도구는 bot만),
--   봇 연결 상한 1분 60번·하루 300번(일반 연결 20·300 그대로). 나머지 검사는 한 줄도 빼지 않는다.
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
grant execute on function private.app_mcp_gate(text) to authenticated;

-- 쓰기 허용 판정 교체: 일반 연결과 봇 연결을 받는다(사진 전용은 그대로 거절). 나머지 그대로.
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
  -- 일반 연결·봇 연결만·운영자 기능(SQL로만 넣는 허용 표). 봇 연결은 tg_bot 기능이 있는 작업공간만(운영자 작업공간 전용).
  if v_c.kind not in ('general', 'bot') or (v_c.kind = 'bot' and not private.app_workspace_has_feature(v_ws, 'tg_bot')) or not private.app_workspace_has_feature(v_ws, 'mcp_write') then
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
revoke all on function private.app_mcp_write_check(boolean) from public, anon, service_role;
grant execute on function private.app_mcp_write_check(boolean) to authenticated;

-- 쓰기 문지기 교체(앞 판에 세 덩어리만 더함): 읽기만 하는 봇 도구는 읽기 문지기로, 봇 도구는 봇 연결만·봇 연결은 봇 쓰기 목록만,
--   tgb_commitment_close는 서버 스위치. 상한(1분 10번·하루 100번, 연결마다)·나머지 그대로.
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

-- 통화·가족 쓰기 영역 판정 교체: 봇 연결 줄도 영역 스위치로 본다. 나머지 그대로.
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
          and c.client_id = coalesce((select auth.jwt()) ->> 'client_id', '') and c.kind in ('general', 'bot')
          and private.app_workspace_has_feature(m.workspace_id, p_area)
          and (case p_area when 'calls' then c.area_calls when 'family' then c.area_family end) is true)
     and not (p_area = any (private.app_mcp_locked_areas()))
$$;
revoke all on function private.app_mcp_w_area_open(text) from public, anon, service_role;
grant execute on function private.app_mcp_w_area_open(text) to authenticated;

-- 첨부 저장 교체(서버 키 전용): 확인 때의 연결 줄이 일반 또는 봇 연결이면 된다. 나머지 그대로.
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
  if v_c.workspace_id is null or v_c.kind not in ('general', 'bot') then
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
revoke all on function public.app_mcp_attach_commit(uuid, uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.app_mcp_attach_commit(uuid, uuid, timestamptz, jsonb) to service_role;

-- 도구 목록 답에 tgb(봇 도구를 보일지: 봇 연결이고 켜져 있고 안 끊김 — 쓰기 스위치가 꺼져도 읽기 봇 도구는 보인다)를 더하고,
--   봇 연결에는 텔레그램 보내기를 보이지 않는다. 나머지 그대로.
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
    'tg_send', v_ok and coalesce(v_c ->> 'kind', '') <> 'bot' and coalesce(private.app_tg_send_ready((v_c ->> 'workspace_id')::uuid, false) = 'ok', false),
    'kind', v_c ->> 'kind',
    'photo', coalesce((v_c ->> 'photo')::boolean, false),
    'tgb', coalesce(v_c ->> 'kind', '') = 'bot' and coalesce(v_c ->> 'status', '') in ('ok', 'WRITE_OFF'));
end
$$;
revoke all on function public.app_mcp_write_tools() from public, anon, service_role;
grant execute on function public.app_mcp_write_tools() to authenticated;

-- 읽기 봇 도구 함수의 첫 줄 문지기: 이름이 읽기 봇 도구일 때만 읽기 문지기를 부른다(작업공간 id를 돌려준다).
create function private.app_mcp_tgb_read_gate(p_tool text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_tool is null or not (p_tool = any (private.app_mcp_tgb_read_tools())) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  return private.app_mcp_gate(p_tool);
end
$$;
revoke all on function private.app_mcp_tgb_read_gate(text) from public, anon, service_role;
grant execute on function private.app_mcp_tgb_read_gate(text) to authenticated;

-- ④ 봇 도구 자리(기능 migration이 자기 함수만 create or replace 한다). 문지기를 지난 뒤 NOT_READY ------------------------
create function private.app_mcp_w_tgb_alerts_get(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_alerts_get');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_alerts_get(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alerts_get(jsonb) to authenticated;

create function private.app_mcp_w_tgb_alerts_due(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_alerts_due');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_alerts_due(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alerts_due(jsonb) to authenticated;

create function private.app_mcp_w_tgb_waiting_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_waiting_list');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_waiting_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_waiting_list(jsonb) to authenticated;

create function private.app_mcp_w_tgb_meeting_brief(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_meeting_brief');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_meeting_brief(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_meeting_brief(jsonb) to authenticated;

create function private.app_mcp_w_tgb_library_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_library_list');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_list(jsonb) to authenticated;

create function private.app_mcp_w_tgb_library_find(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_library_find');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_find(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_find(jsonb) to authenticated;

create function private.app_mcp_w_tgb_library_file(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_library_file');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_file(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_file(jsonb) to authenticated;

create function private.app_mcp_w_tgb_note_folders(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_note_folders');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_note_folders(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_note_folders(jsonb) to authenticated;

create function private.app_mcp_w_tgb_notes_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_notes_list');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_notes_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_notes_list(jsonb) to authenticated;

create function private.app_mcp_w_tgb_note_open(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_note_open');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_note_open(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_note_open(jsonb) to authenticated;

create function private.app_mcp_w_tgb_habits_week(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_habits_week');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_habits_week(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habits_week(jsonb) to authenticated;

create function private.app_mcp_w_tgb_plants_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_tgb_read_gate('tgb_plants_list');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_plants_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plants_list(jsonb) to authenticated;

create function private.app_mcp_w_tgb_alerts_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_alerts_set');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_alerts_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alerts_set(jsonb) to authenticated;

create function private.app_mcp_w_tgb_alert_time_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_alert_time_set');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_alert_time_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alert_time_set(jsonb) to authenticated;

create function private.app_mcp_w_tgb_alert_mark(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_alert_mark');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_alert_mark(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_alert_mark(jsonb) to authenticated;

create function private.app_mcp_w_tgb_commitment_close(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_commitment_close');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_commitment_close(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_commitment_close(jsonb) to authenticated;

create function private.app_mcp_w_tgb_library_file_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_library_file_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_file_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_file_add(jsonb) to authenticated;

create function private.app_mcp_w_tgb_reading_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_reading_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_reading_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_reading_add(jsonb) to authenticated;

create function private.app_mcp_w_tgb_habit_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_habit_set');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_habit_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habit_set(jsonb) to authenticated;

create function private.app_mcp_w_tgb_plant_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_plant_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_plant_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_add(jsonb) to authenticated;

create function private.app_mcp_w_tgb_plant_record_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_plant_record_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_plant_record_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_record_add(jsonb) to authenticated;

create function private.app_mcp_w_tgb_report_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.app_mcp_write_gate('tgb_report_add');
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_report_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_report_add(jsonb) to authenticated;

-- 2-db가 만든 봇 도구 넷 ----------------------------------------------------------------------------------
-- 이름 찾기(읽기): 조직·사업·회의. 같은 이름(빈칸·대소문자 무시)과 낱말이 든 이름을 나눠 준다. 새로 만들지 않는다. INVOKER — 주인 RLS 그대로.
create function private.app_mcp_w_tgb_names_find(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_kind text;
  v_q text;
  v_key text;
  v_limit integer := 6;
  v_exact jsonb;
  v_near jsonb;
  v_more boolean;
begin
  perform private.app_mcp_w_keys(p_args, array['kind', 'query', 'limit']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_names_find');
  v_kind := private.app_mcp_w_text(p_args, 'kind', 20, false);
  v_q := private.app_mcp_w_text(p_args, 'query', 50, false);
  if p_args ? 'limit' then
    if pg_catalog.jsonb_typeof(p_args -> 'limit') <> 'number' or (p_args ->> 'limit') !~ '^([1-9]|10)$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_limit := (p_args ->> 'limit')::integer;
  end if;
  v_key := pg_catalog.lower(pg_catalog.regexp_replace(coalesce(v_q, ''), '[[:space:]]+', '', 'g'));
  if v_kind is null or v_kind not in ('org', 'business', 'meeting') or v_key = '' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  with src as (
    select o.id, o.name, null::date as day, null::timestamptz as at
      from public.app_suborganizations o
     where v_kind = 'org' and o.workspace_id = v_ws and o.deleted_at is null
    union all
    select s.id, s.name, null::date, null::timestamptz
      from public.app_spaces s
     where v_kind = 'business' and s.workspace_id = v_ws and s.deleted_at is null
    union all
    select m.id, m.title, (coalesce(m.meeting_at, m.created_at) at time zone 'Asia/Seoul')::date, coalesce(m.meeting_at, m.created_at)
      from public.app_meetings m
     where v_kind = 'meeting' and m.workspace_id = v_ws and m.deleted_at is null
  ), named as (
    select s.id, private.app_mcp_clip(s.name, 100) as name, s.day, s.at,
           pg_catalog.lower(pg_catalog.regexp_replace(coalesce(s.name, ''), '[[:space:]]+', '', 'g')) as k
      from src s
  ), hit as (
    select n.id, n.name, n.day, n.at, (n.k = v_key) as same,
           pg_catalog.row_number() over (partition by (n.k = v_key) order by n.at desc nulls last, n.name, n.id) as rn
      from named n
     where n.name is not null and pg_catalog.strpos(n.k, v_key) > 0
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', h.id, 'name', h.name, 'day', h.day)) order by h.rn)
                    filter (where h.same and h.rn <= v_limit), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', h.id, 'name', h.name, 'day', h.day)) order by h.rn)
                    filter (where not h.same and h.rn <= v_limit), '[]'::jsonb),
         coalesce(pg_catalog.bool_or(h.rn > v_limit), false)
    into v_exact, v_near, v_more
    from hit h;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'exact', v_exact, 'near', v_near, 'more', v_more));
end
$$;
revoke all on function private.app_mcp_w_tgb_names_find(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_names_find(jsonb) to authenticated;

-- 최근에 쓴 곳(읽기): 조직·사업·식물 저마다 가장 최근에 기록한 순서. 식물 = 생활 › 식물 폴더와 그 아래 폴더의 노트(잠근 폴더는 뺀다).
create function private.app_mcp_w_tgb_recent_targets(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_limit integer := 6;
  v_covered text[];
  v_orgs jsonb;
  v_biz jsonb;
  v_plants jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['limit']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_recent_targets');
  if p_args ? 'limit' then
    if pg_catalog.jsonb_typeof(p_args -> 'limit') <> 'number' or (p_args ->> 'limit') !~ '^([1-9]|10)$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_limit := (p_args ->> 'limit')::integer;
  end if;
  select coalesce(pg_catalog.array_agg(e), '{}') into v_covered
    from pg_catalog.jsonb_array_elements_text(coalesce(coalesce(private.app_mcp_note_locks(), '{}'::jsonb) -> 'covered', '[]'::jsonb)) e;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', k.name) order by k.at desc, k.id), '[]'::jsonb) into v_orgs
    from (select o.id, private.app_mcp_clip(o.name, 100) as name, pg_catalog.max(u.occurred_at) as at
            from public.app_suborganizations o
            join public.app_suborganization_updates u on u.organization_id = o.id and u.deleted_at is null
           where o.workspace_id = v_ws and o.deleted_at is null and private.app_mcp_clip(o.name, 100) is not null
           group by o.id, o.name order by 3 desc, o.id limit v_limit) k;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', k.name) order by k.at desc, k.id), '[]'::jsonb) into v_biz
    from (select s.id, private.app_mcp_clip(s.name, 100) as name, pg_catalog.max(r.created_at) as at
            from public.app_spaces s
            join public.app_business_records r on r.space_id = s.id and r.workspace_id = v_ws and r.deleted_at is null
           where s.workspace_id = v_ws and s.deleted_at is null and private.app_mcp_clip(s.name, 100) is not null
           group by s.id, s.name order by 3 desc, s.id limit v_limit) k;
  with recursive tree as (
    select f.id from public.app_note_folders f where f.workspace_id = v_ws and f.table_view ->> 'life' = 'plants'
    union
    select c.id from public.app_note_folders c join tree t on c.parent_id = t.id where c.workspace_id = v_ws
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', k.name) order by k.updated_at desc, k.id), '[]'::jsonb) into v_plants
    from (select n.id, private.app_mcp_clip(n.title, 100) as name, n.updated_at
            from public.app_notes n
           where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null
             and n.metadata ->> 'folder_id' in (select t.id::text from tree t)
             and not (n.metadata ->> 'folder_id' = any (v_covered))
             and private.app_mcp_clip(n.title, 100) is not null
           order by n.updated_at desc, n.id limit v_limit) k;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'orgs', v_orgs, 'businesses', v_biz, 'plants', v_plants));
end
$$;
revoke all on function private.app_mcp_w_tgb_recent_targets(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_recent_targets(jsonb) to authenticated;

-- 되돌리기(쓰기, 사용자 결정: 방금 만든 것만·10분): 이 연결이 10분 안에 'create'로 남긴 기록만 휴지통으로. 그 뒤 고쳤으면(판이 다르면) CHANGED.
--   고치기·붙이기·휴지통의 되돌리기는 봇에 없다(앱에서). INVOKER — 주인 RLS·휴지통 트리거 그대로(완전 삭제 아님: 다섯 표의 삭제 가로채기 트리거가 있는지 사전 조건에서 본다).
--   입력 version·day는 받기만 한다(판은 호출 기록의 after_version으로 본다).
create function private.app_mcp_w_tgb_undo(p_args jsonb)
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

-- 할 일·일정 길의 문지기: Edge가 구글 열쇠를 서버 키로 읽기 전에 봇 위임 열쇠로 부른다. 읽기는 읽기 기록·읽기 상한, 쓰기는 쓰기 스위치·쓰기 상한·쓰기 기록.
--   답의 user_id는 열쇠의 주인(auth.uid()) — Edge는 이 값만 쓴다. 내용(제목·날짜)은 받지도 남기지도 않는다. 지우기 동작은 없다.
create function private.app_mcp_w_tgb_google_gate(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_chk jsonb;
  v_op text;
  v_what text;
  v_action text;
begin
  perform private.app_mcp_w_keys(p_args, array['op', 'mode', 'what', 'action']);
  -- 봇 연결이 아니거나 봇을 쓸 수 없는 작업공간이면 입력을 보기 전에 거절한다(다른 연결에는 없는 도구와 같다).
  v_chk := private.app_mcp_write_check(false);
  if coalesce(v_chk ->> 'kind', '') <> 'bot' or v_chk ->> 'status' = 'NOT_ALLOWED' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 읽기·쓰기는 op 또는 mode 어느 칸으로 와도 받는다(둘 다 오면 같아야 한다). what·action은 쓰기 기록에 남길 종류일 뿐이다(내용 없음).
  v_op := coalesce(private.app_mcp_w_text(p_args, 'op', 10, false), private.app_mcp_w_text(p_args, 'mode', 10, false));
  v_what := private.app_mcp_w_text(p_args, 'what', 10, false);
  v_action := private.app_mcp_w_text(p_args, 'action', 10, false);
  if v_op is null or v_op not in ('read', 'write')
     or (p_args ? 'op' and p_args ? 'mode' and p_args ->> 'op' is distinct from p_args ->> 'mode')
     or (v_what is not null and v_what not in ('task', 'event'))
     or (v_action is not null and v_action not in ('create', 'edit', 'undo'))
     or (v_op = 'read' and v_action is not null) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_op = 'read' then
    v_ws := private.app_mcp_tgb_read_gate('tgb_google_read');
  else
    v_ws := private.app_mcp_write_gate('tgb_google_gate');
    perform private.app_mcp_write_note(v_ws, 'tgb_google_gate', 'google', null, null, coalesce(v_action, 'edit'), null, 0, 0, null);
  end if;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'op', v_op,
    'user_id', (select auth.uid()), 'workspace_id', v_ws));
end
$$;
revoke all on function private.app_mcp_w_tgb_google_gate(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_google_gate(jsonb) to authenticated;

-- ⑤ 묶음 도구 이름·갈래(이번 한 번만 다시 만든다): 앞 열셋 + 봇 도구 26개. 이름 고정 case, 동적 SQL 없음 --------------------
create or replace function private.app_mcp_write_ext_tools()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set',
               'web2_tg_recipients_find', 'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve',
               'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare', 'web2_tg_send_confirm',
               'web2_tg_send_cancel',
               'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
               'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find',
               'tgb_library_file', 'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open',
               'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
               'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close',
               'tgb_library_file_add', 'tgb_reading_add', 'tgb_habit_set', 'tgb_plant_add',
               'tgb_plant_record_add', 'tgb_report_add']::text[]
$$;
revoke all on function private.app_mcp_write_ext_tools() from public, anon, service_role;
grant execute on function private.app_mcp_write_ext_tools() to authenticated;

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
  elsif p_tool = 'tgb_names_find' then
    return private.app_mcp_w_tgb_names_find(p_args);
  elsif p_tool = 'tgb_recent_targets' then
    return private.app_mcp_w_tgb_recent_targets(p_args);
  elsif p_tool = 'tgb_alerts_get' then
    return private.app_mcp_w_tgb_alerts_get(p_args);
  elsif p_tool = 'tgb_alerts_due' then
    return private.app_mcp_w_tgb_alerts_due(p_args);
  elsif p_tool = 'tgb_waiting_list' then
    return private.app_mcp_w_tgb_waiting_list(p_args);
  elsif p_tool = 'tgb_meeting_brief' then
    return private.app_mcp_w_tgb_meeting_brief(p_args);
  elsif p_tool = 'tgb_library_list' then
    return private.app_mcp_w_tgb_library_list(p_args);
  elsif p_tool = 'tgb_library_find' then
    return private.app_mcp_w_tgb_library_find(p_args);
  elsif p_tool = 'tgb_library_file' then
    return private.app_mcp_w_tgb_library_file(p_args);
  elsif p_tool = 'tgb_note_folders' then
    return private.app_mcp_w_tgb_note_folders(p_args);
  elsif p_tool = 'tgb_notes_list' then
    return private.app_mcp_w_tgb_notes_list(p_args);
  elsif p_tool = 'tgb_note_open' then
    return private.app_mcp_w_tgb_note_open(p_args);
  elsif p_tool = 'tgb_habits_week' then
    return private.app_mcp_w_tgb_habits_week(p_args);
  elsif p_tool = 'tgb_plants_list' then
    return private.app_mcp_w_tgb_plants_list(p_args);
  elsif p_tool = 'tgb_undo' then
    return private.app_mcp_w_tgb_undo(p_args);
  elsif p_tool = 'tgb_google_gate' then
    return private.app_mcp_w_tgb_google_gate(p_args);
  elsif p_tool = 'tgb_alerts_set' then
    return private.app_mcp_w_tgb_alerts_set(p_args);
  elsif p_tool = 'tgb_alert_time_set' then
    return private.app_mcp_w_tgb_alert_time_set(p_args);
  elsif p_tool = 'tgb_alert_mark' then
    return private.app_mcp_w_tgb_alert_mark(p_args);
  elsif p_tool = 'tgb_commitment_close' then
    return private.app_mcp_w_tgb_commitment_close(p_args);
  elsif p_tool = 'tgb_library_file_add' then
    return private.app_mcp_w_tgb_library_file_add(p_args);
  elsif p_tool = 'tgb_reading_add' then
    return private.app_mcp_w_tgb_reading_add(p_args);
  elsif p_tool = 'tgb_habit_set' then
    return private.app_mcp_w_tgb_habit_set(p_args);
  elsif p_tool = 'tgb_plant_add' then
    return private.app_mcp_w_tgb_plant_add(p_args);
  elsif p_tool = 'tgb_plant_record_add' then
    return private.app_mcp_w_tgb_plant_record_add(p_args);
  elsif p_tool = 'tgb_report_add' then
    return private.app_mcp_w_tgb_report_add(p_args);
  end if;
  raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
end
$$;
revoke all on function private.app_mcp_write_ext(text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_write_ext(text, jsonb) to authenticated;

-- ⑥ 봇 표 아홉. 모두 RLS 켬, API 역할에 넣기·고치기·지우기 권한 없음(아래 함수만 고친다 — 위임 열쇠로도 일반 로그인으로도 직접 못 고침) -------
-- 연결 상태: 작업공간마다 한 줄. 텔레그램 사람 번호·방 번호(1:1 방), 켜짐, 시각들. last_direct_at = 사용자가 직접 보낸 글·단추의 마지막 시각(자동 잠금 기준).
--   locked_at = 30일 직접 안 써서 저절로 잠근 시각(이때는 번호를 남겨 둔다 — 그 사람이 말을 걸면 '잠겼다'고 알릴 수 있게. 열쇠는 비운다).
create table public.app_tg_bot_links (
  workspace_id uuid primary key references public.app_workspaces(id) on delete cascade,
  user_id uuid not null,
  tg_user_id bigint,
  tg_chat_id bigint,
  enabled boolean not null default false,
  linked_at timestamptz,
  paired_at timestamptz,
  disconnected_at timestamptz,
  broken_at timestamptz,
  last_direct_at timestamptz,
  locked_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint app_tg_bot_links_tg_user_unique unique (tg_user_id),
  constraint app_tg_bot_links_tg_check check ((tg_user_id is null) = (tg_chat_id is null) and (tg_user_id is null or tg_user_id > 0)
    and (tg_user_id is null) = (paired_at is null)),
  constraint app_tg_bot_links_shape_check check (not enabled or linked_at is not null)
);
-- 갱신 열쇠: Edge가 잠근 암호문만(열쇠는 Edge 비밀값이라 DB만 새어도 안 풀림). 정책 없음·API 역할 권한 없음. 접근 열쇠는 저장하지 않는다.
--   lock_token·lock_until = 갱신을 한 번에 하나만 하게 잡는 표시(잡기 → 저장).
create table public.app_tg_bot_keys (
  workspace_id uuid primary key references public.app_tg_bot_links(workspace_id) on delete cascade,
  refresh_ct text not null,
  version integer not null default 1,
  lock_token uuid,
  lock_until timestamptz,
  updated_at timestamptz not null default now(),
  constraint app_tg_bot_keys_ct_check check (char_length(refresh_ct) between 16 and 8000 and refresh_ct ~ '^[A-Za-z0-9+/=_.:-]+$'),
  constraint app_tg_bot_keys_lock_check check ((lock_token is null) = (lock_until is null))
);
-- 한 번 쓰는 코드(동의 시작의 state, 텔레그램 짝짓기): 일반 로그인이 만들고, 해시만 둔다. 10분. 작업공간·종류마다 살아 있는 것은 하나.
create table public.app_tg_bot_codes (
  code_hash text primary key,
  kind text not null,
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  user_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint app_tg_bot_codes_hash_check check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint app_tg_bot_codes_kind_check check (kind in ('oauth', 'pair')),
  constraint app_tg_bot_codes_one_unique unique (workspace_id, kind)
);
-- 받은 묶음 번호(update_id)마다 한 번. 본문 없음. 14일 뒤 지움.
create table public.app_tg_bot_updates (
  update_id bigint primary key,
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  status text not null default 'taken',
  created_at timestamptz not null default now(),
  done_at timestamptz,
  constraint app_tg_bot_updates_status_check check (status in ('taken', 'done', 'failed', 'ignored'))
);
create index app_tg_bot_updates_scope_idx on public.app_tg_bot_updates(workspace_id, created_at);
-- 기록 만들기는 메시지 번호로 한 번(고친 글·다시 온 글이 새 기록을 만들지 않게). 본문 없음. 14일 뒤 지움.
create table public.app_tg_bot_creates (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  message_id bigint not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, message_id)
);
-- 단추 값: 뜻 없는 무작위 열쇠의 해시, 동작 이름, 자료 2 KB 이하, 만료, 쓴 시각.
create table public.app_tg_bot_buttons (
  key_hash text primary key,
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  action text not null,
  data jsonb not null default '{}'::jsonb,
  reuse boolean not null default false,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint app_tg_bot_buttons_hash_check check (key_hash ~ '^[0-9a-f]{64}$'),
  constraint app_tg_bot_buttons_action_check check (char_length(action) <= 64 and action ~ '^[a-z][a-z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*){0,3}$'),
  constraint app_tg_bot_buttons_data_check check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2048)
);
create index app_tg_bot_buttons_scope_idx on public.app_tg_bot_buttons(workspace_id, created_at);
create index app_tg_bot_buttons_expires_idx on public.app_tg_bot_buttons(expires_at);
-- 다음 글을 기다리는 상태: 작업공간마다 한 줄, 10분.
create table public.app_tg_bot_expect (
  workspace_id uuid primary key references public.app_workspaces(id) on delete cascade,
  action text not null,
  data jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint app_tg_bot_expect_action_check check (char_length(action) <= 64 and action ~ '^[a-z][a-z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*){0,3}$'),
  constraint app_tg_bot_expect_data_check check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2048)
);
-- 잠깐 맡는 글: 고르기 전 글·파일 번호. 10분 뒤 청소가 지운다. 작업공간마다 20개까지.
create table public.app_tg_bot_holds (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  body jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint app_tg_bot_holds_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536)
);
create index app_tg_bot_holds_scope_idx on public.app_tg_bot_holds(workspace_id, created_at);
create index app_tg_bot_holds_expires_idx on public.app_tg_bot_holds(expires_at);
-- 봇이 보낸 메시지 번호 → 기록 번호(답장 대상 찾기). 제목·본문 없음, 1 KB 이하. 30일 뒤 지움.
create table public.app_tg_bot_messages (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  message_id bigint not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, message_id),
  constraint app_tg_bot_messages_record_check check (jsonb_typeof(record) = 'object' and octet_length(record::text) <= 1024)
);
create index app_tg_bot_messages_created_idx on public.app_tg_bot_messages(created_at);

alter table public.app_tg_bot_links enable row level security;
alter table public.app_tg_bot_keys enable row level security;
alter table public.app_tg_bot_codes enable row level security;
alter table public.app_tg_bot_updates enable row level security;
alter table public.app_tg_bot_creates enable row level security;
alter table public.app_tg_bot_buttons enable row level security;
alter table public.app_tg_bot_expect enable row level security;
alter table public.app_tg_bot_holds enable row level security;
alter table public.app_tg_bot_messages enable row level security;
revoke all on table public.app_tg_bot_links from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_keys from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_codes from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_updates from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_creates from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_buttons from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_expect from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_holds from public, anon, authenticated, service_role;
revoke all on table public.app_tg_bot_messages from public, anon, authenticated, service_role;
-- 주인이 읽는 것: 연결 상태의 시각 칸(텔레그램 번호 칸은 뺌)과 받은 번호 표(본문 없음). 나머지 표는 읽기 권한도 정책도 없다.
grant select (workspace_id, enabled, linked_at, paired_at, disconnected_at, broken_at, last_direct_at, locked_at, updated_at) on table public.app_tg_bot_links to authenticated;
grant select on table public.app_tg_bot_updates to authenticated;
create policy app_tg_bot_links_owner_select on public.app_tg_bot_links for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
create policy app_tg_bot_updates_owner_select on public.app_tg_bot_updates for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));

-- ⑦ 안쪽 도우미(API 역할 실행권 없음 — 아래 DEFINER 함수만 부른다) ------------------------------------------------
-- 그 사람이 주인인 작업공간이 정확히 하나면 그 id.
create function private.app_tg_bot_ws(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when pg_catalog.count(*) = 1 then (pg_catalog.array_agg(m.workspace_id))[1] end
    from public.app_workspace_members m
   where p_user is not null and m.user_id = p_user and m.role = 'owner'
$$;
revoke all on function private.app_tg_bot_ws(uuid) from public, anon, authenticated, service_role;

-- 봇을 쓸 수 있는 작업공간인가(운영자 작업공간 전용, 서버 판정): 운영자 기능 표의 tg_bot 줄 + 봇 연결 줄. 둘 다 SQL로만 넣는다.
create function private.app_tg_bot_allowed(p_ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_ws is not null
     and exists (select 1 from public.app_operator_features f where f.workspace_id = p_ws and f.feature = 'tg_bot')
     and exists (select 1 from public.app_mcp_clients c where c.workspace_id = p_ws and c.kind = 'bot')
$$;
revoke all on function private.app_tg_bot_allowed(uuid) from public, anon, authenticated, service_role;

-- 지금 봇이 그 작업공간에서 돌아도 되나: 연결 켜짐·짝지음·열쇠 있음·주인 그대로 + 봇 연결 줄 켜짐·끊은 시각 뒤에 연결함.
create function private.app_tg_bot_on(p_ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.app_tg_bot_links l
      join public.app_tg_bot_keys k on k.workspace_id = l.workspace_id
      join public.app_mcp_clients c on c.workspace_id = l.workspace_id and c.kind = 'bot'
     where l.workspace_id = p_ws and l.enabled and l.tg_user_id is not null and l.broken_at is null
       and c.enabled and (c.revoked_before is null or l.linked_at > c.revoked_before)
       and private.app_tg_bot_ws(l.user_id) = l.workspace_id
       and private.app_tg_bot_allowed(l.workspace_id))
$$;
revoke all on function private.app_tg_bot_on(uuid) from public, anon, authenticated, service_role;

-- 연결 비우기(끊기·고장·자동 잠금이 함께 씀): 열쇠 줄·코드·단추·기다리는 답·맡은 글을 지우고 텔레그램 번호를 비운다. 기록·호출 기록은 그대로.
create function private.app_tg_bot_wipe(p_ws uuid, p_broken boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.app_tg_bot_keys k where k.workspace_id = p_ws;
  delete from public.app_tg_bot_codes c where c.workspace_id = p_ws;
  delete from public.app_tg_bot_buttons b where b.workspace_id = p_ws;
  delete from public.app_tg_bot_expect e where e.workspace_id = p_ws;
  delete from public.app_tg_bot_holds h where h.workspace_id = p_ws;
  update public.app_tg_bot_links l
     set enabled = false, tg_user_id = null, tg_chat_id = null, paired_at = null,
         broken_at = case when p_broken then pg_catalog.now() else null end,
         locked_at = null,
         disconnected_at = case when p_broken then l.disconnected_at else pg_catalog.now() end,
         updated_at = pg_catalog.now()
   where l.workspace_id = p_ws;
end
$$;
revoke all on function private.app_tg_bot_wipe(uuid, boolean) from public, anon, authenticated, service_role;

-- 자동 잠금(30일 직접 안 씀): 열쇠 줄·코드·단추·기다리는 답·맡은 글을 지우고 연결을 끄되, 텔레그램 번호는 남기고 잠근 시각을 적는다.
--   그 사람이 그 방에서 말을 걸면 link_find가 LOCKED를 답해 Edge가 '앱에서 다시 연결' 안내를 보낼 수 있다. 기록·호출 기록은 그대로.
create function private.app_tg_bot_lock(p_ws uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.app_tg_bot_keys k where k.workspace_id = p_ws;
  delete from public.app_tg_bot_codes c where c.workspace_id = p_ws;
  delete from public.app_tg_bot_buttons b where b.workspace_id = p_ws;
  delete from public.app_tg_bot_expect e where e.workspace_id = p_ws;
  delete from public.app_tg_bot_holds h where h.workspace_id = p_ws;
  update public.app_tg_bot_links l
     set enabled = false, broken_at = pg_catalog.now(), locked_at = pg_catalog.now(), updated_at = pg_catalog.now()
   where l.workspace_id = p_ws;
end
$$;
revoke all on function private.app_tg_bot_lock(uuid) from public, anon, authenticated, service_role;

-- 동작 이름·자료 모양(단추·기다리는 답 공통).
create function private.app_tg_bot_shape_ok(p_action text, p_data jsonb)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select p_action is not null and pg_catalog.char_length(p_action) <= 64 and p_action ~ '^[a-z][a-z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*){0,3}$'
     and p_data is not null and pg_catalog.jsonb_typeof(p_data) = 'object' and pg_catalog.octet_length(p_data::text) <= 2048
$$;
revoke all on function private.app_tg_bot_shape_ok(text, jsonb) from public, anon, authenticated, service_role;

-- ⑧ 서버 키 전용 함수(Edge tg-bot이 위임 열쇠를 얻기 전에 부른다). 기록 표는 읽지도 쓰지도 않는다 ---------------------------
-- 한 번 쓰는 코드 쓰기(동의 되돌아옴의 state). 맞으면 지우며 만든 사람·작업공간을 준다.
create function public.app_tg_bot_code_take(p_kind text, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.app_tg_bot_codes%rowtype;
begin
  if p_kind is distinct from 'oauth' or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  delete from public.app_tg_bot_codes c
   where c.code_hash = p_code_hash and c.kind = p_kind and c.expires_at > pg_catalog.now()
  returning c.* into v_c;
  if v_c.code_hash is null or private.app_tg_bot_ws(v_c.user_id) is distinct from v_c.workspace_id then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'user_id', v_c.user_id, 'workspace_id', v_c.workspace_id);
end
$$;
revoke all on function public.app_tg_bot_code_take(text, text) from public, anon, authenticated;
grant execute on function public.app_tg_bot_code_take(text, text) to service_role;

-- 연결 저장(동의 뒤): 그 사람의 작업공간(하나)에 봇 연결 줄이 있어야 한다. 열쇠 줄을 새로 쓰고, 텔레그램 번호를 비운다(다시 짝짓기).
--   봇 연결 줄의 스위치(enabled·write_on)는 건드리지 않는다 — 그 줄과 스위치는 운영에서 SQL로만 넣고 켠다.
create function public.app_tg_bot_link_save(p_user_id uuid, p_client_id text, p_refresh_ct text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  if p_user_id is null or p_client_id is null or pg_catalog.char_length(p_client_id) not between 1 and 200 or p_client_id ~ '[[:cntrl:][:space:]]'
     or p_refresh_ct is null or pg_catalog.char_length(p_refresh_ct) not between 16 and 8000 or p_refresh_ct !~ '^[A-Za-z0-9+/=_.:-]+$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ws := private.app_tg_bot_ws(p_user_id);
  if v_ws is null or not private.app_tg_bot_allowed(v_ws) then
    return pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  perform 1 from public.app_mcp_clients c where c.workspace_id = v_ws and c.client_id = p_client_id and c.kind = 'bot' for update;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  insert into public.app_tg_bot_links(workspace_id, user_id) values (v_ws, p_user_id) on conflict (workspace_id) do nothing;
  perform private.app_tg_bot_wipe(v_ws, false);
  update public.app_tg_bot_links l
     set user_id = p_user_id, enabled = true, linked_at = pg_catalog.clock_timestamp(), disconnected_at = null, broken_at = null,
         last_direct_at = pg_catalog.now(), updated_at = pg_catalog.now()
   where l.workspace_id = v_ws;
  insert into public.app_tg_bot_keys(workspace_id, refresh_ct) values (v_ws, p_refresh_ct);
  return pg_catalog.jsonb_build_object('status', 'ok', 'workspace_id', v_ws);
end
$$;
revoke all on function public.app_tg_bot_link_save(uuid, text, text) from public, anon, authenticated;
grant execute on function public.app_tg_bot_link_save(uuid, text, text) to service_role;

-- 짝짓기(봇 방의 /start 코드): 앱에서 만든 코드(10분·한 번)로만 텔레그램 사람 번호·방 번호를 묶는다. 한 텔레그램 사람은 한 작업공간에만.
create function public.app_tg_bot_pair_claim(p_code_hash text, p_tg_user_id bigint, p_tg_chat_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.app_tg_bot_codes%rowtype;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' or p_tg_user_id is null or p_tg_user_id <= 0 or p_tg_chat_id is distinct from p_tg_user_id then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select c.* into v_c from public.app_tg_bot_codes c
   where c.code_hash = p_code_hash and c.kind = 'pair' and c.expires_at > pg_catalog.now()
     for update;
  if v_c.code_hash is null or private.app_tg_bot_ws(v_c.user_id) is distinct from v_c.workspace_id
     or not exists (select 1 from public.app_tg_bot_links l join public.app_tg_bot_keys k on k.workspace_id = l.workspace_id
                     where l.workspace_id = v_c.workspace_id and l.enabled and l.broken_at is null) then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  if exists (select 1 from public.app_tg_bot_links l where l.tg_user_id = p_tg_user_id and l.workspace_id <> v_c.workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'TAKEN');
  end if;
  delete from public.app_tg_bot_codes c where c.code_hash = p_code_hash;
  update public.app_tg_bot_links l
     set tg_user_id = p_tg_user_id, tg_chat_id = p_tg_chat_id, paired_at = pg_catalog.now(), last_direct_at = pg_catalog.now(), updated_at = pg_catalog.now()
   where l.workspace_id = v_c.workspace_id;
  return pg_catalog.jsonb_build_object('status', 'ok', 'workspace_id', v_c.workspace_id);
end
$$;
revoke all on function public.app_tg_bot_pair_claim(text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_tg_bot_pair_claim(text, bigint, bigint) to service_role;

-- 텔레그램 번호로 연결 찾기: 사람 번호와 방 번호가 등록 값과 같고(1:1 방이라 둘이 같음) 지금 켜져 있을 때만. 암호문은 주지 않는다.
create function public.app_tg_bot_link_find(p_tg_user_id bigint, p_tg_chat_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_l public.app_tg_bot_links%rowtype;
begin
  if p_tg_user_id is null or p_tg_user_id <= 0 or p_tg_chat_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select l.* into v_l from public.app_tg_bot_links l where l.tg_user_id = p_tg_user_id and l.tg_chat_id = p_tg_chat_id;
  if v_l.workspace_id is null then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  if not private.app_tg_bot_on(v_l.workspace_id) then
    -- 저절로 잠긴 연결(30일 직접 안 씀)만 LOCKED로 가른다: 등록된 그 사람·그 방이고, 봇을 쓸 수 있는 작업공간이며 봇 연결 줄이 켜져 있고 끊지 않았을 때만.
    --   그 밖의 꺼짐(끊음·스위치 끔·기능 줄 없음·주인 바뀜)은 OFF 그대로다. 작업공간·사용자 값은 주지 않는다.
    if v_l.locked_at is not null and private.app_tg_bot_allowed(v_l.workspace_id) and private.app_tg_bot_ws(v_l.user_id) = v_l.workspace_id
       and exists (select 1 from public.app_mcp_clients c where c.workspace_id = v_l.workspace_id and c.kind = 'bot' and c.enabled
                     and (c.revoked_before is null or v_l.linked_at > c.revoked_before)) then
      return pg_catalog.jsonb_build_object('status', 'LOCKED');
    end if;
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'workspace_id', v_l.workspace_id, 'user_id', v_l.user_id);
end
$$;
revoke all on function public.app_tg_bot_link_find(bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_tg_bot_link_find(bigint, bigint) to service_role;

-- 예약 실행용: 지금 돌아도 되는 연결 목록(암호문 없음).
create function public.app_tg_bot_links_active()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('workspace_id', k.workspace_id, 'user_id', k.user_id, 'tg_chat_id', k.tg_chat_id)
                    order by k.workspace_id), '[]'::jsonb)
    from (select l.workspace_id, l.user_id, l.tg_chat_id from public.app_tg_bot_links l
           where private.app_tg_bot_on(l.workspace_id) order by l.workspace_id limit 500) k
$$;
revoke all on function public.app_tg_bot_links_active() from public, anon, authenticated;
grant execute on function public.app_tg_bot_links_active() to service_role;

-- 받은 묶음 번호 한 번만 잡기. p_direct 참 = 사용자가 직접 보낸 글·단추 → 마지막 직접 사용 시각을 적는다(자동 잠금 기준).
create function public.app_tg_bot_update_claim(p_workspace_id uuid, p_update_id bigint, p_direct boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_workspace_id is null or p_update_id is null or p_update_id < 0 or p_direct is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  insert into public.app_tg_bot_updates(update_id, workspace_id) values (p_update_id, p_workspace_id) on conflict (update_id) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return pg_catalog.jsonb_build_object('status', 'DUPLICATE');
  end if;
  if p_direct then
    update public.app_tg_bot_links l set last_direct_at = pg_catalog.now() where l.workspace_id = p_workspace_id;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_update_claim(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.app_tg_bot_update_claim(uuid, bigint, boolean) to service_role;

create function public.app_tg_bot_update_done(p_workspace_id uuid, p_update_id bigint, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_workspace_id is null or p_update_id is null or p_status is null or p_status not in ('done', 'failed', 'ignored') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  update public.app_tg_bot_updates u set status = p_status, done_at = pg_catalog.now()
   where u.update_id = p_update_id and u.workspace_id = p_workspace_id;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('status', case when v_n = 1 then 'ok' else 'NONE' end);
end
$$;
revoke all on function public.app_tg_bot_update_done(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.app_tg_bot_update_done(uuid, bigint, text) to service_role;

-- 기록 만들기는 메시지 번호로 한 번: 만들기 직전에 잡는다. 이미 잡혀 있으면 만들지 않는다(고친 글·다시 온 글).
create function public.app_tg_bot_create_claim(p_workspace_id uuid, p_message_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_workspace_id is null or p_message_id is null or p_message_id < 0 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  insert into public.app_tg_bot_creates(workspace_id, message_id) values (p_workspace_id, p_message_id) on conflict do nothing;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('status', case when v_n = 1 then 'ok' else 'DUPLICATE' end);
end
$$;
revoke all on function public.app_tg_bot_create_claim(uuid, bigint) from public, anon, authenticated;
grant execute on function public.app_tg_bot_create_claim(uuid, bigint) to service_role;

-- 만들기가 분명히 실패했을 때만 놓는다(저장됐는지 모르면 부르지 않는다).
create function public.app_tg_bot_create_release(p_workspace_id uuid, p_message_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null or p_message_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  delete from public.app_tg_bot_creates c where c.workspace_id = p_workspace_id and c.message_id = p_message_id;
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_create_release(uuid, bigint) from public, anon, authenticated;
grant execute on function public.app_tg_bot_create_release(uuid, bigint) to service_role;

-- 갱신 열쇠 잡기: 한 번에 하나만(30초). 잡은 쪽만 암호문을 받는다. 다른 요청이 잡고 있으면 BUSY.
create function public.app_tg_bot_key_take(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_k public.app_tg_bot_keys%rowtype;
  v_lock uuid := pg_catalog.gen_random_uuid();
begin
  if p_workspace_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  select k.* into v_k from public.app_tg_bot_keys k where k.workspace_id = p_workspace_id for update;
  if v_k.workspace_id is null then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  if v_k.lock_until is not null and v_k.lock_until > pg_catalog.clock_timestamp() then
    return pg_catalog.jsonb_build_object('status', 'BUSY');
  end if;
  update public.app_tg_bot_keys k set lock_token = v_lock, lock_until = pg_catalog.clock_timestamp() + interval '30 seconds'
   where k.workspace_id = p_workspace_id;
  return pg_catalog.jsonb_build_object('status', 'ok', 'refresh_ct', v_k.refresh_ct, 'lock', v_lock);
end
$$;
revoke all on function public.app_tg_bot_key_take(uuid) from public, anon, authenticated;
grant execute on function public.app_tg_bot_key_take(uuid) to service_role;

-- 새 갱신 열쇠 저장 + 놓기. 잡은 표시가 같고 아직 안 풀렸을 때만.
create function public.app_tg_bot_key_save(p_workspace_id uuid, p_lock uuid, p_refresh_ct text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_workspace_id is null or p_lock is null
     or p_refresh_ct is null or pg_catalog.char_length(p_refresh_ct) not between 16 and 8000 or p_refresh_ct !~ '^[A-Za-z0-9+/=_.:-]+$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  update public.app_tg_bot_keys k
     set refresh_ct = p_refresh_ct, version = k.version + 1, lock_token = null, lock_until = null, updated_at = pg_catalog.now()
   where k.workspace_id = p_workspace_id and k.lock_token = p_lock and k.lock_until > pg_catalog.clock_timestamp();
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('status', case when v_n = 1 then 'ok' else 'LOST' end);
end
$$;
revoke all on function public.app_tg_bot_key_save(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.app_tg_bot_key_save(uuid, uuid, text) to service_role;

create function public.app_tg_bot_key_release(p_workspace_id uuid, p_lock uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null or p_lock is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  update public.app_tg_bot_keys k set lock_token = null, lock_until = null
   where k.workspace_id = p_workspace_id and k.lock_token = p_lock;
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_key_release(uuid, uuid) from public, anon, authenticated;
grant execute on function public.app_tg_bot_key_release(uuid, uuid) to service_role;

-- 갱신 열쇠가 더는 안 들을 때: 보관 줄을 비우고 '다시 연결' 상태로.
create function public.app_tg_bot_key_broken(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  perform private.app_tg_bot_wipe(p_workspace_id, true);
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_key_broken(uuid) from public, anon, authenticated;
grant execute on function public.app_tg_bot_key_broken(uuid) to service_role;

-- 단추 만들기: 1~40칸. 작업공간마다 2,000개까지(넘으면 오래된 것부터 지움).
create function public.app_tg_bot_buttons_make(p_workspace_id uuid, p_buttons jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_workspace_id is null or p_buttons is null or pg_catalog.jsonb_typeof(p_buttons) <> 'array'
     or pg_catalog.jsonb_array_length(p_buttons) not between 1 and 40
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_buttons) b
                 where pg_catalog.jsonb_typeof(b) <> 'object'
                    or exists (select 1 from pg_catalog.jsonb_object_keys(b) k where k not in ('key_hash', 'action', 'data', 'reuse', 'ttl_seconds'))
                    or coalesce(b ->> 'key_hash', '') !~ '^[0-9a-f]{64}$'
                    or pg_catalog.jsonb_typeof(b -> 'action') is distinct from 'string'
                    or not private.app_tg_bot_shape_ok(b ->> 'action', coalesce(b -> 'data', '{}'::jsonb))
                    or (b ? 'reuse' and pg_catalog.jsonb_typeof(b -> 'reuse') <> 'boolean')
                    or (b ? 'ttl_seconds' and (pg_catalog.jsonb_typeof(b -> 'ttl_seconds') <> 'number' or (b ->> 'ttl_seconds') !~ '^[0-9]{1,5}$'
                         or (b ->> 'ttl_seconds')::integer not between 1 and 86400))) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  insert into public.app_tg_bot_buttons(key_hash, workspace_id, action, data, reuse, expires_at)
  select b ->> 'key_hash', p_workspace_id, b ->> 'action', coalesce(b -> 'data', '{}'::jsonb), coalesce((b ->> 'reuse')::boolean, false),
         pg_catalog.now() + pg_catalog.make_interval(secs => coalesce((b ->> 'ttl_seconds')::integer, 600))
    from pg_catalog.jsonb_array_elements(p_buttons) b
  on conflict (key_hash) do nothing;
  get diagnostics v_n = row_count;
  delete from public.app_tg_bot_buttons d
   where d.workspace_id = p_workspace_id
     and d.key_hash in (select o.key_hash from public.app_tg_bot_buttons o where o.workspace_id = p_workspace_id
                         order by o.created_at desc, o.key_hash offset 2000);
  return pg_catalog.jsonb_build_object('status', 'ok', 'count', v_n);
end
$$;
revoke all on function public.app_tg_bot_buttons_make(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.app_tg_bot_buttons_make(uuid, jsonb) to service_role;

-- 단추 쓰기: 누른 사람 번호·방 번호가 그 단추 작업공간의 등록 값과 같고, 만료 전이고, (한 번 쓰는 단추면) 아직 안 썼을 때만.
create function public.app_tg_bot_button_use(p_tg_user_id bigint, p_tg_chat_id bigint, p_key_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.app_tg_bot_links%rowtype;
  v_b public.app_tg_bot_buttons%rowtype;
begin
  if p_tg_user_id is null or p_tg_user_id <= 0 or p_tg_chat_id is null or p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select l.* into v_l from public.app_tg_bot_links l where l.tg_user_id = p_tg_user_id and l.tg_chat_id = p_tg_chat_id;
  if v_l.workspace_id is null then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  if not private.app_tg_bot_on(v_l.workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  update public.app_tg_bot_buttons b set used_at = pg_catalog.now()
   where b.key_hash = p_key_hash and b.workspace_id = v_l.workspace_id and b.expires_at > pg_catalog.now() and (b.reuse or b.used_at is null)
  returning b.* into v_b;
  if v_b.key_hash is not null then
    return pg_catalog.jsonb_build_object('status', 'ok', 'workspace_id', v_l.workspace_id, 'user_id', v_l.user_id,
      'action', v_b.action, 'data', v_b.data, 'reuse', v_b.reuse);
  end if;
  select b.* into v_b from public.app_tg_bot_buttons b where b.key_hash = p_key_hash and b.workspace_id = v_l.workspace_id;
  return pg_catalog.jsonb_build_object('status', case when v_b.key_hash is null then 'NONE'
    when v_b.expires_at <= pg_catalog.now() then 'EXPIRED' else 'USED' end);
end
$$;
revoke all on function public.app_tg_bot_button_use(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.app_tg_bot_button_use(bigint, bigint, text) to service_role;

-- 기다리는 답: 작업공간마다 한 줄(덮어씀), 10분까지.
create function public.app_tg_bot_expect_set(p_workspace_id uuid, p_action text, p_data jsonb, p_ttl_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null or not private.app_tg_bot_shape_ok(p_action, coalesce(p_data, '{}'::jsonb))
     or coalesce(p_ttl_seconds, 600) not between 1 and 600 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  perform 1 from public.app_tg_bot_links l where l.workspace_id = p_workspace_id for update;
  delete from public.app_tg_bot_expect e where e.workspace_id = p_workspace_id;
  insert into public.app_tg_bot_expect(workspace_id, action, data, expires_at)
  values (p_workspace_id, p_action, coalesce(p_data, '{}'::jsonb), pg_catalog.now() + pg_catalog.make_interval(secs => coalesce(p_ttl_seconds, 600)));
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_expect_set(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.app_tg_bot_expect_set(uuid, text, jsonb, integer) to service_role;

create function public.app_tg_bot_expect_take(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.app_tg_bot_expect%rowtype;
begin
  if p_workspace_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  delete from public.app_tg_bot_expect e where e.workspace_id = p_workspace_id returning e.* into v_e;
  if v_e.workspace_id is null or v_e.expires_at <= pg_catalog.now() then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'action', v_e.action, 'data', v_e.data);
end
$$;
revoke all on function public.app_tg_bot_expect_take(uuid) from public, anon, authenticated;
grant execute on function public.app_tg_bot_expect_take(uuid) to service_role;

create function public.app_tg_bot_expect_clear(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  delete from public.app_tg_bot_expect e where e.workspace_id = p_workspace_id;
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_expect_clear(uuid) from public, anon, authenticated;
grant execute on function public.app_tg_bot_expect_clear(uuid) to service_role;

-- 잠깐 맡는 글: 고르기 전 글·파일 번호를 10분 맡긴다. 작업공간마다 20개까지(넘으면 오래된 것부터 지움).
create function public.app_tg_bot_hold_put(p_workspace_id uuid, p_body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_workspace_id is null or p_body is null or pg_catalog.jsonb_typeof(p_body) <> 'object' or pg_catalog.octet_length(p_body::text) > 65536 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  insert into public.app_tg_bot_holds(workspace_id, body, expires_at) values (p_workspace_id, p_body, pg_catalog.now() + interval '10 minutes')
  returning id into v_id;
  delete from public.app_tg_bot_holds d
   where d.workspace_id = p_workspace_id
     and d.id in (select o.id from public.app_tg_bot_holds o where o.workspace_id = p_workspace_id order by o.created_at desc, o.id offset 20);
  return pg_catalog.jsonb_build_object('status', 'ok', 'hold_id', v_id);
end
$$;
revoke all on function public.app_tg_bot_hold_put(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.app_tg_bot_hold_put(uuid, jsonb) to service_role;

create function public.app_tg_bot_hold_take(p_workspace_id uuid, p_hold_id uuid, p_keep boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_h public.app_tg_bot_holds%rowtype;
begin
  if p_workspace_id is null or p_hold_id is null or p_keep is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  select h.* into v_h from public.app_tg_bot_holds h where h.id = p_hold_id and h.workspace_id = p_workspace_id for update;
  if v_h.id is null or v_h.expires_at <= pg_catalog.now() then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  if not p_keep then
    delete from public.app_tg_bot_holds h where h.id = v_h.id;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'body', v_h.body);
end
$$;
revoke all on function public.app_tg_bot_hold_take(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.app_tg_bot_hold_take(uuid, uuid, boolean) to service_role;

-- 봇이 보낸 메시지 번호 → 기록 번호(답장 대상). 번호만(1 KB 이하).
create function public.app_tg_bot_message_save(p_workspace_id uuid, p_message_id bigint, p_record jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null or p_message_id is null or p_message_id < 0
     or p_record is null or pg_catalog.jsonb_typeof(p_record) <> 'object' or pg_catalog.octet_length(p_record::text) > 1024 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  perform 1 from public.app_tg_bot_links l where l.workspace_id = p_workspace_id for update;
  delete from public.app_tg_bot_messages m where m.workspace_id = p_workspace_id and m.message_id = p_message_id;
  insert into public.app_tg_bot_messages(workspace_id, message_id, record) values (p_workspace_id, p_message_id, p_record);
  return pg_catalog.jsonb_build_object('status', 'ok');
end
$$;
revoke all on function public.app_tg_bot_message_save(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.app_tg_bot_message_save(uuid, bigint, jsonb) to service_role;

create function public.app_tg_bot_message_find(p_workspace_id uuid, p_message_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_r jsonb;
  v_at timestamptz;
begin
  if p_workspace_id is null or p_message_id is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not private.app_tg_bot_on(p_workspace_id) then
    return pg_catalog.jsonb_build_object('status', 'OFF');
  end if;
  select m.record, m.created_at into v_r, v_at from public.app_tg_bot_messages m where m.workspace_id = p_workspace_id and m.message_id = p_message_id;
  if v_r is null then
    return pg_catalog.jsonb_build_object('status', 'NONE');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'record', v_r, 'created_at', v_at, 'now', pg_catalog.now());
end
$$;
revoke all on function public.app_tg_bot_message_find(uuid, bigint) from public, anon, authenticated;
grant execute on function public.app_tg_bot_message_find(uuid, bigint) to service_role;

-- ⑨ 일반 로그인 전용 함수(위임 열쇠 거절). 부른 사람이 주인인 작업공간 하나에만 닿는다. 암호문·해시·텔레그램 번호는 돌려주지 않는다 ---------
create function public.app_tg_bot_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_c public.app_mcp_clients%rowtype;
  v_l public.app_tg_bot_links%rowtype;
  v_key boolean;
  v_state text;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := private.app_tg_bot_ws((select auth.uid()));
  select c.* into v_c from public.app_mcp_clients c where c.workspace_id = v_ws and c.kind = 'bot';
  if v_ws is null or v_c.workspace_id is null or not private.app_tg_bot_allowed(v_ws) then
    return pg_catalog.jsonb_build_object('available', false, 'state', 'off');
  end if;
  select l.* into v_l from public.app_tg_bot_links l where l.workspace_id = v_ws;
  v_key := exists (select 1 from public.app_tg_bot_keys k where k.workspace_id = v_ws);
  v_state := case
    when v_l.workspace_id is null then 'off'
    when v_l.broken_at is not null then 'broken'
    when not v_l.enabled or not v_key or not v_c.enabled or (v_c.revoked_before is not null and v_l.linked_at <= v_c.revoked_before) then 'off'
    when v_l.tg_user_id is null then 'linked'
    else 'ready' end;
  return pg_catalog.jsonb_build_object('available', true, 'state', v_state, 'locked', v_l.locked_at is not null, 'client_id', v_c.client_id, 'enabled', v_c.enabled,
    'linked_at', case when v_state in ('linked', 'ready') then v_l.linked_at end,
    'paired_at', case when v_state = 'ready' then v_l.paired_at end);
end
$$;
revoke all on function public.app_tg_bot_status() from public, anon, service_role;
grant execute on function public.app_tg_bot_status() to authenticated;

-- 한 번 쓰는 코드 만들기: 'oauth'(동의 시작의 state) · 'pair'(텔레그램 짝짓기). 10분, 같은 종류의 앞 코드는 버린다. 해시만 저장하고 원문은 답으로만.
create function public.app_tg_bot_code_start(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ws uuid;
  v_code text;
begin
  if v_uid is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_kind is null or p_kind not in ('oauth', 'pair') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ws := private.app_tg_bot_ws(v_uid);
  if v_ws is null or not private.app_tg_bot_allowed(v_ws) then
    return pg_catalog.jsonb_build_object('status', 'NOT_ALLOWED');
  end if;
  if p_kind = 'pair' and not exists (select 1 from public.app_tg_bot_links l join public.app_tg_bot_keys k on k.workspace_id = l.workspace_id
                                      where l.workspace_id = v_ws and l.enabled and l.broken_at is null) then
    return pg_catalog.jsonb_build_object('status', 'NOT_LINKED');
  end if;
  v_code := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
  delete from public.app_tg_bot_codes c where c.workspace_id = v_ws and c.kind = p_kind;
  insert into public.app_tg_bot_codes(code_hash, kind, workspace_id, user_id, expires_at)
  values (pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_code, 'UTF8')), 'hex'), p_kind, v_ws, v_uid, pg_catalog.now() + interval '10 minutes');
  return pg_catalog.jsonb_build_object('status', 'ok', 'code', v_code, 'expires_in', 600);
end
$$;
revoke all on function public.app_tg_bot_code_start(text) from public, anon, service_role;
grant execute on function public.app_tg_bot_code_start(text) to authenticated;

-- 이 연결 끊기: 열쇠 줄·텔레그램 번호·코드·단추·기다리는 답·맡은 글을 비우고, 봇 연결 줄에 끊은 시각을 찍는다(그 전 열쇠는 문지기가 거절). 여러 번 불러도 된다.
create function public.app_tg_bot_unlink()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := private.app_tg_bot_ws((select auth.uid()));
  if v_ws is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  perform private.app_tg_bot_wipe(v_ws, false);
  update public.app_mcp_clients c set revoked_before = pg_catalog.clock_timestamp(), updated_at = pg_catalog.now()
   where c.workspace_id = v_ws and c.kind = 'bot';
  return pg_catalog.jsonb_build_object('ok', true, 'state', 'off');
end
$$;
revoke all on function public.app_tg_bot_unlink() from public, anon, service_role;
grant execute on function public.app_tg_bot_unlink() to authenticated;

-- ⑩ 청소(5분마다): 만료된 코드·단추·기다리는 답·맡은 글, 14일 지난 번호 표, 30일 지난 메시지 표.
--   자동 잠금(사용자 결정): 사용자가 직접 보낸 글·단추가 30일 없으면 보관 열쇠를 비우고 '다시 연결' 상태로(기록은 지우지 않는다).
create function private.app_tg_bot_cleanup()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_n integer := 0;
begin
  delete from public.app_tg_bot_codes c where c.expires_at <= pg_catalog.now();
  delete from public.app_tg_bot_holds h where h.expires_at <= pg_catalog.now();
  delete from public.app_tg_bot_expect e where e.expires_at <= pg_catalog.now();
  delete from public.app_tg_bot_buttons b where b.expires_at <= pg_catalog.now();
  delete from public.app_tg_bot_updates u where u.created_at < pg_catalog.now() - interval '14 days';
  delete from public.app_tg_bot_creates c where c.created_at < pg_catalog.now() - interval '14 days';
  delete from public.app_tg_bot_messages m where m.created_at < pg_catalog.now() - interval '30 days';
  for v_ws in
    select l.workspace_id from public.app_tg_bot_links l join public.app_tg_bot_keys k on k.workspace_id = l.workspace_id
     where coalesce(l.last_direct_at, l.linked_at) < pg_catalog.now() - interval '30 days'
  loop
    perform private.app_tg_bot_lock(v_ws);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;
revoke all on function private.app_tg_bot_cleanup() from public, anon, authenticated, service_role;

select cron.schedule('web2_tg_bot_cleanup', '*/5 * * * *', $cmd$select private.app_tg_bot_cleanup()$cmd$);

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class cl join pg_namespace n on n.oid = cl.relnamespace
       where n.nspname = 'public' and cl.relkind = 'r' and cl.relname like 'app\_tg\_bot\_%' and cl.relrowsecurity
         and coalesce(cl.relacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 9
     or (select count(*) from pg_policy p join pg_class cl on cl.oid = p.polrelid where cl.relname like 'app\_tg\_bot\_%') <> 2
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname in ('public', 'private') and (p.proname like 'app\_tg\_bot\_%' or p.proname like 'app\_mcp\_w\_tgb\_%' or p.proname like 'app\_mcp\_tgb\_%'
                        or p.proname = 'app_mcp_bot_write_tools')
                   and (p.proconfig is distinct from array['search_path=""'] or coalesce(p.proacl::text, '') ~ '(^|[{,])(anon)?='))
     or exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_tg_bot_keys') and a.attnum > 0 and a.attacl is not null)
     or not exists (select 1 from cron.job where jobname = 'web2_tg_bot_cleanup') then
    raise exception 'TG_BOT_DB_SHAPE_DIFFERS; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226000000', 'tg_bot_db', array['TGBOT-2-db Telegram bot database base: app_mcp_clients.kind gains bot (rows and their switches by SQL only, one per workspace, no photo tools; operator feature name tg_bot added to the 24 names of 20261225020000 (no rows inserted) and required by the bot server functions together with the bot row); private.app_mcp_gate, app_mcp_write_check, app_mcp_write_gate, app_mcp_w_area_open, public.app_mcp_attach_commit and app_mcp_write_tools replaced with the same name, signature, security, empty search_path and grants after a source md5 check so that a bot connection passes the existing read tools and only a fixed bot write tool list (ledger writes, call edit and Telegram send tools stay refused), tgb tools are refused for every other connection, read-only tgb tools count on the read log, bot read limit 60 per minute and 300 per day, tgb_commitment_close closed (needs an operator feature name that is not allowed yet); private.app_mcp_write_ext_tools and app_mcp_write_ext recreated once with all tgb tool names as fixed cases (existing thirteen unchanged) and NOT_READY placeholders except tgb_names_find, tgb_recent_targets, tgb_undo and tgb_google_gate; nine new app_tg_bot tables with RLS on and no insert, update or delete grant for any API role (refresh key ciphertext table without policies or grants); service_role only definer functions public.app_tg_bot_* for link lookup, update and create claims, buttons, expected reply, short holds, sent message map and refresh key take and save; three normal-login only functions (status, code_start, unlink); cleanup cron web2_tg_bot_cleanup every five minutes including clearing keys after 30 days without direct use; no pre-request list, existing policy or existing grant change']);
commit;
