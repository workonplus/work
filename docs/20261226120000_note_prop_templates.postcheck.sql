-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음). 적용 뒤 모두 예, 되돌린 뒤에는 모두 아니오.
-- expect: migration recorded = 예
-- expect: RLS on, one policy: owner and full_app workspace, authenticated only = 예
-- expect: anon and service_role cannot touch the table = 예
-- expect: authenticated: read, delete, insert three columns, update two columns only = 예
-- expect: name and props checks, one name per workspace = 예
-- expect: removed with the workspace = 예
-- expect: one trigger, guard function invoker and nobody executes directly = 예
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261226120000' and name='note_prop_templates')=1 then '예' else '아니오' end as value
union all select 'RLS on, one policy: owner and full_app workspace, authenticated only',case when exists(select 1 from pg_class where oid=to_regclass('public.app_note_prop_templates') and relrowsecurity)
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_note_prop_templates'))=1
  and exists(select 1 from pg_policy where polrelid=to_regclass('public.app_note_prop_templates') and polname='note_prop_templates_owner_all' and polcmd='*' and polpermissive
    and polroles=array[(select oid from pg_roles where rolname='authenticated')]
    and pg_get_expr(polqual,polrelid) ~ 'app_is_workspace_owner\(workspace_id\).*app_workspace_has_feature\(workspace_id, ''full_app''(::text)?\)' and pg_get_expr(polwithcheck,polrelid) ~ 'app_is_workspace_owner\(workspace_id\).*app_workspace_has_feature\(workspace_id, ''full_app''(::text)?\)') then '예' else '아니오' end
union all select 'anon and service_role cannot touch the table',case when exists(select 1 from pg_class where oid=to_regclass('public.app_note_prop_templates') and relacl::text !~ '(^|[{,])(anon|service_role)?=')
  and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_note_prop_templates') and attacl::text ~ '(^|[{,])(anon|service_role)?=')
  and coalesce(not has_table_privilege('anon',to_regclass('public.app_note_prop_templates'),'select,insert,update,delete,truncate,references,trigger')
    and not has_any_column_privilege('anon',to_regclass('public.app_note_prop_templates'),'select,insert,update,references')
    and not has_table_privilege('service_role',to_regclass('public.app_note_prop_templates'),'select,insert,update,delete,truncate,references,trigger')
    and not has_any_column_privilege('service_role',to_regclass('public.app_note_prop_templates'),'select,insert,update,references'),false) then '예' else '아니오' end
union all select 'authenticated: read, delete, insert three columns, update two columns only',case when coalesce(
    has_table_privilege('authenticated',to_regclass('public.app_note_prop_templates'),'select') and has_table_privilege('authenticated',to_regclass('public.app_note_prop_templates'),'delete')
    and not has_table_privilege('authenticated',to_regclass('public.app_note_prop_templates'),'insert,update,truncate,references,trigger')
    and (select string_agg(attname::text,',' order by attname::text) from pg_attribute where attrelid=to_regclass('public.app_note_prop_templates') and attnum>0 and not attisdropped and has_column_privilege('authenticated',attrelid,attnum,'insert'))='name,props,workspace_id'
    and (select string_agg(attname::text,',' order by attname::text) from pg_attribute where attrelid=to_regclass('public.app_note_prop_templates') and attnum>0 and not attisdropped and has_column_privilege('authenticated',attrelid,attnum,'update'))='name,props',false) then '예' else '아니오' end
union all select 'name and props checks, one name per workspace',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_note_prop_templates') and convalidated
    and conname in ('app_note_prop_templates_name_check','app_note_prop_templates_props_check','app_note_prop_templates_name_key'))=3 then '예' else '아니오' end
union all select 'removed with the workspace',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_note_prop_templates') and contype='f' and confrelid=to_regclass('public.app_workspaces') and confdeltype='c') then '예' else '아니오' end
union all select 'one trigger, guard function invoker and nobody executes directly',case when (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_note_prop_templates') and not tgisinternal)=1
  and exists(select 1 from pg_trigger where tgrelid=to_regclass('public.app_note_prop_templates') and tgname='app_note_prop_templates_guard' and tgenabled='O' and tgfoid=to_regprocedure('private.app_note_prop_templates_guard()'))
  and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_note_prop_templates_guard()') and not prosecdef and proconfig=array['search_path=""']
    and not has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')) then '예' else '아니오' end;
