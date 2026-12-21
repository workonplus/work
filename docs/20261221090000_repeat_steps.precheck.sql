-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'data check function is the repeat_meal_day version' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_repeat_data_ok(text,jsonb)')
  and not prosecdef and provolatile='i' and proconfig=array['search_path=""'] and md5(prosrc)='d0f226aa4f0428737a95119bc9db1c25')=1 then '예' else '아니오' end as value
union all select 'reshape function is the repeat_track_reshape version',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_repeat_track_reshape(uuid,timestamptz,text,text,text,integer,integer[],jsonb,integer,timestamptz)')
  and prosecdef and proconfig=array['search_path=""'] and md5(prosrc)='1c35327afb6e24bd2b4e9f262516adc6')=1 then '예' else '아니오' end
union all select 'two functions run for authenticated only',case when (select count(*) from pg_proc where oid in (to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),
  to_regprocedure('public.app_repeat_track_reshape(uuid,timestamptz,text,text,text,integer,integer[],jsonb,integer,timestamptz)'))
  and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=2 then '예' else '아니오' end
union all select 'three checks have no steps yet',case when (select count(*) from pg_constraint where conname in ('app_repeat_tracks_shape_check','app_repeat_entries_kind_check','app_repeat_tracks_fields_check')
  and conrelid in (to_regclass('public.app_repeat_tracks'),to_regclass('public.app_repeat_entries')) and convalidated and pg_get_constraintdef(oid) not like '%steps%')=3 then '예' else '아니오' end
union all select 'new indexes absent',case when to_regclass('public.app_repeat_tracks_one_steps_key') is null and to_regclass('public.app_repeat_entries_steps_day_key') is null then '예' else '아니오' end
union all select 'RLS on, one permissive policy each, anon nothing',case when (select count(*) from pg_class where oid in (to_regclass('public.app_repeat_tracks'),to_regclass('public.app_repeat_entries')) and relrowsecurity)=2
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_tracks') and polpermissive)=1
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_repeat_entries') and polpermissive)=1
  and not has_table_privilege('anon','public.app_repeat_tracks','select,insert,update,delete')
  and not has_table_privilege('anon','public.app_repeat_entries','select,insert,update,delete') then '예' else '아니오' end
union all select 'source columns not insertable by authenticated',case when not has_column_privilege('authenticated','public.app_repeat_entries','source','insert')
  and not has_column_privilege('authenticated','public.app_repeat_entries','source_ref','insert') then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261221090000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
