-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229110000') then '예' else '아니오' end as value
union all select 'mind tab step recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261226130000' and name='mind_tab')=1 then '예' else '아니오' end
union all select 'short text check is the first version',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_mind_texts') and conname='app_mind_texts_shape_check' and contype='c' and convalidated and pg_get_constraintdef(oid) !~ '''word''')=1 then '예' else '아니오' end
union all select 'mood check is the first version',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_mind_moods') and conname='app_mind_moods_check' and contype='c' and convalidated and pg_get_constraintdef(oid) ~ '''lonely''')=1 then '예' else '아니오' end
union all select 'new index absent',case when to_regclass('public.app_mind_texts_word_unique') is null then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
