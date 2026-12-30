-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음). 적용 뒤 모두 예, 되돌린 뒤에는 모두 아니오.
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270131000000' and name='study_tab')=1 then '예' else '아니오' end as value
union all select 'table with RLS on',case when (select count(*) from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relrowsecurity and c.relname='app_study')=1 then '예' else '아니오' end
union all select 'no anon, PUBLIC or service_role table privilege',case when (select count(*) from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname='app_study'
  and c.relacl::text !~ '(^|[{,])(anon|service_role)?=' and not has_any_column_privilege('anon',c.oid,'select,insert,update,references') and not has_any_column_privilege('service_role',c.oid,'select,insert,update,references'))=1 then '예' else '아니오' end
union all select 'authenticated: read, column insert and update only',case when (select count(*) from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname='app_study'
  and has_table_privilege('authenticated',c.oid,'select') and not has_table_privilege('authenticated',c.oid,'delete')
  and not has_table_privilege('authenticated',c.oid,'insert') and not has_table_privilege('authenticated',c.oid,'update') and not has_table_privilege('authenticated',c.oid,'truncate') and not has_table_privilege('authenticated',c.oid,'references') and not has_table_privilege('authenticated',c.oid,'trigger')
  and has_column_privilege('authenticated',c.oid,'body','insert') and has_column_privilege('authenticated',c.oid,'body','update') and has_column_privilege('authenticated',c.oid,'rev','update')
  and not has_column_privilege('authenticated',c.oid,'workspace_id','update') and not has_column_privilege('authenticated',c.oid,'topic','update') and not has_column_privilege('authenticated',c.oid,'item','update')
  and not has_column_privilege('authenticated',c.oid,'rev','insert'))=1 then '예' else '아니오' end
union all select 'owner policy, delegate refusal',case when (select count(*) from pg_policy p where p.polrelid=to_regclass('public.app_study') and p.polcmd='*' and p.polroles=array['authenticated'::regrole::oid] and p.polpermissive)=1
  and (select count(*) from pg_policy p where p.polrelid=to_regclass('public.app_study') and p.polcmd='*' and p.polroles=array['authenticated'::regrole::oid] and not p.polpermissive)=1
  and (select count(*) from pg_policy p where p.polrelid=to_regclass('public.app_study'))=2 then '예' else '아니오' end
union all select 'owner policy asks for full_app',case when (select count(*) from pg_policy p where p.polrelid=to_regclass('public.app_study') and p.polpermissive
  and pg_get_expr(p.polqual,p.polrelid) ~ 'app_my_feature_workspaces\(''full_app''' and pg_get_expr(p.polwithcheck,p.polrelid) ~ 'app_workspace_has_feature\(workspace_id, ''full_app''')=1 then '예' else '아니오' end
union all select 'removed with the workspace',case when (select count(*) from pg_constraint where contype='f' and confrelid=to_regclass('public.app_workspaces') and confdeltype='c' and conrelid=to_regclass('public.app_study'))=1 then '예' else '아니오' end
union all select 'guard trigger on insert and update',case when (select count(*) from pg_trigger t where t.tgrelid=to_regclass('public.app_study') and not t.tgisinternal and t.tgfoid=to_regprocedure('private.app_study_guard()') and t.tgenabled='O')=1 then '예' else '아니오' end
union all select 'no definer function, guard not callable',case when (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_study\_%' and not p.prosecdef and p.proconfig=array['search_path=""']
  and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not has_function_privilege('authenticated',p.oid,'execute'))=1
  and (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_study\_%')=1 then '예' else '아니오' end;
