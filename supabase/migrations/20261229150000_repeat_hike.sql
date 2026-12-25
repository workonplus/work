begin;
-- 습관에 등산 더하기(사용자 요청 12/25, 원장 HAB-등산): 거리 모양 기록 줄에 '등산' 한 갈래를 받는다. 새 표·칸·색인·정책·권한 없음, 행 변경 없음.
--
-- 바꾸는 것(같은 이름·같은 인자·같은 답 모양의 함수 둘을 다시 만든다):
--  1) private.app_repeat_data_ok(kind, data): distance에 {sport:'hike', mountain(산 이름 1~30자), seconds(왕복 시간)} 갈래 하나를 더한다.
--     거리(meters)는 등산에 들어오면 거절한다. avg_hr·start는 앞 판처럼 있어도 되는 칸이다(폰에서 온 달리기를 등산으로 바꿔도 시작 시각이 남아 다시 들어오지 않게).
--     달리기·수영·근력·식사·음주·걷기 갈래는 앞 판(20261221090000)과 같다.
--  2) private.app_mcp_w_tgb_habit_set(jsonb)(봇의 하루 적기): 종목 고르기·같은 날 줄 세기·바꾸기에서 등산 줄을 보지 않는다.
--     그대로 두면 마지막 기록이 등산인 습관에서 봇의 '달리기' 기록이 거절되고, [바꾸기]가 그날 등산까지 휴지통에 넣는다. 나머지 본문은 앞 판(20261226040000)과 같다.
-- 적용 차례: 화면보다 먼저. 지금 화면·봇은 등산 줄을 만들지 않아 먼저 들어가도 그대로 돈다.
-- 안 하는 것: 봇의 등산 명령, 표·RLS·정책·트리거·권한 변경, rtw_* 객체.
-- 짝: docs/20261229150000_repeat_hike.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229150000')
     or (select count(*) from supabase_migrations.schema_migrations where (version, name) in (('20261221090000', 'repeat_steps'), ('20261226040000', 'tg_bot_life'))) <> 2
     -- 바꿀 함수 둘이 앞 판 본문 그대로다(다른 판이 끼어 있으면 멈춤).
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile = 'i'
           and proconfig = array['search_path=""'] and md5(prosrc) = '646b0c3531000bafc5e856e32a830732') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)') and not prosecdef and provolatile = 'v'
           and proconfig = array['search_path=""'] and md5(prosrc) = '183da563b986e8cf5cc6db00c650d71c') <> 1
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_repeat_data_ok(text,jsonb)'), to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'))
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 2
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_entries'))
     or has_table_privilege('anon', 'public.app_repeat_entries', 'select,insert,update,delete') then
    raise exception 'REPEAT_HIKE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function private.app_repeat_data_ok(p_kind text, p_data jsonb)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  it jsonb;
  n integer;
  num numeric;
begin
  if p_data is null or pg_catalog.jsonb_typeof(p_data) <> 'object' then
    return false;
  end if;
  if p_kind = 'sets' then
    if (p_data - 'exercise' - 'sets') <> '{}'::jsonb
       or pg_catalog.jsonb_typeof(p_data -> 'exercise') is distinct from 'string'
       or pg_catalog.char_length(p_data ->> 'exercise') not between 1 and 30
       or (p_data ->> 'exercise') <> pg_catalog.btrim(p_data ->> 'exercise')
       or (p_data ->> 'exercise') ~ '[[:cntrl:]]'
       or pg_catalog.jsonb_typeof(p_data -> 'sets') is distinct from 'array'
       or pg_catalog.jsonb_array_length(p_data -> 'sets') > 30 then
      return false;
    end if;
    for it in select x from pg_catalog.jsonb_array_elements(p_data -> 'sets') as e(x) loop
      if pg_catalog.jsonb_typeof(it) <> 'object' or (it - 'kg' - 'reps') <> '{}'::jsonb
         or pg_catalog.jsonb_typeof(it -> 'kg') is distinct from 'number'
         or pg_catalog.jsonb_typeof(it -> 'reps') is distinct from 'number' then
        return false;
      end if;
      num := (it ->> 'kg')::numeric;
      if num < 0 or num > 500 or (num * 2) <> pg_catalog.trunc(num * 2) then
        return false;
      end if;
      num := (it ->> 'reps')::numeric;
      if num < 1 or num > 100 or num <> pg_catalog.trunc(num) then
        return false;
      end if;
    end loop;
    return true;
  elsif p_kind = 'distance' then
    if p_data -> 'sport' = '"hike"'::jsonb then
      -- 등산: 산 이름(1~30자)과 왕복 시간. 거리 칸은 받지 않는다.
      if (p_data - 'sport' - 'mountain' - 'seconds' - 'avg_hr' - 'start') <> '{}'::jsonb
         or pg_catalog.jsonb_typeof(p_data -> 'mountain') is distinct from 'string'
         or pg_catalog.char_length(p_data ->> 'mountain') not between 1 and 30
         or (p_data ->> 'mountain') <> pg_catalog.btrim(p_data ->> 'mountain')
         or (p_data ->> 'mountain') ~ '[[:cntrl:]]'
         or pg_catalog.jsonb_typeof(p_data -> 'seconds') is distinct from 'number' then
        return false;
      end if;
    else
      if (p_data - 'sport' - 'meters' - 'seconds' - 'avg_hr' - 'start') <> '{}'::jsonb
         or (p_data ->> 'sport') is null or (p_data ->> 'sport') not in ('run', 'swim')
         or pg_catalog.jsonb_typeof(p_data -> 'sport') <> 'string'
         or pg_catalog.jsonb_typeof(p_data -> 'meters') is distinct from 'number'
         or pg_catalog.jsonb_typeof(p_data -> 'seconds') is distinct from 'number' then
        return false;
      end if;
      num := (p_data ->> 'meters')::numeric;
      if num < 1 or num > 200000 or num <> pg_catalog.trunc(num) then
        return false;
      end if;
    end if;
    num := (p_data ->> 'seconds')::numeric;
    if num < 1 or num > 86400 or num <> pg_catalog.trunc(num) then
      return false;
    end if;
    if p_data ? 'avg_hr' then
      if pg_catalog.jsonb_typeof(p_data -> 'avg_hr') <> 'number' then
        return false;
      end if;
      num := (p_data ->> 'avg_hr')::numeric;
      if num < 30 or num > 230 or num <> pg_catalog.trunc(num) then
        return false;
      end if;
    end if;
    if p_data ? 'start' and (pg_catalog.jsonb_typeof(p_data -> 'start') <> 'string'
       or (p_data ->> 'start') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
      return false;
    end if;
    return true;
  elsif p_kind = 'meal' then
    if (p_data - 'slot' - 'items') <> '{}'::jsonb
       or pg_catalog.jsonb_typeof(p_data -> 'slot') is distinct from 'string'
       or (p_data ->> 'slot') not in ('breakfast', 'lunch', 'dinner', 'snack', 'day')
       or pg_catalog.jsonb_typeof(p_data -> 'items') is distinct from 'array'
       or pg_catalog.jsonb_array_length(p_data -> 'items') > 15 then
      return false;
    end if;
    for it in select x from pg_catalog.jsonb_array_elements(p_data -> 'items') as e(x) loop
      if pg_catalog.jsonb_typeof(it) <> 'object'
         or (it - 'name' - 'amount' - 'kcal' - 'carb_g' - 'protein_g' - 'fat_g' - 'ref') <> '{}'::jsonb
         or pg_catalog.jsonb_typeof(it -> 'name') is distinct from 'string'
         or pg_catalog.char_length(it ->> 'name') not between 1 and 40
         or (it ->> 'name') ~ '[[:cntrl:]]'
         or (it ? 'amount' and (pg_catalog.jsonb_typeof(it -> 'amount') <> 'string' or pg_catalog.char_length(it ->> 'amount') > 20))
         or (it ? 'ref' and (pg_catalog.jsonb_typeof(it -> 'ref') <> 'string' or pg_catalog.char_length(it ->> 'ref') not between 1 and 30)) then
        return false;
      end if;
      if it ? 'kcal' then
        if pg_catalog.jsonb_typeof(it -> 'kcal') <> 'number' then
          return false;
        end if;
        num := (it ->> 'kcal')::numeric;
        if num < 0 or num > 5000 then
          return false;
        end if;
      end if;
      foreach n in array array[1, 2, 3] loop
        if it ? (array['carb_g', 'protein_g', 'fat_g'])[n] then
          if pg_catalog.jsonb_typeof(it -> (array['carb_g', 'protein_g', 'fat_g'])[n]) <> 'number' then
            return false;
          end if;
          num := (it ->> (array['carb_g', 'protein_g', 'fat_g'])[n])::numeric;
          if num < 0 or num > 1000 then
            return false;
          end if;
        end if;
      end loop;
    end loop;
    return true;
  elsif p_kind = 'drink' then
    if (p_data - 'items') <> '{}'::jsonb
       or pg_catalog.jsonb_typeof(p_data -> 'items') is distinct from 'array'
       or pg_catalog.jsonb_array_length(p_data -> 'items') not between 1 and 6 then
      return false;
    end if;
    for it in select x from pg_catalog.jsonb_array_elements(p_data -> 'items') as e(x) loop
      if pg_catalog.jsonb_typeof(it) <> 'object' or (it - 'type' - 'unit' - 'n') <> '{}'::jsonb
         or pg_catalog.jsonb_typeof(it -> 'type') is distinct from 'string'
         or (it ->> 'type') not in ('beer', 'soju', 'wine', 'makgeolli', 'other')
         or pg_catalog.jsonb_typeof(it -> 'unit') is distinct from 'string'
         or (it ->> 'unit') not in ('glass', 'bottle', 'can')
         or pg_catalog.jsonb_typeof(it -> 'n') is distinct from 'number' then
        return false;
      end if;
      num := (it ->> 'n')::numeric;
      if num < 0.5 or num > 50 or (num * 2) <> pg_catalog.trunc(num * 2) then
        return false;
      end if;
    end loop;
    return true;
  elsif p_kind = 'steps' then
    -- 걷기 하루 한 줄(요청 4321번): 걸음·거리(m)·운동 시간(분) 정수 중 하나 이상, edited = 손으로 고친 칸 이름, app = 가져온 앱 이름.
    if (p_data - 'steps' - 'm' - 'min' - 'edited' - 'app') <> '{}'::jsonb
       or not (p_data ?| array['steps', 'm', 'min']) then
      return false;
    end if;
    foreach n in array array[1, 2, 3] loop
      if p_data ? (array['steps', 'm', 'min'])[n] then
        if pg_catalog.jsonb_typeof(p_data -> (array['steps', 'm', 'min'])[n]) <> 'number' then
          return false;
        end if;
        num := (p_data ->> (array['steps', 'm', 'min'])[n])::numeric;
        if num < 0 or num > (array[200000, 300000, 1440])[n] or num <> pg_catalog.trunc(num) then
          return false;
        end if;
      end if;
    end loop;
    if p_data ? 'edited' then
      if pg_catalog.jsonb_typeof(p_data -> 'edited') <> 'array'
         or pg_catalog.jsonb_array_length(p_data -> 'edited') > 3 then
        return false;
      end if;
      for it in select x from pg_catalog.jsonb_array_elements(p_data -> 'edited') as e(x) loop
        if pg_catalog.jsonb_typeof(it) <> 'string' or (it #>> '{}') not in ('steps', 'm', 'min') then
          return false;
        end if;
      end loop;
      if (select pg_catalog.count(distinct x) from pg_catalog.jsonb_array_elements(p_data -> 'edited') as e(x))
         <> pg_catalog.jsonb_array_length(p_data -> 'edited') then
        return false;
      end if;
    end if;
    if p_data ? 'app' and (pg_catalog.jsonb_typeof(p_data -> 'app') <> 'string'
       or pg_catalog.char_length(p_data ->> 'app') not between 1 and 40
       or (p_data ->> 'app') <> pg_catalog.btrim(p_data ->> 'app')
       or (p_data ->> 'app') ~ '[[:cntrl:]]') then
      return false;
    end if;
    return true;
  end if;
  return false;
end
$$;
revoke all on function private.app_repeat_data_ok(text, jsonb) from public, anon, service_role;
grant execute on function private.app_repeat_data_ok(text, jsonb) to authenticated;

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
      -- 등산 줄은 거리가 없어 보지 않는다(아래 같은 날 줄 세기·바꾸기도 같다 — 봇의 거리 기록이 등산을 지우지 않는다).
      -- 종목은 앱과 같이: 그 습관의 마지막 거리 기록 줄 종목, 없으면 이름에 '수영'이 있으면 수영, 아니면 달리기. 달리기는 km, 수영은 m로 받는다.
      select e.data ->> 'sport' into v_sport from public.app_repeat_entries e
       where e.track_id = v_id and e.workspace_id = v_ws and e.kind = 'distance' and e.deleted_at is null
         and e.data ->> 'sport' in ('run', 'swim')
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
       and ((v_t.shape = 'distance' and e.data ->> 'sport' in ('run', 'swim')) or e.data ->> 'slot' = v_slot or (v_slot = 'day') <> (e.data ->> 'slot' = 'day'));
    if v_mode = 'new' then
      if v_n > 0 then
        return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'habit', 'id', v_id, 'day', v_day,
          'action', 'none', 'exists', true, 'version', v_max, 'count', v_n,
          'entries', (select pg_catalog.jsonb_agg(e.data order by e.sort, e.created_at) from public.app_repeat_entries e
                       where e.track_id = v_id and e.workspace_id = v_ws and e.day = v_day and e.deleted_at is null
                         and ((v_t.shape = 'distance' and e.data ->> 'sport' in ('run', 'swim')) or e.data ->> 'slot' = v_slot or (v_slot = 'day') <> (e.data ->> 'slot' = 'day')))));
      end if;
      v_action := 'create';
    else
      if v_n = 0 or v_base is null or v_cnt is null or v_n <> v_cnt or v_max <> v_base then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      if v_mode = 'replace' then
        update public.app_repeat_entries e set deleted_at = pg_catalog.now()
         where e.track_id = v_id and e.workspace_id = v_ws and e.day = v_day and e.deleted_at is null
           and ((v_t.shape = 'distance' and e.data ->> 'sport' in ('run', 'swim')) or e.data ->> 'slot' = v_slot or (v_slot = 'day') <> (e.data ->> 'slot' = 'day'));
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

-- 사후 확인: 바꾼 것만 바뀌고 권한·RLS 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229150000') <> 0
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile = 'i'
           and proconfig = array['search_path=""'] and md5(prosrc) = '441fd392974fcba91bdb6e73c022913a') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)') and not prosecdef and provolatile = 'v'
           and proconfig = array['search_path=""'] and md5(prosrc) = '062bddb34970f446a2c8aea1130da6ac') <> 1
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_repeat_data_ok(text,jsonb)'), to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'))
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 2
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_entries'))
     or has_table_privilege('anon', 'public.app_repeat_entries', 'select,insert,update,delete') then
    raise exception 'REPEAT_HIKE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229150000', 'repeat_hike', array['HAB-hike: private.app_repeat_data_ok accepts distance rows with sport hike (mountain 1-30 chars, seconds, no meters); private.app_mcp_w_tgb_habit_set ignores hike rows when picking the sport and when counting or replacing the same day. Same signatures, security invoker, same grants. No table/column/index/policy/grant change, no anon/PUBLIC/service_role.']);
commit;
