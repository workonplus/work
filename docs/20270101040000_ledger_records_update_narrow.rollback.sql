begin;
-- 20270101040000_ledger_records_update_narrow의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다(승인형 workflow의 rollback 모드는 권한 부여를 받지 않는다).
-- 거둔 칸 19개의 UPDATE 권한을 authenticated에 처음 원장 migration(20261021082000)과 같은 모양으로 다시 주고 기록 1행을 지운다.
-- 표·칸·정책·RLS·트리거·함수·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다. anon·service_role·PUBLIC에는 주지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
declare
  t regclass := to_regclass('public.app_ledger_records');
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20270101040000' and name = 'ledger_records_update_narrow')
     or t is null
     or (select count(*) from pg_attribute
           where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')) <> 4
     or exists (select 1 from pg_attribute
           where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')
             and attname not in ('supersede_reason', 'superseded_by', 'topic_id', 'validity')) then
    raise exception 'LEDGER_RECORDS_UPDATE_NARROW_ROLLBACK_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;
grant update (title, summary, scope, sensitivity, importance, confidence, verification, date_start, date_end, date_precision, date_note,
  event_status, decision_type, decision_reason, evidence_type, counterparty, commitment_status, follow_up_on, note)
  on table public.app_ledger_records to authenticated;
do $$
declare
  t regclass := to_regclass('public.app_ledger_records');
begin
  if (select count(*) from pg_attribute
        where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')) <> 23
     or exists (select 1 from pg_attribute
        where attrelid = t and attnum > 0 and not attisdropped and has_column_privilege('authenticated', t, attnum, 'update')
          and attname not in ('commitment_status', 'confidence', 'counterparty', 'date_end', 'date_note', 'date_precision', 'date_start', 'decision_reason', 'decision_type', 'event_status', 'evidence_type', 'follow_up_on', 'importance', 'note', 'scope', 'sensitivity', 'summary', 'supersede_reason', 'superseded_by', 'title', 'topic_id', 'validity', 'verification'))
     or has_table_privilege('authenticated', t, 'update')
     or has_any_column_privilege('anon', t, 'select,insert,update')
     or has_any_column_privilege('service_role', t, 'select,insert,update')
     or not (select relrowsecurity from pg_class where oid = t) then
    raise exception 'LEDGER_RECORDS_UPDATE_NARROW_ROLLBACK_FAILED; stop';
  end if;
end
$$;
delete from supabase_migrations.schema_migrations where version = '20270101040000' and name = 'ledger_records_update_narrow';
commit;
