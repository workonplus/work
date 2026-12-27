-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('app_diary_tag_words','app_diary_short_rows')
union all select 'table acl',c.relname::text,coalesce(c.relacl::text,'default') from pg_class c where c.oid=to_regclass('public.app_notes')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_notes')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229140000'
order by 1,2,3;
