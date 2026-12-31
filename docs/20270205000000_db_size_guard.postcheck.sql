-- SELECT only. 적용 뒤 바로, 그리고 다음 날 아침에 한 번 더 실행해 캡처한다. 예/아니오 항목은 모두 예. 다음 날에는 'days recorded'가 1 이상이어야 한다(매일 정리 02:43 KST).
-- 'cron history MB'는 하루 정리와 자동 VACUUM 뒤에 준다(바로 줄지 않는다).
-- expect: migration recorded = 예
-- expect: retention function new version = 예
-- expect: web2_feed_tick calls one function = 예
-- expect: web2_tgb_alert_tick calls one function = 예
-- expect: web2_tg_contacts_auto_tick calls one function = 예
-- expect: history trim keeps successes 1 day = 예
-- expect: functions closed to API roles = 예
-- expect: size table closed to API roles = 예
-- expect: database size MB = 기록
-- expect: cron history MB = 기록
-- expect: ops_backup MB = 기록
-- expect: ops_backup over 5MB = 기록
-- expect: days recorded = 기록
-- expect: last recorded MB = 기록
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20270205000000' and name = 'db_size_guard') = 1 then '예' else '아니오' end as value
union all select 'retention function new version' as item, case when (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.app_retention_daily()')) = '95847b76bde5bd2e0bbc85aab54dd575' then '예' else '아니오' end as value
union all select 'web2_feed_tick calls one function' as item, case when exists (select 1 from cron.job where jobname = 'web2_feed_tick' and schedule = '* * * * *' and active and command = 'select private.app_feed_tick()') then '예' else '아니오' end as value
union all select 'web2_tgb_alert_tick calls one function' as item, case when exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick' and schedule = '*/5 * * * *' and active and command = 'select private.app_tgb_alert_tick()') then '예' else '아니오' end as value
union all select 'web2_tg_contacts_auto_tick calls one function' as item, case when exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick' and schedule = '8,18,28,38,48,58 * * * *' and active and command = 'select private.app_tg_contacts_auto_tick()') then '예' else '아니오' end as value
union all select 'history trim keeps successes 1 day' as item, case when exists (select 1 from cron.job where jobname = 'web2_cron_history_trim' and active and command like '%interval ''1 day''%') then '예' else '아니오' end as value
union all select 'functions closed to API roles' as item, case when not exists (select 1 from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('app_feed_tick','app_tgb_alert_tick','app_tg_contacts_auto_tick','app_db_size_watch','app_retention_daily') and (p.prosecdef or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))) then '예' else '아니오' end as value
union all select 'size table closed to API roles' as item, case when (select c.relrowsecurity from pg_class c where c.oid = to_regclass('private.app_db_size_days')) and not has_table_privilege('anon', 'private.app_db_size_days', 'select') and not has_table_privilege('authenticated', 'private.app_db_size_days', 'select') and not has_table_privilege('service_role', 'private.app_db_size_days', 'select') then '예' else '아니오' end as value
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'cron history MB', (pg_total_relation_size('cron.job_run_details') / 1048576)::text
union all select 'ops_backup MB', coalesce((select (sum(pg_total_relation_size(c.oid)) / 1048576)::bigint from pg_class c where c.relnamespace = to_regnamespace('ops_backup') and c.relkind = 'r'), 0)::text
union all select 'ops_backup over 5MB', (select count(*) from pg_class c where c.relnamespace = to_regnamespace('ops_backup') and c.relkind = 'r' and pg_total_relation_size(c.oid) > 5 * 1048576)::text
union all select 'days recorded', (select count(*) from private.app_db_size_days)::text
union all select 'last recorded MB', coalesce((select d.size_mb::text from private.app_db_size_days d order by d.day desc limit 1), '아직');
