-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229180000') then '예' else '아니오' end as value
union all select 'repeat_hike migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261229150000' and name='repeat_hike')=1 then '예' else '아니오' end as value
union all select 'data check function is the repeat_hike version' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and not prosecdef and provolatile='i' and proconfig=array['search_path=""'] and md5(prosrc)='441fd392974fcba91bdb6e73c022913a')=1 then '예' else '아니오' end as value
union all select 'function runs for authenticated only' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_repeat_data_ok(text,jsonb)') and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end as value
union all select 'entries RLS on, anon nothing' as item,case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_repeat_entries')) and not has_table_privilege('anon',to_regclass('public.app_repeat_entries'),'select,insert,update,delete') then '예' else '아니오' end as value
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
