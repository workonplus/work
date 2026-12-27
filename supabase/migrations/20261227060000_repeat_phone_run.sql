begin;
-- HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 4·7절): 폰 앱이 읽은 달리기를 받을 거리 습관을 서버에 표시한다.
-- 바꾸는 것(기존 표 둘의 검사 하나·색인 둘 — 새 표·새 칸·새 함수·새 권한·새 정책 없음):
--  1) public.app_repeat_tracks.fields 검사: 거리(distance) 모양에만 'phone_run': true 한 칸을 더 받는다. 나머지 규칙은 앞 판(20261221120000) 그대로.
--  2) 부분 고유 색인: 작업공간마다 살아 있는(보관·휴지통 아닌) '달리기 받는 습관'은 하나만.
--  3) 부분 고유 색인: 거리 기록 줄 가운데 시작 시각(data.start)이 있는 살아 있는 줄은 습관·날짜·시작 시각마다 하나만
--     (폰에서 온 같은 달리기가 두 번 들어가지 않게. 손으로 적은 줄은 시작 시각이 없어 해당 없음).
-- 기존 행: 한 줄도 바꾸지 않는다. 3)과 부딪히는 줄이 이미 있으면 아무것도 바꾸지 않고 멈춘다.
-- 권한: 정책·표 권한·칸 권한 그대로(주인만 RLS, authenticated 열 단위 권한, anon·PUBLIC·service_role 없음).
-- 안 하는 것: 새 표·칸·함수, SECURITY DEFINER, 트리거 변경, 확장, rtw_* 객체.
-- 적용 경로: 승인형 DB workflow 확장 규칙. 짝: docs/20261227060000_repeat_phone_run.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 확인과 바꾸기 사이에 다른 저장이 끼어들지 않게 쓰기만 잠근다(읽기는 그대로).
lock table public.app_repeat_tracks, public.app_repeat_entries in share row exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227060000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261221120000' and name = 'repeat_meal_maintain_kcal')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261221090000' and name = 'repeat_steps')
     or to_regclass('public.app_repeat_tracks_one_phone_run_key') is not null
     or to_regclass('public.app_repeat_entries_run_start_key') is not null
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check' and contype = 'c'
         and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%'
         and pg_get_constraintdef(oid) like '%steps%'
         and pg_get_constraintdef(oid) not like '%phone_run%') <> 1
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_repeat_tracks') and attname = 'deleted_at' and not attisdropped) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_entries') and polpermissive) <> 1 then
    raise exception 'REPEAT_PHONE_RUN_PREREQUISITE_CHANGED; stop';
  end if;
  if exists (select 1 from public.app_repeat_entries e
              where e.kind = 'distance' and e.deleted_at is null and e.data ? 'start'
              group by e.track_id, e.day, e.data ->> 'start' having count(*) > 1) then
    raise exception 'REPEAT_PHONE_RUN_DUPLICATE_START; stop';
  end if;
end
$$;

-- 1) 기록 칸 검사: 거리 모양에만 phone_run true.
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

-- 2) 달리기 받는 습관은 작업공간에 하나(살아 있는 것끼리만).
create unique index app_repeat_tracks_one_phone_run_key on public.app_repeat_tracks (workspace_id)
  where shape = 'distance' and fields ? 'phone_run' and archived_at is null and deleted_at is null;
-- 3) 시작 시각이 있는 거리 기록은 습관·날짜·시작 시각마다 한 줄(살아 있는 것끼리만).
create unique index app_repeat_entries_run_start_key on public.app_repeat_entries (track_id, day, (data ->> 'start'))
  where kind = 'distance' and deleted_at is null and data ? 'start';

-- 사후 확인: 바꾼 것만 바뀌고 권한·정책 그대로. 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_tracks'))
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_repeat_entries'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_tracks') and polpermissive) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_repeat_entries') and polpermissive) <> 1
     or has_table_privilege('anon', 'public.app_repeat_tracks', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.app_repeat_entries', 'select,insert,update,delete')
     or has_column_privilege('authenticated', 'public.app_repeat_tracks', 'shape', 'update')
     or (select count(*) from pg_index where indisunique and indexrelid in (to_regclass('public.app_repeat_tracks_one_phone_run_key'),
           to_regclass('public.app_repeat_entries_run_start_key'))) <> 2
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_repeat_tracks')
         and conname = 'app_repeat_tracks_fields_check' and convalidated
         and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%'
         and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%') <> 1 then
    raise exception 'REPEAT_PHONE_RUN_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227060000', 'repeat_phone_run', array['HLTH-runs (request 4321): app_repeat_tracks.fields accepts phone_run true on distance tracks only; partial unique: one live phone_run track per workspace, one live distance entry per track, day and start time. No new table/column/function/grant/policy, no anon/PUBLIC/service_role.']);
commit;
