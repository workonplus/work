import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { prepareMigration, toDryRun } from '../../scripts/ops/db-migration-plan.mjs';

// MCP-Claude읽기 M-3(20261120090000_mcp_claude_read, docs/design/mcp-claude-read.md 7절).
// 새 표 2개·문지기·읽기 함수 7개는 승인형 workflow 확장 규칙을 통과하고, 권한은 authenticated만,
// 읽기 함수는 입구(mcp-read)의 도구와 이름·인자가 같다. 실제 동작·거절은 tests/auth-handoff/mcp-claude-read-db.test.mjs(로컬 PostgreSQL).
const version = '20261120090000';
const name = 'mcp_claude_read';
const sql = readFileSync(`supabase/migrations/${version}_${name}.sql`, 'utf8');
const code = sql.replace(/--.*$/gm, '');
// 입구 도구 → DB 함수 인자(입구 core.mjs rpcArguments: 입력 칸 앞에 p_).
const TOOLS = {
  web2_org_status: ['app_mcp_org_status', ['organization']],
  web2_business_reports: ['app_mcp_business_reports', ['from', 'to', 'project']],
  web2_project_status: ['app_mcp_project_status', ['project']],
  ledger_search: ['app_mcp_ledger_search', ['query', 'organization', 'topic', 'from', 'to', 'limit']],
  ledger_get: ['app_mcp_ledger_get', ['ledger_id']],
  web2_notes_search: ['app_mcp_notes_search', ['query', 'folder', 'limit']],
  google_where: ['app_mcp_google_where', []],
};
const params = fn => {
  const m = new RegExp(`create function public\\.${fn}\\(([^)]*)\\)`).exec(code);
  assert.ok(m, fn);
  return m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => s.split(/\s+/)[0]);
};

test('mcp claude read approval files pass the expanded rules and dry-run transformation', () => {
  for (const mode of ['apply', 'dry-run']) {
    const plan = prepareMigration({ mode, version, runId: '12345', root: process.cwd() });
    assert.equal(plan.name, name);
    assert.equal(plan.rules, 'expanded');
    assert.equal(plan.flow, 'full');
    assert.equal(plan.functions.length, 12);
    assert.deepEqual(plan.review.definer.sort(), ['private.app_mcp_gate', 'private.app_mcp_gate_done', 'private.app_mcp_note_locks']);
    assert.equal(plan.summaryLines.length, 3);
  }
  assert.match(toDryRun(sql), /rollback;\s*$/);
});

test('read functions match the mcp-read tools by name and arguments', () => {
  for (const [tool, [fn, args]] of Object.entries(TOOLS)) {
    assert.deepEqual(params(fn), args.map(a => `p_${a}`), tool);
    assert.match(code, new RegExp(`private\\.app_mcp_gate\\('${tool}'\\)`), tool);
  }
  assert.equal((code.match(/^create function public\./gm) || []).length, 7);
  // 문지기·기록 표가 받는 도구 이름도 같은 7개.
  for (const tool of Object.keys(TOOLS)) assert.ok((code.match(new RegExp(`'${tool}'`, 'g')) || []).length >= 3, tool);
  // 입구 코드가 main에 들어온 뒤에는 그 도구 정의와 직접 대조한다.
  const core = 'supabase/functions/mcp-read/core.mjs';
  if (existsSync(core)) {
    const text = readFileSync(core, 'utf8');
    for (const [tool, [fn, args]] of Object.entries(TOOLS)) {
      // DB·호출 기록 이름은 옛 이름(dbName) 그대로, Claude에 보이는 이름은 접두사 없음(MCPNAME). 원장 도구는 처음부터 접두사 없음.
      assert.match(text, new RegExp(`(?:name|dbName): '${tool}', rpc: '${fn}'`), tool);
      for (const a of args) assert.match(text, new RegExp(`\\b${a}(:| *[,}])`), `${tool}.${a}`);
    }
  }
});

test('grants: authenticated only; tables RLS on with owner policies; no anon, PUBLIC or service_role', () => {
  const grants = [...code.matchAll(/^grant [^;]*;/gim)].map(m => m[0].replace(/\s+/g, ' '));
  assert.equal(grants.length, 15);
  for (const g of grants) assert.match(g, / to authenticated;$/, g);
  assert.doesNotMatch(code, /\bto (anon|public|service_role)\b|with grant option/i);
  for (const t of ['app_mcp_settings', 'app_mcp_read_log']) {
    assert.match(code, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(code, new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated, service_role;`));
  }
  assert.match(code, /grant update \(enabled, revoked_before, updated_at\) on table public\.app_mcp_settings to authenticated;/);
  assert.doesNotMatch(code, /grant (insert|delete|all)[^;]*app_mcp_/i);
  for (const m of code.matchAll(/create function (public|private)\.(app_mcp_\w+)\(/g)) {
    const at = m.index, body = code.slice(at, code.indexOf('\n$$;', at));
    const definer = /security definer/.test(body);
    assert.equal(definer, ['app_mcp_gate', 'app_mcp_gate_done', 'app_mcp_note_locks'].includes(m[2]), m[2]);
    assert.match(body, /set search_path = ''/, m[2]);
    if (m[1] === 'public') assert.match(body, /security invoker/, m[2]);
    assert.match(code, new RegExp(`revoke all on function ${m[1]}\\.${m[2]}\\([^)]*\\) from public, anon, service_role;`), m[2]);
  }
  // 설정 행(허용 클라이언트)은 공개 저장소에 넣지 않는다.
  assert.doesNotMatch(code, /insert into public\.app_mcp_settings/);
});

test('excluded forever: no function names diary, basket, work journal, call, transcript, telegram, outside, family or other product data', () => {
  const fam = 'app_' + 'family';
  assert.doesNotMatch(code, new RegExp(`app_call_|app_tg_|app_feed_|app_outside_|app_meeting|transcript_text|${fam}|rtw_|year_summary|decision_reason|counterparty|drive_file_id|locator`, 'i'));
  assert.equal((code.match(/from public\.app_notes\b/g) || []).length, 1);
  assert.match(code, /n\.kind = 'note' and n\.deleted_at is null and n\.ai_export_allowed is true/);
  // 원장은 민감도 상한·범위를 함수가 고정한다.
  assert.match(code, /public\.app_ledger_search\(v_q, null, v_org, v_topic, p_from, p_to, 'S2', 'work', false, v_limit\)/);
  for (const m of code.matchAll(/create function (public|private)\.app_mcp_\w+\(([^)]*)\)/g)) assert.doesNotMatch(m[2], /workspace|user/i, m[0]);
  // app_mcp_ 함수는 이 migration과 3판 영역 migration(20261127120000_mcp_claude_read_areas, 설계 15절 — 시험은
  // tests/security/mcp-claude-read-areas-migration.test.mjs)과 쓰기 1판 migration(20261128100000_mcp_claude_write, 설계 docs/design/mcp-claude-write.md —
  // 시험은 tests/security/mcp-claude-write-migration.test.mjs·tests/auth-handoff/mcp-claude-write-db.test.mjs)에서만 만든다.
  const others = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql') && f !== `${version}_${name}.sql`
    && f !== '20261127120000_mcp_claude_read_areas.sql' && f !== '20261128100000_mcp_claude_write.sql'
    // ③ 첨부(20261128120000_mcp_claude_attach, 설계 11절 — 시험은 tests/security/mcp-claude-attach-migration.test.mjs·DB 시험 ③ 절).
    && f !== '20261128120000_mcp_claude_attach.sql'
    // TG-수집함찾기 ②(20261201153000_tg_archive, 설계 docs/design/telegram-archive-search.md — 시험은 tests/auth-handoff/tg-archive-db.test.mjs).
    && f !== '20261201153000_tg_archive.sql'
    // TRASH-조직기록 ②(20261208200000_org_record_trash_db): 쓰기 되돌리기(app_mcp_write_undo)를 같은 서명·같은 권한으로 바꿔 조직 기록 '만들기' 되돌리기를 휴지통으로
    // (시험은 tests/auth-handoff/org-record-trash-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261208200000_org_record_trash_db.sql'
    // LEDGER 1단계(20261218110100_ledger_commitment_fns, 설계 docs/design/ledger-commitment-auto.md 8절): 원장 고치기 도우미(private.app_mcp_w_ledger_supersede)를
    // 같은 서명·같은 권한으로 다시 만들어 근거 줄을 새 기록으로 옮긴다(시험은 tests/auth-handoff/ledger-commitment-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261218110100_ledger_commitment_fns.sql'
    // MCL1(20261210150000_mcp_note_body_100k): 쓰기 함수(app_mcp_write)를 같은 서명·같은 권한으로 다시 만들어 노트 본문 상한만 10만 자로
    // (시험은 tests/auth-handoff/mcp-claude-write-db.test.mjs MCL1 절·tests/security/mcp-note-body-limit.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261210150000_mcp_note_body_100k.sql'
    // IMG1(20261210180000_mcp_record_get_attachments): 같은 쓰기 함수를 같은 서명·같은 권한으로 다시 만들어 web2_record_get에 첨부 목록(이름·종류·Drive ID)만 더함
    // (시험은 tests/auth-handoff/mcp-claude-write-db.test.mjs IMG1 절). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261210180000_mcp_record_get_attachments.sql'
    // TRASH-사업기록 ②(20261212003000_project_record_trash_db): 같은 되돌리기 함수를 같은 서명·같은 권한으로 바꿔 사업 기록 줄 '만들기' 되돌리기를 휴지통으로
    // (시험은 tests/auth-handoff/project-record-trash-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261212003000_project_record_trash_db.sql'
    // MCX 열기(20261212130000_mcp_claude_open_all, 사용자 결정 2026-12-12 "모든 곳 / 다 열어"): 이 1판의 '영영 빼기'(가족·AI 제외·원장 S2 가림)를 풀고 원장·통화·가족 줄 쓰기를 더함
    // (시험은 tests/security/mcp-claude-open-all-migration.test.mjs·tests/auth-handoff/mcp-claude-write-db.test.mjs MCX 절). 이 시험은 1판 파일 원문만 본다.
    && f !== '20261212130000_mcp_claude_open_all.sql'
    // MCX 가림풀기(20261212180000_mcp_tg_unmask_family_on, 사용자 결정 2026-12-12 17:04 "풀어 / 켜 그냥"): 텔레그램 가림 도우미를 같은 서명·같은 권한으로
    // '받은 글 그대로'로 다시 만들고 가족 기능 작업공간의 기존 설정 행 가족 방 스위치를 켬(시험은 tests/auth-handoff/tg-archive-db.test.mjs MCX unmask 절). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261212180000_mcp_tg_unmask_family_on.sql'
    // WORKNOTE PR-5(20261214150000_mcp_note_folder_id, 요청 #4393): 같은 쓰기 함수를 같은 서명·같은 권한으로 다시 만들어 노트 폴더를 id로도 받고
    // 노트 읽기에 folder_id만 더함(시험은 tests/security/mcp-note-folder-id-migration.test.mjs·tests/auth-handoff/mcp-claude-write-db.test.mjs WN-5 절). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261214150000_mcp_note_folder_id.sql'
    // 이용자 기능 줄이기 PR 6(20261227070000_slim_users_write_gate, 이슈 #5071): 읽기 문지기(app_mcp_gate)를 같은 서명·같은 권한으로 다시 만들어
    // 전체 기능(full_app) 작업공간 확인 한 묶음만 더함(시험은 tests/security/slim-rls.test.mjs·tests/auth-handoff/slim-write-gate-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261227070000_slim_users_write_gate.sql'
    // 봇 지난 약속 단추 열기(20261226060000_tgb_commitment_close_open — 봇 쓰기 도구 함수만 다시 만듦, 시험은 그 migration의 DB 시험).
    && f !== '20261226060000_tgb_commitment_close_open.sql'
    // 봇 습관 답의 걷기(20270131001000_tg_bot_habit_steps): 봇 습관 읽기(app_mcp_w_tgb_habits_week)를 같은 서명·같은 권한으로 다시 만들어 기록 줄 종류에 steps만 더함
    // (시험은 tests/auth-handoff/tg-bot-life-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270131001000_tg_bot_habit_steps.sql'
    // MCP 저장한 글 읽기(20261228100000_mcp_reading_read, 요청 #4994, 설계 18절): 저장한 글 읽기 함수 2개(app_mcp_reading_list·app_mcp_reading_get)와 영역 칸
    // (시험은 tests/security/mcp-reading-read-migration.test.mjs·tests/auth-handoff/mcp-reading-read-db.test.mjs).
    && f !== '20261228100000_mcp_reading_read.sql'
    // AGREEMENT ④(20261228110000_agreement_mcp_read, 설계 docs/design/agreement-library.md 6절 — 시험은 tests/security/agreement-mcp-read-migration.test.mjs·tests/auth-handoff/agreement-mcp-read-db.test.mjs).
    && f !== '20261228110000_agreement_mcp_read.sql'
    // TGSEND PR2(20261215030000_tg_send_db, 요청 #4380, 설계 docs/design/tg-send.md 7절): 묶음 도구 목록·묶음 갈래·도구 목록 함수를 같은 서명·같은 권한으로 다시 만들고
    // 텔레그램 보내기 묶음 도구 셋(app_mcp_w_tg_*)을 더함(시험은 tests/auth-handoff/tg-send-db.test.mjs). 요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20261215030000_tg_send_db.sql'
    // ORGNOW ⑤(20261216090000_org_now_mcp_read, 요청 #4511): 조직 현황 읽기 함수(app_mcp_org_status)를 같은 서명·같은 권한으로 다시 만들어
    // 조직 summary가 내 작업공간 조직의 '지금' 문단을 먼저 읽게 함(시험은 tests/security/org-now-mcp-read-migration.test.mjs·tests/auth-handoff/org-now-mcp-read-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261216090000_org_now_mcp_read.sql'
    // BARGAIN ⑤(20261216220000_bargaining_mcp_read, 요청 #4399, 설계 docs/design/bargaining-cases.md 7절): 교섭 건 읽기 함수 2개·도우미 2개를 새로 만들고
    // 문지기를 같은 서명·같은 권한으로 바꿔 두 도구 이름과 기능 bargaining 확인을 더함(시험은 tests/security/bargaining-mcp-read-migration.test.mjs·tests/auth-handoff/bargaining-mcp-read-db.test.mjs).
    && f !== '20261216220000_bargaining_mcp_read.sql'
    // PHOTOTAG-P1(20261217180000_mcp_clients, 요청 #4521·#4606, 설계 docs/design/photo-tags-muse.md 3절): AI마다 한 줄인 연결 표. 문지기·쓰기 판정·영역 확인·첨부 저장·도구 목록을
    // 같은 서명·같은 권한으로 다시 만들어 연결 줄을 읽게 하고, 동의 화면 카드(app_mcp_client_card)·기록 연결 이름 트리거 함수를 더함(시험은 tests/auth-handoff/mcp-clients-db.test.mjs).
    && f !== '20261217180000_mcp_clients.sql'
    // TGSEND2 PR2(20261217140000_tg_send_2_db, 요청 #4636, 설계 docs/design/tg-send-2.md 8.1절): 묶음 도구 목록·묶음 갈래를 같은 서명·같은 권한으로 다시 만들고
    // 텔레그램 보내기 2단계 묶음 도구 다섯(app_mcp_w_tg_*)을 더함(시험은 tests/auth-handoff/tg-send-2-db.test.mjs). 요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20261217140000_tg_send_2_db.sql'
    // TGSEND2-FILE(20261218190000_tg_send_files_db, 요청 #4636, 설계 docs/design/tg-send-2.md 5절): 초안 도구·보낸 기록 목록(app_mcp_w_tg_send_prepare·app_mcp_w_tg_sends_list)을
    // 같은 서명·같은 권한으로 다시 만들어 첨부 개수·첨부 이름을 더함(시험은 tests/auth-handoff/tg-send-files-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261218190000_tg_send_files_db.sql'
    // TGSEND2 PR7(20261223120000_tg_send_close_old, 요청 #4636, 설계 docs/design/tg-send-2.md 11.1절): 옛 바로 보내기 갈래(app_mcp_w_tg_send)를 같은 서명·같은 권한으로
    // 다시 만들어 늘 거절하게 함(시험은 tests/auth-handoff/tg-send-close-old-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261223120000_tg_send_close_old.sql'
    // TGBOT(설계 docs/design/tg-bot-commands.md 2판 10절, 만들기 약속 docs/design/tg-bot-build.md): 전용 봇 도구(tgb_*)의 몸통 함수(private.app_mcp_w_*)를 만든다.
    // 쓰기는 기존 한 입구(app_mcp_write)로만 들어온다. 시험은 파일마다 tests/auth-handoff 또는 tests의 봇 DB 시험 — 각 PR 글에 적는다.
    && f !== '20261226000000_tg_bot_db.sql'
    && f !== '20261226010000_tgb_alerts.sql'
    && f !== '20261226020000_tg_bot_browse.sql'
    && f !== '20261226030000_tg_bot_reading_add.sql'
    && f !== '20261226040000_tg_bot_life.sql'
    && f !== '20261226050000_tgb_report_add.sql'
    // 일정 전 한 장(20261229080000_tgb_event_sheet, 이슈 #4696, 설계 docs/design/tg-bot-db.md 14절): 봇 읽기 도구 몸통(tgb_meeting_brief)을 같은 서명·같은 권한으로 다시 만들고
    // 원장에서 고르기만 하는 INVOKER 함수 하나(private.app_mcp_tgb_event_sheet)를 더함(시험은 tests/auth-handoff/tg-bot-event-sheet-db.test.mjs). 문지기·입구·요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20261229080000_tgb_event_sheet.sql'
    // 옷장 관리법 ①(20261229090000_cloth_care_mcp, 요청 #4185, 설계 docs/design/mcp-claude-write.md 14절): 쓰기 묶음에 옷 찾기·네 칸 채우기 도구 둘(private.app_mcp_w_clothes*·_cloth_care_set)을 더하고
    // 묶음 이름·갈래·되돌리기를 같은 서명·같은 권한으로 다시 만듦(시험은 tests/auth-handoff/cloth-care-mcp-db.test.mjs). 요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20261229090000_cloth_care_mcp.sql'
    // HAB-등산: 봇의 하루 적기(app_mcp_w_tgb_habit_set)를 같은 서명·같은 권한으로 다시 만들어 등산 줄을 세지 않게 함(시험은 tests/auth-handoff/repeat-hike-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20261229150000_repeat_hike.sql'
    // 앱에서 보낼 글 고치기(20270104000000_tg_send_app_edit, 설계 docs/design/tg-send-2.md 2.7절): 초안 만들기·보낸 글 목록(app_mcp_w_tg_send_prepare·app_mcp_w_tg_sends_list)을 같은 서명·같은 권한으로 다시 만들어
    // 글 검사를 한 곳으로 모으고 '앱에서 고침' 표시를 더함(시험은 tests/auth-handoff/tg-send-app-edit-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270104000000_tg_send_app_edit.sql'
    // AI 연결 하루 상한 풀기(2026-12-28 사용자 결정): 문지기 둘을 같은 서명·같은 권한으로 다시 만들어 하루 셈을 봇 연결에만 둠(시험은 tests/auth-handoff/mcp-no-day-limit-db.test.mjs).
    && f !== '20270104010000_mcp_no_day_limit.sql'
    // 한 줄 더하기 = 그날 일기(20270110001000_mcp_day_line_to_diary, 설계 docs/design/mcp-day-line.md): 쓰기 입구·되돌리기·일기 읽기 둘을 같은 서명·같은 권한으로 다시 만들고
    // INVOKER 도우미 둘(private.app_mcp_w_day_lines·_day_line_add)을 더함(시험은 tests/auth-handoff/mcp-claude-write-db.test.mjs 'day line'). 문지기·요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270110001000_mcp_day_line_to_diary.sql'
    // 한 줄 기록 새로 만드는 길 없애기(20270116000000_no_one_line, 요청 #5412): 쓰기 입구에서 사업 기록 더하기 갈래만 뺀다. INVOKER·authenticated만 그대로.
    && f !== '20270116000000_no_one_line.sql'
    // 사업 보고 올리기(20270117000000_mcp_report_add, 요청 #5413): 쓰기 입구·문지기에 도구 하나, 저장은 봇 보고와 같은 몸통.
    && f !== '20270117000000_mcp_report_add.sql'
    // TGSEND2 상한 조정(20270106001000_tg_find_read_limit, 설계 docs/design/tg-send-2.md 3.6절): 문지기 둘(app_mcp_write_gate·app_mcp_gate)을 같은 서명·같은 권한으로 다시 만들어
    // 텔레그램 받는 사람 찾기·주소록 확인을 읽기 상한으로 셈(시험은 tests/auth-handoff/tg-find-read-limit-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270106001000_tg_find_read_limit.sql'
    // 업무 자료에 바로 올리기(20270110000000_mcp_library_add, 설계 docs/design/mcp-claude-write.md 15절): 확인 함수(private.app_mcp_w_library_add)와 서버 키 전용 저장 함수(public.app_mcp_library_commit)를 더하고
    // 묶음 이름·갈래·되돌리기를 같은 서명·같은 권한으로 다시 만듦(시험은 tests/auth-handoff/mcp-library-add-db.test.mjs). 요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270110000000_mcp_library_add.sql'
    // 식사·식물 사진 기록(20270115000000_mcp_life_add, 설계 16절): 확인 함수·INVOKER 도우미 셋과 서버 키 전용 저장 함수(public.app_mcp_life_commit)를 더하고 묶음 이름·갈래·되돌리기를 같은 서명·같은 권한으로 다시 만듦
    // (시험은 tests/auth-handoff/mcp-life-add-db.test.mjs). 요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270115000000_mcp_life_add.sql'
    // 사진 파일 보내기(20270121000000_mcp_photo_upload, 설계 17절): 표 주기(private.app_mcp_w_photo_upload, 문지기 먼저)·닫힌 도우미 둘·서버 키 전용 넷을 더하고 묶음 이름·갈래를 같은 서명·같은 권한으로 다시 만듦
    // (시험은 tests/auth-handoff/mcp-photo-upload-db.test.mjs). 문지기·요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270121000000_mcp_photo_upload.sql'
    // 안내 글의 앱 이름(20270128000000_brand_name_words, 요청 #5424): 할 일·일정 자리 안내(app_mcp_google_where)와 일기 읽기(app_mcp_day_get)를 같은 서명·같은 권한으로 다시 만들어 이름 글자만 바꿈
    // (시험은 tests/auth-handoff/brand-name-words-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270128000000_brand_name_words.sql'
    // 식사 기록 고치기(20270131006000_mcp_meal_edit, 설계 18절): INVOKER 함수 다섯(private.app_mcp_w_meals_get·_meal_edit·_meal_trash·_meal_add·_meal_item)을 더하고 묶음 이름·갈래·되돌리기를 같은 서명·같은 권한으로 다시 만듦
    // (시험은 tests/auth-handoff/mcp-meal-edit-db.test.mjs). 문지기·요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270131006000_mcp_meal_edit.sql'
    // 노트 서식(20270201000000_mcp_note_format, 설계 20절): 쓰기 입구(app_mcp_write) 하나를 같은 서명·같은 권한으로 다시 만들어 서식 문서를 글자와 함께 받음
    // (시험은 tests/auth-handoff/mcp-note-format-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270201000000_mcp_note_format.sql'
    // 입은 옷 사진 올리기(20270201001000_mcp_outfit_add, 설계 19절): INVOKER 함수 둘(private.app_mcp_w_outfit_same·_outfit_add)을 더하고, 식사·식물 저장·사진 표 함수와 묶음 이름·갈래·되돌리기를 같은 서명·같은 권한으로 다시 만듦
    // (시험은 tests/auth-handoff/mcp-outfit-add-db.test.mjs). 문지기·요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270201001000_mcp_outfit_add.sql'
    // 텔레그램 수집함 도구 내리기(20270202000000_tg_unused_fns_close, 요청 #5420): app_mcp_tg_get의 실행권을 거두기만 함(시험은 tests/auth-handoff/tg-unused-fns-close-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270202000000_tg_unused_fns_close.sql'
    // 형광펜·댓글 읽기·쓰기(20270211000000_mcp_marks, 설계 21절): INVOKER 함수 일곱(private.app_mcp_w_marks_*)을 더하고 묶음 이름·갈래·되돌리기를 같은 서명·같은 권한으로 다시 만듦
    // (시험은 tests/auth-handoff/mcp-marks-db.test.mjs). 문지기·요청 전 함수(L1) 목록은 바꾸지 않는다.
    && f !== '20270211000000_mcp_marks.sql'
    // 공부 글의 형광펜·댓글(20270213000000_mcp_marks_study, 설계 21-1절): 위 일곱 가운데 셋(_target·_get·_edit)을 같은 서명·같은 권한으로 다시 만들어 종류 study를 더함
    // (시험은 tests/auth-handoff/mcp-marks-study-db.test.mjs). 새 app_mcp_ 함수는 만들지 않는다.
    && f !== '20270213000000_mcp_marks_study.sql'
    && /function (public|private)\.app_mcp_/.test(readFileSync(`supabase/migrations/${f}`, 'utf8')));
  assert.deepEqual(others, []);
});

test('L1 pre-request and L2 storage stay in the SQL Editor guard file; rollbacks drop only what they made', () => {
  assert.doesNotMatch(code, /alter role|db_pre_request|storage\.|notify /i);
  const guard = readFileSync('docs/ops/mcp-claude-read-guard.apply.sql', 'utf8').replace(/--.*$/gm, '');
  assert.match(guard, /^begin;/); assert.match(guard, /commit;\s*$/);
  assert.match(guard, /alter role authenticator set pgrst\.db_pre_request = 'public\.app_mcp_pre_request';\s*notify pgrst, 'reload config';/);
  assert.match(guard, /\^\/rpc\/app_mcp_\(org_status\|business_reports\|project_status\|ledger_search\|ledger_get\|notes_search\|google_where\)\$/);
  assert.match(guard, /revoke all on function public\.app_mcp_pre_request\(\) from public;\s*grant execute on function public\.app_mcp_pre_request\(\) to anon, authenticated, service_role;/);
  assert.equal((guard.match(/as restrictive for all to authenticated/g) || []).length, 2);
  assert.doesNotMatch(guard, /as permissive|using \(true\)|disable row level|rtw_/i);
  const guardRollback = readFileSync('docs/ops/mcp-claude-read-guard.rollback.sql', 'utf8').replace(/--.*$/gm, '');
  assert.match(guardRollback, /alter role authenticator reset pgrst\.db_pre_request;\s*notify pgrst, 'reload config';\s*commit;/);
  const rollback = readFileSync(`docs/${version}_${name}.rollback.sql`, 'utf8').replace(/--.*$/gm, '');
  assert.equal((rollback.match(/^drop table public\.app_mcp_\w+;/gm) || []).length, 2);
  assert.equal((rollback.match(/^drop function (public|private)\.app_mcp_\w+\([^)]*\);/gm) || []).length, 12);
  assert.doesNotMatch(rollback, /cascade|grant |app_ledger_search|app_lock_note|app_is_workspace_owner\(/i);
});
