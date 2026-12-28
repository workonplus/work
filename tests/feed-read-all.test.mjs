import test from 'node:test';
import assert from 'node:assert/strict';
// 기능 점검 12/28 10번: 통화함·조직 주요 인물의 읽기는 600줄에서 끊기지 않는다. 텔레그램은 필요한 칸만, 정한 상한까지.
globalThis.window ||= {addEventListener() {}, KPTURuntime: null};
globalThis.document ||= {addEventListener() {}, querySelector: () => null, documentElement: {dataset: {}}};
const {readFeed, readPersonal, TELEGRAM_FIELDS} = await import('../app/feed-data.js');
const server = (n, source = 'call') => { const asks = []; return {asks, context: {read: () => ({workspace: {id: 'w'}, user: {id: 'u'}})}, api: async path => {
  const q = new URL('https://x.test' + path).searchParams, at = +q.get('offset'), limit = Math.min(1000, +q.get('limit')); asks.push(q);
  return Array.from({length: Math.max(0, Math.min(limit, n - at))}, (_, i) => ({id: `r${at + i}`, workspace_id: 'w', source, kind: 'personal', day: '2026-10-05'}));
}}; };

test('업무 통화·개인 통화: 120일 안의 줄을 끝까지 읽는다', async () => {
  const work = server(1730), mine = server(1201);
  const rows = await readFeed('call', work, '2026-10-06');
  assert.equal(rows.length, 1730); assert.equal(rows.at(-1).id, 'r1729'); assert.equal(new Set(rows.map(r => r.id)).size, 1730);
  assert.ok(work.asks.every(q => q.get('day') === 'gte.2026-06-08' && q.get('hidden_at') === 'is.null' && q.get('order') === 'day.desc,occurred_at.desc,id.desc'));
  const personal = await readPersonal(mine, '2026-10-06');
  assert.equal(personal.length, 1201); assert.ok(personal.every(r => r.box === 'personal'));
});

test('텔레그램: 정한 칸만, 상한에서 멈춘다. 한 쪽이 실패하면 일부만 보이지 않고 실패한다', async () => {
  const rt = server(9000, 'telegram'), rows = await readFeed('telegram', rt, '2026-10-06', {fields: TELEGRAM_FIELDS, max: 2000});
  assert.ok(rows.length >= 2000 && rows.length <= 2500, String(rows.length)); assert.ok(rt.asks.every(q => q.get('select') === TELEGRAM_FIELDS && !/raw_text|points/.test(q.get('select'))));
  const bad = server(1200); const api = bad.api; bad.api = async path => { if (/offset=500/.test(path)) throw new Error('x'); return api(path); };
  await assert.rejects(readFeed('call', bad, '2026-10-06'));
});
