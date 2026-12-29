-- SELECT only. 적용 뒤 확인. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- expect: history row = 예
-- expect: write function is new text = 예
-- expect: write function authenticated only = 예
-- expect: insert closed for authenticated = 예
-- expect: read edit delete kept = 예
-- expect: oneline trigger on = 예
-- expect: meetings rls still on = 예
-- expect: record column grants = 기록
select 'history row' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20270116000000' and name = 'no_one_line') = 1 then '예' else '아니오' end as value
union all select 'write function is new text', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '492af8e5f2f1d460be91810712d01f42') = 1 then '예' else '아니오' end
union all select 'write function authenticated only', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 1 then '예' else '아니오' end
union all select 'insert closed for authenticated', case when (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_business_records') and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'insert')) = 0 then '예' else '아니오' end
union all select 'read edit delete kept', case when (select count(*) from pg_class c where c.oid = to_regclass('public.app_business_records') and c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'delete') and has_column_privilege('authenticated', c.oid, 'body', 'update')) = 1 then '예' else '아니오' end
union all select 'oneline trigger on', case when (select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgrelid = to_regclass('public.app_meetings') and t.tgname = 'app_meetings_oneline_closed' and t.tgenabled = 'O' and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'c5acb7d3082760be712bb783a94d7f8d') = 1 then '예' else '아니오' end
union all select 'meetings rls still on', case when exists (select 1 from pg_class where oid = to_regclass('public.app_meetings') and relrowsecurity) then '예' else '아니오' end
union all select 'record column grants', (select coalesce(string_agg(a.attname || '=' || a.attacl::text, '; ' order by a.attnum), '없음') from pg_attribute a where a.attrelid = to_regclass('public.app_business_records') and a.attacl is not null);
