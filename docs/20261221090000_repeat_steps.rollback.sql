begin;
-- 20261221090000_repeat_steps의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C — 승인형 workflow rollback 모드는 함수 교체를 받지 않는다).
-- 먼저 화면 PR과 폰 앱 판을 되돌린다(새 화면·앱은 걷기를 저장하려다 거절된다).
-- 되돌리는 것: 모양·종류·기록 칸 검사를 앞 판으로, 기록 모양 검사 함수(20261220090000 원문)·모양 바꾸기 함수(20261212213000 원문),
--   이번 색인 둘, 이번 기록 1행. 표·권한·정책은 그대로.
-- 걷기 항목이나 걷기 기록 줄이 하나라도 있으면(보관·휴지통 포함) 지우지 않고 멈춘다(자료를 지워 통과시키지 않음).
-- 그때는 화면에서 걷기 항목을 [삭제] → 휴지통에서 영구 삭제한 뒤(딸린 기록 줄이 함께 지워짐) 다시 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

lock table public.app_repeat_tracks, public.app_repeat_entries in share row exclusive mode;
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261221090000' and name = 'repeat_steps') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef
           and proconfig = array['search_path=""'] and md5(prosrc) = '646b0c3531000bafc5e856e32a830732') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_repeat_track_reshape(uuid,timestamptz,text,text,text,integer,integer[],jsonb,integer,timestamptz)')
           and prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = '42c9bcb8ba6e58f4389de053adc81204') <> 1 then
    raise exception 'REPEAT_STEPS_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
  if exists (select 1 from public.app_repeat_tracks where shape = 'steps')
     or exists (select 1 from public.app_repeat_entries where kind = 'steps') then
    raise exception 'REPEAT_STEPS_ROLLBACK_BLOCKED: steps tracks or entries exist';
  end if;
end
$$;

drop index public.app_repeat_tracks_one_steps_key;
drop index public.app_repeat_entries_steps_day_key;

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
       or (shape = 'check' and fields ? 'number_unit' and private.app_repeat_check_goal_ok(fields -> 'goal'))));

alter table public.app_repeat_tracks drop constraint app_repeat_tracks_shape_check;
alter table public.app_repeat_tracks add constraint app_repeat_tracks_shape_check
  check (shape in ('check', 'sets', 'distance', 'meal', 'drink'));
alter table public.app_repeat_entries drop constraint app_repeat_entries_kind_check;
alter table public.app_repeat_entries add constraint app_repeat_entries_kind_check
  check (kind in ('sets', 'distance', 'meal', 'drink'));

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
  end if;
  return false;
end
$$;
revoke all on function private.app_repeat_data_ok(text, jsonb) from public, anon, service_role;
grant execute on function private.app_repeat_data_ok(text, jsonb) to authenticated;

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
  if p_shape is null or p_shape not in ('check', 'sets', 'distance', 'meal', 'drink') then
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

delete from supabase_migrations.schema_migrations where version = '20261221090000' and name = 'repeat_steps';
commit;
