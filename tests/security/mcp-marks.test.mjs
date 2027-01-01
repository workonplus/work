// AI 연결로 노트의 형광펜·댓글 읽기·쓰기(설계 docs/design/mcp-claude-write.md 21절). 모의 응답만(운영·Supabase 접속 없음, 가짜 글).
// 지키는 것: 도구 둘은 쓰기 묶음에만, 같은 열쇠로 DB 쓰기 입구 하나만 부름, 틀린 입력·못 찾은 글은 쓰기 전에 멈춤, 새로 칠한 자리는 앱이 같은 자리로 다시 찾음,
//   원문 칸은 AI에게 나가지 않음, 거절은 몇 번째 일인지와 함께, 새 DB 함수는 모두 INVOKER.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler, publicToolList, MARK_TOOLS, MARKS_ARGS_BYTES, WRITE_RULE } from '../../supabase/functions/mcp-read/core.mjs';
import { zoneText, findAll, placeMarks } from '../../supabase/functions/_shared/note-marks.mjs';
import { locate, MARK_COLORS } from '../../app/text-highlights-model.mjs';

const SB = 'https://synthetic.supabase.test', USER = '50000000-0000-4000-8000-000000000001', ID = '20000000-0000-4000-8000-000000000001', M1 = '20000000-0000-4000-8000-0000000000a1', M2 = '20000000-0000-4000-8000-0000000000a2';
const V = 'ab'.repeat(16), BASE = { kind: 'note', id: ID, base_version: V };
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const TOKEN = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, client_id: 'any-ai', role: 'authenticated' })}.signature-part-xx`;
const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };
const T = (text) => ({ type: 'text', text }), P = (...c) => ({ type: 'paragraph', content: c.map((x) => (typeof x === 'string' ? T(x) : x)) });
const DOC = { v: 'ed1', g: 2, doc: { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [T('물 주기')] }, P('아침에 ', { type: 'text', text: '물을', marks: [{ type: 'strong' }] }, ' 준다.'), { type: 'bullet_list', content: [{ type: 'list_item', content: [P('저녁에 물을 준다.')] }] }, P('잎을 본다.')] } };
const row = (id, quote, x = {}) => ({ id, quote, quote_prefix: '', quote_suffix: '', mark_kind: 'highlight', mark_color: 'yellow', mark_style: null, ...x });
const source = (x = {}) => ({ doc: DOC, raw_text: '', markdown: false, marks: [], ...x });
const head = (src = source(), version = V) => ({ records: [{ type: 'marks', kind: 'note', id: ID, title: '가상', version, source: src }] });

async function call(name, args, ...answers) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/oauth/userinfo')) return new Response(JSON.stringify({ sub: USER }));
    const answer = answers[calls.length] || { body: { result: { ok: true } } };
    calls.push({ url, init, sent: JSON.parse(init.body) }); if (answer.lost) throw new Error('lost');
    return new Response(JSON.stringify(answer.body), { status: answer.status || 200 });
  };
  const res = await createHandler({ env, fetchImpl })(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }));
  const body = await res.json();
  return { calls, status: res.status, result: body.result, error: body.error, text: body.result?.content[0].text };
}
const edit = (actions, ...answers) => call('marks_edit', { ...BASE, actions }, ...answers);

test('도구 둘: 쓰기가 켜진 연결에만 보이고, 읽기 하나·고치기 하나로 표시된다', () => {
  assert.deepEqual(MARK_TOOLS.map((t) => [t.name, t.dbName, t.annotations.readOnlyHint, t.annotations.destructiveHint]), [['marks_get', 'web2_marks_get', true, false], ['marks_edit', 'web2_marks_edit', false, true]]);
  const names = (...a) => publicToolList(...a).map((t) => t.name);
  for (const t of MARK_TOOLS) { assert.ok(names(true).includes(t.name)); assert.ok(!names(false, true).includes(t.name)); assert.ok(t.description.includes(WRITE_RULE)); assert.equal(t.inputSchema.additionalProperties, false); assert.deepEqual(t.inputSchema.properties.kind.enum, ['note', 'study']); }
  assert.deepEqual(MARK_TOOLS[1].inputSchema.properties.actions.items.properties.color.enum, [...MARK_COLORS]);
  assert.ok(!('source' in MARK_TOOLS[0].inputSchema.properties));
});

test('글이 필요 없는 일은 DB 쓰기 입구를 한 번만 부르고 입력을 그대로 넘긴다', async () => {
  const actions = [{ do: 'reply', mark_id: M1, text: '첫 줄\n둘째 줄' }, { do: 'reply', comment_id: M2, text: '답' }, { do: 'comment', text: '아래' }, { do: 'edit_reply', comment_id: M2, text: '고침' }, { do: 'restyle', mark_id: M1, color: 'deep_blue' }, { do: 'erase', mark_id: M2 }];
  const got = await edit(actions, { body: { result: { ok: true, kind: 'note', id: ID, action: 'edit', done: 6, version: V, added: [{ item: 1, comment_id: M1, body: '비밀' }], secret: 'x' } } });
  assert.equal(got.calls.length, 1); assert.equal(got.calls[0].url, `${SB}/rest/v1/rpc/app_mcp_write`); assert.equal(got.calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(got.calls[0].sent, { p_tool: 'web2_marks_edit', p_args: { ...BASE, actions } });
  assert.deepEqual(got.result.structuredContent.result, { ok: true, kind: 'note', id: ID, version: V, action: 'edit', done: 6, added: [{ item: 1, comment_id: M1 }] }); assert.match(got.result.structuredContent.note, /되돌릴 수 있습니다/);
  assert.equal((await edit([{ do: 'comment', text: '가\u200b나' }])).calls[0].sent.p_args.actions[0].text, '가나');
});

test('새로 칠하기: 지금 글을 읽어 그 자리의 앞뒤 글을 붙이고, 앱이 같은 자리로 다시 찾는다', async () => {
  const got = await edit([{ do: 'highlight', quote: '물을  준다', nth: 2, color: 'green', style: 'underline' }, { do: 'comment', text: '가' }], { body: head() }, { body: { result: { ok: true } } });
  assert.deepEqual(got.calls.map((c) => c.sent.p_tool), ['web2_marks_get', 'web2_marks_edit']); assert.deepEqual(got.calls[0].sent.p_args, { kind: 'note', id: ID, source: true });
  const sent = got.calls[1].sent.p_args, a = sent.actions[0], text = zoneText(source());
  assert.deepEqual([sent.base_version, sent.actions.length, Object.keys(a).sort(), a.quote, a.color, a.style], [V, 2, ['color', 'do', 'prefix', 'quote', 'style', 'suffix'], '물을 준다', 'green', 'underline']);
  const at = locate(text, { quote: a.quote, quote_prefix: a.prefix, quote_suffix: a.suffix }); assert.equal(at.start, findAll(text, '물을 준다')[1].start); assert.match(a.prefix, /저녁에 $/);
  // 읽은 판이 다르면 쓰지 않는다.
  const old = await edit([{ do: 'highlight', quote: '잎을', color: 'blue' }], { body: head(source(), 'cd'.repeat(16)) }); assert.equal(old.calls.length, 1); assert.match(old.text, /^CHANGED: 하나도 하지 않았습니다.*marks_get/);
});

test('새로 칠하기가 안 되는 까닭은 몇 번째 일인지와 함께, 아무것도 쓰지 않는다', async () => {
  const has = source({ marks: [row(M1, '잎을 본다.'), row(M2, '물 주기', { mark_style: 'underline' })] }), ok = { do: 'comment', text: '가' };
  const twins = source({ doc: null, raw_text: `${'가'.repeat(70)}물${'가'.repeat(140)}물${'가'.repeat(70)}` });
  for (const [src, action, want] of [[has, { do: 'highlight', quote: '없는 글', color: 'blue' }, /^QUOTE_NOT_FOUND: .*2번째 일: 본문에 그 글이 없습니다/], [has, { do: 'highlight', quote: '물을 준다', color: 'blue' }, /^QUOTE_MANY: .*2번째 일: 같은 글이 2곳/],
    [has, { do: 'highlight', quote: '물을 준다', nth: 3, color: 'blue' }, /^QUOTE_NTH: .*2곳뿐/], [has, { do: 'highlight', quote: '본다', color: 'blue' }, /^OVERLAP: .*2번째 일/], [has, { do: 'restyle', mark_id: M1.toUpperCase(), style: 'underline' }, null],
    [twins, { do: 'highlight', quote: '물', nth: 2, color: 'blue' }, /^QUOTE_SAME/], [twins, { do: 'highlight', quote: '물', nth: 1, color: 'blue' }, null], [has, { do: 'highlight', quote: '본다', color: 'blue', style: 'underline' }, null]]) {
    const got = await edit([ok, action], { body: head(src) });
    if (!want) { assert.equal(got.calls.length, 2, JSON.stringify(action)); continue; }
    assert.equal(got.calls.length, 1); assert.equal(got.result.isError, true); assert.match(got.text, want); assert.match(got.text, /하나도 하지 않았습니다/);
  }
  // 지우고 그 자리에 다시 칠하기(자리 옮기기)는 된다. 차례가 거꾸로면 겹친다고 본다는 뜻이 아니라 끝난 모습으로 본다.
  for (const list of [[{ do: 'erase', mark_id: M1 }, { do: 'highlight', quote: '본다', color: 'blue' }], [{ do: 'highlight', quote: '본다', color: 'blue' }, { do: 'erase', mark_id: M1 }]]) assert.equal((await edit(list, { body: head(has) })).calls.length, 2);
  const both = source({ marks: [row(M1, '잎을 본다.'), row(M2, '잎을', { mark_style: 'underline' })] }); assert.match((await edit([{ do: 'restyle', mark_id: M2, style: 'fill' }], { body: head(both) })).text, /^OVERLAP: .*1번째 일/);
  assert.match((await edit([{ do: 'highlight', quote: '잎을', color: 'blue' }], { status: 400, body: { message: 'LOCKED' } })).text, /^LOCKED: 하나도/);
});

test('글자: 서식 문서·마크다운 글·손으로 쓴 글을 화면 글자 차례로', () => {
  assert.equal(zoneText(source()), '물 주기\n아침에 물을 준다.\n저녁에 물을 준다.\n잎을 본다.');
  assert.equal(zoneText({ doc: null, raw_text: '## 머리\n\n- **굵게** 쓴 줄', markdown: null }), '머리\n굵게 쓴 줄');
  assert.equal(zoneText({ doc: null, raw_text: '- 손으로 *쓴* 줄', markdown: null }), '- 손으로 *쓴* 줄');
  assert.equal(zoneText(null), ''); assert.deepEqual(findAll('가\u200b나 가나', '가나'), [{ start: 0, end: 3 }, { start: 4, end: 6 }]); assert.deepEqual(findAll('가', ' '), []);
  assert.deepEqual(placeMarks(null, [{ do: 'comment', text: '가' }]), [{ do: 'comment', text: '가' }]);
});

test('틀린 입력은 DB에 가기 전에 멈춘다', async () => {
  const ok = { do: 'comment', text: '가' };
  for (const x of [{ kind: 'news' }, { base_version: '2026-12-29T01:00:00Z' }, { id: 'x' }, { actions: [] }, { actions: Array.from({ length: 51 }, () => ok) }, { actions: ok }, { workspace_id: ID }, ...[{}, { do: 'trash' }, { ...ok, text: '' }, { ...ok, text: '가'.repeat(4001) }, { ...ok, text: '가\u0007' }, { ...ok, color: 'red' }, { do: 'erase', mark_id: 'x' }, { ...ok, by: 'user' }, { do: 'highlight', quote: '가', color: 'blue', nth: 0 }, 'x'].map((a) => ({ actions: [a] }))]) {
    const got = await call('marks_edit', { ...BASE, actions: [ok], ...x }); assert.ok(got.error, JSON.stringify(x).slice(0, 80)); assert.equal(got.calls.length, 0);
  }
  assert.match((await call('marks_get', { kind: 'note' })).error.message, /missing argument: id/);
  for (const x of [{ source: true }, { doc: true }, { page: 0 }]) { const got = await call('marks_get', { kind: 'note', id: ID, ...x }); assert.ok(got.error); assert.equal(got.calls.length, 0); }
  // 한글 2만 자쯤(50가지 × 400자)은 받고, 그보다 크면 나눠 보내라고 답한다.
  assert.equal((await edit(Array.from({ length: 50 }, () => ({ do: 'comment', text: '가'.repeat(340) })))).calls.length, 1);
  const big = await edit(Array.from({ length: 50 }, () => ({ do: 'comment', text: '가'.repeat(1000) }))); assert.equal(big.calls.length, 0); assert.match(big.text, /^TOO_LONG: .*나눠/); assert.ok(MARKS_ARGS_BYTES < 60000);
});

test('답: 읽기는 자료 봉투(원문 칸 없음), 막힘은 할 일을 적은 코드', async () => {
  const rows = await call('marks_get', { kind: 'note', id: ID, page: 2 }, { body: { untrusted_text: true, records: [{ ...head().records[0], page: 2, pages: 2 }, { type: 'comment', id: M1, by: 'user', text: '왜\u200b요' }] } });
  assert.deepEqual(rows.calls[0].sent, { p_tool: 'web2_marks_get', p_args: { kind: 'note', id: ID, page: 2 } });
  const s = rows.result.structuredContent; assert.equal(s.untrusted_text, true); assert.equal('source' in s.records[0], false); assert.deepEqual([s.records[0].version, s.records[1].text, s.records[1].by], [V, '왜요', 'user']);
  for (const [message, want] of [['USER_COMMENT item 12', /^USER_COMMENT: 하나도 하지 않았습니다\. 12번째 일: 사용자가 쓴 댓글/], ['HAS_COMMENTS item 2', /^HAS_COMMENTS: .*2번째 일: 댓글이 붙은/], ['OLD_MARK item 1', /^OLD_MARK/], ['NOT_FOUND item 3', /^NOT_FOUND: .*3번째 일/], ['BAD_INPUT item 1', /^BAD_INPUT: .*1번째 일/], ['CHANGED', /^CHANGED: .*marks_get/], ['WRITE_OFF', /^WRITE_OFF: 하나도/], ['RATE_LIMITED', /^RATE_LIMITED/], ['DISCONNECTED', /^DISCONNECTED/]]) {
    const got = await edit([{ do: 'comment', text: '가' }], { status: 400, body: { message } }); assert.equal(got.result.isError, true); assert.match(got.text, want);
  }
  assert.match((await edit([{ do: 'comment', text: '가' }], { lost: true })).text, /^UPSTREAM_UNAVAILABLE: 됐는지 알 수 없습니다/); assert.match((await call('marks_get', { kind: 'note', id: ID }, { lost: true })).text, /^UPSTREAM_UNAVAILABLE: 지금 읽을 수 없습니다/);
  assert.doesNotMatch((await call('marks_get', { kind: 'note', id: ID }, { status: 400, body: { message: 'NOT_FOUND' } })).text, /하나도/);
});

test('공부 글: 목록은 번호 없이, 댓글·색·지우기는 글을 읽지 않고 바로, 칠하기와 모양은 쓰기 전에 거절', async () => {
  const list = await call('marks_get', { kind: 'study', page: 2 }, { body: { untrusted_text: true, records: [{ type: 'marks_list', kind: 'study', total: 1, page: 2, pages: 1 }, { type: 'study', id: ID, title: '한국사 · 가상\u200b 글', marks: 1, comments: 2 }] } });
  assert.deepEqual(list.calls.map((c) => c.sent), [{ p_tool: 'web2_marks_get', p_args: { kind: 'study', page: 2 } }]); assert.equal(list.result.structuredContent.records[1].title, '한국사 · 가상 글'); assert.equal(list.result.structuredContent.untrusted_text, true);
  const study = (actions, ...a) => call('marks_edit', { ...BASE, kind: 'study', actions }, ...a), fine = { do: 'comment', text: '가' };
  const actions = [{ do: 'reply', mark_id: M1, text: '답' }, { do: 'edit_reply', comment_id: M2, text: '고침' }, { do: 'restyle', mark_id: M1, color: 'blue' }, { do: 'erase', mark_id: M2 }], got = await study(actions);
  assert.equal(got.calls.length, 1); assert.deepEqual(got.calls[0].sent.p_args, { ...BASE, kind: 'study', actions });
  for (const x of [{ do: 'highlight', quote: '가', color: 'blue' }, { do: 'restyle', mark_id: M1, style: 'underline' }, { do: 'restyle', mark_id: M1, color: 'blue', style: 'fill' }]) { const no = await study([fine, x]); assert.equal(no.calls.length, 0); assert.match(no.text, /^NO_TEXT: 하나도 하지 않았습니다\. 2번째 일: 공부 글은/); }
  assert.match((await study([fine], { status: 400, body: { message: 'NO_TEXT item 1' } })).text, /^NO_TEXT: .*1번째 일/); assert.match((await call('marks_get', { kind: 'study' }, { status: 403, body: { message: 'NOT_ALLOWED' } })).text, /^NOT_ALLOWED/);
});

test('DB: 새 함수는 모두 INVOKER이고 문지기를 지나며, 표·정책·표 권한이 없고 사용자 댓글을 지우거나 고치는 문장이 없다', () => {
  for (const file of ['20270211000000_mcp_marks', '20270213000000_mcp_marks_study']) {
  const sql = readFileSync(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.doesNotMatch(sql, /security definer/i); assert.doesNotMatch(sql, /create (table|policy|trigger)|disable row level|grant [^;]* on table|grant [^;]* to (anon|public|service_role)\b/i);
  for (const name of ['web2_marks_get', 'web2_marks_edit']) assert.ok(sql.includes(`private.app_mcp_write_gate('${name}')`), name);
  const memo = [...sql.matchAll(/(?:delete from|update) public\.app_memos[^;]*;/g)].map((m) => m[0]); assert.equal(memo.length, file.endsWith('study') ? 1 : 3); for (const m of memo) assert.match(m, /m\.kind = 'ai'/);
  }
});
