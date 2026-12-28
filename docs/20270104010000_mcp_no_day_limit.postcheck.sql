-- SELECT only. 적용 뒤 실행. 모두 예여야 한다.
select 'migration recorded' as item,case when exists (select 1 from supabase_migrations.schema_migrations where version = '20270104010000' and name = 'mcp_no_day_limit') then '예' else '아니오' end as value
union all select 'both gates replaced keeping definer and grants' as item,case when (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and ((p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and md5(p.prosrc) = '92057d79509efd35d43682dfd4da9f91')
           or (p.oid = to_regprocedure('private.app_mcp_gate(text)') and md5(p.prosrc) = '0478e77ccc68a04f7cf3150f61c4d12e'))) = 2 then '예' else '아니오' end as value;
