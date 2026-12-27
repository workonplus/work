begin;
-- 요청 4886: 식사 달력 색 구간의 기준 '유지 칼로리'(하루 이만큼 먹으면 몸무게 유지)를 습관 설정에 저장한다. 설계: docs/design/repeat-tracks.md.
-- 바꾸는 것(기존 표 하나의 검사 하나만, 칸·권한·정책은 그대로):
--  public.app_repeat_tracks.fields 검사에서 식사(meal) 모양의 'goal' 규칙을 넓힌다.
--   앞 판: goal = {kcal?, carb_g?, protein_g?, fat_g?} (private.app_repeat_goal_ok).
--   새 판: 앞 판 4칸에 더해 maintain_kcal(1~10,000) 한 칸을 받는다. 새 검사 함수 private.app_repeat_meal_goal_v2_ok(jsonb)(INVOKER, IMMUTABLE, 표를 읽지 않음).
--   앞 판 함수·했다/안 했다 목표 함수는 건드리지 않는다. 나머지 규칙(number_unit·minutes·memo, 기록 칸 개수)은 그대로.
-- 기존 행: 한 줄도 바꾸지 않는다(새 검사는 앞 판이 받던 값을 모두 받는다).
-- 권한: 새 함수 = authenticated 실행만. PUBLIC·anon·service_role 없음. 정책·표 권한 변경 없음.
-- 안 하는 것: 새 표·새 칸, SECURITY DEFINER, rtw_* 객체, 기록 줄(entries) 검사 변경.
-- 적용 경로: 승인형 DB workflow 확장 규칙. 짝: docs/20261221120000_repeat_meal_maintain_kcal.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261221120000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261221090000' and name = 'repeat_steps')
     or to_regclass('public.app_repeat_tracks') is null
     or to_regprocedure('private.app_repeat_goal_ok(jsonb)') is null
     or to_regprocedure('private.app_repeat_check_goal_ok(jsonb)') is null
     or to_regprocedure('private.app_repeat_meal_goal_v2_ok(jsonb)') is not null
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check' and contype = 'c'
         and pg_get_constraintdef(oid) like '%app_repeat_goal_ok%'
         and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%'
         and pg_get_constraintdef(oid) like '%steps%'
         and pg_get_constraintdef(oid) not like '%app_repeat_meal_goal_v2_ok%') <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1 then
    raise exception 'REPEAT_MEAL_MAINTAIN_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 식사 하루 목표 검사(새 판): 앞 판 네 칸 + maintain_kcal. 빈 값·다른 키 거절, 숫자만, 칸마다 범위.
create function private.app_repeat_meal_goal_v2_ok(p_goal jsonb)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  k text;
  num numeric;
begin
  if p_goal is null or pg_catalog.jsonb_typeof(p_goal) <> 'object'
     or p_goal = '{}'::jsonb
     or (p_goal - 'kcal' - 'carb_g' - 'protein_g' - 'fat_g' - 'maintain_kcal') <> '{}'::jsonb then
    return false;
  end if;
  for k in select key from pg_catalog.jsonb_object_keys(p_goal) as e(key) loop
    if pg_catalog.jsonb_typeof(p_goal -> k) <> 'number' then
      return false;
    end if;
    num := (p_goal ->> k)::numeric;
    if k in ('kcal', 'maintain_kcal') then
      if num < 1 or num > 10000 then
        return false;
      end if;
    elsif num < 1 or num > 2000 then
      return false;
    end if;
  end loop;
  return true;
end
$$;
revoke all on function private.app_repeat_meal_goal_v2_ok(jsonb) from public, anon, service_role;
grant execute on function private.app_repeat_meal_goal_v2_ok(jsonb) to authenticated;

alter table public.app_repeat_tracks drop constraint app_repeat_tracks_fields_check;
alter table public.app_repeat_tracks add constraint app_repeat_tracks_fields_check check (
  jsonb_typeof(fields) = 'object'
  and (fields - 'number_unit' - 'minutes' - 'memo' - 'goal') = '{}'::jsonb
  and (case when fields ? 'number_unit' then 1 else 0 end + case when fields ? 'minutes' then 1 else 0 end
       + case when fields ? 'memo' then 1 else 0 end) <= case when shape = 'check' then 2 else 0 end
  and (not fields ? 'number_unit' or (jsonb_typeof(fields -> 'number_unit') = 'string' and char_length(fields ->> 'number_unit') between 1 and 6))
  and (not fields ? 'minutes' or fields -> 'minutes' = 'true'::jsonb)
  and (not fields ? 'memo' or fields -> 'memo' = 'true'::jsonb)
  and (not fields ? 'goal' or (shape = 'meal' and private.app_repeat_meal_goal_v2_ok(fields -> 'goal'))
       or (shape = 'check' and fields ? 'number_unit' and private.app_repeat_check_goal_ok(fields -> 'goal'))
       or (shape = 'steps' and private.app_repeat_check_goal_ok(fields -> 'goal'))));

-- 사후 확인: 정책·권한 그대로, 새 함수 INVOKER·search_path 고정·authenticated만, 검사가 새 함수와 걷기 목표 함수를 쓴다. 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_tracks'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1
     or has_table_privilege('anon', 'public.app_repeat_tracks', 'select,insert,update,delete')
     or has_column_privilege('authenticated', 'public.app_repeat_tracks', 'shape', 'update')
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_repeat_meal_goal_v2_ok(jsonb)'), to_regprocedure('private.app_repeat_check_goal_ok(jsonb)'))
         and not prosecdef and proconfig = array['search_path=""'] and provolatile = 'i'
         and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('service_role', oid, 'execute')
         and has_function_privilege('authenticated', oid, 'execute')) <> 2
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check'
         and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%') <> 1 then
    raise exception 'REPEAT_MEAL_MAINTAIN_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261221120000', 'repeat_meal_maintain_kcal', array['Request 4886: app_repeat_tracks.fields accepts maintain_kcal (1-10000) next to the four meal goals via private.app_repeat_meal_goal_v2_ok. Invoker function, authenticated execute only, no policy or table grant change; check goal rules unchanged.']);
commit;
