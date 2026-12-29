begin;
-- AI 연결로 사업 보고 올리기 + 조직 기록 글자 한도 2만 자(2026-12-29 사용자 결정, 요청 #5413, 설계 docs/design/record-inlets.md).
--
-- 무엇:
--   1) 도구 이름 하나(web2_report_add): 사업·날짜·제목·내용으로 사업 보고 한 건. 저장은 봇 `보고`와 같은 몸통(private.app_mcp_w_report_body) 하나 — 앱의 새 보고와 같은 칸·같은 값.
--      새 함수 private.app_mcp_w_report_new(INVOKER)가 모자란 칸·사업 이름·비슷한 회의 이름을 확인한다. 애매하면 만들지 않고 답만 한다(기록 줄도 없음).
--   2) public.app_mcp_write — 위 도구 갈래, 조직 기록 더하기·고치기 글 4,000 → 20,000자(앱과 같음), 그 셋의 입력 묶음 상한 90,000바이트. 앞 판은 20270116000000의 본문.
--   3) public.app_mcp_write_undo — 만든 사업 보고 되돌리기(휴지통, 그 뒤 고쳤으면 CHANGED). 앞 판은 20270110001000의 본문.
--   4) private.app_mcp_write_gate — 도구 이름 하나를 더함(DEFINER·검사·상한 그대로). 앞 판은 20270106001000의 본문.
--   5) private.app_mcp_w_report_body — 새 보고 갈래가 종류(kind)·사업(area_id)을 받음. 주지 않으면 지금과 같다(봇 도구는 이 칸을 못 보낸다). 앞 판은 20261226050000의 본문.
--   6) 쓰기 기록의 도구 이름 검사에 이름을 더함. 식사·식물 올리기(20270115000000)의 두 이름도 함께 담아 그 파일이 먼저 적용됐든 아니든 줄지 않게 한다.
-- 바꾸지 않는 것: 표·칸·정책·RLS·표 권한·행, 위임 열쇠·쓰기 스위치·주인만·1분 상한. 봇이 쓸 도구 목록에는 넣지 않는다(봇은 `보고`를 쓴다).
-- 차례: 식사·식물 올리기(20270115000000)를 쓸 것이면 그 파일을 먼저 적용한다(그 파일은 도구 이름 수가 앞 판과 같을 때만 적용된다). Edge와는 앞뒤 상관없음.
-- 짝: docs/20270117000000_mcp_report_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270117000000')
     or not ((select count(*) from supabase_migrations.schema_migrations where version = '20270116000000' and name = 'no_one_line') = 1)
     or not ((select count(*) from (values ('public.app_mcp_write(text,jsonb)', '492af8e5f2f1d460be91810712d01f42', false), ('public.app_mcp_write_undo(uuid)', '00afa3db5a3ebc23c022ae29d9c12c67', false), ('private.app_mcp_write_gate(text)', '3a70cd726389af0c383ead4fcc219cce', true), ('private.app_mcp_w_report_body(uuid,text,jsonb)', '1f2ee41bf9697a6a81fbfdff03d98486', false)) v(f, h, d) join pg_proc p on p.oid = to_regprocedure(v.f) where p.prosecdef = v.d and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) = 4)
     or not (to_regprocedure('private.app_mcp_w_report_new(uuid,text,jsonb)') is null)
     or not ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) in (112, 116, 118)) = 1)
     or not ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) like '%''report''%') = 1)
     or not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_report_add%') = 1) then
    raise exception 'MCP_REPORT_ADD_PREREQUISITE_CHANGED: schema differs; stop';
  end if;
end
$$;

alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'web2_meal_add', 'web2_plant_record_add', 'web2_report_add', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));

create or replace function public.app_mcp_write(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_allowed text[];
  v_ws uuid;
  v_locks jsonb;
  v_kind text;
  v_id uuid;
  v_day date;
  v_base timestamptz;
  v_title text;
  v_body text;
  v_folder text;
  v_folder_id uuid;
  v_n integer;
  v_page integer;
  v_note public.app_notes%rowtype;
  v_org_id uuid;
  v_org_name text;
  v_space_name text;
  v_old text;
  v_old_doc jsonb;
  v_old_one text;
  v_old_created timestamptz;
  v_old_updated timestamptz;
  v_rec_day date;
  v_after timestamptz;
  v_before jsonb;
  v_meta jsonb;
begin
  -- MCL1: 입력 묶음 크기는 노트 두 도구만 410000바이트(본문 10만 글자 × UTF-8 최대 4바이트 + 제목·폴더·판), 나머지는 60000 그대로.
  if pg_catalog.jsonb_typeof(v_args) <> 'object'
     or pg_catalog.octet_length(v_args::text) > (case when p_tool in ('web2_note_create', 'web2_note_edit') then 410000
         when p_tool in ('web2_org_record_add', 'web2_org_record_edit', 'web2_report_add') then 90000 else 60000 end) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- MCX 열기: 묶음 도구(원장·통화·가족 줄)는 묶음 갈래로. 그 함수가 칸 검사·문지기·기록을 한다.
  if p_tool = any (private.app_mcp_write_ext_tools()) then
    return private.app_mcp_write_ext(p_tool, v_args);
  end if;
  v_allowed := case p_tool
    when 'web2_record_get' then array['kind', 'id', 'day', 'page', 'ledger_id']
    when 'web2_note_create' then array['title', 'body', 'folder']
    when 'web2_note_edit' then array['note_id', 'base_version', 'title', 'body', 'folder']
    when 'web2_update_create' then array['body', 'day']
    when 'web2_update_edit' then array['item_id', 'base_version', 'body']
    when 'web2_trash' then array['kind', 'id', 'base_version']
    when 'web2_work_line_add' then array['day', 'line']
    when 'web2_org_record_add' then array['organization', 'text', 'day']
    when 'web2_org_record_edit' then array['record_id', 'base_version', 'text']
    when 'web2_business_record_edit' then array['record_id', 'base_version', 'body']
    when 'web2_report_add' then array['project', 'day', 'title', 'body', 'kind', 'new_title']
  end;
  if v_allowed is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(v_args) k where k <> all (v_allowed)) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  v_ws := private.app_mcp_write_gate(p_tool);
  v_locks := coalesce(private.app_mcp_note_locks(), '{}'::jsonb);

  -- 고치기 전 읽기 ---------------------------------------------------------------------------
  if p_tool = 'web2_record_get' then
    v_kind := private.app_mcp_w_text(v_args, 'kind', 20, false);
    if v_args ? 'page' and (pg_catalog.jsonb_typeof(v_args -> 'page') <> 'number' or (v_args ->> 'page') !~ '^\d{1,3}$') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_page := coalesce((v_args ->> 'page')::integer, 1);
    if v_page < 1 or v_page > 200 or (v_args ? 'ledger_id' and v_kind is distinct from 'ledger') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    -- MCX 열기: 원장(ledger_id)·통화·가족 줄의 고치기 전 읽기.
    if v_kind in ('ledger', 'call', 'family_line') then
      return private.app_mcp_w_record_get_more(v_ws, v_kind, v_args, v_page);
    end if;
    if v_kind in ('note', 'update') then
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
      select n.* into v_note from public.app_notes n
       where n.id = v_id and n.workspace_id = v_ws and n.deleted_at is null
         and n.kind = case v_kind when 'note' then 'note' else 'basket' end;
      if v_note.id is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, v_locks) then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'read', null, null, pg_catalog.char_length(v_note.raw_text), v_note.updated_at);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'type', v_kind, 'id', v_note.id, 'title', v_note.title,
        'folder', nullif(pg_catalog.btrim(coalesce(v_note.metadata ->> 'folder', '')), ''),
        'folder_id', case when v_note.metadata ->> 'folder_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_note.metadata ->> 'folder_id' end,
        'has_format', v_note.doc is not null, 'version', v_note.updated_at,
        'body', private.app_mcp_page(v_note.raw_text, v_page),
        -- IMG1: 첨부 목록(이름·종류·Drive 파일 ID만, 쪽마다 50개) — 본문 그림 `![설명](drive:<ID>)`에 쓴다.
        'attachments_total', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then v_note.attachments else '[]'::jsonb end)),
        'attachments', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'file_name', pg_catalog.left(x.a ->> 'file_name', 200), 'mime_type', pg_catalog.left(x.a ->> 'mime_type', 100), 'drive_file_id', x.a ->> 'drive_file_id')) order by x.n), '[]'::jsonb)
          from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then v_note.attachments else '[]'::jsonb end) with ordinality x(a, n)
         where x.n > (v_page - 1) * 50 and x.n <= v_page * 50))));
    elsif v_kind = 'work' then
      -- 그날 '오늘 한 일' = 그날 일기 글의 빈 줄이 아닌 줄(app/day-lines-model.mjs dayLines와 같음).
      v_day := private.app_mcp_w_day(v_args);
      if v_day is null or v_args ? 'id' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      if private.app_mcp_w_diary_locked() then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      select n.* into v_note from public.app_notes n
       where n.workspace_id = v_ws and n.kind = 'diary' and n.journal_day = v_day and n.deleted_at is null;
      perform private.app_mcp_write_note(v_ws, p_tool, 'work', v_note.id, v_day, 'read', null, null, coalesce(pg_catalog.char_length(v_note.raw_text), 0), v_note.updated_at);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', case when v_note.id is null then '[]'::jsonb else pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('type', 'work', 'id', v_note.id, 'day', v_day, 'version', v_note.updated_at,
          'lines', pg_catalog.to_jsonb(private.app_mcp_w_day_lines(v_note.raw_text)))) end);
    elsif v_kind = 'org_record' then
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
      select u.raw_text, coalesce(u.updated_at, u.created_at), o.name, (u.occurred_at at time zone 'Asia/Seoul')::date
        into v_old, v_old_updated, v_org_name, v_rec_day
        from public.app_suborganization_updates u
        join public.app_suborganizations o on o.id = u.organization_id
       where u.id = v_id and o.workspace_id = v_ws and o.deleted_at is null;
      if v_old_updated is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, 'org_record', v_id, null, 'read', null, null, pg_catalog.char_length(v_old), v_old_updated);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'type', 'org_record', 'id', v_id, 'organization', v_org_name, 'date', v_rec_day, 'version', v_old_updated,
        'text', private.app_mcp_page(v_old, v_page))));
    elsif v_kind = 'business_record' then
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
      select r.body, r.updated_at, s.name, r.day into v_old, v_old_updated, v_space_name, v_rec_day
        from public.app_business_records r
        join public.app_spaces s on s.id = r.space_id and s.workspace_id = v_ws and s.deleted_at is null
       where r.id = v_id and r.workspace_id = v_ws;
      if v_old_updated is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, 'business_record', v_id, null, 'read', null, null, pg_catalog.char_length(v_old), v_old_updated);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'type', 'business_record', 'id', v_id, 'project', v_space_name, 'date', v_rec_day, 'version', v_old_updated, 'text', v_old)));
    end if;
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  -- 노트 만들기 -------------------------------------------------------------------------------
  if p_tool = 'web2_note_create' then
    v_title := private.app_mcp_w_text(v_args, 'title', 200, false);
    -- MCL1(사용자 결정 2026-12-10): 노트 본문은 앱 노트 상한(app_notes_raw_text_check kind 'note' ≤ 100000)과 같은 10만 자.
    v_body := coalesce(private.app_mcp_w_text(v_args, 'body', 100000, true), '');
    v_folder := private.app_mcp_w_text(v_args, 'folder', 50, false);
    if v_title is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_meta := '{"markdown": true}'::jsonb;
    if v_folder is not null then
      -- WN-5: 폴더 id(이 작업공간 폴더)면 정확히 그 폴더, 아니면 지금처럼 이름(겹치면 AMBIGUOUS). 남의 폴더 id는 이름 찾기로 넘어가 NOT_FOUND.
      v_n := 0;
      if v_folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and f.id = pg_catalog.lower(v_folder)::uuid;
      end if;
      if v_n = 0 then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and pg_catalog.lower(f.name) = pg_catalog.lower(v_folder);
      end if;
      if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
      if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
      if coalesce(v_locks -> 'covered', '[]'::jsonb) ? v_folder_id::text then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      select v_meta || pg_catalog.jsonb_build_object('folder_id', f.id, 'folder', f.name) into v_meta from public.app_note_folders f where f.id = v_folder_id;
    end if;
    insert into public.app_notes(workspace_id, kind, title, raw_text, metadata)
    values (v_ws, 'note', v_title, v_body, v_meta)
    returning id, updated_at into v_id, v_after;
    perform private.app_mcp_write_note(v_ws, p_tool, 'note', v_id, null, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'note', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  -- 노트·업데이트 고치기, 휴지통 ------------------------------------------------------------------
  if p_tool in ('web2_note_edit', 'web2_update_edit', 'web2_trash') then
    if p_tool = 'web2_trash' then
      v_kind := private.app_mcp_w_text(v_args, 'kind', 20, false);
      if v_kind is null or v_kind not in ('note', 'update') then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
    elsif p_tool = 'web2_note_edit' then
      v_kind := 'note';
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'note_id', 36, false));
    else
      v_kind := 'update';
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'item_id', 36, false));
    end if;
    v_base := private.app_mcp_w_version(v_args);
    select n.* into v_note from public.app_notes n
     where n.id = v_id and n.workspace_id = v_ws and n.deleted_at is null
       and n.kind = case v_kind when 'note' then 'note' else 'basket' end
     for update;
    if v_note.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, v_locks) then
      raise exception using errcode = 'PT403', message = 'LOCKED';
    end if;
    if v_note.updated_at <> v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;

    if p_tool = 'web2_trash' then
      -- 휴지통 트리거(BEFORE DELETE)가 deleted_at만 채우고 행은 남긴다. 완전 삭제는 없다.
      delete from public.app_notes n where n.id = v_id and n.workspace_id = v_ws and n.updated_at = v_base;
      if exists (select 1 from public.app_notes n where n.id = v_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'trash', null,
        pg_catalog.char_length(v_note.raw_text), pg_catalog.char_length(v_note.raw_text), v_note.updated_at);
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'action', 'trash'));
    end if;

    v_title := case when p_tool = 'web2_note_edit' then private.app_mcp_w_text(v_args, 'title', 200, false) end;
    -- MCL1: 노트 고치기만 10만 자, 업데이트 고치기는 2만 자 그대로(app_notes_raw_text_check 바구니 상한).
    v_body := private.app_mcp_w_text(v_args, 'body', case when v_kind = 'note' then 100000 else 20000 end, true);
    v_folder := case when p_tool = 'web2_note_edit' then private.app_mcp_w_text(v_args, 'folder', 50, false) end;
    if v_args ? 'body' and v_body is null and v_kind = 'note' then
      v_body := '';
    end if;
    if v_title is null and v_body is null and v_folder is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_meta := v_note.metadata;
    if v_folder is not null then
      -- WN-5: 폴더 id(이 작업공간 폴더)면 정확히 그 폴더, 아니면 지금처럼 이름(겹치면 AMBIGUOUS). 남의 폴더 id는 이름 찾기로 넘어가 NOT_FOUND.
      v_n := 0;
      if v_folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and f.id = pg_catalog.lower(v_folder)::uuid;
      end if;
      if v_n = 0 then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and pg_catalog.lower(f.name) = pg_catalog.lower(v_folder);
      end if;
      if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
      if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
      if coalesce(v_locks -> 'covered', '[]'::jsonb) ? v_folder_id::text then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      select (v_meta - 'folder_id' - 'folder') || pg_catalog.jsonb_build_object('folder_id', f.id, 'folder', f.name) into v_meta
        from public.app_note_folders f where f.id = v_folder_id;
    end if;
    v_before := pg_catalog.jsonb_build_object('title', v_note.title, 'raw_text', v_note.raw_text, 'doc', v_note.doc,
      'folder_id', v_note.metadata -> 'folder_id', 'folder', v_note.metadata -> 'folder');
    -- 본문을 바꾸면 편집기 서식(doc)은 비운다(옛 서식은 되돌리기 자료에 남음).
    update public.app_notes n
       set title = case when v_kind = 'note' then coalesce(v_title, n.title) else n.title end,
           raw_text = coalesce(v_body, n.raw_text),
           doc = case when v_body is not null then null else n.doc end,
           metadata = v_meta,
           updated_at = pg_catalog.clock_timestamp()
     where n.id = v_id and n.workspace_id = v_ws and n.updated_at = v_base
     returning n.updated_at into v_after;
    if v_after is null then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'edit', v_before,
      pg_catalog.char_length(v_note.raw_text), pg_catalog.char_length(coalesce(v_body, v_note.raw_text)), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'version', v_after, 'action', 'edit'));
  end if;

  -- 업데이트 만들기 ----------------------------------------------------------------------------
  if p_tool = 'web2_update_create' then
    v_body := private.app_mcp_w_text(v_args, 'body', 20000, true);
    v_day := private.app_mcp_w_day(v_args);
    if v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    insert into public.app_notes(workspace_id, kind, raw_text, occurred_at)
    values (v_ws, 'basket', v_body,
            case when v_day is null then pg_catalog.now() else (v_day::timestamp + interval '12 hours') at time zone 'Asia/Seoul' end)
    returning id, updated_at into v_id, v_after;
    perform private.app_mcp_write_note(v_ws, p_tool, 'update', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'update', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  -- 오늘 한 일 한 줄: 그날 일기 글 끝에 더한다(홈 '오늘 한 일'과 같은 저장 모양, 도우미 한 곳) ------------------------
  if p_tool = 'web2_work_line_add' then
    return private.app_mcp_w_day_line_add(v_ws, p_tool, v_args);
  end if;

  -- 사업 보고 한 건(20270117000000): 앱의 새 보고와 같은 모양. 모자라거나 애매하면 만들지 않고 무엇이 모자란지 답한다.
  if p_tool = 'web2_report_add' then
    return private.app_mcp_w_report_new(v_ws, p_tool, v_args);
  end if;

  -- 담당조직 기록 ----------------------------------------------------------------------------
  if p_tool = 'web2_org_record_add' then
    v_title := private.app_mcp_w_text(v_args, 'organization', 50, false);
    v_body := private.app_mcp_w_text(v_args, 'text', 20000, true);
    v_day := private.app_mcp_w_day(v_args);
    if v_title is null or v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.count(*)::integer, (pg_catalog.array_agg(o.id))[1] into v_n, v_org_id
      from public.app_suborganizations o
     where o.workspace_id = v_ws and o.deleted_at is null
       and (o.id::text = pg_catalog.lower(v_title) or pg_catalog.lower(o.name) = pg_catalog.lower(v_title));
    if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
    if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
    v_after := pg_catalog.clock_timestamp();
    insert into public.app_suborganization_updates(organization_id, raw_text, occurred_at, created_by, updated_at)
    values (v_org_id, v_body,
            case when v_day is null then pg_catalog.now() else (v_day::timestamp + interval '12 hours') at time zone 'Asia/Seoul' end,
            (select auth.uid()), v_after)
    returning id into v_id;
    perform private.app_mcp_write_note(v_ws, p_tool, 'org_record', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'org_record', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  if p_tool = 'web2_org_record_edit' then
    v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'record_id', 36, false));
    v_base := private.app_mcp_w_version(v_args);
    v_body := private.app_mcp_w_text(v_args, 'text', 20000, true);
    if v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select u.raw_text, u.doc, u.one_line, coalesce(u.updated_at, u.created_at)
      into v_old, v_old_doc, v_old_one, v_old_updated
      from public.app_suborganization_updates u
      join public.app_suborganizations o on o.id = u.organization_id
     where u.id = v_id and o.workspace_id = v_ws and o.deleted_at is null
     for update of u;
    if v_old_updated is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_old_updated <> v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    v_after := pg_catalog.clock_timestamp();
    update public.app_suborganization_updates u
       set raw_text = v_body, doc = null, updated_at = v_after
     where u.id = v_id and coalesce(u.updated_at, u.created_at) = v_base;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, 'org_record', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('raw_text', v_old, 'doc', v_old_doc, 'one_line', v_old_one),
      pg_catalog.char_length(v_old), pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'org_record', 'id', v_id, 'version', v_after, 'action', 'edit'));
  end if;

  -- 사업 기록 --------------------------------------------------------------------------------
  -- 새로 더하기(web2_business_record_add)는 없앴다(2026-12-29 사용자 결정, 요청 #5412): 위 목록에 없어 NOT_ALLOWED로 거절한다. 있는 기록 고치기만 남는다.
  if p_tool = 'web2_business_record_edit' then
    v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'record_id', 36, false));
    v_base := private.app_mcp_w_version(v_args);
    v_body := private.app_mcp_w_text(v_args, 'body', 300, false);
    if v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select r.body, r.updated_at into v_old, v_old_updated
      from public.app_business_records r
      join public.app_spaces s on s.id = r.space_id and s.workspace_id = v_ws and s.deleted_at is null
     where r.id = v_id and r.workspace_id = v_ws
     for update of r;
    if v_old_updated is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_old_updated <> v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    update public.app_business_records r set body = v_body
     where r.id = v_id and r.workspace_id = v_ws and r.updated_at = v_base
     returning r.updated_at into v_after;
    if v_after is null then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, 'business_record', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('body', v_old), pg_catalog.char_length(v_old), pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'business_record', 'id', v_id, 'version', v_after, 'action', 'edit'));
  end if;

  raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
end
$$;
revoke all on function public.app_mcp_write(text, jsonb) from public, anon, service_role;
grant execute on function public.app_mcp_write(text, jsonb) to authenticated;

create or replace function public.app_mcp_write_undo(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_vals jsonb;
  v_n integer := 0;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select l.* into v_log from public.app_mcp_write_log l
   where l.id = p_log_id and l.action <> 'read' and l.undone_at is null
   for update;
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- MCP-Claude쓰기 ③: 첨부 행은 글 되돌리기가 아니다(첨부 [삭제] 길 + app_mcp_attach_undone).
  if v_log.action = 'attach' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select b.vals into v_vals from public.app_mcp_write_before b where b.log_id = v_log.id;
  if v_log.action in ('edit', 'append') and v_vals is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;

  if v_log.kind in ('note', 'update') then
    if v_log.action = 'create' then
      -- 만든 노트·업데이트는 휴지통으로(트리거가 deleted_at만 채움).
      delete from public.app_notes n
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.updated_at = v_log.after_version;
      if exists (select 1 from public.app_notes n where n.id = v_log.target_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      v_n := 1;
    elsif v_log.action = 'trash' then
      perform public.app_trash_restore('note', v_log.target_id);
      v_n := 1;
    else
      update public.app_notes n
         set title = case when n.kind = 'note' then v_vals ->> 'title' else n.title end,
             raw_text = v_vals ->> 'raw_text',
             doc = case when pg_catalog.jsonb_typeof(v_vals -> 'doc') = 'object' then v_vals -> 'doc' end,
             metadata = case when n.kind = 'note' then
               pg_catalog.jsonb_strip_nulls((n.metadata - 'folder_id' - 'folder')
                 || pg_catalog.jsonb_build_object('folder_id', v_vals -> 'folder_id', 'folder', v_vals -> 'folder'))
               || (n.metadata - 'folder_id' - 'folder')
               else n.metadata end,
             updated_at = pg_catalog.clock_timestamp()
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'work' then
    -- 오늘 한 일 한 줄. 대상은 그날 일기(20270110001000부터) 또는 옛 kind='work' 행(그 전에 적은 기록).
    -- 옛 행은 줄이 이미 일기로 옮겨졌으면(20261213020000) 되돌려도 화면의 줄이 그대로라 '바뀜'으로 거절하고, 옮긴 뒤에 더한 줄만 되돌린다.
    if exists (select 1 from public.app_notes n
                where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'work' and n.metadata ? 'merged_to_diary'
                  and not exists (select 1 from public.app_notes d
                                   where d.id::text = n.metadata ->> 'merged_to_diary' and d.workspace_id = n.workspace_id and d.kind = 'diary'
                                     and (d.metadata -> 'day_merge' ->> 'at')::timestamptz < v_log.called_at)) then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    if v_vals -> 'raw_text' is null or pg_catalog.jsonb_typeof(v_vals -> 'raw_text') = 'null' then
      -- 그 줄이 만든 행: 지운다. 그사이 사진이 붙었으면 행은 남기고 글만 비운다.
      delete from public.app_notes n
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind in ('work', 'diary') and n.updated_at = v_log.after_version
         and n.attachments = '[]'::jsonb;
      get diagnostics v_n = row_count;
      if v_n = 0 then
        update public.app_notes n set raw_text = '', doc = null, updated_at = pg_catalog.clock_timestamp()
         where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'diary' and n.updated_at = v_log.after_version;
        get diagnostics v_n = row_count;
      end if;
    else
      update public.app_notes n
         set raw_text = v_vals ->> 'raw_text',
             doc = case when n.kind = 'diary' and pg_catalog.jsonb_typeof(v_vals -> 'doc') = 'object' then v_vals -> 'doc' end,
             updated_at = pg_catalog.clock_timestamp()
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind in ('work', 'diary') and n.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'org_record' then
    if v_log.action = 'create' then
      -- TRASH-조직기록 ②(20261208200000): 만든 조직 기록은 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채움 — 노트·업데이트와 같은 길).
      -- 가로챈 삭제는 0줄로 세어지므로, 지우기 전에 그 판의 기록이 보이는지 세고, 지운 뒤에도 보이면 바뀐 것으로 본다.
      select pg_catalog.count(*)::integer into v_n from public.app_suborganization_updates u
       where u.id = v_log.target_id and u.updated_at = v_log.after_version;
      delete from public.app_suborganization_updates u
       where u.id = v_log.target_id and u.updated_at = v_log.after_version;
      if exists (select 1 from public.app_suborganization_updates u where u.id = v_log.target_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    else
      update public.app_suborganization_updates u
         set raw_text = v_vals ->> 'raw_text',
             doc = case when pg_catalog.jsonb_typeof(v_vals -> 'doc') = 'object' then v_vals -> 'doc' end,
             one_line = v_vals ->> 'one_line',
             updated_at = pg_catalog.clock_timestamp()
       where u.id = v_log.target_id and u.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'business_record' then
    if v_log.action = 'create' then
      -- TRASH-사업기록 ②(20261212003000): 만든 사업 기록 줄은 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채움 — 조직 기록과 같은 길).
      -- 가로챈 삭제는 0줄로 세어지므로, 지우기 전에 그 판의 줄이 보이는지 세고, 지운 뒤에도 보이면 바뀐 것으로 본다.
      select pg_catalog.count(*)::integer into v_n from public.app_business_records r
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version;
      delete from public.app_business_records r
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version;
      if exists (select 1 from public.app_business_records r where r.id = v_log.target_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    else
      update public.app_business_records r set body = v_vals ->> 'body'
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'report' and v_log.action = 'create' then
    -- 만든 사업 보고는 휴지통으로(앱 [삭제]와 같은 삭제 가로채기 트리거). 그 뒤 고쳤으면(판이 다르면) 손대지 않는다.
    select pg_catalog.count(*)::integer into v_n from public.app_meetings m
     where m.id = v_log.target_id and m.workspace_id = v_log.workspace_id and m.deleted_at is null and m.updated_at = v_log.after_version;
    delete from public.app_meetings m
     where m.id = v_log.target_id and m.workspace_id = v_log.workspace_id and m.updated_at = v_log.after_version;
    if exists (select 1 from public.app_meetings m where m.id = v_log.target_id and m.deleted_at is null) then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
  end if;

  if v_n <> 1 then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  update public.app_mcp_write_log l set undone_at = pg_catalog.now() where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('ok', true, 'kind', v_log.kind, 'id', v_log.target_id);
end
$$;
revoke all on function public.app_mcp_write_undo(uuid) from public, anon, service_role;
grant execute on function public.app_mcp_write_undo(uuid) to authenticated;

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
      'web2_attach_file', 'web2_attach_drive_file', 'web2_report_add') and not (p_tool = any (private.app_mcp_write_ext_tools()))) then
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
  -- 텔레그램 받는 사람 찾기·주소록 확인은 아무것도 고치지 않으므로 읽기 상한으로 센다(읽기 기록 한 줄, 다른 읽기와 함께 셈).
  -- 위 검사(위임 열쇠·연결 줄·쓰기 스위치·기능 키)는 다른 쓰기 도구와 똑같이 이미 지났다.
  if p_tool in ('web2_tg_recipients_find', 'web2_tg_contacts_resolve') then
    return private.app_mcp_gate(p_tool);
  end if;
  v_ws := (v_c ->> 'workspace_id')::uuid;
  v_key := v_c ->> 'client_key';
  -- 상한(이 연결만 센다): 1분 10번. 하루 100번은 일반 연결에는 없다(2026-12-28 사용자 결정) — 봇 연결만 그대로.
  if (select pg_catalog.count(*) from public.app_mcp_write_log l
       where l.workspace_id = v_ws and l.client_key = v_key and l.called_at > pg_catalog.now() - interval '1 minute'
         and l.tool not in ('web2_tg_recipients_find', 'web2_tg_contacts_resolve')) >= 10
     or (v_c ->> 'kind' is distinct from 'general') and (select pg_catalog.count(*) from public.app_mcp_write_log l
       where l.workspace_id = v_ws and l.client_key = v_key and l.called_at >= v_day_start
         and l.tool not in ('web2_tg_recipients_find', 'web2_tg_contacts_resolve')) >= 100 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return v_ws;
end
$$;
revoke all on function private.app_mcp_write_gate(text) from public, anon, service_role;
grant execute on function private.app_mcp_write_gate(text) to authenticated;

create or replace function private.app_mcp_w_report_body(p_ws uuid, p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_op text;
  v_as text;
  v_what text;
  v_name text;
  v_key text;
  v_kind text;
  v_area uuid;
  v_body text;
  v_day date;
  v_msg bigint;
  v_sorts jsonb;
  v_exact text;
  v_similar jsonb;
  v_id uuid;
  v_base timestamptz;
  v_after timestamptz;
  v_row public.app_meetings%rowtype;
  v_q text;
  v_ids uuid[];
  v_target uuid;
  v_list jsonb;
  v_r jsonb;
begin
  if p_ws is null or (select auth.uid()) is null or not private.app_is_workspace_owner(p_ws) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_op := coalesce(private.app_mcp_w_pick(p_args, 'op', array['add', 'list', 'choices', 'area', 'org']), 'add');

  -- 최근 보고 10건(읽기만) --------------------------------------------------------------------
  if v_op = 'list' then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', k.id, 'version', k.updated_at,
        'name', pg_catalog.left(coalesce(nullif(k.series_name, ''), k.title, ''), 100),
        'title', pg_catalog.left(coalesce(k.title, ''), 100),
        'round_no', k.round_no, 'kind', k.activity_kind,
        'day', (k.meeting_at at time zone 'Asia/Seoul')::date,
        'area', pg_catalog.left(k.area_name, 100),
        'text', pg_catalog.left(coalesce(k.transcript_text, ''), 120))
        order by k.meeting_at desc nulls last, k.created_at desc, k.id), '[]'::jsonb) into v_list
      from (select m.id, m.updated_at, m.series_name, m.title, m.round_no, m.activity_kind, m.meeting_at, m.created_at, m.transcript_text,
                   s.name as area_name
              from public.app_meetings m
              left join public.app_spaces s on s.id = m.business_area_id and s.workspace_id = p_ws
             where m.workspace_id = p_ws and m.deleted_at is null
             order by m.meeting_at desc nulls last, m.created_at desc, m.id limit 10) k;
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'action', 'list', 'reports', v_list));
  end if;

  -- 단추에 보일 사업영역(맨 위)·담당조직 이름(읽기만) -------------------------------------------
  if v_op = 'choices' then
    v_what := private.app_mcp_w_pick(p_args, 'what', array['area', 'org']);
    if v_what is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if v_what = 'area' then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', pg_catalog.left(k.name, 100)) order by k.name, k.id), '[]'::jsonb)
        into v_list
        from (select s.id, s.name from public.app_spaces s
               where s.workspace_id = p_ws and s.deleted_at is null and s.parent_id is null and s.status is distinct from 'archived'
                 and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
               order by s.name, s.id limit 24) k;
    else
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', pg_catalog.left(k.name, 100)) order by k.name, k.id), '[]'::jsonb)
        into v_list
        from (select o.id, o.name from public.app_suborganizations o
               where o.workspace_id = p_ws and o.deleted_at is null
               order by o.name, o.id limit 24) k;
    end if;
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'action', 'choices', 'what', v_what, 'choices', v_list));
  end if;

  -- 새 보고 한 건 ------------------------------------------------------------------------------
  if v_op = 'add' then
    v_name := private.app_mcp_w_text(p_args, 'name', 100, false);
    v_as := coalesce(private.app_mcp_w_pick(p_args, 'as', array['match', 'existing', 'new']), 'match');
    v_day := coalesce(private.app_mcp_w_day(p_args), (pg_catalog.now() at time zone 'Asia/Seoul')::date);
    -- 종류·사업(20270117000000): 부르는 쪽(private.app_mcp_w_report_new)이 확인해 넘긴 값만. 봇 도구는 이 두 칸을 받지 않는다(칸 이름 검사).
    v_kind := coalesce(private.app_mcp_w_pick(p_args, 'kind', array['meeting', 'policy', 'negotiation', 'press', 'assembly', 'struggle', 'education', 'other']), 'meeting');
    v_area := case when p_args ? 'area_id' then private.app_mcp_uuid(p_args ->> 'area_id') end;
    -- 메시지 번호(있으면): 양의 정수. 같은 번호로는 한 번만 만든다.
    if p_args ? 'msg' then
      if pg_catalog.jsonb_typeof(p_args -> 'msg') <> 'number' or (p_args ->> 'msg') !~ '^[1-9][0-9]{0,15}$' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_msg := (p_args ->> 'msg')::bigint;
    end if;
    -- 본문: 줄바꿈·글머리·빈 줄·들여쓰기 그대로. 맨 앞 빈 줄과 맨 끝 빈칸만 뗀다.
    if not (p_args ? 'body') or pg_catalog.jsonb_typeof(p_args -> 'body') <> 'string' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_body := pg_catalog.replace(p_args ->> 'body', pg_catalog.chr(13) || pg_catalog.chr(10), pg_catalog.chr(10));
    v_body := pg_catalog.regexp_replace(pg_catalog.regexp_replace(v_body, '^([ \t]*\n)+', ''), '[ \t\n]+$', '');
    v_key := pg_catalog.lower(pg_catalog.regexp_replace(coalesce(v_name, ''), '\s+', '', 'g'));
    if v_name is null or v_key = '' or v_body = '' or pg_catalog.char_length(v_body) > 20000 or v_body ~ '[\x01-\x08\x0b-\x1f\x7f]' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;

    select p.meeting_name_sorts into v_sorts from public.app_profiles p where p.user_id = (select auth.uid());
    if v_sorts is null or pg_catalog.jsonb_typeof(v_sorts) <> 'object' then
      v_sorts := '{}'::jsonb;
    end if;
    -- 아는 회의 이름: 내 [회의] 칸 보고의 회의 이름(없으면 제목) + 미리 넣은 회의. 열쇠가 같은 것 중 가장 최근에 쓴 철자.
    with known as (
      select pg_catalog.btrim(coalesce(nullif(m.series_name, ''), m.title, ''), E' \t\n\r') as name, m.meeting_at as at
        from public.app_meetings m
       where m.workspace_id = p_ws and m.deleted_at is null and coalesce(nullif(m.activity_kind, ''), 'meeting') = 'meeting'
      union all
      select pg_catalog.btrim(x.v, E' \t\n\r'), null::timestamptz
        from pg_catalog.jsonb_array_elements_text(
          case when pg_catalog.jsonb_typeof(v_sorts -> 'presets') = 'array' then v_sorts -> 'presets' else '[]'::jsonb end) x(v)
    ), keyed as (
      select distinct on (k.key) k.key, k.name, k.at
        from (select pg_catalog.lower(pg_catalog.regexp_replace(n.name, '\s+', '', 'g')) as key, n.name, n.at from known n where n.name <> '') k
       order by k.key, k.at desc nulls last, k.name
    )
    select (select y.name from keyed y where y.key = v_key),
           (select coalesce(pg_catalog.jsonb_agg(z.name order by z.at desc nulls last, z.name), '[]'::jsonb)
              from (select y.name, y.at from keyed y
                     where y.key <> v_key and pg_catalog.char_length(y.key) >= 2
                       and not (coalesce(v_sorts -> 'names', '{}'::jsonb) ? y.key)
                       and (pg_catalog.strpos(y.key, v_key) > 0 or pg_catalog.strpos(v_key, y.key) > 0)
                     order by y.at desc nulls last, y.name limit 6) z)
      into v_exact, v_similar;

    if v_as = 'existing' and v_exact is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_exact is not null and (v_as <> 'match' or coalesce(v_sorts -> 'names' ->> v_key, '') <> 'del') then
      v_name := v_exact;
    elsif v_as <> 'new' then
      -- 맞는 이름이 없다: 만들지 않고 되묻게 한다(쓰기·기록 없음).
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', false, 'kind', 'report', 'need', 'name', 'name', v_name, 'similar', coalesce(v_similar, '[]'::jsonb)));
    end if;

    -- 메시지 번호가 있으면 보고 id를 (작업공간, 메시지 번호)에서 정한다: 같은 메시지의 두 번째 넣기는 기본 열쇠에 걸린다(휴지통에 든 것도 걸림).
    v_id := case when v_msg is null then pg_catalog.gen_random_uuid()
                 else pg_catalog.md5('tgb_report_add:' || p_ws::text || ':' || v_msg::text)::uuid end;
    begin
      insert into public.app_meetings(id, workspace_id, activity_kind, project_id, business_area_id, business_area_none, title, series_name, round_no,
        meeting_at, notes, transcript_text, result_status, finalized_at, created_by)
      values (v_id, p_ws, v_kind, null, v_area, false, v_name, v_name, null,
        (v_day::timestamp + time '10:00') at time zone 'Asia/Seoul', '', v_body, 'final', pg_catalog.clock_timestamp(), (select auth.uid()));
    exception when unique_violation then
      if v_msg is null then
        raise;
      end if;
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'action', 'duplicate'));
    end;
    select m.* into v_row from public.app_meetings m where m.id = v_id and m.workspace_id = p_ws;
    if v_row.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    -- 목록에서 지웠던 이름을 다시 쓰면 목록에 돌아온다(앱과 같음). 프로필의 그 열쇠 한 칸만 — 실패해도 보고 저장은 그대로 둔다.
    if coalesce(v_sorts -> 'names' ->> v_key, '') = 'del' then
      begin
        update public.app_profiles p
           set meeting_name_sorts = p.meeting_name_sorts #- array['names', v_key]
         where p.user_id = (select auth.uid()) and p.meeting_name_sorts -> 'names' ->> v_key = 'del';
      exception when others then
        null;
      end;
    end if;
    perform private.app_mcp_write_note(p_ws, p_tool, 'report', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_row.updated_at);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
      'ok', true, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'action', 'create',
      'name', v_row.series_name, 'title', v_row.title, 'round_no', v_row.round_no, 'day', v_day,
      'area', (select pg_catalog.left(s.name, 100) from public.app_spaces s where s.id = v_row.business_area_id and s.workspace_id = p_ws)));
  end if;

  -- 아래는 있는 보고 한 건을 바꾼다: 판 확인 ----------------------------------------------------
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
  v_base := private.app_mcp_w_version(p_args);
  select m.* into v_row from public.app_meetings m
   where m.id = v_id and m.workspace_id = p_ws and m.deleted_at is null
   for update;
  if v_row.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_row.updated_at <> v_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;

  -- 사업영역 달기 ------------------------------------------------------------------------------
  if v_op = 'area' then
    v_q := private.app_mcp_w_text(p_args, 'area', 100, false);
    if v_q is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.array_agg(s.id order by s.name, s.id) into v_ids from public.app_spaces s
     where s.workspace_id = p_ws and s.deleted_at is null and s.parent_id is null and s.status is distinct from 'archived'
       and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
       and (s.id::text = pg_catalog.lower(v_q) or pg_catalog.lower(s.name) = pg_catalog.lower(v_q));
    if v_ids is null then
      select pg_catalog.array_agg(k.id order by k.name, k.id) into v_ids
        from (select s.id, s.name from public.app_spaces s
               where s.workspace_id = p_ws and s.deleted_at is null and s.parent_id is null and s.status is distinct from 'archived'
                 and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
                 and pg_catalog.strpos(pg_catalog.lower(s.name), pg_catalog.lower(v_q)) > 0
               order by s.name, s.id limit 6) k;
    end if;
    v_ids := coalesce(v_ids, '{}'::uuid[]);
    if pg_catalog.cardinality(v_ids) <> 1 then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'name', pg_catalog.left(s.name, 100)) order by s.name, s.id), '[]'::jsonb)
        into v_list from public.app_spaces s where s.id = any (v_ids) and s.workspace_id = p_ws;
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', false, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'need', 'area', 'choices', v_list));
    end if;
    v_target := v_ids[1];
    update public.app_meetings m
       set business_area_id = v_target, business_area_none = false, updated_at = pg_catalog.clock_timestamp()
     where m.id = v_id and m.workspace_id = p_ws and m.updated_at = v_base;
    select m.updated_at into v_after from public.app_meetings m where m.id = v_id and m.workspace_id = p_ws;
    if v_after is null or v_after = v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(p_ws, p_tool, 'report', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('business_area_id', v_row.business_area_id, 'business_area_none', v_row.business_area_none), 0, 0, v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
      'ok', true, 'kind', 'report', 'id', v_id, 'version', v_after, 'action', 'edit', 'what', 'area',
      'name', (select pg_catalog.left(s.name, 100) from public.app_spaces s where s.id = v_target and s.workspace_id = p_ws)));
  end if;

  -- 담당조직 달기 ------------------------------------------------------------------------------
  if v_op = 'org' then
    v_q := private.app_mcp_w_text(p_args, 'organization', 100, false);
    if v_q is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.array_agg(o.id order by o.name, o.id) into v_ids from public.app_suborganizations o
     where o.workspace_id = p_ws and o.deleted_at is null
       and (o.id::text = pg_catalog.lower(v_q) or pg_catalog.lower(o.name) = pg_catalog.lower(v_q));
    if v_ids is null then
      select pg_catalog.array_agg(k.id order by k.name, k.id) into v_ids
        from (select o.id, o.name from public.app_suborganizations o
               where o.workspace_id = p_ws and o.deleted_at is null
                 and pg_catalog.strpos(pg_catalog.lower(o.name), pg_catalog.lower(v_q)) > 0
               order by o.name, o.id limit 6) k;
    end if;
    v_ids := coalesce(v_ids, '{}'::uuid[]);
    if pg_catalog.cardinality(v_ids) <> 1 then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o.id, 'name', pg_catalog.left(o.name, 100)) order by o.name, o.id), '[]'::jsonb)
        into v_list from public.app_suborganizations o where o.id = any (v_ids) and o.workspace_id = p_ws;
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', false, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'need', 'org', 'choices', v_list));
    end if;
    v_target := v_ids[1];
    -- 지금 연결을 그대로 두고 이 조직만 더한다(연결 저장 함수는 '목록 그대로 맞추기'라 지금 연결을 함께 보낸다. 첫 프로젝트 칸이 바뀌지 않게 그 프로젝트를 앞에).
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'kind', case when l.organization_id is not null then 'organization' else 'project' end,
        'target_id', coalesce(l.organization_id, l.project_id))
        order by (l.project_id is not null and l.project_id = v_row.project_id) desc, l.id), '[]'::jsonb) into v_list
      from public.app_record_links l
     where l.source_meeting_id = v_id and l.workspace_id = p_ws and (l.organization_id is not null or l.project_id is not null);
    if exists (select 1 from pg_catalog.jsonb_array_elements(v_list) e where e ->> 'kind' = 'organization' and e ->> 'target_id' = v_target::text) then
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', true, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'action', 'none', 'what', 'org',
        'name', (select pg_catalog.left(o.name, 100) from public.app_suborganizations o where o.id = v_target and o.workspace_id = p_ws)));
    end if;
    if pg_catalog.jsonb_array_length(v_list) >= 20 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_r := public.app_meeting_set_links(v_id, v_base,
      v_list || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind', 'organization', 'target_id', v_target)));
    if coalesce(v_r ->> 'ok', '') <> 'true' then
      if v_r ->> 'error' = 'MEETING_CHANGED' then
        raise exception using errcode = '40001', message = 'CHANGED';
      elsif v_r ->> 'error' in ('MEETING_MISSING', 'TARGET_MISSING') then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    select m.updated_at into v_after from public.app_meetings m where m.id = v_id and m.workspace_id = p_ws;
    perform private.app_mcp_write_note(p_ws, p_tool, 'report', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('links', v_list), 0, 0, v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
      'ok', true, 'kind', 'report', 'id', v_id, 'version', v_after, 'action', 'edit', 'what', 'org',
      'name', (select pg_catalog.left(o.name, 100) from public.app_suborganizations o where o.id = v_target and o.workspace_id = p_ws)));
  end if;

  raise exception using errcode = '22023', message = 'BAD_INPUT';
end
$$;
revoke all on function private.app_mcp_w_report_body(uuid, text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_report_body(uuid, text, jsonb) to authenticated;

create function private.app_mcp_w_report_new(p_ws uuid, p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_project text := private.app_mcp_w_text(p_args, 'project', 100, false);
  v_day date := private.app_mcp_w_day(p_args);
  v_title text := private.app_mcp_w_text(p_args, 'title', 100, false);
  v_body text := private.app_mcp_w_text(p_args, 'body', 20000, true);
  v_new boolean := false;
  v_missing text[] := '{}'::text[];
  v_ids uuid[];
  v_list jsonb;
  v_pass jsonb;
  v_r jsonb;
  v_old public.app_meetings%rowtype;
begin
  if p_args ? 'new_title' then
    if pg_catalog.jsonb_typeof(p_args -> 'new_title') <> 'boolean' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_new := (p_args ->> 'new_title')::boolean;
  end if;
  -- 모자란 칸: 짐작해 채우지 않고 무엇이 모자란지 답한다(쓰기·기록 없음).
  if v_project is null then v_missing := v_missing || 'project'::text; end if;
  if v_day is null then v_missing := v_missing || 'day'::text; end if;
  if v_title is null then v_missing := v_missing || 'title'::text; end if;
  if v_body is null then v_missing := v_missing || 'body'::text; end if;
  if pg_catalog.cardinality(v_missing) > 0 then
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', false, 'kind', 'report', 'need', 'missing', 'missing', pg_catalog.to_jsonb(v_missing)));
  end if;

  -- 사업: 활성 사업영역(세부 과제 포함) 가운데 이름이나 ID가 꼭 하나 맞을 때만. 아니면 후보만 답한다.
  select pg_catalog.array_agg(s.id order by s.name, s.id) into v_ids from public.app_spaces s
   where s.workspace_id = p_ws and s.deleted_at is null and s.status is distinct from 'archived'
     and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
     and (s.id::text = pg_catalog.lower(v_project) or pg_catalog.lower(pg_catalog.btrim(s.name)) = pg_catalog.lower(v_project));
  if coalesce(pg_catalog.cardinality(v_ids), 0) <> 1 then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', k.name) order by k.name, k.id), '[]'::jsonb) into v_list
      from (select s.id, pg_catalog.left(coalesce(p.name || ' › ', '') || s.name, 200) as name
              from public.app_spaces s
              left join public.app_spaces p on p.id = s.parent_id and p.workspace_id = p_ws
             where s.workspace_id = p_ws and s.deleted_at is null and s.status is distinct from 'archived'
               and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
               and case when v_ids is null then pg_catalog.strpos(pg_catalog.lower(s.name), pg_catalog.lower(v_project)) > 0
                          or pg_catalog.strpos(pg_catalog.lower(v_project), pg_catalog.lower(s.name)) > 0 else s.id = any (v_ids) end
             order by s.name, s.id limit 6) k;
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', false, 'kind', 'report', 'need', 'project', 'choices', v_list));
  end if;

  -- 두 번 보냄: 10분 안에 이 도구가 만든 같은 사업·날짜·제목·글의 보고가 있으면 또 만들지 않는다.
  select m.* into v_old from public.app_meetings m
   where m.workspace_id = p_ws and m.deleted_at is null and m.business_area_id = v_ids[1]
     and (m.meeting_at at time zone 'Asia/Seoul')::date = v_day and pg_catalog.lower(m.series_name) = pg_catalog.lower(v_title)
     and pg_catalog.btrim(m.transcript_text, E' \t\n\r') = pg_catalog.btrim(pg_catalog.replace(v_body, pg_catalog.chr(13), ''), E' \t\n')
     and exists (select 1 from public.app_mcp_write_log l
                  where l.workspace_id = p_ws and l.tool = p_tool and l.target_id = m.id and l.action = 'create' and l.undone_at is null
                    and l.called_at > pg_catalog.now() - interval '10 minutes')
   limit 1;
  if v_old.id is not null then
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'id', v_old.id, 'version', v_old.updated_at,
      'action', 'create', 'already', true, 'title', v_old.title, 'day', v_day));
  end if;

  -- 저장은 봇 `보고`와 같은 몸통 하나. 비슷한 회의 이름이 있으면 어느 이름인지 되묻고, 새 이름이라고 확인받은 때(new_title)만 쓴 이름 그대로.
  v_pass := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('op', 'add', 'name', v_title, 'day', v_day, 'body', v_body, 'kind', p_args -> 'kind', 'area_id', v_ids[1],
    'as', case when v_new or coalesce(p_args ->> 'kind', 'meeting') <> 'meeting' then 'new' else 'match' end));
  v_r := private.app_mcp_w_report_body(p_ws, p_tool, v_pass);
  if v_r #>> '{result,need}' = 'name' then
    if pg_catalog.jsonb_array_length(coalesce(v_r #> '{result,similar}', '[]'::jsonb)) > 0 then
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', false, 'kind', 'report', 'need', 'title', 'similar', v_r #> '{result,similar}'));
    end if;
    v_r := private.app_mcp_w_report_body(p_ws, p_tool, v_pass || pg_catalog.jsonb_build_object('as', 'new'));
  end if;
  return v_r;
end
$$;
revoke all on function private.app_mcp_w_report_new(uuid, text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_report_new(uuid, text, jsonb) to authenticated;

do $$
begin
  if not ((select count(*) from (values ('public.app_mcp_write(text,jsonb)', '6e26de74f9344f6dd940b3237d6938fc', false), ('public.app_mcp_write_undo(uuid)', '31e9757fab6cd09b3d11368da5d5ac6d', false), ('private.app_mcp_write_gate(text)', '3a21fa7a53f1295f2abd239f8d038d3c', true), ('private.app_mcp_w_report_body(uuid,text,jsonb)', '069e6653c6843da703e312eafa1da5b2', false), ('private.app_mcp_w_report_new(uuid,text,jsonb)', '24a040c86bb78ea6c717b779e73e4bf7', false)) v(f, h, d) join pg_proc p on p.oid = to_regprocedure(v.f) where p.prosecdef = v.d and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) = 5)
     or not ((select count(*) from (values ('public.app_mcp_write(text,jsonb)'), ('public.app_mcp_write_undo(uuid)'), ('private.app_mcp_write_gate(text)'), ('private.app_mcp_w_report_body(uuid,text,jsonb)'), ('private.app_mcp_w_report_new(uuid,text,jsonb)')) v(f) join pg_proc p on p.oid = to_regprocedure(v.f) where has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 5)
     or not ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 118) = 1) then
    raise exception 'MCP_REPORT_ADD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270117000000', 'mcp_report_add', array['AI connection business report add (request 5413): new INVOKER helper private.app_mcp_w_report_new behind the existing entry public.app_mcp_write (tool web2_report_add), sharing the one report body with the bot tool; report body accepts kind and area_id from that helper; organization record text limit 4000 to 20000 as in the app; undo sends a created report to the trash; write gate and log tool check accept one more name; no table, column, policy, RLS or privilege change']);
commit;
