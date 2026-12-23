-- SELECT only. 적용 뒤 기대: 모두 예, index table policies는 precheck와 같은 값. 되돌린 뒤 기대: 앞 두 줄과 migration recorded 아니오 / 나머지 예.
with f as (
  select oid,prosecdef,provolatile,proconfig,proacl from pg_proc where pronamespace='public'::regnamespace and proname in
   ('app_onedrive_visible_folders','app_onedrive_months','app_onedrive_month_rows','app_onedrive_recent','app_onedrive_folder_counts')
)
select 'five read functions present' as item,case when (select count(*) from f)=5 then '예' else '아니오' end as value
union all select 'functions invoker, stable, empty search_path, service_role only',case when (select count(*) from f
  where not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('service_role',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('authenticated',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|authenticated)?=')=5 then '예' else '아니오' end
union all select 'index tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos')))=2 then '예' else '아니오' end
union all select 'index tables closed to anon and authenticated',case when not has_table_privilege('anon','public.app_onedrive_folders','select') and not has_table_privilege('authenticated','public.app_onedrive_folders','select')
  and not has_table_privilege('anon','public.app_onedrive_photos','select') and not has_table_privilege('authenticated','public.app_onedrive_photos','select') then '예' else '아니오' end
union all select 'index table policies',(select count(*)::text from pg_policy where polrelid in (to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos')))
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261223150000' and name='onedrive_index_reads') then '예' else '아니오' end;
