-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations·notes policies는 기록만.
-- expect: recent migrations = 기록
-- expect: notes policies = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229140000') then '예' else '아니오' end as value
union all select 'function names free',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('app_diary_tag_words','app_diary_short_rows')) then '예' else '아니오' end
union all select 'feature check callable',case when has_function_privilege('authenticated',to_regprocedure('private.app_workspace_has_feature(uuid,text)'),'execute') then '예' else '아니오' end
union all select 'notes columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_notes') and not attisdropped and attname in ('id','workspace_id','kind','journal_day','raw_text','attachments','metadata','updated_at','deleted_at'))=9 then '예' else '아니오' end
union all select 'notes RLS on, anon nothing',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_notes')) and not has_table_privilege('anon','public.app_notes','select,insert,update,delete') then '예' else '아니오' end
union all select 'notes policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_notes'))
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
