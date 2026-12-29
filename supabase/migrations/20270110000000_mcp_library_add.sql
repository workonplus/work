begin;
-- AI 연결로 업무 자료에 바로 올리기(사용자 요청 2026-12-29, 설계 docs/design/mcp-claude-write.md 15절, 12.2절 30번·12.8절 ⑥의 올리기 몫).
-- 무엇: 쓰기 묶음에 도구 이름 둘(web2_library_add_file 작은 파일 직접, web2_library_add_drive_file 내 드라이브 파일 복사)을 더한다. 첨부(20261128120000)와 같은 두 걸음이다.
--   ① private.app_mcp_w_library_add(INVOKER): 있는 입구 public.app_mcp_write로 불린다(새 REST 입구·요청 전 함수(L1) 목록 바꿈 없음). 문지기·폴더·상한 확인과 기록 1행.
--   ② public.app_mcp_library_commit(DEFINER, service_role만): basket-files가 파일을 올린 뒤 같은 기록 행으로만 자료 한 줄을 만든다.
--   되돌리기 public.app_mcp_write_undo_ext(화면 전용)에 종류 'document' 갈래 하나: 올린 자료를 휴지통으로.
-- 지키는 것: 위임 열쇠·주인·연결 켜짐·쓰기 스위치·기능 mcp_write(문지기 그대로) + 기능 full_app, 1분 10번, 하루 30개·1 GB(노트 첨부와 함께 셈), 직접 8 MB·드라이브 100 MB, 봇 연결은 못 씀.
-- 안 하는 것: 표·칸·정책·RLS·표 권한 변경, anon·PUBLIC 권한, 문지기 변경, 자료 지우기 도구, rtw_* 없음.
-- DB만 먼저 들어가도 지금 연결은 그대로 돈다(도구 목록은 Edge mcp-read가 정한다).
-- 짝: docs/20270110000000_mcp_library_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270110000000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20261218100000' and name = 'document_trash_db') or (version = '20261226020000' and name = 'tg_bot_browse') or (version = '20261229090000' and name = 'cloth_care_mcp')) = 3)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1d160b87ede89a984c23dcc4cf50740a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '90e7d6eded0d1d0d670a7545de474c51') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ccc5d75c25ff955b1d334198e8a6f73c') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.prosrc like '%private.app_mcp_write_ext(p_tool, %') = 1)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 108 and pg_get_constraintdef(c.oid) like '%''web2_cloth_care_set''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) like '%''document''%') = 1)
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_workspace_has_feature(uuid,text)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_mcp_w_text(jsonb,text,integer,boolean)', 'private.app_tgb_int(jsonb,text,bigint,bigint,bigint)', 'private.app_tgb_lib_path(uuid,uuid)', 'private.app_tgb_free_name(uuid,uuid,text,text[])']) h where to_regprocedure(h) is not null) = 8)
     and (to_regprocedure('private.app_mcp_w_library_add(text,jsonb)') is null and to_regprocedure('public.app_mcp_library_commit(uuid,uuid,jsonb,uuid,text)') is null)
     and ((select count(*) from pg_trigger tg where tg.tgrelid = to_regclass('public.app_documents') and tg.tgname = 'app_documents_a_trash_before_delete' and tg.tgenabled = 'O' and tg.tgfoid = to_regprocedure('private.app_trash_document_before_delete()')) = 1)
     and ((select count(*) from pg_class c where c.oid in (to_regclass('public.app_documents'), to_regclass('public.app_library_folders'), to_regclass('public.app_library_folder_items')) and c.relrowsecurity) = 3)) then
    raise exception 'MCP_LIBRARY_ADD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 호출 기록이 받는 도구 이름 둘을 더한다(54 → 56, 앞 목록은 그대로).
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));

-- 올리기 확인(위임 열쇠, basket-files가 Drive에 손대기 전에 같은 열쇠로 부른다): 문지기·폴더·두 번 올림·하루 상한을 보고 기록 1행(시도)을 남긴다. 자료 줄은 만들지 않는다.
-- source = 'drive:<원본 파일 id>' 또는 'sha256:<내용 지문>'. 결과를 못 받은 AI가 다시 불러도 자료가 둘이 되지 않게 한다.
create function private.app_mcp_w_library_add(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_source text;
  v_name text;
  v_mime text;
  v_size bigint := 0;
  v_want text;
  v_ids uuid[];
  v_folder jsonb;
  v_folder_id uuid;
  v_doc uuid;
  v_files bigint;
  v_bytes bigint;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if p_tool is null or p_tool not in ('web2_library_add_file', 'web2_library_add_drive_file') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  perform private.app_mcp_w_keys(p_args, case p_tool when 'web2_library_add_file' then array['source', 'folder', 'title', 'file_name', 'mime_type', 'size_bytes']
    else array['source', 'folder', 'title'] end);
  v_ws := private.app_mcp_write_gate(p_tool);
  if not private.app_workspace_has_feature(v_ws, 'full_app') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_source := private.app_mcp_w_text(p_args, 'source', 300, false);
  perform private.app_mcp_w_text(p_args, 'title', 200, false);
  if v_source is null or v_source !~ (case p_tool when 'web2_library_add_file' then '^sha256:[0-9a-f]{64}$' else '^drive:[A-Za-z0-9_-]{10,255}$' end) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_tool = 'web2_library_add_file' then
    v_name := private.app_mcp_w_text(p_args, 'file_name', 255, false);
    v_mime := private.app_mcp_w_text(p_args, 'mime_type', 255, false);
    v_size := private.app_tgb_int(p_args, 'size_bytes', 1, 1000000000000, null);
    if v_name is null or v_name ~ '[/\\]' or v_mime is null or v_mime !~ '^[^/[:space:]]{1,127}/[^/[:space:]]{1,127}$' or v_size is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if v_size > 8388608 then
      raise exception using errcode = '22023', message = 'TOO_LARGE';
    end if;
  end if;

  -- 폴더: 이름 하나 또는 '위 › 아래' 길. 길 전체가 같은 것이 먼저, 없으면 길의 끝이 같은 것. 둘 이상이면 고르지 않는다.
  v_want := private.app_mcp_w_text(p_args, 'folder', 500, false);
  if v_want is not null then
    v_want := pg_catalog.lower(pg_catalog.regexp_replace(v_want, '\s*[›>]\s*', ' › ', 'g'));
    with f as (
      select x.id, pg_catalog.lower(private.app_tgb_lib_path(v_ws, x.id)) as path
        from public.app_library_folders x
       where x.workspace_id = v_ws and x.deleted_at is null and pg_catalog.right(v_want, pg_catalog.length(x.name)) = pg_catalog.lower(x.name)
    ), hit as (
      select f.id, f.path = v_want as whole from f where f.path = v_want or pg_catalog.right(f.path, pg_catalog.length(v_want) + 3) = ' › ' || v_want
    )
    select pg_catalog.array_agg(h.id) into v_ids from hit h where h.whole or not exists (select 1 from hit w where w.whole);
    if v_ids is null then
      raise exception using errcode = 'P0002', message = 'FOLDER_NOT_FOUND';
    elsif pg_catalog.cardinality(v_ids) > 1 then
      raise exception using errcode = '22023', message = 'AMBIGUOUS';
    end if;
    v_folder_id := v_ids[1];
    select pg_catalog.jsonb_build_object('id', f.id, 'path', private.app_tgb_lib_path(v_ws, f.id),
             'drive_folder_id', case when f.drive_folder_id ~ '^[A-Za-z0-9_-]{10,200}$' then f.drive_folder_id end)
      into v_folder from public.app_library_folders f where f.id = v_folder_id;
  end if;

  -- 이미 자료실에 있는 드라이브 파일이거나, 같은 것을 10분 안에 올렸으면 그 자료를 돌려준다.
  select d.id into v_doc from public.app_documents d
   where d.workspace_id = v_ws and d.deleted_at is null and v_source = 'drive:' || d.file_id limit 1;
  if v_doc is null then
    select d.id into v_doc from public.app_mcp_write_log l join public.app_documents d on d.id = l.target_id and d.workspace_id = v_ws and d.deleted_at is null
     where l.workspace_id = v_ws and l.kind = 'document' and l.action = 'attach' and l.undone_at is null
       and l.called_at > pg_catalog.now() - interval '10 minutes' and l.files -> 0 ->> 'source' = v_source
     order by l.called_at desc limit 1;
  end if;
  if v_doc is not null then
    perform private.app_mcp_write_note(v_ws, p_tool, 'document', v_doc, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('again', true, 'document', (
      select pg_catalog.jsonb_build_object('id', d.id, 'title', d.title, 'file_name', d.file_name, 'version', coalesce(d.updated_at, d.created_at),
               'folder', (select private.app_tgb_lib_path(v_ws, i.folder_id) from public.app_library_folder_items i where i.document_id = d.id))
        from public.app_documents d where d.id = v_doc));
  end if;

  -- 하루(서울 날짜) 상한은 노트 첨부와 함께 센다: 30개·합계 1 GB(app_mcp_attach_check와 같은 셈).
  select coalesce(pg_catalog.sum(case when l.files is null then 1 else pg_catalog.jsonb_array_length(l.files) end), 0),
         coalesce(pg_catalog.sum(l.file_bytes), 0)
    into v_files, v_bytes
    from public.app_mcp_write_log l
   where l.workspace_id = v_ws and l.action = 'attach' and l.called_at >= v_day_start
     and (l.files is not null or l.called_at > pg_catalog.now() - interval '10 minutes');
  if v_files >= 30 or v_bytes + v_size > 1073741824 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return pg_catalog.jsonb_build_object('again', false, 'folder', v_folder,
    'log_id', private.app_mcp_write_note(v_ws, p_tool, 'document', null, null, 'attach', null, null, null, null));
end
$$;
revoke all on function private.app_mcp_w_library_add(text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_library_add(text, jsonb) to authenticated;

-- 자료 저장(서버 키 전용 — basket-files가 파일을 올린 뒤에만 부른다). 위임 열쇠로는 못 부르므로 아무 Drive id나 자료로 넣는 길이 없다.
-- 확인 때 남긴 기록 행(10분 안·아직 안 채움)의 작업공간에만, 연결·스위치·기능을 다시 보고, 한 트랜잭션으로 자료 한 줄 + 폴더 + 기록.
create function public.app_mcp_library_commit(p_log_id uuid, p_user_id uuid, p_file jsonb, p_folder_id uuid, p_title text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_c public.app_mcp_clients%rowtype;
  v_ws uuid;
  v_file_id text := p_file ->> 'drive_file_id';
  v_name text := p_file ->> 'file_name';
  v_mime text := p_file ->> 'mime_type';
  v_title text := nullif(pg_catalog.btrim(p_title), '');
  v_size bigint;
  v_bytes bigint;
  v_doc public.app_documents%rowtype;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if p_log_id is null or p_user_id is null or pg_catalog.jsonb_typeof(p_file) is distinct from 'object'
     or exists (select 1 from pg_catalog.jsonb_object_keys(p_file) k where k not in ('drive_file_id', 'file_name', 'mime_type', 'size_bytes', 'source'))
     or coalesce(v_file_id, '') !~ '^[A-Za-z0-9_-]{10,255}$'
     or pg_catalog.char_length(coalesce(v_name, '')) not between 1 and 255 or v_name ~ '[[:cntrl:]/\\]'
     or coalesce(v_mime, '') !~ '^[^/[:space:]]{1,127}/[^/[:space:]]{1,127}$'
     or coalesce(p_file ->> 'source', '') !~ '^(sha256:[0-9a-f]{64}|drive:[A-Za-z0-9_-]{10,255})$'
     or pg_catalog.char_length(coalesce(v_title, '')) > 200 or v_title ~ '[[:cntrl:]]'
     or pg_catalog.jsonb_typeof(p_file -> 'size_bytes') is distinct from 'number' or (p_file ->> 'size_bytes') !~ '^[0-9]{1,10}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_size := (p_file ->> 'size_bytes')::bigint;

  select l.* into v_log from public.app_mcp_write_log l where l.id = p_log_id for update;
  if v_log.id is null or v_log.kind <> 'document' or v_log.action <> 'attach' or v_log.tool not in ('web2_library_add_file', 'web2_library_add_drive_file')
     or v_log.files is not null or v_log.target_id is not null or v_log.undone_at is not null or v_log.called_at < pg_catalog.now() - interval '10 minutes' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_size < 1 or v_size > (case v_log.tool when 'web2_library_add_file' then 8388608 else 104857600 end) then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;
  v_ws := v_log.workspace_id;
  -- 서버 키 호출이라 auth.uid()가 없다: 주인·운영자 기능은 표를 직접 본다(app_mcp_attach_commit과 같음).
  if not exists (select 1 from public.app_workspace_members m where m.workspace_id = v_ws and m.user_id = p_user_id and m.role = 'owner')
     or (select pg_catalog.count(*) from public.app_operator_features f where f.workspace_id = v_ws and f.feature in ('mcp_write', 'full_app')) <> 2 then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select c.* into v_c from public.app_mcp_clients c where c.workspace_id = v_ws and c.client_key = v_log.client_key for update;
  if v_c.workspace_id is null or v_c.kind <> 'general' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if v_c.enabled is not true or (v_c.revoked_before is not null and v_c.revoked_before >= v_log.called_at) then
    raise exception using errcode = 'PT403', message = 'DISCONNECTED';
  end if;
  if v_c.write_on is not true then
    raise exception using errcode = 'PT403', message = 'WRITE_OFF';
  end if;
  select coalesce(pg_catalog.sum(l.file_bytes), 0) into v_bytes from public.app_mcp_write_log l
   where l.workspace_id = v_ws and l.action = 'attach' and l.called_at >= v_day_start and l.id <> v_log.id;
  if v_bytes + v_size > 1073741824 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  if p_folder_id is not null and not exists (select 1 from public.app_library_folders f where f.id = p_folder_id and f.workspace_id = v_ws and f.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'FOLDER_NOT_FOUND';
  end if;

  -- 봇 올리기(app_mcp_w_tgb_library_file_add)와 같은 잠금·같은 모양의 자료 한 줄.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tgb_library_file_add:' || v_ws::text, 0));
  if exists (select 1 from public.app_documents d where d.workspace_id = v_ws and d.file_id = v_file_id) then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  v_name := private.app_tgb_free_name(v_ws, p_folder_id, v_name, '{}'::text[]);
  insert into public.app_documents (workspace_id, title, category, tags, drive_url, file_id, file_name, mime_type, file_size, visibility,
                                    uploaded_by, auto_classified, classification_note, reclassify_needed)
  values (v_ws, coalesce(v_title, v_name), '기타', '{}'::text[], 'https://drive.google.com/file/d/' || v_file_id || '/view', v_file_id, v_name, v_mime, v_size,
          'private', p_user_id, v_title is null, 'AI 연결로 올림', true)
  returning * into v_doc;
  if p_folder_id is not null then
    -- 받는 폴더 트리거가 먼저 넣은 줄이 있으면 폴더만 바꾼다(자료 하나는 폴더 하나).
    update public.app_library_folder_items i set folder_id = p_folder_id where i.document_id = v_doc.id and i.workspace_id = v_ws;
    if not found then
      insert into public.app_library_folder_items (document_id, folder_id, workspace_id) values (v_doc.id, p_folder_id, v_ws);
    end if;
  end if;
  -- 기록에는 이름 없이 id·종류·크기·원본 표시만.
  update public.app_mcp_write_log l
     set target_id = v_doc.id, after_version = coalesce(v_doc.updated_at, v_doc.created_at), file_bytes = v_size,
         files = pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('drive_file_id', v_file_id, 'mime_type', v_mime, 'size_bytes', v_size, 'source', p_file ->> 'source'))
   where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('id', v_doc.id, 'title', v_doc.title, 'file_name', v_doc.file_name, 'version', coalesce(v_doc.updated_at, v_doc.created_at),
    'folder', (select private.app_tgb_lib_path(v_ws, i.folder_id) from public.app_library_folder_items i where i.document_id = v_doc.id));
end
$$;
revoke all on function public.app_mcp_library_commit(uuid, uuid, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.app_mcp_library_commit(uuid, uuid, jsonb, uuid, text) to service_role;

-- 묶음 도구 이름·갈래·되돌리기: 앞 판(20261229090000_cloth_care_mcp) 그대로에 둘·갈래 하나씩만 더한다.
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
               'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file',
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
  elsif p_tool = 'web2_clothes_find' then
    return private.app_mcp_w_clothes_find(p_args);
  elsif p_tool = 'web2_cloth_care_set' then
    return private.app_mcp_w_cloth_care_set(p_args);
  elsif p_tool in ('web2_library_add_file', 'web2_library_add_drive_file') then
    return private.app_mcp_w_library_add(p_tool, p_args);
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

create or replace function public.app_mcp_write_undo_ext(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_vals jsonb;
  v_n integer := 0;
  v_patch jsonb;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select l.* into v_log from public.app_mcp_write_log l
   where l.id = p_log_id and l.action <> 'read' and l.undone_at is null
   for update;
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) or v_log.kind not in ('ledger', 'call', 'family_line', 'cloth', 'document') then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select b.vals into v_vals from public.app_mcp_write_before b where b.log_id = v_log.id;
  if v_log.action in ('edit', 'supersede') and v_vals is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;

  if v_log.kind = 'ledger' and v_log.action = 'create' then
    update public.app_ledger_records r set validity = 'retired'
     where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version and r.validity <> 'superseded';
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'ledger' and v_log.action = 'supersede' then
    update public.app_ledger_records r set validity = v_vals ->> 'validity', superseded_by = null, supersede_reason = null
     where r.id = (v_vals ->> 'old_id')::uuid and r.workspace_id = v_log.workspace_id and r.superseded_by = v_log.target_id
       and r.updated_at = (v_vals ->> 'old_after')::timestamptz;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      update public.app_ledger_records r set validity = 'retired'
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version and r.validity <> 'superseded';
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'call' then
    if (select e.updated_at from public.app_call_edits e where e.call_id = v_log.target_id and e.workspace_id = v_log.workspace_id)
         is not distinct from v_log.after_version then
      select coalesce(pg_catalog.jsonb_object_agg(k, v_vals -> 'vals' -> k) filter (where (v_vals -> 'vals') ? k), '{}'::jsonb)
               || pg_catalog.jsonb_build_object('reset', coalesce(pg_catalog.jsonb_agg(k) filter (where not ((v_vals -> 'vals') ? k)), '[]'::jsonb))
        into v_patch
        from pg_catalog.unnest(array['title', 'counterpart', 'points']) k;
      perform public.app_call_edit(v_log.target_id, coalesce(v_patch, '{}'::jsonb));
      v_n := 1;
    end if;
  elsif v_log.kind = 'family_line' then
    update public.app_family_notes f
       set status = v_vals ->> 'status', decided_at = (v_vals ->> 'decided_at')::timestamptz, updated_at = pg_catalog.clock_timestamp()
     where f.id = v_log.target_id and f.workspace_id = v_log.workspace_id and f.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'cloth' then
    -- 이 쓰기가 바꾼 칸만 전 값으로(전에 비어 있던 칸은 다시 비움). 그사이 옷을 고쳤으면 판이 달라 CHANGED.
    update public.app_notes n
       set props = nullif((coalesce(n.props, '{}'::jsonb) - coalesce((select pg_catalog.array_agg(k) from pg_catalog.jsonb_object_keys(v_vals -> 'props') k), '{}'::text[]))
                          || pg_catalog.jsonb_strip_nulls(v_vals -> 'props'), '{}'::jsonb),
           updated_at = pg_catalog.clock_timestamp()
     where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'note' and n.deleted_at is null
       and n.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'document' and v_log.action in ('create', 'attach') then
    -- 올린 자료를 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채운다 — 되살릴 수 있고 드라이브 파일은 그대로).
    -- 판은 견주지 않는다: 올린 직후 AI 정리가 제목·분류를 채워 판이 늘 바뀌고, 휴지통은 바뀐 내용을 잃지 않는다.
    if not exists (select 1 from public.app_documents d where d.id = v_log.target_id and d.workspace_id = v_log.workspace_id and d.deleted_at is null) then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    delete from public.app_documents d where d.id = v_log.target_id and d.workspace_id = v_log.workspace_id and d.deleted_at is null;
    if not exists (select 1 from public.app_documents d where d.id = v_log.target_id and d.deleted_at is null) then
      v_n := 1;
    end if;
  end if;

  if v_n <> 1 then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  update public.app_mcp_write_log l set undone_at = pg_catalog.now() where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('ok', true, 'kind', v_log.kind, 'id', v_log.target_id);
end
$$;
revoke all on function public.app_mcp_write_undo_ext(uuid) from public, anon, service_role;
grant execute on function public.app_mcp_write_undo_ext(uuid) to authenticated;

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ab11db787524176391c1d48406ecbf46') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'df6b95027ed7401890cd83fc9809d480') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '0528d0451702b3ccdec96a2a6a0d53b8') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_library_add(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and p.prosrc like '%private.app_mcp_write_gate(p_tool)%' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_library_commit(uuid,uuid,jsonb,uuid,text)') and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 1)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 112 and pg_get_constraintdef(c.oid) like '%''web2_library_add_drive_file''%') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_library%') = 1)) then
    raise exception 'MCP_LIBRARY_ADD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270110000000', 'mcp_library_add', array['MCP library upload: two bundle tools behind the existing write entry public.app_mcp_write (no new REST entry for callers, no pre-request list change). private.app_mcp_w_library_add (invoker) checks gate, feature full_app, folder, repeat upload and the shared daily attach caps and leaves one log row; public.app_mcp_library_commit (definer, service_role only) creates one private app_documents row for that log row. Undo kind document sends the row to trash. Tool name check 54 to 56. No table, column, policy, RLS, table grant, gate or anon/PUBLIC privilege change.']);
commit;
