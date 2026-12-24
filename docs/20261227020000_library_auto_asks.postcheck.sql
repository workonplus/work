-- SELECT only. 적용 뒤 기대: 모두 예, library table policies는 precheck와 같은 값. 되돌린 뒤 기대: 앞 세 줄과 migration recorded 아니오 / 나머지 예.
select 'ask functions present' as item,case when to_regprocedure('public.app_library_auto_known(uuid,text[])') is not null and to_regprocedure('public.app_library_auto_spots(uuid,jsonb,jsonb)') is not null then '예' else '아니오' end as value
union all select 'known function invoker, stable, empty search_path, service_role only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_library_auto_known(uuid,text[])')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('service_role',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('authenticated',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|authenticated)?=')=1 then '예' else '아니오' end
union all select 'spots function invoker, stable, empty search_path, authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_library_auto_spots(uuid,jsonb,jsonb)')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|service_role)?=')=1 then '예' else '아니오' end
union all select 'tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_documents'),to_regclass('public.app_notes'),to_regclass('public.app_library_folder_items')))=3 then '예' else '아니오' end
union all select 'library table policies',(select count(*)::text from pg_policy where polrelid in (to_regclass('public.app_documents'),to_regclass('public.app_notes'),to_regclass('public.app_library_folder_items')))
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261227020000' and name='library_auto_asks') then '예' else '아니오' end;
