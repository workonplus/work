-- SELECT only. 함수 원문 해시·권한·기록만 읽는다(습관 기록은 읽지 않음). 이 값이 다르면 적용하지 않고 멈춘다.
-- expect: prerequisites recorded = 예
-- expect: new migration absent = 예
-- expect: habits week function is the repository version = 예
-- expect: execute only for authenticated = 예
-- expect: entry kinds include steps = 예
-- expect: other bot functions hash = 기록
-- expect: entries policies hash = 기록
select 'prerequisites recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where (version = '20261226040000' and name = 'tg_bot_life') or (version = '20261221090000' and name = 'repeat_steps')) = 2 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270131001000') then '예' else '아니오' end
union all select 'habits week function is the repository version',case when (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and not p.prosecdef and p.provolatile = 'v' and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1a17ada0f55c77da9fc2925ef03604e6') = 1 then '예' else '아니오' end
union all select 'execute only for authenticated',case when (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)) = 1 then '예' else '아니오' end
union all select 'entry kinds include steps',case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_repeat_entries') and c.conname = 'app_repeat_entries_kind_check' and c.convalidated and pg_get_constraintdef(c.oid) like '%''steps''%') = 1 then '예' else '아니오' end
union all select 'other bot functions hash',md5(coalesce(string_agg(p.oid::regprocedure::text||':'||md5(p.prosrc)||':'||coalesce(p.proacl::text,''),',' order by p.oid::regprocedure::text),'')) from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'app\_mcp\_w\_tgb\_%' and p.oid is distinct from to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)')
union all select 'entries policies hash',md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_repeat_entries');
