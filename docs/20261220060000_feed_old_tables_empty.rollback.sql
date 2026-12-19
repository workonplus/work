begin;
-- 20261220060000_feed_old_tables_empty의 짝 되돌리기(SQL Editor 전용). 공용 표에서 옛 줄을 지도의 옛 번호 그대로 다시 채우고 외래 키를 되살린다.
-- 쓰는 때: 이전 Edge로 되돌려야 할 때. 순서 = 이 SQL → 이전 Edge 재배포. 비운 뒤 새로 들어온 글은 옛 번호가 없어 채우지 않는다(이전 Edge가 다음 수집 때 공용 글에서 옮겨 적음).
-- 이미 정리(보관 기간)로 공용 글이 지워진 옛 줄은 돌아오지 않는다. 그런 글을 가리키는 사람 줄이 있을 수 있어 외래 키는 not valid로 되살린다(새 줄부터 검사).
set local lock_timeout = '5s';
set local statement_timeout = '300s';
insert into public.app_news_items (id, workspace_id, lane, url, url_key, title, title_key, lang, publisher, source_key, keywords, published_at, scrapped_at, fetched_at,
  state, summary, body, body_kind, title_ko, body_ko, translated_at, title_tried_at, starred_at, folder_id, hidden_at, created_at, updated_at)
select distinct on (m.workspace_id, a.url_key) m.old_id, m.workspace_id, a.lane, a.url, a.url_key, a.title, a.title_key, a.lang, a.publisher, a.source_key, coalesce(k.keywords, '{}'::text[]),
       a.published_at, a.scrapped_at, a.fetched_at, a.state, a.summary, a.body, a.body_kind, a.title_ko, a.body_ko, a.translated_at, a.title_tried_at,
       r.saved_at, case when r.saved_at is not null then k.folder_id end, k.hidden_at, a.created_at, a.updated_at
  from public.app_news_id_map m
  join public.app_news_articles a on a.id = m.article_id
  left join public.app_news_marks k on k.workspace_id = m.workspace_id and k.article_id = a.id
  left join public.app_reading_items r on r.workspace_id = m.workspace_id and r.news_article_id = a.id
 order by m.workspace_id, a.url_key, (m.old_id = a.id) desc, m.old_id
on conflict do nothing;
insert into public.app_outside_posts (id, workspace_id, source_key, kind, lang, title, title_ko, author, url, published_at, fetched_at, summary_ko, key_sentences, has_body, body_ko)
select distinct on (m.workspace_id, a.url) m.old_id, m.workspace_id, a.source_key, a.kind, a.lang, a.title, a.title_ko, a.author, a.url, a.published_at, a.fetched_at, a.summary_ko, a.key_sentences, a.has_body, a.body_ko
  from public.app_outside_id_map m join public.app_outside_articles a on a.id = m.article_id
 order by m.workspace_id, a.url, (m.old_id = a.id) desc, m.old_id
on conflict do nothing;
insert into public.app_outside_sentences (post_id, workspace_id, lang, idx, text)
select p.id, p.workspace_id, p.lang, n.idx, n.text
  from public.app_outside_posts p join public.app_outside_id_map m on m.old_id = p.id join public.app_outside_article_sentences n on n.article_id = m.article_id
 where p.lang = 'ko' and p.has_body
on conflict do nothing;
insert into public.app_feed_bodies (workspace_id, outside_post_id, news_item_id, blocks, state, reason, rule, chars, images, extracted_at, created_at, updated_at)
select i.workspace_id, null::uuid, i.id, b.blocks, b.state, b.reason, b.rule, b.chars, b.images, b.extracted_at, b.created_at, b.updated_at
  from public.app_news_items i join public.app_news_id_map m on m.old_id = i.id join public.app_news_article_bodies b on b.article_id = m.article_id
union all
select p.workspace_id, p.id, null::uuid, b.blocks, b.state, b.reason, b.rule, b.chars, b.images, b.extracted_at, b.created_at, b.updated_at
  from public.app_outside_posts p join public.app_outside_id_map m on m.old_id = p.id join public.app_outside_article_bodies b on b.article_id = m.article_id
on conflict do nothing;
alter table public.app_feed_reads add constraint app_feed_reads_news_item_id_fkey foreign key (news_item_id) references public.app_news_items(id) on delete cascade not valid;
alter table public.app_feed_reads add constraint app_feed_reads_outside_post_id_fkey foreign key (outside_post_id) references public.app_outside_posts(id) on delete cascade not valid;
alter table public.app_now_details add constraint app_now_details_news_item_id_fkey foreign key (news_item_id) references public.app_news_items(id) on delete cascade not valid;
alter table public.app_now_details add constraint app_now_details_outside_post_id_fkey foreign key (outside_post_id) references public.app_outside_posts(id) on delete cascade not valid;
alter table public.app_now_signals add constraint app_now_signals_news_item_id_fkey foreign key (news_item_id) references public.app_news_items(id) on delete cascade not valid;
alter table public.app_now_signals add constraint app_now_signals_outside_post_id_fkey foreign key (outside_post_id) references public.app_outside_posts(id) on delete cascade not valid;
alter table public.app_outside_marks add constraint app_outside_marks_post_id_fkey foreign key (post_id) references public.app_outside_posts(id) on delete cascade not valid;
delete from supabase_migrations.schema_migrations where version = '20261220060000' and name = 'feed_old_tables_empty';
commit;
