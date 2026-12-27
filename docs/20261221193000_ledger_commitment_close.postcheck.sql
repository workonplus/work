-- SELECT only. 적용 뒤 기대: 모두 예, records policies는 precheck와 같은 값(같은 이름 항목 비교). 되돌린 뒤 기대: close functions present·migration recorded 아니오 / 나머지 예.
select 'close functions present' as item,case when to_regprocedure('public.app_ledger_commitment_close(uuid,text)') is not null and to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') is not null then '예' else '아니오' end as value
union all select 'close functions invoker, empty search_path, authenticated only',case when (select count(*) from pg_proc where oid in (to_regprocedure('public.app_ledger_commitment_close(uuid,text)'),to_regprocedure('public.app_ledger_commitment_close_undo(uuid)'))
  and not prosecdef and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=2 then '예' else '아니오' end
union all select 'records triggers enabled (audit touch id follow-up)',case when (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_ledger_records') and not tgisinternal
  and tgname in ('app_ledger_records_audit','app_ledger_records_touch','app_ledger_records_assign_id','app_ledger_records_follow_up') and tgenabled='O')=4 then '예' else '아니오' end
union all select 'records and audit RLS on, anon nothing',case when (select count(*) from pg_class where oid in (to_regclass('public.app_ledger_records'),to_regclass('public.app_ledger_audit')) and relrowsecurity)=2
  and not has_table_privilege('anon','public.app_ledger_records','select,insert,update,delete') then '예' else '아니오' end
union all select 'records policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261221193000' and name='ledger_commitment_close') then '예' else '아니오' end;
