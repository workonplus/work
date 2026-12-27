-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 바꾸는 검사와 그 표의 권한·정책 모양을 남긴다(되돌린 뒤 같은지 대조).
select 'constraint' as kind,conname::text as name,pg_get_constraintdef(oid) as definition from pg_constraint where conrelid=to_regclass('public.app_occasions') and contype='c'
union all select 'table',c.relname::text,'rls='||c.relrowsecurity::text||':acl='||coalesce(c.relacl::text,'default') from pg_class c where c.oid=to_regclass('public.app_occasions')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text from pg_policy where polrelid=to_regclass('public.app_occasions')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229100000'
order by 1,2,3;
