-- SELECT only. 적용 뒤 실행. 모두 예여야 한다.
select 'migration recorded' as item,case when exists (select 1 from supabase_migrations.schema_migrations where version = '20270106001000' and name = 'tg_find_read_limit') then '예' else '아니오' end as value
union all select 'both gates replaced keeping definer and grants' as item,case when (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and ((p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and md5(p.prosrc) = '74d3eb48afbe5b00aa3bc1dc1837a0fd')
           or (p.oid = to_regprocedure('private.app_mcp_gate(text)') and md5(p.prosrc) = 'aeb11145d61931b44eed39887e344fcb'))) = 2 then '예' else '아니오' end as value
union all select 'read log tool check has 43 names' as item,case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_read_log') and c.conname = 'app_mcp_read_log_tool_check' and c.convalidated
           and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 86 and pg_get_constraintdef(c.oid) like '%''web2_agreement_clause_get''%'
           and pg_get_constraintdef(c.oid) like '%''web2_tg_recipients_find''%') = 1 then '예' else '아니오' end as value;
