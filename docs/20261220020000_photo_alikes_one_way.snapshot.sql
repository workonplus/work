-- SELECT only. 적용 전 저장: 종류·출처별 줄 수와 트리거·migration 기록만(사진 열쇠·작업공간 번호 없음).
select 'rows' as kind, a.kind || ' ' || a.source || ' ' || a.other_source || ' ' || a.model_ver as name, count(*)::text as value from public.app_photo_alikes a group by 1, 2
union all select 'trigger', t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.app_photo_alikes'::regclass and not t.tgisinternal
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261220020000'
order by 1, 2;
