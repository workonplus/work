-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). pg_catalog와 migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229190000') then '예' else '아니오' end as value
union all select 'phone run migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261227060000' and name='repeat_phone_run') then '예' else '아니오' end
union all select 'fields check is the previous shape',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check' and convalidated
  and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) not like '%walk_basis%') then '예' else '아니오' end
union all select 'RLS on, one policy, anon nothing',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_repeat_tracks'))
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_tracks') and polpermissive)=1
  and not has_table_privilege('anon',to_regclass('public.app_repeat_tracks'),'select,insert,update,delete') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
