-- SELECT only. 개수·크기만 본다(문장 글자는 보이지 않음).
-- expect: new migration absent = 예
-- expect: shared tables recorded = 예
-- expect: no foreign key to table = 예
-- expect: rows without shared copy = 0
-- expect: old rows = 기록
-- expect: shared rows = 기록
-- expect: table MB = 기록
-- expect: database size MB = 기록
-- expect: policies and grants hash = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261220014500') then '예' else '아니오' end as value
union all select 'shared tables recorded', case when (select count(*) from supabase_migrations.schema_migrations where version = '20261115150000' and name = 'outside_for_all') = 1 then '예' else '아니오' end
union all select 'no foreign key to table', case when not exists (select 1 from pg_constraint c where c.contype = 'f' and c.confrelid = 'public.app_outside_sentences'::regclass) then '예' else '아니오' end
union all select 'rows without shared copy', (select count(*)
         from public.app_outside_sentences s
         join public.app_outside_posts p on p.id = s.post_id
         left join public.app_outside_id_map m on m.old_id = p.id
         left join public.app_outside_articles a on a.url = p.url
        where not exists (select 1 from public.app_outside_article_sentences n
                           where n.article_id = coalesce(m.article_id, a.id) and n.idx = s.idx and n.text = s.text))::text
union all select 'old rows', (select count(*) from public.app_outside_sentences)::text
union all select 'shared rows', (select count(*) from public.app_outside_article_sentences)::text
union all select 'table MB', (pg_total_relation_size('public.app_outside_sentences'::regclass) / 1048576)::text
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'policies and grants hash', md5(coalesce((select string_agg(policyname || ':' || cmd || ':' || roles::text || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), ',' order by policyname) from pg_policies where schemaname = 'public' and tablename = 'app_outside_sentences'), '') || coalesce((select relacl::text from pg_class where oid = 'public.app_outside_sentences'::regclass), ''));
