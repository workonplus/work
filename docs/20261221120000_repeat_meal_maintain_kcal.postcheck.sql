-- SELECT only. pg_catalog와 migration 기록만 읽는다. 적용 뒤 모두 예, 되돌린 뒤에도 모두 예(기록이 없으면 옛 모양, 있으면 새 모양).
with history as (select count(*) filter(where name='repeat_meal_maintain_kcal') as named,count(*) as n from supabase_migrations.schema_migrations where version='20261221120000'),
newfn as (select count(*) as n from pg_proc where oid=to_regprocedure('private.app_repeat_meal_goal_v2_ok(jsonb)')),
fn_ok as (select count(*) as n from pg_proc where oid in (to_regprocedure('private.app_repeat_meal_goal_v2_ok(jsonb)'),to_regprocedure('private.app_repeat_check_goal_ok(jsonb)'))
  and not prosecdef and proconfig=array['search_path=""'] and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and has_function_privilege('authenticated',oid,'execute')),
old_shape as (select count(*) as n from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check'
  and pg_get_constraintdef(oid) like '%app_repeat_goal_ok%' and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) like '%steps%' and pg_get_constraintdef(oid) not like '%app_repeat_meal_goal_v2_ok%'),
new_shape as (select count(*) as n from pg_constraint where conrelid=to_regclass('public.app_repeat_tracks') and conname='app_repeat_tracks_fields_check'
  and pg_get_constraintdef(oid) like '%app_repeat_meal_goal_v2_ok%' and pg_get_constraintdef(oid) like '%app_repeat_check_goal_ok%' and pg_get_constraintdef(oid) like '%steps%')
select 'check, functions and history agree' as item,case when (history.n=0 and newfn.n=0 and old_shape.n=1 and new_shape.n=0)
  or (history.n=1 and history.named=1 and newfn.n=1 and fn_ok.n=2 and old_shape.n=0 and new_shape.n=1) then '예' else '아니오' end as ok
  from history,newfn,fn_ok,old_shape,new_shape
union all select 'RLS on, one policy, anon nothing',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_repeat_tracks'))
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_tracks') and polpermissive)=1
  and not has_table_privilege('anon',to_regclass('public.app_repeat_tracks'),'select,insert,update,delete') then '예' else '아니오' end;
