-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
-- 기록 칸 검사 문구·표 권한·이번 기록이 없음을 남긴다(되돌린 뒤 같은지 대조).
select 'constraint' as kind,c.conname::text as name,pg_get_constraintdef(c.oid) as definition
  from pg_constraint c where c.conrelid=to_regclass('public.app_repeat_tracks') and c.conname='app_repeat_tracks_fields_check'
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_repeat_tracks')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261229190000'
order by 1,2;
