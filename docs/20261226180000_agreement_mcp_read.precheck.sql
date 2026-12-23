-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(기록 내용 없음).
-- expect: new migration absent = 예
-- expect: bot db and agreement clauses applied = 예
-- expect: gate is the bot db edition = 예
-- expect: tool check is the bot db edition (36 names) = 예
-- expect: agreement read functions absent = 예
-- expect: helper functions present = 예
-- expect: bargaining tables RLS on with feature policies = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226180000') then '예' else '아니오' end as value
union all select 'bot db and agreement clauses applied',case when (select count(*) from supabase_migrations.schema_migrations where (version='20261226000000' and name='tg_bot_db') or (version='20261226170000' and name='agreement_clauses') or (version='20261216220000' and name='bargaining_mcp_read'))=3 then '예' else '아니오' end
union all select 'gate is the bot db edition',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_mcp_gate(text)') and prosecdef and proconfig=array['search_path=""'] and md5(prosrc)='5d654af5bf5446582d8d2d2b3bc55dc5') then '예' else '아니오' end
union all select 'tool check is the bot db edition (36 names)',case when (select count(*) from pg_constraint c where c.conrelid=to_regclass('public.app_mcp_read_log') and c.conname='app_mcp_read_log_tool_check' and pg_get_constraintdef(c.oid) like '%tgb_google_read%' and pg_get_constraintdef(c.oid) not like '%agreement%' and length(regexp_replace(pg_get_constraintdef(c.oid),'[^'']','','g'))=72)=1 then '예' else '아니오' end
union all select 'agreement read functions absent',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_mcp\_agreement\_%') then '예' else '아니오' end
union all select 'helper functions present',case when to_regprocedure('private.app_mcp_gate_done(text,integer,integer)') is not null and to_regprocedure('private.app_mcp_clip(text,integer)') is not null and to_regprocedure('private.app_mcp_arg(text,integer)') is not null and to_regprocedure('private.app_mcp_uuid(text)') is not null and to_regprocedure('private.app_mcp_tgb_read_tools()') is not null and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) then '예' else '아니오' end
union all select 'bargaining tables RLS on with feature policies',case when not exists(select 1 from pg_class where oid in (to_regclass('public.app_bargaining_cases'),to_regclass('public.app_bargaining_case_files'),to_regclass('public.app_bargaining_clauses')) and not relrowsecurity) and to_regclass('public.app_bargaining_clauses') is not null and (select count(*) from pg_policy where polname in ('bargaining_cases_feature','bargaining_case_files_feature','bargaining_clauses_feature') and not polpermissive)=3 then '예' else '아니오' end;
