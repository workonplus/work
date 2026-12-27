import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// TRASH-사업기록 ①(20261210300000_project_record_trash_cols, 이슈 #3636): 사업 기록 세 표의 휴지통 행(deleted_at)이 다른 길로 새지 않게 하는 구조 시험.
// 세 표: app_business_records(사업 기록 줄) · app_project_progress_updates(진행 기록) · app_project_workstreams(진행상황).
// 숨김 정책(restrictive, 대상 PUBLIC = 모든 역할, TRASH4-fix)은 로그인 사용자 권한으로 읽는 길(화면 REST, SECURITY INVOKER 함수, 사용자 토큰 Edge)을 모두 거른다.
// 정책을 건너뛰는 길은 SECURITY DEFINER 함수(또는 보기)와 서버 키(service_role) Edge뿐이다. 이 시험은 그 목록을 저장소 원문에서 고정한다.
// 새 읽기 길이 생기면 여기서 실패하므로, 그때 거르기를 넣고 목록(과 migration 사전 확인 목록)을 고친다.
const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const TABLE_RX = /app_(business_records|project_progress_updates|project_workstreams)(?![a-z0-9_])/;
const STEM = '20261210300000_project_record_trash_cols';
const MIGRATION = `supabase/migrations/${STEM}.sql`;

function latestFunctions() {
  const dir = new URL('supabase/migrations/', root);
  const files = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();
  const latest = new Map();
  const head = /create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(/gi;
  for (const file of files) {
    const sql = readFileSync(new URL(file, dir), 'utf8');
    for (const m of sql.matchAll(head)) {
      let name = m[1].toLowerCase();
      if (!name.includes('.')) name = `public.${name}`;
      const rest = sql.slice(m.index);
      const tag = rest.match(/\sas\s+(\$[\w]*\$)/i);
      if (!tag) continue;
      const start = tag.index + tag[0].length;
      latest.set(name, { file, header: rest.slice(0, tag.index), body: rest.slice(start, rest.indexOf(tag[1], start)) });
    }
    for (const m of sql.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?([\w.]+)/gi)) {
      let name = m[1].toLowerCase();
      if (!name.includes('.')) name = `public.${name}`;
      latest.delete(name);
    }
  }
  return latest;
}

// 이름 → migration 사전 확인에 쓰는 서명.
// DAY-타임라인 ①(20261216210000_day_lines, 요청 #4520): 휴지통 migration 뒤에 생긴 INVOKER 읽기 함수. 숨김 정책이 거르고,
// 함수도 사업 기록에 deleted_at is null을 직접 건다(아래 검사). 앞 migration의 사전·사후 확인 목록과는 따로 둔다.
// 요청 #4954(20261223090000_ledger_auto_unseen): 안 본 글의 id만 주는 읽기 함수도 같은 규칙.
const LATER_READERS = ['public.app_day_lines', 'public.app_auto_ledger_unseen'];
// TGBOT(20261226000000_tg_bot_db·20261226010000_tgb_alerts): 텔레그램 봇 도구 셋도 INVOKER라 숨김 정책이 거르고, 함수도 휴지통 밖 조건을 직접 건다.
// 최근 쓴 조직·사업(이름만), 회의 준비(앞 300자), 되돌리기(이 연결이 방금 만든 것만 휴지통으로).
const BOT_READERS = ['private.app_mcp_w_tgb_meeting_brief', 'private.app_mcp_w_tgb_recent_targets', 'private.app_mcp_w_tgb_undo'];
const KNOWN_READERS = {
  'private.app_business_records_guard': 'private.app_business_records_guard()',
  'private.app_record_overlap_guard': 'private.app_record_overlap_guard()',
  'private.app_report_line_marks_guard': 'private.app_report_line_marks_guard()',
  'public.app_mcp_business_reports': 'public.app_mcp_business_reports(date,date,text)',
  'public.app_mcp_project_status': 'public.app_mcp_project_status(text)',
  'public.app_mcp_write': 'public.app_mcp_write(text,jsonb)',
  'public.app_mcp_write_undo': 'public.app_mcp_write_undo(uuid)',
  'public.app_search_records': 'public.app_search_records(text,text[],integer,integer,text)',
};
// 내용을 내보내지 않는 DEFINER 둘: 참조 검사(참/거짓)와 사업 삭제 때 연결 비우기(휴지통 행도 비워야 맞음).
const ALLOWED_DEFINERS = {
  'private.app_unlink_retained_project_records': 'private.app_unlink_retained_project_records()',
  'private.app_workstream_in_context': 'private.app_workstream_in_context(uuid,uuid,uuid)',
};

// TRASH-사업기록 ②(20261212003000): 휴지통을 다루는 DEFINER 함수 다섯은 일부러 휴지통 행을 읽는다(삭제 가로채기 트리거, 같은 원래 줄 다시 넣기 트리거,
// 휴지통 목록·되살리기·영구 삭제). 세 표를 가리키는 구문마다 휴지통 조건(deleted_at is [not] null)이 있고, 화면이 부르는 셋은 사업영역 작업공간 주인을 확인한다.
// TRASH-30일자동비우기(20261212100000): 예약 전용 private.app_trash_auto_purge도 세 표의 휴지통 행(30일 지난 것)만 지운다 — 어떤 API 역할에도 실행권이 없고 개수만 돌려준다.
const TRASH_DEFINERS = [
  'private.app_trash_auto_purge',
  'private.app_trash_business_record_dup_before_insert',
  'private.app_trash_project_record_before_delete',
  'public.app_trash_list',
  'public.app_trash_purge',
  'public.app_trash_restore',
];

test('세 표를 읽는 DB 함수: INVOKER 13개(숨김 정책이 거른다) + 내용을 내보내지 않는 DEFINER 2개 + 휴지통 DEFINER 6개(주인·휴지통 행만)', () => {
  const readers = [...latestFunctions()].filter(([, f]) => TABLE_RX.test(f.body));
  const definers = readers.filter(([, f]) => /security\s+definer/i.test(f.header)).map(([n]) => n).sort();
  const invokers = readers.filter(([, f]) => !/security\s+definer/i.test(f.header));
  for (const [name, f] of invokers.filter(([n]) => LATER_READERS.includes(n))) assert.match(f.body, /b\.deleted_at is null/, `${name}: 사업 기록에 휴지통 밖 조건`);
  for (const [name, f] of invokers.filter(([n]) => BOT_READERS.includes(n))) assert.match(f.body, /r\.deleted_at is null/, `${name}: 사업 기록에 휴지통 밖 조건`);
  assert.deepEqual(invokers.map(([n]) => n).sort(), [...Object.keys(KNOWN_READERS), ...LATER_READERS, ...BOT_READERS].sort(),
    '세 표를 읽는 함수가 바뀌었다: INVOKER면 이 목록과 migration 사전 확인 목록에 더하고, DEFINER면 deleted_at is null 거르기를 넣는다');
  assert.deepEqual(definers, [...Object.keys(ALLOWED_DEFINERS), ...TRASH_DEFINERS].sort(), '세 표를 읽는 새 DEFINER 함수: deleted_at is null 거르기와 주인 확인을 넣고 목록을 고친다');
  const all = latestFunctions();
  for (const name of TRASH_DEFINERS) {
    const f = all.get(name);
    assert.match(f.header, /set\s+search_path\s*=\s*''/i, name);
    const uses = f.body.split(/;\s*\n/).filter((s) => /public\.app_(business_records|project_progress_updates|project_workstreams)(?![a-z0-9_])/.test(s));
    assert.ok(uses.length, name);
    for (const s of uses) assert.match(s, /deleted_at is (not )?null/, `${name}: 세 표 구문에 휴지통 조건`);
    if (name.startsWith('public.')) {
      const branch = f.body.slice(f.body.indexOf("p_kind = 'project_record'"));
      assert.ok(branch.length < f.body.length, `${name}: project_record 분기`);
      // 목록은 줄마다 s.workspace_id, 되살리기·영구 삭제는 찾은 사업영역의 s.workspace_id를 v_ws에 담아 확인한다.
      assert.match(branch, /private\.app_is_workspace_owner\((s\.workspace_id|v_ws)\)/, `${name}: 사업영역 작업공간 주인 확인`);
      if (!/app_is_workspace_owner\(s\.workspace_id\)/.test(branch)) assert.match(branch, /select '(record|progress|workstream)', s\.workspace_id, s\.deleted_at into v_tab, v_ws, v_odel/, name);
    }
  }
  // 30일 자동 비우기: 개수만 돌려주고, 지우기만 하며, 실행권은 아무 API 역할에도 없다.
  const auto = all.get('private.app_trash_auto_purge');
  assert.match(auto.header, /returns\s+integer/i);
  assert.doesNotMatch(auto.body, /\b(update|insert)\s/i);
  const autoSql = readFileSync(new URL('../../supabase/migrations/' + auto.file, import.meta.url), 'utf8');
  assert.match(autoSql, /revoke all on function private\.app_trash_auto_purge\(\) from public, anon, authenticated, service_role;/);
  assert.doesNotMatch(autoSql, /grant[^;]*app_trash_auto_purge/i);
  // 같은 원래 줄 다시 넣기: 넣는 사람이 그 작업공간 주인일 때만, 휴지통 행만 지운다.
  const dup = all.get('private.app_trash_business_record_dup_before_insert');
  assert.match(dup.header, /returns\s+trigger/i);
  assert.match(dup.body, /new\.source_id is not null and private\.app_is_workspace_owner\(new\.workspace_id\)/);
  assert.match(dup.body, /r\.workspace_id = new\.workspace_id and r\.source_kind = new\.source_kind and r\.source_id = new\.source_id\s+and r\.deleted_at is not null/);
  const latest = latestFunctions();
  assert.match(latest.get('private.app_workstream_in_context').header, /returns\s+boolean/i, '참조 검사는 참/거짓만');
  assert.match(latest.get('private.app_unlink_retained_project_records').header, /returns\s+trigger/i, '연결 비우기는 트리거로만');
});

test('세 표를 읽는 보기(view)를 만들지 않는다', () => {
  const dir = new URL('supabase/migrations/', root);
  for (const file of readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f))) {
    const sql = readFileSync(new URL(file, dir), 'utf8');
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?(?:materialized\s+)?view\s[^;]*;/gi)) assert.doesNotMatch(m[0], TABLE_RX, file);
  }
});

test('migration: 칸 3개·restrictive 숨김 정책 3개만, 사전·사후 확인 목록이 위와 같다', () => {
  const sql = read(MIGRATION);
  const code = sql.replace(/--[^\n]*/g, '');
  for (const t of ['app_business_records', 'app_project_progress_updates', 'app_project_workstreams']) {
    assert.match(sql, new RegExp(`alter table public\\.${t} add column deleted_at timestamptz;`));
    assert.match(sql, new RegExp(`create policy ${t}_trash_hidden on public\\.${t} as restrictive for all to public\\s+using \\(deleted_at is null\\) with check \\(deleted_at is null\\);`));
  }
  assert.doesNotMatch(code, /\bgrant\b|security definer|create (?:or replace )?function|create trigger|\bdrop\b|\bupdate public\.|\bdelete from public\./i);
  for (const file of [MIGRATION, `docs/${STEM}.precheck.sql`, `docs/${STEM}.postcheck.sql`]) {
    const text = read(file);
    for (const sig of [...Object.values(KNOWN_READERS), ...Object.values(ALLOWED_DEFINERS)]) assert.ok(text.includes(`to_regprocedure('${sig}')`), `${file}: ${sig}`);
  }
  for (const k of ['precheck', 'postcheck', 'snapshot', 'rollback']) assert.match(read(`docs/${STEM}.${k}.sql`), /\S/);
  assert.match(read(`docs/${STEM}.summary.md`), /^무엇이 바뀌나:[\s\S]*잘못되면:[\s\S]*되돌리는 법:/);
});

// Edge: 세 표를 읽는 파일과 그 열쇠. 서버 키(service_role) 읽기는 deleted_at=is.null을 직접 보낸다.
const EDGE_READERS = {
  'supabase/functions/ai-assist/handler.ts': 'user',
  'supabase/functions/ai-assist/ledger-auto.ts': 'comment',
  'supabase/functions/drive-summary/core.mjs': 'service',
  'supabase/functions/record-backup/model.mjs': 'user',
};
function walk(dir, out = []) {
  for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    const p = `${dir}${e.name}`;
    if (e.isDirectory()) walk(`${p}/`, out);
    else if (/\.(ts|mjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('세 표를 읽는 Edge 파일은 정해진 4개뿐이다', () => {
  const found = walk('supabase/functions/').filter((p) => TABLE_RX.test(read(p))).sort();
  assert.deepEqual(found, Object.keys(EDGE_READERS).sort(), '서버 키로 읽으면 deleted_at=is.null을 넣고, 사용자 토큰이면 그대로 두고 이 목록을 고친다');
  // ledger-auto.ts는 표 이름을 설명 주석에만 쓴다(읽기는 handler.ts가 사용자 토큰으로).
  const code = read('supabase/functions/ai-assist/ledger-auto.ts').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(code, TABLE_RX);
});

test('drive-summary(서버 키): 진행상황·진행 기록 읽기에 deleted_at=is.null과 사업 휴지통 거르기가 함께 있다', () => {
  const core = read('supabase/functions/drive-summary/core.mjs');
  for (const t of ['app_project_workstreams', 'app_project_progress_updates']) {
    const reads = core.match(new RegExp(`dbRows\\('${t}',[^\\n]*`, 'g')) || [];
    assert.equal(reads.length, 1, t);
    assert.match(reads[0], /deleted_at: 'is\.null'/, t);
    assert.match(reads[0], /projectScope/, t);
  }
  assert.match(core, /'project\.deleted_at': 'is\.null'/);
});

test('ai-assist·record-backup: 세 표는 사용자 토큰으로만 읽는다(숨김 정책이 거른다)', () => {
  assert.doesNotMatch(read('supabase/functions/ai-assist/handler.ts'), /SERVICE_ROLE/i);
  assert.doesNotMatch(read('supabase/functions/ai-assist/index.ts'), /SERVICE_ROLE/i);
  assert.doesNotMatch(read('supabase/functions/record-backup/handler.ts'), /SERVICE_ROLE/i);
});
