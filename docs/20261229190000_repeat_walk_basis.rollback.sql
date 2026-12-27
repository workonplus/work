begin;
-- 20261229190000_repeat_walk_basis의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 화면은 되돌리지 않아도 된다(표시 저장만 거절되고 걸음은 전처럼 들어온다).
-- 되돌리는 것: 걷기 습관의 fields에서 walk_basis 이름만 빼고(목표·이름·걸음 기록은 그대로), 기록 칸 검사를 앞 판 문구로, 이번 기록 1행.
-- walk_basis는 사용자가 적은 값이 아니라 '지난 30일을 맞췄음' 표시라, 빼도 폰 앱이 30일을 다시 견줄 뿐이다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

lock table public.app_repeat_tracks in share row exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261229190000' and name = 'repeat_walk_basis') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%'
         and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) like '%walk_basis%') <> 1 then
    raise exception 'REPEAT_WALK_BASIS_ROLLBACK_BLOCKED: migration record or check differs';
  end if;
end
$$;

update public.app_repeat_tracks set fields = fields - 'walk_basis' where fields ? 'walk_basis';

alter table public.app_repeat_tracks drop constraint app_repeat_tracks_fields_check;
alter table public.app_repeat_tracks add constraint app_repeat_tracks_fields_check check (
  jsonb_typeof(fields) = 'object'
  and (fields - 'number_unit' - 'minutes' - 'memo' - 'goal' - 'phone_run') = '{}'::jsonb
  and (case when fields ? 'number_unit' then 1 else 0 end + case when fields ? 'minutes' then 1 else 0 end
       + case when fields ? 'memo' then 1 else 0 end) <= case when shape = 'check' then 2 else 0 end
  and (not fields ? 'number_unit' or (jsonb_typeof(fields -> 'number_unit') = 'string' and char_length(fields ->> 'number_unit') between 1 and 6))
  and (not fields ? 'minutes' or fields -> 'minutes' = 'true'::jsonb)
  and (not fields ? 'memo' or fields -> 'memo' = 'true'::jsonb)
  and (not fields ? 'phone_run' or (shape = 'distance' and fields -> 'phone_run' = 'true'::jsonb))
  and (not fields ? 'goal' or (shape = 'meal' and private.app_repeat_meal_goal_v2_ok(fields -> 'goal'))
       or (shape = 'check' and fields ? 'number_unit' and private.app_repeat_check_goal_ok(fields -> 'goal'))
       or (shape = 'steps' and private.app_repeat_check_goal_ok(fields -> 'goal'))));

delete from supabase_migrations.schema_migrations where version = '20261229190000' and name = 'repeat_walk_basis';
commit;
