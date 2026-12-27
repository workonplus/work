begin;
-- HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 14절): 걷기 습관에 '지난 30일을 새 기준으로 맞췄음' 표시를 서버에 남긴다.
-- 바꾸는 것(기존 표의 검사 하나 — 새 표·칸·함수·색인·권한·정책 없음):
--   public.app_repeat_tracks.fields 검사: 걷기(steps) 모양에만 'walk_basis': 3 한 칸을 더 받는다. 나머지 규칙은 앞 판(20261227060000) 그대로.
-- 기존 행: 한 줄도 바꾸지 않는다. 권한: 정책·표 권한·칸 권한 그대로(주인만 RLS, anon·PUBLIC·service_role 없음).
-- 화면보다 먼저 적용한다. 화면이 먼저 나가면 표시 저장만 거절되고 걸음은 전처럼 들어온다(30일 견주기를 되풀이할 뿐).
-- 적용 경로: 승인형 DB workflow 확장 규칙. 짝: docs/20261229190000_repeat_walk_basis.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 확인과 바꾸기 사이에 다른 저장이 끼어들지 않게 쓰기만 잠근다(읽기는 그대로).
lock table public.app_repeat_tracks in share row exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229190000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261227060000' and name = 'repeat_phone_run')
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%'
         and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) not like '%walk_basis%') <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1 then
    raise exception 'REPEAT_WALK_BASIS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 기록 칸 검사: 걷기 모양에만 walk_basis 3.
alter table public.app_repeat_tracks drop constraint app_repeat_tracks_fields_check;
alter table public.app_repeat_tracks add constraint app_repeat_tracks_fields_check check (
  jsonb_typeof(fields) = 'object'
  and (fields - 'number_unit' - 'minutes' - 'memo' - 'goal' - 'phone_run' - 'walk_basis') = '{}'::jsonb
  and (case when fields ? 'number_unit' then 1 else 0 end + case when fields ? 'minutes' then 1 else 0 end
       + case when fields ? 'memo' then 1 else 0 end) <= case when shape = 'check' then 2 else 0 end
  and (not fields ? 'number_unit' or (jsonb_typeof(fields -> 'number_unit') = 'string' and char_length(fields ->> 'number_unit') between 1 and 6))
  and (not fields ? 'minutes' or fields -> 'minutes' = 'true'::jsonb)
  and (not fields ? 'memo' or fields -> 'memo' = 'true'::jsonb)
  and (not fields ? 'phone_run' or (shape = 'distance' and fields -> 'phone_run' = 'true'::jsonb))
  and (not fields ? 'walk_basis' or (shape = 'steps' and fields -> 'walk_basis' = '3'::jsonb))
  and (not fields ? 'goal' or (shape = 'meal' and private.app_repeat_meal_goal_v2_ok(fields -> 'goal'))
       or (shape = 'check' and fields ? 'number_unit' and private.app_repeat_check_goal_ok(fields -> 'goal'))
       or (shape = 'steps' and private.app_repeat_check_goal_ok(fields -> 'goal'))));

-- 사후 확인: 검사만 바뀌고 권한·정책 그대로. 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_tracks'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1
     or has_table_privilege('anon', 'public.app_repeat_tracks', 'select,insert,update,delete')
     or has_column_privilege('authenticated', 'public.app_repeat_tracks', 'shape', 'update')
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%'
         and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) like '%walk_basis%') <> 1 then
    raise exception 'REPEAT_WALK_BASIS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229190000', 'repeat_walk_basis', array['HLTH-steps (request 4321): app_repeat_tracks.fields accepts walk_basis 3 on steps tracks only. No new table/column/function/index/grant/policy, no anon/PUBLIC/service_role.']);
commit;
