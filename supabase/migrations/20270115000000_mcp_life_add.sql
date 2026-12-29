begin;
-- AI 연결로 식사·식물 사진 기록 올리기(요청 #5407·#5408, 설계 docs/design/mcp-claude-write.md 16절).
-- 무엇: 쓰기 묶음에 도구 이름 둘(web2_meal_add 식사, web2_plant_record_add 식물 기록)을 더한다. 업무 자료 올리기(20270110000000)와 같은 두 걸음이다.
--   ① private.app_mcp_w_life_add(INVOKER): 있는 입구 public.app_mcp_write로 불린다(새 REST 입구·요청 전 함수(L1) 목록 바꿈 없음). 문지기·대상·상한 확인과 기록 1행. 대상이 하나로 정해지지 않으면 후보만 답한다.
--   ② public.app_mcp_life_commit(DEFINER, service_role만): basket-files가 사진을 올린 뒤 같은 기록 행으로만 사진 붙이기 + 기록 한 줄을 만든다.
--      서버 키가 꼭 필요한 까닭: 위임 열쇠로 열면 아무 Drive id나 사진으로 넣을 수 있다(첨부·업무 자료와 같은 이유).
--   도우미 셋(INVOKER): private.app_mcp_w_life_plants(식물 이름·번호), private.app_mcp_w_life_row(답에 담을 한 줄), private.app_mcp_w_life_pieces(글·사진 → 조각).
--   되돌리기 public.app_mcp_write_undo_ext(화면 전용)에 갈래 하나: 올린 기록은 휴지통 칸으로(더한 것은 더하기 전 값으로), 붙인 사진은 떼고, 이 올리기가 만든 빈 일기·'했음'은 푼다.
-- 저장 자리는 앱과 같다: 식사 = app_repeat_entries(사진은 그날 일기 첨부), 식물 = app_note_timeline(사진은 식물 노트 첨부). 칸 source만 'claude'(두 표가 처음부터 받는 값).
-- 지키는 것: 위임 열쇠·주인·연결 켜짐·쓰기 스위치·기능 mcp_write(문지기 그대로) + 기능 life, 1분 10번, 하루 30개·1 GB(노트 첨부·업무 자료와 함께 셈), 한 번에 4장·8 MB, 일기 잠금·잠근 식물 폴더, 봇 연결은 못 씀.
-- 안 하는 것: 표·칸·정책·RLS·표 권한 변경, anon·PUBLIC 권한, 문지기 변경, 지우기 도구, rtw_* 없음.
-- DB만 먼저 들어가도 지금 앱·연결은 그대로 돈다(도구 목록은 Edge mcp-read가 정한다).
-- 짝: docs/20270115000000_mcp_life_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270115000000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20270110000000' and name = 'mcp_library_add') or (version = '20261226040000' and name = 'tg_bot_life') or (version = '20261220110000' and name = 'note_timeline_pieces') or (version = '20261213120000' and name = 'repeat_meal_photo_goal') or (version = '20261213030000' and name = 'repeat_track_trash')) = 5)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ab11db787524176391c1d48406ecbf46') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'df6b95027ed7401890cd83fc9809d480') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '0528d0451702b3ccdec96a2a6a0d53b8') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.prosrc like '%private.app_mcp_write_ext(p_tool, %') = 1)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 112 and pg_get_constraintdef(c.oid) like '%''web2_library_add_drive_file''%') = 1)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and ((c.conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) like '%''habit''%' and pg_get_constraintdef(c.oid) like '%''plant_record''%') or (c.conname = 'app_mcp_write_log_action_check' and pg_get_constraintdef(c.oid) like '%''attach''%'))) = 2)
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_workspace_has_feature(uuid,text)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_mcp_w_text(jsonb,text,integer,boolean)', 'private.app_tgb_int(jsonb,text,bigint,bigint,bigint)', 'private.app_mcp_w_tgb_life_day(jsonb,text)', 'private.app_mcp_w_tgb_plant_ctx(uuid)', 'private.app_mcp_note_locks()', 'private.app_mcp_w_diary_locked()', 'private.app_repeat_data_ok(text,jsonb)']) h where to_regprocedure(h) is not null) = 11)
     and (not exists (select 1 from unnest(array['private.app_mcp_w_life_plants(uuid)', 'private.app_mcp_w_life_row(uuid,text,uuid)', 'private.app_mcp_w_life_pieces(text,jsonb)', 'private.app_mcp_w_life_add(text,jsonb)', 'public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)']) h where to_regprocedure(h) is not null))
     and ((select count(*) from pg_attribute a where not a.attisdropped and ((a.attrelid = to_regclass('public.app_repeat_entries') and a.attname in ('photo', 'estimated', 'source', 'deleted_at')) or (a.attrelid = to_regclass('public.app_note_timeline') and a.attname in ('photo_files', 'pieces', 'source', 'deleted_at')) or (a.attrelid = to_regclass('public.app_notes') and a.attname in ('attachments', 'journal_day', 'props', 'parent_note_id')))) = 12)
     and ((select count(*) from pg_trigger t where t.tgenabled = 'O' and ((t.tgrelid = to_regclass('public.app_repeat_entries') and t.tgname in ('app_repeat_entries_before', 'app_repeat_entries_a_kind')) or (t.tgrelid = to_regclass('public.app_note_timeline') and t.tgname = 'app_note_timeline_before'))) = 3)
     and ((select count(*) from pg_class c where c.oid in (to_regclass('public.app_notes'), to_regclass('public.app_repeat_entries'), to_regclass('public.app_repeat_checks'), to_regclass('public.app_note_timeline'), to_regclass('public.app_mcp_write_before')) and c.relrowsecurity) = 5)) then
    raise exception 'MCP_LIFE_ADD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 호출 기록이 받는 도구 이름 둘을 더한다(56 → 58, 앞 목록은 그대로).
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'web2_meal_add', 'web2_plant_record_add', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));

-- 식물 목록 한 곳: 이름·번호·지난 식물 표시. 폴더·칸 찾기는 봇 도구와 같은 도우미(app_mcp_w_tgb_plant_ctx), 번호 칸은 앱(life-plants-model.mjs numberOf)과 같이 이름 '번호'·종류 autonum.
create function private.app_mcp_w_life_plants(p_ws uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive ctx as (
    select private.app_mcp_w_tgb_plant_ctx(p_ws) as v
  ), chain as (
    select f.id, f.parent_id, f.props_def, 0 as up from public.app_note_folders f, ctx where f.id = (ctx.v ->> 'root')::uuid and f.workspace_id = p_ws
    union all
    select f.id, f.parent_id, f.props_def, c.up + 1 from public.app_note_folders f join chain c on f.id = c.parent_id where c.up < 50 and f.workspace_id = p_ws
  ), num as (
    select p.v ->> 'id' as id
      from chain c cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(c.props_def) = 'array' then c.props_def else '[]'::jsonb end) with ordinality as p(v, ord)
     where p.v ->> 'name' = '번호' and p.v ->> 'type' = 'autonum' and coalesce(p.v ->> 'removed', '') <> 'true'
     order by c.up desc, p.ord limit 1
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'name', n.title, 'number', n.props ->> (select num.id from num),
           'past', coalesce(n.props ->> (ctx.v ->> 'reason'), '') <> '', 'last', n.updated_at)), '[]'::jsonb)
    from ctx join public.app_notes n on (ctx.v -> 'tree') ? (n.metadata ->> 'folder_id')
   where n.workspace_id = p_ws and n.kind = 'note' and n.deleted_at is null and n.parent_note_id is null
$$;
revoke all on function private.app_mcp_w_life_plants(uuid) from public, anon, service_role;
grant execute on function private.app_mcp_w_life_plants(uuid) to authenticated;

-- 기록 한 줄 → 답에 담을 만큼만(올린 뒤 확인·같은 요청이 또 왔을 때 같은 모양). 휴지통 줄이면 null.
create function private.app_mcp_w_life_row(p_ws uuid, p_kind text, p_id uuid)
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
     where t.id = p_id and t.workspace_id = p_ws and t.deleted_at is null) end
$$;
revoke all on function private.app_mcp_w_life_row(uuid, text, uuid) from public, anon, service_role;
grant execute on function private.app_mcp_w_life_row(uuid, text, uuid) to authenticated;

-- 글·사진 → 기록 조각(앱 note-timeline-pieces.mjs legacyPieces와 같음: 사진들 + 글은 마지막 사진의 설명, 사진이 없으면 글 하나).
create function private.app_mcp_w_life_pieces(p_memo text, p_photos jsonb)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select case when pg_catalog.jsonb_array_length(p_photos) = 0 then
           case when p_memo is null then '[]'::jsonb else pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('t', 'text', 'text', p_memo)) end
         else (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('t', 'photo', 'id', x.id)
                        || case when p_memo is not null and x.ord = pg_catalog.jsonb_array_length(p_photos) then pg_catalog.jsonb_build_object('memo', p_memo) else '{}'::jsonb end order by x.ord)
                 from pg_catalog.jsonb_array_elements_text(p_photos) with ordinality as x(id, ord)) end
$$;
revoke all on function private.app_mcp_w_life_pieces(text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_life_pieces(text, jsonb) to authenticated;

-- 올리기 확인(위임 열쇠, basket-files가 Drive에 손대기 전에 같은 열쇠로 부른다): 문지기·대상·두 번 올림·상한을 보고 기록 1행(시도)을 남긴다. 식사·식물 기록은 만들지 않는다.
-- 대상이 하나로 정해지지 않으면 {need: 까닭, candidates: 후보}만 답한다(시도 줄 없음, 읽기 줄 1행 — 1분 상한에는 센다).
create function private.app_mcp_w_life_add(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_kind text := case p_tool when 'web2_meal_add' then 'habit' when 'web2_plant_record_add' then 'plant_record' end;
  v_source text;
  v_day date;
  v_photos integer;
  v_size bigint;
  v_slot text;
  v_want text;
  v_key text;
  v_ctx jsonb;
  v_all jsonb;
  v_hit jsonb;
  v_need text;
  v_cand jsonb := '[]'::jsonb;
  v_vals jsonb;
  v_done uuid;
  v_files bigint;
  v_bytes bigint;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if v_kind is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  perform private.app_mcp_w_keys(p_args, case v_kind when 'habit' then array['source', 'photos', 'size_bytes', 'day', 'slot', 'habit', 'add_to_full_day']
    else array['source', 'photos', 'size_bytes', 'day', 'plant'] end);
  v_ws := private.app_mcp_write_gate(p_tool);
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_source := private.app_mcp_w_text(p_args, 'source', 80, false);
  v_photos := private.app_tgb_int(p_args, 'photos', 0, 4, 0);
  v_size := private.app_tgb_int(p_args, 'size_bytes', 0, 1000000000000, 0);
  v_day := private.app_mcp_w_tgb_life_day(p_args, 'day');
  v_slot := private.app_mcp_w_text(p_args, 'slot', 20, false);
  if v_source is null or v_source !~ '^sha256:[0-9a-f]{64}$' or (v_photos = 0) <> (v_size = 0)
     or (v_kind = 'habit' and (v_day is null or v_slot is null or v_slot not in ('breakfast', 'lunch', 'dinner', 'snack')))
     or (p_args ? 'add_to_full_day' and pg_catalog.jsonb_typeof(p_args -> 'add_to_full_day') <> 'boolean') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_size > 8388608 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;

  if v_kind = 'habit' then
    -- 사진은 그날 일기에 붙는다(앱과 같음): 일기를 잠갔으면 AI 연결은 일기에 손대지 않는다(한 줄 더하기와 같은 규칙).
    if v_photos > 0 and private.app_mcp_w_diary_locked() then
      raise exception using errcode = 'PT403', message = 'LOCKED';
    end if;
    v_want := pg_catalog.lower(private.app_mcp_w_text(p_args, 'habit', 40, false));
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'name', t.name) order by t.sort, t.created_at, t.id), '[]'::jsonb) into v_all
      from public.app_repeat_tracks t
     where t.workspace_id = v_ws and t.shape = 'meal' and t.archived_at is null and t.deleted_at is null;
    select coalesce(pg_catalog.jsonb_agg(x.v), '[]'::jsonb) into v_hit from pg_catalog.jsonb_array_elements(v_all) as x(v)
     where v_want is null or pg_catalog.lower(x.v ->> 'name') = v_want or x.v ->> 'id' = v_want;
    if pg_catalog.jsonb_array_length(v_all) = 0 then
      v_need := 'NO_MEAL_HABIT';
    elsif pg_catalog.jsonb_array_length(v_hit) <> 1 then
      v_need := 'WHICH_HABIT';
      v_cand := v_all;
    elsif not coalesce((p_args ->> 'add_to_full_day')::boolean, false)
      -- 앱과 같은 규칙(repeat-meal-model.mjs slotClash): '하루' 기록이 있는 날에 처음 끼니를 넣을 때만 묻는다(겹쳐 셀 수 있음).
      and exists (select 1 from public.app_repeat_entries e where e.track_id = (v_hit -> 0 ->> 'id')::uuid and e.day = v_day and e.deleted_at is null
                     and e.data ->> 'slot' = 'day' and e.data -> 'items' <> '[]'::jsonb)
      and not exists (select 1 from public.app_repeat_entries e where e.track_id = (v_hit -> 0 ->> 'id')::uuid and e.day = v_day and e.deleted_at is null
                         and e.data ->> 'slot' <> 'day' and e.data -> 'items' <> '[]'::jsonb) then
      v_need := 'FULL_DAY_EXISTS';
    end if;
    v_vals := pg_catalog.jsonb_build_object('source', v_source, 'track_id', v_hit -> 0 -> 'id', 'slot', v_slot);
  else
    v_day := coalesce(v_day, (pg_catalog.now() at time zone 'Asia/Seoul')::date);
    v_ctx := private.app_mcp_w_tgb_plant_ctx(v_ws);
    if v_ctx is not null and coalesce(private.app_mcp_note_locks() -> 'covered', '[]'::jsonb) ? (v_ctx ->> 'root') then
      raise exception using errcode = 'PT403', message = 'LOCKED';
    end if;
    v_want := pg_catalog.lower(private.app_mcp_w_text(p_args, 'plant', 200, false));
    v_key := pg_catalog.regexp_replace(v_want, '\s+', '', 'g');
    v_all := private.app_mcp_w_life_plants(v_ws);
    -- 이름(띄어쓰기·대소문자만 무시)·번호·id가 똑같은 것만. 비슷한 이름은 하나뿐이어도 후보로만 알린다(짐작해 저장하지 않음).
    select coalesce(pg_catalog.jsonb_agg(x.v), '[]'::jsonb) into v_hit from pg_catalog.jsonb_array_elements(v_all) as x(v)
     where pg_catalog.lower(pg_catalog.regexp_replace(x.v ->> 'name', '\s+', '', 'g')) = v_key or pg_catalog.lower(x.v ->> 'number') = v_want or x.v ->> 'id' = v_want;
    if v_ctx is null then
      v_need := 'NO_PLANTS';
    elsif v_want is null then
      v_need := 'PLANT_MISSING';
      select coalesce(pg_catalog.jsonb_agg(x.v), '[]'::jsonb) into v_hit from pg_catalog.jsonb_array_elements(v_all) as x(v) where not (x.v ->> 'past')::boolean;
    elsif pg_catalog.jsonb_array_length(v_hit) > 1 then
      v_need := 'PLANT_AMBIGUOUS';
    elsif pg_catalog.jsonb_array_length(v_hit) = 0 or (v_hit -> 0 ->> 'past')::boolean then
      v_need := 'PLANT_NOT_FOUND';
      if pg_catalog.jsonb_array_length(v_hit) = 0 then
        select coalesce(pg_catalog.jsonb_agg(x.v), '[]'::jsonb) into v_hit
          from (select y.v, pg_catalog.lower(pg_catalog.regexp_replace(y.v ->> 'name', '\s+', '', 'g')) as k from pg_catalog.jsonb_array_elements(v_all) as y(v)) x
         where x.k <> '' and (pg_catalog.strpos(x.k, v_key) > 0 or pg_catalog.strpos(v_key, x.k) > 0);
      end if;
    end if;
    if v_need is not null then
      select coalesce(pg_catalog.jsonb_agg(c.v order by c.last desc), '[]'::jsonb) into v_cand
        from (select x.v - 'last' as v, x.v ->> 'last' as last from pg_catalog.jsonb_array_elements(v_hit) as x(v) order by x.v ->> 'last' desc limit 20) c;
    end if;
    v_vals := pg_catalog.jsonb_build_object('source', v_source, 'note_id', v_hit -> 0 -> 'id');
  end if;

  -- 같은 요청을 10분 안에 이미 올렸으면 그 기록을 답한다(사진이 있을 때 Drive에 손대기 전 빠른 길. 마지막 판정은 저장 함수가 한다).
  if v_photos > 0 and v_need is distinct from 'NO_PLANTS' then
    select l.target_id into v_done from public.app_mcp_write_log l
     where l.workspace_id = v_ws and l.tool = p_tool and l.action = 'attach' and l.undone_at is null and l.called_at > pg_catalog.now() - interval '10 minutes'
       and l.files -> 0 ->> 'source' = v_source and private.app_mcp_w_life_row(v_ws, v_kind, l.target_id) is not null
     order by l.called_at desc limit 1;
    if v_done is not null then
      perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_done, null, 'read', null, null, null, null);
      return pg_catalog.jsonb_build_object('again', true, 'row', private.app_mcp_w_life_row(v_ws, v_kind, v_done));
    end if;
  end if;
  if v_need is not null then
    perform private.app_mcp_write_note(v_ws, p_tool, v_kind, null, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('need', v_need, 'candidates', v_cand);
  end if;
  if v_kind = 'habit' and v_photos > 0 and (select pg_catalog.jsonb_array_length(n.attachments) from public.app_notes n
       where n.workspace_id = v_ws and n.kind = 'diary' and n.journal_day = v_day and n.deleted_at is null) + v_photos > 20 then
    raise exception using errcode = '22023', message = 'TOO_MANY';
  end if;

  -- 하루(서울 날짜) 상한은 노트 첨부·업무 자료와 함께 센다: 30개·합계 1 GB(app_mcp_attach_check와 같은 셈).
  select coalesce(pg_catalog.sum(case when l.files is null then 1 else pg_catalog.jsonb_array_length(l.files) end), 0),
         coalesce(pg_catalog.sum(l.file_bytes), 0)
    into v_files, v_bytes
    from public.app_mcp_write_log l
   where l.workspace_id = v_ws and l.action = 'attach' and l.called_at >= v_day_start
     and (l.files is not null or l.called_at > pg_catalog.now() - interval '10 minutes');
  if v_photos > 0 and (v_files + v_photos > 30 or v_bytes + v_size > 1073741824) then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return pg_catalog.jsonb_build_object('again', false,
    'log_id', private.app_mcp_write_note(v_ws, p_tool, v_kind, null, v_day, 'attach', v_vals, null, null, null), 'day', v_day);
end
$$;
revoke all on function private.app_mcp_w_life_add(text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_life_add(text, jsonb) to authenticated;

-- 저장(서버 키 전용 — basket-files가 사진을 올린 뒤에만 부른다). 위임 열쇠로는 못 부르므로 아무 Drive id나 사진으로 넣는 길이 없다.
-- 확인 때 남긴 기록 행(10분 안·아직 안 채움)의 작업공간·날짜·대상에만, 연결·스위치·기능을 다시 보고, 한 트랜잭션으로 사진 붙이기 + 기록 한 줄 + 쓰기 기록.
-- p_data: 식사 {items, estimated}, 식물 {memo}. 모양은 앱이 쓰는 표 검사·트리거가 그대로 본다.
create function public.app_mcp_life_commit(p_log_id uuid, p_user_id uuid, p_files jsonb, p_data jsonb)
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
  if v_log.id is null or v_log.action <> 'attach' or v_log.tool not in ('web2_meal_add', 'web2_plant_record_add') or v_log.target_day is null or v_vals is null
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

  if v_log.kind = 'habit' then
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
  else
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
                                                         'source', v_vals -> 'source') order by f.ord), '[]'::jsonb) from pg_catalog.jsonb_array_elements(p_files) with ordinality as f(v, ord))
   where l.id = v_log.id;
  update public.app_mcp_write_before b set vals = v_vals || pg_catalog.jsonb_build_object('note_id', v_note_id) where b.log_id = v_log.id;
  return private.app_mcp_w_life_row(v_ws, v_log.kind, v_id) || pg_catalog.jsonb_build_object('again', false, 'action', v_action);
end
$$;
revoke all on function public.app_mcp_life_commit(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.app_mcp_life_commit(uuid, uuid, jsonb, jsonb) to service_role;

-- 묶음 도구 이름·갈래·되돌리기: 앞 판(20270110000000_mcp_library_add) 그대로에 둘·갈래 하나씩만 더한다.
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
               'web2_meal_add', 'web2_plant_record_add',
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
  elsif p_tool in ('web2_meal_add', 'web2_plant_record_add') then
    return private.app_mcp_w_life_add(p_tool, p_args);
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
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) or v_log.kind not in ('ledger', 'call', 'family_line', 'cloth', 'document', 'habit', 'plant_record')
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
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '2ae4b4e22afa26e563224a5a9dac72aa') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '142473db7059683f9204a3aa3ef2de77') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '7ea4a992a743fef59da77ad248441777') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_life_plants(uuid)', 'private.app_mcp_w_life_row(uuid,text,uuid)', 'private.app_mcp_w_life_pieces(text,jsonb)', 'private.app_mcp_w_life_add(text,jsonb)']) h) and not p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 4)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_life_add(text,jsonb)') and p.prosrc like '%private.app_mcp_write_gate(p_tool)%') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)') and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 1)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 116 and pg_get_constraintdef(c.oid) like '%''web2_plant_record_add''%') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_meal%' and p.prosrc not like '%web2_plant%') = 1)
     and ((select count(*) from unnest(array['public.app_repeat_entries', 'public.app_repeat_checks', 'public.app_note_timeline']) h where has_table_privilege('service_role', to_regclass(h), 'select,insert,update,delete')) = 0)) then
    raise exception 'MCP_LIFE_ADD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270115000000', 'mcp_life_add', array['MCP meal and plant photo records (requests 5407, 5408): two bundle tools behind the existing write entry public.app_mcp_write (no new REST entry for callers, no pre-request list change). private.app_mcp_w_life_add (invoker) checks gate, feature life, target, repeat request and the shared daily attach caps and leaves one log row, or answers candidates without saving; public.app_mcp_life_commit (definer, service_role only) attaches the uploaded photos to the diary of that day or the plant note and writes one app_repeat_entries or app_note_timeline row for that log row. Three invoker helpers. Undo branch for habit and plant_record attach rows. Tool name check 56 to 58. No table, column, policy, RLS, table grant, gate or anon/PUBLIC privilege change.']);
commit;
