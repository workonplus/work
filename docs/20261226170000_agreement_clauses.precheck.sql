-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(기록 내용 없음).
-- expect: new migration absent = 예
-- expect: bargaining cases applied = 예
-- expect: clause table and function absent = 예
-- expect: new file columns absent = 예
-- expect: case kind check has four kinds = 예
-- expect: owner and feature check functions present = 예
-- expect: bargaining tables RLS on with both file policies = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226170000') then '예' else '아니오' end as value
union all select 'bargaining cases applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261214100000' and name='bargaining_cases')=1 then '예' else '아니오' end
union all select 'clause table and function absent',case when to_regclass('public.app_bargaining_clauses') is null and to_regprocedure('public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)') is null then '예' else '아니오' end
union all select 'new file columns absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_bargaining_case_files') and not attisdropped and attname in ('doc_kind','valid_from','valid_to','text_state','text_chars','split_rule','split_at')) and not exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_bargaining_case_files') and conname='app_bargaining_case_files_ws_id_key') then '예' else '아니오' end
union all select 'case kind check has four kinds',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_bargaining_cases') and conname='app_bargaining_cases_kind_check' and contype='c' and convalidated and pg_get_constraintdef(oid) ~ '''subcontract''' and pg_get_constraintdef(oid) !~ '''separate''')=1 then '예' else '아니오' end
union all select 'owner and feature check functions present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset) then '예' else '아니오' end
union all select 'bargaining tables RLS on with both file policies',case when not exists(select 1 from pg_class where oid in (to_regclass('public.app_bargaining_cases'),to_regclass('public.app_bargaining_case_files')) and not relrowsecurity) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_bargaining_case_files') and polname in ('bargaining_case_files_owner_all','bargaining_case_files_feature'))=2 then '예' else '아니오' end;
