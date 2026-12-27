// Synthetic tables for the owner/feature policies left after 20261219060000 (20261220070000·20261220070100). No production data.
// 정책 글은 저장소 migration에서 계산한 마지막 정의 그대로, 표는 정책이 보는 칸만 가진 가짜 표다.
import {readFileSync, readdirSync} from 'node:fs';
import {finalPolicies, asksEveryRow, statements, NOT_IN_PRODUCTION} from '../security/helpers/final-policies.mjs';

export const migrationsDir = new URL('../../supabase/migrations', import.meta.url).pathname;
export const BEFORE = '20261220070000';
/** 이번 일 앞의 마지막 정의 가운데 줄마다 묻는 정책이 있는 표와, 그 표의 정책 전부. */
export function scope() {
  const all = [...finalPolicies({before: BEFORE, dir: migrationsDir}).values()].filter(p => !NOT_IN_PRODUCTION.has(p.table));
  const tables = [...new Set(all.filter(p => asksEveryRow(p.using)).map(p => p.table))].sort();
  return {tables, policies: all.filter(p => tables.includes(p.table))};
}
// 운영 함수 원문(마지막 정의). SQL 함수 본문이 보는 다른 칸은 만들 때 검사하지 않는다(check_function_bodies off).
export function functionSource(names) {
  const last = new Map();
  for (const f of readdirSync(migrationsDir).filter(f => f.endsWith('.sql') && f.slice(0, 14) < BEFORE).sort()) {
    const sql = readFileSync(`${migrationsDir}/${f}`, 'utf8');
    if (!names.some(n => sql.includes(n))) continue;
    for (const s of statements(sql)) { const m = s.match(/^create (?:or replace )?function private\.(\w+)\s*\(/i); if (m && names.includes(m[1])) last.set(m[1], s.replace(/^create (?:or replace )?function/i, 'create or replace function')); }
  }
  return names.map(n => { if (!last.has(n)) throw new Error('함수 없음 ' + n); return last.get(n); });
}
const type = c => /^(id|.*_id|from_note|to_note|parent_note)$/.test(c) ? 'uuid' : /_at$/.test(c) ? 'timestamptz' : c === 'is_default' ? 'boolean' : 'text';
// 정책이 보는 칸 가운데 id·workspace_id 밖.
const COLUMNS = Object.fromEntries(`
app_bargaining_case_files:document_id
app_bargaining_cases:organization_id folder_id
app_blog_boards:blog_id
app_blog_posts:note_id board_id page_id
app_business_records:deleted_at
app_dispute_stages:is_default
app_documents:organization_id deleted_at
app_feed_days:source
app_feed_items:source
app_journal_memorable:source
app_journal_memorable_picks:memorable_id
app_ledger_audit:event import_id
app_ledger_imports:status
app_ledger_links:target_project_id target_meeting_id
app_ledger_organizations:suborganization_id updated_at created_at import_id
app_ledger_records:updated_at created_at import_id
app_ledger_sources:updated_at created_at import_id
app_ledger_topics:project_id updated_at created_at import_id
app_library_classify_attempts:document_id
app_library_folder_items:document_id folder_id
app_library_folders:project_id deleted_at deleted_root_id
app_library_move_log:document_id to_folder_id from_folder_id
app_library_tidy_attempts:document_id
app_library_tidy_backups:document_id
app_meetings:deleted_at business_area_id
app_memos:target_type target_id
app_news_marks:article_id
app_news_now_signals:article_id
app_news_reads:article_id
app_note_board_links:from_note to_note
app_note_board_texts:parent_note
app_note_comments:note_id
app_note_related_hidden:note_id target_kind target_id
app_note_share_pages:note_id page_id
app_notes:deleted_at kind
app_outside_article_marks:article_id
app_outside_now_signals:article_id
app_outside_reads:article_id
app_reading_items:business_area_id deleted_at
app_project_workstreams:project_id
app_record_links:project_id organization_id meeting_id document_id note_id source_meeting_id bundle_id status
app_repeat_checks:track_id
app_repeat_entries:track_id
app_repeat_tracks:deleted_at
app_share_page_html:page_id
app_share_page_links:page_id token_hash
app_share_page_media:page_id
app_share_page_slugs:token_hash
app_share_pages:project_id deleted_at
app_spaces:owner_id
app_suborganization_dispute_stages:stage_id organization_id stage_date created_at
app_suborganization_updates:organization_id
app_suborganizations:deleted_at
app_tasks:project_id workstream_id assignee_id source_type source_id
app_todo_candidates:project_id organization_id source_kind
app_todo_feedback:candidate_id
app_waiting_items:origin
app_weekly_org_summaries:organization_id
app_workspace_members:user_id role`.trim().split('\n').map(l => l.split(':')));
// 정책이 들여다보기만 하는(이번에 정책을 안 바꾸는) 표.
export const LOOKED_AT = ['app_spaces', 'app_feed_items', 'app_news_articles', 'app_outside_articles', 'app_suborganization_updates', 'app_suborganization_dispute_stages', 'app_project_workstreams', 'app_operator_features'];
export const columnsOf = table => (COLUMNS[table] ?? '').split(' ').filter(Boolean);
export const columnSQL = table => ['id uuid', ...(table === 'app_workspaces' ? [] : ['workspace_id uuid']), ...columnsOf(table).map(c => `${c} ${type(c)}`), ...(table === 'app_operator_features' ? ['feature text'] : []), 'memo text'].join(', ');
export const policySQL = p => `create policy ${p.name} on public.${p.table} as ${p.kind} for ${p.cmd} to ${p.roles}${p.using ? ` using (${p.using})` : ''}${p.check ? ` with check (${p.check})` : ''};`;
