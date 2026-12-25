begin;
-- 근력 운동 세트에 '맨몸에 더한 무게' 표시(사용자 요청 12/25, 설계 docs/design/habit-note.md 2단계): 세트 한 줄이 body:true를 받는다. 새 표·칸·색인·정책·권한 없음, 행 변경 없음.
--
-- 바꾸는 것(같은 이름·인자·답 모양의 함수 하나를 다시 만든다): private.app_repeat_data_ok(kind, data)의 근력(sets) 갈래.
--   세트 {kg, reps}에 body(참만)를 더할 수 있다: kg = 맨몸에 더한 무게. body가 없는 옛 세트는 앞 판과 같다(kg 0 = 맨몸). 달리기·수영·등산·식사·음주·걷기 갈래는 앞 판(20261229150000)과 같다.
-- 적용 차례: 20261229150000_repeat_hike 뒤, 화면([운동 넣기])보다 먼저. 지금 화면·봇·AI 연결은 body를 만들지 않아 먼저 들어가도 그대로 돈다.
-- 안 하는 것: 표·RLS·정책·트리거·권한 변경, 봇의 근력 명령, rtw_* 객체.
-- 짝: docs/20261229180000_repeat_sets_body.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229180000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261229150000' and name = 'repeat_hike') <> 1
     -- 바꿀 함수가 앞 판 본문 그대로다(다른 판이 끼어 있으면 멈춤).
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile = 'i'
           and proconfig = array['search_path=""'] and md5(prosrc) = '441fd392974fcba91bdb6e73c022913a') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)')
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_entries'))
     or has_table_privilege('anon', 'public.app_repeat_entries', 'select,insert,update,delete') then
    raise exception 'REPEAT_SETS_BODY_PREREQUISITE_CHANGED; stop';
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
      -- body: 맨몸에 더한 무게(참일 때만 적는다). 없으면 앞 판 그대로 무게(kg 0 = 맨몸).
      if pg_catalog.jsonb_typeof(it) <> 'object' or (it - 'kg' - 'reps' - 'body') <> '{}'::jsonb
         or (it ? 'body' and it -> 'body' <> 'true'::jsonb)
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

-- 사후 확인: 바꾼 것만 바뀌고 권한·RLS 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile = 'i'
           and proconfig = array['search_path=""'] and md5(prosrc) = '032536dcbc9a655d5f7284f96732cc27') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)')
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_entries'))
     or has_table_privilege('anon', 'public.app_repeat_entries', 'select,insert,update,delete') then
    raise exception 'REPEAT_SETS_BODY_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229180000', 'repeat_sets_body', array['HAB-workout sets: private.app_repeat_data_ok accepts an optional body:true on a sets item (kg = weight added to body weight). Same signature, security invoker, same grants. No table/column/index/policy/grant change, no anon/PUBLIC/service_role change, no row change, no rtw objects. Full SQL in repository supabase/migrations/20261229180000_repeat_sets_body.sql.']);
commit;
