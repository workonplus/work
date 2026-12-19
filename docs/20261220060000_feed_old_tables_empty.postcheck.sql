-- SELECT only. 예/아니오는 모두 예, 'kept …'·'policies and grants hash'는 precheck와 같아야 한다(id map은 빠진 것을 옮긴 만큼 늘 수 있음).
-- expect: migration recorded = 예
-- expect: old tables empty = 예
-- expect: no foreign key to old tables = 예
-- expect: kept reads = 기록
-- expect: kept outside marks = 기록
-- expect: kept signals = 기록
-- expect: kept details = 기록
-- expect: news id map = 기록
-- expect: outside id map = 기록
-- expect: tables MB = 기록
-- expect: database size MB = 기록
-- expect: policies and grants hash = 기록
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20261220060000' and name = 'feed_old_tables_empty') = 1 then '예' else '아니오' end as value
union all select 'old tables empty', case when not exists (select 1 from public.app_news_items) and not exists (select 1 from public.app_outside_posts) and not exists (select 1 from public.app_outside_sentences) and not exists (select 1 from public.app_feed_bodies) then '예' else '아니오' end
union all select 'no foreign key to old tables', case when not exists (select 1 from pg_catalog.pg_constraint c
              where c.contype = 'f'
                and c.confrelid in ('public.app_news_items'::regclass, 'public.app_outside_posts'::regclass, 'public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)
                and c.conrelid not in ('public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)) then '예' else '아니오' end
union all select 'kept reads', (select count(*) from public.app_feed_reads)::text
union all select 'kept outside marks', (select count(*) from public.app_outside_marks)::text
union all select 'kept signals', (select count(*) from public.app_now_signals)::text
union all select 'kept details', (select count(*) from public.app_now_details)::text
union all select 'news id map', (select count(*) from public.app_news_id_map)::text
union all select 'outside id map', (select count(*) from public.app_outside_id_map)::text
union all select 'tables MB', ((pg_total_relation_size('public.app_news_items'::regclass) + pg_total_relation_size('public.app_outside_posts'::regclass) + pg_total_relation_size('public.app_outside_sentences'::regclass) + pg_total_relation_size('public.app_feed_bodies'::regclass)) / 1048576)::text
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'policies and grants hash', md5(coalesce((select string_agg(tablename || ':' || policyname || ':' || cmd || ':' || roles::text || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), ',' order by tablename, policyname) from pg_policies where schemaname = 'public' and tablename in ('app_news_items', 'app_outside_posts', 'app_outside_sentences', 'app_feed_bodies', 'app_feed_reads', 'app_outside_marks', 'app_now_signals', 'app_now_details')), '') || coalesce((select string_agg(relname || ':' || coalesce(relacl::text, '') || ':' || relrowsecurity::text, ',' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relname in ('app_news_items', 'app_outside_posts', 'app_outside_sentences', 'app_feed_bodies', 'app_feed_reads', 'app_outside_marks', 'app_now_signals', 'app_now_details')), ''));
