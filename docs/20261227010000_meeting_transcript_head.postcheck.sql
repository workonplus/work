-- SELECT only. 적용 뒤 기대: 모두 예, 두 hash는 precheck와 같은 값. 되돌린 뒤 기대: 앞 두 줄과 migration recorded 아니오 / 나머지 예.
with f as (
  select oid,prosecdef,provolatile,proconfig,proacl from pg_proc where pronamespace='public'::regnamespace and proname='app_meetings_transcript_head'
)
select 'head function present' as item,case when (select count(*) from f)=1 then '예' else '아니오' end as value
union all select 'function invoker, stable, empty search_path, authenticated only',case when (select count(*) from f
  where not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|service_role)?=')=1 then '예' else '아니오' end
union all select 'meetings table with RLS on',case when (select count(*) from pg_class where relkind='r' and relrowsecurity and oid=to_regclass('public.app_meetings'))=1 then '예' else '아니오' end
union all select 'meetings policies hash',md5(coalesce(string_agg(p.polname||':'||p.polcmd::text||':'||p.polpermissive::text||':'||p.polroles::text||':'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||':'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),''),'|' order by p.polname),''))
  from pg_policy p where p.polrelid=to_regclass('public.app_meetings')
union all select 'meetings grants hash',md5(string_agg(relname||':'||relrowsecurity::text||':'||coalesce(relacl::text,'default'),'|' order by relname)) from pg_class where oid=to_regclass('public.app_meetings')
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261227010000' and name='meeting_transcript_head') then '예' else '아니오' end;
