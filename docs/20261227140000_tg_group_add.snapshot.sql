-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function' as kind,'public.app_tg_app_groups_open(uuid)' as name,coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_app_groups_open(uuid)')),'absent') as definition
union all select 'function','public.app_tg_app_groups_put(uuid,jsonb)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_app_groups_put(uuid,jsonb)')),'absent')
union all select 'function','public.app_tg_contact_app_add_group(text,text)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_contact_app_add_group(text,text)')),'absent')
union all select 'function','public.app_tg_send_group_base(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_send_group_base(uuid)')),'absent')
union all select 'table','app_tg_group_candidates',coalesce((select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_tg_group_candidates')),'absent')
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_tg_contacts')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227140000'
order by 1,2;
