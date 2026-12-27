begin;
-- 잊지 말기 '지난 약속' 줄 [지킴]·[됐어](요청 4905번, 2026-12-21 사용자 결정, 설계 docs/design/ledger-commitment-auto.md A3.1·A5).
-- 약속을 닫을 때 옛 줄의 상태 칸을 덮어쓰지 않고 '옛 약속은 대체됨 + 상태만 바꾼 새 약속을 더함' 하나로 처리하는 서버 함수 두 개를 만든다.
--   1) public.app_ledger_commitment_close(p_record_id uuid, p_to text)
--      주인만(auth.uid() → private.app_is_workspace_owner), 약속(kind='commitment')·상태 '기다림'·대체·폐기 아님(validity current·needs_check, superseded_by 비어 있음)일 때만.
--      p_to는 fulfilled(지킴)·cancelled(됐어)만. 새 줄 = 옛 줄 내용 그대로(제목·요지·확인일·상대·주제 등) + 상태만 p_to, 유효 current.
--      옛 줄의 근거 줄(app_ledger_record_sources)과 조직·사업·회의 연결을 새 줄로 옮겨 적는다(옛 줄 것은 그대로, AI 연결 고치기와 같은 방식).
--      옛 줄은 superseded_by = 새 줄, supersede_reason = 고정 글('사용자가 지킴으로 닫음'·'사용자가 됐어로 닫음')만 바꾸고 제목·요지·상태는 덮어쓰지 않는다.
--      옛 줄 바뀜은 기존 감사 트리거(app_ledger_records_audit)가 바꾸기 전 값으로 남긴다. 반환 {ok, id, ledger_id, replaced, status}.
--   2) public.app_ledger_commitment_close_undo(p_new_id uuid)
--      위 함수가 만든 새 줄 하나를 되돌린다: 새 줄은 폐기(validity retired, 지우지 않음), 옛 줄은 superseded_by 비우고 이전 유효·사유로.
--      이전 값은 닫을 때 감사 기록(바꾸기 전 값)에서 읽는다. 그 사이 다른 변경(새 줄 고침·근거 줄·연결 추가·자동 기록 흔적, 옛 줄의 뒤 감사 기록,
--      다른 줄이 새 줄을 대체·가리킴)이 있으면 거절한다. 반환 {ok, restored, retired, id}.
-- 권한: 둘 다 SECURITY INVOKER·search_path 빈칸(원장 함수 관례, 20261218110100과 같음) — 표 RLS(주인만)·칸별 권한을 그대로 지난다.
--   실행은 authenticated만(PUBLIC·anon·service_role 회수). 표·칸·정책·RLS·트리거·자료 변경 없음. 새 표 없음.
-- 안 하는 것: 기존 함수 교체, 감사·자동 기록 표 변경, rtw_* 객체.
-- 짝 파일: docs/20261221193000_ledger_commitment_close.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261221193000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261218110100' and name = 'ledger_commitment_fns') <> 1
     or to_regprocedure('public.app_ledger_commitment_close(uuid,text)') is not null
     or to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') is not null
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_ledger_copy_lines(uuid,uuid,uuid)') and not prosecdef
           and proconfig = array['search_path=""'] and has_function_privilege('authenticated', oid, 'execute')
           and not has_function_privilege('anon', oid, 'execute')) <> 1
     or to_regclass('public.app_ledger_record_changes') is null
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_ledger_records') and not tgisinternal
           and tgname in ('app_ledger_records_audit', 'app_ledger_records_touch', 'app_ledger_records_assign_id', 'app_ledger_records_follow_up')
           and tgenabled = 'O') <> 4
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_ledger_records'))
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_ledger_audit'))
     or has_table_privilege('anon', 'public.app_ledger_records', 'select,insert,update,delete')
     or not has_column_privilege('authenticated', 'public.app_ledger_records', 'superseded_by', 'update')
     or not has_column_privilege('authenticated', 'public.app_ledger_records', 'follow_up_basis', 'insert')
     or not has_column_privilege('authenticated', 'public.app_ledger_records', 'event_turn', 'insert')
     or not has_table_privilege('authenticated', 'public.app_ledger_audit', 'select') then
    raise exception 'LEDGER_COMMITMENT_CLOSE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 약속 닫기: 옛 약속은 대체됨 + 상태만 바꾼 새 약속.
create function public.app_ledger_commitment_close(p_record_id uuid, p_to text)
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

-- 2) 약속 닫기 되돌리기: 새 줄은 폐기(지우지 않음), 옛 줄은 이전 유효·사유로. 그 사이 다른 변경이 있으면 거절.
create function public.app_ledger_commitment_close_undo(p_new_id uuid)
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

revoke all on function public.app_ledger_commitment_close(uuid, text) from public, anon, service_role;
revoke all on function public.app_ledger_commitment_close_undo(uuid) from public, anon, service_role;
grant execute on function public.app_ledger_commitment_close(uuid, text) to authenticated;
grant execute on function public.app_ledger_commitment_close_undo(uuid) to authenticated;

-- 사후 확인: 두 함수가 INVOKER·search_path 빈칸·authenticated만 실행, 표 권한·RLS 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_ledger_commitment_close(uuid,text)'),
           to_regprocedure('public.app_ledger_commitment_close_undo(uuid)'))
           and not prosecdef and proconfig = array['search_path=""']
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')
           and coalesce(proacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 2
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_ledger_records'))
     or has_table_privilege('anon', 'public.app_ledger_records', 'select,insert,update,delete') then
    raise exception 'LEDGER_COMMITMENT_CLOSE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261221193000', 'ledger_commitment_close', array['LEDGER commitment close (request 4905): public.app_ledger_commitment_close(uuid,text) closes a waiting commitment as superseded + new record with status fulfilled/cancelled (content, source lines, non-record links copied; old title/summary/status not overwritten), public.app_ledger_commitment_close_undo(uuid) retires that new record and restores the old one from the audit before-values, refusing if anything changed in between. Both SECURITY INVOKER, empty search_path, owner check, execute for authenticated only (no PUBLIC/anon/service_role). No table, column, grant, policy, RLS, trigger or row change.']);
commit;
