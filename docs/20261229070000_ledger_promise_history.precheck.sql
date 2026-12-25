-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations·records policies는 기록만.
-- expect: recent migrations = 기록
-- expect: records policies = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229070000') then '예' else '아니오' end as value
union all select 'ledger_commitment_close applied',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261221193000' and name='ledger_commitment_close') then '예' else '아니오' end
union all select 'function names free',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname in ('app_ledger_promise_history','app_ledger_promise_due')) then '예' else '아니오' end
union all select 'close functions are the previous version',case when (select count(*) from pg_proc where not prosecdef and ((oid=to_regprocedure('public.app_ledger_commitment_close(uuid,text)') and md5(prosrc)='db07c46892ab3f632e2c9ab368281a4d') or (oid=to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') and md5(prosrc)='2e79c566e97da16bdfa7451fc954fff7')))=2 then '예' else '아니오' end
union all select 'said columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_ledger_record_sources') and attname in ('said_on','said_by','said_where') and not attisdropped)=3 then '예' else '아니오' end
union all select 'records policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
