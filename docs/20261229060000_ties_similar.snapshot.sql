-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 바꾸는 검사·정책과 새 함수의 모양을 남긴다(되돌린 뒤 같은지 대조).
select 'function' as kind,n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname='app_ties_similar'
union all select 'constraint',conname,pg_get_constraintdef(oid) from pg_constraint where conrelid='public.app_note_related_hidden'::regclass and contype='c'
union all select 'policy',polname,polcmd::text||':'||polpermissive::text||':'||polroles::regrole[]::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'')
  from pg_policy where polrelid='public.app_note_related_hidden'::regclass
union all select 'table',c.relname,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'default') from pg_class c where c.oid='public.app_note_related_hidden'::regclass
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229060000'
order by 1,2,3;
