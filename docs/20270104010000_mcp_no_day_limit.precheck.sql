-- SELECT only. 적용 전 실행. pg_catalog·migration 기록만 읽는다. 모두 예여야 한다.
select 'new migration absent' as item,case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270104010000') then '예' else '아니오' end as value
union all select 'both gates are the expected editions' as item,case when (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and ((p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and md5(p.prosrc) = '446f054c4b71df6b63004cad81d3b79c')
           or (p.oid = to_regprocedure('private.app_mcp_gate(text)') and md5(p.prosrc) = 'd9a9bd417ad2407cf7f7058a8c536089'))) = 2 then '예' else '아니오' end as value;
