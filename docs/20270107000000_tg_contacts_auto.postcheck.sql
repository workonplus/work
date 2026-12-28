-- SELECT only. 적용 뒤 실행. 모두 예여야 한다.
select 'migration recorded' as item,case when exists (select 1 from supabase_migrations.schema_migrations where version = '20270107000000' and name = 'tg_contacts_auto') then '예' else '아니오' end as value
union all select 'three functions replaced' as item,case when (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)') and md5(p.prosrc) = 'a5b0c3e3f1bd32a5195755f8d65e6f6f' and p.prosecdef) or
           (p.oid = to_regprocedure('public.app_tg_contact_app_import(uuid)') and md5(p.prosrc) = 'a5fe7dc5ba5b9d28b4d6c263f4ee8358' and p.prosecdef) or
           (p.oid = to_regprocedure('private.app_tg_contacts_trash_purge()') and md5(p.prosrc) = '03e1b13b6ac86e9559641b4202c99737' and not p.prosecdef))) = 3 then '예' else '아니오' end as value
union all select 'server functions run for service_role only' as item,case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_tg_app_auto_open()'), to_regprocedure('public.app_tg_app_auto_put(uuid,jsonb)'), to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) = 3 then '예' else '아니오' end as value
union all select 'screen functions run for authenticated only' as item,case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_tg_contacts_auto_state()'), to_regprocedure('public.app_tg_contact_app_import(uuid)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 2 then '예' else '아니오' end as value
union all select 'helpers not callable by API roles' as item,case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_tg_import_rows_ok(jsonb)'), to_regprocedure('private.app_tg_import_sort(uuid,jsonb,boolean)'),
             to_regprocedure('private.app_tg_import_add(uuid,jsonb,text,timestamptz)'), to_regprocedure('private.app_tg_contacts_auto_next()'), to_regprocedure('private.app_tg_contacts_trash_purge()'))
           and not p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) = 5 then '예' else '아니오' end as value
union all select 'new tables: RLS on, no policy, no API-role privilege' as item,case when (select count(*) from pg_class c where c.oid in (to_regclass('public.app_tg_contact_auto'), to_regclass('public.app_tg_contact_gone')) and c.relrowsecurity
           and not exists (select 1 from pg_policy where polrelid = c.oid)
           and not has_table_privilege('anon', c.oid, 'select,insert,update,delete') and not has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')
           and not has_table_privilege('service_role', c.oid, 'select,insert,update,delete')) = 2 then '예' else '아니오' end as value
union all select 'created_via check allows auto' as item,case when (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_tg_contacts') and c.conname = 'app_tg_contacts_via_check' and c.convalidated
           and pg_get_constraintdef(c.oid) like '%''chat''%' and pg_get_constraintdef(c.oid) like '%''app''%' and pg_get_constraintdef(c.oid) like '%''auto''%') = 1 then '예' else '아니오' end as value
union all select 'contacts table still not directly insertable' as item,case when not has_table_privilege('authenticated', 'public.app_tg_contacts', 'insert') and not has_any_column_privilege('authenticated', 'public.app_tg_contacts', 'insert') and not has_any_column_privilege('anon', 'public.app_tg_contacts', 'select,insert,update') then '예' else '아니오' end as value;
