-- SELECT only. 적용 전에 실행해 캡처한다. 함수 본문 해시·기록·예/아니오만 읽는다(기록 내용 없음).
-- 'operator can be told (bot on, dev_inbox and tg_bot rows)'는 새 함수가 받는 사람을 고르는 조건 그대로다(로그인 없이 허용 표를 직접 본다).
-- 'bot not broken and used within 30 days'가 아니오면 줄은 들어가도 봇이 보내지 않는다. 두 항목은 아니오여도 적용은 된다(기록).
-- expect: new migration absent = 예
-- expect: 20270205000000 recorded = 예
-- expect: size watch as in repository = 예
-- expect: size watch closed to API roles = 예
-- expect: allow table has the two columns = 예
-- expect: operator can be told (bot on, dev_inbox and tg_bot rows) = 기록
-- expect: bot not broken and used within 30 days = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270208000000') then '예' else '아니오' end as value
union all select '20270205000000 recorded', case when exists (select 1 from supabase_migrations.schema_migrations where version = '20270205000000' and name = 'db_size_guard') then '예' else '아니오' end
union all select 'size watch as in repository', case when (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')) = '76c579e70a0c93172c2fc9cdd005e4ff' then '예' else '아니오' end
union all select 'size watch closed to API roles', case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)') and not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) then '예' else '아니오' end
union all select 'allow table has the two columns', case when to_regclass('public.app_operator_features') is not null and (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_operator_features') and a.attname in ('workspace_id', 'feature') and not a.attisdropped) = 2 then '예' else '아니오' end
union all select 'operator can be told (bot on, dev_inbox and tg_bot rows)', case when exists (select 1 from public.app_tg_bot_links l where l.enabled is true and l.tg_chat_id is not null and exists (select 1 from public.app_operator_features f where f.workspace_id = l.workspace_id and f.feature = 'dev_inbox') and exists (select 1 from public.app_operator_features f where f.workspace_id = l.workspace_id and f.feature = 'tg_bot')) then '예' else '아니오' end
union all select 'bot not broken and used within 30 days', case when exists (select 1 from public.app_tg_bot_links l where l.enabled is true and l.tg_chat_id is not null and l.broken_at is null and coalesce(l.last_direct_at, l.linked_at) > now() - interval '30 days') then '예' else '아니오' end;
