begin;
-- TGBOT-9-life(설계 docs/design/tg-bot-commands.md 2.4절 습관·식물, 10절 2·12번 / 약속 docs/design/tg-bot-build.md 2절).
-- 무엇: 20261226000000_tg_bot_db가 'NOT_READY' 자리로 만든 봇 도구 함수 다섯을 같은 이름·인자·INVOKER·search_path ''·같은 실행권으로 채운다.
--   읽기  private.app_mcp_w_tgb_habits_week(jsonb)   — 습관 목록 + 기간 안 '했음' 줄·기록 줄(이번 주 모습, 같은 날 있는지 보기)
--   쓰기  private.app_mcp_w_tgb_habit_set(jsonb)     — 습관 하루 적기. 앱이 쓰는 표·칸 그대로(app_repeat_checks·app_repeat_entries)
--   읽기  private.app_mcp_w_tgb_plants_list(jsonb)   — 식물 폴더(생활 표시 life = plants) 안 식물 노트 목록
--   쓰기  private.app_mcp_w_tgb_plant_add(jsonb)     — 새 식물 = 식물 폴더의 노트 한 장(내 식물 = '심은 때', 길에서 본 식물 = '구분' 값)
--   쓰기  private.app_mcp_w_tgb_plant_record_add(jsonb) — 식물 기록 줄(app_note_timeline). 사진은 그 노트에 이미 붙은 첨부 번호만
--   도우미 둘(새 함수, INVOKER): private.app_mcp_w_tgb_life_day(날짜 칸 읽기), private.app_mcp_w_tgb_plant_ctx(식물 폴더·칸 찾기)
-- 지키는 것:
--   · 첫 줄 문지기: 읽기 = private.app_mcp_tgb_read_gate, 쓰기 = private.app_mcp_write_gate(봇 연결만·끊기·상한·쓰기 스위치는 그 안).
--   · 생활은 운영자 기능이라 문지기 바로 뒤에 private.app_workspace_has_feature(작업공간, 'life')를 본다(없으면 NOT_ALLOWED). 화면 숨김에 기대지 않는다.
--   · 모두 INVOKER — 표는 부른 사람의 주인 RLS·칸 권한 그대로 닿는다. 새 권한·정책·표·칸 없음. 지우기 없음(바꾸기는 옛 기록 줄을 휴지통 칸 deleted_at으로).
--   · 걷기(steps)는 받지 않는다(폰에서 저절로 들어오는 값). 같은 날 이미 있으면 mode 'new'는 아무것도 쓰지 않고 지금 값과 판을 돌려준다
--     ([더하기]·[바꾸기]는 그 판(base_version·base_count)이 그대로일 때만 — 그사이 바뀌었으면 CHANGED).
--   · 기록 줄 모양은 표 검사(private.app_repeat_data_ok)를 먼저 불러 틀리면 BAD_INPUT(모르는 칸·범위 밖 숫자는 만들지 않음).
--   · 쓰기마다 private.app_mcp_write_note로 기록 1행(kind habit·plant_record·note, 본문 없음).
--   · 되돌리기: 바탕의 private.app_mcp_w_tgb_undo를 같은 서명으로 다시 만들어 습관·식물 갈래를 더한다(이 연결이 방금 더한 줄만·10분·바뀌었으면 CHANGED).
--     습관 '했음' 줄은 앱에서 체크를 푸는 것과 같이 그 날짜 줄을 지우고(이 표에는 휴지통이 없음), 습관 기록 줄·식물 기록 줄은 휴지통으로.
-- 안 하는 것: 식물 폴더·칸 만들기(앱에서 한 번 열면 생김), 번호(P-00n) 붙이기, 사진 올리기(Edge), anon·PUBLIC 권한, rtw 객체.
-- 짝: docs/20261226040000_tg_bot_life.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226040000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261221110000' and name = 'life_weekly_features')
           or (version = '20261221090000' and name = 'repeat_steps') or (version = '20261220110000' and name = 'note_timeline_pieces')
           or (version = '20261218091000' and name = 'note_folder_life')) <> 4
     or (select count(*) from pg_proc p where p.oid in (
           to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'),
           to_regprocedure('private.app_mcp_w_tgb_plants_list(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_plant_add(jsonb)'),
           to_regprocedure('private.app_mcp_w_tgb_plant_record_add(jsonb)'))
           and not p.prosecdef and p.proconfig = array['search_path=""'] and p.prosrc like '%NOT_READY%') <> 5
     -- 되돌리기(tgb_undo)는 바탕 판 원문 그대로여야 한다(습관·식물 갈래를 더해 같은 서명으로 다시 만든다).
     or (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_undo(jsonb)') and not p.prosecdef
           and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '8b4e9678702f04e6a553784ca6662f0a') <> 1
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_repeat_checks') and not a.attisdropped
           and a.attname in ('track_id', 'workspace_id', 'day', 'updated_at')) <> 4
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_repeat_entries') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'deleted_at', 'updated_at')) <> 4
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_note_timeline') and not a.attisdropped
           and a.attname in ('id', 'workspace_id', 'deleted_at', 'updated_at')) <> 4
     or to_regprocedure('private.app_mcp_tgb_read_gate(text)') is null
     or to_regprocedure('private.app_mcp_write_gate(text)') is null
     or to_regprocedure('private.app_workspace_has_feature(uuid,text)') is null
     or to_regprocedure('private.app_repeat_data_ok(text,jsonb)') is null
     or to_regprocedure('private.app_mcp_note_locks()') is null
     or to_regprocedure('private.app_mcp_w_tgb_life_day(jsonb,text)') is not null
     or to_regprocedure('private.app_mcp_w_tgb_plant_ctx(uuid)') is not null
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check'
           and pg_get_constraintdef(c.oid) like '%''habit''%' and pg_get_constraintdef(c.oid) like '%''plant_record''%') <> 1
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_action_check'
           and pg_get_constraintdef(c.oid) like '%''set''%' and pg_get_constraintdef(c.oid) like '%''add''%') <> 1
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check'
           and pg_get_constraintdef(c.oid) like '%''tgb_habit_set''%' and pg_get_constraintdef(c.oid) like '%''tgb_plant_add''%'
           and pg_get_constraintdef(c.oid) like '%''tgb_plant_record_add''%') <> 1
     or not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_note_timeline') and a.attname = 'pieces' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_note_folders') and a.attname = 'table_view' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_repeat_tracks') and a.attname = 'deleted_at' and not a.attisdropped) then
    raise exception 'TG_BOT_LIFE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 날짜 칸(선택): YYYY-MM-DD, 2000-01-01부터 서울 오늘까지. 없으면 null.
create function private.app_mcp_w_tgb_life_day(p_args jsonb, p_key text)
returns date
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v text := private.app_mcp_w_text(p_args, p_key, 10, false);
  d date;
begin
  if v is null then
    return null;
  end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  begin
    d := v::date;
  exception when others then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end;
  if d < date '2000-01-01' or d > (pg_catalog.now() at time zone 'Asia/Seoul')::date then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  return d;
end
$$;
revoke all on function private.app_mcp_w_tgb_life_day(jsonb, text) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_life_day(jsonb, text) to authenticated;

-- 식물 폴더와 칸 찾기(앱 life-plants-model.mjs와 같은 규칙): 폴더 = 보기 설정 life 'plants'인 폴더 하나,
-- 칸 = 그 폴더와 위 폴더들의 칸 세트(지운 칸 빼고, 위 폴더 먼저)에서 이름·종류로 찾는다. 폴더가 없으면 null.
create function private.app_mcp_w_tgb_plant_ctx(p_ws uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive root as (
    select f.id, f.name from public.app_note_folders f
     where f.workspace_id = p_ws and f.table_view ->> 'life' = 'plants'
     order by f.sort_order, f.id limit 1
  ), chain as (
    select f.id, f.parent_id, f.props_def, 0 as up
      from public.app_note_folders f join root r on r.id = f.id
    union all
    select f.id, f.parent_id, f.props_def, c.up + 1
      from public.app_note_folders f join chain c on f.id = c.parent_id
     where c.up < 50 and f.workspace_id = p_ws
  ), props as (
    select p.v as prop, c.up, p.ord
      from chain c
     cross join lateral pg_catalog.jsonb_array_elements(
       case when pg_catalog.jsonb_typeof(c.props_def) = 'array' then c.props_def else '[]'::jsonb end) with ordinality as p(v, ord)
     where pg_catalog.jsonb_typeof(p.v) = 'object' and coalesce(p.v ->> 'removed', '') <> 'true'
  ), tree as (
    select r.id from root r
    union all
    select f.id from public.app_note_folders f join tree t on f.parent_id = t.id where f.workspace_id = p_ws
  )
  select pg_catalog.jsonb_build_object(
    'root', r.id,
    'name', r.name,
    'tree', (select pg_catalog.jsonb_agg(t.id) from tree t),
    'started', (select x.prop ->> 'id' from props x where x.prop ->> 'name' = '심은 때' and x.prop ->> 'type' = 'date' order by x.up desc, x.ord limit 1),
    'reason', (select x.prop ->> 'id' from props x where x.prop ->> 'name' = '보낸 사유' and x.prop ->> 'type' = 'select' order by x.up desc, x.ord limit 1),
    'group', (select x.prop ->> 'id' from props x where x.prop ->> 'name' = '구분' and x.prop ->> 'type' = 'select' order by x.up desc, x.ord limit 1),
    'seen', (select o.v ->> 'id'
               from (select x.prop from props x where x.prop ->> 'name' = '구분' and x.prop ->> 'type' = 'select' order by x.up desc, x.ord limit 1) g
              cross join lateral pg_catalog.jsonb_array_elements(
                case when pg_catalog.jsonb_typeof(g.prop -> 'options') = 'array' then g.prop -> 'options' else '[]'::jsonb end) as o(v)
              where o.v ->> 'name' = '길에서 본 식물' limit 1))
    from root r
$$;
revoke all on function private.app_mcp_w_tgb_plant_ctx(uuid) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_ctx(uuid) to authenticated;

-- 습관: 이번 주 모습(읽기). 입력 {from?, to?}(날짜, 62일까지 · 없으면 서울 오늘이 든 일~토).
create or replace function private.app_mcp_w_tgb_habits_week(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_from date;
  v_to date;
begin
  perform private.app_mcp_w_keys(p_args, array['from', 'to']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_habits_week');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_from := coalesce(private.app_mcp_w_tgb_life_day(p_args, 'from'), v_today - pg_catalog.date_part('dow', v_today)::integer);
  v_to := coalesce(private.app_mcp_w_tgb_life_day(p_args, 'to'), least(v_from + 6, v_today));
  if v_to < v_from or v_to - v_from > 61 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
    'ok', true, 'today', v_today, 'from', v_from, 'to', v_to,
    'tracks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'name', t.name, 'shape', t.shape, 'cadence', t.cadence,
                 'per_week', t.per_week, 'weekdays', t.weekdays, 'fields', t.fields) order by t.sort, t.created_at)
                from public.app_repeat_tracks t
               where t.workspace_id = v_ws and t.archived_at is null and t.deleted_at is null), '[]'::jsonb),
    'checks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('track_id', c.track_id, 'day', c.day, 'num', c.num,
                 'minutes', c.minutes, 'memo', c.memo, 'version', c.updated_at) order by c.day, c.track_id)
                from public.app_repeat_checks c
                join public.app_repeat_tracks t on t.id = c.track_id and t.archived_at is null and t.deleted_at is null
               where c.workspace_id = v_ws and c.day between v_from and v_to), '[]'::jsonb),
    'entries', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', e.id, 'track_id', e.track_id, 'day', e.day, 'kind', e.kind,
                 'data', e.data, 'version', e.updated_at) order by e.day, e.sort, e.created_at)
                from public.app_repeat_entries e
                join public.app_repeat_tracks t on t.id = e.track_id and t.archived_at is null and t.deleted_at is null
               where e.workspace_id = v_ws and e.day between v_from and v_to and e.deleted_at is null
                 and e.kind in ('distance', 'meal', 'drink', 'sets')), '[]'::jsonb)));
end
$$;
revoke all on function private.app_mcp_w_tgb_habits_week(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habits_week(jsonb) to authenticated;

-- 습관: 하루 적기(쓰기). 입력 {track_id, day, mode: new|add|replace, base_version?, base_count?,
--   num?·minutes?·memo?(했다·안 했다 / 음주 단계 num 1~3), distance?·seconds?(거리 습관), slot?·items?(식사)}.
-- 앱과 같은 줄: 했다·안 했다·근력·음주 = app_repeat_checks 한 줄(음주 단계는 num), 거리·식사 = app_repeat_entries 한 줄(그날 '했음'은 표 트리거가 만든다).
create or replace function private.app_mcp_w_tgb_habit_set(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_day date;
  v_mode text;
  v_t public.app_repeat_tracks%rowtype;
  v_c public.app_repeat_checks%rowtype;
  v_has boolean;
  v_num numeric;
  v_min numeric;
  v_memo text;
  v_base timestamptz;
  v_cnt integer;
  v_n integer;
  v_max timestamptz;
  v_dist numeric;
  v_sec numeric;
  v_sport text;
  v_slot text;
  v_data jsonb;
  v_target uuid;
  v_after timestamptz;
  v_action text;
begin
  perform private.app_mcp_w_keys(p_args, array['track_id', 'day', 'mode', 'base_version', 'base_count', 'num', 'minutes', 'memo',
    'distance', 'seconds', 'slot', 'items']);
  v_ws := private.app_mcp_write_gate('tgb_habit_set');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'track_id', 36, false));
  v_day := private.app_mcp_w_tgb_life_day(p_args, 'day');
  v_mode := private.app_mcp_w_pick(p_args, 'mode', array['new', 'add', 'replace']);
  if v_day is null or v_mode is null
     or exists (select 1 from pg_catalog.unnest(array['num', 'minutes', 'distance', 'seconds', 'base_count']) k
                 where p_args ? k and pg_catalog.jsonb_typeof(p_args -> k) <> 'number') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_args ? 'base_version' then
    v_base := private.app_mcp_w_version(p_args);
  end if;
  if p_args ? 'base_count' then
    if (p_args ->> 'base_count') !~ '^\d{1,3}$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_cnt := (p_args ->> 'base_count')::integer;
  end if;

  select t.* into v_t from public.app_repeat_tracks t
   where t.id = v_id and t.workspace_id = v_ws and t.archived_at is null and t.deleted_at is null
   for update;
  if v_t.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;

  -- 했다·안 했다 / 근력(한 날 칠하기) / 음주(단계) = '했음' 줄 하나 ------------------------------------
  if v_t.shape in ('check', 'sets', 'drink') then
    if p_args ?| array['distance', 'seconds', 'slot', 'items', 'base_count'] then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_num := (p_args ->> 'num')::numeric;
    v_min := (p_args ->> 'minutes')::numeric;
    v_memo := private.app_mcp_w_text(p_args, 'memo', 100, false);
    if (v_t.shape = 'sets' and (v_num is not null or v_min is not null or v_memo is not null))
       or (v_t.shape = 'drink' and (v_num is null or v_num not in (1, 2, 3) or v_min is not null or v_memo is not null))
       or (v_t.shape = 'check' and (
            (v_num is not null and (not v_t.fields ? 'number_unit' or v_num < 0 or v_num > 1000000))
         or (v_min is not null and (not v_t.fields ? 'minutes' or v_min < 0 or v_min > 1440 or v_min <> pg_catalog.trunc(v_min)))
         or (v_memo is not null and not v_t.fields ? 'memo'))) then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select c.* into v_c from public.app_repeat_checks c
     where c.track_id = v_id and c.day = v_day and c.workspace_id = v_ws
     for update;
    v_has := v_c.track_id is not null;
    if v_mode = 'new' then
      if v_has then
        return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'habit', 'id', v_id, 'day', v_day,
          'action', 'none', 'exists', true, 'version', v_c.updated_at, 'count', 1,
          'check', pg_catalog.jsonb_build_object('num', v_c.num, 'minutes', v_c.minutes, 'memo', v_c.memo)));
      end if;
      insert into public.app_repeat_checks (track_id, workspace_id, day, num, minutes, memo)
      values (v_id, v_ws, v_day, v_num, v_min::integer, v_memo)
      returning updated_at into v_after;
      v_action := 'set';
    else
      if not v_has or v_base is null or v_c.updated_at <> v_base then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      if v_mode = 'add' then
        if v_t.shape <> 'check' or (v_num is null and v_min is null) then
          raise exception using errcode = '22023', message = 'BAD_INPUT';
        end if;
        update public.app_repeat_checks c
           set num = case when v_num is null then c.num else least(coalesce(c.num, 0) + v_num, 1000000) end,
               minutes = case when v_min is null then c.minutes else least(coalesce(c.minutes, 0) + v_min::integer, 1440) end,
               memo = coalesce(v_memo, c.memo)
         where c.track_id = v_id and c.day = v_day and c.workspace_id = v_ws and c.updated_at = v_base
         returning c.updated_at into v_after;
        v_action := 'add';
      else
        if v_t.shape = 'sets' then
          raise exception using errcode = '22023', message = 'BAD_INPUT';
        end if;
        update public.app_repeat_checks c
           set num = case when p_args ? 'num' then v_num else c.num end,
               minutes = case when p_args ? 'minutes' then v_min::integer else c.minutes end,
               memo = case when p_args ? 'memo' then v_memo else c.memo end
         where c.track_id = v_id and c.day = v_day and c.workspace_id = v_ws and c.updated_at = v_base
         returning c.updated_at into v_after;
        v_action := 'edit';
      end if;
      if v_after is null then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    end if;
    v_target := v_id;

  -- 거리(달리기·수영) / 식사 = 기록 줄 ------------------------------------------------------------
  elsif v_t.shape in ('distance', 'meal') then
    if p_args ?| array['num', 'minutes', 'memo'] then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if v_t.shape = 'distance' then
      v_dist := (p_args ->> 'distance')::numeric;
      v_sec := (p_args ->> 'seconds')::numeric;
      if v_dist is null or v_sec is null or v_dist <= 0 or v_dist > 200000 or p_args ?| array['slot', 'items'] then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      -- 종목은 앱과 같이: 그 습관의 마지막 기록 줄 종목, 없으면 이름에 '수영'이 있으면 수영, 아니면 달리기. 달리기는 km, 수영은 m로 받는다.
      select e.data ->> 'sport' into v_sport from public.app_repeat_entries e
       where e.track_id = v_id and e.workspace_id = v_ws and e.kind = 'distance' and e.deleted_at is null
       order by e.day desc, e.created_at desc limit 1;
      v_sport := coalesce(v_sport, case when v_t.name ~* '수영|swim' then 'swim' else 'run' end);
      v_data := pg_catalog.jsonb_build_object('sport', v_sport,
        'meters', case when v_sport = 'swim' then pg_catalog.round(v_dist) else pg_catalog.round(v_dist * 1000) end, 'seconds', v_sec);
    else
      v_slot := private.app_mcp_w_pick(p_args, 'slot', array['breakfast', 'lunch', 'dinner', 'snack', 'day']);
      if v_slot is null or pg_catalog.jsonb_typeof(p_args -> 'items') is distinct from 'array'
         or pg_catalog.jsonb_array_length(p_args -> 'items') < 1 or p_args ?| array['distance', 'seconds'] then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_data := pg_catalog.jsonb_build_object('slot', v_slot, 'items', p_args -> 'items');
    end if;
    -- 표 검사와 같은 함수로 먼저 본다: 모르는 칸·범위 밖 숫자·이름 없는 줄이면 만들지 않는다.
    if not private.app_repeat_data_ok(v_t.shape, v_data) then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    -- 같은 날 이미 있는 줄: 거리는 그날 모든 줄, 식사는 같은 끼니 줄 + '하루'와 끼니가 섞이는 줄(겹쳐 세는 것을 묻는다).
    select pg_catalog.count(*)::integer, pg_catalog.max(e.updated_at) into v_n, v_max
      from public.app_repeat_entries e
     where e.track_id = v_id and e.workspace_id = v_ws and e.day = v_day and e.deleted_at is null
       and (v_t.shape = 'distance' or e.data ->> 'slot' = v_slot or (v_slot = 'day') <> (e.data ->> 'slot' = 'day'));
    if v_mode = 'new' then
      if v_n > 0 then
        return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'habit', 'id', v_id, 'day', v_day,
          'action', 'none', 'exists', true, 'version', v_max, 'count', v_n,
          'entries', (select pg_catalog.jsonb_agg(e.data order by e.sort, e.created_at) from public.app_repeat_entries e
                       where e.track_id = v_id and e.workspace_id = v_ws and e.day = v_day and e.deleted_at is null
                         and (v_t.shape = 'distance' or e.data ->> 'slot' = v_slot or (v_slot = 'day') <> (e.data ->> 'slot' = 'day')))));
      end if;
      v_action := 'create';
    else
      if v_n = 0 or v_base is null or v_cnt is null or v_n <> v_cnt or v_max <> v_base then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      if v_mode = 'replace' then
        update public.app_repeat_entries e set deleted_at = pg_catalog.now()
         where e.track_id = v_id and e.workspace_id = v_ws and e.day = v_day and e.deleted_at is null
           and (v_t.shape = 'distance' or e.data ->> 'slot' = v_slot or (v_slot = 'day') <> (e.data ->> 'slot' = 'day'));
        v_action := 'edit';
      else
        v_action := 'add';
      end if;
    end if;
    insert into public.app_repeat_entries (workspace_id, track_id, day, kind, data)
    values (v_ws, v_id, v_day, v_t.shape, v_data)
    returning id, updated_at into v_target, v_after;
  else
    -- 걷기(steps)는 폰에서 저절로 들어오는 값이라 받지 않는다.
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  perform private.app_mcp_write_note(v_ws, 'tgb_habit_set', 'habit', v_target, v_day, v_action, null, 0, 0, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'habit', 'id', v_target, 'track_id', v_id,
    'day', v_day, 'version', v_after, 'action', v_action, 'fresh', v_mode = 'new'));
end
$$;
revoke all on function private.app_mcp_w_tgb_habit_set(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habit_set(jsonb) to authenticated;

-- 식물: 목록(읽기). 입력 {limit?(1~50, 기본 30)}. 지난 식물('보낸 사유' 값 있음)은 뺀다. 최근에 기록·고친 순서.
create or replace function private.app_mcp_w_tgb_plants_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_ctx jsonb;
  v_limit integer := 30;
begin
  perform private.app_mcp_w_keys(p_args, array['limit']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_plants_list');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_args ? 'limit' then
    if pg_catalog.jsonb_typeof(p_args -> 'limit') <> 'number' or (p_args ->> 'limit') !~ '^\d{1,2}$' or (p_args ->> 'limit')::integer not between 1 and 50 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_limit := (p_args ->> 'limit')::integer;
  end if;
  v_ctx := private.app_mcp_w_tgb_plant_ctx(v_ws);
  if v_ctx is null then
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'ready', false, 'seen_ready', false, 'plants', '[]'::jsonb));
  end if;
  if coalesce(private.app_mcp_note_locks() -> 'covered', '[]'::jsonb) ? (v_ctx ->> 'root') then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
    'ok', true, 'ready', true, 'seen_ready', v_ctx ->> 'seen' is not null,
    'plants', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'title', x.title, 'seen', x.seen, 'version', x.updated_at) order by x.last desc)
        from (select n.id, n.title, n.updated_at,
                     coalesce(n.props ->> (v_ctx ->> 'group') = v_ctx ->> 'seen', false) as seen,
                     greatest(n.updated_at, (select pg_catalog.max(t.created_at) from public.app_note_timeline t
                                              where t.note_id = n.id and t.deleted_at is null)) as last
                from public.app_notes n
               where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null and n.parent_note_id is null
                 and (v_ctx -> 'tree') ? (n.metadata ->> 'folder_id')
                 and (v_ctx ->> 'reason' is null or coalesce(n.props ->> (v_ctx ->> 'reason'), '') = '')
               order by last desc limit v_limit) x), '[]'::jsonb)));
end
$$;
revoke all on function private.app_mcp_w_tgb_plants_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plants_list(jsonb) to authenticated;

-- 식물: 새 식물(쓰기). 입력 {title, seen?(길에서 본 식물이면 true), day?(들인 날, 내 식물만 · 없으면 오늘)}.
-- 앱의 새 식물과 같은 노트 한 장: 식물 폴더(metadata folder_id·folder), 본문 빈 글, 칸 값(내 식물 = '심은 때', 길에서 본 식물 = '구분').
-- 식물 폴더나 '길에서 본 식물' 항목이 아직 없으면 만들지 않고 action 'none' + reason으로 알린다(폴더·칸은 앱에서 생긴다).
create or replace function private.app_mcp_w_tgb_plant_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_ctx jsonb;
  v_title text;
  v_seen boolean := false;
  v_day date;
  v_props jsonb;
  v_id uuid;
  v_after timestamptz;
begin
  perform private.app_mcp_w_keys(p_args, array['title', 'seen', 'day']);
  v_ws := private.app_mcp_write_gate('tgb_plant_add');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_title := pg_catalog.regexp_replace(coalesce(private.app_mcp_w_text(p_args, 'title', 200, false), ''), '\s+', ' ', 'g');
  if v_title = '' or (p_args ? 'seen' and pg_catalog.jsonb_typeof(p_args -> 'seen') <> 'boolean') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_seen := coalesce((p_args ->> 'seen')::boolean, false);
  v_day := coalesce(private.app_mcp_w_tgb_life_day(p_args, 'day'), (pg_catalog.now() at time zone 'Asia/Seoul')::date);
  if v_seen and p_args ? 'day' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ctx := private.app_mcp_w_tgb_plant_ctx(v_ws);
  if v_ctx is null then
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'action', 'none', 'reason', 'no_folder'));
  end if;
  if coalesce(private.app_mcp_note_locks() -> 'covered', '[]'::jsonb) ? (v_ctx ->> 'root') then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  if v_seen then
    if v_ctx ->> 'seen' is null then
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'action', 'none', 'reason', 'no_seen'));
    end if;
    v_props := pg_catalog.jsonb_build_object(v_ctx ->> 'group', v_ctx ->> 'seen');
  elsif v_ctx ->> 'started' is not null then
    v_props := pg_catalog.jsonb_build_object(v_ctx ->> 'started', pg_catalog.to_char(v_day, 'YYYY-MM-DD'));
  end if;
  insert into public.app_notes (workspace_id, kind, title, raw_text, metadata, props)
  values (v_ws, 'note', v_title, '', pg_catalog.jsonb_build_object('folder_id', v_ctx ->> 'root', 'folder', v_ctx ->> 'name'), v_props)
  returning id, updated_at into v_id, v_after;
  perform private.app_mcp_write_note(v_ws, 'tgb_plant_add', 'note', v_id, null, 'create', null, 0, 0, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'note', 'id', v_id, 'version', v_after,
    'action', 'create', 'seen', v_seen));
end
$$;
revoke all on function private.app_mcp_w_tgb_plant_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_add(jsonb) to authenticated;

-- 식물: 기록 줄(쓰기). 입력 {note_id, day?(찍은 날 · 없으면 오늘), memo?(코멘트 1000자), photos?(그 노트 첨부의 드라이브 파일 번호 20개까지)}.
-- 앱의 '사진 → 찍은 날 기록'과 같다: 사진이 있고 그 날짜에 (조각 순서가 없는) 기록이 있으면 거기에 더하고, 아니면 새 기록 줄.
-- 이미 든 사진은 빼고, 더할 것이 없으면 아무것도 쓰지 않는다(action 'none'). 글만 있는 기록은 늘 새 줄.
create or replace function private.app_mcp_w_tgb_plant_record_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_ctx jsonb;
  v_note uuid;
  v_att jsonb;
  v_day date;
  v_memo text;
  v_photos jsonb := '[]'::jsonb;
  v_fresh jsonb;
  v_row public.app_note_timeline%rowtype;
  v_id uuid;
  v_after timestamptz;
  v_action text;
begin
  perform private.app_mcp_w_keys(p_args, array['note_id', 'day', 'memo', 'photos']);
  v_ws := private.app_mcp_write_gate('tgb_plant_record_add');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_note := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'note_id', 36, false));
  v_day := coalesce(private.app_mcp_w_tgb_life_day(p_args, 'day'), (pg_catalog.now() at time zone 'Asia/Seoul')::date);
  v_memo := private.app_mcp_w_text(p_args, 'memo', 1000, true);
  if p_args ? 'photos' then
    if pg_catalog.jsonb_typeof(p_args -> 'photos') <> 'array' or pg_catalog.jsonb_array_length(p_args -> 'photos') > 20
       or exists (select 1 from pg_catalog.jsonb_array_elements(p_args -> 'photos') as e(x)
                   where pg_catalog.jsonb_typeof(e.x) <> 'string' or (e.x #>> '{}') !~ '^[A-Za-z0-9_-]{1,255}$') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select coalesce(pg_catalog.jsonb_agg(d.x order by d.ord), '[]'::jsonb) into v_photos
      from (select e.x, pg_catalog.min(e.ord) as ord from pg_catalog.jsonb_array_elements(p_args -> 'photos') with ordinality as e(x, ord) group by e.x) d;
  end if;
  if v_memo is null and pg_catalog.jsonb_array_length(v_photos) = 0 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ctx := private.app_mcp_w_tgb_plant_ctx(v_ws);
  if v_ctx is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if coalesce(private.app_mcp_note_locks() -> 'covered', '[]'::jsonb) ? (v_ctx ->> 'root') then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  select n.id, coalesce(n.attachments, '[]'::jsonb) into v_id, v_att from public.app_notes n
   where n.id = v_note and n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null and n.parent_note_id is null
     and (v_ctx -> 'tree') ? (n.metadata ->> 'folder_id');
  if v_id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- 사진은 그 노트에 붙은 첨부만(표 트리거와 같은 규칙 — 먼저 보고 BAD_INPUT으로 알린다).
  if exists (select 1 from pg_catalog.jsonb_array_elements_text(v_photos) as p(id)
              where not exists (select 1 from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(v_att) = 'array' then v_att else '[]'::jsonb end) as a(v)
                                 where pg_catalog.jsonb_typeof(a.v) = 'object' and a.v ->> 'drive_file_id' = p.id)) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  if pg_catalog.jsonb_array_length(v_photos) > 0 then
    -- 그 날짜 기록들에 이미 든 사진은 뺀다.
    select coalesce(pg_catalog.jsonb_agg(p.id order by p.ord), '[]'::jsonb) into v_fresh
      from pg_catalog.jsonb_array_elements_text(v_photos) with ordinality as p(id, ord)
     where not exists (select 1 from public.app_note_timeline t
                        where t.note_id = v_note and t.day = v_day and t.deleted_at is null and t.photo_files ? p.id);
    -- 더할 기록: 이번 사진이 든 줄 → 사진이 있는 줄 → 가장 최근 줄. 조각 순서(pieces)를 쓴 줄에는 더하지 않는다(순서를 흩뜨리지 않게 새 줄).
    select t.* into v_row from public.app_note_timeline t
     where t.note_id = v_note and t.day = v_day and t.deleted_at is null and t.pieces is null
     order by (exists (select 1 from pg_catalog.jsonb_array_elements_text(v_photos) as p(id) where t.photo_files ? p.id)) desc,
              (pg_catalog.jsonb_array_length(t.photo_files) > 0) desc, t.created_at desc
     limit 1
     for update;
    if v_row.id is not null then
      if v_memo is not null and pg_catalog.strpos(E'\n' || coalesce(v_row.memo, '') || E'\n', E'\n' || v_memo || E'\n') > 0 then
        v_memo := null;
      end if;
      if pg_catalog.jsonb_array_length(v_fresh) = 0 and v_memo is null then
        return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'plant_record', 'id', v_row.id,
          'note_id', v_note, 'day', v_day, 'action', 'none'));
      end if;
      if pg_catalog.jsonb_array_length(v_row.photo_files) + pg_catalog.jsonb_array_length(v_fresh) <= 20
         and pg_catalog.char_length(coalesce(v_row.memo, '')) + coalesce(pg_catalog.char_length(v_memo) + 1, 0) <= 1000 then
        update public.app_note_timeline t
           set photo_files = t.photo_files || v_fresh,
               memo = case when v_memo is null then t.memo when t.memo is null then v_memo else t.memo || E'\n' || v_memo end
         where t.id = v_row.id and t.version = v_row.version and t.deleted_at is null
         returning t.id, t.updated_at into v_id, v_after;
        if v_after is null then
          raise exception using errcode = '40001', message = 'CHANGED';
        end if;
        v_action := 'append';
      end if;
    elsif pg_catalog.jsonb_array_length(v_fresh) = 0 and v_memo is null then
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'plant_record', 'id', null,
        'note_id', v_note, 'day', v_day, 'action', 'none'));
    end if;
    if v_action is null then
      v_photos := v_fresh;
    end if;
  end if;
  if v_action is null then
    insert into public.app_note_timeline (note_id, day, memo, photo_files)
    values (v_note, v_day, v_memo, v_photos)
    returning id, updated_at into v_id, v_after;
    v_action := 'create';
  end if;
  perform private.app_mcp_write_note(v_ws, 'tgb_plant_record_add', 'plant_record', v_id, v_day, v_action, null, 0, 0, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'plant_record', 'id', v_id, 'note_id', v_note,
    'day', v_day, 'version', v_after, 'action', v_action, 'fresh', v_action = 'create'));
end
$$;
revoke all on function private.app_mcp_w_tgb_plant_record_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_plant_record_add(jsonb) to authenticated;

-- 되돌리기(바탕 20261226000000의 tgb_undo)에 습관·식물 갈래를 더한다. 같은 이름·인자·INVOKER·search_path ''·실행권, 노트·조직 기록·사업 기록·보고 갈래는 한 줄도 바꾸지 않는다.
--   사용자 결정(방금 만든 것만·10분): 이 연결이 방금 더한 줄만, 그 뒤 바뀌었으면 CHANGED. 습관 '했음'은 앱에서 체크를 푸는 것과 같은 처리(그 날짜 줄 지우기),
--   습관 기록 줄·식물 기록 줄은 휴지통(deleted_at). [바꾸기]·[더하기]로 고친 것은 되돌리지 않는다(없는 것으로 답함).
create or replace function private.app_mcp_w_tgb_undo(p_args jsonb)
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
  v_day date;
begin
  perform private.app_mcp_w_keys(p_args, array['kind', 'id', 'version', 'day']);
  v_ws := private.app_mcp_write_gate('tgb_undo');
  v_kind := private.app_mcp_w_text(p_args, 'kind', 20, false);
  if v_kind is null or v_kind not in ('note', 'update', 'org_record', 'business_record', 'report', 'habit', 'plant_record') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
  -- 습관·식물 기록(생활): 생활 기능이 켜진 작업공간만. 봇이 방금 더한 줄만 되돌린다 — 고친 것([바꾸기]·[더하기]로 바뀐 줄)은 되돌리지 않는다.
  if v_kind in ('habit', 'plant_record') then
    if not private.app_workspace_has_feature(v_ws, 'life') then
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    v_day := private.app_mcp_w_tgb_life_day(p_args, 'day');
    -- 이 연결이 10분 안에 남긴 '새로 더함' 기록의 가장 새 줄: 습관 '했음'(set — 대상 = 습관 id + 날짜), 습관 기록 줄(create·add — 대상 = 기록 줄 id),
    --   식물 기록 줄(create — 대상 = 기록 줄 id). 날짜를 주면 그 날짜의 것만.
    select l.* into v_log
      from public.app_mcp_write_log l
      join public.app_mcp_clients c on c.workspace_id = l.workspace_id and c.client_key = l.client_key
     where l.workspace_id = v_ws and l.target_id = v_id and l.kind = v_kind
       and l.tool = case v_kind when 'habit' then 'tgb_habit_set' else 'tgb_plant_record_add' end
       and l.action in ('set', 'create', 'add') and (v_kind = 'habit' or l.action = 'create')
       and (v_day is null or l.target_day = v_day)
       and l.undone_at is null and l.after_version is not null
       and l.called_at > pg_catalog.now() - interval '10 minutes'
       and c.client_id = coalesce((select auth.jwt()) ->> 'client_id', '') and c.kind = 'bot'
     order by l.called_at desc limit 1;
    if v_log.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_kind = 'habit' and v_log.action = 'set' then
      -- 습관 '했음' 한 줄: 앱에서 체크를 푸는 것과 같은 처리(그 날짜의 했음 줄 지우기 — 이 표에는 휴지통이 없다). 그 뒤 바뀌었으면(판이 다르면) 손대지 않는다.
      if v_log.target_day is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      delete from public.app_repeat_checks k
       where k.track_id = v_id and k.day = v_log.target_day and k.workspace_id = v_ws and k.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    elsif v_kind = 'habit' then
      -- 습관 기록 줄(거리·식사 등): 휴지통으로(앱의 지우기와 같은 길).
      update public.app_repeat_entries e set deleted_at = pg_catalog.now()
       where e.id = v_id and e.workspace_id = v_ws and e.deleted_at is null and e.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    else
      -- 식물 기록 줄: 휴지통으로(앱의 지우기와 같은 길).
      update public.app_note_timeline t set deleted_at = pg_catalog.now()
       where t.id = v_id and t.workspace_id = v_ws and t.deleted_at is null and t.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
    if v_n <> 1 then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, 'tgb_undo', v_kind, v_id, v_log.target_day, 'undo', null, 0, 0, v_log.after_version);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'action', 'undo'));
  end if;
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

do $$
begin
  if (select count(*) from pg_proc p where p.oid in (
        to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'),
        to_regprocedure('private.app_mcp_w_tgb_plants_list(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_plant_add(jsonb)'),
        to_regprocedure('private.app_mcp_w_tgb_plant_record_add(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_life_day(jsonb,text)'),
        to_regprocedure('private.app_mcp_w_tgb_plant_ctx(uuid)'))
        and not p.prosecdef and p.proconfig = array['search_path=""'] and p.prosrc not like '%NOT_READY%'
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 7
     or (select count(*) from pg_proc p where p.proname in ('app_mcp_w_tgb_habits_week', 'app_mcp_w_tgb_habit_set', 'app_mcp_w_tgb_plants_list',
           'app_mcp_w_tgb_plant_add', 'app_mcp_w_tgb_plant_record_add') and p.pronamespace = 'private'::regnamespace
           and p.prosrc like '%app_workspace_has_feature(v_ws, ''life'')%'
           and (p.prosrc like '%app_mcp_tgb_read_gate(%' or p.prosrc like '%app_mcp_write_gate(%')) <> 5
     or (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_undo(jsonb)') and not p.prosecdef
           and p.proconfig = array['search_path=""'] and p.prosrc not like '%NOT_READY%' and p.prosrc like '%app_repeat_checks%'
           and p.prosrc like '%app_mcp_write_gate(''tgb_undo'')%' and p.prosrc like '%interval ''10 minutes''%'
           and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 1 then
    raise exception 'TG_BOT_LIFE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226040000', 'tg_bot_life', array['TGBOT-9-life: fills five bot tool functions left as NOT_READY by 20261226000000 (private.app_mcp_w_tgb_habits_week, _tgb_habit_set, _tgb_plants_list, _tgb_plant_add, _tgb_plant_record_add; same name, args, SECURITY INVOKER, empty search_path, authenticated execute only) plus two invoker helpers (private.app_mcp_w_tgb_life_day, private.app_mcp_w_tgb_plant_ctx), and recreates private.app_mcp_w_tgb_undo with the same signature after a source md5 check to add habit and plant record undo (only what this bot connection just added, 10 minutes, CHANGED if edited; a habit check row is removed like unchecking in the app, entry and plant rows go to trash). First statement is the bot gate (read gate for the two read tools, write gate for the three write tools) followed by the operator feature check life. Rows are written through the caller owner RLS and column grants into app_repeat_checks, app_repeat_entries, app_notes and app_note_timeline in the same shape the app writes; replace moves old entry rows to trash (deleted_at), nothing is deleted. Same-day rows are never overwritten without the version the caller read (CHANGED). No new table, column, policy, grant on existing objects, definer function, anon/PUBLIC/service_role privilege or rtw object.']);
commit;
