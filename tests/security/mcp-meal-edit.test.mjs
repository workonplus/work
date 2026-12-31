// AI 연결로 식사 기록 읽기·고치기·휴지통(설계 docs/design/mcp-claude-write.md 18절). 모의 응답만(운영·Google·Supabase 접속 없음, 가짜 음식).
// 지키는 것: 도구 셋은 쓰기 묶음에만, 같은 열쇠로 DB 쓰기 입구 하나만 부름, 틀린 입력은 DB에 가기 전에 멈춤, 막힘은 할 일을 적은 코드로,
//   식사를 더할 때 거의 같은 기록이 있으면 저장은 하고 알림(막지 않음), 새 DB 함수는 모두 INVOKER.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler, publicToolList, lifeResult, MEAL_TOOLS, LIFE_TOOLS, WRITE_RULE } from '../../supabase/functions/mcp-read/core.mjs';
import { nearSame } from '../../supabase/functions/basket-files/mcp-life.ts';

const SB = 'https://synthetic.supabase.test', USER = '50000000-0000-4000-8000-000000000001', ID = '20000000-0000-4000-8000-000000000001';
const VERSION = '2026-12-29T01:00:00.123456+00:00', KEY = { meal_id: ID, base_version: VERSION };
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const TOKEN = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, client_id: 'any-ai', role: 'authenticated' })}.signature-part-xx`;
const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };
const food = (x = {}) => ({ name: '가상차 1잔', kcal: 5, carb_g: 0, protein_g: 0, fat_g: 0, ...x });

async function call(name, args, answer = { body: { result: {} } }) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/oauth/userinfo')) return new Response(JSON.stringify({ sub: USER }));
    calls.push({ url, init }); if (answer.lost) throw new Error('lost');
    return new Response(JSON.stringify(answer.body), { status: answer.status || 200 });
  };
  const res = await createHandler({ env, fetchImpl })(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }));
  const body = await res.json();
  return { calls, result: body.result, error: body.error, sent: calls[0] && JSON.parse(calls[0].init.body) };
}

test('도구 셋: 쓰기가 켜진 연결에만 보이고, 읽기 하나·고치기 둘로 표시된다', () => {
  assert.deepEqual(MEAL_TOOLS.map((t) => [t.name, t.dbName, t.annotations.readOnlyHint, t.annotations.destructiveHint]),
    [['meals_get', 'web2_meals_get', true, false], ['meal_edit', 'web2_meal_edit', false, true], ['meal_trash', 'web2_meal_trash', false, true]]);
  const names = (...a) => publicToolList(...a).map((t) => t.name);
  for (const t of MEAL_TOOLS) { assert.ok(names(true).includes(t.name)); assert.ok(!names(false, true).includes(t.name)); assert.ok(t.description.includes(WRITE_RULE)); assert.equal(t.inputSchema.additionalProperties, false); }
  assert.match(LIFE_TOOLS.find((t) => t.name === 'meal_add').description, /meals_get → meal_edit/);
});

test('같은 열쇠로 DB 쓰기 입구 하나만 부르고, 우리말 끼니는 앱의 값으로 바꾼다', async () => {
  const edit = { ...KEY, slot: '저녁', change_items: [{ n: 1, name: '가상국 2그릇', kcal: 160.5 }], remove_items: [2], add_items: [food()], estimated: false };
  for (const [name, args, want] of [['meals_get', { day: '2026-03-01', slot: '하루' }, { day: '2026-03-01', slot: 'day' }], ['meals_get', { day: '2026-03-01' }, { day: '2026-03-01' }], ['meal_edit', edit, { ...edit, slot: 'dinner' }], ['meal_edit', { ...KEY, slot: 'lunch' }, { ...KEY, slot: 'lunch' }], ['meal_trash', KEY, KEY]]) {
    const got = await call(name, args); assert.equal(got.calls.length, 1); assert.equal(got.calls[0].url, `${SB}/rest/v1/rpc/app_mcp_write`); assert.equal(got.calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(got.sent, { p_tool: `web2_${name}`, p_args: want });
  }
});

test('틀린 입력은 DB에 가기 전에 멈춘다', async () => {
  const edits = [{}, { slot: 'brunch' }, { day: '2026-03-01' }, { change_items: [] }, { change_items: [{ kcal: 5 }] }, { change_items: [{ n: 1 }] }, { change_items: [{ n: 0, kcal: 5 }] }, { change_items: [{ n: 1.5, kcal: 5 }] }, { change_items: [{ n: 1, kcal: 5001 }] },
    { change_items: [{ n: 1, kcal: '5' }] }, { change_items: [{ n: 1, amount: '2' }] }, { change_items: ['x'] }, { remove_items: [1, 1] }, { remove_items: ['1'] }, { remove_items: [16] }, { add_items: [{ name: '가상차' }] }, { add_items: [food({ fat_g: -1 })] }, { add_items: [food({ name: '가'.repeat(41) })] }];
  for (const x of edits.slice(1)) { const got = await call('meal_edit', { ...KEY, ...x }); assert.ok(got.error, JSON.stringify(x)); assert.equal(got.calls.length, 0); }
  for (const [name, args] of [['meals_get', {}], ['meals_get', { day: '2026-02-30x' }], ['meal_edit', { slot: 'lunch' }], ['meal_trash', { meal_id: ID }], ['meal_trash', { ...KEY, meal_id: 'x' }]]) { const got = await call(name, args); assert.ok(got.error, name); assert.equal(got.calls.length, 0); }
});

test('답: 읽기는 자료 봉투, 고치기는 고친 뒤 모습, 막힘은 할 일을 적은 코드', async () => {
  const rows = await call('meals_get', { day: '2026-03-01' }, { body: { untrusted_text: true, records: [{ type: 'meal', id: ID, version: VERSION, items: [{ n: 1, name: '가상\u200b국' }] }] } });
  assert.deepEqual([rows.result.structuredContent.untrusted_text, rows.result.structuredContent.records[0].items[0].name, rows.result.structuredContent.records[0].version], [true, '가상국', VERSION]);
  const row = { ok: true, saved: true, kind: 'meal', id: ID, version: VERSION, day: '2026-03-01', slot: 'dinner', items: ['가상국 2그릇'], total: { kcal: 160 }, estimated: false, secret: 'x' };
  const done = await call('meal_edit', { ...KEY, slot: 'dinner' }, { body: { result: { ...row, action: 'edit' } } });
  const { secret, ...shown } = row; assert.deepEqual(done.result.structuredContent.result, { ...shown, action: 'edit' }); assert.match(done.result.structuredContent.note, /되돌릴 수 있습니다/);
  assert.match(lifeResult({ result: { ...row, action: 'none' } }).structuredContent.note, /바뀐 것이 없습니다/);
  const left = await call('meal_edit', { ...KEY, remove_items: [1] }, { body: { result: { ok: false, saved: false, kind: 'meal', reason: 'NO_ITEMS_LEFT' } } }); assert.match(left.result.structuredContent.note, /^저장하지 않았습니다.*meal_trash/);
  const gone = await call('meal_trash', KEY, { body: { result: { ok: true, kind: 'meal', id: ID, action: 'trash' } } }); assert.equal(gone.result.structuredContent.result.action, 'trash');
  for (const name of ['meals_get', 'meal_edit', 'meal_trash']) {
    const args = name === 'meals_get' ? { day: '2026-03-01' } : name === 'meal_edit' ? { ...KEY, slot: 'lunch' } : KEY;
    for (const code of ['CHANGED', 'NOT_FOUND', 'BAD_INPUT', 'NOT_ALLOWED', 'RATE_LIMITED', 'WRITE_OFF', 'DISCONNECTED']) { const { result } = await call(name, args, { status: 403, body: { message: code } }); assert.equal(result.isError, true); assert.match(result.content[0].text, new RegExp(`^${code}:`)); }
    assert.match((await call(name, args, { status: 400, body: { message: 'CHANGED' } })).result.content[0].text, /meals_get/);
    assert.match((await call(name, args, { lost: true })).result.content[0].text, /^UPSTREAM_UNAVAILABLE: 됐는지 알 수 없습니다/);
  }
});

test('식사 더하기: 양만 다르거나 음식이 절반 이상 겹치면 거의 같은 기록으로 알린다', () => {
  const row = (...items) => ({ id: ID, version: VERSION, items, kcal: 500, extra: 1 }), has = (items, ...names) => nearSame([row(...items)], names.map((name) => ({ name }))).length === 1;
  assert.deepEqual(nearSame([row('가상국 1그릇')], [{ name: '가상국 2그릇' }]), [{ id: ID, version: VERSION, items: ['가상국 1그릇'], kcal: 500 }]);
  for (const [items, ...names] of [[['가상국 한 그릇'], '가상 국 2그릇'], [['가상밥 200g', '가상국 1그릇'], '가상밥 1공기'], [['가상밥 1.5공기', '가상국'], '가상밥', '가상차 1잔']]) assert.equal(has(items, ...names), true, names.join());
  for (const [items, ...names] of [[['가상국 1그릇'], '가상밥 1그릇'], [['가', '나', '다'], '가'], [[], '가']]) assert.equal(has(items, ...names), false, names.join());
  for (const rows of [undefined, null, {}, [null], [{ id: 'x', items: ['가'] }]]) assert.deepEqual(nearSame(rows, [{ name: '가' }]), []); // DB가 앞 판이면 알리지 않을 뿐
});

test('식사 더하기: 저장은 그대로 하고, 답에 있던 기록과 고치는 길을 적는다', async () => {
  const { createBasketHandler } = await import('../../supabase/functions/basket-files/handler.ts');
  const add = async (check, again = false) => {
    const rpc = [], json = (d) => new Response(JSON.stringify(d));
    const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: { workspace_id: USER, role: 'owner' }, error: null }) };
    const admin = { from: () => b, rpc: async (fn, args) => { rpc.push(fn); return { data: { id: ID, version: VERSION, day: '2026-03-01', slot: 'lunch', items: ['가상국 2그릇'], total: {}, estimated: true, photos: 0, habit: '식사', again, action: 'create' }, error: null }; } };
    const fetch = async (url) => (url.endsWith('/oauth/userinfo') ? json({ sub: USER }) : json({ again: false, log_id: ID, day: '2026-03-01', ...check }));
    const res = await createBasketHandler(admin, { fetch, log: () => {}, env: { supabaseUrl: SB, anonKey: 'public-anon' } })(new Request(`${SB}/functions/v1/basket-files?action=mcp-attach`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'web2_meal_add', arguments: { day: '2026-03-01', slot: 'lunch', items: [food({ name: '가상국 2그릇' })] } }) }));
    return { rpc, result: (await res.json()).result };
  };
  const same = [{ id: USER, version: VERSION, items: ['가상국 1그릇'], kcal: 80 }], got = await add({ same_slot: same });
  assert.deepEqual([got.rpc, got.result.saved, got.result.already], [['app_mcp_life_commit'], true, same]);
  const told = lifeResult(got).structuredContent; assert.deepEqual(told.result.already, same); assert.match(told.note, /이미 있음.*meal_trash.*meals_get → meal_edit/);
  for (const r of [await add({}), await add({ same_slot: [{ ...same[0], items: ['가상밥'] }] }), await add({ same_slot: same }, true)]) { assert.equal(r.result.saved, true); assert.equal('already' in r.result, false); }
});

test('DB: 새 함수는 모두 INVOKER이고 문지기를 지나며, 표·정책·표 권한·지우기가 없다', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20270131006000_mcp_meal_edit.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.doesNotMatch(sql, /security definer/i); assert.doesNotMatch(sql, /create (table|policy|trigger)|disable row level|grant [^;]* on table|grant [^;]* to (anon|public|service_role)\b/i);
  assert.doesNotMatch(sql, /delete from public\.app_repeat_entries/);
  for (const name of ['web2_meals_get', 'web2_meal_edit', 'web2_meal_trash']) assert.ok(sql.includes(`private.app_mcp_write_gate('${name}')`), name);
});
