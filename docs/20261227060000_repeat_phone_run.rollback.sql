begin;
-- 20261227060000_repeat_phone_run의 짝 되돌리기(SQL Editor·폰 경로 C 전용).
-- 지우기 전에 화면을 이전 판으로 되돌린다(새 화면은 [가져오기]를 누르면 저장 실패 알림을 띄운다).
-- 되돌리는 것: 기록 칸 검사를 앞 판 문구로, 색인 둘, 이번 기록 1행. 기록 줄(달리기)은 그대로 남는다 — 보통 거리 기록이라 남아도 문제없다.
-- '달리기 받는 습관' 표시(fields.phone_run)가 켜진 습관이 있으면 지우지 않고 멈춘다(자료를 고쳐 통과시키지 않음 — 표시를 끈 뒤 다시 실행).
-- 표시 끄는 차례: 화면을 이전 판으로 되돌린 뒤 그 습관의 [수정] › [저장]을 한 번 누르면 표시가 빠진다. '그만 챙기기'·휴지통에 있는 습관의 표시도 세므로 먼저 되살린 뒤 같은 방법으로 끈다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261227060000' and name = 'repeat_phone_run') <> 1 then
    raise exception 'REPEAT_PHONE_RUN_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_repeat_tracks where fields ? 'phone_run') then
    raise exception 'REPEAT_PHONE_RUN_ROLLBACK_BLOCKED: phone_run in use';
  end if;
end
$$;

drop index public.app_repeat_tracks_one_phone_run_key;
drop index public.app_repeat_entries_run_start_key;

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

delete from supabase_migrations.schema_migrations where version = '20261227060000' and name = 'repeat_phone_run';
commit;
