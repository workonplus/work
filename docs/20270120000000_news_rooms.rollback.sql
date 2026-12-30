begin;
-- 20270120000000_news_rooms의 짝 되돌리기. SQL Editor 새 쿼리 창(폰 경로 C) 전용.
-- ★ 모으기만 멈추려면 이것이 아니라 docs/ops/news-rooms-enable.md의 '모두 끄기'만 실행한다(자료 그대로).
-- 되돌리는 것: 뉴스방 글 줄(본문은 수집함 사본에 그대로 있음), 새 칸 아홉·검사·색인·정책, 새 함수 여덟, 함수 셋을 앞 판 원문으로, 기록 1행.
-- 남는 것: 보관한 뉴스방 글은 읽을 거리 줄(주소·제목·본문 사본)로 남는다. 뉴스방 표시(news_at)와 이미 들어간 기사도 그대로.
-- 순서: 화면·Edge(collector-feed)는 그대로 두어도 된다(함수가 없으면 단계 코드만 남기고 지나간다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270120000000' and name = 'news_rooms') <> 1 then
    raise exception 'NEWS_ROOMS_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if (select count(*) from pg_proc p where (p.oid = to_regprocedure('public.app_news_room_take(uuid,text,jsonb)') and md5(p.prosrc) = 'f9fc2c3145ae6ee39ca40edff926ed59')
           or (p.oid = to_regprocedure('private.app_reading_body(text,uuid)') and md5(p.prosrc) = '57c5275b91faabd178c4d309d352fe75')
           or (p.oid = to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)') and md5(p.prosrc) = 'b15a125ce7651859467dad6df0bed219')) <> 3 then
    raise exception 'NEWS_ROOMS_ROLLBACK_BLOCKED: a function was replaced again by a later migration';
  end if;
end
$$;
-- 칸을 없애기 전에 줄을 먼저 지운다(주인만 보던 줄이 공용으로 보이지 않게).
delete from public.app_outside_articles where tg_workspace_id is not null;
create or replace function public.app_news_room_take(p_workspace uuid, p_room_key text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  cur public.app_feed_rooms;
  it jsonb;
  v_url text;
  v_key text;
  v_host text;
  v_origin text;
  taken integer := 0;
  dup integer := 0;
  widened integer := 0;
  refused integer := 0;
begin
  if p_workspace is null or p_room_key is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$'
     or p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) not between 1 and 50 then
    raise exception using errcode = '22023', message = 'NEWSROOM_ARGS';
  end if;
  if not exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'telegram') then
    return pg_catalog.jsonb_build_object('ok', true, 'news', false, 'taken', 0, 'dup', 0, 'widened', 0, 'refused', 0);
  end if;
  select * into cur from public.app_feed_rooms r where r.workspace_id = p_workspace and r.room_key = p_room_key;
  if not found or cur.news_at is null or cur.chat_kind is null or cur.chat_kind not in ('group', 'channel')
     or exists (select 1 from public.app_family_notes n
                 where n.workspace_id = p_workspace
                   and pg_catalog.starts_with(n.source_ref, 'fam:tg:' || pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(
                         pg_catalog.convert_to('family-room|' || p_workspace::text || '|' || p_room_key, 'UTF8')), 'hex'), 16) || ':')) then
    return pg_catalog.jsonb_build_object('ok', true, 'news', false, 'taken', 0, 'dup', 0, 'widened', 0, 'refused', 0);
  end if;
  for it in select e from pg_catalog.jsonb_array_elements(p_items) as x(e) loop
    v_url := case when pg_catalog.jsonb_typeof(it) = 'object' and pg_catalog.jsonb_typeof(it -> 'url') = 'string' then it ->> 'url' end;
    v_key := case when pg_catalog.jsonb_typeof(it) = 'object' and pg_catalog.jsonb_typeof(it -> 'url_key') = 'string' then it ->> 'url_key' end;
    v_host := pg_catalog.lower(pg_catalog.substring(v_url, '^https://([^/?#:@[:space:]]+)(?:[/?#]|$)'));
    if v_url is null or v_key is null or v_host is null
       or v_url !~ '^https://[^[:space:]]+$' or pg_catalog.char_length(v_url) > 2000
       or pg_catalog.char_length(v_key) not between 1 and 2000 or v_key ~ '[[:space:][:cntrl:]]'
       or v_host !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
       or v_host ~ '^[0-9.]+$'
       or v_host ~ '(^|\.)(t\.me|telegram\.org|telegram\.me|telegram\.dog|docs\.google\.com|drive\.google\.com|forms\.gle|forms\.google\.com|sites\.google\.com|meet\.google\.com|onedrive\.live\.com|1drv\.ms|sharepoint\.com|notion\.so|notion\.site|dropbox\.com|box\.com|bokdoong\.com|supabase\.co|supabase\.in|open\.kakao\.com|chat\.whatsapp\.com|discord\.gg|discord\.com|band\.us|zoom\.us|bit\.ly|tinyurl\.com|t\.co|goo\.gl|han\.gl|me2\.do|vo\.la|url\.kr|buly\.kr|ow\.ly|is\.gd|lrl\.kr|naver\.me|kko\.to|shorturl\.at|rb\.gy|cutt\.ly|localhost|local|internal|lan|home|corp)$' then
      refused := refused + 1;
      continue;
    end if;
    select a.origin into v_origin from public.app_news_articles a where a.url_key = v_key;
    if found then
      if v_origin = 'tg_scrap' then
        update public.app_news_articles a set origin = 'tg_room', updated_at = pg_catalog.now() where a.url_key = v_key;
        widened := widened + 1;
      else
        dup := dup + 1;
      end if;
      continue;
    end if;
    insert into public.app_news_articles (origin, lane, url, url_key, scrapped_at, state)
    values ('tg_room', 'channel', v_url, v_key, pg_catalog.now(), 'pending')
    on conflict (url_key) do nothing;
    if found then
      taken := taken + 1;
    else
      dup := dup + 1;
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'news', true, 'taken', taken, 'dup', dup, 'widened', widened, 'refused', refused);
end
$$;
create or replace function private.app_reading_body(p_source text, p_article uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select nb.state, nb.blocks from public.app_news_article_bodies nb where p_source = 'news' and nb.article_id = p_article
    union all
    select ob.state, ob.blocks from public.app_outside_article_bodies ob where p_source = 'outside' and ob.article_id = p_article
  ), t as (
    select b.state,
      pg_catalog.left(pg_catalog.string_agg(pg_catalog.btrim(pg_catalog.regexp_replace(e.v ->> 'text', '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')),
        pg_catalog.chr(10) || pg_catalog.chr(10) order by e.o), 200000) as body
    from b
    cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(b.blocks) = 'array' then b.blocks else '[]'::jsonb end)
      with ordinality as e(v, o)
    where b.state in ('ok', 'lead') and e.v ->> 't' in ('p', 'h', 'quote')
      and pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(e.v ->> 'text', ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')) <> ''
    group by b.state
  ), s as (
    select 'ok'::text as state,
      pg_catalog.left(pg_catalog.string_agg(pg_catalog.btrim(pg_catalog.regexp_replace(x.text, '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), ' ' order by x.idx), 200000) as body
    from public.app_outside_article_sentences x
    where p_source = 'outside' and x.article_id = p_article
      and pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(x.text, ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')) <> ''
  )
  select pg_catalog.jsonb_build_object('body', u.body, 'state', case when u.state = 'lead' then 'paywall' else 'ok' end)
  from (select t.state, t.body, 1 as k from t union all select s.state, s.body, 2 from s) u
  where u.body is not null and pg_catalog.char_length(u.body) between 1 and 200000
  order by u.k
  limit 1
$$;
create or replace function public.app_reading_keep(p_workspace uuid, p_source text, p_article uuid, p_on boolean, p_saved_at timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_origin text;
  v_row jsonb;
  v_saved timestamptz;
  v_n integer;
begin
  if p_workspace is null or p_article is null or p_on is null or p_source is null or p_source not in ('news', 'outside')
     or (p_saved_at is not null and (p_on is false or p_saved_at > pg_catalog.now() + interval '1 day'
         or p_saved_at < pg_catalog.now() - interval '20 years')) then
    raise exception using errcode = '22023', message = 'READINGKEEP_ARGS';
  end if;
  if not private.app_is_workspace_owner(p_workspace) then
    raise exception using errcode = '42501', message = 'READINGKEEP_OWNER';
  end if;
  if not private.app_workspace_has_feature(p_workspace, 'outside') or not private.app_news_reader_ok() then
    raise exception using errcode = '42501', message = 'READINGKEEP_UNAVAILABLE';
  end if;

  if not p_on then
    delete from public.app_reading_items r
     where r.workspace_id = p_workspace
       and ((p_source = 'news' and r.news_article_id = p_article) or (p_source = 'outside' and r.outside_article_id = p_article))
    returning r.saved_at into v_saved;
    get diagnostics v_n = row_count;
    if p_source = 'news' then
      update public.app_news_marks m set folder_id = null, updated_at = pg_catalog.now()
       where m.workspace_id = p_workspace and m.article_id = p_article and m.folder_id is not null;
    end if;
    return pg_catalog.jsonb_build_object('ok', true, 'on', false, 'removed', v_n, 'saved_at', v_saved);
  end if;

  -- 그 글을 읽을 수 있을 때만(공용 기사 읽기 정책과 같은 조건).
  if p_source = 'news' then
    select a.origin into v_origin from public.app_news_articles a where a.id = p_article;
    if not found then raise exception using errcode = '22023', message = 'READINGKEEP_ARTICLE'; end if;
    if (v_origin = 'tg_scrap' and not private.app_news_scrap_reader_ok())
       or (v_origin = 'user' and not exists (select 1 from public.app_news_marks m where m.workspace_id = p_workspace and m.article_id = p_article)) then
      raise exception using errcode = '42501', message = 'READINGKEEP_UNAVAILABLE';
    end if;
  end if;
  v_row := private.app_reading_keep_row(p_workspace, p_source, p_article, p_saved_at);
  return pg_catalog.jsonb_build_object('ok', true, 'on', true) || v_row;
end
$$;
drop function public.app_news_room_posts(uuid, text, jsonb);
drop function public.app_feed_room_news_set(text, text);
drop function private.app_outside_tg_tidy(uuid);
drop function private.app_outside_tg_kept(uuid);
drop function private.app_outside_tg_same(text, text, timestamptz, text[], bigint);
drop function private.app_news_room_refused(uuid, text, text);
drop function private.app_outside_link_key(text);
drop function private.app_outside_title_key(text);
drop policy outside_articles_tg_owner on public.app_outside_articles;
alter table public.app_outside_articles
  drop constraint app_outside_articles_tg_check,
  drop column tg_links, drop column tg_message_id, drop column tg_room_key, drop column tg_workspace_id;
alter table public.app_feed_rooms
  drop constraint app_feed_rooms_news_mode_check, drop constraint app_feed_rooms_news_source_check, drop constraint app_feed_rooms_news_count_check,
  drop column news_mode, drop column news_source, drop column news_day, drop column news_links_n, drop column news_posts_n;
delete from supabase_migrations.schema_migrations where version = '20270120000000' and name = 'news_rooms';
commit;
