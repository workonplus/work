-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function' as kind,'private.app_repeat_data_ok(text,jsonb)' as name,coalesce((select md5(pg_get_functiondef(oid))||':'||md5(prosrc)||':'||prosecdef::text||':'||provolatile::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('private.app_repeat_data_ok(text,jsonb)')),'absent') as definition
union all select 'constraint',conname::text,convalidated::text||':'||pg_get_constraintdef(oid) from pg_constraint where conrelid=to_regclass('public.app_repeat_entries')
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_repeat_entries')
union all select 'policy',p.polname::text,p.polcmd::text||':'||p.polroles::text||':'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||':'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') from pg_policy p where p.polrelid=to_regclass('public.app_repeat_entries')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261220090000'
order by 1,2;
