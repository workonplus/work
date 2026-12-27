-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만. policy … 줄은 운영의 지금 정책 식이 저장소가 아는 식과 글자까지 같은지다.
-- 줄마다 묻는 정책이 운영에 더 있는지는 docs/20270101050000_rls_parent_once.inventory.sql로 따로 본다.
-- expect: recent migrations = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270101050000') then '예' else '아니오' end as value
union all select 'new helpers absent', case when not exists (select 1 from pg_proc where pronamespace = 'private'::regnamespace and proname in ('app_my_owner_organizations', 'app_my_owner_documents')) then '예' else '아니오' end
union all select 'old helpers unchanged', case when (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_owner_document(uuid)') and md5(prosrc) = '35dd652ebca8b7a6f9d7ebc9638c9553'
         or oid = to_regprocedure('private.app_is_owner_organization(uuid)') and md5(prosrc) = 'b82c654052ae586c8b0a89a41a916095'
         or oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_news_marked_by_me(uuid)') and md5(prosrc) = '311cac659208c5c10517cf7f56b274e0'
         or oid = to_regprocedure('private.app_news_reader_ok()') and md5(prosrc) = '19a26b311f4a1152c3fa020a48f7d534'
         or oid = to_regprocedure('private.app_news_scrap_reader_ok()') and md5(prosrc) = '5e5c07c75760c06c005127943a93ffad')) = 7 then '예' else '아니오' end
union all select 'parent id is the primary key', case when (select count(*) from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0] where i.indrelid in (to_regclass('public.app_suborganizations'), to_regclass('public.app_documents')) and i.indisprimary and i.indnkeyatts = 1 and a.attname = 'id') = 2 then '예' else '아니오' end
union all select 'RLS on for 11 tables', case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) = 11 then '예' else '아니오' end
union all select 'no other policy on these tables', case when (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) = 17 then '예' else '아니오' end
union all select 'policy '||e.t||' '||e.n, case when exists (select 1 from (select 1) x join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) then '예' else '아니오' end
  from (values
    ('app_document_ai_index','task12a_owner_all','ALL','PERMISSIVE','881ea303f5af8a91ce9050bcc648e2ee','881ea303f5af8a91ce9050bcc648e2ee'),
    ('app_suborganization_affiliations','task12a_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_assignees','task12a_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_status_items','task12a_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_timeline','task12a_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_updates','task12a_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_weekly_reports','task12a_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_dispute_stages','dispute_stage_history_owner_all','ALL','PERMISSIVE','7d0f5d0e4731d604bcf3e414c214b1e2','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_news_articles','news_articles_scrap_operator_select','SELECT','PERMISSIVE','50ef53d0d500ed21eda3de31e4ecea6e','none'),
    ('app_outside_articles','outside_articles_reader_select','SELECT','PERMISSIVE','9822c984d1d51f7250cb35cb0db75e33','none'),
    ('app_outside_article_sentences','outside_article_sentences_reader_select','SELECT','PERMISSIVE','9822c984d1d51f7250cb35cb0db75e33','none'),
    ('app_news_articles','news_articles_reader_select','SELECT','PERMISSIVE','1215284aa19422e97cdd2a37ea547033','none')) as e(t, n, c, k, q, w)
union all select 'recent migrations', (select string_agg(version||':'||name, ' / ' order by version desc) from (select version, name from supabase_migrations.schema_migrations order by version desc limit 3) r);
