begin;
-- 20261220010000_outside_old_sentences_empty의 짝 되돌리기(SQL Editor 전용). 공용 문장 표에서 옛 글마다 문장을 다시 채운다.
-- 옛 글 표(app_outside_posts)가 남아 있는 동안에만 쓴다. 본문이 있는(has_body) 국내 글만, 그새 수집기가 넣은 줄은 그대로 둔다.
set local lock_timeout = '5s';
set local statement_timeout = '120s';
insert into public.app_outside_sentences (post_id, workspace_id, lang, idx, text)
select p.id, p.workspace_id, p.lang, n.idx, n.text
  from public.app_outside_posts p
  left join public.app_outside_id_map m on m.old_id = p.id
  left join public.app_outside_articles a on a.url = p.url
  join public.app_outside_article_sentences n on n.article_id = coalesce(m.article_id, a.id)
 where p.lang = 'ko' and p.has_body
   and not exists (select 1 from public.app_outside_sentences s where s.post_id = p.id and s.idx = n.idx);
delete from supabase_migrations.schema_migrations where version = '20261220010000' and name = 'outside_old_sentences_empty';
commit;
