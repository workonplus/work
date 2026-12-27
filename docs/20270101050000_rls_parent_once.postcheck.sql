-- SELECT only. 적용 뒤 기대: 모두 예. 되돌린 뒤 기대: migration recorded·new helpers …·policy … 줄은 아니오, 나머지는 예.
select 'migration recorded' as item, case when exists (select 1 from supabase_migrations.schema_migrations where version = '20270101050000' and name = 'rls_parent_once') then '예' else '아니오' end as value
union all select 'new helpers as written', case when (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_my_owner_documents()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '1cbef108656b8008f29b299c443e07af'
         or oid = to_regprocedure('private.app_my_owner_organizations()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '895b5123d7d6fdfe5f4b01a7b8c2f547')) = 2 then '예' else '아니오' end
union all select 'new helpers run by authenticated only', case when coalesce(has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_organizations()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_organizations()'), 'execute')
       and not has_function_privilege('service_role', to_regprocedure('private.app_my_owner_organizations()'), 'execute')
       and has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_documents()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_documents()'), 'execute')
       and not has_function_privilege('service_role', to_regprocedure('private.app_my_owner_documents()'), 'execute'), false) then '예' else '아니오' end
union all select 'old helpers unchanged', case when (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_owner_document(uuid)') and md5(prosrc) = '35dd652ebca8b7a6f9d7ebc9638c9553'
         or oid = to_regprocedure('private.app_is_owner_organization(uuid)') and md5(prosrc) = 'b82c654052ae586c8b0a89a41a916095'
         or oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_news_marked_by_me(uuid)') and md5(prosrc) = '311cac659208c5c10517cf7f56b274e0'
         or oid = to_regprocedure('private.app_news_reader_ok()') and md5(prosrc) = '19a26b311f4a1152c3fa020a48f7d534'
         or oid = to_regprocedure('private.app_news_scrap_reader_ok()') and md5(prosrc) = '5e5c07c75760c06c005127943a93ffad')) = 7 then '예' else '아니오' end
union all select 'RLS on for 11 tables', case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) = 11 then '예' else '아니오' end
union all select 'no other policy on these tables', case when (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) = 17 then '예' else '아니오' end
union all select 'policy '||e.t||' '||e.n, case when exists (select 1 from (select 1) x join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) then '예' else '아니오' end
  from (values
    ('app_document_ai_index','task12a_owner_all','ALL','PERMISSIVE','b902334e06d52c4eb1df1241fecd536d','881ea303f5af8a91ce9050bcc648e2ee'),
    ('app_suborganization_affiliations','task12a_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_assignees','task12a_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_status_items','task12a_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_timeline','task12a_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_updates','task12a_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_weekly_reports','task12a_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_suborganization_dispute_stages','dispute_stage_history_owner_all','ALL','PERMISSIVE','ea0a43f37fe9c2f8111491ec003e53d8','7d0f5d0e4731d604bcf3e414c214b1e2'),
    ('app_news_articles','news_articles_scrap_operator_select','SELECT','PERMISSIVE','ac07ae13538b91cf9f380dc196aefa8c','none'),
    ('app_outside_articles','outside_articles_reader_select','SELECT','PERMISSIVE','b5a6ff4f421e090b9e7e3f0e236d0d09','none'),
    ('app_outside_article_sentences','outside_article_sentences_reader_select','SELECT','PERMISSIVE','b5a6ff4f421e090b9e7e3f0e236d0d09','none'),
    ('app_news_articles','news_articles_reader_select','SELECT','PERMISSIVE','60bcd64327be59f75f9125df2748132a','none')) as e(t, n, c, k, q, w);
