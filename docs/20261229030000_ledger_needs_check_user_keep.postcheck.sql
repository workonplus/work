-- SELECT only. 적용 뒤 기대: 모두 예, ledger records policies는 precheck와 같은 값. 되돌린 뒤 기대: 'keeps user-touched'와 migration recorded 아니오 / 나머지 예.
select 'record function keeps user-touched records (new body)' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)') and md5(prosrc)='bafe6e8545362f209c9c34c5d2953234')=1 then '예' else '아니오' end as value
union all select 'record function invoker, volatile, empty search_path, authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)')
  and not prosecdef and provolatile='v' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'user touched function present (invoker, stable)',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_ledger_user_touched_at(uuid)') and not prosecdef and provolatile='s')=1 then '예' else '아니오' end
union all select 'ledger records RLS on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_ledger_records')) then '예' else '아니오' end
union all select 'ledger records policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261229030000' and name='ledger_needs_check_user_keep') then '예' else '아니오' end;
