-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') as definition
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='app_meetings_transcript_head'
union all select 'table acl',relname::text,relrowsecurity::text||':'||coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_meetings')
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||':'||polpermissive::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'')
  from pg_policy where polrelid=to_regclass('public.app_meetings')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227010000'
order by 1,2,3;
