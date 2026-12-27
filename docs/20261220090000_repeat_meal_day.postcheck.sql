-- SELECT only. 적용 뒤 기대: 모두 예. 되돌린 뒤 기대: migration recorded 아니오 / shape check function accepts day 아니오 / 나머지 예.
select 'shape check function accepts day' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_repeat_data_ok(text,jsonb)')
  and not prosecdef and provolatile='i' and proconfig=array['search_path=""'] and md5(prosrc)='d0f226aa4f0428737a95119bc9db1c25')=1 then '예' else '아니오' end as value
union all select 'entry check constraint uses the function',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_repeat_entries')
  and conname='app_repeat_entries_data_check' and convalidated and pg_get_constraintdef(oid) like '%app_repeat_data_ok(kind, data)%') then '예' else '아니오' end
union all select 'shape check runs for authenticated only',case when has_function_privilege('authenticated',to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),'execute')
  and not has_function_privilege('anon',to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),'execute')
  and not has_function_privilege('service_role',to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),'execute') then '예' else '아니오' end
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261220090000' and name='repeat_meal_day') then '예' else '아니오' end;
