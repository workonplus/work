// Synthetic tables for 20270101050000_rls_parent_once. No production data.
// 정책·함수 글은 저장소 migration에서 계산한 마지막 정의 그대로, 표는 정책이 보는 칸만 가진 가짜 표다.
import {finalPolicies} from '../security/helpers/final-policies.mjs';
import {functionSource, policySQL, migrationsDir} from './rls-owner-rest-fixture.mjs';

export const VERSION = '20270101050000', NAME = 'rls_parent_once';
export const ORG_TABLES = ['app_suborganization_updates', 'app_suborganization_status_items', 'app_suborganization_timeline', 'app_suborganization_affiliations',
  'app_suborganization_assignees', 'app_suborganization_weekly_reports', 'app_suborganization_dispute_stages'];
export const NEWS_TABLES = ['app_news_articles', 'app_outside_articles', 'app_outside_article_sentences'];
export const TARGET_TABLES = [...ORG_TABLES, 'app_document_ai_index', ...NEWS_TABLES];
// 정책을 안 바꾸지만 함께 견주는 표(부모, 그리고 위 표를 들여다보는 본문 표).
export const BESIDE = ['app_documents', 'app_suborganizations', 'app_news_article_bodies', 'app_outside_article_bodies'];
/** 줄마다 부르는 도우미를 USING에서 부르는가(이번에 바꾸는 것들). */
export const perRow = using => /private\.app_is_owner_(?:organization|document)\(|(?<!select )private\.app_news_(?:scrap_)?reader_ok\(\)/.test(using ?? '');
/** 확인 부분만 바꾼 식. 나머지 글자는 그대로. */
export const once = using => using
  .replace(/private\.app_is_owner_organization\((\w+)\)/g, '$1 in (select private.app_my_owner_organizations())')
  .replace(/private\.app_is_owner_document\((\w+)\)/g, '$1 in (select private.app_my_owner_documents())')
  .replace(/private\.app_news_(scrap_)?reader_ok\(\)/g, '(select private.app_news_$1reader_ok())');
export const policiesBefore = () => [...finalPolicies({before: VERSION, dir: migrationsDir}).values()].filter(p => TARGET_TABLES.includes(p.table));
export const targets = () => policiesBefore().filter(p => perRow(p.using));
export const OLD_HELPERS = ['app_is_workspace_owner', 'app_my_owner_workspaces', 'app_is_owner_organization', 'app_is_owner_document', 'app_news_reader_ok', 'app_news_scrap_reader_ok', 'app_news_marked_by_me'];

export const baseSQL = `
create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;
create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations(version,name) values ('20261219060000','rls_owner_once');
create schema auth;create schema private;grant usage on schema auth, private, public to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table auth.users(id uuid primary key, email text);
create table public.app_workspace_signup_allow(email text, kind text);
create table public.app_workspace_members(workspace_id uuid, user_id uuid, role text, primary key(workspace_id, user_id));
create table public.app_operator_features(workspace_id uuid, feature text, primary key(workspace_id, feature));
create table public.app_news_marks(workspace_id uuid, article_id uuid, primary key(workspace_id, article_id));
create table public.app_dispute_stages(id uuid primary key, workspace_id uuid, name text);
create table public.app_suborganizations(id uuid primary key, workspace_id uuid, deleted_at timestamptz, memo text);
create table public.app_documents(id uuid primary key, workspace_id uuid, organization_id uuid, deleted_at timestamptz, memo text);
create table public.app_suborganization_updates(id uuid default gen_random_uuid(), organization_id uuid, deleted_at timestamptz, memo text);
create table public.app_suborganization_status_items(id uuid default gen_random_uuid(), organization_id uuid, deleted_at timestamptz, memo text);
create table public.app_suborganization_timeline(id uuid default gen_random_uuid(), organization_id uuid, deleted_at timestamptz, memo text);
create table public.app_suborganization_affiliations(organization_id uuid, tag_id uuid, memo text);
create table public.app_suborganization_assignees(organization_id uuid, user_id uuid, memo text);
create table public.app_suborganization_weekly_reports(id uuid default gen_random_uuid(), organization_id uuid, memo text);
create table public.app_suborganization_dispute_stages(id uuid default gen_random_uuid(), organization_id uuid, stage_id uuid, stage_name text, memo text);
create table public.app_document_ai_index(document_id uuid unique, workspace_id uuid, memo text);
create table public.app_news_articles(id uuid primary key, origin text, memo text);
create table public.app_news_article_bodies(article_id uuid, memo text);
create table public.app_outside_articles(id uuid primary key, memo text);
create table public.app_outside_article_sentences(article_id uuid, idx integer, memo text);
create table public.app_outside_article_bodies(article_id uuid, memo text);
revoke all on all tables in schema auth from public;`;

/** 표·함수·정책을 이번 일 바로 앞 모양으로 만든다. 표 권한은 일부러 anon·authenticated에게 다 준다(정책만으로 막히는지 보려고). */
export async function build(query) {
  await query(baseSQL);
  await query('set check_function_bodies = off');
  for (const s of functionSource(OLD_HELPERS)) await query(s);
  await query('reset check_function_bodies');
  await query(`revoke all on all functions in schema private from public;
    grant execute on all functions in schema private to authenticated, service_role`);
  for (const t of [...TARGET_TABLES, ...BESIDE]) await query(`alter table public.${t} enable row level security; grant all on public.${t} to anon, authenticated`);
  await query('grant select on public.app_dispute_stages to authenticated');
  for (const p of [...finalPolicies({before: VERSION, dir: migrationsDir}).values()].filter(p => [...TARGET_TABLES, ...BESIDE].includes(p.table) && p.name !== 'slim_full_app_delete')) await query(policySQL(p));
}
