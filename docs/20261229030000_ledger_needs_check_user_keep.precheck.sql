-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations·ledger records policies는 기록만.
-- expect: recent migrations = 기록
-- expect: ledger records policies = 기록
select 'commitment functions recorded (20261218110100)' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261218110100' and name='ledger_commitment_fns')=1 then '예' else '아니오' end as value
union all select 'record function is the old one (20261218110100 body)',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)') and md5(prosrc)='5bea7496cfff2fd1e20a58c7ad3c8206')=1 then '예' else '아니오' end
union all select 'record function invoker, volatile, empty search_path, authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)')
  and not prosecdef and provolatile='v' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'user touched function present (invoker, stable)',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_ledger_user_touched_at(uuid)') and not prosecdef and provolatile='s')=1 then '예' else '아니오' end
union all select 'ledger records RLS on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_ledger_records')) then '예' else '아니오' end
union all select 'ledger records policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229030000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
