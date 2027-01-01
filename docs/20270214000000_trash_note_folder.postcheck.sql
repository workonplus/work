-- SELECT only. 적용 뒤 기대: 모두 예. 앱 표 줄은 읽지 않는다.
-- expect: history row = 예
-- expect: replaced function matches new repository text = 예
-- expect: function is for signed-in callers only = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270214000000' and name='trash_note_folder')=1 then '예' else '아니오' end as value
union all select 'replaced function matches new repository text',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_trash_list(text)') and prosecdef and provolatile='s' and proconfig=array['search_path=""'] and md5(prosrc)='5149d7207397134b4d3e83a97abe8586')=1 then '예' else '아니오' end
union all select 'function is for signed-in callers only',case when has_function_privilege('authenticated',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('service_role',to_regprocedure('public.app_trash_list(text)'),'execute') and not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where p.oid=to_regprocedure('public.app_trash_list(text)') and x.grantee=0) then '예' else '아니오' end;
