begin;
-- 옷장 관리법(요청 #4185, 사용자 결정 2026-12-25: 한 줄 · Claude 대화로 채움 · 세탁한 날 없음). 설계 docs/design/wardrobe-care.md, docs/design/mcp-claude-write.md 14절.
-- 무엇: AI 연결의 쓰기 묶음에 도구 둘을 더한다. 입구는 있는 public.app_mcp_write 하나 그대로(새 REST 함수·요청 전 함수(L1) 목록 바꿈 없음).
--   web2_clothes_find   옷 찾기(이름·종류·색). 옷마다 지금 네 칸(관리법·재질·브랜드·사이즈) 값과 판. 쓰지 않는다.
--   web2_cloth_care_set 옷 한 벌의 네 칸만 채운다. 값이 든 칸은 replace_fields에 이름을 준 것만 바꾸고, 바꾸기 전 값을 답에 돌려준다.
--   되돌리기: 있는 public.app_mcp_write_undo_ext(화면 전용)에 종류 'cloth' 갈래 하나.
-- 지키는 것: 첫 줄 쓰기 문지기(위임 열쇠·주인·연결 켜짐·쓰기 스위치·기능 mcp_write·1분 10번·하루 100번) + 운영자 기능 life 확인, 모든 함수 INVOKER(주인 RLS·휴지통 숨김 정책 그대로),
--   판 확인(CHANGED), 잠근 폴더 LOCKED, 봇 연결은 못 씀(봇 쓰기 목록 밖), 기록 1행(글 없음)·고치기 전 값 30일.
-- 안 하는 것: 새 표·칸·정책·권한·DEFINER 없음, 폴더의 칸 만들기 없음(칸이 없으면 missing으로 알림), 값 지우기 없음, 쌓인 줄 바꾸기 없음, rtw_* 없음.
-- DB만 먼저 들어가도 지금 연결은 그대로 돈다(도구 목록은 Edge mcp-read가 정하고, 다른 도구의 갈래·기록 검사는 앞 목록 그대로).
-- 짝: docs/20261229090000_cloth_care_mcp.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20261229090000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20261226000000' and name = 'tg_bot_db') or (version = '20261226060000' and name = 'tgb_commitment_close_open') or (version = '20261211080000' and name = 'note_properties') or (version = '20261218091000' and name = 'note_folder_life')) = 4)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'f87b9dd627794b72e6a7c236b23e88f9') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '38cfa058b3bbffecaf55be46e742963f') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1d95746c52cf87da399a36553c9136d1') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.prosrc like '%private.app_mcp_write_ext(p_tool, %') = 1)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 104 and pg_get_constraintdef(c.oid) like '%''tgb_report_add''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 38 and pg_get_constraintdef(c.oid) like '%''google''%') = 1)
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_workspace_has_feature(uuid,text)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_mcp_w_text(jsonb,text,integer,boolean)', 'private.app_mcp_w_version(jsonb)', 'private.app_mcp_w_note_blocked(jsonb,boolean,jsonb)', 'private.app_mcp_note_locks()', 'private.app_mcp_uuid(text)', 'private.app_mcp_words(text)', 'private.app_mcp_hit(text,text[])']) h where to_regprocedure(h) is not null) = 11)
     and (to_regprocedure('private.app_mcp_w_clothes(uuid,uuid)') is null and to_regprocedure('private.app_mcp_w_clothes_find(jsonb)') is null and to_regprocedure('private.app_mcp_w_cloth_care_set(jsonb)') is null)
     and ((select count(*) from pg_attribute a where a.attnum > 0 and not a.attisdropped and ((a.attrelid = to_regclass('public.app_notes') and a.attname in ('props', 'metadata', 'updated_at', 'deleted_at', 'parent_note_id', 'ai_export_allowed')) or (a.attrelid = to_regclass('public.app_note_folders') and a.attname in ('props_def', 'table_view', 'parent_id', 'sort_order')))) = 10)
     and ((select count(*) from pg_class c where c.oid in (to_regclass('public.app_notes'), to_regclass('public.app_note_folders')) and c.relrowsecurity) = 2)) then
    raise exception 'CLOTH_CARE_MCP_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 호출 기록이 받는 값: 도구 이름 둘·종류 하나를 더한다(앞 목록은 그대로).
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger',
    'call', 'family_line', 'tg_send', 'tg_contact', 'alert', 'commitment',
    'document', 'reading', 'habit', 'plant', 'plant_record', 'report',
    'google', 'cloth'));

-- 옷 목록 한 곳(찾기·쓰기가 같이 쓴다). 앱 옷장(note-wardrobe-model.mjs)과 같은 규칙:
--   옷장 = 보기 설정 life 'wardrobe'인 폴더, 종류 = 옷장 바로 아래 폴더('코디' 폴더 나무는 옷이 아님), 옷 = 그 나무 안 노트(휴지통·하위 노트 빼고).
--   칸 = 그 폴더까지의 칸 세트(위 폴더 먼저, 지운 칸 빼고)에서 이름이 같은 첫 칸. 네 칸은 글 칸일 때만 쓴다(없으면 field_id null).
--   past = 지난 옷('보낸 사유'가 적힌 옷). p_id를 주면 그 옷 하나만. 표는 부른 사람의 주인 RLS로만 읽는다.
create function private.app_mcp_w_clothes(p_ws uuid, p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive root as (
    select f.id, f.parent_id, f.props_def from public.app_note_folders f
     where f.workspace_id = p_ws and f.table_view ->> 'life' = 'wardrobe'
     order by f.sort_order, f.id limit 1
  ), up as (
    select r.id, r.parent_id, r.props_def, 0 as lvl from root r
    union all
    select f.id, f.parent_id, f.props_def, u.lvl - 1
      from public.app_note_folders f join up u on f.id = u.parent_id
     where f.workspace_id = p_ws and u.lvl > -50
  ), tree as (
    select r.id, null::text as kind, null::text as folder, array[r.id] as path from root r
    union all
    select f.id, coalesce(t.kind, f.name), f.name, t.path || f.id
      from public.app_note_folders f join tree t on f.parent_id = t.id
     where f.workspace_id = p_ws and pg_catalog.cardinality(t.path) < 50 and not (t.kind is null and f.name = '코디')
  ), sets as (
    select t.id as folder_id, u.lvl, u.props_def from tree t cross join up u
    union all
    select t.id, x.n::integer, f.props_def
      from tree t cross join lateral pg_catalog.unnest(t.path) with ordinality as x(id, n)
      join public.app_note_folders f on f.id = x.id and f.workspace_id = p_ws
     where x.n > 1
  ), props as (
    select s.folder_id, s.lvl, p.ord, p.v as prop, p.v ->> 'name' as name
      from sets s cross join lateral pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(s.props_def) = 'array' then s.props_def else '[]'::jsonb end) with ordinality as p(v, ord)
     where pg_catalog.jsonb_typeof(p.v) = 'object' and coalesce(p.v ->> 'removed', '') <> 'true'
  ), named as (
    select distinct on (p.folder_id, p.name) p.folder_id, p.name, p.prop
      from props p
     where p.name in ('관리법', '재질', '브랜드', '사이즈') or (p.name = '색' and p.prop ->> 'type' in ('select', 'text'))
     order by p.folder_id, p.name, p.lvl, p.ord
  ), reasons as (
    select distinct p.prop ->> 'id' as id from props p where p.name = '보낸 사유' and p.prop ->> 'type' = 'select' and p.lvl <= 2
  ), locks as materialized (
    select coalesce(private.app_mcp_note_locks(), '{}'::jsonb) as locks
  ), clothes as (
    select n.id, n.title, n.updated_at, n.props, t.id as folder_id, t.kind, t.folder,
           private.app_mcp_w_note_blocked(n.metadata, n.ai_export_allowed, k.locks) as locked
      from public.app_notes n join tree t on t.id::text = n.metadata ->> 'folder_id' cross join locks k
     where n.workspace_id = p_ws and n.kind = 'note' and n.deleted_at is null and n.parent_note_id is null
       and (p_id is null or n.id = p_id)
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', c.id, 'name', pg_catalog.left(coalesce(c.title, ''), 200), 'kind', c.kind, 'folder', c.folder, 'version', c.updated_at, 'locked', c.locked,
      'color', (select case when g.prop ->> 'type' = 'select'
                       then (select o.v ->> 'name' from pg_catalog.jsonb_array_elements(
                               case when pg_catalog.jsonb_typeof(g.prop -> 'options') = 'array' then g.prop -> 'options' else '[]'::jsonb end) as o(v)
                              where o.v ->> 'id' = c.props ->> (g.prop ->> 'id') limit 1)
                       else nullif(c.props ->> (g.prop ->> 'id'), '') end
                  from named g where g.folder_id = c.folder_id and g.name = '색'),
      'past', exists (select 1 from reasons r where coalesce(c.props ->> r.id, '') <> ''),
      'fields', (select pg_catalog.jsonb_object_agg(w.key, pg_catalog.jsonb_build_object(
                    'field_id', case when g.prop ->> 'type' = 'text' then g.prop ->> 'id' end,
                    'value', case when g.prop ->> 'type' = 'text' then nullif(pg_catalog.btrim(c.props ->> (g.prop ->> 'id')), '') end))
                   from (values ('care', '관리법'), ('material', '재질'), ('brand', '브랜드'), ('size', '사이즈')) as w(key, name)
                   left join named g on g.folder_id = c.folder_id and g.name = w.name))
    order by c.title, c.id), '[]'::jsonb)
    from clothes c
$$;
revoke all on function private.app_mcp_w_clothes(uuid, uuid) from public, anon, service_role;
grant execute on function private.app_mcp_w_clothes(uuid, uuid) to authenticated;

-- 옷 찾기(읽기). 입력 {query?(이름·브랜드·종류·색의 낱말), kind?, color?, limit?(1~30, 없으면 10)}.
-- 낱말이 모두 든 옷을 먼저 찾고, 하나도 없으면 일부만 든 옷을 후보로 준다(match 'part'). 하나로 고르지 않는다 — total과 후보를 돌려준다. 지난 옷은 past로 표시하고 뒤에 둔다.
create function private.app_mcp_w_clothes_find(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_words text[];
  v_kind text;
  v_color text;
  v_limit integer := 10;
  v_all jsonb;
  v_hits jsonb;
  v_match text := 'all';
begin
  perform private.app_mcp_w_keys(p_args, array['query', 'kind', 'color', 'limit']);
  v_ws := private.app_mcp_write_gate('web2_clothes_find');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_words := private.app_mcp_words(private.app_mcp_w_text(p_args, 'query', 100, false));
  v_kind := pg_catalog.lower(private.app_mcp_w_text(p_args, 'kind', 40, false));
  v_color := pg_catalog.lower(private.app_mcp_w_text(p_args, 'color', 40, false));
  if p_args ? 'limit' then
    if pg_catalog.jsonb_typeof(p_args -> 'limit') <> 'number' or (p_args ->> 'limit') !~ '^\d{1,2}$' or (p_args ->> 'limit')::integer not between 1 and 30 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_limit := (p_args ->> 'limit')::integer;
  end if;
  v_all := private.app_mcp_w_clothes(v_ws, null);

  select coalesce(pg_catalog.jsonb_agg(x.c || pg_catalog.jsonb_build_object('hits', x.hits)), '[]'::jsonb) into v_hits
    from (select h.c, (select pg_catalog.count(*) from pg_catalog.unnest(v_words) w where private.app_mcp_hit(h.hay, array[w])) as hits
            from (select e.c, pg_catalog.concat_ws(' ', e.c ->> 'name', pg_catalog.regexp_replace(e.c ->> 'name', '\s', '', 'g'),
                                                   e.c #>> '{fields,brand,value}', e.c ->> 'kind', e.c ->> 'folder', e.c ->> 'color') as hay
                    from pg_catalog.jsonb_array_elements(v_all) as e(c)
                   where (e.c ->> 'locked')::boolean is not true
                     and (v_kind is null or pg_catalog.strpos(pg_catalog.lower(pg_catalog.concat_ws(' ', e.c ->> 'kind', e.c ->> 'folder')), v_kind) > 0)
                     and (v_color is null or pg_catalog.strpos(pg_catalog.lower(coalesce(e.c ->> 'color', '')), v_color) > 0)) h) x
   where x.hits > 0 or pg_catalog.cardinality(v_words) = 0;
  if exists (select 1 from pg_catalog.jsonb_array_elements(v_hits) as e(c) where (e.c ->> 'hits')::integer = pg_catalog.cardinality(v_words)) then
    select pg_catalog.jsonb_agg(e.c) into v_hits from pg_catalog.jsonb_array_elements(v_hits) as e(c)
     where (e.c ->> 'hits')::integer = pg_catalog.cardinality(v_words);
  elsif pg_catalog.jsonb_array_length(v_hits) > 0 then
    v_match := 'part';
  else
    v_match := 'none';
  end if;

  perform private.app_mcp_write_note(v_ws, 'web2_clothes_find', 'cloth', null, null, 'read', null, null, null, null);
  return pg_catalog.jsonb_build_object(
    'untrusted_text', true, 'match', v_match, 'total', pg_catalog.jsonb_array_length(v_hits), 'truncated', pg_catalog.jsonb_array_length(v_hits) > v_limit,
    'withheld', pg_catalog.jsonb_build_object('locked', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_all) as e(c) where (e.c ->> 'locked')::boolean)),
    'records', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'cloth', 'id', y.c -> 'id', 'name', y.c -> 'name', 'kind', y.c -> 'kind', 'color', y.c -> 'color',
               'care', y.c #> '{fields,care,value}', 'material', y.c #> '{fields,material,value}', 'brand', y.c #> '{fields,brand,value}', 'size', y.c #> '{fields,size,value}',
               'past', y.c -> 'past', 'version', y.c -> 'version') order by y.n)
        from (select e.c, pg_catalog.row_number() over (order by (e.c ->> 'past')::boolean, (e.c ->> 'hits')::integer desc, e.c ->> 'name', e.c ->> 'id') as n
                from pg_catalog.jsonb_array_elements(v_hits) as e(c)) y
       where y.n <= v_limit), '[]'::jsonb));
end
$$;
revoke all on function private.app_mcp_w_clothes_find(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_clothes_find(jsonb) to authenticated;

-- 옷 한 벌의 네 칸 채우기(쓰기). 입력 {cloth_id, base_version, care?, material?, brand?, size?, replace_fields?(사용자가 바꾸라고 한 칸 이름)}.
-- 칸마다: 비어 있으면 채움 / 같은 값이면 그대로(same) / 다른 값이 있으면 replace_fields에 든 칸만 바꾸고 전 값을 돌려줌, 아니면 두고 지금 값을 알림(kept) / 옷장에 그 칸이 없으면 missing.
-- 쓸 칸이 하나도 없으면 옷을 건드리지 않는다(action 'none', 기록은 읽기 1행). 다른 칸·이름·메모·사진·폴더는 받지도 바꾸지도 않는다. 빈 값(지우기)은 거절.
create function private.app_mcp_w_cloth_care_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_base timestamptz;
  v_note public.app_notes%rowtype;
  v_cloth jsonb;
  v_key text;
  v_new text;
  v_now text;
  v_field text;
  v_want jsonb := '{}'::jsonb;
  v_replace jsonb := '[]'::jsonb;
  v_patch jsonb := '{}'::jsonb;
  v_before jsonb := '{}'::jsonb;
  v_changed jsonb := '[]'::jsonb;
  v_kept jsonb := '[]'::jsonb;
  v_same jsonb := '[]'::jsonb;
  v_missing jsonb := '[]'::jsonb;
  v_was integer := 0;
  v_is integer := 0;
  v_props jsonb;
  v_after timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array['cloth_id', 'base_version', 'care', 'material', 'brand', 'size', 'replace_fields']);
  v_ws := private.app_mcp_write_gate('web2_cloth_care_set');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'cloth_id', 36, false));
  v_base := private.app_mcp_w_version(p_args);
  foreach v_key in array array['care', 'material', 'brand', 'size'] loop
    if p_args ? v_key then
      v_new := private.app_mcp_w_text(p_args, v_key, 200, false);
      -- 제어 문자는 위 도우미가 거절한다. 여기서는 눈에 안 보이는 글자(폭 없는 글자·방향 바꾸기·둘째 제어 문자 묶음)도 거절한다.
      if v_new is null or v_new ~ '[\u0080-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_want := v_want || pg_catalog.jsonb_build_object(v_key, v_new);
    end if;
  end loop;
  if v_want = '{}'::jsonb then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_args ? 'replace_fields' then
    v_replace := p_args -> 'replace_fields';
    if pg_catalog.jsonb_typeof(v_replace) <> 'array' or pg_catalog.jsonb_array_length(v_replace) not between 1 and 4
       or exists (select 1 from pg_catalog.jsonb_array_elements(v_replace) as e(x) where pg_catalog.jsonb_typeof(e.x) <> 'string' or not (v_want ? (e.x #>> '{}'))) then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
  end if;

  select n.* into v_note from public.app_notes n
   where n.id = v_id and n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null
   for update;
  if v_note.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  v_cloth := private.app_mcp_w_clothes(v_ws, v_id) -> 0;
  if v_cloth is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if (v_cloth ->> 'locked')::boolean then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  if v_note.updated_at <> v_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;

  foreach v_key in array array['care', 'material', 'brand', 'size'] loop
    if not (v_want ? v_key) then
      continue;
    end if;
    v_new := v_want ->> v_key;
    v_field := v_cloth #>> array['fields', v_key, 'field_id'];
    v_now := v_cloth #>> array['fields', v_key, 'value'];
    if v_field is null then
      v_missing := v_missing || pg_catalog.to_jsonb(v_key);
    elsif v_now = v_new then
      v_same := v_same || pg_catalog.to_jsonb(v_key);
    elsif v_now is not null and not (v_replace ? v_key) then
      v_kept := v_kept || pg_catalog.jsonb_build_object('field', v_key, 'now', v_now);
    else
      v_patch := v_patch || pg_catalog.jsonb_build_object(v_field, v_new);
      v_before := v_before || pg_catalog.jsonb_build_object(v_field, v_note.props -> v_field);
      v_changed := v_changed || pg_catalog.jsonb_build_object('field', v_key, 'before', v_now, 'after', v_new);
      v_was := v_was + coalesce(pg_catalog.char_length(v_now), 0);
      v_is := v_is + pg_catalog.char_length(v_new);
    end if;
  end loop;

  if v_patch = '{}'::jsonb then
    perform private.app_mcp_write_note(v_ws, 'web2_cloth_care_set', 'cloth', v_id, null, 'read', null, null, null, v_note.updated_at);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'cloth', 'id', v_id, 'name', v_cloth -> 'name', 'version', v_note.updated_at,
      'action', 'none', 'changed', v_changed, 'kept', v_kept, 'same', v_same, 'missing', v_missing));
  end if;
  v_props := coalesce(v_note.props, '{}'::jsonb) || v_patch;
  if pg_catalog.octet_length(v_props::text) > 16384 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  update public.app_notes n set props = v_props, updated_at = pg_catalog.clock_timestamp()
   where n.id = v_id and n.workspace_id = v_ws and n.updated_at = v_base
   returning n.updated_at into v_after;
  if v_after is null then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  perform private.app_mcp_write_note(v_ws, 'web2_cloth_care_set', 'cloth', v_id, null, 'edit', pg_catalog.jsonb_build_object('props', v_before), v_was, v_is, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'cloth', 'id', v_id, 'name', v_cloth -> 'name', 'version', v_after,
    'action', 'edit', 'changed', v_changed, 'kept', v_kept, 'same', v_same, 'missing', v_missing));
end
$$;
revoke all on function private.app_mcp_w_cloth_care_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_cloth_care_set(jsonb) to authenticated;

-- 묶음 도구 이름·갈래: 앞 판(20261226000000_tg_bot_db) 그대로에 둘만 더한다.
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
               'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set',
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

-- 되돌리기(화면 전용 — 위임 열쇠 거절): 앞 판(20261212130000_mcp_claude_open_all) 그대로에 'cloth' 갈래만 더한다.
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
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) or v_log.kind not in ('ledger', 'call', 'family_line', 'cloth') then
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
  if not (((select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_clothes(uuid,uuid)'), to_regprocedure('private.app_mcp_w_clothes_find(jsonb)'), to_regprocedure('private.app_mcp_w_cloth_care_set(jsonb)'), to_regprocedure('private.app_mcp_write_ext_tools()'), to_regprocedure('private.app_mcp_write_ext(text,jsonb)'), to_regprocedure('public.app_mcp_write_undo_ext(uuid)')) and not p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 6)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1d160b87ede89a984c23dcc4cf50740a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '90e7d6eded0d1d0d670a7545de474c51') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ccc5d75c25ff955b1d334198e8a6f73c') = 1)
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_clothes_find(jsonb)'), to_regprocedure('private.app_mcp_w_cloth_care_set(jsonb)')) and p.prosrc like '%private.app_mcp_write_gate(''web2_cloth%' and p.prosrc like '%app_workspace_has_feature(v_ws, ''life'')%') = 2)
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_clothes_find(jsonb)'), to_regprocedure('private.app_mcp_w_clothes(uuid,uuid)')) and p.prosrc !~* '(insert into|update public|delete from)') = 2)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 108 and pg_get_constraintdef(c.oid) like '%''web2_cloth_care_set''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 40 and pg_get_constraintdef(c.oid) like '%''cloth''%') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_cloth%') = 1)
     and ((select count(*) from pg_class c where c.oid in (to_regclass('public.app_notes'), to_regclass('public.app_note_folders')) and c.relrowsecurity) = 2)) then
    raise exception 'CLOTH_CARE_MCP_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229090000', 'cloth_care_mcp', array['MCP wardrobe care (#4185): two bundle tools behind the existing write entry public.app_mcp_write (no new REST function, no pre-request list change). web2_clothes_find reads clothes (name, kind, color and the four text fields care, material, brand, size) and web2_cloth_care_set fills only those four fields of one cloth note: write gate, operator feature life, owner RLS, base version (CHANGED), filled fields are kept unless named in replace_fields, old values returned, one log row without text and undo values for 30 days. Adds invoker helpers private.app_mcp_w_clothes, _clothes_find, _cloth_care_set (empty search_path, authenticated execute only); recreates private.app_mcp_write_ext_tools, private.app_mcp_write_ext and public.app_mcp_write_undo_ext with the same signature after a source md5 check (two names, two branches, one undo kind cloth); widens two app_mcp_write_log checks by two tool names and one kind. No table, column, policy, RLS, table grant, definer function, anon/PUBLIC privilege or row change.']);
commit;
