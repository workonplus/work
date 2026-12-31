-- SELECT only. 적용 전에 실행해 캡처한다. 카탈로그·예약 명령의 해시·크기만 읽는다(기록 내용 없음).
-- 'operator can be told'가 아니오여도 적용은 된다(크기는 적고, 봇을 켠 다음 날부터 알린다).
-- expect: new migration absent = 예
-- expect: retention function as in repository = 예
-- expect: web2_feed_tick as in repository = 예
-- expect: web2_tgb_alert_tick as in repository = 예
-- expect: web2_tg_contacts_auto_tick as in repository = 예
-- expect: web2_cron_history_trim as in repository = 예
-- expect: operator can be told (bot on, dev_inbox and tg_bot) = 예
-- expect: database size MB = 기록
-- expect: cron history MB = 기록
-- expect: ops_backup MB = 기록
-- expect: ops_backup over 5MB = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270205000000') then '예' else '아니오' end as value
union all select 'retention function as in repository' as item, case when (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.app_retention_daily()')) = '942ed305dc70a22e1ede8851e0b93952' then '예' else '아니오' end as value
union all select 'web2_feed_tick as in repository' as item, case when exists (select 1 from cron.job where jobname = 'web2_feed_tick' and schedule = '* * * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = 'f2ee94b1aadec1e05479e94f74c95539') then '예' else '아니오' end as value
union all select 'web2_tgb_alert_tick as in repository' as item, case when exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick' and schedule = '*/5 * * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = 'e96a0a09cdb514a45995c9b9bd25d15a') then '예' else '아니오' end as value
union all select 'web2_tg_contacts_auto_tick as in repository' as item, case when exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick' and schedule = '8,18,28,38,48,58 * * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = '083a1c2460ee9e47f39e301b8ae43f0c') then '예' else '아니오' end as value
union all select 'web2_cron_history_trim as in repository' as item, case when exists (select 1 from cron.job where jobname = 'web2_cron_history_trim' and schedule = '43 18 * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = '43dfefc7ce0ad45a12005b485461c33e') then '예' else '아니오' end as value
union all select 'operator can be told (bot on, dev_inbox and tg_bot)' as item, case when exists (select 1 from public.app_tg_bot_links l where l.enabled is true and l.tg_chat_id is not null and private.app_workspace_has_feature(l.workspace_id, 'dev_inbox') and private.app_workspace_has_feature(l.workspace_id, 'tg_bot')) then '예' else '아니오' end as value
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'cron history MB', (pg_total_relation_size('cron.job_run_details') / 1048576)::text
union all select 'ops_backup MB', coalesce((select (sum(pg_total_relation_size(c.oid)) / 1048576)::bigint from pg_class c where c.relnamespace = to_regnamespace('ops_backup') and c.relkind = 'r'), 0)::text
union all select 'ops_backup over 5MB', (select count(*) from pg_class c where c.relnamespace = to_regnamespace('ops_backup') and c.relkind = 'r' and pg_total_relation_size(c.oid) > 5 * 1048576)::text;
