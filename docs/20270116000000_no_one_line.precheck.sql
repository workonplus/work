-- SELECT only. 적용 전 확인(승인형 DB workflow 또는 SQL Editor). pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- expect: new migration absent = 예
-- expect: day line migration applied = 예
-- expect: write function matches repository = 예
-- expect: write function authenticated only = 예
-- expect: insert columns are seven = 예
-- expect: read edit delete kept = 예
-- expect: trigger absent = 예
-- expect: record column grants = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270116000000') then '예' else '아니오' end as value
union all select 'day line migration applied', case when (select count(*) from supabase_migrations.schema_migrations where version = '20270110001000' and name = 'mcp_day_line_to_diary') = 1 then '예' else '아니오' end
union all select 'write function matches repository', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '123fa6a080ed2577bead976d2423bf70') = 1 then '예' else '아니오' end
union all select 'write function authenticated only', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 1 then '예' else '아니오' end
union all select 'insert columns are seven', case when (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_business_records') and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'insert')) = 7 then '예' else '아니오' end
union all select 'read edit delete kept', case when (select count(*) from pg_class c where c.oid = to_regclass('public.app_business_records') and c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'delete') and has_column_privilege('authenticated', c.oid, 'body', 'update')) = 1 then '예' else '아니오' end
union all select 'trigger absent', case when (to_regprocedure('private.app_meetings_oneline_closed()') is null and not exists (select 1 from pg_trigger where tgrelid = to_regclass('public.app_meetings') and tgname = 'app_meetings_oneline_closed')) then '예' else '아니오' end
union all select 'record column grants', (select coalesce(string_agg(a.attname || '=' || a.attacl::text, '; ' order by a.attnum), '없음') from pg_attribute a where a.attrelid = to_regclass('public.app_business_records') and a.attacl is not null);
