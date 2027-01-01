-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 두 표의 종류 검사 문구·표 권한·칸 권한·정책·이번 기록이 없음을 남긴다(되돌린 뒤 같은지 대조).
select 'constraint' as kind,c.conrelid::regclass::text||'.'||c.conname as name,pg_get_constraintdef(c.oid) as definition
  from pg_constraint c where (c.conrelid=to_regclass('public.app_news_highlights') and c.conname='app_news_highlights_type_check') or (c.conrelid=to_regclass('public.app_memos') and c.conname='app_memos_target_type_check')
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid in (to_regclass('public.app_news_highlights'),to_regclass('public.app_memos'))
union all select 'column ACL',a.attrelid::regclass::text||'.'||a.attname,coalesce(a.attacl::text,'none') from pg_attribute a where a.attrelid in (to_regclass('public.app_news_highlights'),to_regclass('public.app_memos')) and a.attnum>0 and not a.attisdropped
union all select 'policy',p.polrelid::regclass::text||'.'||p.polname,md5(coalesce(pg_get_expr(p.polqual,p.polrelid),'')||'|'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')||'|'||p.polroles::text||'|'||p.polcmd::text||'|'||p.polpermissive::text) from pg_policy p where p.polrelid in (to_regclass('public.app_news_highlights'),to_regclass('public.app_memos'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270210000000'
order by 1,2,3;
