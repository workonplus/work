begin;
-- 원장 기록 표(public.app_ledger_records)에서 쓰지 않는 직접 수정 권한을 거둔다(이슈 4931, 규칙 docs/rules/ledger.md — 원장에 쓰는 길은 정해진 서버 함수뿐).
-- 지금(20261021082000): authenticated에 칸 23개의 UPDATE 권한이 있다. 실제로 쓰는 길(서버 함수·AI 연결·전용 봇·앱·폰 앱)을 모두 따라가 보면
--   UPDATE로 바꾸는 칸은 넷뿐이다: validity, superseded_by, supersede_reason, topic_id (대체됨·폐기·확인필요·되돌리기·주제 채우기 — 모두 SECURITY INVOKER 함수라 이 넷은 남긴다).
-- 무엇: 나머지 칸 19개의 UPDATE 권한을 authenticated에서 거둔다(REVOKE만, 넓히는 것 없음).
--   title, summary, scope, sensitivity, importance, confidence, verification, date_start, date_end, date_precision, date_note,
--   event_status, decision_type, decision_reason, evidence_type, counterparty, commitment_status, follow_up_on, note
-- 그대로: SELECT·INSERT·DELETE 권한, 주인만 정책 둘(RLS), 트리거 넷, 다른 원장 표, 함수, 쌓인 자료. 고친 때(updated_at)는 지금처럼 트리거가 적는다.
-- 서버(ai-assist·mcp-read·tg-bot)와 앱은 이 표를 읽기만 하고 쓰기는 함수로만 하므로 앞뒤 어느 판과도 돈다(배포 순서 없음).
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·함수·행 변경, 권한 더하기, rtw_* 객체.
-- 짝: docs/20270101040000_ledger_records_update_narrow.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
declare
  t regclass := to_regclass('public.app_ledger_records');
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270101040000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261021082000')
     or t is null
     or not (select relrowsecurity from pg_class where oid = t)
     or (select count(*) from pg_policy where polrelid = t) <> 2
     -- 표 전체 UPDATE 권한은 없고 칸 단위만 있다(표 전체 권한이 있으면 칸 권한을 거둬도 그대로라 멈춘다).
     or has_table_privilege('authenticated', t, 'update')
     or has_any_column_privilege('anon', t, 'update')
     or has_any_column_privilege('service_role', t, 'update')
     -- 지금 UPDATE 권한이 있는 칸이 처음 원장 migration의 23개 그대로다(다르면 멈춤).
     or (select count(*) from pg_attribute
           where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')) <> 23
     or exists (select 1 from pg_attribute
           where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')
             and attname not in ('commitment_status', 'confidence', 'counterparty', 'date_end', 'date_note', 'date_precision', 'date_start', 'decision_reason', 'decision_type', 'event_status', 'evidence_type', 'follow_up_on', 'importance', 'note', 'scope', 'sensitivity', 'summary', 'supersede_reason', 'superseded_by', 'title', 'topic_id', 'validity', 'verification')) then
    raise exception 'LEDGER_RECORDS_UPDATE_NARROW_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

revoke update (title, summary, scope, sensitivity, importance, confidence, verification, date_start, date_end, date_precision, date_note,
  event_status, decision_type, decision_reason, evidence_type, counterparty, commitment_status, follow_up_on, note)
  on table public.app_ledger_records from authenticated;

do $$
declare
  t regclass := to_regclass('public.app_ledger_records');
begin
  if (select count(*) from pg_attribute
        where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')) <> 4
     or exists (select 1 from pg_attribute
        where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')
          and attname not in ('supersede_reason', 'superseded_by', 'topic_id', 'validity'))
     or has_table_privilege('authenticated', t, 'update')
     or not has_table_privilege('authenticated', t, 'select')
     or not has_table_privilege('authenticated', t, 'delete')
     or not has_column_privilege('authenticated', t, 'title', 'insert')
     or has_any_column_privilege('anon', t, 'select,insert,update')
     or has_any_column_privilege('service_role', t, 'select,insert,update')
     or not (select relrowsecurity from pg_class where oid = t)
     or (select count(*) from pg_policy where polrelid = t) <> 2 then
    raise exception 'LEDGER_RECORDS_UPDATE_NARROW_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270101040000', 'ledger_records_update_narrow', array['Ledger records (issue 4931): REVOKE UPDATE on 19 unused columns of public.app_ledger_records FROM authenticated (title, summary, scope, sensitivity, importance, confidence, verification, date_start, date_end, date_precision, date_note, event_status, decision_type, decision_reason, evidence_type, counterparty, commitment_status, follow_up_on, note). Kept: UPDATE on validity, superseded_by, supersede_reason, topic_id (used by the SECURITY INVOKER ledger functions), SELECT, INSERT, DELETE, both policies, RLS, triggers. No table, column, policy, function or row change; nothing granted.']);
commit;
