begin;
-- 딸린 표·기사 읽기 빠르게(RLS-주인확인한번 ③): 읽기 조건이 '이 조직·자료가 내 것인가'·'기사를 볼 수 있는 사람인가'를 줄마다 부르던 것을 질의마다 한 번만 확인하게 바꾼다.
--   - 앞 두 일(20261220070000·20261220070100)은 app_is_workspace_owner·app_workspace_has_feature를 바로 부르는 정책만 바꿨다. 이 파일은 그 확인을 다른 함수로 감싸 부르던 표다.
--   - 새 함수 둘(private, 읽기만): 지금 로그인한 사람이 owner인 작업공간의 조직 id들 / 자료 id들. 조건은 app_is_owner_organization·app_is_owner_document와 같다.
--   - 표 11개의 정책 12개: 이름·명령·대상 역할(authenticated)·permissive·WITH CHECK 그대로, USING 안의 확인 부분만 같은 뜻으로 바꾼다.
--       private.app_is_owner_organization(칸) → 칸 in (select private.app_my_owner_organizations())
--       private.app_is_owner_document(칸)     → 칸 in (select private.app_my_owner_documents())
--       private.app_news_reader_ok()          → (select private.app_news_reader_ok())   (app_news_scrap_reader_ok도 같음. 받는 값이 없는 함수라 줄마다 답이 같다)
--   - 뜻이 같은 까닭: 조직·자료의 id는 기본 키라 '그 id의 작업공간이 내 것'과 'id가 내 작업공간 것들의 목록에 있음'이 같다. 빈 칸·없는 id·로그인 없음은 앞뒤 모두 안 보인다.
--   - 부모 표를 정책에서 바로 읽지(exists) 않는다: 부모에는 휴지통 숨김 정책이 있어, 휴지통에 든 조직·자료에 딸린 줄이 안 보이게 바뀐다. 그래서 앞과 같은 DEFINER 함수로 묻는다.
--   - app_news_marked_by_me(id)는 줄마다 답이 달라 그대로 둔다(손으로 담은 기사에서만 부른다). WITH CHECK는 쓰는 줄에서만 확인하므로 안 바꾼다.
-- 안 하는 것: 기존 함수·표·칸·색인·표 권한·RLS 켜짐·자료 변경, anon·PUBLIC 권한, 새 정책, rtw_* 객체.
-- 운영의 지금 정책 식·함수 본문이 아래 해시와 하나라도 다르거나 모르는 정책이 더 있으면 아무것도 바꾸지 않고 멈춘다.
-- 짝: docs/20270101050000_rls_parent_once.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270101050000')
     or exists (select 1 from pg_proc where pronamespace = 'private'::regnamespace and proname in ('app_my_owner_organizations', 'app_my_owner_documents'))
     or (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_owner_document(uuid)') and md5(prosrc) = '35dd652ebca8b7a6f9d7ebc9638c9553'
         or oid = to_regprocedure('private.app_is_owner_organization(uuid)') and md5(prosrc) = 'b82c654052ae586c8b0a89a41a916095'
         or oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_news_marked_by_me(uuid)') and md5(prosrc) = '311cac659208c5c10517cf7f56b274e0'
         or oid = to_regprocedure('private.app_news_reader_ok()') and md5(prosrc) = '19a26b311f4a1152c3fa020a48f7d534'
         or oid = to_regprocedure('private.app_news_scrap_reader_ok()') and md5(prosrc) = '5e5c07c75760c06c005127943a93ffad')) <> 7
     or (select count(*) from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0] where i.indrelid in (to_regclass('public.app_suborganizations'), to_regclass('public.app_documents')) and i.indisprimary and i.indnkeyatts = 1 and a.attname = 'id') <> 2
     or (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) <> 11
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
    raise exception 'RLS_PARENT_ONCE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function private.app_my_owner_organizations()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id
    from public.app_suborganizations o
   where o.workspace_id in (select private.app_my_owner_workspaces())
$$;

create function private.app_my_owner_documents()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
    from public.app_documents d
   where d.workspace_id in (select private.app_my_owner_workspaces())
$$;

-- 정책이 부르므로 authenticated만 실행한다. 답은 늘 부른 사람 자신의 것뿐이다.
revoke all on function private.app_my_owner_organizations() from public, anon, authenticated, service_role;
revoke all on function private.app_my_owner_documents() from public, anon, authenticated, service_role;
grant execute on function private.app_my_owner_organizations() to authenticated;
grant execute on function private.app_my_owner_documents() to authenticated;

drop policy task12a_owner_all on public.app_document_ai_index;
create policy task12a_owner_all on public.app_document_ai_index for all to authenticated
  using (document_id in (select private.app_my_owner_documents()))
  with check (private.app_is_owner_document(document_id));
drop policy task12a_owner_all on public.app_suborganization_affiliations;
create policy task12a_owner_all on public.app_suborganization_affiliations for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_assignees;
create policy task12a_owner_all on public.app_suborganization_assignees for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_status_items;
create policy task12a_owner_all on public.app_suborganization_status_items for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_timeline;
create policy task12a_owner_all on public.app_suborganization_timeline for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_updates;
create policy task12a_owner_all on public.app_suborganization_updates for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy task12a_owner_all on public.app_suborganization_weekly_reports;
create policy task12a_owner_all on public.app_suborganization_weekly_reports for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy dispute_stage_history_owner_all on public.app_suborganization_dispute_stages;
create policy dispute_stage_history_owner_all on public.app_suborganization_dispute_stages for all to authenticated
  using (organization_id in (select private.app_my_owner_organizations()))
  with check (private.app_is_owner_organization(organization_id));
drop policy news_articles_scrap_operator_select on public.app_news_articles;
create policy news_articles_scrap_operator_select on public.app_news_articles for select to authenticated
  using (origin = 'tg_scrap' and (select private.app_news_scrap_reader_ok()));
drop policy outside_articles_reader_select on public.app_outside_articles;
create policy outside_articles_reader_select on public.app_outside_articles for select to authenticated
  using ((select private.app_news_reader_ok()));
drop policy outside_article_sentences_reader_select on public.app_outside_article_sentences;
create policy outside_article_sentences_reader_select on public.app_outside_article_sentences for select to authenticated
  using ((select private.app_news_reader_ok()));
drop policy news_articles_reader_select on public.app_news_articles;
create policy news_articles_reader_select on public.app_news_articles for select to authenticated
  using ((origin <> 'tg_scrap' and origin <> 'user' and (select private.app_news_reader_ok())) or (origin = 'user' and (select private.app_news_reader_ok()) and private.app_news_marked_by_me(id)));

-- 사후 확인(하나라도 다르면 전체 취소)
do $$
begin
  if (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_owner_document(uuid)') and md5(prosrc) = '35dd652ebca8b7a6f9d7ebc9638c9553'
         or oid = to_regprocedure('private.app_is_owner_organization(uuid)') and md5(prosrc) = 'b82c654052ae586c8b0a89a41a916095'
         or oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_news_marked_by_me(uuid)') and md5(prosrc) = '311cac659208c5c10517cf7f56b274e0'
         or oid = to_regprocedure('private.app_news_reader_ok()') and md5(prosrc) = '19a26b311f4a1152c3fa020a48f7d534'
         or oid = to_regprocedure('private.app_news_scrap_reader_ok()') and md5(prosrc) = '5e5c07c75760c06c005127943a93ffad'
         or oid = to_regprocedure('private.app_my_owner_documents()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '1cbef108656b8008f29b299c443e07af'
         or oid = to_regprocedure('private.app_my_owner_organizations()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '895b5123d7d6fdfe5f4b01a7b8c2f547')) <> 9
     or not coalesce(has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_organizations()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_organizations()'), 'execute')
       and not has_function_privilege('service_role', to_regprocedure('private.app_my_owner_organizations()'), 'execute')
       and has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_documents()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_documents()'), 'execute')
       and not has_function_privilege('service_role', to_regprocedure('private.app_my_owner_documents()'), 'execute'), false)
     or (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) <> 11
     or (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_suborganization_updates','app_suborganization_status_items','app_suborganization_timeline','app_suborganization_affiliations','app_suborganization_assignees','app_suborganization_weekly_reports','app_suborganization_dispute_stages','app_document_ai_index','app_news_articles','app_outside_articles','app_outside_article_sentences')) <> 17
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
    raise exception 'RLS_PARENT_ONCE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270101050000', 'rls_parent_once', array['two private read-only helpers (organization ids and document ids of the caller''s own workspaces) and 12 policies on 11 tables recreated with the same name, command, role, kind and WITH CHECK so the owner or reader check in USING runs once per query; no existing function, table, column, table grant, RLS switch or row change']);
commit;
