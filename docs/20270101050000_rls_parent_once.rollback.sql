begin;
-- 20270101050000_rls_parent_once 되돌리기(SQL Editor 새 창에서 통째로). 정책 12개를 원래 식으로 되살리고 새 함수 둘을 지운다. 기존 함수·자료·표·권한은 건드리지 않는다.
-- 뒤에 만든 다른 정책이 새 함수를 쓰고 있으면 함수 지우기에서 멈추고 전부 취소된다(그 정책부터 되돌린다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270101050000' and name = 'rls_parent_once') <> 1
     or (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_owner_document(uuid)') and md5(prosrc) = '35dd652ebca8b7a6f9d7ebc9638c9553'
         or oid = to_regprocedure('private.app_is_owner_organization(uuid)') and md5(prosrc) = 'b82c654052ae586c8b0a89a41a916095'
         or oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_news_marked_by_me(uuid)') and md5(prosrc) = '311cac659208c5c10517cf7f56b274e0'
         or oid = to_regprocedure('private.app_news_reader_ok()') and md5(prosrc) = '19a26b311f4a1152c3fa020a48f7d534'
         or oid = to_regprocedure('private.app_news_scrap_reader_ok()') and md5(prosrc) = '5e5c07c75760c06c005127943a93ffad')) <> 7
     or (select count(*) from (values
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
         ('app_news_articles','news_articles_reader_select','SELECT','PERMISSIVE','60bcd64327be59f75f9125df2748132a','none')) as e(t, n, c, k, q, w)
       join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) <> 12 then
    raise exception 'RLS_PARENT_ONCE_ROLLBACK_BLOCKED; stop';
  end if;
end
$$;

drop policy task12a_owner_all on public.app_document_ai_index;
create policy task12a_owner_all on public.app_document_ai_index for all to authenticated
  using (private.app_is_owner_document(document_id))
  with check (private.app_is_owner_document(document_id));
drop policy task12a_owner_all on public.app_suborganization_affiliations;
create policy task12a_owner_all on public.app_suborganization_affiliations for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_assignees;
create policy task12a_owner_all on public.app_suborganization_assignees for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_status_items;
create policy task12a_owner_all on public.app_suborganization_status_items for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_timeline;
create policy task12a_owner_all on public.app_suborganization_timeline for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_updates;
create policy task12a_owner_all on public.app_suborganization_updates for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_weekly_reports;
create policy task12a_owner_all on public.app_suborganization_weekly_reports for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy dispute_stage_history_owner_all on public.app_suborganization_dispute_stages;
create policy dispute_stage_history_owner_all on public.app_suborganization_dispute_stages for all to authenticated
  using (private.app_is_owner_organization(organization_id))
  with check (private.app_is_owner_organization(organization_id));
drop policy news_articles_scrap_operator_select on public.app_news_articles;
create policy news_articles_scrap_operator_select on public.app_news_articles for select to authenticated
  using (origin = 'tg_scrap' and private.app_news_scrap_reader_ok());
drop policy outside_articles_reader_select on public.app_outside_articles;
create policy outside_articles_reader_select on public.app_outside_articles for select to authenticated
  using (private.app_news_reader_ok());
drop policy outside_article_sentences_reader_select on public.app_outside_article_sentences;
create policy outside_article_sentences_reader_select on public.app_outside_article_sentences for select to authenticated
  using (private.app_news_reader_ok());
drop policy news_articles_reader_select on public.app_news_articles;
create policy news_articles_reader_select on public.app_news_articles for select to authenticated
  using ((origin <> 'tg_scrap' and origin <> 'user' and private.app_news_reader_ok()) or (origin = 'user' and private.app_news_reader_ok() and private.app_news_marked_by_me(id)));

drop function private.app_my_owner_organizations();
drop function private.app_my_owner_documents();

do $$
begin
  if exists (select 1 from pg_proc where pronamespace = 'private'::regnamespace and proname in ('app_my_owner_organizations', 'app_my_owner_documents'))
     or (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) <> 17
     or (select count(*) from (values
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
       join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) <> 12 then
    raise exception 'RLS_PARENT_ONCE_ROLLBACK_CHECK_FAILED; stop';
  end if;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20270101050000' and name = 'rls_parent_once';
commit;
