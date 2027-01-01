// MCPNAME(요청 #4482, 2026-12-15 사용자 "Web2라는 글자 이제 안 쓰는데"): Claude 대화에 보이는 연결 글자에 옛 앱 이름이 없다.
// 지키는 것: 도구 목록·설명·서버 안내·서버 이름·보호 자원 이름·결과 봉투에 Web2(web2_ 포함)가 없다.
// DB·첨부 길에는 속 이름(dbName, 옛 이름 web2_*)을 그대로 넘긴다(DB 문지기·검사 제약·호출 기록이 그 이름에 묶여 있음).
// 옛 이름으로 부르는 호출은 같은 도구로 받는다(도구 목록을 다시 받기 전 Claude 대화가 끊기지 않게) — 목록에는 새 이름만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHandler, TOOLS, WRITE_TOOLS, ATTACH_TOOLS, LIBRARY_TOOLS, LIFE_TOOLS, MEAL_TOOLS, MARK_TOOLS, PHOTO_TOOLS, TG_SEND_TOOLS, LEGACY_NAMES, SERVER_INFO, INSTRUCTIONS, NOTICE,
  protectedResourceMetadata, envelope, writeResult, mapRpcFailure, findTool, dbToolName,
} from '../../supabase/functions/mcp-read/core.mjs';

const env = { supabaseUrl: 'https://example.supabase.co', anonKey: 'public-anon', resourceUrl: 'https://example.supabase.co/functions/v1/mcp-read' };
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const tok = `${b64({ alg: 'none' })}.${b64({ sub: 'u1', client_id: 'claude' })}.signature-part-xx`;
const post = (body) => new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const OLD = /web\s?2|웹\s?2/i;
const ALL = [...TOOLS, ...WRITE_TOOLS, ...ATTACH_TOOLS, ...LIBRARY_TOOLS, ...LIFE_TOOLS, ...MEAL_TOOLS, ...MARK_TOOLS, ...PHOTO_TOOLS, ...TG_SEND_TOOLS];

function fake(calls) {
  return async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/oauth/userinfo')) return new Response(JSON.stringify({ sub: 'u1' }), { status: 200 });
    if (url.endsWith('/rpc/app_mcp_write_tools')) return new Response(JSON.stringify({ allowed: true, tg_send: true }), { status: 200 });
    if (url.endsWith('/rpc/app_mcp_write')) return new Response(JSON.stringify({ result: { ok: true, kind: 'note', id: 'n1', action: 'create' } }), { status: 200 });
    if (url.includes('/functions/v1/basket-files')) return new Response(JSON.stringify({ ok: true, result: { ok: true, kind: 'note', id: 'n1', action: 'attach' } }), { status: 200 });
    return new Response(JSON.stringify({ records: [] }), { status: 200 });
  };
}
const rest = (calls) => calls.filter((c) => !c.url.includes('/auth/v1/'));

test('Claude에 보이는 글자(도구 목록 전체·서버 안내·서버 이름·자원 이름)에 옛 이름 Web2가 없다', async () => {
  const shown = await (await createHandler({ env, fetchImpl: fake([]) })(post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }))).json();
  assert.equal(shown.result.tools.length, ALL.length);
  // 목록에 나가는 것은 이름·설명·입력·표시뿐 — 속 이름(dbName)은 나가지 않는다.
  for (const t of shown.result.tools) assert.deepEqual(Object.keys(t).sort(), ['annotations', 'description', 'inputSchema', 'name']);
  assert.doesNotMatch(JSON.stringify(shown.result.tools), OLD);
  const init = await (await createHandler({ env, fetchImpl: fake([]) })(post({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18' } }))).json();
  assert.doesNotMatch(JSON.stringify(init.result), OLD);
  assert.equal(init.result.serverInfo.title, '복둥닷컴');
  for (const text of [INSTRUCTIONS, NOTICE, JSON.stringify(SERVER_INFO)]) assert.doesNotMatch(text, OLD);
  assert.equal(protectedResourceMetadata('r', 'a').resource_name, '복둥닷컴');
  // 결과 봉투·쓰기 결과·오류 안내.
  assert.doesNotMatch(envelope({ records: [] }, '2026-12-15T00:00:00Z', TOOLS.find((t) => t.name === 'ledger_search')).content[0].text, OLD);
  assert.doesNotMatch(envelope({ records: [] }, '2026-12-15T00:00:00Z', TOOLS.find((t) => t.name === 'reading_get')).content[0].text, OLD);
  assert.doesNotMatch(writeResult({ result: { ok: true } }).content[0].text, OLD);
  for (const code of ['RATE_LIMITED', 'DISCONNECTED', 'AREA_OFF', 'WRITE_OFF', 'CHANGED', 'TOO_LARGE', 'DRIVE_NOT_CONNECTED', 'x']) {
    assert.doesNotMatch(mapRpcFailure(500, { message: code }).join(' '), OLD, code);
  }
});

test('새 이름: 접두사 없음, 서로 겹치지 않음, 옛 이름과도 겹치지 않음. 바꾼 도구는 속 이름 = web2_ + 새 이름', () => {
  const names = ALL.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of ALL) {
    assert.match(t.name, /^[a-z][a-z0-9_]{1,40}$/, t.name);
    // today_done_add만 속 이름이 옛 이름이다(요청 #5413: 보이는 이름만 '오늘 한 일'로. DB 이름을 바꾸지 않아 옛 Edge·봇과 차례에 매이지 않는다).
    if (t.dbName && t.name !== 'today_done_add') assert.equal(t.dbName, `web2_${t.name}`, t.name);
  }
  // 처음부터 접두사 없던 도구만 dbName이 없다(저장한 글 2개는 DB 속 이름도 접두사 없이 지었다, 요청 #4994).
  assert.deepEqual(ALL.filter((t) => !t.dbName).map((t) => t.name).sort(), ['google_where', 'ledger_get', 'ledger_search', 'reading_get', 'reading_list']);
  // DB 쓰기 함수·첨부 길로 가는 도구는 모두 속 이름이 있다(DB 허용 검사·호출 기록 제약이 그 이름을 쓴다).
  for (const t of [...WRITE_TOOLS, ...ATTACH_TOOLS, ...LIBRARY_TOOLS, ...LIFE_TOOLS, ...MEAL_TOOLS, ...MARK_TOOLS, ...PHOTO_TOOLS, ...TG_SEND_TOOLS]) assert.ok(t.dbName, t.name);
  for (const old of Object.keys(LEGACY_NAMES)) assert.ok(!names.includes(old), old);
  assert.equal(Object.keys(LEGACY_NAMES).length, ALL.length - 6);
  assert.equal(findTool('web2_note_create'), findTool('note_create'));
  assert.equal(dbToolName(findTool('note_create')), 'web2_note_create');
  assert.equal(dbToolName(findTool('ledger_search')), 'ledger_search');
  assert.equal(findTool('web2_ledger_search'), null); // 없던 옛 이름은 만들지 않는다
  assert.equal(findTool('constructor'), null);
  assert.equal(findTool(undefined), null);
});

test('새 이름·옛 이름 어느 쪽으로 불러도 DB에는 같은 속 이름 하나로 간다(입력 그대로, 같은 열쇠)', async () => {
  const args = { title: '제목', body: '본문' };
  for (const name of ['note_create', 'web2_note_create']) {
    const calls = [];
    const res = await (await createHandler({ env, fetchImpl: fake(calls) })(post({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }))).json();
    assert.equal(res.result.isError, undefined, name);
    assert.deepEqual(rest(calls).map((c) => [c.url, JSON.parse(c.init.body)]), [[`${env.supabaseUrl}/rest/v1/rpc/app_mcp_write`, { p_tool: 'web2_note_create', p_args: { ...args, doc: { v: 'ed1', g: 2, doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { style: 'body2' }, content: [{ type: 'text', text: '본문' }] }] } } } }]], name); // 본문은 서식 문서와 함께(mcp-note-format.test.mjs)
    assert.equal(rest(calls)[0].init.headers.Authorization, `Bearer ${tok}`);
  }
});

test('읽기 도구도 옛 이름으로 받는다(같은 DB 읽기 함수, 입력 검사 같음)', async () => {
  for (const name of ['notes_search', 'web2_notes_search']) {
    const calls = [];
    const res = await (await createHandler({ env, fetchImpl: fake(calls) })(post({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name, arguments: { query: '회의' } } }))).json();
    assert.equal(res.result.isError, undefined, name);
    assert.deepEqual(rest(calls).map((c) => c.url), [`${env.supabaseUrl}/rest/v1/rpc/app_mcp_notes_search`], name);
    const bad = await (await createHandler({ env, fetchImpl: fake([]) })(post({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name, arguments: { query: '회의', workspace_id: 'x' } } }))).json();
    assert.match(bad.error.message, /unknown argument/, name);
  }
  const unknown = await (await createHandler({ env, fetchImpl: fake([]) })(post({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'web2_nope', arguments: {} } }))).json();
  assert.equal(unknown.error.message, 'unknown tool');
});

test('첨부 도구: 새 이름·옛 이름 모두 basket-files에는 속 이름으로, 옛 이름도 큰 몸통 상한(12 MB)을 받는다', async () => {
  const args = { kind: 'note', id: '11111111-1111-4111-8111-111111111111', base_version: '2026-12-15T00:00:00Z', file_name: 'a.pdf', mime_type: 'application/pdf', content_base64: Buffer.alloc(200 * 1024, 1).toString('base64') };
  for (const name of ['attach_file', 'web2_attach_file']) {
    const calls = [];
    const res = await createHandler({ env, fetchImpl: fake(calls) })(post({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }));
    assert.equal(res.status, 200, name);
    assert.equal(JSON.parse(rest(calls)[0].init.body).tool, 'web2_attach_file', name);
  }
  // 노트 두 도구의 768 KB 상한도 옛 이름으로 같다.
  const body = '가'.repeat(90000);
  for (const name of ['note_edit', 'web2_note_edit']) {
    const res = await createHandler({ env, fetchImpl: fake([]) })(post({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name, arguments: { note_id: '11111111-1111-4111-8111-111111111111', base_version: '2026-12-15T00:00:00Z', body } } }));
    assert.equal(res.status, 200, name);
  }
});
