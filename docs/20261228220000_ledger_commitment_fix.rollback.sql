begin;
-- 20261228220000_ledger_commitment_fix의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 주인 로그인의 app_auto_ledger_undo(실행)가 하는 일을 같은 순서로 한다(원장 규칙 그대로: 기록은 지우지 않는다).
--   1) 대표·새 약속에 옮겨 적은 근거 줄·연결(이 실행이 더한 줄만)을 뗀다. 옛 약속의 줄은 처음부터 그대로 있다.
--   2) '대체됨'으로 바꾼 옛 약속을 이전 유효 상태로 돌린다(그사이 다른 변경으로 대체 짝이 달라진 것은 그대로 둔다).
--   3) 이 실행이 만든 새 약속(상대만 바로잡은 사본)은 '폐기'로 둔다(지우지 않음).
--   4) 실행 줄을 '되돌림'으로 표시하고 함수와 기록 1행을 지운다.
-- 되살린 약속에는 '되살림' 자국이 남아, 이 migration을 다시 적용해도 같은 약속을 다시 묶지 않는다(되돌린 결정을 뒤집지 않음).
-- 적용 뒤 사용자가 대표·새 약속을 [지킴]·[됐어](앱·텔레그램 봇)로 닫았거나 Claude 대화로 고쳤으면(= 더는 기다리는 약속이 아니면) 그 묶음은 1)·2)·3) 모두 건드리지 않는다
--   (되살리면 이미 닫은 약속이 '기다림'으로 다시 나온다). 그래서 되살아나는 수는 postcheck의 'commitments superseded by the fix'보다 적을 수 있다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_ledger_auto_runs, public.app_ledger_records, public.app_ledger_record_sources, public.app_ledger_links, public.app_ledger_record_changes in share row exclusive mode;
delete from public.app_ledger_record_sources s using public.app_ledger_record_changes c
 where c.line_table = 'record_sources' and c.line_id = s.id and c.workspace_id = s.workspace_id and s.record_id in (select n.id from public.app_ledger_records n where n.workspace_id = s.workspace_id and n.commitment_status = 'waiting' and n.superseded_by is null and n.validity in ('current', 'needs_check'))
   and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix');
delete from public.app_ledger_links l using public.app_ledger_record_changes c
 where c.line_table = 'links' and c.line_id = l.id and c.workspace_id = l.workspace_id and l.record_id in (select n.id from public.app_ledger_records n where n.workspace_id = l.workspace_id and n.commitment_status = 'waiting' and n.superseded_by is null and n.validity in ('current', 'needs_check'))
   and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix');
update public.app_ledger_records r
   set validity = c.detail ->> 'prev_validity', superseded_by = null, supersede_reason = c.detail ->> 'prev_supersede_reason'
  from public.app_ledger_record_changes c
 where c.record_id = r.id and c.workspace_id = r.workspace_id and c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix')
   and r.validity = 'superseded' and r.superseded_by = (c.detail ->> 'replaced_by_id')::uuid
   and r.superseded_by in (select n.id from public.app_ledger_records n where n.workspace_id = r.workspace_id and n.commitment_status = 'waiting' and n.superseded_by is null and n.validity in ('current', 'needs_check'));
insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, note, detail)
select c.workspace_id, c.record_id, 'restored', 'auto', c.run_id, 'CC가 되돌림', '{}'::jsonb
  from public.app_ledger_record_changes c join public.app_ledger_records r on r.id = c.record_id
 where c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix') and r.superseded_by is null and r.validity = c.detail ->> 'prev_validity'
   and not exists (select 1 from public.app_ledger_record_changes u where u.record_id = c.record_id and u.run_id = c.run_id and u.action = 'restored');
update public.app_ledger_records r
   set validity = 'retired'
  from public.app_ledger_record_changes c
 where c.record_id = r.id and c.workspace_id = r.workspace_id and c.action = 'created' and c.detail ? 'fix' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix')
   and r.validity = 'needs_check' and r.commitment_status = 'waiting'
   and not exists (select 1 from public.app_ledger_records o where o.superseded_by = r.id);
insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, note, detail)
select c.workspace_id, c.record_id, 'retired', 'auto', c.run_id, 'CC가 되돌림', '{"undo": "run"}'::jsonb
  from public.app_ledger_record_changes c join public.app_ledger_records r on r.id = c.record_id
 where c.action = 'created' and c.detail ? 'fix' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix') and r.validity = 'retired'
   and not exists (select 1 from public.app_ledger_record_changes u where u.record_id = c.record_id and u.run_id = c.run_id and u.action = 'retired');
update public.app_ledger_auto_runs a set status = 'undone', undone_at = now()
 where a.run_kind = 'tidy' and a.status = 'done' and a.counts ? 'one_time_fix';
drop function if exists private.app_ledger_commitment_fix_run();
delete from supabase_migrations.schema_migrations where version = '20261228220000' and name = 'ledger_commitment_fix';
commit;
