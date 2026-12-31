-- SELECT only. 적용 전 확인. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- expect: new migration absent = 예
-- expect: function matches repository = 예
-- expect: function authenticated only = 예
-- expect: doc columns present = 예
-- expect: doc columns writable by owner role = 예
-- expect: row security on = 예
-- expect: function grants = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270201000000') then '예' else '아니오' end as value
union all select 'function matches repository', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '6e26de74f9344f6dd940b3237d6938fc') = 1 then '예' else '아니오' end
union all select 'function authenticated only', case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 1 then '예' else '아니오' end
union all select 'doc columns present', case when (select count(*) from pg_attribute where attrelid in (to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates')) and attname = 'doc' and atttypid = 'jsonb'::regtype and not attisdropped) = 2 then '예' else '아니오' end
union all select 'doc columns writable by owner role', case when (select bool_and(has_column_privilege('authenticated', t, 'doc', 'insert') and has_column_privilege('authenticated', t, 'doc', 'update')) from unnest(array[to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates')]) t) then '예' else '아니오' end
union all select 'row security on', case when (select count(*) from pg_class where oid in (to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates'), to_regclass('public.app_mcp_write_log')) and relrowsecurity) = 3 then '예' else '아니오' end
union all select 'function grants', (select coalesce(p.proacl::text, 'default') from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write(text,jsonb)'));
