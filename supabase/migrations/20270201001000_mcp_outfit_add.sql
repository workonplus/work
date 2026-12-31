begin;
-- AI 연결로 입은 옷 사진 올리기(설계 docs/design/mcp-claude-write.md 19절).
-- 무엇: 쓰기 묶음에 도구 이름 하나(web2_outfit_add)와 호출 기록 종류 하나(outfit), 사진 보내기(photo_upload)의 용도 하나(outfit)를 더한다. 있는 입구·저장 길 그대로다.
--   새 함수 둘(INVOKER): private.app_mcp_w_outfit_same(이미 올린 사진 찾기 — 사진 내용의 해시), private.app_mcp_w_outfit_add(문지기·잠금·같은 사진·상한 확인 + 기록 1행).
--   저장 public.app_mcp_life_commit(service_role만)에 갈래 하나: '옷장 › 코디' 폴더에 앱의 [+ 입은 옷]과 같은 노트 하나(입은 날 = 그 노트의 worn, 사진 = 첨부).
--   되돌리기 public.app_mcp_write_undo_ext(화면 전용)에 갈래 하나: 그 노트를 휴지통으로. 그 뒤 사람이 고쳤으면 CHANGED.
--   나머지 다시 만드는 함수(life_row·photo_upload·photo_take·도구 목록·갈래)는 이름 하나씩만 더한다. 서명·권한·DEFINER 여부는 모두 앞 판 그대로.
-- 사진 해시는 호출 기록의 files[].source에 남는다(다른 도구와 같은 칸). 새 표·새 칸 없음.
-- 지키는 것: 위임 열쇠·주인·연결 켜짐·쓰기 스위치·기능 mcp_write(문지기 그대로) + 기능 life, 1분 10번, 하루 30개·1 GB(함께 셈), 한 번에 4장·8 MB, 잠근 폴더, 봇·사진 연결은 못 씀.
-- 안 하는 것: 표·칸·정책·RLS·표 권한 변경, 새 DEFINER 함수, anon·PUBLIC 권한, 문지기 변경, 사진 분석(AI 부르기), 완전 삭제, rtw_* 없음.
-- 차례: 20270131006000 뒤. DB만 먼저 들어가도 지금 앱·연결은 그대로 돈다(도구 목록은 Edge mcp-read가 정한다).
-- 짝: docs/20270201001000_mcp_outfit_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270201001000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20270129100000' and name = 'mcp_life_no_photo') or (version = '20270131006000' and name = 'mcp_meal_edit')) = 2)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_life_row(uuid,text,uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '502f71601db01daa4395d03878b60c16') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '33ee2d68f297b1be7736405e261efbb6') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_photo_upload(jsonb)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'feca2136c95546a9db7338f748c49dcf') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_photo_take(uuid,uuid,uuid[])') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'd27fb8f700bae01d15ff72d790bc18fc') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ae37125f3fcb6bc593afa81f7540634f') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '7081e0540ec2e7681d41657c08b8b3e6') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '234c5f2af02bd62351479aeb2364c590') = 1))
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 126 and pg_get_constraintdef(c.oid) not like '%''web2_outfit_add''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 42 and pg_get_constraintdef(c.oid) not like '%''outfit''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_photo_uploads') and c.conname = 'app_mcp_photo_uploads_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 4 and pg_get_constraintdef(c.oid) not like '%''web2_outfit_add''%') = 1))
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_workspace_has_feature(uuid,text)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_mcp_w_text(jsonb,text,integer,boolean)', 'private.app_tgb_int(jsonb,text,bigint,bigint,bigint)', 'private.app_mcp_w_tgb_life_day(jsonb,text)', 'private.app_mcp_note_locks()', 'public.app_mcp_life_commit_uploads(uuid,uuid,jsonb,jsonb,uuid[])']) h where to_regprocedure(h) is not null) = 9)
     and (not exists (select 1 from unnest(array['private.app_mcp_w_outfit_same(uuid,jsonb)', 'private.app_mcp_w_outfit_add(jsonb)']) h where to_regprocedure(h) is not null))
     and (((select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.app_notes') and t.tgname = 'app_notes_a_trash_before_delete' and t.tgenabled = 'O') = 1 and (select count(*) from pg_class c where c.oid in (to_regclass('public.app_notes'), to_regclass('public.app_note_folders'), to_regclass('public.app_mcp_photo_uploads')) and c.relrowsecurity) = 3))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_outfit%') = 1)) then
    raise exception 'MCP_OUTFIT_ADD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 도구 이름(63 → 64)·종류·올리기 표의 용도에 하나씩 더한다(앞 목록은 그대로).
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
alter table public.app_mcp_photo_uploads drop constraint app_mcp_photo_uploads_tool_check;
alter table public.app_mcp_photo_uploads add constraint app_mcp_photo_uploads_tool_check check (tool in ('web2_meal_add', 'web2_plant_record_add', 'web2_outfit_add'));

-- 이미 올린 사진(내용 해시가 같음) 찾기: 이 도구로 올렸고, 되돌리지 않았고, 그 기록과 그 사진이 앱에 그대로 있는 것만. 지우거나 뺀 사진은 다시 올릴 수 있다.
create function private.app_mcp_w_outfit_same(p_ws uuid, p_sums jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('photo', x.ord, 'id', x.id, 'day', x.day) order by x.ord), '[]'::jsonb)
    from (select distinct on (s.ord) s.ord, n.id, n.metadata #>> '{wardrobe,worn,0}' as day
            from pg_catalog.jsonb_array_elements_text(p_sums) with ordinality as s(sum, ord)
            join public.app_mcp_write_log l on l.workspace_id = p_ws and l.tool = 'web2_outfit_add' and l.action = 'attach' and l.undone_at is null
             and l.files @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('source', 'sha256:' || s.sum))
            cross join lateral pg_catalog.jsonb_array_elements(l.files) as f(v)
            join public.app_notes n on n.id = l.target_id and n.workspace_id = p_ws and n.kind = 'note' and n.deleted_at is null and n.metadata #> '{wardrobe,shot}' = 'true'::jsonb
             and n.attachments @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('drive_file_id', f.v -> 'drive_file_id'))
           where f.v ->> 'source' = 'sha256:' || s.sum
           order by s.ord, l.called_at, l.id) x
$$;
revoke all on function private.app_mcp_w_outfit_same(uuid, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_outfit_same(uuid, jsonb) to authenticated;

-- 확인(위임 열쇠, basket-files가 Drive에 손대기 전에 같은 열쇠로 부른다): 기록은 만들지 않고 시도 1행만 남긴다. 날짜를 주지 않으면 오늘(서울).
create function private.app_mcp_w_outfit_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_source text;
  v_sums jsonb := p_args -> 'sums';
  v_photos integer;
  v_size bigint;
  v_asked date;
  v_day date;
  v_root uuid;
  v_covered jsonb;
  v_same jsonb;
  v_need text;
  v_files bigint;
  v_bytes bigint;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  perform private.app_mcp_w_keys(p_args, array['source', 'photos', 'size_bytes', 'day', 'sums']);
  v_ws := private.app_mcp_write_gate('web2_outfit_add');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_source := private.app_mcp_w_text(p_args, 'source', 80, false);
  v_photos := private.app_tgb_int(p_args, 'photos', 1, 4, 0);
  v_size := private.app_tgb_int(p_args, 'size_bytes', 1, 1000000000000, 0);
  v_asked := private.app_mcp_w_tgb_life_day(p_args, 'day');
  v_day := coalesce(v_asked, (pg_catalog.now() at time zone 'Asia/Seoul')::date);
  if v_source is null or v_source !~ '^sha256:[0-9a-f]{64}$' or v_photos < 1 or v_size < 1 or pg_catalog.jsonb_typeof(v_sums) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if pg_catalog.jsonb_array_length(v_sums) <> v_photos
     or exists (select 1 from pg_catalog.jsonb_array_elements(v_sums) as s(v) where pg_catalog.jsonb_typeof(s.v) <> 'string' or s.v #>> '{}' !~ '^[0-9a-f]{64}$')
     or (select pg_catalog.count(distinct s.v) from pg_catalog.jsonb_array_elements(v_sums) as s(v)) <> v_photos then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_size > 8388608 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;

  -- 옷장 = 보기 설정 life 'wardrobe'인 폴더(옷 찾기와 같은 규칙). 옷장이나 '코디' 폴더를 잠갔으면 손대지 않는다.
  select f.id into v_root from public.app_note_folders f
   where f.workspace_id = v_ws and f.table_view ->> 'life' = 'wardrobe' order by f.sort_order, f.id limit 1;
  v_covered := coalesce(private.app_mcp_note_locks() -> 'covered', '[]'::jsonb);
  if exists (select 1 from public.app_note_folders f where f.workspace_id = v_ws and (f.id = v_root or (f.parent_id = v_root and f.name = '코디')) and v_covered ? f.id::text) then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;

  -- 이미 올린 사진: 모두 있으면 그 기록을 답하고(다른 날을 말했으면 알리기만), 일부만 있으면 어느 것인지 알린다. 어느 쪽이든 새로 만들지도 있던 날짜를 바꾸지도 않는다.
  v_same := private.app_mcp_w_outfit_same(v_ws, v_sums);
  if v_root is null then
    v_need := 'NO_WARDROBE';
  elsif v_same <> '[]'::jsonb and pg_catalog.jsonb_array_length(v_same) < v_photos then
    v_need := 'SOME_ALREADY';
  elsif v_same <> '[]'::jsonb and v_asked is not null and v_same -> 0 ->> 'day' is distinct from v_asked::text then
    v_need := 'SAME_PHOTO_OTHER_DAY';
  end if;
  if v_need is not null then
    perform private.app_mcp_write_note(v_ws, 'web2_outfit_add', 'outfit', null, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('need', v_need, 'candidates', v_same);
  end if;
  if v_same <> '[]'::jsonb then
    perform private.app_mcp_write_note(v_ws, 'web2_outfit_add', 'outfit', (v_same -> 0 ->> 'id')::uuid, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('again', true, 'row', private.app_mcp_w_life_row(v_ws, 'outfit', (v_same -> 0 ->> 'id')::uuid));
  end if;

  -- 하루(서울 날짜) 상한은 식사·식물·노트 첨부·업무 자료와 함께 센다: 30개·합계 1 GB(app_mcp_w_life_add와 같은 셈).
  select coalesce(pg_catalog.sum(case when l.files is null then 1 else pg_catalog.jsonb_array_length(l.files) end), 0),
         coalesce(pg_catalog.sum(l.file_bytes), 0)
    into v_files, v_bytes
    from public.app_mcp_write_log l
   where l.workspace_id = v_ws and l.action = 'attach' and l.called_at >= v_day_start
     and (l.files is not null or l.called_at > pg_catalog.now() - interval '10 minutes');
  if v_files + v_photos > 30 or v_bytes + v_size > 1073741824 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return pg_catalog.jsonb_build_object('again', false,
    'log_id', private.app_mcp_write_note(v_ws, 'web2_outfit_add', 'outfit', null, v_day, 'attach', pg_catalog.jsonb_build_object('source', v_source, 'sums', v_sums), null, null, null), 'day', v_day);
end
$$;
revoke all on function private.app_mcp_w_outfit_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_outfit_add(jsonb) to authenticated;

-- 아래 일곱 함수는 앞 판 원문에 입은 옷 갈래만 더한 것이다(적용 전에 앞 판 원문 해시를 확인했다).
create or replace function private.app_mcp_w_life_row(p_ws uuid, p_kind text, p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case p_kind when 'habit' then (
    select pg_catalog.jsonb_build_object('id', e.id, 'version', e.updated_at, 'day', e.day, 'slot', e.data ->> 'slot', 'estimated', e.estimated,
             'photos', case when pg_catalog.jsonb_typeof(e.photo) = 'array' then pg_catalog.jsonb_array_length(e.photo) else 0 end,
             'habit', (select t.name from public.app_repeat_tracks t where t.id = e.track_id),
             'items', (select pg_catalog.jsonb_agg(i.v ->> 'name' order by i.ord) from pg_catalog.jsonb_array_elements(e.data -> 'items') with ordinality as i(v, ord)),
             'total', (select pg_catalog.jsonb_build_object('kcal', pg_catalog.sum((i.v ->> 'kcal')::numeric), 'carb_g', pg_catalog.sum((i.v ->> 'carb_g')::numeric),
                                'protein_g', pg_catalog.sum((i.v ->> 'protein_g')::numeric), 'fat_g', pg_catalog.sum((i.v ->> 'fat_g')::numeric))
                         from pg_catalog.jsonb_array_elements(e.data -> 'items') as i(v)))
      from public.app_repeat_entries e
     where e.id = p_id and e.workspace_id = p_ws and e.kind = 'meal' and e.deleted_at is null)
  when 'plant_record' then (
    select pg_catalog.jsonb_build_object('id', t.id, 'version', t.updated_at, 'day', t.day, 'photos', pg_catalog.jsonb_array_length(t.photo_files),
             'plant', coalesce((select p.v - 'past' - 'last' from pg_catalog.jsonb_array_elements(private.app_mcp_w_life_plants(p_ws)) as p(v) where p.v ->> 'id' = t.note_id::text),
                               pg_catalog.jsonb_build_object('id', t.note_id)))
      from public.app_note_timeline t
     where t.id = p_id and t.workspace_id = p_ws and t.deleted_at is null)
  when 'outfit' then (
    select pg_catalog.jsonb_build_object('id', n.id, 'version', n.updated_at, 'day', n.metadata #> '{wardrobe,worn,0}', 'photos', pg_catalog.jsonb_array_length(n.attachments))
      from public.app_notes n
     where n.id = p_id and n.workspace_id = p_ws and n.kind = 'note' and n.deleted_at is null and n.metadata #> '{wardrobe,shot}' = 'true'::jsonb) end
$$;
revoke all on function private.app_mcp_w_life_row(uuid, text, uuid) from public, anon, service_role;
grant execute on function private.app_mcp_w_life_row(uuid, text, uuid) to authenticated;

create or replace function public.app_mcp_life_commit(p_log_id uuid, p_user_id uuid, p_files jsonb, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_c public.app_mcp_clients%rowtype;
  v_vals jsonb;
  v_ws uuid;
  v_n integer;
  v_size bigint;
  v_bytes bigint;
  v_ids jsonb;
  v_att jsonb;
  v_note public.app_notes%rowtype;
  v_note_id uuid;
  v_track uuid;
  v_data jsonb;
  v_memo text := p_data ->> 'memo';
  v_row public.app_note_timeline%rowtype;
  v_old jsonb;
  v_new jsonb;
  v_text text;
  v_all jsonb;
  v_id uuid;
  v_after timestamptz;
  v_action text := 'create';
  v_done uuid;
  v_same jsonb;
  v_root uuid;
  v_folder uuid;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if p_log_id is null or p_user_id is null or pg_catalog.jsonb_typeof(p_files) is distinct from 'array' or pg_catalog.jsonb_typeof(p_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_n := pg_catalog.jsonb_array_length(p_files);
  if v_n > 4 or exists (select 1 from pg_catalog.jsonb_array_elements(p_files) as f(v)
      where pg_catalog.jsonb_typeof(f.v) <> 'object' or (f.v - 'drive_file_id' - 'file_name' - 'mime_type' - 'size_bytes' - 'taken_at') <> '{}'::jsonb
         or coalesce(f.v ->> 'drive_file_id', '') !~ '^[A-Za-z0-9_-]{1,255}$' or f.v ->> 'mime_type' is distinct from 'image/jpeg'
         or pg_catalog.char_length(coalesce(f.v ->> 'file_name', '')) not between 1 and 255
         or pg_catalog.jsonb_typeof(f.v -> 'size_bytes') is distinct from 'number' or (f.v ->> 'size_bytes') !~ '^[1-9][0-9]{0,6}$'
         or (f.v ? 'taken_at' and coalesce(f.v ->> 'taken_at', '') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$'))
     or (select pg_catalog.count(distinct f.v ->> 'drive_file_id') from pg_catalog.jsonb_array_elements(p_files) as f(v)) <> v_n then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select coalesce(pg_catalog.sum((f.v ->> 'size_bytes')::bigint), 0), coalesce(pg_catalog.jsonb_agg(f.v -> 'drive_file_id' order by f.ord), '[]'::jsonb)
    into v_size, v_ids from pg_catalog.jsonb_array_elements(p_files) with ordinality as f(v, ord);
  if v_size > 8388608 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;

  select l.* into v_log from public.app_mcp_write_log l where l.id = p_log_id for update;
  select b.vals into v_vals from public.app_mcp_write_before b where b.log_id = p_log_id;
  if v_log.id is null or v_log.action <> 'attach' or v_log.tool not in ('web2_meal_add', 'web2_plant_record_add', 'web2_outfit_add') or v_log.target_day is null or v_vals is null
     or v_log.files is not null or v_log.target_id is not null or v_log.undone_at is not null or v_log.called_at < pg_catalog.now() - interval '10 minutes' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  v_ws := v_log.workspace_id;
  -- 서버 키 호출이라 auth.uid()가 없다: 주인·운영자 기능은 표를 직접 본다(app_mcp_attach_commit과 같음).
  if not exists (select 1 from public.app_workspace_members m where m.workspace_id = v_ws and m.user_id = p_user_id and m.role = 'owner')
     or (select pg_catalog.count(*) from public.app_operator_features f where f.workspace_id = v_ws and f.feature in ('mcp_write', 'life')) <> 2 then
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

  -- 같은 요청이 잇달아 두 번 오면 한 번만: 줄을 세우고, 10분 안에 같은 요청으로 저장한 기록이 살아 있으면 그것을 답한다(이 시도 줄은 읽기 줄로).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_mcp_life_commit:' || v_ws::text, 0));
  select l.target_id into v_done from public.app_mcp_write_log l join public.app_mcp_write_before b on b.log_id = l.id
   where l.workspace_id = v_ws and l.tool = v_log.tool and l.id <> v_log.id and l.action = 'attach' and l.files is not null and l.undone_at is null
     and l.called_at > pg_catalog.now() - interval '10 minutes' and b.vals ->> 'source' = v_vals ->> 'source'
     and private.app_mcp_w_life_row(v_ws, l.kind, l.target_id) is not null
   order by l.called_at desc limit 1;
  if v_done is not null then
    update public.app_mcp_write_log l set action = 'read', target_id = v_done where l.id = v_log.id;
    return private.app_mcp_w_life_row(v_ws, v_log.kind, v_done) || pg_catalog.jsonb_build_object('again', true);
  end if;

  if v_log.kind = 'outfit' then
    if p_data <> '{}'::jsonb or v_n = 0 or v_n <> pg_catalog.jsonb_array_length(v_vals -> 'sums') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    -- 같은 사진이 거의 함께 와서 앞의 것이 먼저 저장됐다: 같은 날 한 기록이면 그것을 답하고, 섞였으면 저장하지 않는다(다시 부르면 확인 함수가 무엇이 이미 있는지 답한다).
    v_same := private.app_mcp_w_outfit_same(v_ws, v_vals -> 'sums');
    if v_same <> '[]'::jsonb then
      if pg_catalog.jsonb_array_length(v_same) = v_n and v_same -> 0 ->> 'day' = v_log.target_day::text then
        v_done := (v_same -> 0 ->> 'id')::uuid;
        update public.app_mcp_write_log l set action = 'read', target_id = v_done where l.id = v_log.id;
        return private.app_mcp_w_life_row(v_ws, 'outfit', v_done) || pg_catalog.jsonb_build_object('again', true);
      end if;
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    -- 앱의 [+ 입은 옷]과 같은 자리·모양(life-wardrobe-data.js outfitPlace·createShot, wardrobe-shot-model.mjs shotTitle): '옷장 › 코디' 폴더의 노트 하나. '코디' 폴더가 없으면 앱처럼 맨 뒤에 만든다.
    select f.id into v_root from public.app_note_folders f
     where f.workspace_id = v_ws and f.table_view ->> 'life' = 'wardrobe' order by f.sort_order, f.id limit 1;
    if v_root is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    select f.id into v_folder from public.app_note_folders f
     where f.workspace_id = v_ws and f.parent_id = v_root and f.name = '코디' order by f.sort_order, f.id limit 1;
    if v_folder is null then
      insert into public.app_note_folders (workspace_id, parent_id, name, sort_order)
      select v_ws, v_root, '코디', coalesce(pg_catalog.max(f.sort_order), 0) + 1024 from public.app_note_folders f where f.workspace_id = v_ws and f.parent_id = v_root
      returning id into v_folder;
    end if;
    insert into public.app_notes (workspace_id, kind, title, raw_text, metadata, attachments)
    values (v_ws, 'note', pg_catalog.to_char(v_log.target_day, 'FMMM"월 "FMDD"일 입은 옷"'), '',
            pg_catalog.jsonb_build_object('folder_id', v_folder, 'folder', '코디',
              'wardrobe', pg_catalog.jsonb_build_object('shot', true, 'worn', pg_catalog.jsonb_build_array(v_log.target_day), 'outfit', '[]'::jsonb)), p_files)
    returning id, updated_at into v_id, v_after;
    v_note_id := v_id;
  elsif v_log.kind = 'habit' then
    v_track := (v_vals ->> 'track_id')::uuid;
    v_data := pg_catalog.jsonb_build_object('slot', v_vals -> 'slot', 'items', coalesce(p_data -> 'items', 'null'::jsonb));
    if (p_data - 'items' - 'estimated') <> '{}'::jsonb or pg_catalog.jsonb_typeof(p_data -> 'estimated') is distinct from 'boolean'
       or not coalesce(private.app_repeat_data_ok('meal', v_data), false) or v_data -> 'items' = '[]'::jsonb then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if not exists (select 1 from public.app_repeat_tracks t where t.id = v_track and t.workspace_id = v_ws and t.shape = 'meal' and t.archived_at is null and t.deleted_at is null) then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_n > 0 then
      -- 사진은 앱의 식사 사진과 같이 그날 일기에 붙는다. 일기가 없으면 앱의 '사진만 든 날'과 같은 빈 글 일기를 만든다.
      for i in 1..3 loop
        select n.* into v_note from public.app_notes n
         where n.workspace_id = v_ws and n.kind = 'diary' and n.journal_day = v_log.target_day and n.deleted_at is null for update;
        exit when v_note.id is not null;
        insert into public.app_notes (workspace_id, kind, journal_day, raw_text, attachments, ai_export_allowed)
        values (v_ws, 'diary', v_log.target_day, '', p_files, true) on conflict do nothing returning id into v_note_id;
        exit when v_note_id is not null;
      end loop;
      if v_note_id is not null then
        v_vals := v_vals || '{"diary_new": true}'::jsonb;
      elsif v_note.id is null then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    end if;
    v_vals := v_vals || pg_catalog.jsonb_build_object('check_new',
      not exists (select 1 from public.app_repeat_checks k where k.track_id = v_track and k.day = v_log.target_day));
  else
    if (p_data - 'memo') <> '{}'::jsonb or (v_n = 0 and v_memo is null) or v_memo = '' or pg_catalog.char_length(v_memo) > 1000 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select n.* into v_note from public.app_notes n
     where n.id = (v_vals ->> 'note_id')::uuid and n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null and n.parent_note_id is null for update;
    if v_note.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
  end if;

  if v_n > 0 and v_note_id is null then
    v_att := case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then v_note.attachments else '[]'::jsonb end;
    if v_log.kind = 'habit' and pg_catalog.jsonb_array_length(v_att) + v_n > 20 then
      raise exception using errcode = '22023', message = 'TOO_MANY';
    end if;
    if exists (select 1 from pg_catalog.jsonb_array_elements(v_att) as a(v) where v_ids ? (a.v ->> 'drive_file_id')) then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    update public.app_notes n set attachments = v_att || p_files, updated_at = pg_catalog.clock_timestamp() where n.id = v_note.id;
  end if;
  v_note_id := coalesce(v_note_id, v_note.id);

  if v_log.kind = 'habit' then
    insert into public.app_repeat_entries (workspace_id, track_id, day, kind, data, photo, estimated, source)
    values (v_ws, v_track, v_log.target_day, 'meal', v_data,
            (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('src', 'att', 'id', v_note_id::text || ':' || x.id) order by x.ord)
               from pg_catalog.jsonb_array_elements_text(v_ids) with ordinality as x(id, ord)),
            (p_data ->> 'estimated')::boolean, 'claude')
    returning id, updated_at into v_id, v_after;
  elsif v_log.kind = 'plant_record' then
    if v_n > 0 then
      -- 앱과 같은 자리(note-timeline-model.mjs placeEntry): 그 날짜의 사진·영상이 든 기록 → 가장 최근 기록에 더하고, 없거나 상한을 넘으면 새 기록.
      select t.* into v_row from public.app_note_timeline t
       where t.note_id = v_note_id and t.day = v_log.target_day and t.deleted_at is null
       order by (t.photo_files <> '[]'::jsonb or coalesce(t.pieces @> '[{"t": "video"}]'::jsonb, false)) desc, t.created_at desc
       limit 1 for update;
    end if;
    if v_row.id is not null then
      if v_memo is not null and pg_catalog.strpos(E'\n' || coalesce(v_row.memo, '') || E'\n', E'\n' || v_memo || E'\n') > 0 then
        v_memo := null;
      end if;
      v_old := coalesce(v_row.pieces, private.app_mcp_w_life_pieces(v_row.memo, v_row.photo_files));
      v_new := v_old || private.app_mcp_w_life_pieces(v_memo, '[]'::jsonb) || private.app_mcp_w_life_pieces(null, v_ids);
      v_all := v_row.photo_files || v_ids;
      v_text := pg_catalog.concat_ws(E'\n', v_row.memo, v_memo);
      v_text := nullif(v_text, '');
      -- 조각이 글·사진 칸과 어긋난 옛 줄(앱은 그릴 때 맞춘다)에는 더하지 않는다.
      if pg_catalog.jsonb_array_length(v_all) <= 20 and pg_catalog.jsonb_array_length(v_new) <= 80 and coalesce(pg_catalog.char_length(v_text), 0) <= 1000
         and pg_catalog.octet_length(v_new::text) <= 24576
         and (select pg_catalog.string_agg(coalesce(o.v ->> 'text', o.v ->> 'memo'), E'\n' order by o.ord) from pg_catalog.jsonb_array_elements(v_old) with ordinality as o(v, ord))
             is not distinct from v_row.memo
         and (select coalesce(pg_catalog.jsonb_agg(o.v -> 'id' order by o.ord) filter (where o.v ->> 't' = 'photo'), '[]'::jsonb) from pg_catalog.jsonb_array_elements(v_old) with ordinality as o(v, ord))
             = v_row.photo_files then
        update public.app_note_timeline t
           set photo_files = v_all, memo = v_text, pieces = case when v_new <> private.app_mcp_w_life_pieces(v_text, v_all) then v_new end
         where t.id = v_row.id
         returning t.id, t.updated_at into v_id, v_after;
        v_action := 'append';
        v_vals := v_vals || pg_catalog.jsonb_build_object('before', pg_catalog.jsonb_build_object('memo', v_row.memo, 'photo_files', v_row.photo_files, 'pieces', v_row.pieces));
      end if;
    end if;
    if v_id is null then
      -- 앱의 [+ 기록] 판에 글을 쓰고 사진을 더한 것과 같은 차례(글 → 사진). 옛 칸만으로 같은 모양이면 pieces는 비운다(packPieces와 같음).
      v_new := private.app_mcp_w_life_pieces(v_memo, '[]'::jsonb) || private.app_mcp_w_life_pieces(null, v_ids);
      insert into public.app_note_timeline (note_id, workspace_id, day, memo, photo_files, pieces, source)
      values (v_note_id, v_ws, v_log.target_day, v_memo, v_ids, case when v_new <> private.app_mcp_w_life_pieces(v_memo, v_ids) then v_new end, 'claude')
      returning id, updated_at into v_id, v_after;
    end if;
  end if;

  -- 기록에는 이름·음식·글 없이 id·종류·크기·원본 표시만. 되돌리기에 쓸 값은 화면(일반 로그인)만 읽는 표에.
  update public.app_mcp_write_log l
     set target_id = v_id, after_version = v_after, file_bytes = nullif(v_size, 0),
         files = (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('drive_file_id', f.v -> 'drive_file_id', 'mime_type', f.v -> 'mime_type', 'size_bytes', f.v -> 'size_bytes',
                                                         'source', case v_log.kind when 'outfit' then pg_catalog.to_jsonb('sha256:' || (v_vals -> 'sums' ->> (f.ord - 1)::integer)) else v_vals -> 'source' end) order by f.ord), '[]'::jsonb) from pg_catalog.jsonb_array_elements(p_files) with ordinality as f(v, ord))
   where l.id = v_log.id;
  update public.app_mcp_write_before b set vals = v_vals || pg_catalog.jsonb_build_object('note_id', v_note_id) where b.log_id = v_log.id;
  return private.app_mcp_w_life_row(v_ws, v_log.kind, v_id) || pg_catalog.jsonb_build_object('again', false, 'action', v_action);
end
$$;
revoke all on function public.app_mcp_life_commit(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.app_mcp_life_commit(uuid, uuid, jsonb, jsonb) to service_role;

create or replace function private.app_mcp_w_photo_upload(p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_key text;
  v_uid uuid := (select auth.uid());
  v_tool text := case p_args ->> 'use' when 'meal' then 'web2_meal_add' when 'plant' then 'web2_plant_record_add' when 'outfit' then 'web2_outfit_add' end;
  v_kind text := case p_args ->> 'use' when 'meal' then 'habit' when 'plant' then 'plant_record' when 'outfit' then 'outfit' end;
  v_count integer;
  v_ids uuid[];
  v_out jsonb := '[]'::jsonb;
  v_log uuid;
  v_id uuid;
  v_ticket text;
  v_until timestamptz := pg_catalog.now() + interval '5 minutes';
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  v_ws := private.app_mcp_write_gate('web2_photo_upload');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_key := private.app_mcp_write_check(false) ->> 'client_key';
  perform private.app_mcp_w_keys(p_args, array['use', 'count', 'ids']);
  if v_tool is null or v_key is null or (p_args ? 'count' and p_args ? 'ids') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  if p_args ? 'ids' then
    if pg_catalog.jsonb_typeof(p_args -> 'ids') <> 'array' or pg_catalog.jsonb_array_length(p_args -> 'ids') not between 1 and 4
       or exists (select 1 from pg_catalog.jsonb_array_elements(p_args -> 'ids') as x(v)
                   where pg_catalog.jsonb_typeof(x.v) <> 'string' or x.v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    -- 남의 것·다른 연결 것·다른 용도·시간 지난 것·없는 것은 모두 똑같이 gone.
    select pg_catalog.jsonb_agg(case
             when u.id is null or (u.stored_at is null and (u.claimed_at is not null or u.expires_at <= pg_catalog.now())) then pg_catalog.jsonb_build_object('id', x.id, 'state', 'gone')
             when u.stored_at is null then pg_catalog.jsonb_build_object('id', x.id, 'state', 'waiting')
             else pg_catalog.jsonb_build_object('id', x.id, 'state', case when u.used_at is null then 'ready' else 'used' end, 'sum', u.sum, 'size_bytes', u.size_bytes,
                    'taken_at', pg_catalog.to_char(u.taken_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) end order by x.ord)
      into v_out
      from pg_catalog.jsonb_array_elements_text(p_args -> 'ids') with ordinality as x(id, ord)
      left join public.app_mcp_photo_uploads u on u.id = x.id::uuid and u.workspace_id = v_ws and u.user_id = v_uid and u.client_key = v_key and u.tool = v_tool
            and u.created_at > pg_catalog.now() - interval '1 hour' and private.app_mcp_photo_conn(v_ws, v_uid, v_key, u.created_at) = 'ok';
    perform private.app_mcp_write_note(v_ws, 'web2_photo_upload', v_kind, null, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('photos', v_out);
  end if;

  v_count := private.app_tgb_int(p_args, 'count', 1, 4, 1);
  -- 한 연결이 한 시간에 받는 표는 40개까지. 하루 파일 상한(30개·1 GB)에 이미 닿았으면 표도 주지 않는다. 문지기가 연결 줄을 잠가 함께 와도 차례로 센다.
  if (select pg_catalog.count(*) from public.app_mcp_photo_uploads u
       where u.workspace_id = v_ws and u.client_key = v_key and u.created_at > pg_catalog.now() - interval '1 hour') + v_count > 40
     or (select coalesce(pg_catalog.sum(pg_catalog.jsonb_array_length(l.files)), 0) + v_count > 30 or coalesce(pg_catalog.sum(l.file_bytes), 0) >= 1073741824
           from public.app_mcp_write_log l where l.workspace_id = v_ws and l.action = 'attach' and l.called_at >= v_day_start and l.files is not null) then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  v_log := private.app_mcp_write_note(v_ws, 'web2_photo_upload', v_kind, null, null, 'read', null, v_count, 0, null);
  for i in 1..v_count loop
    -- 추측할 수 없는 값(난수 244비트). 원문은 이 답에만 있고 표에는 해시만 남는다.
    v_ticket := pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
    insert into public.app_mcp_photo_uploads (workspace_id, user_id, client_key, tool, log_id, ticket_hash, expires_at)
    values (v_ws, v_uid, v_key, v_tool, v_log, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_ticket, 'UTF8')), 'hex'), v_until)
    returning id into v_id;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('photo_id', v_id, 'ticket', v_ticket));
  end loop;
  return pg_catalog.jsonb_build_object('use', p_args -> 'use', 'expires_at', v_until, 'tickets', v_out);
end
$$;
revoke all on function private.app_mcp_w_photo_upload(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_photo_upload(jsonb) to authenticated;

create or replace function public.app_mcp_photo_take(p_log_id uuid, p_user_id uuid, p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_state text;
  v_out jsonb;
begin
  select l.* into v_log from public.app_mcp_write_log l where l.id = p_log_id;
  if v_log.id is null or v_log.action <> 'attach' or v_log.tool not in ('web2_meal_add', 'web2_plant_record_add', 'web2_outfit_add')
     or v_log.files is not null or v_log.target_id is not null or v_log.called_at < pg_catalog.now() - interval '10 minutes' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  v_state := private.app_mcp_photo_conn(v_log.workspace_id, p_user_id, v_log.client_key, v_log.called_at);
  if v_state <> 'ok' then
    raise exception using errcode = 'PT403', message = v_state;
  end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', u.id, 'data', pg_catalog.replace(pg_catalog.encode(u.data, 'base64'), E'\n', '')) order by x.ord)
    into v_out
    from pg_catalog.unnest(p_ids) with ordinality as x(id, ord)
    join public.app_mcp_photo_uploads u on u.id = x.id
   where u.workspace_id = v_log.workspace_id and u.user_id = p_user_id and u.client_key = v_log.client_key and u.tool = v_log.tool
     and u.data is not null and u.used_at is null and u.created_at > pg_catalog.now() - interval '1 hour'
     and private.app_mcp_photo_conn(u.workspace_id, u.user_id, u.client_key, u.created_at) = 'ok';
  if v_out is null or pg_catalog.jsonb_array_length(v_out) <> pg_catalog.cardinality(p_ids) then
    raise exception using errcode = 'P0002', message = 'PHOTO_GONE';
  end if;
  return v_out;
end
$$;
revoke all on function public.app_mcp_photo_take(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.app_mcp_photo_take(uuid, uuid, uuid[]) to service_role;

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

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_life_row(uuid,text,uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '83f703c997c91681bc6729f86963ab9f') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '8ec42b8b61ad9a1ce6a4446b25bc2d3c') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_photo_upload(jsonb)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '4f06a4e5c00c82e165bbf02ba1ae19fa') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_photo_take(uuid,uuid,uuid[])') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '5752972031c9cb628c5b81e34bc802fe') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '8142dde00d3d941e0ceef46074383467') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'c762bd818790ea56fb9717423cefb4e1') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ef3a1259767adca983d955642bdc6841') = 1))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_outfit_same(uuid,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '28e4a5cd953440d31513205931e8772c') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_outfit_add(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '5dcec262fc253ba9a0c65e7902950911') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_outfit_same(uuid,jsonb)', 'private.app_mcp_w_outfit_add(jsonb)', 'private.app_mcp_w_life_row(uuid,text,uuid)', 'private.app_mcp_w_photo_upload(jsonb)', 'private.app_mcp_write_ext_tools()', 'private.app_mcp_write_ext(text,jsonb)', 'public.app_mcp_write_undo_ext(uuid)']) h) and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 7)
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)', 'public.app_mcp_photo_take(uuid,uuid,uuid[])']) h) and has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 2)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_outfit_add(jsonb)') and p.prosrc like '%private.app_mcp_write_gate(''web2_outfit_add'')%') = 1)
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 128 and pg_get_constraintdef(c.oid) like '%''web2_outfit_add''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 44 and pg_get_constraintdef(c.oid) like '%''outfit''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_photo_uploads') and c.conname = 'app_mcp_photo_uploads_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 6 and pg_get_constraintdef(c.oid) like '%''web2_outfit_add''%') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_outfit%') = 1)
     and (((select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.app_notes') and t.tgname = 'app_notes_a_trash_before_delete' and t.tgenabled = 'O') = 1 and (select count(*) from pg_class c where c.oid in (to_regclass('public.app_notes'), to_regclass('public.app_note_folders'), to_regclass('public.app_mcp_photo_uploads')) and c.relrowsecurity) = 3))
     and ((not has_table_privilege('authenticated', to_regclass('public.app_mcp_photo_uploads'), 'select') and not has_table_privilege('service_role', to_regclass('public.app_mcp_photo_uploads'), 'select') and not has_table_privilege('anon', to_regclass('public.app_notes'), 'select')))) then
    raise exception 'MCP_OUTFIT_ADD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270201001000', 'mcp_outfit_add', array['MCP outfit photo: one bundle tool web2_outfit_add behind the existing write entry, one more purpose for the photo ticket. Two invoker functions (find a photo already saved by content hash, check before upload). The service-role save function makes the same wardrobe note the app makes, undo sends it to trash. Tool name check 63 to 64, log kind check plus outfit, photo ticket tool check plus one. No table, column, policy, RLS, table grant, new definer function, gate or anon/PUBLIC privilege change.']);
commit;
