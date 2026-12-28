-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'trigger' as kind,t.tgname::text as name,md5(pg_get_triggerdef(t.oid)) as value from pg_trigger t where t.tgrelid=to_regclass('public.app_workspaces') and not t.tgisinternal
union all select 'function','private.app_workspace_slug_keep()',case when to_regprocedure('private.app_workspace_slug_keep()') is null then 'absent' else 'present' end
union all select 'index',indexname::text,indexdef from pg_indexes where schemaname='public' and tablename='app_workspaces'
union all select 'table','app_workspaces',relrowsecurity::text||':'||coalesce(relacl::text,'none') from pg_class where oid=to_regclass('public.app_workspaces')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270103002000'
order by 1,2;
