-- SELECT only. 적용 전에 실행해 캡처한다. 카탈로그·cron 예약 표·migration 기록·허용 행 개수만 읽는다(줄 내용·작업공간 id는 읽지 않음).
-- expect: prerequisite recorded = 예
-- expect: new migration absent = 예
-- expect: pg_cron ready = 예
-- expect: cron timezone UTC = 예
-- expect: weekly functions absent = 예
-- expect: weekly job absent = 예
-- expect: source tables present = 예
-- expect: full workspace function present = 예
-- expect: feature check has 25 keys without ledger_weekly = 예
-- expect: ledger_weekly rows = 0
-- expect: other cron jobs hash = 기록
select 'prerequisite recorded' as item, case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') then '예' else '아니오' end as value
union all select 'new migration absent', case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261226100000') then '예' else '아니오' end
union all select 'pg_cron ready', case when to_regprocedure('cron.schedule(text,text,text)') is not null and to_regprocedure('cron.unschedule(text)') is not null then '예' else '아니오' end
union all select 'cron timezone UTC', case when coalesce(current_setting('cron.timezone', true), '') in ('GMT', 'UTC', 'Etc/UTC') then '예' else '아니오' end
union all select 'weekly functions absent', case when not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname like 'app\_ledger\_weekly\_%') then '예' else '아니오' end
union all select 'weekly job absent', case when not exists (select 1 from cron.job where jobname = 'web2_ledger_weekly_note') then '예' else '아니오' end
union all select 'source tables present', case when to_regclass('public.app_notes') is not null and to_regclass('public.app_note_folders') is not null
  and to_regclass('public.app_ledger_records') is not null and to_regclass('public.app_ledger_record_sources') is not null
  and to_regclass('public.app_ledger_record_changes') is not null and to_regclass('public.app_mcp_read_log') is not null
  and to_regclass('public.app_ai_usage_events') is not null then '예' else '아니오' end
union all select 'full workspace function present', case when to_regprocedure('public.app_workspace_is_full(uuid)') is not null then '예' else '아니오' end
union all select 'feature check has 25 keys without ledger_weekly', case when (select count(*) from pg_constraint where conrelid = to_regclass('public.app_operator_features')
  and conname = 'app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''full_app''' and pg_get_constraintdef(oid) ~ '''tg_bot''' and pg_get_constraintdef(oid) ~ '''ai_on''' and pg_get_constraintdef(oid) !~ '''ledger_weekly'''
  and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 50) = 1 then '예' else '아니오' end
union all select 'ledger_weekly rows', (select count(*) from public.app_operator_features where feature::text = 'ledger_weekly')::text
union all select 'other cron jobs hash', coalesce((select md5(string_agg(jobid::text || ':' || jobname || ':' || schedule || ':' || active::text || ':' || md5(command), ',' order by jobid))
  from cron.job where jobname is distinct from 'web2_ledger_weekly_note'), 'none');
