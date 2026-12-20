-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'shape check function is the repeat_tracks version' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_repeat_data_ok(text,jsonb)')
  and not prosecdef and provolatile='i' and proconfig=array['search_path=""'] and md5(prosrc)='e66828cb9e6348f67d85557374f8aff6')=1 then '예' else '아니오' end as value
union all select 'entry check constraint uses the function',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_repeat_entries')
  and conname='app_repeat_entries_data_check' and convalidated and pg_get_constraintdef(oid) like '%app_repeat_data_ok(kind, data)%') then '예' else '아니오' end
union all select 'shape check runs for authenticated only',case when has_function_privilege('authenticated',to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),'execute')
  and not has_function_privilege('anon',to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),'execute')
  and not has_function_privilege('service_role',to_regprocedure('private.app_repeat_data_ok(text,jsonb)'),'execute') then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261220090000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
