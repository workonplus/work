-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
-- 기록 칸 검사 문구·두 표의 색인·이번 기록이 없음을 남긴다(되돌린 뒤 같은지 대조).
select 'constraint' as kind,c.conname::text as name,pg_get_constraintdef(c.oid) as definition
  from pg_constraint c where c.conrelid=to_regclass('public.app_repeat_tracks') and c.conname='app_repeat_tracks_fields_check'
union all select 'index',i.indexrelid::regclass::text,pg_get_indexdef(i.indexrelid) from pg_index i where i.indrelid in (to_regclass('public.app_repeat_tracks'),to_regclass('public.app_repeat_entries'))
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid in (to_regclass('public.app_repeat_tracks'),to_regclass('public.app_repeat_entries'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227060000'
order by 1,2;
