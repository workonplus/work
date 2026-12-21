begin;
-- HLTH-걷기 ①(요청 4321번, 설계 docs/design/health-steps.md 4절·9절 1번, 결정 D1·D5 = 이슈 댓글의 추천값).
-- 꾸준히(습관)에 '걷기' 모양 steps를 더한다: 폰 앱이 Health Connect에서 읽은 하루 걸음·거리·운동 시간을 날짜마다 한 줄로 저장.
-- 바꾸는 것(기존 표 두 개의 검사·색인, 기존 함수 두 개의 허용 목록 — 새 표·새 칸·새 권한·새 정책 없음):
--  1) app_repeat_tracks.shape 검사에 'steps' 하나 더함(제약 이름 그대로 다시 만듦).
--  2) app_repeat_entries.kind 검사에 'steps' 하나 더함(제약 이름 그대로 다시 만듦).
--  3) private.app_repeat_data_ok(text, jsonb)에 steps 갈래: {steps?, m?, min?, edited?, app?} — 숫자 셋 중 하나 이상,
--     정수 걸음 0~200,000·거리(m) 0~300,000·분 0~1,440, edited = 손으로 고친 칸 이름 배열(steps·m·min, 겹침 없음),
--     app = 가져온 앱 이름(1~40자). 다른 갈래는 마지막 정의(20261220090000_repeat_meal_day) 원문 그대로.
--  4) app_repeat_tracks.fields 검사: goal {num}을 steps 모양에도 받음(하루 목표 걸음, 기본 7,000은 화면이 넣음). 나머지 그대로.
--  5) public.app_repeat_track_reshape(...) 허용 모양 목록에 'steps' 하나 더함(원문 20261212213000, 그 밖 한 글자도 그대로).
--  6) 부분 고유 색인 둘: 작업공간마다 살아 있는(보관·휴지통 아닌) 걷기 항목은 하나만,
--     걷기 항목마다 살아 있는(휴지통 아닌) 기록 줄은 날짜마다 하나만.
-- 출처 칸(source·source_ref)은 쓰지 않는다: authenticated에게 그 칸 넣기 권한이 없고(20261212110000), 권한을 넓히지 않기 위해
--   하루 한 줄은 6)의 색인이, 가져온 앱 이름은 data.app이 맡는다.
-- 권한: 정책·표 권한·칸 권한 그대로. 교체 함수 둘은 앞 판과 같은 권한(authenticated 실행만, PUBLIC·anon·service_role 없음).
-- 안 하는 것: 기존 행 변경, 새 표·칸, 트리거 변경, 확장, rtw_* 객체.
-- 짝 파일: docs/20261221090000_repeat_steps.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 확인과 바꾸기 사이에 다른 저장이 끼어들지 않게 쓰기만 잠근다(읽기는 그대로).
lock table public.app_repeat_tracks, public.app_repeat_entries in share row exclusive mode;

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261221090000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261220090000' and name = 'repeat_meal_day') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261214160000' and name = 'repeat_check_goal') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261213030000' and name = 'repeat_track_trash') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile = 'i'
           and proconfig = array['search_path=""'] and md5(prosrc) = 'd0f226aa4f0428737a95119bc9db1c25'
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_repeat_track_reshape(uuid,timestamptz,text,text,text,integer,integer[],jsonb,integer,timestamptz)')
           and prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = '1c35327afb6e24bd2b4e9f262516adc6'
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or to_regprocedure('private.app_repeat_check_goal_ok(jsonb)') is null
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks') and conname = 'app_repeat_tracks_shape_check'
           and pg_get_constraintdef(oid) like '%''drink''%' and pg_get_constraintdef(oid) not like '%steps%') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_entries') and conname = 'app_repeat_entries_kind_check'
           and pg_get_constraintdef(oid) like '%''drink''%' and pg_get_constraintdef(oid) not like '%steps%') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks') and conname = 'app_repeat_tracks_fields_check'
           and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) not like '%steps%') <> 1
     or to_regclass('public.app_repeat_tracks_one_steps_key') is not null
     or to_regclass('public.app_repeat_entries_steps_day_key') is not null
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_repeat_tracks') and attname = 'deleted_at' and not attisdropped) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_entries') and polpermissive) <> 1
     or has_column_privilege('authenticated', 'public.app_repeat_entries', 'source', 'insert')
     or has_column_privilege('authenticated', 'public.app_repeat_entries', 'source_ref', 'insert') then
    raise exception 'REPEAT_STEPS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1)·2) 모양·종류 검사에 steps.
alter table public.app_repeat_tracks drop constraint app_repeat_tracks_shape_check;
alter table public.app_repeat_tracks add constraint app_repeat_tracks_shape_check
  check (shape in ('check', 'sets', 'distance', 'meal', 'drink', 'steps'));
alter table public.app_repeat_entries drop constraint app_repeat_entries_kind_check;
alter table public.app_repeat_entries add constraint app_repeat_entries_kind_check
  check (kind in ('sets', 'distance', 'meal', 'drink', 'steps'));

-- 3) 기록 모양 검사에 steps 갈래.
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

-- 4) 하루 목표 걸음: goal {num}을 steps 모양에도.
alter table public.app_repeat_tracks drop constraint app_repeat_tracks_fields_check;
alter table public.app_repeat_tracks add constraint app_repeat_tracks_fields_check check (
  jsonb_typeof(fields) = 'object'
  and (fields - 'number_unit' - 'minutes' - 'memo' - 'goal') = '{}'::jsonb
  and (case when fields ? 'number_unit' then 1 else 0 end + case when fields ? 'minutes' then 1 else 0 end
       + case when fields ? 'memo' then 1 else 0 end) <= case when shape = 'check' then 2 else 0 end
  and (not fields ? 'number_unit' or (jsonb_typeof(fields -> 'number_unit') = 'string' and char_length(fields ->> 'number_unit') between 1 and 6))
  and (not fields ? 'minutes' or fields -> 'minutes' = 'true'::jsonb)
  and (not fields ? 'memo' or fields -> 'memo' = 'true'::jsonb)
  and (not fields ? 'goal' or (shape = 'meal' and private.app_repeat_goal_ok(fields -> 'goal'))
       or (shape = 'check' and fields ? 'number_unit' and private.app_repeat_check_goal_ok(fields -> 'goal'))
       or (shape = 'steps' and private.app_repeat_check_goal_ok(fields -> 'goal'))));

-- 5) 모양 바꾸기 허용 목록에 steps.
create or replace function public.app_repeat_track_reshape(
  p_track_id uuid,
  p_updated_at timestamptz,
  p_shape text,
  p_name text,
  p_cadence text,
  p_per_week integer,
  p_weekdays integer[],
  p_fields jsonb,
  p_trash integer,
  p_restore_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_row public.app_repeat_tracks%rowtype;
  v_live integer;
  v_restored integer := 0;
  v_at timestamptz := pg_catalog.now();
begin
  select t.workspace_id into v_ws from public.app_repeat_tracks t where t.id = p_track_id;
  if v_ws is null or not private.app_is_workspace_owner(v_ws) then
    raise exception using errcode = '42501', message = 'REPEAT_TRACK_NOT_FOUND';
  end if;
  select * into v_row from public.app_repeat_tracks t where t.id = p_track_id for update;
  if p_updated_at is null or v_row.updated_at <> p_updated_at then
    return pg_catalog.jsonb_build_object('status', 'stale');
  end if;
  if p_shape is null or p_shape not in ('check', 'sets', 'distance', 'meal', 'drink', 'steps') then
    raise exception using errcode = '22023', message = 'REPEAT_TRACK_SHAPE_INVALID';
  end if;

  select pg_catalog.count(*)::integer into v_live from public.app_repeat_entries e
   where e.track_id = v_row.id and e.deleted_at is null and e.kind <> p_shape;
  if v_live > 0 and p_trash is distinct from v_live then
    return pg_catalog.jsonb_build_object('status', 'confirm', 'count', v_live);
  end if;
  if v_live > 0 then
    update public.app_repeat_entries e
       set deleted_at = v_at
     where e.track_id = v_row.id and e.deleted_at is null and e.kind <> p_shape;
  end if;

  update public.app_repeat_tracks t
     set shape = p_shape,
         name = p_name,
         cadence = p_cadence,
         per_week = p_per_week::smallint,
         weekdays = p_weekdays::smallint[],
         fields = coalesce(p_fields, '{}'::jsonb)
   where t.id = v_row.id
  returning * into v_row;

  if p_restore_at is not null then
    update public.app_repeat_entries e
       set deleted_at = null
     where e.track_id = v_row.id and e.deleted_at = p_restore_at and e.kind = p_shape;
    get diagnostics v_restored = row_count;
  end if;

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'track', pg_catalog.jsonb_build_object(
      'id', v_row.id, 'name', v_row.name, 'shape', v_row.shape, 'cadence', v_row.cadence,
      'per_week', v_row.per_week, 'weekdays', pg_catalog.to_jsonb(v_row.weekdays), 'fields', v_row.fields,
      'remind_at', v_row.remind_at, 'in_review', v_row.in_review, 'sort', v_row.sort,
      'archived_at', v_row.archived_at, 'created_at', v_row.created_at, 'updated_at', v_row.updated_at),
    'trashed', v_live,
    'trashed_at', case when v_live > 0 then v_at end,
    'restored', v_restored);
end
$$;
revoke all on function public.app_repeat_track_reshape(uuid, timestamptz, text, text, text, integer, integer[], jsonb, integer, timestamptz) from public, anon, service_role;
grant execute on function public.app_repeat_track_reshape(uuid, timestamptz, text, text, text, integer, integer[], jsonb, integer, timestamptz) to authenticated;

-- 6) 걷기 항목은 작업공간에 하나, 그 기록은 날짜마다 한 줄(살아 있는 것끼리만).
create unique index app_repeat_tracks_one_steps_key on public.app_repeat_tracks (workspace_id)
  where shape = 'steps' and archived_at is null and deleted_at is null;
create unique index app_repeat_entries_steps_day_key on public.app_repeat_entries (track_id, day)
  where kind = 'steps' and deleted_at is null;

-- 사후 확인: 바꾼 것만 바뀌고 권한·정책 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile = 'i'
           and proconfig = array['search_path=""'] and md5(prosrc) = '646b0c3531000bafc5e856e32a830732'
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_repeat_track_reshape(uuid,timestamptz,text,text,text,integer,integer[],jsonb,integer,timestamptz)')
           and prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = '42c9bcb8ba6e58f4389de053adc81204'
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or (select count(*) from pg_constraint where conname in ('app_repeat_tracks_shape_check', 'app_repeat_entries_kind_check', 'app_repeat_tracks_fields_check')
           and conrelid in (to_regclass('public.app_repeat_tracks'), to_regclass('public.app_repeat_entries'))
           and convalidated and pg_get_constraintdef(oid) like '%steps%') <> 3
     or (select count(*) from pg_index where indisunique and indexrelid in (to_regclass('public.app_repeat_tracks_one_steps_key'),
           to_regclass('public.app_repeat_entries_steps_day_key'))) <> 2
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_tracks'))
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_entries'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_entries') and polpermissive) <> 1
     or has_table_privilege('anon', 'public.app_repeat_tracks', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.app_repeat_entries', 'select,insert,update,delete')
     or has_column_privilege('authenticated', 'public.app_repeat_tracks', 'shape', 'update')
     or has_column_privilege('authenticated', 'public.app_repeat_entries', 'source', 'insert')
     or has_column_privilege('authenticated', 'public.app_repeat_entries', 'source_ref', 'insert') then
    raise exception 'REPEAT_STEPS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261221090000', 'repeat_steps', array['HLTH-steps (request 4321): shape/kind check + steps; private.app_repeat_data_ok steps branch (steps/m/min integers, edited, app); fields goal {num} for steps; app_repeat_track_reshape allows steps (same body otherwise, same grants); partial unique: one live steps track per workspace, one live steps entry per track and day. No new table/column/grant/policy, no anon/PUBLIC/service_role.']);
commit;
