-- SELECT only. 되돌린 실행(undone)은 세지 않는다. 적용 뒤 기대: 예/아니오 줄은 모두 예. 개수 줄은 기록(적용 전 docs/ops/ledger-commitment-fix-count.sql 숫자와 맞는지 본다).
-- expect: one-time fix runs = 기록
-- expect: commitments superseded by the fix = 기록
-- expect: new needs_check commitments made by the fix = 기록
select 'every superseded commitment of the fix points at a live record of the same workspace' as item,case when not exists(
  select 1 from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' join public.app_ledger_records r on r.id=c.record_id
   where c.action='replaced' and a.status='done' and (r.validity<>'superseded' or not exists(select 1 from public.app_ledger_records n where n.id=r.superseded_by and n.workspace_id=r.workspace_id and n.validity in ('current','needs_check')))) then '예' else '아니오' end as value
union all select 'nothing was deleted or retired by the fix',case when not exists(select 1 from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' and a.status='done' where c.action='retired') then '예' else '아니오' end
union all select 'fix function: no API role can run it',case when not has_function_privilege('anon','private.app_ledger_commitment_fix_run()','execute') and not has_function_privilege('authenticated','private.app_ledger_commitment_fix_run()','execute') and not has_function_privilege('service_role','private.app_ledger_commitment_fix_run()','execute') then '예' else '아니오' end
union all select 'records made by the fix equal the marks',case when (select count(*) from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' and a.status='done' where c.action='created')
  =(select count(*) from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' and a.status='done' where c.action='replaced' and c.detail ? 'fix') then '예' else '아니오' end
union all select 'merged commitments have the same due date as the one kept',case when not exists(select 1 from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' and a.status='done'
  join public.app_ledger_records r on r.id=c.record_id join public.app_ledger_records n on n.id=(c.detail->>'replaced_by_id')::uuid where c.action='replaced' and c.detail ? 'tidy' and r.follow_up_on is distinct from n.follow_up_on) then '예' else '아니오' end
union all select 'one-time fix runs',(select count(*)::text from public.app_ledger_auto_runs a where a.counts ? 'one_time_fix' and a.status='done')
union all select 'commitments superseded by the fix',(select count(*)::text from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' and a.status='done' where c.action='replaced')
union all select 'new needs_check commitments made by the fix',(select count(*)::text from public.app_ledger_record_changes c join public.app_ledger_auto_runs a on a.id=c.run_id and a.counts ? 'one_time_fix' and a.status='done' where c.action='created')
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261228220000' and name='ledger_commitment_fix') then '예' else '아니오' end;
