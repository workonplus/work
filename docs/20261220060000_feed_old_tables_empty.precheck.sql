-- SELECT only. 개수·크기만 본다(제목·본문·이름은 보이지 않음). 아래 '… not carried'·'… without …'는 0이 아니어도 된다: 적용 SQL이 먼저 옮기고, 그래도 남으면 스스로 멈춘다.
-- expect: new migration absent = 예
-- expect: earlier steps recorded = 예
-- expect: no unknown reference = 예
-- expect: news collector stopped writing = 예
-- expect: outside collector stopped writing = 예
-- expect: news rows without shared article = 기록(0에 가까워야 함)
-- expect: outside rows without shared article = 기록(0에 가까워야 함)
-- expect: sentences without shared copy = 기록(0에 가까워야 함)
-- expect: body rows without shared body = 기록(0에 가까워야 함)
-- expect: hand bodies without shared hand body = 기록(0에 가까워야 함)
-- expect: news stars not carried = 기록(0에 가까워야 함)
-- expect: news hides not carried = 기록(0에 가까워야 함)
-- expect: outside stars not carried = 기록(0에 가까워야 함)
-- expect: outside hides not carried = 기록(0에 가까워야 함)
-- expect: reads not carried = 기록(0에 가까워야 함)
-- expect: details not carried = 기록(0에 가까워야 함)
-- expect: signals not carried = 기록(0에 가까워야 함)
-- expect: kept reads = 기록
-- expect: kept outside marks = 기록
-- expect: kept signals = 기록
-- expect: kept details = 기록
-- expect: news id map = 기록
-- expect: outside id map = 기록
-- expect: rows to empty = 기록
-- expect: tables MB = 기록
-- expect: database size MB = 기록
-- expect: policies and grants hash = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261220060000') then '예' else '아니오' end as value
union all select 'earlier steps recorded', case when (select count(*) from supabase_migrations.schema_migrations where (version, name) in (('20261115140000', 'news_for_all_refs'), ('20261115150000', 'outside_for_all'), ('20261115160000', 'news_refs_sync'), ('20261122230000', 'reading_one_store'))) = 4 then '예' else '아니오' end
union all select 'no unknown reference', case when not exists (select 1 from pg_catalog.pg_constraint c
              where c.contype = 'f'
                and c.confrelid in ('public.app_news_items'::regclass, 'public.app_outside_posts'::regclass, 'public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)
                and c.conrelid not in ('public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass, 'public.app_feed_reads'::regclass, 'public.app_now_details'::regclass, 'public.app_now_signals'::regclass, 'public.app_outside_marks'::regclass)) then '예' else '아니오' end
union all select 'news collector stopped writing', case when coalesce((select max(created_at) from public.app_news_items), '-infinity') < (select max(created_at) from public.app_news_articles) then '예' else '아니오' end
union all select 'outside collector stopped writing', case when coalesce((select max(fetched_at) from public.app_outside_posts), '-infinity') < (select max(fetched_at) from public.app_outside_articles) then '예' else '아니오' end
union all select 'news rows without shared article', (select count(*) from public.app_news_items i where not exists (select 1 from public.app_news_id_map m join public.app_news_articles a on a.id = m.article_id where m.old_id = i.id and m.workspace_id = i.workspace_id))::text
union all select 'outside rows without shared article', (select count(*) from public.app_outside_posts p where not exists (select 1 from public.app_outside_id_map m join public.app_outside_articles a on a.id = m.article_id where m.old_id = p.id and m.workspace_id = p.workspace_id))::text
union all select 'sentences without shared copy', (select count(*) from public.app_outside_sentences s left join public.app_outside_id_map m on m.old_id = s.post_id where not exists (select 1 from public.app_outside_article_sentences n where n.article_id = m.article_id and n.idx = s.idx and n.text = s.text))::text
union all select 'body rows without shared body', (select count(*) from public.app_feed_bodies b left join public.app_news_id_map mn on mn.old_id = b.news_item_id left join public.app_outside_id_map mo on mo.old_id = b.outside_post_id where not exists (select 1 from public.app_news_article_bodies n where n.article_id = mn.article_id) and not exists (select 1 from public.app_outside_article_bodies n where n.article_id = mo.article_id))::text
union all select 'hand bodies without shared hand body', (select count(*) from public.app_feed_bodies b left join public.app_news_id_map mn on mn.old_id = b.news_item_id left join public.app_outside_id_map mo on mo.old_id = b.outside_post_id where b.rule = 'manual@1' and not exists (select 1 from public.app_news_article_bodies n where n.article_id = mn.article_id and n.rule = 'manual@1') and not exists (select 1 from public.app_outside_article_bodies n where n.article_id = mo.article_id and n.rule = 'manual@1'))::text
union all select 'news stars not carried', (select count(*) from public.app_news_items i left join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id where i.starred_at is not null and not exists (select 1 from public.app_news_marks k where k.workspace_id = i.workspace_id and k.article_id = m.article_id and k.starred_at is not null) and not exists (select 1 from public.app_reading_items r left join public.app_news_articles a on a.id = m.article_id where r.workspace_id = i.workspace_id and (r.news_article_id = m.article_id or r.url = a.url)))::text
union all select 'news hides not carried', (select count(*) from public.app_news_items i left join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id where i.hidden_at is not null and not exists (select 1 from public.app_news_marks k where k.workspace_id = i.workspace_id and k.article_id = m.article_id and (k.hidden_at is not null or k.updated_at >= i.hidden_at)))::text
union all select 'outside stars not carried', (select count(*) from public.app_outside_marks o left join public.app_outside_id_map m on m.old_id = o.post_id and m.workspace_id = o.workspace_id where exists (select 1 from public.app_outside_posts p where p.id = o.post_id) and (o.starred_at is not null or o.archived_at is not null) and not exists (select 1 from public.app_outside_article_marks k where k.workspace_id = o.workspace_id and k.article_id = m.article_id and (k.starred_at is not null or k.archived_at is not null)) and not exists (select 1 from public.app_reading_items r left join public.app_outside_articles a on a.id = m.article_id where r.workspace_id = o.workspace_id and (r.outside_article_id = m.article_id or r.url = a.url)))::text
union all select 'outside hides not carried', (select count(*) from public.app_outside_marks o left join public.app_outside_id_map m on m.old_id = o.post_id and m.workspace_id = o.workspace_id where exists (select 1 from public.app_outside_posts p where p.id = o.post_id) and o.dismissed_at is not null and not exists (select 1 from public.app_outside_article_marks k where k.workspace_id = o.workspace_id and k.article_id = m.article_id and (k.dismissed_at is not null or k.updated_at >= o.dismissed_at)))::text
union all select 'reads not carried', (select count(*) from public.app_feed_reads r left join public.app_news_id_map mn on mn.old_id = r.news_item_id and mn.workspace_id = r.workspace_id left join public.app_outside_id_map mo on mo.old_id = r.outside_post_id and mo.workspace_id = r.workspace_id where (exists (select 1 from public.app_news_items o where o.id = r.news_item_id) or exists (select 1 from public.app_outside_posts o where o.id = r.outside_post_id)) and not exists (select 1 from public.app_news_reads n where n.workspace_id = r.workspace_id and n.article_id = mn.article_id) and not exists (select 1 from public.app_outside_reads n where n.workspace_id = r.workspace_id and n.article_id = mo.article_id))::text
union all select 'details not carried', (select count(*) from public.app_now_details d left join public.app_news_id_map mn on mn.old_id = d.news_item_id and mn.workspace_id = d.workspace_id left join public.app_outside_id_map mo on mo.old_id = d.outside_post_id and mo.workspace_id = d.workspace_id where (exists (select 1 from public.app_news_items o where o.id = d.news_item_id) or exists (select 1 from public.app_outside_posts o where o.id = d.outside_post_id)) and not exists (select 1 from public.app_news_now_details n where n.workspace_id = d.workspace_id and n.article_id = mn.article_id) and not exists (select 1 from public.app_outside_now_details n where n.workspace_id = d.workspace_id and n.article_id = mo.article_id))::text
union all select 'signals not carried', (select count(*) from public.app_now_signals s where (exists (select 1 from public.app_news_items o where o.id = s.news_item_id) or exists (select 1 from public.app_outside_posts o where o.id = s.outside_post_id)) and not exists (select 1 from public.app_news_now_signals n where n.id = s.id) and not exists (select 1 from public.app_outside_now_signals n where n.id = s.id))::text
union all select 'kept reads', (select count(*) from public.app_feed_reads)::text
union all select 'kept outside marks', (select count(*) from public.app_outside_marks)::text
union all select 'kept signals', (select count(*) from public.app_now_signals)::text
union all select 'kept details', (select count(*) from public.app_now_details)::text
union all select 'news id map', (select count(*) from public.app_news_id_map)::text
union all select 'outside id map', (select count(*) from public.app_outside_id_map)::text
union all select 'rows to empty', ((select count(*) from public.app_news_items) + (select count(*) from public.app_outside_posts) + (select count(*) from public.app_outside_sentences) + (select count(*) from public.app_feed_bodies))::text
union all select 'tables MB', ((pg_total_relation_size('public.app_news_items'::regclass) + pg_total_relation_size('public.app_outside_posts'::regclass) + pg_total_relation_size('public.app_outside_sentences'::regclass) + pg_total_relation_size('public.app_feed_bodies'::regclass)) / 1048576)::text
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'policies and grants hash', md5(coalesce((select string_agg(tablename || ':' || policyname || ':' || cmd || ':' || roles::text || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), ',' order by tablename, policyname) from pg_policies where schemaname = 'public' and tablename in ('app_news_items', 'app_outside_posts', 'app_outside_sentences', 'app_feed_bodies', 'app_feed_reads', 'app_outside_marks', 'app_now_signals', 'app_now_details')), '') || coalesce((select string_agg(relname || ':' || coalesce(relacl::text, '') || ':' || relrowsecurity::text, ',' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relname in ('app_news_items', 'app_outside_posts', 'app_outside_sentences', 'app_feed_bodies', 'app_feed_reads', 'app_outside_marks', 'app_now_signals', 'app_now_details')), ''));
