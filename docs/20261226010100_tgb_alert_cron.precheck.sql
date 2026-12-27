-- SELECT only. SQL Editor에서 조각 실행 전에 본다. 값·주소는 찍지 않고 예/아니오만. 모두 예여야 실행한다.
select 'alerts migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261226010000' and name='tgb_alerts')=1 then '예' else '아니오' end as value
union all select 'this migration not recorded',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226010100') then '예' else '아니오' end
union all select 'wake function exists',case when to_regprocedure('public.app_tg_bot_alerts_wake()') is not null then '예' else '아니오' end
union all select 'cron and net ready',case when to_regprocedure('cron.schedule(text,text,text)') is not null and to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then '예' else '아니오' end
union all select 'cron timezone UTC',case when coalesce(current_setting('cron.timezone',true),'') in ('GMT','UTC','Etc/UTC') then '예' else '아니오' end
union all select 'job absent',case when not exists(select 1 from cron.job where jobname='web2_tgb_alert_tick') then '예' else '아니오' end
union all select 'tick value in vault (32+ chars)',case when (select count(*) from vault.decrypted_secrets where name='web2_tgb_tick' and length(decrypted_secret)>=32)=1 then '예' else '아니오' end
union all select 'project URL shape',case when (select count(*) from vault.decrypted_secrets where name='web2_feed_project_url' and decrypted_secret ~ '^https://[a-z0-9]{20}\.supabase\.co$')=1 then '예' else '아니오' end;
