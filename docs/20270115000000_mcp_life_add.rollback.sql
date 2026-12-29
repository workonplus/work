begin;
-- 20270115000000_mcp_life_add의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 먼저 Edge mcp-read·basket-files를 직전 판으로 되돌린다.
-- 하는 것: 도구 이름·갈래·되돌리기 함수를 앞 판 원문으로, 새 함수 다섯 삭제, 도구 이름 검사를 앞 목록으로, 기록 1행 삭제.
-- 두 도구의 호출 기록 줄(이름·내용 없음)은 앞 목록이 받지 않으므로 지운다(되돌리기 버튼도 함께 사라짐). 이미 올린 식사·식물 기록과 사진은 하나도 지우지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((exists (select 1 from supabase_migrations.schema_migrations where version = '20270115000000' and name = 'mcp_life_add'))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '2ae4b4e22afa26e563224a5a9dac72aa') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '142473db7059683f9204a3aa3ef2de77') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '7ea4a992a743fef59da77ad248441777') = 1))) then
    raise exception 'MCP_LIFE_ADD_ROLLBACK_BLOCKED: migration record or function source differs; stop';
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

drop function public.app_mcp_life_commit(uuid, uuid, jsonb, jsonb);
drop function private.app_mcp_w_life_add(text, jsonb);
drop function private.app_mcp_w_life_pieces(text, jsonb);
drop function private.app_mcp_w_life_row(uuid, text, uuid);
drop function private.app_mcp_w_life_plants(uuid);
delete from public.app_mcp_write_log where tool in ('web2_meal_add', 'web2_plant_record_add');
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

delete from supabase_migrations.schema_migrations where version = '20270115000000' and name = 'mcp_life_add';
commit;
