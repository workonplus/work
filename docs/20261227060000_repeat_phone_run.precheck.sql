-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). pg_catalog와 migration 기록, 겹치는 줄이 있는지(있음·없음)만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227060000') then '예' else '아니오' end as value
union all select 'meal maintain kcal migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261221120000' and name='repeat_meal_maintain_kcal') then '예' else '아니오' end
union all select 'fields check is the previous shape',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check'
  and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%steps%' and pg_get_constraintdef(oid) not like '%phone_run%') then '예' else '아니오' end
union all select 'new indexes absent',case when to_regclass('public.app_repeat_tracks_one_phone_run_key') is null and to_regclass('public.app_repeat_entries_run_start_key') is null then '예' else '아니오' end
union all select 'no two live distance rows share track, day and start',case when not exists(select 1 from public.app_repeat_entries e where e.kind='distance' and e.deleted_at is null and e.data ? 'start'
  group by e.track_id,e.day,e.data->>'start' having count(*)>1) then '예' else '아니오' end
union all select 'one permissive policy each',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_tracks') and polpermissive)=1
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_entries') and polpermissive)=1 then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
