-- SELECT only. 카탈로그·cron 예약 표·migration 기록·허용 행 개수만 읽는다. 적용 뒤 모두 예, 되돌린 뒤·dry-run 뒤에도 모두 예.
-- 적용 뒤: 기록 1행 + 키 26개 + 함수 4개 + 예약 1개. 되돌린 뒤·dry-run 뒤: 기록 없음 + 키 25개 + 함수 0개 + 예약 0개.
-- 'other cron jobs hash'는 기대 주석 없이 둔다: 승인형 workflow가 사전 값과 같은지 본다.
with o as (select to_regclass('public.app_operator_features') as r),
history as (select count(*) filter (where name = 'ledger_weekly_note') as named, count(*) as n from supabase_migrations.schema_migrations where version = '20261226100000'),
chk as (select count(*) filter (where pg_get_constraintdef(oid) ~ '''ledger_weekly''' and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 52) as on26,
  count(*) filter (where pg_get_constraintdef(oid) !~ '''ledger_weekly''' and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 50) as on25, count(*) as n
  from pg_constraint where conrelid = (select r from o) and conname = 'app_operator_features_feature_check'),
fn as (select count(*) as n, count(*) filter (where not p.prosecdef and p.proconfig = array['search_path=""'] and coalesce(p.proacl::text, '') !~ '(^|[{,])='
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('service_role', p.oid, 'execute')) as closed
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'app\_ledger\_weekly\_%'),
job as (select count(*) as n, count(*) filter (where schedule = '37 21 * * 6' and active and md5(command) = md5('select private.app_ledger_weekly_run()')) as good
  from cron.job where jobname = 'web2_ledger_weekly_note')
select 'feature check, functions, job and history agree' as item, case when chk.n = 1 and (
  (history.n = 0 and chk.on25 = 1 and fn.n = 0 and job.n = 0)
  or (history.n = 1 and history.named = 1 and chk.on26 = 1 and fn.n = 4 and fn.closed = 4 and job.n = 1 and job.good = 1))
  then '예' else '아니오' end as value
  from history, chk, fn, job
union all select 'operator table: RLS on, no policies', case when (select relrowsecurity from pg_class where oid = (select r from o))
  and not exists (select 1 from pg_policy where polrelid = (select r from o)) then '예' else '아니오' end
union all select 'operator table: no API role or PUBLIC privileges', case when
  not has_table_privilege('authenticated', (select r from o), 'select,insert,update,delete,truncate,references,trigger')
  and not has_table_privilege('anon', (select r from o), 'select,insert,update,delete,truncate,references,trigger')
  and not has_table_privilege('service_role', (select r from o), 'select,insert,update,delete,truncate,references,trigger')
  and not exists (select 1 from pg_class where oid = (select r from o) and relacl::text ~ '(^|[{,])=') then '예' else '아니오' end
union all select 'other cron jobs hash', coalesce((select md5(string_agg(jobid::text || ':' || jobname || ':' || schedule || ':' || active::text || ':' || md5(command), ',' order by jobid))
  from cron.job where jobname is distinct from 'web2_ledger_weekly_note'), 'none');
