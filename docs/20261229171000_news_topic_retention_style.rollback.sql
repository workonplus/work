begin;
-- 20261229171000_news_topic_retention_style의 짝 되돌리기(SQL Editor 전용: 지우기 함수를 이전 본문으로 다시 정의하므로 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: public.app_news_prune를 20261208230000 판(주제 매체 66곳)으로, 기록 1행 삭제. 서명·DEFINER·search_path ''·service_role만 실행은 그대로.
-- 주의: 되돌리면 새로 더한 옷차림 매체 5곳의 글은 다음 매일 정리에서 받은 지 72시간 기준으로 지워진다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229171000' and name = 'news_topic_retention_style') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_news_prune(timestamptz,integer)') and md5(prosrc) = 'd9c1af2cef061a9d66598ab9d380a5ce') then
    raise exception 'NEWS_TOPIC_STYLE_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
end
$$;

create or replace function public.app_news_prune(p_now timestamptz, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $prune$
declare
  v_cut timestamptz := coalesce(p_now, pg_catalog.now()) - interval '72 hours';
  -- 주제 묶음 매체(카탈로그 region life·culture·history·football·tech 66곳, supabase/functions/_shared/news-catalog.ts)의 공용 기사만 35일.
  v_cut_topic timestamptz := coalesce(p_now, pg_catalog.now()) - interval '35 days';
  v_topic text[] := array[
    'news-simonwillison', 'news-lucumr', 'news-mitchellh', 'news-addyosmani', 'news-harperreed', 'news-martinfowler', 'news-latentspace',
    'news-steipete', 'news-geeknews', 'news-arseblog', 'news-arseblognews', 'news-spielverlagerung', 'news-mastermind', 'news-analyticsfc',
    'news-gqkorea', 'news-putthison', 'news-permanentstyle', 'news-heddels', 'news-ivystyle', 'news-dieworkwear', 'news-dezeen-interiors',
    'news-designmilk', 'news-guardian-gardens', 'news-guardian-food', 'news-bonappetit', 'news-saveur', 'news-parisreview', 'news-lithub',
    'news-electricliterature', 'news-wwb', 'news-guardian-books', 'news-guardian-film', 'news-guardian-music', 'news-pitchfork', 'news-quietus',
    'news-bandcampdaily', 'news-mubi', 'news-letterboxd', 'news-filmcomment', 'news-khan-culture', 'news-idology', 'news-smithsonian-history',
    'news-publicdomainreview', 'news-jstordaily', 'news-medievalists', 'news-ageofrevolutions', 'news-historyextra', 'news-chinaheritage',
    'news-historyworkshop', 'news-sslh', 'news-madeinchina', 'news-monthlyreview', 'news-historicalmaterialism', 'news-oneusefulthing',
    'news-registerspill', 'news-guardian-football',
    'news-vogue-kr', 'news-wkorea', 'news-allurekorea', 'news-maisonkorea', 'news-noblesse', 'news-readersnews', 'news-mhns',
    'news-chosun-culture', 'news-yna-culture', 'news-segye-culture'
  ];
  v_limit integer := least(greatest(coalesce(p_limit, 500), 1), 5000);
  v_a integer;
  v_i integer;
begin
  with kept_ids as (
    select pg_catalog.lower(n.metadata ->> 'news_item_id') as id
      from public.app_notes n where n.metadata ->> 'news_item_id' is not null
    union
    select h.source_id::text from public.app_news_highlights h where h.source_type = 'news'
  ), kept as (
    select a.url_key from public.app_news_articles a
     where a.origin = 'user' or a.manual_at is not null or a.id::text in (select k.id from kept_ids k)
    union
    select a.url_key from public.app_reading_items r join public.app_news_articles a on a.id = r.news_article_id
    union
    select a.url_key from public.app_news_articles a where a.url in (select r.url from public.app_reading_items r)
    union
    select a.url_key from public.app_news_id_map mp join public.app_news_articles a on a.id = mp.article_id
     where mp.old_id::text in (select k.id from kept_ids k)
    union
    select i.url_key from public.app_news_items i where i.starred_at is not null or i.id::text in (select k.id from kept_ids k)
  ), doomed as (
    select a.id from public.app_news_articles a
     where a.created_at < case when a.source_key = any (v_topic) then v_cut_topic else v_cut end
       and not exists (select 1 from kept k where k.url_key = a.url_key)
     order by a.created_at
     limit v_limit
  )
  delete from public.app_news_articles a using doomed d where a.id = d.id;
  get diagnostics v_a = row_count;

  with kept_ids as (
    select pg_catalog.lower(n.metadata ->> 'news_item_id') as id
      from public.app_notes n where n.metadata ->> 'news_item_id' is not null
    union
    select h.source_id::text from public.app_news_highlights h where h.source_type = 'news'
  ), kept as (
    select a.url_key from public.app_news_articles a
     where a.origin = 'user' or a.manual_at is not null or a.id::text in (select k.id from kept_ids k)
    union
    select a.url_key from public.app_reading_items r join public.app_news_articles a on a.id = r.news_article_id
    union
    select a.url_key from public.app_news_articles a where a.url in (select r.url from public.app_reading_items r)
    union
    select a.url_key from public.app_news_id_map mp join public.app_news_articles a on a.id = mp.article_id
     where mp.old_id::text in (select k.id from kept_ids k)
    union
    select i.url_key from public.app_news_items i where i.starred_at is not null or i.id::text in (select k.id from kept_ids k)
  ), doomed as (
    select i.id from public.app_news_items i
     where i.created_at < v_cut
       and not exists (select 1 from kept k where k.url_key = i.url_key)
     order by i.created_at
     limit v_limit
  )
  delete from public.app_news_items i using doomed d where i.id = d.id;
  get diagnostics v_i = row_count;
  return v_a + v_i;
end
$prune$;
revoke all on function public.app_news_prune(timestamptz, integer) from public;
revoke all on function public.app_news_prune(timestamptz, integer) from anon;
revoke all on function public.app_news_prune(timestamptz, integer) from authenticated;
revoke all on function public.app_news_prune(timestamptz, integer) from service_role;
grant execute on function public.app_news_prune(timestamptz, integer) to service_role;
revoke all on function public.app_news_prune(timestamptz, integer) from public;
revoke all on function public.app_news_prune(timestamptz, integer) from anon;
revoke all on function public.app_news_prune(timestamptz, integer) from authenticated;
revoke all on function public.app_news_prune(timestamptz, integer) from service_role;
grant execute on function public.app_news_prune(timestamptz, integer) to service_role;

do $$
declare f regprocedure := 'public.app_news_prune(timestamptz,integer)'::regprocedure;
begin
  if not exists (select 1 from pg_proc where oid = f and prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = 'af9fd0a90c73308849599084e986a09a')
     or not has_function_privilege('service_role', f, 'execute')
     or has_function_privilege('authenticated', f, 'execute')
     or has_function_privilege('anon', f, 'execute') then
    raise exception 'NEWS_TOPIC_STYLE_ROLLBACK_POSTCHECK_FAILED; stop';
  end if;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20261229171000' and name = 'news_topic_retention_style';
commit;
