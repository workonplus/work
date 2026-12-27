-- SELECT only. 적용 뒤 기대: 모두 예, seen table policies는 precheck와 같은 값. 되돌린 뒤 기대: 'unseen first'와 migration recorded 아니오 / 나머지 예.
select 'unseen function picks unseen rows first' as item,case when position('row_number() over (partition by c.grp' in (select prosrc from pg_proc where oid=to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')))>0 then '예' else '아니오' end as value
union all select 'unseen function invoker, stable, empty search_path, authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'source tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_ledger_auto_sources'),to_regclass('public.app_notes'),to_regclass('public.app_meetings'),
  to_regclass('public.app_suborganizations'),to_regclass('public.app_suborganization_updates'),to_regclass('public.app_spaces'),to_regclass('public.app_project_progress_updates'),
  to_regclass('public.app_business_records'),to_regclass('public.app_feed_items'),to_regclass('public.app_documents'),to_regclass('public.app_profiles')))=11 then '예' else '아니오' end
union all select 'seen table policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_auto_sources'))
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261227090000' and name='ledger_auto_unseen_first') then '예' else '아니오' end;
