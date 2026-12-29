// MCL1(사용자 결정 2026-12-10): Claude 쓰기 연결의 노트 본문 상한을 앱 노트 상한(DB 검사 kind 'note' raw_text ≤ 100000)과 같은 10만 자로.
// 지키는 것: 노트 두 도구(만들기·고치기)만 본문 10만 자·몸통 768 KB, 업데이트·업무일지 등 다른 도구 상한과 64 KB 몸통은 그대로,
// 하루 상한·잠금·작업공간은 여전히 DB가 정하고(입구는 같은 열쇠로 RPC 하나만), DB 쓰기 함수도 노트만 10만 자로 바뀐다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler, WRITE_TOOLS, NOTE_LIMITS, validateArguments } from '../../supabase/functions/mcp-read/core.mjs';

const env = { supabaseUrl: 'https://example.supabase.co', anonKey: 'public-anon', resourceUrl: 'https://example.supabase.co/functions/v1/mcp-read' };
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const tok = `${b64({ alg: 'none' })}.${b64({ sub: 'u1', client_id: 'claude' })}.signature-part-xx`;
const postText = (text) => new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: text });
const call = (name, args) => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
const get = (n) => WRITE_TOOLS.find((t) => t.name === n);
const NOTE_ID = '70000000-0000-4000-8000-000000000001';
const VERSION = '2026-12-10T09:00:00.123456+09:00';

function fake(calls, write = { status: 200, body: { result: { ok: true, kind: 'note', id: 'n1', version: 'v', action: 'create' } } }) {
  return async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/oauth/userinfo')) return new Response(JSON.stringify({ sub: 'u1' }), { status: 200 });
    if (url.endsWith('/rpc/app_mcp_write_tools')) return new Response(JSON.stringify({ allowed: true }), { status: 200 });
    if (url.endsWith('/rpc/app_mcp_write')) return new Response(JSON.stringify(write.body), { status: write.status });
    return new Response('{}', { status: 200 });
  };
}
const rest = (calls) => calls.filter((c) => !c.url.includes('/auth/v1/'));

test('상한 값: 노트 본문 10만 자(앱 노트 DB 검사와 같음)·노트 몸통 768 KB', () => {
  assert.equal(NOTE_LIMITS.bodyChars, 100000);
  assert.equal(NOTE_LIMITS.bodyBytes, 768 * 1024);
  // 앱 노트 DB 검사(kind 'note' raw_text ≤ 100000)와 맞는지 원문으로 확인.
  assert.match(readFileSync('supabase/migrations/20261017052234_journal_memo_notes_kind.sql', 'utf8'), /when 'note' then length\(raw_text\) <= 100000/);
  // 최악(모든 글자가 \uXXXX 6자로 이스케이프)도 몸통 안에 든다.
  assert.ok(NOTE_LIMITS.bodyChars * 6 + 200 * 6 + 50 * 6 + 1024 < NOTE_LIMITS.bodyBytes);
});

test('입력 검사: 노트 만들기·고치기 본문 99,000자 받음, 100,001자 거절', () => {
  const big = '가'.repeat(99000);
  assert.equal(validateArguments(get('note_create'), { title: '제목', body: big }), null);
  assert.equal(validateArguments(get('note_edit'), { note_id: NOTE_ID, base_version: VERSION, body: big }), null);
  assert.equal(validateArguments(get('note_create'), { title: '제목', body: '가'.repeat(100000) }), null);
  assert.equal(validateArguments(get('note_create'), { title: '제목', body: '가'.repeat(100001) }), 'body length');
  assert.equal(validateArguments(get('note_edit'), { note_id: NOTE_ID, base_version: VERSION, body: '가'.repeat(100001) }), 'body length');
});

test('다른 도구 상한은 그대로: 업데이트 본문 2만 자·제목 200자·오늘 한 일 줄 300자', () => {
  assert.equal(validateArguments(get('update_create'), { body: 'a'.repeat(20001) }), 'body length');
  assert.equal(validateArguments(get('update_edit'), { item_id: NOTE_ID, base_version: VERSION, body: 'a'.repeat(20001) }), 'body length');
  assert.equal(validateArguments(get('note_create'), { title: 'a'.repeat(201) }), 'title length');
  assert.equal(validateArguments(get('today_done_add'), { day: '2026-12-10', line: 'a'.repeat(301) }), 'line length');
  for (const t of WRITE_TOOLS) {
    if (t.name === 'note_create' || t.name === 'note_edit') continue;
    for (const [key, rule] of Object.entries(t.inputSchema.properties)) {
      if (rule.type === 'string' && rule.maxLength) assert.ok(rule.maxLength <= 20000, `${t.name}.${key}`);
    }
  }
});

test('입구: 노트 본문 99,000자(한글·이스케이프 둘 다) 몸통은 받아 RPC 하나로, 같은 열쇠·입력 그대로', async () => {
  const body = '가나다라마바사\n'.repeat(12375).slice(0, 99000);
  const plain = call('note_create', { title: '긴 노트', body });
  const escaped = plain.replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  assert.ok(escaped.length > 512 * 1024 && escaped.length < NOTE_LIMITS.bodyBytes, String(escaped.length));
  for (const text of [plain, escaped]) {
    const calls = [];
    const res = await createHandler({ env, fetchImpl: fake(calls) })(postText(text));
    assert.equal(res.status, 200);
    const out = await res.json();
    assert.equal(out.result.isError, undefined, JSON.stringify(out.result.content));
    assert.deepEqual(rest(calls).map((c) => c.url), ['https://example.supabase.co/rest/v1/rpc/app_mcp_write']);
    assert.equal(rest(calls)[0].init.headers.Authorization, `Bearer ${tok}`);
    assert.deepEqual(JSON.parse(rest(calls)[0].init.body), { p_tool: 'web2_note_create', p_args: { title: '긴 노트', body } });
  }
  const calls = [];
  const edit = await createHandler({ env, fetchImpl: fake(calls) })(postText(call('note_edit', { note_id: NOTE_ID, base_version: VERSION, body })));
  assert.equal(edit.status, 200);
  assert.equal(rest(calls).length, 1);
});

test('입구: 노트 본문 100,001자는 RPC 전에 거절', async () => {
  const calls = [];
  const res = await createHandler({ env, fetchImpl: fake(calls) })(postText(call('note_create', { title: 'x', body: 'a'.repeat(100001) })));
  const out = await res.json();
  assert.equal(out.result ? out.result.isError : true, true);
  assert.equal(rest(calls).some((c) => c.url.endsWith('/rpc/app_mcp_write')), false);
});

test('입구: 노트 도구도 몸통 768 KB를 넘으면 413, 다른 도구·목록은 64 KB 그대로', async () => {
  const over = call('note_create', { title: 'x', body: 'a'.repeat(10) }).replace('"title"', `"pad":"${' '.repeat(NOTE_LIMITS.bodyBytes)}","title"`);
  assert.equal((await createHandler({ env, fetchImpl: fake([]) })(postText(over))).status, 413);
  const pad = ' '.repeat(NOTE_LIMITS.bodyBytes + 1);
  assert.equal((await createHandler({ env, fetchImpl: fake([]) })(postText(`${call('note_edit', { note_id: NOTE_ID, base_version: VERSION, body: 'a' })}${pad}`))).status, 413);
  for (const [name, args] of [['update_create', { body: 'a'.repeat(70 * 1024) }], ['today_done_add', { day: '2026-12-10', line: 'a'.repeat(70 * 1024) }],
    ['record_get', { kind: 'note', id: NOTE_ID, pad: 'a'.repeat(70 * 1024) }], ['notes_search', { query: 'a'.repeat(70 * 1024) }]]) {
    const calls = [];
    assert.equal((await createHandler({ env, fetchImpl: fake(calls) })(postText(call(name, args)))).status, 413, name);
    assert.equal(rest(calls).length, 0, name);
  }
  const list = JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: { pad: 'a'.repeat(70 * 1024) } });
  assert.equal((await createHandler({ env, fetchImpl: fake([]) })(postText(list))).status, 413);
  // 노트 도구 이름을 목록 요청 밖 칸에 넣어도 넓어지지 않는다(tools/call의 params.name만 본다).
  const sneaky = JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: { name: 'note_create', pad: 'a'.repeat(70 * 1024) } });
  assert.equal((await createHandler({ env, fetchImpl: fake([]) })(postText(sneaky))).status, 413);
});

test('하루 상한·잠금·작업공간은 DB가 정한다: 긴 노트도 DB 거절 문구 그대로, 작업공간 칸은 입력으로 못 받음', async () => {
  const body = 'a'.repeat(99000);
  for (const message of ['RATE_LIMITED', 'LOCKED', 'NOT_ALLOWED', 'WRITE_OFF']) {
    const res = await createHandler({ env, fetchImpl: fake([], { status: 403, body: { message, code: 'PT403' } }) })(postText(call('note_create', { title: 'x', body })));
    const { result } = await res.json();
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, new RegExp(`^${message}:`));
  }
  assert.equal(validateArguments(get('note_create'), { title: 'x', body, workspace_id: 'w' }), 'unknown argument: workspace_id');
});

test('DB 쓰기 함수도 같은 상한: 노트 두 도구만 본문 10만 자·입력 묶음 410000바이트, 다른 도구는 2만 자·60000바이트 그대로(실제 동작은 DB 시험 MCL1 절)', () => {
  const sql = readFileSync('supabase/migrations/20261210150000_mcp_note_body_100k.sql', 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /private\.app_mcp_w_text\(v_args, 'body', 100000, true\)/);
  assert.match(sql, /'body', case when v_kind = 'note' then 100000 else 20000 end, true/);
  assert.match(sql, /\(case when p_tool in \('web2_note_create', 'web2_note_edit'\) then 410000 else 60000 end\)/);
  assert.equal((sql.match(/'body', 20000, true/g) || []).length, 1); // 업데이트 만들기
  assert.match(sql, /security invoker\s+set search_path = ''/);
  assert.doesNotMatch(sql, /\bto (anon|public|service_role)\b|security definer/i);
  // 입구 상한(UTF-16 단위)이 DB 상한(글자) 안: 입구가 받은 노트 본문은 DB 상한도 넘지 않는다. 묶음도 10만 글자 × 4바이트 + 제목·폴더를 담는다.
  assert.ok(NOTE_LIMITS.bodyChars <= 100000);
  assert.ok(100000 * 4 + 200 * 4 + 50 * 4 + 200 < 410000);
});
