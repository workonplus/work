-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function' as kind,'public.app_bargaining_hints_save(uuid,jsonb)' as name,coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_bargaining_hints_save(uuid,jsonb)')),'absent') as definition
union all select 'function','public.app_bargaining_hints_ready(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_bargaining_hints_ready(uuid)')),'absent')
union all select 'function','public.app_bargaining_hint_apply(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_bargaining_hint_apply(uuid)')),'absent')
union all select 'function','public.app_bargaining_hint_undo(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_bargaining_hint_undo(uuid)')),'absent')
union all select 'table','app_bargaining_hints',coalesce((select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_bargaining_hints')),'absent')
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_bargaining_cases')
union all select 'policy',p.polname::text,p.polpermissive::text||':'||p.polcmd::text from pg_policy p where p.polrelid=to_regclass('public.app_bargaining_cases')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227141000'
order by 1,2;
