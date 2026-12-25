-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 바뀌는 것(두 검사·색인 하나)과 그대로여야 하는 것(표 권한·정책)을 함께 남긴다(되돌린 뒤 같은지 대조).
select 'constraint' as kind,c.conname::text as name,pg_get_constraintdef(c.oid) as definition
  from pg_constraint c where c.conrelid in (to_regclass('public.app_mind_texts'),to_regclass('public.app_mind_moods')) and c.contype='c'
union all select 'index',c.relname::text,pg_get_indexdef(c.oid) from pg_class c join pg_index i on i.indexrelid=c.oid where i.indrelid in (to_regclass('public.app_mind_texts'),to_regclass('public.app_mind_moods'))
union all select 'table',c.relname::text,'rls='||c.relrowsecurity::text||':acl='||coalesce(c.relacl::text,'default') from pg_class c where c.oid in (to_regclass('public.app_mind_texts'),to_regclass('public.app_mind_moods'))
union all select 'policy',p.polname::text,p.polcmd::text||':'||p.polpermissive::text from pg_policy p where p.polrelid in (to_regclass('public.app_mind_texts'),to_regclass('public.app_mind_moods'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229110000'
order by 1,2,3;
