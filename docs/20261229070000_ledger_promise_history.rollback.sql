begin;
-- 20261229070000_ledger_promise_history의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 삭제는 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 이력 읽기 함수 둘을 지우고, 닫기 함수 둘을 앞 정의(20261221193000)로 되돌리고, 기록 1행을 지운다. 표·자료는 그대로다.
-- '2주 뒤에 다시'로 이미 미룬 약속은 그대로 남는다(지우지 않음). 화면 PR이 들어간 뒤라면 화면 PR을 먼저 되돌린다(아니면 이력 창이 '못 읽었어요'만 보인다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229070000' and name = 'ledger_promise_history') <> 1 then
    raise exception 'LEDGER_PROMISE_HISTORY_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 일정 전 한 장(20261229080000)이 app_ledger_promise_due를 쓴다. 그 되돌리기가 먼저다.
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229080000') then
    raise exception 'LEDGER_PROMISE_HISTORY_ROLLBACK_BLOCKED: roll back 20261229080000_tgb_event_sheet first';
  end if;
end
$$;
drop function public.app_ledger_promise_history(uuid);
drop function private.app_ledger_promise_due(uuid, uuid);
create or replace function public.app_ledger_commitment_close(p_record_id uuid, p_to text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  o public.app_ledger_records%rowtype;
  v_new uuid;
  v_new_lid text;
  v_n integer;
begin
  if p_record_id is null or p_to is null or p_to not in ('fulfilled', 'cancelled') then
    raise exception using errcode = '22023', message = 'LEDGER_CLOSE_BAD_INPUT';
  end if;
  select * into o from public.app_ledger_records r where r.id = p_record_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'LEDGER_CLOSE_NOT_FOUND';
  end if;
  if not private.app_is_workspace_owner(o.workspace_id) then
    raise exception using errcode = '42501', message = 'LEDGER_CLOSE_NOT_OWNER';
  end if;
  if o.kind <> 'commitment' or o.commitment_status is distinct from 'waiting' or o.superseded_by is not null
     or o.validity not in ('current', 'needs_check') then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_CHANGED';
  end if;

  insert into public.app_ledger_records (workspace_id, kind, title, summary, scope, topic_id, sensitivity, importance, validity,
    confidence, verification, date_start, date_end, date_precision, date_note, event_status, decision_type, decision_reason,
    evidence_type, counterparty, commitment_status, follow_up_on, follow_up_basis, event_turn, note)
  values (o.workspace_id, o.kind, o.title, o.summary, o.scope, o.topic_id, o.sensitivity, o.importance, 'current',
    o.confidence, o.verification, o.date_start, o.date_end, o.date_precision, o.date_note, o.event_status, o.decision_type, o.decision_reason,
    o.evidence_type, o.counterparty, p_to, o.follow_up_on, o.follow_up_basis, o.event_turn, o.note)
  returning id, ledger_id into v_new, v_new_lid;

  -- 근거 줄과 조직·사업·회의 연결을 옮겨 적는다(옛 줄 것은 그대로, 다른 원장 기록과의 연결은 옛 줄에 둔다).
  perform private.app_ledger_copy_lines(o.workspace_id, o.id, v_new);
  insert into public.app_ledger_links (workspace_id, record_id, target_organization_id, target_project_id, target_meeting_id, relation, note)
  select o.workspace_id, v_new, l.target_organization_id, l.target_project_id, l.target_meeting_id, l.relation, l.note
    from public.app_ledger_links l
   where l.record_id = o.id and l.workspace_id = o.workspace_id and l.target_record_id is null;

  update public.app_ledger_records r
     set validity = 'superseded', superseded_by = v_new,
         supersede_reason = case p_to when 'fulfilled' then '사용자가 지킴으로 닫음' else '사용자가 됐어로 닫음' end
   where r.id = o.id and r.workspace_id = o.workspace_id and r.superseded_by is null and r.commitment_status = 'waiting';
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_CHANGED';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_new, 'ledger_id', v_new_lid, 'replaced', o.ledger_id, 'status', p_to);
end
$$;

create or replace function public.app_ledger_commitment_close_undo(p_new_id uuid)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  x public.app_ledger_records%rowtype;
  o public.app_ledger_records%rowtype;
  a public.app_ledger_audit%rowtype;
  v_prev text;
  v_reason text;
  v_n integer;
begin
  if p_new_id is null then
    raise exception using errcode = '22023', message = 'LEDGER_CLOSE_BAD_INPUT';
  end if;
  select * into x from public.app_ledger_records r where r.id = p_new_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'LEDGER_CLOSE_NOT_FOUND';
  end if;
  if not private.app_is_workspace_owner(x.workspace_id) then
    raise exception using errcode = '42501', message = 'LEDGER_CLOSE_NOT_OWNER';
  end if;
  select pg_catalog.count(*)::integer into v_n from public.app_ledger_records r
   where r.workspace_id = x.workspace_id and r.superseded_by = x.id;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  select * into o from public.app_ledger_records r where r.workspace_id = x.workspace_id and r.superseded_by = x.id for update;
  select * into a from public.app_ledger_audit au
   where au.workspace_id = x.workspace_id and au.target_table = 'records' and au.target_id = o.id and au.event = 'row_update'
   order by au.created_at desc limit 1;
  if x.kind <> 'commitment' or x.validity <> 'current' or x.commitment_status not in ('fulfilled', 'cancelled')
     or x.updated_at <> x.created_at
     or o.kind <> 'commitment' or o.validity <> 'superseded' or o.commitment_status is distinct from 'waiting'
     or o.supersede_reason is distinct from (case x.commitment_status when 'fulfilled' then '사용자가 지킴으로 닫음' else '사용자가 됐어로 닫음' end)
     -- 옛 줄의 마지막 감사 기록이 닫은 그 거래(새 줄을 만든 때)의 '대체됨' 바꿈이어야 한다.
     or a.id is null or a.created_at <> x.created_at or not (a.detail -> 'before' ? 'superseded_by')
     or coalesce(a.detail -> 'before' ->> 'validity', '') not in ('current', 'needs_check')
     or exists (select 1 from public.app_ledger_audit au where au.target_id = x.id and au.target_table = 'records')
     or exists (select 1 from public.app_ledger_record_changes c where c.record_id = x.id)
     or exists (select 1 from public.app_ledger_record_sources s where s.record_id = x.id and s.created_at <> x.created_at)
     or exists (select 1 from public.app_ledger_links l where l.record_id = x.id and l.created_at <> x.created_at)
     or exists (select 1 from public.app_ledger_links l where l.target_record_id = x.id) then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  v_prev := a.detail -> 'before' ->> 'validity';
  v_reason := case when a.detail -> 'before' ? 'supersede_reason' then a.detail -> 'before' ->> 'supersede_reason' else o.supersede_reason end;

  update public.app_ledger_records r
     set validity = v_prev, superseded_by = null, supersede_reason = v_reason
   where r.id = o.id and r.workspace_id = x.workspace_id and r.validity = 'superseded' and r.superseded_by = x.id;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  update public.app_ledger_records r set validity = 'retired'
   where r.id = x.id and r.workspace_id = x.workspace_id and r.validity = 'current';
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'id', o.id, 'restored', o.ledger_id, 'retired', x.ledger_id);
end
$$;

delete from supabase_migrations.schema_migrations where version = '20261229070000' and name = 'ledger_promise_history';
commit;
