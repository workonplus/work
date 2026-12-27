import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// TRASH-조직기록 ①(20261208100000_org_record_trash_cols, 이슈 #3636): 조직 기록 세 표의 휴지통 행(deleted_at)이 다른 길로 새지 않게 하는 구조 시험.
// 세 표: app_suborganization_updates(조직 기록) · app_suborganization_status_items(조직 메모) · app_suborganization_timeline(조직 타임라인).
// 숨김 정책(restrictive, authenticated)은 로그인 사용자 권한으로 읽는 길(화면 REST, SECURITY INVOKER 함수, 사용자 토큰 Edge)을 모두 거른다.
// 정책을 건너뛰는 길은 둘뿐이다: SECURITY DEFINER 함수(또는 보기)와 서버 키(service_role) Edge. 이 시험은
//  1) 세 표를 읽는 DB 함수가 모두 INVOKER이고, 그 목록이 migration 사전 확인의 목록과 같음을,
//  2) 세 표를 읽는 Edge 파일의 목록과 각 파일이 어느 열쇠로 읽는지(서버 키면 deleted_at=is.null)를
// 저장소 원문에서 고정한다. 새 읽기 길이 생기면 여기서 실패하므로, 그때 거르기를 넣고 목록을 고친다.
const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const TABLE_RX = /app_suborganization_(updates|status_items|timeline)(?![a-z0-9_])/;
const MIGRATION = 'supabase/migrations/20261208100000_org_record_trash_cols.sql';

// 저장소 migration을 차례로 읽어 함수마다 마지막 정의만 남긴다(운영과 같은 순서).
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
      const end = rest.indexOf(tag[1], start);
      latest.set(name, { file, header: rest.slice(0, tag.index), body: rest.slice(start, end) });
    }
    for (const m of sql.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?([\w.]+)/gi)) {
      let name = m[1].toLowerCase();
      if (!name.includes('.')) name = `public.${name}`;
      latest.delete(name);
    }
  }
  return latest;
}

// DAY-타임라인 ①(20261216210000_day_lines, 요청 #4520): 휴지통 migration 뒤에 생긴 INVOKER 읽기 함수. 숨김 정책이 거르고,
// 함수도 조직 기록에 deleted_at is null을 직접 건다(아래 검사). 앞 migration의 사전 확인 목록(그때 있던 7개)과는 따로 둔다.
// 요청 #4954(20261223090000_ledger_auto_unseen): 안 본 글의 id만 주는 읽기 함수도 같은 규칙.
// NOTE-기록넣기 DB ①(note_embed_read, 요청 #4980): 노트 본문에 넣은 기록을 읽는 INVOKER 둘. 숨김 정책이 거르고, 함수도 조직 기록에 deleted_at is null을 직접 건다(아래 검사).
// LINK-서로잇기 2·3단계(20261229060000_ties_similar·20261229061000_ties_map, 요청 #4325): 비슷한 기록·연결 지도의 제목만 답하는 INVOKER. 같은 규칙.
const LATER_READERS = ['public.app_day_lines', 'public.app_auto_ledger_unseen', 'public.app_embed_pick', 'public.app_embed_read', 'public.app_ties_map', 'public.app_ties_similar'];

// TGBOT(20261226000000_tg_bot_db·20261226010000_tgb_alerts): 텔레그램 봇 도구 셋도 INVOKER라 숨김 정책이 거르고, 함수도 휴지통 밖 조건을 직접 건다.
// 최근 쓴 조직·사업(이름만), 회의 준비(앞 300자), 되돌리기(이 연결이 방금 만든 것만 휴지통으로).
const BOT_READERS = ['private.app_mcp_w_tgb_meeting_brief', 'private.app_mcp_w_tgb_recent_targets', 'private.app_mcp_w_tgb_undo'];

const KNOWN_READERS = [
  'private.app_record_overlap_guard',
  'private.app_report_line_marks_guard',
  'private.app_weekly_org_lines_guard',
  'public.app_mcp_org_status',
  'public.app_mcp_write',
  'public.app_mcp_write_undo',
  'public.app_search_records',
];

// TRASH-조직기록 ②(20261208200000): 휴지통을 다루는 DEFINER 함수 넷은 일부러 휴지통 행을 읽는다(삭제 가로채기 트리거, 휴지통 목록·되살리기·영구 삭제).
// 이 넷은 세 표에서 휴지통 행(deleted_at is not null)만 다루고, 휴지통 함수 셋은 기록이 달린 조직의 작업공간 주인만 통과시킨다.
const TRASH_DEFINERS = [
  'private.app_trash_org_record_before_delete',
  'public.app_trash_list',
  'public.app_trash_purge',
  'public.app_trash_restore',
];

// NTR2 기록 노트 거울(20261210100000): 조직 기록이 바뀔 때 트리거로만 불려(실행권 없음) 그 조직 주인 작업공간의 기록 노트를 맞춘다.
// 아무것도 돌려주지 않고(returns void), 조직 기록을 읽는 구문마다 휴지통 밖 행(deleted_at is null)만 고른다.
const MIRROR_DEFINERS = ['private.app_record_note_org_apply'];
// NTR3 기록 노트 저장(20261210110000): authenticated가 부르는 DEFINER. 노트 행 주인 확인 뒤 그 노트의 조직 기록만 읽고 쓴다.
// 읽거나 고치는 구문마다 휴지통 밖 행(deleted_at is null)과 그 조직(v_org.id)으로 묶고, 돌려주는 값은 개수와 노트 updated_at뿐(기록 내용 없음).
const SAVE_DEFINERS = ['public.app_record_note_save'];
// NTR4 옛 기록 소급(20261210210000): 실행 표 BEFORE INSERT 트리거로만 불리는 DEFINER(실행권 없음). 조직마다 거울 함수(org_apply)를 부를 뿐
// 기록 내용을 돌려주지 않고(그 줄에 건수만), 조직 기록을 읽는 구문마다 휴지통 밖 행(deleted_at is null)만 고른다.
const BACKFILL_DEFINERS = ['private.app_record_note_backfill'];
// TRASH-30일자동비우기(20261212100000): 예약 전용 DEFINER(어떤 API 역할에도 실행권 없음). 세 표에서 휴지통 행(deleted_at is not null)만,
// 30일 지난 것만 지우고 지운 개수 하나만 돌려준다(내용·작업공간 없음). 주인 확인 대신 실행권이 아예 없다(아래 검사).
const AUTO_PURGE_DEFINERS = ['private.app_trash_auto_purge'];
// LINK-서로잇기(20261222233000_record_ties, 요청 #4325): 도우미 둘은 헤더가 INVOKER지만 DEFINER 공개 함수(app_tie_*) 안에서만 돌아 숨김 정책이 닿지 않는다.
// 일부러 휴지통 행을 읽어 '휴지통(줄 숨김)'과 '영구 삭제(글 사본)'를 가른다. 작업공간은 부른 사람이 주인인 것만, 휴지통이면 상태만 답하고 글은 비운다(아래 검사).
const TIE_HELPERS = ['private.app_tie_end', 'private.app_tie_home_trashed'];
// NOTE-기록넣기 DB ①(note_embed_read, 요청 #4980): 넣은 기록이 '휴지통에 있음'인지와 제목만 답하는 DEFINER 도우미(글 없음).
// 조직 기록 표만 읽고, 휴지통 행(기록 또는 그 조직)만, 부른 사람이 주인인 작업공간(auth.uid()로 서버가 정함)만 고른다. 실행은 authenticated만.
const EMBED_TRASH_DEFINERS = ['private.app_embed_hidden'];

test('세 표를 읽는 DB 함수: INVOKER 16개(숨김 정책이 거른다) + 휴지통 DEFINER 4개(주인·휴지통 행만)', () => {
  const readers = [...latestFunctions()].filter(([, f]) => TABLE_RX.test(f.body));
  const definers = readers.filter(([, f]) => /security\s+definer/i.test(f.header));
  const invokers = readers.filter(([n, f]) => !/security\s+definer/i.test(f.header) && !TIE_HELPERS.includes(n));
  for (const name of TIE_HELPERS) {
    const f = new Map(readers).get(name), sql = read(`supabase/migrations/${f.file}`);
    assert.match(sql, new RegExp(`revoke all on function ${name.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated, service_role;`), `${name}: 직접 실행 못 함`);
    assert.doesNotMatch(sql, new RegExp(`grant[^;]*${name.replace('.', '\\.')}`, 'i'), name);
    assert.match(f.body, /o\.workspace_id = (any \(p_ws\)|p_ws)/, `${name}: 부른 사람 작업공간만`);
    assert.match(f.body, /u\.deleted_at is not null or o\.deleted_at is not null/, `${name}: 기록·조직 휴지통을 가림`);
  }
  const tieEnd = new Map(readers).get('private.app_tie_end').body;
  for (const key of ['title', 'quote', 'at']) assert.match(tieEnd, new RegExp(`'${key}', case when not r\\.trashed then`), `휴지통이면 ${key} 비움`);
  const all = latestFunctions();
  for (const [name, guard] of [['public.app_ties_read', /->> 'state' = 'trash' then\s+continue;/], ['public.app_tie_add', /->> 'state' <> 'live'/], ['public.app_tie_move', /->> 'state' <> 'live'/]]) {
    assert.match(all.get(name).body, guard, `${name}: 휴지통 기록을 내보내지도 새로 잇지도 않음`);
    assert.match(all.get(name).body, /v_mine uuid\[\] := array\(select private\.app_my_owner_workspaces\(\)\)/, `${name}: 작업공간은 서버가 정함`);
  }
  assert.deepEqual(invokers.map(([n]) => n).sort(), [...KNOWN_READERS, ...LATER_READERS, ...BOT_READERS].sort(),
    '세 표를 읽는 함수가 바뀌었다: INVOKER면 이 목록과 migration 사전 확인 목록에 더하고, DEFINER면 deleted_at is null 거르기를 넣는다');
  for (const [name, f] of invokers) assert.match(f.header, /security\s+invoker/i, `${name}(${f.file}): INVOKER여야 숨김 정책이 닿는다`);
  for (const [name, f] of invokers.filter(([n]) => LATER_READERS.includes(n) || BOT_READERS.includes(n))) assert.match(f.body, /u\.deleted_at is null/, `${name}: 조직 기록에 휴지통 밖 조건`);
  assert.deepEqual(definers.map(([n]) => n).sort(), [...TRASH_DEFINERS, ...MIRROR_DEFINERS, ...SAVE_DEFINERS, ...BACKFILL_DEFINERS, ...AUTO_PURGE_DEFINERS, ...EMBED_TRASH_DEFINERS].sort(), '세 표를 읽는 새 DEFINER 함수: 휴지통 함수가 아니면 deleted_at is null 거르기와 주인 확인을 넣는다');
  for (const [name, f] of definers.filter(([n]) => MIRROR_DEFINERS.includes(n))) {
    assert.match(f.header, /set\s+search_path\s*=\s*''/i, name);
    assert.match(f.header, /returns\s+void/i, `${name}: 돌려주는 값 없음`);
    const uses = f.body.split(/;\s*\n/).filter((s) => /public\.app_suborganization_updates(?![a-z0-9_])/.test(s));
    assert.ok(uses.length, name);
    for (const s of uses) assert.match(s, /deleted_at is null/, `${name}: 조직 기록 구문에 휴지통 밖 조건`);
    assert.doesNotMatch(f.body, /app_suborganization_(status_items|timeline)(?![a-z0-9_])/, `${name}: 조직 기록 표만 읽는다`);
  }
  for (const [name, f] of definers.filter(([n]) => SAVE_DEFINERS.includes(n))) {
    assert.match(f.header, /set\s+search_path\s*=\s*''/i, name);
    assert.match(f.body, /not private\.app_is_workspace_owner\(n\.workspace_id\)/, `${name}: 노트 주인 확인`);
    const uses = f.body.split(/;\s*\n/).filter((s) => /public\.app_suborganization_updates(?![a-z0-9_])/.test(s) && !/\binsert into public\.app_suborganization_updates\b/i.test(s));
    assert.equal(uses.length, 3, name); // 읽기 1 + 고치기 1 + 휴지통 1(새 기록 넣기는 v_org.id로만)
    assert.match(f.body, /insert into public\.app_suborganization_updates[^;]*select a\.id, v_org\.id,/, `${name}: 새 기록은 그 노트의 조직으로만`);
    for (const s of uses) {
      assert.match(s, /deleted_at is null/, `${name}: 조직 기록 구문에 휴지통 밖 조건`);
      assert.match(s, /organization_id = v_org\.id/, `${name}: 그 노트의 조직만`);
    }
    for (const ret of f.body.match(/return pg_catalog\.jsonb_build_object\([^;]*\)/g) || [])
      assert.match(ret, /^return pg_catalog\.jsonb_build_object\('ok', true, 'updated_at', v_at, 'added', (0|v_added), 'changed', v_upd, 'trashed', (0|v_trash)\)$/, `${name}: 개수만 돌려줌`);
    assert.doesNotMatch(f.body, /app_suborganization_(status_items|timeline)(?![a-z0-9_])/, `${name}: 조직 기록 표만`);
  }
  for (const [name, f] of definers.filter(([n]) => BACKFILL_DEFINERS.includes(n))) {
    assert.match(f.header, /set\s+search_path\s*=\s*''/i, name);
    assert.match(f.header, /returns\s+trigger/i, `${name}: 트리거로만 불림`);
    const uses = f.body.split(/;\s*\n/).filter((s) => /public\.app_suborganization_updates(?![a-z0-9_])/.test(s));
    assert.ok(uses.length, name);
    for (const s of uses) assert.match(s, /u\.deleted_at is null/, `${name}: 조직 기록 구문에 휴지통 밖 조건`);
    assert.doesNotMatch(f.body, /app_suborganization_(status_items|timeline)(?![a-z0-9_])/, `${name}: 조직 기록 표만 읽는다`);
    assert.doesNotMatch(f.body, /new\.(?!workspace_id|orgs|reports|pending_tried|pending_left|at\b)[a-z_]+/, `${name}: 실행 줄에는 건수만 적는다`);
  }
  for (const [name, f] of definers.filter(([n]) => AUTO_PURGE_DEFINERS.includes(n))) {
    assert.match(f.header, /returns\s+integer/i, `${name}: 개수만 돌려줌`);
    assert.match(f.body, /v_cut timestamptz := pg_catalog\.now\(\) - interval '30 days'/, `${name}: 30일 기준`);
    assert.doesNotMatch(f.body, /\b(update|insert)\s/i, `${name}: 지우기만`);
    const sql = read(`supabase/migrations/${f.file}`);
    assert.match(sql, new RegExp(`revoke all on function ${name.replace('.', '\\.')}\\(\\) from public, anon, authenticated, service_role;`), `${name}: 실행권 회수`);
    assert.doesNotMatch(sql, new RegExp(`grant[^;]*${name.replace('.', '\\.')}`, 'i'), `${name}: 실행권 부여 없음`);
  }
  for (const [name, f] of definers.filter(([n]) => EMBED_TRASH_DEFINERS.includes(n))) {
    assert.match(f.header, /set\s+search_path\s*=\s*''/i, name);
    const uses = f.body.split(/\n\s*when '/).filter((s) => /public\.app_suborganization_updates(?![a-z0-9_])/.test(s));
    assert.equal(uses.length, 1, name);
    assert.match(uses[0], /u\.deleted_at is not null or o\.deleted_at is not null/, `${name}: 휴지통 행만`);
    assert.match(uses[0], /o\.workspace_id = any \(array\(select private\.app_my_owner_workspaces\(\)\)\)/, `${name}: 부른 사람이 주인인 작업공간만`);
    assert.doesNotMatch(f.body, /app_suborganization_(status_items|timeline)(?![a-z0-9_])/, `${name}: 조직 기록 표만 읽는다`);
    // 돌려주는 것은 상태·제목(·담긴 곳 표시)뿐 — 글 칸을 통째로 싣지 않는다.
    for (const made of f.body.match(/jsonb_build_object\([^;]*?\)\)?\s*from/g) || []) assert.match(made, /^jsonb_build_object\('state', 'trash', 'title',/, `${name}: 상태와 제목만`);
    assert.doesNotMatch(f.body, /'(head|text|doc|body|raw_text|detail_text)'\s*,/, `${name}: 글을 돌려주지 않는다`);
    const sql = read(`supabase/migrations/${f.file}`);
    assert.match(sql, new RegExp(`revoke all on function ${name.replace('.', '\\.')}\\(text, uuid\\) from public, anon, authenticated, service_role;\\s+grant execute on function ${name.replace('.', '\\.')}\\(text, uuid\\) to authenticated;`), `${name}: authenticated만 실행`);
  }
  for (const [name, f] of definers.filter(([n]) => !MIRROR_DEFINERS.includes(n) && !SAVE_DEFINERS.includes(n) && !BACKFILL_DEFINERS.includes(n) && !EMBED_TRASH_DEFINERS.includes(n))) {
    assert.match(f.header, /set\s+search_path\s*=\s*''/i, name);
    // 세 표를 가리키는 줄마다(조인 포함) 같은 구문 안에 휴지통 행 조건이 있다.
    for (const t of ['updates', 'status_items', 'timeline']) {
      const uses = f.body.split(/;\s*\n/).filter((s) => new RegExp(`public\\.app_suborganization_${t}(?![a-z0-9_])`).test(s));
      assert.ok(uses.length, `${name}: ${t}`);
      for (const s of uses) assert.match(s, /deleted_at is (not )?null/, `${name}: ${t} 구문에 휴지통 조건`);
    }
    if (name.startsWith('public.')) {
      const branch = f.body.slice(f.body.indexOf("p_kind = 'org_record'"));
      // 목록은 줄마다 o.workspace_id, 되살리기·영구 삭제는 찾은 조직의 o.workspace_id를 v_ws에 담아 확인한다.
      assert.match(branch, /private\.app_is_workspace_owner\((o\.workspace_id|v_ws)\)/, `${name}: 조직 작업공간 주인 확인`);
      if (!/app_is_workspace_owner\(o\.workspace_id\)/.test(branch)) assert.match(branch, /select '(update|memo|timeline)', o\.workspace_id, o\.deleted_at into v_tab, v_ws, v_odel/, name);
    }
  }
});

test('세 표를 읽는 보기(view)를 만들지 않는다(보기는 만든 사람 권한이라 정책을 건너뛴다)', () => {
  const dir = new URL('supabase/migrations/', root);
  for (const file of readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f))) {
    const sql = readFileSync(new URL(file, dir), 'utf8');
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?(?:materialized\s+)?view\s[^;]*;/gi)) {
      assert.doesNotMatch(m[0], TABLE_RX, `${file}: 세 표를 읽는 보기`);
    }
  }
});

test('migration: 칸 3개·restrictive 숨김 정책 3개, 사전 확인 목록이 위 7개와 같고 DEFINER·보기가 있으면 멈춘다', () => {
  const sql = read(MIGRATION);
  const code = sql.replace(/--[^\n]*/g, ''); // 설명 주석은 빼고 본다.
  for (const t of ['updates', 'status_items', 'timeline']) {
    assert.match(sql, new RegExp(`alter table public\\.app_suborganization_${t} add column deleted_at timestamptz;`));
    assert.match(sql, new RegExp(`create policy app_suborganization_${t}_trash_hidden on public\\.app_suborganization_${t} as restrictive for all to authenticated\\s+using \\(deleted_at is null\\) with check \\(deleted_at is null\\);`));
  }
  assert.doesNotMatch(code, /\bgrant\b|\banon\b|security definer|create (?:or replace )?function|create trigger|\bdrop\b|\bupdate public\.|\bdelete from public\./i);
  assert.match(sql, /p\.prosecdef\s+and p\.prosrc ~ 'app_suborganization_\(updates\|status_items\|timeline\)/);
  assert.match(sql, /relkind in \('v', 'm'\)/);
  const sigs = {
    'public.app_mcp_org_status': 'public.app_mcp_org_status(text)',
    'public.app_mcp_write': 'public.app_mcp_write(text,jsonb)',
    'public.app_mcp_write_undo': 'public.app_mcp_write_undo(uuid)',
    'public.app_search_records': 'public.app_search_records(text,text[],integer,integer,text)',
    'private.app_record_overlap_guard': 'private.app_record_overlap_guard()',
    'private.app_weekly_org_lines_guard': 'private.app_weekly_org_lines_guard()',
    'private.app_report_line_marks_guard': 'private.app_report_line_marks_guard()',
  };
  assert.deepEqual(Object.keys(sigs).sort(), KNOWN_READERS);
  for (const file of [MIGRATION, 'docs/20261208100000_org_record_trash_cols.precheck.sql', 'docs/20261208100000_org_record_trash_cols.postcheck.sql']) {
    const text = read(file);
    for (const sig of Object.values(sigs)) assert.ok(text.includes(`to_regprocedure('${sig}')`), `${file}: ${sig}`);
  }
});

// Edge: 세 표를 읽는 파일과 그 열쇠. 서버 키(service_role) 읽기는 deleted_at=is.null을 직접 보낸다.
const EDGE_READERS = {
  'supabase/functions/drive-summary/core.mjs': 'service',
  'supabase/functions/ai-assist/handler.ts': 'user',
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

test('세 표를 읽는 Edge 파일은 정해진 3개뿐이다', () => {
  const found = walk('supabase/functions/').filter((p) => TABLE_RX.test(read(p))).sort();
  assert.deepEqual(found, Object.keys(EDGE_READERS).sort(),
    '세 표를 읽는 Edge가 바뀌었다: 서버 키로 읽으면 deleted_at=is.null을 넣고, 사용자 토큰이면 그대로 두고 이 목록을 고친다');
});

test('drive-summary(서버 키): 조직 기록 읽기에 deleted_at=is.null과 조직 휴지통 거르기가 함께 있다', () => {
  const core = read('supabase/functions/drive-summary/core.mjs');
  const reads = core.match(/dbRows\('app_suborganization_updates',[^\n]*/g) || [];
  assert.equal(reads.length, 1);
  assert.match(reads[0], /\{ deleted_at: 'is\.null', 'organization\.workspace_id': `eq\.\$\{workspaceId\}`, 'organization\.deleted_at': 'is\.null' \}/);
  assert.match(core, /SUPABASE_SERVICE_ROLE_KEY/, '이 파일은 서버 키로 읽는다(그래서 직접 거른다)');
});

test('ai-assist·record-backup: 세 표는 사용자 토큰으로만 읽는다(숨김 정책이 거른다)', () => {
  assert.doesNotMatch(read('supabase/functions/ai-assist/handler.ts'), /SERVICE_ROLE/i);
  assert.doesNotMatch(read('supabase/functions/ai-assist/index.ts'), /SERVICE_ROLE/i);
  const handler = read('supabase/functions/record-backup/handler.ts');
  assert.doesNotMatch(handler, /SERVICE_ROLE/i);
  assert.match(handler, /tableQuery\(table, who_, \{ limit: PAGE, offset \}\)\}`, \{ headers: userHeaders\(who_\.auth\) \}/, '기록 표 읽기는 사용자 토큰 머리');
  // index.ts의 서버 키는 작업공간·드라이브 연결·앱 폴더 읽기에만 쓴다(세 표 이름이 없어야 한다).
  assert.doesNotMatch(read('supabase/functions/record-backup/index.ts'), TABLE_RX);
});
