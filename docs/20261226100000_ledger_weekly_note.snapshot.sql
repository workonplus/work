-- SELECT only. 적용 전 저장. pg_catalog·cron 예약 표·migration 기록만 읽는다(앱 표의 줄은 읽지 않음). 예약은 이름·시각·켜짐·명령 해시만.
select 'cron job' as kind, jobname as name, schedule || ':active=' || active::text || ':cmd_md5=' || md5(command) || ':user=' || username as definition
  from cron.job
union all select 'cron timezone', 'cron.timezone', coalesce(current_setting('cron.timezone', true), 'none')
union all select 'function', p.proname::text, md5(pg_get_functiondef(p.oid))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'app\_ledger\_weekly\_%'
union all select 'constraint', c.conname::text, md5(pg_get_constraintdef(c.oid))
  from pg_constraint c where c.conrelid = to_regclass('public.app_operator_features')
union all select 'table ACL', c.relname::text, c.relrowsecurity::text || ':' || coalesce(c.relacl::text, 'none')
  from pg_class c where c.oid = to_regclass('public.app_operator_features')
union all select 'policy count', c.relname::text, (select count(*) from pg_policy p where p.polrelid = c.oid)::text
  from pg_class c where c.oid = to_regclass('public.app_operator_features')
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261226100000'
order by 1, 2;
