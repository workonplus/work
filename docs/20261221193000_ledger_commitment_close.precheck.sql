-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
-- expect: records policies = 기록
select 'ledger commitment fns recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261218110100' and name='ledger_commitment_fns')=1 then '예' else '아니오' end as value
union all select 'close functions absent',case when to_regprocedure('public.app_ledger_commitment_close(uuid,text)') is null and to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') is null then '예' else '아니오' end
union all select 'copy lines helper invoker for authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_ledger_copy_lines(uuid,uuid,uuid)') and not prosecdef
  and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute'))=1 then '예' else '아니오' end
union all select 'records triggers enabled (audit touch id follow-up)',case when (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_ledger_records') and not tgisinternal
  and tgname in ('app_ledger_records_audit','app_ledger_records_touch','app_ledger_records_assign_id','app_ledger_records_follow_up') and tgenabled='O')=4 then '예' else '아니오' end
union all select 'records and audit RLS on, anon nothing',case when (select count(*) from pg_class where oid in (to_regclass('public.app_ledger_records'),to_regclass('public.app_ledger_audit')) and relrowsecurity)=2
  and not has_table_privilege('anon','public.app_ledger_records','select,insert,update,delete') then '예' else '아니오' end
union all select 'records policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261221193000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
