-- SELECT only. 조각 실행 뒤에 본다. 값·주소·지문은 찍지 않고 예/아니오만. 모두 예.
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version = '20270107001000' and name = 'tg_contacts_auto_cron') = 1 then '예' else '아니오' end as value
union all select 'job every 10 minutes and active' as item,case when (select count(*) from cron.job where jobname = 'web2_tg_contacts_auto_tick' and schedule = '8,18,28,38,48,58 * * * *' and active) = 1 then '예' else '아니오' end as value
union all select 'fingerprint matches vault key' as item,case when (select count(*) from vault.decrypted_secrets s join public.app_cron_keys k on k.name = s.name
                     where s.name = 'web2_tg_contacts_tick' and length(s.decrypted_secret) = 64
                       and k.secret_sha256 = encode(pg_catalog.sha256(convert_to(s.decrypted_secret, 'UTF8')), 'hex')) = 1 then '예' else '아니오' end as value
union all select 'no secret or URL in job text' as item,case when not exists (select 1 from cron.job j, vault.decrypted_secrets s
                 where j.jobname = 'web2_tg_contacts_auto_tick' and s.name in ('web2_tg_contacts_tick', 'web2_feed_project_url') and position(s.decrypted_secret in j.command) > 0) then '예' else '아니오' end as value
union all select 'job checks the list before calling out' as item,case when exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick' and position('app_tg_contacts_auto_next' in command) > 0 and position('action=contacts-tick' in command) > 0) then '예' else '아니오' end as value;
