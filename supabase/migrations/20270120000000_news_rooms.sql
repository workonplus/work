begin;
-- NEWS-정한방기본모으기(이슈 #5430): 사용자가 정한 텔레그램 뉴스·단체 방을 [뉴스방으로]를 누르지 않아도 모을 수 있게 하는 자리.
-- 설계: docs/design/news-rooms.md. 방 이름·번호는 이 저장소에 없다(목록 켜기는 docs/ops/news-rooms-enable.md의 틀에 CC가 운영에서 채워 돌린다).
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"으로만 한다. 이 브랜치는 적용 직전 정지.
--
--  1) app_feed_rooms에 칸 다섯: news_mode('links' 기사 링크만 | 'posts' 올린 글까지, null = links), news_source(같은 단체의 바깥 성명 카탈로그 키 — 홈페이지 글과 겹침 판정),
--     news_day·news_links_n·news_posts_n(오늘 넣은 수, 방마다 하루 상한). 화면 쓰기 권한은 없다(기존대로 함수로만).
--  2) app_outside_articles에 칸 넷(tg_*): 뉴스방 글 한 편. 새 표를 만들지 않고 [사회운동] 글 틀(목록·읽음·보관·숨김)을 그대로 쓴다.
--     - 주인만 읽는다: restrictive 정책 outside_articles_tg_owner(기존 읽기 정책은 그대로 두고 좁히기만).
--     - 본문은 여기 두지 않는다: 검사 app_outside_articles_tg_check가 has_body·요약·번역·핵심 문장·글쓴이를 막는다.
--       본문은 이미 주인만 읽는 수집함 사본(app_tg_archive_messages)에 있고, 화면이 방·메시지 번호로 그 줄을 읽는다(본문 두 벌 없음).
--     - 보낸 사람 칸은 없다.
--  3) private.app_news_room_refused: 뉴스방이 될 수 없는 방 판정 한 곳(1:1·종류 모름·가족 방·주소록에 있는 사람의 1:1 번호). 켤 때도, 받을 때마다도 이것으로 본다.
--  4) public.app_feed_room_news_set(text, text): 화면 [뉴스방으로]·[글까지 모으기]·[기사 링크만]·[뉴스방에서 빼기]. 'off'|'links'|'posts'.
--     app_feed_room_news(text, boolean)는 그대로 둔다(옛 화면).
--  5) public.app_news_room_posts(uuid, text, jsonb): 수집기(service_role)만. 글까지 모으는 방의 메시지 번호·시각·제목·종류·주소 열쇠를 받아 한 편씩 넣는다.
--     사흘 지난 글·겹친 글은 넣지 않고 방마다 하루 30편까지. 넣기 전에 private.app_outside_tg_tidy로 뒤늦게 들어온 홈페이지 글과 합치고 30일 지난 글을 지운다.
--  6) app_news_room_take(링크): 방 판정을 3)으로, 방마다 하루 새 기사 100건까지, 글 한 편으로 모을 메시지 속 주소는 건너뜀. 받는 값·권한은 그대로.
--  7) private.app_reading_body·public.app_reading_keep: 뉴스방 글을 [보관]하면 본문을 수집함 사본에서 채우고, 남의 작업공간 뉴스방 글은 거절.
-- 안 하는 것: 기존 정책·표 권한·트리거 변경, 기존 줄 변경·삭제, anon·PUBLIC 권한, RLS 끄기, rtw_* 객체, 방 켜기(목록은 따로).
-- 짝: docs/20270120000000_news_rooms.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270120000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version, name) in (('20261115100000', 'news_for_all'), ('20261115150000', 'outside_for_all'),
           ('20261122230000', 'reading_one_store'), ('20261201153000', 'tg_archive'), ('20261128071000', 'read_ratings'), ('20261126233000', 'feed_body_edits'))) <> 6
     or to_regclass('public.app_tg_archive_messages') is null
     or to_regclass('public.app_tg_contacts') is null
     or to_regprocedure('private.app_my_owner_workspaces()') is null
     or to_regprocedure('private.app_feed_owner_workspace()') is null
     or to_regprocedure('private.app_workspace_has_feature(uuid,text)') is null
     or exists (select 1 from pg_attribute where not attisdropped and ((attrelid = to_regclass('public.app_feed_rooms') and attname in ('news_mode', 'news_source', 'news_day', 'news_links_n', 'news_posts_n'))
           or (attrelid = to_regclass('public.app_outside_articles') and attname like 'tg\_%')))
     or exists (select 1 from pg_proc where proname in ('app_news_room_refused', 'app_feed_room_news_set', 'app_news_room_posts', 'app_outside_tg_tidy', 'app_outside_tg_same', 'app_outside_tg_kept', 'app_outside_title_key', 'app_outside_link_key')
           and pronamespace in ('public'::regnamespace, 'private'::regnamespace))
     or (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_news_room_take(uuid,text,jsonb)') and p.prosecdef and md5(p.prosrc) = '86076ccc9bacc48fa3dad04e96cb0d06')
           or (p.oid = to_regprocedure('private.app_reading_body(text,uuid)') and not p.prosecdef and md5(p.prosrc) = '8a246b511ca040a00d1dfab3fcd93ce9')
           or (p.oid = to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)') and p.prosecdef and md5(p.prosrc) = '7da28e00d13d9709b8fcbb42dd9bc5bb'))) <> 3
     or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'app_outside_articles') <> 1
     or exists (select 1 from public.app_outside_articles where source_key like 'tg-%') then
    raise exception 'NEWS_ROOMS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 방 칸
alter table public.app_feed_rooms
  add column news_mode text,
  add column news_source text,
  add column news_day date,
  add column news_links_n integer not null default 0,
  add column news_posts_n integer not null default 0,
  add constraint app_feed_rooms_news_mode_check check (news_mode is null or news_mode in ('links', 'posts')),
  add constraint app_feed_rooms_news_source_check check (news_source is null or (news_source ~ '^[a-z0-9][a-z0-9-]{1,39}$' and news_source !~ '^(tg|news)-')),
  add constraint app_feed_rooms_news_count_check check (news_links_n >= 0 and news_posts_n >= 0);

-- 2) 글 칸. 뉴스방 글(tg_workspace_id 있음)은 본문·요약·번역·글쓴이가 있을 수 없다.
alter table public.app_outside_articles
  add column tg_workspace_id uuid references public.app_workspaces(id) on delete cascade,
  add column tg_room_key text,
  add column tg_message_id bigint,
  add column tg_links text[],
  add constraint app_outside_articles_tg_check check (
    case when tg_workspace_id is null then
      tg_room_key is null and tg_message_id is null and tg_links is null and source_key !~ '^tg-'
    else
      tg_room_key is not null and tg_room_key ~ '^(-100)?[0-9]{5,20}$' and tg_message_id is not null and tg_message_id > 0
      and tg_links is not null and pg_catalog.cardinality(tg_links) <= 10
      and source_key = 'tg-' || tg_room_key and lang = 'ko' and not has_body and published_at is not null
      and title_ko is null and author is null and summary_ko is null and body_ko is null and pg_catalog.jsonb_array_length(key_sentences) = 0
      and url ~ '^https://t\.me/c/[0-9]{5,20}/[0-9]{1,18}$'
    end);
create unique index app_outside_articles_tg_once_idx on public.app_outside_articles(tg_workspace_id, tg_room_key, tg_message_id) where tg_workspace_id is not null;
create index app_outside_articles_tg_time_idx on public.app_outside_articles(tg_workspace_id, fetched_at) where tg_workspace_id is not null;

-- 읽기 좁히기: 뉴스방 글은 그 작업공간 주인만(기존 읽기 정책과 함께 걸린다).
create policy outside_articles_tg_owner on public.app_outside_articles as restrictive for select to authenticated
  using (tg_workspace_id is null or tg_workspace_id = any (array(select private.app_my_owner_workspaces())));

-- 겹침 판정용 열쇠: 제목(앞 괄호 머리말·빈칸·문장부호를 뺀 글자, 여섯 자 미만이면 null)과 주소(앞머리·www·m·조각·끝 빗금을 뺀 글자).
create function private.app_outside_title_key(p_title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when pg_catalog.char_length(k.v) >= 6 then k.v end
    from (select pg_catalog.lower(pg_catalog.regexp_replace(
            pg_catalog.regexp_replace(coalesce(p_title, ''), '^(\s*[\[<(【〈「《（][^\]>)】〉」》）]{1,30}[\]>)】〉」》）])+', ''),
            '[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ一-龥]', '', 'g')) as v) k
$$;
create function private.app_outside_link_key(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.split_part(pg_catalog.btrim(coalesce(p_url, '')), '#', 1)),
    '^https?://(www\.|m\.)?', ''), '/+$', ''), '')
$$;

-- 3) 뉴스방이 될 수 없는 방인가. null = 됨, 'KIND'(1:1·종류 모름) | 'FAMILY'(가족 방) | 'PERSON'(주소록에 있는 사람 번호 = 1:1).
create function private.app_news_room_refused(p_workspace uuid, p_room_key text, p_kind text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_workspace is null or p_room_key is null or p_kind is null or p_kind not in ('group', 'channel') then 'KIND'
    when exists (select 1 from public.app_family_notes n
                  where n.workspace_id = p_workspace
                    and pg_catalog.starts_with(n.source_ref, 'fam:tg:' || pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(
                          pg_catalog.convert_to('family-room|' || p_workspace::text || '|' || p_room_key, 'UTF8')), 'hex'), 16) || ':')) then 'FAMILY'
    when exists (select 1 from public.app_tg_contacts c
                  where c.workspace_id = p_workspace and c.peer_kind = 'user' and c.peer_id::text = p_room_key) then 'PERSON'
  end
$$;

-- 4) 화면: 뉴스방 방식 정하기.
create function public.app_feed_room_news_set(p_room_key text, p_mode text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ws uuid;
  cur public.app_feed_rooms;
  want_at timestamptz;
  want_mode text;
  why text;
  changed boolean := false;
begin
  if p_room_key is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$' or p_mode is null or p_mode not in ('off', 'links', 'posts') then
    raise exception using errcode = '22023', message = 'TGDG_ARGS';
  end if;
  ws := private.app_feed_owner_workspace();
  if not private.app_workspace_has_feature(ws, 'telegram') then
    raise exception using errcode = '42501', message = 'OPERATOR_FEATURE_REQUIRED';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_feed_rooms:' || ws::text, 0));
  select * into cur from public.app_feed_rooms r where r.workspace_id = ws and r.room_key = p_room_key;
  if not found then
    raise exception using errcode = 'P0002', message = 'TGDG_NOT_FOUND';
  end if;
  if p_mode = 'off' then
    want_at := null;
    want_mode := null;
  else
    why := private.app_news_room_refused(ws, p_room_key, cur.chat_kind);
    if why is not null then
      raise exception using errcode = '22023', message = case when why = 'FAMILY' then 'TGNEWS_FAMILY' else 'TGNEWS_KIND' end;
    end if;
    if p_mode = 'posts' and (cur.chat_kind <> 'channel' or p_room_key !~ '^(-100)?[0-9]{5,20}$') then
      raise exception using errcode = '22023', message = 'TGNEWS_POSTS';
    end if;
    want_at := coalesce(cur.news_at, pg_catalog.now());
    want_mode := p_mode;
  end if;
  if cur.news_at is distinct from want_at or cur.news_mode is distinct from want_mode then
    update public.app_feed_rooms r set news_at = want_at, news_mode = want_mode, updated_at = pg_catalog.now()
      where r.workspace_id = ws and r.room_key = p_room_key;
    changed := true;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'changed', changed, 'room_key', p_room_key, 'news_at', want_at, 'news_mode', want_mode);
end
$$;

-- 5) 글까지 모으기.
-- 같은 단체 홈페이지 글(카탈로그 키 p_source의 공용 글) 가운데 이 뉴스방 글과 같은 것: 글 속 주소 · 같은 메시지의 공개 미리보기 주소 · 제목과 한국 날짜.
create function private.app_outside_tg_same(p_source text, p_title text, p_at timestamptz, p_links text[], p_message bigint)
returns uuid
language sql
stable
set search_path = ''
as $$
  select a.id
    from public.app_outside_articles a
   where p_source is not null and a.source_key = p_source and a.tg_workspace_id is null
     and (private.app_outside_link_key(a.url) = any (p_links)
          or a.url ~ ('^https://t\.me/[A-Za-z0-9_]{4,32}/' || p_message::text || '$')
          or (a.published_at is not null and (a.published_at at time zone 'Asia/Seoul')::date = (p_at at time zone 'Asia/Seoul')::date
              and private.app_outside_title_key(a.title) = private.app_outside_title_key(p_title)))
     and coalesce(a.published_at, a.fetched_at) between p_at - interval '30 days' and p_at + interval '30 days'
   order by a.fetched_at, a.id
   limit 1
$$;
-- 사람이 남긴 것이 있는 글인가(보관·밑줄·평가·메모·직접 수정). 이런 글은 합치거나 지우지 않는다.
create function private.app_outside_tg_kept(p_article uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.app_reading_items r where r.outside_article_id = p_article)
      or exists (select 1 from public.app_read_ratings r where r.outside_article_id = p_article)
      or exists (select 1 from public.app_feed_body_edits e where e.outside_article_id = p_article)
      or exists (select 1 from public.app_news_highlights h where h.source_type = 'outside' and h.source_id::text = p_article::text)
      or exists (select 1 from public.app_notes n where pg_catalog.lower(n.metadata ->> 'outside_post_id') = p_article::text)
$$;
-- 정리: 최근 사흘 글 가운데 홈페이지 글이 뒤늦게 들어온 것은 하나로(읽음·관심 없음은 홈페이지 글로 옮김), 30일 지난 글은 지움. 사람이 남긴 것이 있는 글은 둔다.
create function private.app_outside_tg_tidy(p_workspace uuid)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
  v_old integer;
begin
  for r in
    select x.id, x.home from (
      select a.id, private.app_outside_tg_same(f.news_source, a.title, a.published_at, a.tg_links, a.tg_message_id) as home
        from public.app_outside_articles a
        join public.app_feed_rooms f on f.workspace_id = a.tg_workspace_id and f.room_key = a.tg_room_key and f.news_source is not null
       where a.tg_workspace_id = p_workspace and a.fetched_at > pg_catalog.now() - interval '3 days') x
     where x.home is not null and not private.app_outside_tg_kept(x.id)
  loop
    insert into public.app_outside_reads (workspace_id, article_id, read_at)
      select rd.workspace_id, r.home, rd.read_at from public.app_outside_reads rd where rd.article_id = r.id
      on conflict do nothing;
    insert into public.app_outside_article_marks (workspace_id, article_id, dismissed_at)
      select m.workspace_id, r.home, m.dismissed_at from public.app_outside_article_marks m where m.article_id = r.id and m.dismissed_at is not null
      on conflict do nothing;
    delete from public.app_outside_articles a where a.id = r.id and a.tg_workspace_id = p_workspace;
    n := n + 1;
  end loop;
  delete from public.app_outside_articles a
   where a.id in (select o.id from public.app_outside_articles o
                   where o.tg_workspace_id = p_workspace and o.fetched_at < pg_catalog.now() - interval '30 days'
                     and not private.app_outside_tg_kept(o.id)
                   order by o.fetched_at limit 500);
  get diagnostics v_old = row_count;
  return n + v_old;
end
$$;

-- p_items: [{id(메시지 번호 글자), at(UTC ISO), title, kind, links[주소]}] 100개까지. 방 판정은 서버 표로만 한다(몸통 값으로 켤 수 없음).
create function public.app_news_room_posts(p_workspace uuid, p_room_key text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  cur public.app_feed_rooms;
  it jsonb;
  v_at timestamptz;
  v_id bigint;
  v_links text[];
  v_title text;
  v_src text;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_used integer;
  taken integer := 0;
  dup integer := 0;
  old integer := 0;
  capped integer := 0;
  refused integer := 0;
begin
  if p_workspace is null or p_room_key is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$'
     or p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'NEWSPOSTS_ARGS';
  end if;
  if not exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'telegram') then
    return pg_catalog.jsonb_build_object('ok', true, 'news', false);
  end if;
  select * into cur from public.app_feed_rooms r where r.workspace_id = p_workspace and r.room_key = p_room_key for update;
  if not found or cur.news_at is null or private.app_news_room_refused(p_workspace, p_room_key, cur.chat_kind) is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'news', false);
  end if;
  if cur.news_mode is distinct from 'posts' or cur.chat_kind <> 'channel' or p_room_key !~ '^(-100)?[0-9]{5,20}$' then
    return pg_catalog.jsonb_build_object('ok', true, 'news', true, 'mode', 'links');
  end if;
  perform private.app_outside_tg_tidy(p_workspace);
  v_src := 'tg-' || p_room_key;
  v_used := case when cur.news_day = v_today then cur.news_posts_n else 0 end;
  for it in select e from pg_catalog.jsonb_array_elements(p_items) as x(e) loop
    if pg_catalog.jsonb_typeof(it) <> 'object'
       or coalesce(it ->> 'id', '') !~ '^[1-9][0-9]{0,17}$'
       or coalesce(it ->> 'at', '') !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9](\.[0-9]{1,6})?Z$'
       or pg_catalog.jsonb_typeof(it -> 'title') is distinct from 'string'
       or pg_catalog.char_length(pg_catalog.btrim(it ->> 'title')) not between 1 and 200 or (it ->> 'title') ~ '[[:cntrl:]]'
       or coalesce(it ->> 'kind', '') not in ('statement', 'comment', 'press', 'article')
       or (it ? 'links' and pg_catalog.jsonb_typeof(it -> 'links') <> 'array') then
      refused := refused + 1;
      continue;
    end if;
    v_id := (it ->> 'id')::bigint;
    v_at := (it ->> 'at')::timestamptz;
    v_title := pg_catalog.btrim(it ->> 'title');
    if v_at < pg_catalog.now() - interval '3 days' or v_at > pg_catalog.now() + interval '1 day' then
      old := old + 1;
      continue;
    end if;
    select coalesce(pg_catalog.array_agg(k.v), array[]::text[]) into v_links from (
      select distinct private.app_outside_link_key(l.u) as v
        from pg_catalog.jsonb_array_elements_text(coalesce(it -> 'links', '[]'::jsonb)) as l(u)
       where pg_catalog.char_length(l.u) <= 2000 and l.u ~ '^https?://[^[:space:]]+$'
       limit 10) k where k.v is not null;
    -- 겹침: 같은 메시지 · 같은 방의 같은 제목·날짜 · 같은 단체 홈페이지 글.
    if exists (select 1 from public.app_outside_articles a where a.tg_workspace_id = p_workspace and a.tg_room_key = p_room_key and a.tg_message_id = v_id)
       or exists (select 1 from public.app_outside_articles a where a.source_key = v_src and a.tg_workspace_id = p_workspace
                    and (a.published_at at time zone 'Asia/Seoul')::date = (v_at at time zone 'Asia/Seoul')::date
                    and private.app_outside_title_key(a.title) = private.app_outside_title_key(v_title))
       or private.app_outside_tg_same(cur.news_source, v_title, v_at, v_links, v_id) is not null then
      dup := dup + 1;
      continue;
    end if;
    if v_used >= 30 then
      capped := capped + 1;
      continue;
    end if;
    insert into public.app_outside_articles (source_key, kind, lang, title, url, published_at, tg_workspace_id, tg_room_key, tg_message_id, tg_links)
    values (v_src, it ->> 'kind', 'ko', v_title, 'https://t.me/c/' || pg_catalog.regexp_replace(p_room_key, '^-100', '') || '/' || v_id::text,
            v_at, p_workspace, p_room_key, v_id, v_links)
    on conflict do nothing;
    if found then
      taken := taken + 1;
      v_used := v_used + 1;
    else
      dup := dup + 1;
    end if;
  end loop;
  if taken > 0 then
    update public.app_feed_rooms r
       set news_day = v_today, news_posts_n = v_used,
           news_links_n = case when r.news_day = v_today then r.news_links_n else 0 end
     where r.workspace_id = p_workspace and r.room_key = p_room_key;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'news', true, 'mode', 'posts', 'taken', taken, 'dup', dup, 'old', old, 'capped', capped, 'refused', refused);
end
$$;

-- 6) 기사 링크(앞 판 20261115100000에서 방 판정·하루 상한·글까지 모으는 메시지 건너뛰기만 바뀜).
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
  skipped integer := 0;
  capped integer := 0;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_used integer;
begin
  if p_workspace is null or p_room_key is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$'
     or p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) not between 1 and 50 then
    raise exception using errcode = '22023', message = 'NEWSROOM_ARGS';
  end if;
  if not exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'telegram') then
    return pg_catalog.jsonb_build_object('ok', true, 'news', false, 'taken', 0, 'dup', 0, 'widened', 0, 'refused', 0);
  end if;
  select * into cur from public.app_feed_rooms r where r.workspace_id = p_workspace and r.room_key = p_room_key for update;
  if not found or cur.news_at is null or private.app_news_room_refused(p_workspace, p_room_key, cur.chat_kind) is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'news', false, 'taken', 0, 'dup', 0, 'widened', 0, 'refused', 0);
  end if;
  v_used := case when cur.news_day = v_today then cur.news_links_n else 0 end;
  for it in select e from pg_catalog.jsonb_array_elements(p_items) as x(e) loop
    v_url := case when pg_catalog.jsonb_typeof(it) = 'object' and pg_catalog.jsonb_typeof(it -> 'url') = 'string' then it ->> 'url' end;
    v_key := case when pg_catalog.jsonb_typeof(it) = 'object' and pg_catalog.jsonb_typeof(it -> 'url_key') = 'string' then it ->> 'url_key' end;
    -- 글까지 모으는 방: 글 한 편으로 모을 메시지 속 주소는 기사로 따로 넣지 않는다(같은 내용이 두 줄이 되지 않게).
    if cur.news_mode = 'posts' and pg_catalog.jsonb_typeof(it) = 'object' and it -> 'post' = 'true'::jsonb then
      skipped := skipped + 1;
      continue;
    end if;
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
    if v_used >= 100 then
      capped := capped + 1;
      continue;
    end if;
    insert into public.app_news_articles (origin, lane, url, url_key, scrapped_at, state)
    values ('tg_room', 'channel', v_url, v_key, pg_catalog.now(), 'pending')
    on conflict (url_key) do nothing;
    if found then
      taken := taken + 1;
      v_used := v_used + 1;
    else
      dup := dup + 1;
    end if;
  end loop;
  if taken > 0 then
    update public.app_feed_rooms r
       set news_day = v_today, news_links_n = v_used,
           news_posts_n = case when r.news_day = v_today then r.news_posts_n else 0 end
     where r.workspace_id = p_workspace and r.room_key = p_room_key;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'news', true, 'taken', taken, 'dup', dup, 'widened', widened, 'refused', refused)
    || case when skipped > 0 then pg_catalog.jsonb_build_object('skipped', skipped) else '{}'::jsonb end
    || case when capped > 0 then pg_catalog.jsonb_build_object('capped', capped) else '{}'::jsonb end;
end
$$;

-- 7) 보관(앞 판 20261122230000에서 뉴스방 글 본문·주인 확인만 더함).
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
  ), g as (
    -- 뉴스방 글(app_outside_articles의 tg 줄)은 본문이 수집함 사본에만 있다. 그 줄 주인 작업공간의 사본만.
    select 'ok'::text as state, pg_catalog.btrim(m.body) as body
    from public.app_outside_articles a
    join public.app_tg_archive_messages m on m.workspace_id = a.tg_workspace_id and m.room_key = a.tg_room_key and m.message_id = a.tg_message_id
    where p_source = 'outside' and a.id = p_article and m.body is not null
  )
  select pg_catalog.jsonb_build_object('body', u.body, 'state', case when u.state = 'lead' then 'paywall' else 'ok' end)
  from (select t.state, t.body, 1 as k from t union all select s.state, s.body, 2 from s union all select g.state, g.body, 3 from g) u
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
  elsif exists (select 1 from public.app_outside_articles a where a.id = p_article and a.tg_workspace_id is not null and a.tg_workspace_id <> p_workspace) then
    -- 뉴스방 글은 그 줄 주인만(읽기 정책 outside_articles_tg_owner와 같은 조건).
    raise exception using errcode = '42501', message = 'READINGKEEP_UNAVAILABLE';
  end if;
  v_row := private.app_reading_keep_row(p_workspace, p_source, p_article, p_saved_at);
  return pg_catalog.jsonb_build_object('ok', true, 'on', true) || v_row;
end
$$;

revoke all on function private.app_outside_title_key(text) from public, anon, authenticated, service_role;
revoke all on function private.app_outside_link_key(text) from public, anon, authenticated, service_role;
revoke all on function private.app_news_room_refused(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function private.app_outside_tg_same(text, text, timestamptz, text[], bigint) from public, anon, authenticated, service_role;
revoke all on function private.app_outside_tg_kept(uuid) from public, anon, authenticated, service_role;
revoke all on function private.app_outside_tg_tidy(uuid) from public, anon, authenticated, service_role;
revoke all on function private.app_reading_body(text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_room_news_set(text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_news_room_posts(uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.app_news_room_take(uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.app_reading_keep(uuid, text, uuid, boolean, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.app_feed_room_news_set(text, text) to authenticated;
grant execute on function public.app_news_room_posts(uuid, text, jsonb) to service_role;
grant execute on function public.app_news_room_take(uuid, text, jsonb) to service_role;
grant execute on function public.app_reading_keep(uuid, text, uuid, boolean, timestamptz) to authenticated;

-- 사후 확인: 어긋나면 전체 취소.
do $$
begin
  if not (
     ((select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_news_room_take(uuid,text,jsonb)') and p.prosecdef and md5(p.prosrc) = 'f9fc2c3145ae6ee39ca40edff926ed59')
           or (p.oid = to_regprocedure('private.app_reading_body(text,uuid)') and not p.prosecdef and md5(p.prosrc) = '57c5275b91faabd178c4d309d352fe75')
           or (p.oid = to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)') and p.prosecdef and md5(p.prosrc) = 'b15a125ce7651859467dad6df0bed219'))) = 3)
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_news_room_posts(uuid,text,jsonb)'), to_regprocedure('public.app_news_room_take(uuid,text,jsonb)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) = 2)
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_feed_room_news_set(text,text)'), to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 2)
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_outside_title_key(text)'), to_regprocedure('private.app_outside_link_key(text)'),
             to_regprocedure('private.app_news_room_refused(uuid,text,text)'), to_regprocedure('private.app_outside_tg_same(text,text,timestamptz,text[],bigint)'),
             to_regprocedure('private.app_outside_tg_kept(uuid)'), to_regprocedure('private.app_outside_tg_tidy(uuid)'), to_regprocedure('private.app_reading_body(text,uuid)'))
           and not p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) = 7)
     and ((select count(*) from pg_policies where schemaname = 'public' and tablename = 'app_outside_articles') = 2
           and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'app_outside_articles' and policyname = 'outside_articles_tg_owner' and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = array['authenticated']::name[])
           and exists (select 1 from pg_class where oid = to_regclass('public.app_outside_articles') and relrowsecurity))
     and ((select count(*) from pg_attribute where not attisdropped and ((attrelid = to_regclass('public.app_feed_rooms') and attname in ('news_mode', 'news_source', 'news_day', 'news_links_n', 'news_posts_n'))
           or (attrelid = to_regclass('public.app_outside_articles') and attname in ('tg_workspace_id', 'tg_room_key', 'tg_message_id', 'tg_links')))) = 9
           and (select count(*) from pg_constraint where convalidated and conname in ('app_feed_rooms_news_mode_check', 'app_feed_rooms_news_source_check', 'app_feed_rooms_news_count_check', 'app_outside_articles_tg_check')) = 4)
     and (not has_any_column_privilege('authenticated', 'public.app_feed_rooms', 'insert,update') and not has_any_column_privilege('authenticated', 'public.app_outside_articles', 'insert,update')
           and not has_any_column_privilege('anon', 'public.app_outside_articles', 'select,insert,update'))) then
    raise exception 'NEWS_ROOMS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270120000000', 'news_rooms', array['default Telegram news rooms (#5430; the room list itself is not in this file): app_feed_rooms adds news_mode, news_source, news_day, news_links_n, news_posts_n; app_outside_articles adds tg_workspace_id, tg_room_key, tg_message_id, tg_links with a check that such rows hold no body, summary, translation or author, plus a restrictive owner-only select policy outside_articles_tg_owner; new functions private.app_outside_title_key, app_outside_link_key, app_news_room_refused, app_outside_tg_same, app_outside_tg_kept, app_outside_tg_tidy (no API role), public.app_feed_room_news_set (authenticated, owner workspace, telegram feature) and public.app_news_room_posts (service_role only); app_news_room_take (daily cap 100 per room, shared room refusal), private.app_reading_body (Telegram archive body) and public.app_reading_keep (refuses another workspace''s Telegram row) replaced with the same names, signatures, security and grants; no change to existing policies, table grants, triggers or rows; no anon/PUBLIC privilege']);
commit;
