-- SELECT only. Run before dry-run/apply. 개수와 pg_catalog·migration 기록만 읽는다(제목·이름·내용 없음).
-- 적용 전 기대: 예/아니오 줄은 모두 예. 개수 줄은 기록만(바로잡을 건수는 docs/ops/ledger-commitment-fix-count.sql로 먼저 센다).
-- expect: waiting commitments in operator workspaces = 기록
-- expect: recent migrations = 기록
select 'commitment functions recorded (20261218110100)' as item,case when exists(select 1 from supabase_migrations.schema_migrations where version='20261218110100') then '예' else '아니오' end as value
union all select 'title helpers recorded (20261228200000)',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261228200000') and to_regprocedure('private.app_call_person_part(text)') is not null then '예' else '아니오' end
union all select 'call titles already aligned (20261228210000)',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261228210000') then '예' else '아니오' end
union all select 'fix function absent',case when to_regprocedure('private.app_ledger_commitment_fix_run()') is null then '예' else '아니오' end
union all select 'no auto run in progress',case when not exists(select 1 from public.app_ledger_auto_runs where status='running' and started_at>now()-interval '2 minutes') then '예' else '아니오' end
union all select 'waiting commitments in operator workspaces',(select count(*)::text from public.app_ledger_records r where r.kind='commitment' and r.commitment_status='waiting' and r.validity in ('current','needs_check') and r.superseded_by is null
  and exists(select 1 from public.app_operator_features f where f.workspace_id=r.workspace_id and f.feature='calls'))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261228220000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
