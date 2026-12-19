begin;
-- DBSIZE130C ①(요청 #3646, docs/qa/db-size-20261217.md 7절 ⑨, docs/design/news-for-all.md 15절): 사회운동 옛 문장 표(app_outside_sentences, 약 14MB)를 비운다.
-- 같은 문장이 공용 문장 표(app_outside_article_sentences)에 한 벌 더 있고, 화면 '원문 전체'·찾기(app_outside_search_shared)·AI는 공용 표만 읽는다.
-- 사람이 남긴 것(별표·읽음·메모·밑줄)은 이 표에 없다(문장 글자뿐) — 이 파일은 다른 표를 건드리지 않는다.
-- 멈춤 조건: 옛 문장마다 같은 글(지도 또는 같은 주소)·같은 차례·같은 글자의 공용 문장이 있어야 한다. 하나라도 없으면 아무것도 바꾸지 않는다.
-- 표·칸·색인·정책·RLS·권한·외래 키는 그대로 둔다: 지금 배포된 수집기(outside-feed)는 새 글 문장을 이 표에도 계속 적는다(그 양은 작고, 다음 PR이 멈춘다).
-- ★ SQL Editor(폰 경로 C) 전용 ★ truncate는 승인형 DB workflow가 거절한다(자동 백업 사본도 만들지 않는다 — 공용 표가 사본이다).
-- 되돌리기: 짝 rollback이 공용 표에서 옛 글마다 다시 채운다.
-- 짝: docs/20261220010000_outside_old_sentences_empty.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- 확인과 비우기 사이에 새 줄이 끼지 않게 먼저 잠근다(5초 안에 못 잡으면 멈춤).
lock table public.app_outside_sentences in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220010000')
     or (select pg_catalog.count(*) from supabase_migrations.schema_migrations where version = '20261115150000' and name = 'outside_for_all') <> 1
     or exists (select 1 from pg_catalog.pg_constraint c where c.contype = 'f' and c.confrelid = 'public.app_outside_sentences'::regclass)
     or not exists (select 1 from pg_catalog.pg_class c where c.oid = 'public.app_outside_sentences'::regclass and c.relrowsecurity) then
    raise exception 'OLD_SENTENCES_EMPTY_PREREQUISITE_CHANGED: already recorded, shared tables missing, or table referenced; stop';
  end if;
  if exists (select 1
         from public.app_outside_sentences s
         join public.app_outside_posts p on p.id = s.post_id
         left join public.app_outside_id_map m on m.old_id = p.id
         left join public.app_outside_articles a on a.url = p.url
        where not exists (select 1 from public.app_outside_article_sentences n
                           where n.article_id = coalesce(m.article_id, a.id) and n.idx = s.idx and n.text = s.text)) then
    raise exception 'OLD_SENTENCES_EMPTY_NOT_COPIED: an old sentence has no identical shared sentence; stop';
  end if;
end
$$;

truncate table public.app_outside_sentences;

do $$
begin
  if exists (select 1 from public.app_outside_sentences)
     or not exists (select 1 from pg_catalog.pg_class c where c.oid = 'public.app_outside_sentences'::regclass and c.relrowsecurity) then
    raise exception 'OLD_SENTENCES_EMPTY_POSTCHECK_FAILED; stop';
  end if;
end
$$;
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220010000', 'outside_old_sentences_empty', array['DBSIZE130C #3646: truncate public.app_outside_sentences after checking every row has an identical row in app_outside_article_sentences; tables, columns, policies, RLS and privileges unchanged']);
commit;
