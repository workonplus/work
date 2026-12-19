begin;
-- DBSIZE130C ③(요청 #3646, docs/design/news-for-all.md 15절): 작업공간별 옛 뉴스·사회운동 표를 비운다.
--  비우는 표: app_news_items(약 13MB)·app_outside_posts(약 3MB)·app_outside_sentences(①에서 비운 뒤 남은 몇 줄)·app_feed_bodies(옛 본문 블록 — 공용 본문과 같은 글).
--  남기는 표: 사람이 남긴 옛 줄 app_feed_reads·app_outside_marks·app_now_signals·app_now_details — 줄은 한 줄도 지우지 않고, 비울 표를 가리키는 외래 키만 뗀다.
--  옛 번호 → 공용 번호 지도(app_news_id_map·app_outside_id_map)도 그대로다: 노트 메모·밑줄에 남은 옛 번호는 지금처럼 지도로 열린다.
-- 앞 조건: 옛 표 읽기·쓰기를 멈춘 Edge 5개(ai-assist·phone-push·collector-feed·outside-feed·news-feed)와 화면이 배포된 뒤, 새 뉴스·사회운동 글이 하나씩 들어온 다음.
-- 차례(한 거래): 잠금 → 사전 조건 → 빠진 것 옮기기(공용 쪽에 없을 때만 넣음) → 옛 글·사람이 남긴 것이 모두 공용 쪽에 있는지 확인(하나라도 없으면 전체 취소) → 외래 키 떼기 → 비우기.
-- 표·칸·색인·정책·RLS·권한·함수·트리거는 그대로 둔다(이전 Edge로 되돌려도 표가 있어 깨지지 않음).
-- ★ SQL Editor(폰 경로 C) 전용 ★ truncate는 승인형 DB workflow가 거절한다. 자동 백업 사본을 만들지 않는다(공용 표가 사본 — 수십 MB 사본으로 한도를 넘지 않게).
-- 되돌리기: 짝 rollback이 공용 표에서 옛 줄을 다시 채우고 외래 키를 되살린다.
-- 짝: docs/20261220060000_feed_old_tables_empty.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '300s';

lock table public.app_news_items, public.app_outside_posts, public.app_outside_sentences, public.app_feed_bodies,
  public.app_feed_reads, public.app_outside_marks, public.app_now_signals, public.app_now_details in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220060000')
     or (select pg_catalog.count(*) from supabase_migrations.schema_migrations
          where (version, name) in (('20261115140000', 'news_for_all_refs'), ('20261115150000', 'outside_for_all'), ('20261115160000', 'news_refs_sync'), ('20261122230000', 'reading_one_store'))) <> 4
     or to_regprocedure('public.app_news_refs_sync(integer)') is null
     or to_regprocedure('private.app_reading_keep_row(uuid,text,uuid,timestamptz)') is null then
    raise exception 'FEED_OLD_EMPTY_PREREQUISITE_CHANGED: already recorded or earlier steps missing; stop';
  end if;
  -- 모르는 표가 옛 표를 가리키면 멈춘다.
  if exists (select 1 from pg_catalog.pg_constraint c
              where c.contype = 'f'
                and c.confrelid in ('public.app_news_items'::regclass, 'public.app_outside_posts'::regclass, 'public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)
                and c.conrelid not in ('public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass, 'public.app_feed_reads'::regclass, 'public.app_now_details'::regclass, 'public.app_now_signals'::regclass, 'public.app_outside_marks'::regclass)) then
    raise exception 'FEED_OLD_EMPTY_UNKNOWN_REFERENCE: another table references the old tables; stop';
  end if;
  -- 수집기가 아직 옛 표에도 쓰고 있으면(배포 전) 멈춘다: 같이 쓰는 동안에는 공용 줄이 먼저, 옛 줄이 나중이라 가장 새 줄이 옛 표 쪽이다.
  if (select pg_catalog.max(i.created_at) from public.app_news_items i) >= (select coalesce(pg_catalog.max(a.created_at), '-infinity') from public.app_news_articles a)
     or (select pg_catalog.max(p.fetched_at) from public.app_outside_posts p) >= (select coalesce(pg_catalog.max(a.fetched_at), '-infinity') from public.app_outside_articles a) then
    raise exception 'FEED_OLD_EMPTY_STILL_WRITTEN: the newest row is in an old table; deploy the Edge functions and wait for one new article; stop';
  end if;
end
$$;

-- 1) 빠진 것 옮기기. 뉴스: 이미 있는 보충 함수(없을 때만 넣음). 공용 기사에 제목이 비었고 옛 줄에는 있으면 제목만 채운다.
do $$ begin perform public.app_news_refs_sync(100000); end $$;
update public.app_news_articles a
   set title = x.title, title_key = x.title_key, updated_at = pg_catalog.now()
  from (select distinct on (m.article_id) m.article_id, i.title, i.title_key
          from public.app_news_items i join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id
         where i.title is not null order by m.article_id, i.created_at, i.id) x
 where a.id = x.article_id and a.title is null;

-- 사회운동: 같은 규칙(20261115150000의 옮기기와 같음, 없을 때만).
insert into public.app_outside_articles (id, source_key, kind, lang, title, title_ko, author, url, published_at, fetched_at, summary_ko, key_sentences, has_body, body_ko)
select case when exists (select 1 from public.app_outside_articles x where x.id = r.id) then gen_random_uuid() else r.id end,
       r.source_key, r.kind, r.lang, r.title, r.title_ko, r.author, r.url, r.published_at, r.fetched_at, r.summary_ko, r.key_sentences, r.has_body, r.body_ko
  from (select distinct on (p.url) p.* from public.app_outside_posts p
         where not exists (select 1 from public.app_outside_id_map m where m.old_id = p.id)
           and not exists (select 1 from public.app_outside_articles a where a.url = p.url)
         order by p.url, p.fetched_at, p.id) r
on conflict do nothing;
insert into public.app_outside_id_map (old_id, workspace_id, article_id)
select p.id, p.workspace_id, a.id from public.app_outside_posts p join public.app_outside_articles a on a.url = p.url
 where not exists (select 1 from public.app_outside_id_map m where m.old_id = p.id)
on conflict do nothing;
insert into public.app_outside_article_sentences (article_id, idx, text)
select c.article_id, s.idx, s.text
  from (select distinct on (m.article_id) m.article_id, m.old_id from public.app_outside_id_map m
         where exists (select 1 from public.app_outside_sentences x where x.post_id = m.old_id)
           and not exists (select 1 from public.app_outside_article_sentences n where n.article_id = m.article_id)
         order by m.article_id, (m.old_id = m.article_id) desc, m.old_id) c
  join public.app_outside_sentences s on s.post_id = c.old_id
on conflict do nothing;
insert into public.app_outside_article_bodies (article_id, blocks, state, reason, rule, chars, images, extracted_at, created_at, updated_at)
select distinct on (m.article_id) m.article_id, b.blocks, b.state, b.reason, b.rule, b.chars, b.images, b.extracted_at, b.created_at, b.updated_at
  from public.app_feed_bodies b join public.app_outside_id_map m on m.old_id = b.outside_post_id
 where not exists (select 1 from public.app_outside_article_bodies n where n.article_id = m.article_id)
 order by m.article_id, (b.outside_post_id = m.article_id) desc, b.extracted_at desc, b.id
on conflict do nothing;
insert into public.app_outside_reads (workspace_id, article_id, read_at)
select r.workspace_id, m.article_id, pg_catalog.min(r.read_at)
  from public.app_feed_reads r join public.app_outside_id_map m on m.old_id = r.outside_post_id and m.workspace_id = r.workspace_id
 group by r.workspace_id, m.article_id
on conflict do nothing;
insert into public.app_outside_now_details (workspace_id, article_id, level, summary, key_sentences, relevance, implications, related, interests_key, generated_at, context_at, created_at, updated_at)
select distinct on (d.workspace_id, m.article_id) d.workspace_id, m.article_id, d.level, d.summary, d.key_sentences, d.relevance, d.implications, d.related, d.interests_key, d.generated_at, d.context_at, d.created_at, d.updated_at
  from public.app_now_details d join public.app_outside_id_map m on m.old_id = d.outside_post_id and m.workspace_id = d.workspace_id
 order by d.workspace_id, m.article_id, d.generated_at desc, d.id
on conflict do nothing;
insert into public.app_outside_now_signals (id, workspace_id, article_id, action, created_at)
select s.id, s.workspace_id, m.article_id, s.action, s.created_at
  from public.app_now_signals s join public.app_outside_id_map m on m.old_id = s.outside_post_id and m.workspace_id = s.workspace_id
on conflict do nothing;

-- 별표(보관): 새 표시에도 읽을 거리에도 없는 것만 읽을 거리 한 줄로(화면 보관과 같은 함수). 표시가 있는데 읽을 거리에 없으면 사람이 보관을 푼 것이라 되살리지 않는다.
do $$
declare r record;
begin
  for r in select i.workspace_id as ws, m.article_id as aid, pg_catalog.min(i.starred_at) as at
             from public.app_news_items i join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id
             join public.app_news_articles a on a.id = m.article_id
            where i.starred_at is not null
              and not exists (select 1 from public.app_news_marks k where k.workspace_id = i.workspace_id and k.article_id = m.article_id and k.starred_at is not null)
              and not exists (select 1 from public.app_reading_items x where x.workspace_id = i.workspace_id and (x.news_article_id = m.article_id or x.url = a.url))
            group by 1, 2
  loop perform private.app_reading_keep_row(r.ws, 'news', r.aid, r.at); end loop;
  for r in select o.workspace_id as ws, m.article_id as aid, pg_catalog.min(coalesce(o.starred_at, o.archived_at)) as at
             from public.app_outside_marks o join public.app_outside_id_map m on m.old_id = o.post_id and m.workspace_id = o.workspace_id
             join public.app_outside_articles a on a.id = m.article_id
            where (o.starred_at is not null or o.archived_at is not null)
              and not exists (select 1 from public.app_outside_article_marks k where k.workspace_id = o.workspace_id and k.article_id = m.article_id and (k.starred_at is not null or k.archived_at is not null))
              and not exists (select 1 from public.app_reading_items x where x.workspace_id = o.workspace_id and (x.outside_article_id = m.article_id or x.url = a.url))
            group by 1, 2
  loop perform private.app_reading_keep_row(r.ws, 'outside', r.aid, r.at); end loop;
end
$$;
-- 숨김·관심 없음: 새 표시가 없거나, 있어도 숨긴 때보다 먼저 고친 것이면 옮긴다(나중에 고친 표시는 사람이 되돌린 것이라 그대로).
insert into public.app_news_marks as k (workspace_id, article_id, hidden_at)
select i.workspace_id, m.article_id, pg_catalog.max(i.hidden_at) from public.app_news_items i join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id
 where i.hidden_at is not null group by 1, 2
on conflict (workspace_id, article_id) do update set hidden_at = excluded.hidden_at, updated_at = pg_catalog.now()
 where k.hidden_at is null and k.updated_at < excluded.hidden_at;
insert into public.app_outside_article_marks as k (workspace_id, article_id, dismissed_at)
select o.workspace_id, m.article_id, pg_catalog.max(o.dismissed_at)
  from public.app_outside_marks o join public.app_outside_id_map m on m.old_id = o.post_id and m.workspace_id = o.workspace_id
 where o.dismissed_at is not null group by 1, 2
on conflict (workspace_id, article_id) do update set dismissed_at = excluded.dismissed_at, updated_at = pg_catalog.now()
 where k.dismissed_at is null and k.updated_at < excluded.dismissed_at;

-- 2) 확인: 하나라도 공용 쪽에 없으면 전체 취소. 노트 메모·밑줄의 옛 번호는 첫 두 확인(옛 글마다 지도 한 줄)이 지킨다.
--    사람이 남긴 줄은 그 옛 글이 아직 있는 것만 본다(되돌렸다가 다시 비울 때, 정리로 글이 이미 지워진 줄 — 줄 자체는 어차피 남는다).
do $$
begin
  if exists (select 1 from public.app_news_items i where not exists (select 1 from public.app_news_id_map m join public.app_news_articles a on a.id = m.article_id where m.old_id = i.id and m.workspace_id = i.workspace_id)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: news rows without shared article; stop'; end if;
  if exists (select 1 from public.app_outside_posts p where not exists (select 1 from public.app_outside_id_map m join public.app_outside_articles a on a.id = m.article_id where m.old_id = p.id and m.workspace_id = p.workspace_id)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: outside rows without shared article; stop'; end if;
  if exists (select 1 from public.app_outside_sentences s left join public.app_outside_id_map m on m.old_id = s.post_id where not exists (select 1 from public.app_outside_article_sentences n where n.article_id = m.article_id and n.idx = s.idx and n.text = s.text)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: sentences without shared copy; stop'; end if;
  if exists (select 1 from public.app_feed_bodies b left join public.app_news_id_map mn on mn.old_id = b.news_item_id left join public.app_outside_id_map mo on mo.old_id = b.outside_post_id where not exists (select 1 from public.app_news_article_bodies n where n.article_id = mn.article_id) and not exists (select 1 from public.app_outside_article_bodies n where n.article_id = mo.article_id)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: body rows without shared body; stop'; end if;
  if exists (select 1 from public.app_feed_bodies b left join public.app_news_id_map mn on mn.old_id = b.news_item_id left join public.app_outside_id_map mo on mo.old_id = b.outside_post_id where b.rule = 'manual@1' and not exists (select 1 from public.app_news_article_bodies n where n.article_id = mn.article_id and n.rule = 'manual@1') and not exists (select 1 from public.app_outside_article_bodies n where n.article_id = mo.article_id and n.rule = 'manual@1')) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: hand bodies without shared hand body; stop'; end if;
  if exists (select 1 from public.app_news_items i left join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id where i.starred_at is not null and not exists (select 1 from public.app_news_marks k where k.workspace_id = i.workspace_id and k.article_id = m.article_id and k.starred_at is not null) and not exists (select 1 from public.app_reading_items r left join public.app_news_articles a on a.id = m.article_id where r.workspace_id = i.workspace_id and (r.news_article_id = m.article_id or r.url = a.url))) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: news stars not carried; stop'; end if;
  if exists (select 1 from public.app_news_items i left join public.app_news_id_map m on m.old_id = i.id and m.workspace_id = i.workspace_id where i.hidden_at is not null and not exists (select 1 from public.app_news_marks k where k.workspace_id = i.workspace_id and k.article_id = m.article_id and (k.hidden_at is not null or k.updated_at >= i.hidden_at))) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: news hides not carried; stop'; end if;
  if exists (select 1 from public.app_outside_marks o left join public.app_outside_id_map m on m.old_id = o.post_id and m.workspace_id = o.workspace_id where exists (select 1 from public.app_outside_posts p where p.id = o.post_id) and (o.starred_at is not null or o.archived_at is not null) and not exists (select 1 from public.app_outside_article_marks k where k.workspace_id = o.workspace_id and k.article_id = m.article_id and (k.starred_at is not null or k.archived_at is not null)) and not exists (select 1 from public.app_reading_items r left join public.app_outside_articles a on a.id = m.article_id where r.workspace_id = o.workspace_id and (r.outside_article_id = m.article_id or r.url = a.url))) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: outside stars not carried; stop'; end if;
  if exists (select 1 from public.app_outside_marks o left join public.app_outside_id_map m on m.old_id = o.post_id and m.workspace_id = o.workspace_id where exists (select 1 from public.app_outside_posts p where p.id = o.post_id) and o.dismissed_at is not null and not exists (select 1 from public.app_outside_article_marks k where k.workspace_id = o.workspace_id and k.article_id = m.article_id and (k.dismissed_at is not null or k.updated_at >= o.dismissed_at))) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: outside hides not carried; stop'; end if;
  if exists (select 1 from public.app_feed_reads r left join public.app_news_id_map mn on mn.old_id = r.news_item_id and mn.workspace_id = r.workspace_id left join public.app_outside_id_map mo on mo.old_id = r.outside_post_id and mo.workspace_id = r.workspace_id where (exists (select 1 from public.app_news_items o where o.id = r.news_item_id) or exists (select 1 from public.app_outside_posts o where o.id = r.outside_post_id)) and not exists (select 1 from public.app_news_reads n where n.workspace_id = r.workspace_id and n.article_id = mn.article_id) and not exists (select 1 from public.app_outside_reads n where n.workspace_id = r.workspace_id and n.article_id = mo.article_id)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: reads not carried; stop'; end if;
  if exists (select 1 from public.app_now_details d left join public.app_news_id_map mn on mn.old_id = d.news_item_id and mn.workspace_id = d.workspace_id left join public.app_outside_id_map mo on mo.old_id = d.outside_post_id and mo.workspace_id = d.workspace_id where (exists (select 1 from public.app_news_items o where o.id = d.news_item_id) or exists (select 1 from public.app_outside_posts o where o.id = d.outside_post_id)) and not exists (select 1 from public.app_news_now_details n where n.workspace_id = d.workspace_id and n.article_id = mn.article_id) and not exists (select 1 from public.app_outside_now_details n where n.workspace_id = d.workspace_id and n.article_id = mo.article_id)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: details not carried; stop'; end if;
  if exists (select 1 from public.app_now_signals s where (exists (select 1 from public.app_news_items o where o.id = s.news_item_id) or exists (select 1 from public.app_outside_posts o where o.id = s.outside_post_id)) and not exists (select 1 from public.app_news_now_signals n where n.id = s.id) and not exists (select 1 from public.app_outside_now_signals n where n.id = s.id)) then raise exception 'FEED_OLD_EMPTY_NOT_CARRIED: signals not carried; stop'; end if;
end
$$;

-- 3) 사람이 남긴 옛 줄은 남기고, 비울 표를 가리키는 외래 키만 뗀다(떼지 않으면 비울 수 없다).
alter table public.app_feed_reads drop constraint app_feed_reads_news_item_id_fkey;
alter table public.app_feed_reads drop constraint app_feed_reads_outside_post_id_fkey;
alter table public.app_now_details drop constraint app_now_details_news_item_id_fkey;
alter table public.app_now_details drop constraint app_now_details_outside_post_id_fkey;
alter table public.app_now_signals drop constraint app_now_signals_news_item_id_fkey;
alter table public.app_now_signals drop constraint app_now_signals_outside_post_id_fkey;
alter table public.app_outside_marks drop constraint app_outside_marks_post_id_fkey;

do $$
begin
  if exists (select 1 from pg_catalog.pg_constraint c
              where c.contype = 'f'
                and c.confrelid in ('public.app_news_items'::regclass, 'public.app_outside_posts'::regclass, 'public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)
                and c.conrelid not in ('public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)) then
    raise exception 'FEED_OLD_EMPTY_STILL_REFERENCED: a foreign key to the old tables remains; stop';
  end if;
end
$$;

truncate table public.app_news_items, public.app_outside_posts, public.app_outside_sentences, public.app_feed_bodies;

do $$
begin
  if exists (select 1 from public.app_news_items) or exists (select 1 from public.app_outside_posts)
     or exists (select 1 from public.app_outside_sentences) or exists (select 1 from public.app_feed_bodies)
     or (select pg_catalog.count(*) from pg_catalog.pg_class c where c.relrowsecurity and c.oid in ('public.app_news_items'::regclass, 'public.app_outside_posts'::regclass,
           'public.app_outside_sentences'::regclass, 'public.app_feed_bodies'::regclass)) <> 4 then
    raise exception 'FEED_OLD_EMPTY_POSTCHECK_FAILED; stop';
  end if;
end
$$;
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220060000', 'feed_old_tables_empty', array['DBSIZE130C #3646: carry anything missing into the shared tables, stop unless every old article, body, star, hide, read, detail and signal has its shared counterpart, drop 7 foreign keys from the kept per-person tables, truncate app_news_items, app_outside_posts, app_outside_sentences and app_feed_bodies; tables, columns, policies, RLS, privileges and functions unchanged']);
commit;
