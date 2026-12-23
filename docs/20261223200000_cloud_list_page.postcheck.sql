-- SELECT only. 적용 뒤 기대: 모두 예, cloud items policies는 precheck와 같은 값. 되돌린 뒤 기대: 앞 두 줄과 migration recorded 아니오 / 나머지 예.
with f as (
  select oid,prosecdef,provolatile,proconfig,proacl from pg_proc where oid in
   (to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)'),to_regprocedure('public.app_cloud_names_in(text,text,text[])'))
)
select 'two read functions present' as item,case when (select count(*) from f)=2 then '예' else '아니오' end as value
union all select 'functions invoker, stable, empty search_path, authenticated only',case when (select count(*) from f
  where not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|service_role)?=')=2 then '예' else '아니오' end
union all select 'old list function present',case when to_regprocedure('public.app_cloud_list(text,text)') is not null then '예' else '아니오' end
union all select 'read tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents')))=3 then '예' else '아니오' end
union all select 'list copy still closed to anon and read only for authenticated',case when not has_table_privilege('anon','public.app_cloud_items','select') and not has_table_privilege('authenticated','public.app_cloud_items','insert,update,delete') then '예' else '아니오' end
union all select 'cloud items policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_cloud_items'))
union all select 'migration recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261223200000' and name='cloud_list_page')=1 then '예' else '아니오' end;
