-- SELECT only. 적용 전 실행. pg_catalog·migration 기록만 읽는다(호출 기록 내용은 읽지 않음). 모두 예여야 한다.
select 'new migration absent' as item,case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270106001000') then '예' else '아니오' end as value
union all select 'earlier gate migrations recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where (version = '20261217140000' and name = 'tg_send_2_db')
           or (version = '20261226060000' and name = 'tgb_commitment_close_open') or (version = '20261228110000' and name = 'agreement_mcp_read')
           or (version = '20270104010000' and name = 'mcp_no_day_limit')) = 4 then '예' else '아니오' end as value
union all select 'both gates are the expected editions' as item,case when (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and ((p.oid = to_regprocedure('private.app_mcp_write_gate(text)') and md5(p.prosrc) = '92057d79509efd35d43682dfd4da9f91')
           or (p.oid = to_regprocedure('private.app_mcp_gate(text)') and md5(p.prosrc) = '0478e77ccc68a04f7cf3150f61c4d12e'))) = 2 then '예' else '아니오' end as value
union all select 'read log tool check is a known edition' as item,case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_read_log') and c.conname = 'app_mcp_read_log_tool_check' and c.convalidated
           and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 82 and pg_get_constraintdef(c.oid) like '%''web2_agreement_clause_get''%'
           and pg_get_constraintdef(c.oid) not like '%''web2_tg_recipients_find''%') = 1
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_read_log') and c.conname = 'app_mcp_read_log_tool_check' and c.convalidated
           and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 86 and pg_get_constraintdef(c.oid) like '%''web2_agreement_clause_get''%'
           and pg_get_constraintdef(c.oid) like '%''web2_tg_recipients_find''%') = 1 then '예' else '아니오' end as value;
