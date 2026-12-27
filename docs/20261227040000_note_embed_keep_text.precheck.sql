-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- 적용 전 기대: 아래 expect 줄이 없는 항목은 모두 예.
-- expect: recent migrations = 기록
-- expect: note triggers = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227040000') then '예' else '아니오' end as value
union all select 'keep function absent',case when to_regprocedure('private.app_note_embed_keep_text()') is null then '예' else '아니오' end
union all select 'keep trigger absent',case when not exists(select 1 from pg_trigger where tgrelid=to_regclass('public.app_notes') and tgname='app_note_embed_keep_text') then '예' else '아니오' end
union all select 'first keeper applied and on',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261223182000' and name='note_embed_keep') and (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_notes') and tgname='app_note_embed_keep' and tgenabled='O' and not tgisinternal)=1 then '예' else '아니오' end
union all select 'note columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_notes') and not attisdropped and attname in ('doc','kind','record_kind','raw_text'))=4 then '예' else '아니오' end
union all select 'note body shape check present',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_notes') and conname='app_notes_doc_check' and contype='c' and convalidated)=1 then '예' else '아니오' end
union all select 'note RLS on',case when exists(select 1 from pg_class where oid=to_regclass('public.app_notes') and relrowsecurity) then '예' else '아니오' end
union all select 'note triggers',(select count(*)::text from pg_trigger where tgrelid=to_regclass('public.app_notes') and not tgisinternal)
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
