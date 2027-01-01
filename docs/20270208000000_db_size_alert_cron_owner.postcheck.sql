-- SELECT only. 적용 뒤 바로 실행해 캡처한다. 예/아니오 항목은 모두 예('operator can be told (bot on, dev_inbox and tg_bot rows)'가 아니오면 봇이 꺼져 있거나 허용 줄이 없는 것 — 켜면 다음 날부터 알린다).
-- expect: migration recorded = 예
-- expect: size watch new version = 예
-- expect: size watch closed to API roles = 예
-- expect: operator can be told (bot on, dev_inbox and tg_bot rows) = 기록
-- expect: bot not broken and used within 30 days = 기록
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20270208000000' and name = 'db_size_alert_cron_owner') = 1 then '예' else '아니오' end as value
union all select 'size watch new version', case when (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')) = '8ddb95401f5c52d4dc83aedd0c6f35c5' then '예' else '아니오' end
union all select 'size watch closed to API roles', case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)') and not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) then '예' else '아니오' end
union all select 'operator can be told (bot on, dev_inbox and tg_bot rows)', case when exists (select 1 from public.app_tg_bot_links l where l.enabled is true and l.tg_chat_id is not null and exists (select 1 from public.app_operator_features f where f.workspace_id = l.workspace_id and f.feature = 'dev_inbox') and exists (select 1 from public.app_operator_features f where f.workspace_id = l.workspace_id and f.feature = 'tg_bot')) then '예' else '아니오' end
union all select 'bot not broken and used within 30 days', case when exists (select 1 from public.app_tg_bot_links l where l.enabled is true and l.tg_chat_id is not null and l.broken_at is null and coalesce(l.last_direct_at, l.linked_at) > now() - interval '30 days') then '예' else '아니오' end;
