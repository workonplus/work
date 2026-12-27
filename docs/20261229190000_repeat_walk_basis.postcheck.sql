-- SELECT only. pg_catalog와 migration 기록만 읽는다. 적용 뒤 모두 예, 되돌린 뒤에도 모두 예(기록이 없으면 옛 모양, 있으면 새 모양).
with history as (select count(*) filter(where name='repeat_walk_basis') as named,count(*) as n from supabase_migrations.schema_migrations where version='20261229190000'),
old_shape as (select count(*) as n from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check' and convalidated
  and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) not like '%walk_basis%'),
new_shape as (select count(*) as n from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check' and convalidated
  and pg_get_constraintdef(oid) like '%phone_run%' and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) like '%walk_basis%')
select 'check and history agree' as item,case when (history.n=0 and old_shape.n=1 and new_shape.n=0)
  or (history.n=1 and history.named=1 and old_shape.n=0 and new_shape.n=1) then '예' else '아니오' end as ok
  from history,old_shape,new_shape
union all select 'RLS on, one policy, anon nothing',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_repeat_tracks'))
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_tracks') and polpermissive)=1
  and not has_table_privilege('anon',to_regclass('public.app_repeat_tracks'),'select,insert,update,delete') then '예' else '아니오' end;
