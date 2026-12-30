begin;
-- AI 연결로 식사 기록 읽기·고치기·휴지통(설계 docs/design/mcp-claude-write.md 18절).
-- 무엇: 쓰기 묶음에 도구 이름 셋(web2_meals_get 그날 식사 읽기, web2_meal_edit 고치기, web2_meal_trash 휴지통)과 호출 기록 종류 하나(meal)를 더한다. 있는 입구 public.app_mcp_write로 불린다.
--   private.app_mcp_w_meals_get / _meal_edit / _meal_trash: 문지기 → 기능 life → 한 기록. 고치기·휴지통은 읽은 판(updated_at)이 다르면 CHANGED.
--   private.app_mcp_w_meal_add: 있는 확인 함수(app_mcp_w_life_add)를 그대로 부르고, 같은 날·끼니에 있던 기록을 답에 덧붙인다(막지 않음).
--   private.app_mcp_w_meal_item: 음식 한 줄 만들기·고치기(앱과 같은 반올림, 표를 읽지 않음).
--   되돌리기 public.app_mcp_write_undo_ext(화면 전용)에 갈래 둘: 고친 것은 전 값으로, 휴지통은 앱의 [되돌리기]와 같이 deleted_at만 비움.
-- 휴지통은 앱의 식사 지우기와 같은 칸(app_repeat_entries.deleted_at)이다. 그날 '했음'과 일기 사진은 앱과 같이 그대로 둔다.
-- 지키는 것: 위임 열쇠·주인·연결 켜짐·쓰기 스위치·기능 mcp_write(문지기 그대로) + 기능 life, 1분 10번, 봇·사진 연결은 못 씀, 표의 RLS·칸 권한·모양 검사 그대로.
-- 안 하는 것: SECURITY DEFINER, 표·칸·정책·RLS·표 권한 변경, anon·PUBLIC 권한, 문지기·저장 함수 변경, 완전 삭제, rtw_* 없음.
-- 차례: 20270121000000 뒤. DB만 먼저 들어가도 지금 앱·연결은 그대로 돈다(도구 목록은 Edge mcp-read가 정한다).
-- 짝: docs/20270131006000_mcp_meal_edit.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270131006000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20270115000000' and name = 'mcp_life_add') or (version = '20270121000000' and name = 'mcp_photo_upload')) = 2)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '23961f1b247bcc05edfd76639ed3398b') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '152921af0d49064e40dde10e01c8a924') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '7ea4a992a743fef59da77ad248441777') = 1))
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 120 and pg_get_constraintdef(c.oid) like '%''web2_photo_upload''%' and pg_get_constraintdef(c.oid) not like '%''web2_meal_edit''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 40 and pg_get_constraintdef(c.oid) like '%''plant_record''%' and pg_get_constraintdef(c.oid) not like '%''meal''%') = 1))
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_workspace_has_feature(uuid,text)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_mcp_w_text(jsonb,text,integer,boolean)', 'private.app_mcp_w_version(jsonb)', 'private.app_mcp_uuid(text)', 'private.app_mcp_w_tgb_life_day(jsonb,text)', 'private.app_mcp_w_life_add(text,jsonb)', 'private.app_mcp_w_life_row(uuid,text,uuid)', 'private.app_repeat_data_ok(text,jsonb)']) h where to_regprocedure(h) is not null) = 11)
     and (not exists (select 1 from unnest(array['private.app_mcp_w_meal_item(jsonb,jsonb)', 'private.app_mcp_w_meal_add(jsonb)', 'private.app_mcp_w_meals_get(jsonb)', 'private.app_mcp_w_meal_edit(jsonb)', 'private.app_mcp_w_meal_trash(jsonb)']) h where to_regprocedure(h) is not null))
     and (((select count(*) from pg_class c where c.oid = to_regclass('public.app_repeat_entries') and c.relrowsecurity) = 1 and has_column_privilege('authenticated', to_regclass('public.app_repeat_entries'), 'deleted_at', 'update') and not has_table_privilege('authenticated', to_regclass('public.app_repeat_entries'), 'delete') and (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.app_repeat_entries') and t.tgname = 'app_repeat_entries_before' and t.tgenabled = 'O') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_meal%') = 1)) then
    raise exception 'MCP_MEAL_EDIT_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 호출 기록이 받는 도구 이름 셋(60 → 63)과 종류 하나를 더한다(앞 목록은 그대로).
-- 종류를 habit과 가르는 까닭: 텔레그램 봇의 습관 기록도 habit·edit로 남아 화면이 되돌리기 길을 가를 수 없다.
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'web2_meal_add', 'web2_plant_record_add', 'web2_report_add', 'web2_photo_upload', 'web2_meals_get', 'web2_meal_edit', 'web2_meal_trash', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger',
    'call', 'family_line', 'tg_send', 'tg_contact', 'alert', 'commitment',
    'document', 'reading', 'habit', 'plant', 'plant_record', 'meal', 'report',
    'google', 'cloth'));

-- 음식 한 줄: p_old가 없으면 새 줄(다섯 칸 모두 필요), 있으면 준 칸만 바꾼다. 반올림은 앱(repeat-meal-model.mjs cleanItems)과 같다.
-- 이름이 바뀌면 양 칸은 앱처럼 '1인분'(양은 이름에). 이름·숫자가 바뀌면 참고 표 번호(ref)를 뗀다 — 더는 표의 값이 아니다. 범위·글자 수는 표 검사가 본다.
create function private.app_mcp_w_meal_item(p_old jsonb, p_new jsonb)
returns jsonb
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_out jsonb := coalesce(p_old, '{"amount": "1인분"}'::jsonb);
  v_name text;
  v_key text;
begin
  if pg_catalog.jsonb_typeof(p_new) is distinct from 'object' or p_new = '{}'::jsonb
     or (p_new - array['name', 'kcal', 'carb_g', 'protein_g', 'fat_g']) <> '{}'::jsonb
     or (p_old is null and not (p_new ?& array['name', 'kcal', 'carb_g', 'protein_g', 'fat_g'])) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_new ? 'name' then
    v_name := pg_catalog.btrim(pg_catalog.regexp_replace(p_new ->> 'name', '\s+', ' ', 'g'));
    if pg_catalog.jsonb_typeof(p_new -> 'name') <> 'string' or v_name = '' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if v_name is distinct from v_out ->> 'name' then
      v_out := v_out || pg_catalog.jsonb_build_object('name', v_name, 'amount', '1인분');
    end if;
  end if;
  foreach v_key in array array['kcal', 'carb_g', 'protein_g', 'fat_g'] loop
    if p_new ? v_key then
      if pg_catalog.jsonb_typeof(p_new -> v_key) <> 'number' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_out := v_out || pg_catalog.jsonb_build_object(v_key, pg_catalog.trim_scale(pg_catalog.round((p_new ->> v_key)::numeric, case v_key when 'kcal' then 0 else 1 end)));
    end if;
  end loop;
  return case when p_old is not null and v_out <> p_old then v_out - 'ref' else v_out end;
end
$$;
revoke all on function private.app_mcp_w_meal_item(jsonb, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_meal_item(jsonb, jsonb) to authenticated;

-- 식사 더하기 확인: 있는 확인 함수의 답에 같은 날·끼니에 이미 있던 기록(최근 5건)을 덧붙인다. 거의 같은지는 음식 이름을 아는 basket-files가 견준다.
create function private.app_mcp_w_meal_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid := private.app_mcp_write_gate('web2_meal_add');
  v_out jsonb := private.app_mcp_w_life_add('web2_meal_add', p_args);
begin
  if not (v_out ? 'log_id') then
    return v_out;
  end if;
  return v_out || pg_catalog.jsonb_build_object('same_slot', (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'version', k.updated_at,
             'items', (select pg_catalog.jsonb_agg(i.v ->> 'name' order by i.ord) from pg_catalog.jsonb_array_elements(k.data -> 'items') with ordinality as i(v, ord)),
             'kcal', (select pg_catalog.sum((i.v ->> 'kcal')::numeric) from pg_catalog.jsonb_array_elements(k.data -> 'items') as i(v))) order by k.created_at desc, k.id), '[]'::jsonb)
      from (select e.id, e.updated_at, e.data, e.created_at from public.app_repeat_entries e
             where e.workspace_id = v_ws and e.kind = 'meal' and e.day = (p_args ->> 'day')::date and e.deleted_at is null
               and e.data ->> 'slot' = p_args ->> 'slot' and e.data -> 'items' <> '[]'::jsonb
             order by e.created_at desc, e.id limit 5) k));
end
$$;
revoke all on function private.app_mcp_w_meal_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_meal_add(jsonb) to authenticated;

-- 그날 식사 기록 읽기(고치기 전에): 기록마다 번호(id)·판(version)·끼니·음식 줄(n = 고칠 때 쓰는 줄 번호). 휴지통 줄은 없다.
create function private.app_mcp_w_meals_get(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_day date;
  v_slot text;
  v_list jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['day', 'slot']);
  v_ws := private.app_mcp_write_gate('web2_meals_get');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_day := private.app_mcp_w_tgb_life_day(p_args, 'day');
  v_slot := private.app_mcp_w_text(p_args, 'slot', 20, false);
  if v_day is null or (p_args ? 'slot' and (v_slot is null or v_slot not in ('breakfast', 'lunch', 'dinner', 'snack', 'day'))) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'meal', 'id', e.id, 'version', e.updated_at, 'day', e.day, 'slot', e.data ->> 'slot',
           'habit', t.name, 'estimated', e.estimated, 'source', e.source,
           'photos', case pg_catalog.jsonb_typeof(e.photo) when 'array' then pg_catalog.jsonb_array_length(e.photo) when 'object' then 1 else 0 end,
           'items', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('n', i.ord) || (i.v - 'ref') order by i.ord), '[]'::jsonb)
                       from pg_catalog.jsonb_array_elements(e.data -> 'items') with ordinality as i(v, ord)),
           'total_kcal', (select coalesce(pg_catalog.sum((i.v ->> 'kcal')::numeric), 0) from pg_catalog.jsonb_array_elements(e.data -> 'items') as i(v)))
           order by pg_catalog.array_position(array['breakfast', 'lunch', 'dinner', 'snack', 'day'], e.data ->> 'slot'), e.created_at, e.id), '[]'::jsonb) into v_list
    from public.app_repeat_entries e join public.app_repeat_tracks t on t.id = e.track_id
   where e.workspace_id = v_ws and e.kind = 'meal' and e.day = v_day and e.deleted_at is null and (v_slot is null or e.data ->> 'slot' = v_slot);
  perform private.app_mcp_write_note(v_ws, 'web2_meals_get', 'meal', null, v_day, 'read', null, null, null, null);
  return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', v_list);
end
$$;
revoke all on function private.app_mcp_w_meals_get(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_meals_get(jsonb) to authenticated;

-- 식사 기록 하나 고치기: 끼니 옮기기, 음식 줄 바꾸기(n)·빼기(n)·더하기, '추정' 표시. 준 것만 바꾸고 날짜·사진·메모는 손대지 않는다.
-- n은 읽었을 때의 줄 번호다. 그사이 줄이 달라졌으면 판이 달라 CHANGED로 끝난다.
create function private.app_mcp_w_meal_edit(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_base timestamptz;
  v_slot text;
  v_e public.app_repeat_entries%rowtype;
  v_change jsonb := coalesce(p_args -> 'change_items', '[]'::jsonb);
  v_remove jsonb := coalesce(p_args -> 'remove_items', '[]'::jsonb);
  v_add jsonb := coalesce(p_args -> 'add_items', '[]'::jsonb);
  v_len integer;
  v_items jsonb;
  v_data jsonb;
  v_est boolean;
  v_need text;
  v_after timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array['meal_id', 'base_version', 'slot', 'change_items', 'remove_items', 'add_items', 'estimated', 'add_to_full_day']);
  v_ws := private.app_mcp_write_gate('web2_meal_edit');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'meal_id', 36, false));
  v_base := private.app_mcp_w_version(p_args);
  v_slot := private.app_mcp_w_text(p_args, 'slot', 20, false);
  if v_id is null or v_base is null or not (p_args ?| array['slot', 'change_items', 'remove_items', 'add_items', 'estimated'])
     or (p_args ? 'slot' and (v_slot is null or v_slot not in ('breakfast', 'lunch', 'dinner', 'snack', 'day')))
     or (p_args ? 'estimated' and pg_catalog.jsonb_typeof(p_args -> 'estimated') <> 'boolean')
     or (p_args ? 'add_to_full_day' and pg_catalog.jsonb_typeof(p_args -> 'add_to_full_day') <> 'boolean')
     or pg_catalog.jsonb_typeof(v_change) <> 'array' or pg_catalog.jsonb_typeof(v_remove) <> 'array' or pg_catalog.jsonb_typeof(v_add) <> 'array' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if pg_catalog.jsonb_array_length(v_change) > 15 or pg_catalog.jsonb_array_length(v_remove) > 15 or pg_catalog.jsonb_array_length(v_add) > 15 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  select e.* into v_e from public.app_repeat_entries e
   where e.id = v_id and e.workspace_id = v_ws and e.kind = 'meal' and e.deleted_at is null
   for update;
  if v_e.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_e.updated_at <> v_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;

  -- 줄 번호: 1부터 지금 줄 수까지, 바꾸기·빼기를 통틀어 한 번씩만.
  v_len := pg_catalog.jsonb_array_length(v_e.data -> 'items');
  if exists (select 1 from pg_catalog.jsonb_array_elements(v_change) as c(v) where pg_catalog.jsonb_typeof(c.v) <> 'object')
     or exists (select 1 from (select c.v -> 'n' as n from pg_catalog.jsonb_array_elements(v_change) as c(v) union all select r.v from pg_catalog.jsonb_array_elements(v_remove) as r(v)) x
                 where pg_catalog.jsonb_typeof(x.n) is distinct from 'number' or x.n::text !~ '^[1-9][0-9]?$' or x.n::text::integer > v_len)
     or (select pg_catalog.count(*) <> pg_catalog.count(distinct x.n) from (select c.v -> 'n' as n from pg_catalog.jsonb_array_elements(v_change) as c(v) union all select r.v from pg_catalog.jsonb_array_elements(v_remove) as r(v)) x) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select coalesce(pg_catalog.jsonb_agg(z.v order by z.part, z.ord), '[]'::jsonb) into v_items from (
    select 1 as part, i.ord, case when c.v is null then i.v else private.app_mcp_w_meal_item(i.v, c.v - 'n') end as v
      from pg_catalog.jsonb_array_elements(v_e.data -> 'items') with ordinality as i(v, ord)
      left join pg_catalog.jsonb_array_elements(v_change) as c(v) on (c.v -> 'n') = pg_catalog.to_jsonb(i.ord)
     where not (v_remove @> pg_catalog.to_jsonb(i.ord))
    union all
    select 2, a.ord, private.app_mcp_w_meal_item(null, a.v) from pg_catalog.jsonb_array_elements(v_add) with ordinality as a(v, ord)) z;
  v_data := v_e.data || pg_catalog.jsonb_build_object('items', v_items) || case when v_slot is null then '{}'::jsonb else pg_catalog.jsonb_build_object('slot', v_slot) end;
  -- '추정': 말한 대로, 말이 없으면 음식을 더하거나 숫자를 바꾼 때만 참(식사 더하기의 기본과 같음).
  v_est := coalesce((p_args ->> 'estimated')::boolean,
    v_e.estimated or pg_catalog.jsonb_array_length(v_add) > 0
      or exists (select 1 from pg_catalog.jsonb_array_elements(v_change) as c(v) where c.v ?| array['kcal', 'carb_g', 'protein_g', 'fat_g']));

  if v_items = '[]'::jsonb and v_e.data -> 'items' <> '[]'::jsonb then
    v_need := 'NO_ITEMS_LEFT';
  elsif pg_catalog.jsonb_array_length(v_items) > 15 then
    v_need := 'TOO_MANY_ITEMS';
  elsif v_slot is not null and v_slot <> v_e.data ->> 'slot' and v_items <> '[]'::jsonb and not coalesce((p_args ->> 'add_to_full_day')::boolean, false)
    -- 앱의 끼니 옮기기와 같은 규칙(repeat-meal-model.mjs slotClash, 자기 줄은 뺌): '하루'와 끼니가 한날 처음 겹칠 때만 묻는다.
    and exists (select 1 from public.app_repeat_entries o where o.track_id = v_e.track_id and o.day = v_e.day and o.id <> v_id and o.kind = 'meal' and o.deleted_at is null
                   and o.data -> 'items' <> '[]'::jsonb and (o.data ->> 'slot' = 'day') <> (v_slot = 'day'))
    and not exists (select 1 from public.app_repeat_entries o where o.track_id = v_e.track_id and o.day = v_e.day and o.id <> v_id and o.kind = 'meal' and o.deleted_at is null
                       and o.data -> 'items' <> '[]'::jsonb and (o.data ->> 'slot' = 'day') = (v_slot = 'day')) then
    v_need := 'FULL_DAY_EXISTS';
  end if;
  if v_need is not null then
    perform private.app_mcp_write_note(v_ws, 'web2_meal_edit', 'meal', v_id, v_e.day, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', false, 'saved', false, 'kind', 'meal', 'reason', v_need));
  end if;
  if not coalesce(private.app_repeat_data_ok('meal', v_data), false) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_data = v_e.data and v_est = v_e.estimated then
    perform private.app_mcp_write_note(v_ws, 'web2_meal_edit', 'meal', v_id, v_e.day, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('result', private.app_mcp_w_life_row(v_ws, 'habit', v_id) || pg_catalog.jsonb_build_object('ok', true, 'saved', true, 'kind', 'meal', 'action', 'none'));
  end if;

  update public.app_repeat_entries e set data = v_data, estimated = v_est
   where e.id = v_id and e.workspace_id = v_ws and e.deleted_at is null and e.updated_at = v_base
   returning e.updated_at into v_after;
  if v_after is null then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  perform private.app_mcp_write_note(v_ws, 'web2_meal_edit', 'meal', v_id, v_e.day, 'edit', pg_catalog.jsonb_build_object('data', v_e.data, 'estimated', v_e.estimated), null, null, v_after);
  return pg_catalog.jsonb_build_object('result', private.app_mcp_w_life_row(v_ws, 'habit', v_id) || pg_catalog.jsonb_build_object('ok', true, 'saved', true, 'kind', 'meal', 'action', 'edit'));
end
$$;
revoke all on function private.app_mcp_w_meal_edit(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_meal_edit(jsonb) to authenticated;

-- 식사 기록 하나를 휴지통으로: 앱의 지우기(repeat-data.js trashEntry)와 같은 칸 하나. 그날 '했음'과 일기 사진은 앱과 같이 그대로 둔다.
create function private.app_mcp_w_meal_trash(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_base timestamptz;
  v_e public.app_repeat_entries%rowtype;
  v_after timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array['meal_id', 'base_version']);
  v_ws := private.app_mcp_write_gate('web2_meal_trash');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'meal_id', 36, false));
  v_base := private.app_mcp_w_version(p_args);
  if v_id is null or v_base is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select e.* into v_e from public.app_repeat_entries e
   where e.id = v_id and e.workspace_id = v_ws and e.kind = 'meal' and e.deleted_at is null
   for update;
  if v_e.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_e.updated_at <> v_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  update public.app_repeat_entries e set deleted_at = pg_catalog.now()
   where e.id = v_id and e.workspace_id = v_ws and e.deleted_at is null and e.updated_at = v_base
   returning e.updated_at into v_after;
  if v_after is null then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  perform private.app_mcp_write_note(v_ws, 'web2_meal_trash', 'meal', v_id, v_e.day, 'trash', null, null, null, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'meal', 'id', v_id, 'day', v_e.day, 'version', v_after, 'action', 'trash'));
end
$$;
revoke all on function private.app_mcp_w_meal_trash(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_meal_trash(jsonb) to authenticated;

-- 도구 이름·갈래·되돌리기: 앞 판(20270121000000의 두 함수, 20270115000000의 되돌리기) 그대로에 더한다.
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
               'web2_meals_get', 'web2_meal_edit', 'web2_meal_trash',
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
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) or v_log.kind not in ('ledger', 'call', 'family_line', 'cloth', 'document', 'habit', 'plant_record', 'meal')
     or (v_log.kind in ('habit', 'plant_record') and (v_log.action <> 'attach' or v_log.files is null)) then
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

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ae37125f3fcb6bc593afa81f7540634f') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '7081e0540ec2e7681d41657c08b8b3e6') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '234c5f2af02bd62351479aeb2364c590') = 1))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_meal_item(jsonb,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '672c72b2bc3a78bd5e2862dbcab74e1c') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_meal_add(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'db112916454d8795a456b02b9c3ffa26') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_meals_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '3592330fda1fa489bd01ee2d158bc20a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_meal_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '9390a689689869cd70688644bd4ac546') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_meal_trash(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '4d7a3a60b8e4aed6e9ce8b318091ce4a') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_meal_item(jsonb,jsonb)', 'private.app_mcp_w_meal_add(jsonb)', 'private.app_mcp_w_meals_get(jsonb)', 'private.app_mcp_w_meal_edit(jsonb)', 'private.app_mcp_w_meal_trash(jsonb)']) h) and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 5)
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_meal_add(jsonb)', 'private.app_mcp_w_meals_get(jsonb)', 'private.app_mcp_w_meal_edit(jsonb)', 'private.app_mcp_w_meal_trash(jsonb)']) h) and p.prosrc like '%private.app_mcp_write_gate(''web2_meal%') = 4)
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 126 and pg_get_constraintdef(c.oid) like '%''web2_meal_trash''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 42 and pg_get_constraintdef(c.oid) like '%''meal''%') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_meal%') = 1)
     and (((select count(*) from pg_class c where c.oid = to_regclass('public.app_repeat_entries') and c.relrowsecurity) = 1 and has_column_privilege('authenticated', to_regclass('public.app_repeat_entries'), 'deleted_at', 'update') and not has_table_privilege('authenticated', to_regclass('public.app_repeat_entries'), 'delete') and (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.app_repeat_entries') and t.tgname = 'app_repeat_entries_before' and t.tgenabled = 'O') = 1))) then
    raise exception 'MCP_MEAL_EDIT_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270131006000', 'mcp_meal_edit', array['MCP meal read, edit and trash: three bundle tools behind the existing write entry public.app_mcp_write. Five invoker functions (read one day, edit one record with the version the caller read, move one record to trash through deleted_at like the app, add reply lists records already on that day and slot, one food line helper). Undo branches for meal edit and trash. Tool name check 60 to 63, log kind check plus meal. No table, column, policy, RLS, table grant, definer function, gate or anon/PUBLIC privilege change.']);
commit;
