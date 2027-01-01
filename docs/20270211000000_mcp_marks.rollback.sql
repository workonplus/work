begin;
-- 20270211000000_mcp_marks의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 먼저 Edge mcp-read를 직전 판으로 되돌린다.
-- 하는 것: 세 함수를 앞 판 원문으로, 새 함수 일곱 삭제, 도구 이름·종류 검사를 앞 목록으로, 기록 1행 삭제.
-- 이 도구의 호출 기록 줄(내용 없음)은 앞 목록이 받지 않으므로 지운다 — 그 줄의 되돌리기 버튼도 함께 사라진다.
-- AI가 단 댓글과 칠한 형광펜은 그대로 둔다(앱에서 보고 고치고 지울 수 있다). 되돌릴 것이 있으면 앱의 AI 연결에서 먼저 되돌린 뒤 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((exists (select 1 from supabase_migrations.schema_migrations where version = '20270211000000' and name = 'mcp_marks'))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'af505a54f26fac0b9ef36a3eaf6c20a0') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'eeeb08992dd0bda32cbeb1ed86f0ffbe') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '54a3e15222b8d8fc9d870ba68c20a987') = 1))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_flat(text)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'a9acb945289df020e4f1fd1d4ad083bc') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_target(uuid,text,uuid,boolean)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '90dd1745beddf8e425557dafeae8759a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_version(uuid,text,uuid,text)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '5a1003d20ca0be9d10da34b651947a8d') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_links(uuid,text,uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '5353a0321c180ea3e61e7208011b0094') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '191d49fa59c8e8b969a3597dfff8e515') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '40b5b487da1f0e44af3f383478917df0') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_undo(uuid,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'fff699f5a5d8f87ea929bcca77d06678') = 1))) then
    raise exception 'MCP_MARKS_ROLLBACK_BLOCKED: migration record or function source differs; stop';
  end if;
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
               'web2_tg_recipients_find', 'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve',
               'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare', 'web2_tg_send_confirm',
               'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file',
               'web2_meal_add', 'web2_plant_record_add', 'web2_photo_upload',
               'web2_meals_get', 'web2_meal_edit', 'web2_meal_trash', 'web2_outfit_add',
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
  elsif p_tool = 'web2_meal_add' then
    return private.app_mcp_w_meal_add(p_args);
  elsif p_tool = 'web2_plant_record_add' then
    return private.app_mcp_w_life_add(p_tool, p_args);
  elsif p_tool = 'web2_meals_get' then
    return private.app_mcp_w_meals_get(p_args);
  elsif p_tool = 'web2_meal_edit' then
    return private.app_mcp_w_meal_edit(p_args);
  elsif p_tool = 'web2_meal_trash' then
    return private.app_mcp_w_meal_trash(p_args);
  elsif p_tool = 'web2_outfit_add' then
    return private.app_mcp_w_outfit_add(p_args);
  elsif p_tool = 'web2_photo_upload' then
    return private.app_mcp_w_photo_upload(p_args);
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
  v_gone text[];
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select l.* into v_log from public.app_mcp_write_log l
   where l.id = p_log_id and l.action <> 'read' and l.undone_at is null
   for update;
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) or v_log.kind not in ('ledger', 'call', 'family_line', 'cloth', 'document', 'habit', 'plant_record', 'meal', 'outfit')
     or (v_log.kind in ('habit', 'plant_record', 'outfit') and (v_log.action <> 'attach' or v_log.files is null)) then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select b.vals into v_vals from public.app_mcp_write_before b where b.log_id = v_log.id;
  if (v_log.action in ('edit', 'supersede') or v_log.kind in ('habit', 'plant_record')) and v_vals is null then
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
  elsif v_log.kind = 'meal' and v_log.action = 'edit' then
    -- AI 연결이 고친 식사: 내용과 '추정' 표시만 고치기 전 값으로(사진·날짜는 고치기가 손대지 않는다). 그 뒤 또 바뀌었으면 CHANGED.
    update public.app_repeat_entries e set data = v_vals -> 'data', estimated = (v_vals ->> 'estimated')::boolean
     where e.id = v_log.target_id and e.workspace_id = v_log.workspace_id and e.kind = 'meal' and e.deleted_at is null and e.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'meal' and v_log.action = 'trash' then
    -- 휴지통으로 보낸 식사: 앱의 [되돌리기]와 같이 deleted_at만 비운다.
    update public.app_repeat_entries e set deleted_at = null
     where e.id = v_log.target_id and e.workspace_id = v_log.workspace_id and e.kind = 'meal' and e.deleted_at is not null and e.updated_at = v_log.after_version;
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
  elsif v_log.kind = 'outfit' and v_log.action = 'attach' then
    -- 올린 입은 옷 사진: 기록(노트)을 앱의 [삭제]와 같이 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채운다). 입은 날은 그 기록에만 적혀 있어 함께 빠진다.
    -- 그 뒤 사람이 옷을 고르거나 날짜·사진을 바꿨으면 CHANGED — 앱의 [삭제]가 옷에 적힌 입은 날까지 함께 정리한다. 판은 견주지 않는다(사진 글자 읽기처럼 내용이 그대로인 저장에도 바뀐다).
    if private.app_mcp_w_life_row(v_log.workspace_id, 'outfit', v_log.target_id) is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    delete from public.app_notes n
     where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'note' and pg_catalog.btrim(n.raw_text) = ''
       and n.metadata #> '{wardrobe,worn}' = pg_catalog.jsonb_build_array(v_log.target_day)
       and coalesce(n.metadata #> '{wardrobe,outfit}', '[]'::jsonb) = '[]'::jsonb
       and (select coalesce(pg_catalog.jsonb_agg(a.v -> 'drive_file_id' order by a.ord), '[]'::jsonb) from pg_catalog.jsonb_array_elements(n.attachments) with ordinality as a(v, ord))
           = (select pg_catalog.jsonb_agg(f.v -> 'drive_file_id' order by f.ord) from pg_catalog.jsonb_array_elements(v_log.files) with ordinality as f(v, ord));
    if private.app_mcp_w_life_row(v_log.workspace_id, 'outfit', v_log.target_id) is null then
      v_n := 1;
    end if;
  elsif v_log.kind in ('habit', 'plant_record') and v_log.action = 'attach' then
    -- AI 연결로 올린 식사·식물 기록: 새로 넣은 줄은 휴지통 칸으로, 그날 기록에 더한 것은 더하기 전 값으로. 그 뒤 고쳤으면 판이 달라 CHANGED.
    if v_log.kind = 'habit' then
      update public.app_repeat_entries e set deleted_at = pg_catalog.now()
       where e.id = v_log.target_id and e.workspace_id = v_log.workspace_id and e.deleted_at is null and e.updated_at = v_log.after_version;
    elsif v_vals -> 'before' is null then
      update public.app_note_timeline t set deleted_at = pg_catalog.now()
       where t.id = v_log.target_id and t.workspace_id = v_log.workspace_id and t.deleted_at is null and t.updated_at = v_log.after_version;
    else
      update public.app_note_timeline t set memo = v_vals -> 'before' ->> 'memo', photo_files = v_vals -> 'before' -> 'photo_files', pieces = nullif(v_vals -> 'before' -> 'pieces', 'null'::jsonb)
       where t.id = v_log.target_id and t.workspace_id = v_log.workspace_id and t.deleted_at is null and t.updated_at = v_log.after_version;
    end if;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    -- 이 올리기가 만든 '했음'은 그날 다른 기록이 없고 사람이 손대지 않았을 때만 함께 푼다.
    if (v_vals ->> 'check_new')::boolean then
      delete from public.app_repeat_checks k
       where k.track_id = (v_vals ->> 'track_id')::uuid and k.day = v_log.target_day and k.workspace_id = v_log.workspace_id
         and k.num is null and k.minutes is null and k.memo is null and k.updated_at = k.created_at
         and not exists (select 1 from public.app_repeat_entries e where e.track_id = k.track_id and e.day = k.day and e.deleted_at is null);
    end if;
    -- 붙인 사진도 뗀다(다른 기록이 가리키는 사진은 남김). 이 올리기가 만든 일기가 그대로 비면 일기도 지운다(앱의 빈 일기 지우기와 같음).
    select coalesce(pg_catalog.array_agg(f.v ->> 'drive_file_id'), '{}'::text[]) into v_gone from pg_catalog.jsonb_array_elements(v_log.files) as f(v)
     where not exists (select 1 from public.app_repeat_entries e where v_log.kind = 'habit' and e.workspace_id = v_log.workspace_id and e.deleted_at is null
                          and e.photo @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', (v_vals ->> 'note_id') || ':' || (f.v ->> 'drive_file_id'))))
       and not exists (select 1 from public.app_note_timeline t where t.note_id = (v_vals ->> 'note_id')::uuid and t.deleted_at is null and t.photo_files ? (f.v ->> 'drive_file_id'));
    if pg_catalog.cardinality(v_gone) > 0 then
      delete from public.app_notes n
       where n.id = (v_vals ->> 'note_id')::uuid and n.workspace_id = v_log.workspace_id and n.kind = 'diary' and (v_vals ->> 'diary_new')::boolean
         and pg_catalog.btrim(n.raw_text) = '' and n.doc is null and n.metadata = '{}'::jsonb
         and not exists (select 1 from pg_catalog.jsonb_array_elements(n.attachments) as a(v) where not (a.v ->> 'drive_file_id' = any (v_gone)));
      update public.app_notes n
         set attachments = (select coalesce(pg_catalog.jsonb_agg(a.v order by a.ord), '[]'::jsonb) from pg_catalog.jsonb_array_elements(n.attachments) with ordinality as a(v, ord)
                             where not coalesce(a.v ->> 'drive_file_id' = any (v_gone), false)),
             updated_at = pg_catalog.clock_timestamp()
       where n.id = (v_vals ->> 'note_id')::uuid and n.workspace_id = v_log.workspace_id
         and (n.kind = 'note' or pg_catalog.btrim(n.raw_text) <> ''
              or exists (select 1 from pg_catalog.jsonb_array_elements(n.attachments) as a(v) where not coalesce(a.v ->> 'drive_file_id' = any (v_gone), false)));
    end if;
  end if;

  if v_n <> 1 then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  update public.app_mcp_write_log l set undone_at = pg_catalog.now() where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('ok', true, 'kind', v_log.kind, 'id', v_log.target_id)
    || case when v_gone is null then '{}'::jsonb else pg_catalog.jsonb_build_object('photos', pg_catalog.to_jsonb(v_gone)) end;
end
$$;
revoke all on function public.app_mcp_write_undo_ext(uuid) from public, anon, service_role;
grant execute on function public.app_mcp_write_undo_ext(uuid) to authenticated;

drop function private.app_mcp_w_marks_undo(uuid,jsonb);
drop function private.app_mcp_w_marks_edit(jsonb);
drop function private.app_mcp_w_marks_get(jsonb);
drop function private.app_mcp_w_marks_links(uuid,text,uuid);
drop function private.app_mcp_w_marks_version(uuid,text,uuid,text);
drop function private.app_mcp_w_marks_target(uuid,text,uuid,boolean);
drop function private.app_mcp_w_marks_flat(text);

delete from public.app_mcp_write_log where kind = 'marks' or tool in ('web2_marks_get', 'web2_marks_edit');
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'web2_meal_add', 'web2_plant_record_add', 'web2_report_add', 'web2_photo_upload', 'web2_meals_get', 'web2_meal_edit', 'web2_meal_trash', 'web2_outfit_add', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger',
    'call', 'family_line', 'tg_send', 'tg_contact', 'alert', 'commitment',
    'document', 'reading', 'habit', 'plant', 'plant_record', 'meal', 'outfit', 'report',
    'google', 'cloth'));

delete from supabase_migrations.schema_migrations where version = '20270211000000' and name = 'mcp_marks';

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '8142dde00d3d941e0ceef46074383467') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'c762bd818790ea56fb9717423cefb4e1') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ef3a1259767adca983d955642bdc6841') = 1))
     and (not exists (select 1 from unnest(array['private.app_mcp_w_marks_flat(text)', 'private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_version(uuid,text,uuid,text)', 'private.app_mcp_w_marks_links(uuid,text,uuid)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)', 'private.app_mcp_w_marks_undo(uuid,jsonb)']) h where to_regprocedure(h) is not null))
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 128 and pg_get_constraintdef(c.oid) not like '%''web2_marks_edit''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 44 and pg_get_constraintdef(c.oid) not like '%''marks''%') = 1))
     and (((select count(*) from pg_class c where c.oid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and c.relrowsecurity) = 2 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) = 4 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) = 1 and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and polroles <> array['authenticated'::regrole]::oid[]) and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'insert') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'update') and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'body', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'target_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'workspace_id', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'insert') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_color', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'source_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'workspace_id', 'update') and not has_any_column_privilege('anon', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('anon', to_regclass('public.app_news_highlights'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_news_highlights'), 'select,insert,update,references')))) then
    raise exception 'MCP_MARKS_ROLLBACK_CHECK_FAILED; stop';
  end if;
end
$$;
commit;
