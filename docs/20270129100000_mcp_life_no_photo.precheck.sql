-- SELECT only. 개수·해시만 읽는다(기록 내용은 읽지 않음). 이 값이 다르면 적용하지 않고 멈춘다.
-- expect: prerequisite recorded = 예
-- expect: new migration absent = 예
-- expect: files check is the original = 예
-- expect: commit function present = 예
-- expect: RLS enabled = 예
-- expect: write log rows = 기록
-- expect: other constraints hash = 기록
-- expect: owner RLS grants hash = 기록
-- expect: policies hash = 기록
select 'prerequisite recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270115000000' and name='mcp_life_add')=1 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270129100000') then '예' else '아니오' end
union all select 'files check is the original',case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_files_check' and c.contype = 'c' and c.convalidated and pg_get_constraintdef(c.oid) like '%524288000%' and pg_get_constraintdef(c.oid) like '%4000%' and pg_get_constraintdef(c.oid) not like '%web2_meal_add%') = 1 then '예' else '아니오' end
union all select 'commit function present',case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)') and p.prosecdef) = 1 then '예' else '아니오' end
union all select 'RLS enabled',case when exists(select 1 from pg_class where oid=to_regclass('public.app_mcp_write_log') and relrowsecurity) then '예' else '아니오' end
union all select 'write log rows',count(*)::text from public.app_mcp_write_log
union all select 'other constraints hash',md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),',' order by conname),'')) from pg_constraint where conrelid=to_regclass('public.app_mcp_write_log') and conname<>'app_mcp_write_log_files_check'
union all select 'owner RLS grants hash',md5(coalesce(string_agg(relowner::text||':'||relrowsecurity::text||':'||relforcerowsecurity::text||':'||coalesce(relacl::text,''),''),'')) from pg_class where oid=to_regclass('public.app_mcp_write_log')
union all select 'policies hash',md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_mcp_write_log');
