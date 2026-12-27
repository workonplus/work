-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
-- expect: seen table policies = 기록
select 'unseen function recorded (20261223090000)' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261223090000' and name='ledger_auto_unseen')=1 then '예' else '아니오' end as value
union all select 'unseen function invoker, stable, empty search_path, authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'unseen function is the old one (window first)',case when position('row_number() over (partition by c.grp' in (select prosrc from pg_proc where oid=to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')))=0 then '예' else '아니오' end
union all select 'owner check present',case when to_regprocedure('private.app_is_workspace_owner(uuid)') is not null then '예' else '아니오' end
union all select 'source tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_ledger_auto_sources'),to_regclass('public.app_notes'),to_regclass('public.app_meetings'),
  to_regclass('public.app_suborganizations'),to_regclass('public.app_suborganization_updates'),to_regclass('public.app_spaces'),to_regclass('public.app_project_progress_updates'),
  to_regclass('public.app_business_records'),to_regclass('public.app_feed_items'),to_regclass('public.app_documents'),to_regclass('public.app_profiles')))=11 then '예' else '아니오' end
union all select 'seen table policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_auto_sources'))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227090000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
