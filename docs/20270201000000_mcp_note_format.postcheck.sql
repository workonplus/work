-- SELECT only. 적용 뒤 확인. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- expect: history row = 예
-- expect: function is new text = 예
-- expect: function authenticated only = 예
-- expect: row security on = 예
-- expect: function grants = 기록
select 'history row' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20270201000000' and name = 'mcp_note_format') = 1 then '예' else '아니오' end as value
union all select 'function is new text', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '80595f701872aa2d6a80bf563a410a86') = 1 then '예' else '아니오' end
union all select 'function authenticated only', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 1 then '예' else '아니오' end
union all select 'row security on', case when (select count(*) from pg_class where oid in (to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates'), to_regclass('public.app_mcp_write_log')) and relrowsecurity) = 3 then '예' else '아니오' end
union all select 'function grants', (select coalesce(p.proacl::text, 'default') from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)'));
