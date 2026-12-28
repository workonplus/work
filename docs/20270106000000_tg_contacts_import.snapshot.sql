-- SELECT only. Save before apply. pg_catalog·예약 이름과 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function' as kind,'private.app_tg_contact_save_core(uuid,jsonb)' as name,coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('private.app_tg_contact_save_core(uuid,jsonb)')),'absent') as definition
union all select 'function','public.app_tg_contact_app_add(text)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_contact_app_add(text)')),'absent')
union all select 'function','public.app_tg_contact_app_add_group(text,text)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_contact_app_add_group(text,text)')),'absent')
union all select 'function','public.app_tg_app_import_open(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_app_import_open(uuid)')),'absent')
union all select 'function','public.app_tg_app_import_put(uuid,uuid,jsonb)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)')),'absent')
union all select 'function','public.app_tg_contact_app_import(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_tg_contact_app_import(uuid)')),'absent')
union all select 'function','private.app_tg_contacts_max()',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('private.app_tg_contacts_max()')),'absent')
union all select 'function','private.app_tg_contact_imports_prune()',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('private.app_tg_contact_imports_prune()')),'absent')
union all select 'table','app_tg_contact_imports',coalesce((select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_tg_contact_imports')),'absent')
union all select 'table ACL','app_tg_contacts',(select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_tg_contacts'))
union all select 'cron job',jobname::text,schedule||':active='||active::text||':cmd_md5='||md5(command) from cron.job
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270106000000'
order by 1,2;
