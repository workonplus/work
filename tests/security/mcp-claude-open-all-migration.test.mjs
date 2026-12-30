import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareMigration } from '../../scripts/ops/db-migration-plan.mjs';
import { WRITE_TOOLS, TOOLS } from '../../supabase/functions/mcp-read/core.mjs';

// MCX 열기(20261212130000_mcp_claude_open_all, 사용자 결정 2026-12-12 "모든 곳 / 다 열어", 설계 docs/design/mcp-claude-write.md 13절).
// 정적으로 지키는 것(W5 바뀐 판): 입구 묶음 도구 = DB 묶음 도구(이름·입력 칸), 기록 표·문지기가 같은 이름을 받음, 쓰는 표는 원장 기록·연결·가족 줄·기록 표뿐
// (수집 원문 표·텔레그램·녹음은 쓰지 않음, 통화는 기존 손고치기 함수로만), 원장은 지우지 않음, 모든 실행권은 authenticated만, 되돌리기는 위임 열쇠 거절,
// 동적 SQL 없음, 요청 전 함수(L1) 허용 목록을 넓히지 않음. 실제 동작·거절은 tests/auth-handoff/mcp-claude-write-db.test.mjs MCX 절(로컬 PostgreSQL).
const version = '20261212130000';
const name = 'mcp_claude_open_all';
const sql = readFileSync(`supabase/migrations/${version}_${name}.sql`, 'utf8');
const code = sql.replace(/--.*$/gm, '');
const rollback = readFileSync(`docs/${version}_${name}.rollback.sql`, 'utf8');
const ext = WRITE_TOOLS.filter((t) => t.ext && !t.cloth); // 옷장 둘은 뒤 migration(20261229090000) — tests/security/mcp-cloth-care.test.mjs
const fnBody = (fn) => { const at = code.indexOf(`function ${fn}(`); return code.slice(at, code.indexOf('\n$$;', at)); };

test('plan: expanded rules accept the file; 22 functions; every grant is to authenticated only; definer only gate and area check', () => {
  for (const mode of ['apply', 'dry-run']) {
    const plan = prepareMigration({ mode, version, runId: '1', root: process.cwd() + '/' });
    assert.equal(plan.rules, 'expanded');
    assert.equal(plan.functions.length, 22);
  }
  for (const g of [...code.matchAll(/^grant [^;]*;/gim)].map((m) => m[0].replace(/\s+/g, ' '))) assert.match(g, / to authenticated;$/, g);
  assert.doesNotMatch(code, /\bto (anon|public|service_role)\b|create policy|drop policy|disable row level|alter role|db_pre_request|rtw_|app_collab_/i);
  const definers = [...code.matchAll(/create (?:or replace )?function ([a-z_.]+)\([^)]*\)\s*returns[^$]*?security definer/g)].map((m) => m[1]);
  assert.deepEqual(definers.sort(), ['private.app_mcp_w_area_open', 'private.app_mcp_write_gate']);
  assert.doesNotMatch(code, /\bexecute\s+(format|'|v_|p_)/i); // 동적 SQL 없음
});

test('edge ext tools = db ext tools: names, argument keys, log check and gate list', () => {
  assert.deepEqual(ext.map((t) => t.dbName).sort(), ['web2_call_edit', 'web2_family_line_set', 'web2_ledger_add', 'web2_ledger_supersede']);
  const list = /array\[([^\]]*)\]::text\[\]/.exec(fnBody('private.app_mcp_write_ext_tools'))[1].match(/'([a-z0-9_]+)'/g).map((s) => s.slice(1, -1)).sort();
  assert.deepEqual(list, ext.map((t) => t.dbName).sort());
  const fnOf = { web2_ledger_add: 'private.app_mcp_w_ledger_add', web2_ledger_supersede: 'private.app_mcp_w_ledger_supersede', web2_call_edit: 'private.app_mcp_w_call_edit', web2_family_line_set: 'private.app_mcp_w_family_line_set' };
  for (const t of ext) {
    const body = fnBody(fnOf[t.dbName]);
    const keys = /app_mcp_w_keys\(p_args, array\[([^\]]*)\]/.exec(body)[1].match(/'([a-z_]+)'/g).map((s) => s.slice(1, -1)).sort();
    assert.deepEqual(keys, Object.keys(t.inputSchema.properties).sort(), t.name);
    // 칸 검사 → 문지기가 맨 앞(값 읽기 전).
    assert.match(body, /perform private\.app_mcp_w_keys\([^;]*;\s*v_ws := private\.app_mcp_write_gate\('web2_[a-z_]+'\);/, t.name);
    assert.match(body, /security invoker\s+set search_path = ''/, t.name);
  }
  const record = WRITE_TOOLS.find((t) => t.dbName === 'web2_record_get');
  assert.deepEqual(record.inputSchema.properties.kind.enum, ['note', 'update', 'work', 'org_record', 'business_record', 'ledger', 'call', 'family_line']);
  assert.match(fnBody('public.app_mcp_write'), /when 'web2_record_get' then array\['kind', 'id', 'day', 'page', 'ledger_id'\]/);
  const inList = (text) => [...text.matchAll(/'(web2_[a-z_]+)'/g)].map((m) => m[1]);
  const logCheck = /app_mcp_write_log_tool_check check \(tool in \(([^)]*)\)\)/.exec(code)[1];
  for (const t of WRITE_TOOLS.filter((x) => !x.cloth && !x.report)) assert.ok(inList(logCheck).includes(t.dbName), t.name);
  assert.match(fnBody('private.app_mcp_write_gate'), /p_tool = any \(private\.app_mcp_write_ext_tools\(\)\)/);
  // 원장 ID 모양은 입구·DB가 같다.
  assert.equal(TOOLS.find((t) => t.name === 'ledger_get').inputSchema.properties.ledger_id.pattern, '^[A-Z]{2,6}-\\d{1,6}$');
  assert.match(code, /'\^\[A-Z\]\{2,6\}-\[0-9\]\{1,6\}\$'/);
});

test('scope (W5 바뀐 판): written tables are ledger records and links, family line status, notes (same as before) and the log; never raw collected text', () => {
  const writes = new Set([...code.matchAll(/\b(?:insert into|update|delete from)\s+public\.(app_[a-z_]+)/g)].map((m) => m[1]));
  assert.deepEqual([...writes].sort(), ['app_business_records', 'app_' + 'family' + '_notes', 'app_ledger_links', 'app_ledger_records', 'app_mcp_write_log', 'app_notes', 'app_suborganization_updates']);
  // 수집 원문(통화 소식·통화 개인함·텔레그램·녹음)은 쓰지 않는다. 통화는 사람 값 표에 쓰는 기존 함수(app_call_edit)로만.
  assert.doesNotMatch(code, /(?:insert into|update|delete from)\s+public\.app_(feed_|call_|tg_|meeting)/);
  assert.doesNotMatch(code, /app_tg_|app_feed_summary_edit|app_meeting_recordings|transcript_text/);
  assert.equal([...code.matchAll(/perform public\.app_call_edit\(/g)].length, 2); // 쓰기 1·되돌리기 1
  // 원장은 지우지 않는다: delete 없음, 대체는 validity·superseded_by·supersede_reason만, 되돌리기는 'retired'.
  assert.doesNotMatch(code, /delete from public\.app_ledger_/);
  assert.match(fnBody('private.app_mcp_w_ledger_supersede'), /set validity = 'superseded', superseded_by = v_new, supersede_reason = v_reason/);
  assert.match(fnBody('public.app_mcp_write_undo_ext'), /set validity = 'retired'/);
  // 가족 줄은 상태 칸만.
  assert.match(fnBody('private.app_mcp_w_family_line_set'), /set status = v_status,\s*decided_at = case when v_status = 'new' then null else coalesce\(f\.decided_at, pg_catalog\.now\(\)\) end,\s*updated_at = pg_catalog\.clock_timestamp\(\)\s*where/);
  // 통화·가족은 운영자 기능(서버 허용 표)·영역 스위치·앱 잠금을 DB가 본다.
  const area = fnBody('private.app_mcp_w_area_open');
  assert.match(area, /private\.app_workspace_has_feature\(m\.workspace_id, p_area\)/);
  assert.match(area, /private\.app_mcp_locked_areas\(\)/);
  for (const fn of ['private.app_mcp_w_call_edit', 'private.app_mcp_w_family_line_set']) assert.match(fnBody(fn), /private\.app_mcp_w_area_open\('(calls|family)'\)/, fn);
  // 잠근 폴더 막기는 그대로, 가족·AI 제외로는 막지 않는다.
  const blocked = fnBody('private.app_mcp_w_note_blocked').split('$$')[1]; // 본문만(서명의 p_ai는 받기만)
  assert.match(blocked, /covered/); assert.match(blocked, /top_names/);
  assert.doesNotMatch(blocked, /p_ai|family/);
  for (const fn of ['public.app_mcp_notes_search', 'public.app_mcp_basket_search', 'public.app_mcp_basket_get']) assert.doesNotMatch(fnBody(fn), /ai_export_allowed/, fn);
});

test('undo is screen only; L1 list untouched; rollback restores 7 and drops 15', () => {
  assert.match(fnBody('public.app_mcp_write_undo_ext'), /client_id', ''\) <> ''/);
  assert.doesNotMatch(code, /app_mcp_pre_request/);
  for (const g of ['mcp-claude-read-guard', 'mcp-claude-read-guard-areas', 'mcp-claude-write-guard', 'mcp-claude-attach-guard', 'mcp-claude-tg-guard'])
    assert.doesNotMatch(readFileSync(`docs/ops/${g}.apply.sql`, 'utf8').replace(/--.*$/gm, ''), /undo_ext|write_ext/, g);
  const rb = rollback.replace(/--.*$/gm, '');
  assert.equal((rb.match(/^drop function (public|private)\.app_mcp_\w+\([^)]*\);/gm) || []).length, 15);
  assert.equal((rb.match(/^create or replace function /gm) || []).length, 7);
  assert.doesNotMatch(rb, /cascade|grant [^;]* to (anon|public)|delete from public\.app_ledger|update public\.app_ledger/i);
  assert.match(rb, /alter table public\.app_mcp_settings alter column area_family set default false;/);
});
