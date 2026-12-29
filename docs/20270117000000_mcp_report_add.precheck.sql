-- SELECT only. 적용 전 확인. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- expect: new migration absent = 예
-- expect: no one line migration applied = 예
-- expect: four functions match repository = 예
-- expect: four functions authenticated only = 예
-- expect: new helper absent = 예
-- expect: log tool list is a known one = 예
-- expect: log accepts report = 예
-- expect: bot list unchanged = 예
-- expect: row security on = 예
-- expect: function grants = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270117000000') then '예' else '아니오' end as value
union all select 'no one line migration applied', case when (select count(*) from supabase_migrations.schema_migrations where version = '20270116000000' and name = 'no_one_line') = 1 then '예' else '아니오' end
union all select 'four functions match repository', case when (select count(*) from (values ('public.app_mcp_write(text,jsonb)', '492af8e5f2f1d460be91810712d01f42', false), ('public.app_mcp_write_undo(uuid)', '00afa3db5a3ebc23c022ae29d9c12c67', false), ('private.app_mcp_write_gate(text)', '3a70cd726389af0c383ead4fcc219cce', true), ('private.app_mcp_w_report_body(uuid,text,jsonb)', '1f2ee41bf9697a6a81fbfdff03d98486', false)) v(f, h, d) join pg_proc p on p.oid = to_regprocedure(v.f) where p.prosecdef = v.d and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) = 4 then '예' else '아니오' end
union all select 'four functions authenticated only', case when (select count(*) from (values ('public.app_mcp_write(text,jsonb)'), ('public.app_mcp_write_undo(uuid)'), ('private.app_mcp_write_gate(text)'), ('private.app_mcp_w_report_body(uuid,text,jsonb)')) v(f) join pg_proc p on p.oid = to_regprocedure(v.f) where has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 4 then '예' else '아니오' end
union all select 'new helper absent', case when to_regprocedure('private.app_mcp_w_report_new(uuid,text,jsonb)') is null then '예' else '아니오' end
union all select 'log tool list is a known one', case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) in (112, 116, 118)) = 1 then '예' else '아니오' end
union all select 'log accepts report', case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) like '%''report''%') = 1 then '예' else '아니오' end
union all select 'bot list unchanged', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_report_add%') = 1 then '예' else '아니오' end
union all select 'row security on', case when (select count(*) from pg_class where oid in (to_regclass('public.app_meetings'), to_regclass('public.app_mcp_write_log'), to_regclass('public.app_suborganization_updates')) and relrowsecurity) = 3 then '예' else '아니오' end
union all select 'function grants', (select string_agg(p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, 'default'), '; ' order by p.oid::regprocedure::text) from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_write(text,jsonb)'), to_regprocedure('public.app_mcp_write_undo(uuid)'), to_regprocedure('private.app_mcp_write_gate(text)'), to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)')));
