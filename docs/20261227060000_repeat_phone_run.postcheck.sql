-- SELECT only. pg_catalog와 migration 기록만 읽는다. 적용 뒤 모두 예, 되돌린 뒤에도 모두 예(기록이 없으면 옛 모양, 있으면 새 모양).
with history as (select count(*) filter(where name='repeat_phone_run') as named,count(*) as n from supabase_migrations.schema_migrations where version='20261227060000'),
idx as (select count(*) as n from pg_index where indisunique and indexrelid in (to_regclass('public.app_repeat_tracks_one_phone_run_key'),to_regclass('public.app_repeat_entries_run_start_key'))),
old_shape as (select count(*) as n from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check'
  and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%steps%' and pg_get_constraintdef(oid) not like '%phone_run%'),
new_shape as (select count(*) as n from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check'
  and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%steps%' and pg_get_constraintdef(oid) like '%phone_run%')
select 'check, indexes and history agree' as item,case when (history.n=0 and idx.n=0 and old_shape.n=1 and new_shape.n=0)
  or (history.n=1 and history.named=1 and idx.n=2 and old_shape.n=0 and new_shape.n=1) then '예' else '아니오' end as ok
  from history,idx,old_shape,new_shape
union all select 'RLS on, one policy each, anon nothing',case when (select count(*) from pg_class where oid in (to_regclass('public.app_repeat_tracks'),to_regclass('public.app_repeat_entries')) and relrowsecurity)=2
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_tracks') and polpermissive)=1
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_entries') and polpermissive)=1
  and not has_table_privilege('anon',to_regclass('public.app_repeat_tracks'),'select,insert,update,delete')
  and not has_table_privilege('anon',to_regclass('public.app_repeat_entries'),'select,insert,update,delete') then '예' else '아니오' end;
