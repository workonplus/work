-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 과목 이름 검사 문구·표 권한·정책 수·이번 기록이 없음을 남긴다(되돌린 뒤 같은지 대조).
select 'constraint' as kind,c.conname::text as name,pg_get_constraintdef(c.oid) as definition
  from pg_constraint c where c.conrelid=to_regclass('public.app_study') and c.conname='app_study_key_check'
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_study')
union all select 'policy',p.polname::text,p.polcmd::text||':'||p.polpermissive::text from pg_policy p where p.polrelid=to_regclass('public.app_study')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270131004000'
order by 1,2,3;
