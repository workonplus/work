// 드라이브 폴더 목록 이어 받기 계산(app/files-paged.mjs). 서버 답은 흉내(DB 함수 자체는 tests/auth-handoff/cloud-list-page-db.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readView, readAll, complete, viewRest, mergeWindow, PAGE } from '../app/files-paged.mjs';
import { fakePage } from './app-e2e/helpers/cloud-page-fake.mjs';
const where = { source: 'od', parent: 'BIG' };
const file = (i, o = {}) => ({ source: 'od', item_id: 'I!' + i, parent_id: 'BIG', name: `가짜 ${i}.${i % 2 ? 'jpg' : 'pdf'}`, is_folder: false, mime: 'x/y', size_bytes: i, modified_at: '2026-01-01T00:00:00Z', hash: null, ...o });
const make = n => Array.from({ length: n }, (_, i) => file(i + 1));
function serve(items) { const log = []; const call = async b => { const r = JSON.parse(JSON.stringify(fakePage(items, b))); log.push({ b, r }); return r; }; return { call, log }; }
const ids = v => v.rows.map(r => r.item_id);

test('첫 쪽: 보이는 만큼만 받고 전체 개수는 처음부터 맞다', async () => {
  const { call, log } = serve(make(12000));
  const v = await readView(call, where, { want: PAGE });
  assert.equal(v.rows.length, PAGE); assert.deepEqual(v.n, { folders: 0, files: 12000, images: 6000, locked: 0 });
  assert.equal(complete(v), false); assert.equal(viewRest(v), 12000 - PAGE); assert.equal(log.length, 1); assert.equal(v.paged, true);
});
test('다음 쪽: 바뀐 게 없으면 요청 하나, 그 쪽 줄만', async () => {
  const { call, log } = serve(make(1000));
  const v = await readView(call, where, { want: 200 }), w = await readView(call, where, { view: v, want: 500 });
  assert.equal(log.length, 2); assert.equal(log[1].r.rows.length, 300); assert.equal(new Set(ids(w)).size, 500);
});
test('다시 열기: 판이 같으면 줄이 오지 않고, 한 줄이 바뀌면 그 줄만 온다', async () => {
  const items = make(1000), { call, log } = serve(items);
  const v = await readView(call, where, { want: 400 });
  assert.equal(await readView(call, where, { view: v }), v); assert.equal(log.at(-1).r.same, true); assert.equal(log.at(-1).r.rows, undefined);
  items[1] = file(2, { name: '가짜 2 고침.pdf' });
  const w = await readView(call, where, { view: v });
  assert.equal(log.at(-1).r.rows.length, 1); assert.deepEqual(w.rows, (await readView(call, where, { want: 400 })).rows);
});
test('읽는 사이 생기고 지워져도 빠짐·겹침이 없다(끝까지 받은 것 = 서버의 지금)', async () => {
  const items = make(3000), { call } = serve(items);
  let turn = 0;
  const live = async b => { if (b.p_offset && turn++ < 8) { items.splice(turn * 3, 1); items.push(file(90000 + turn)); } return call(b); };
  const v = await readAll(live, where, { page: 250 });
  assert.deepEqual([...ids(v)].sort(), items.map(r => r.item_id).sort());
});
test('일부를 전부로 주지 않는다: 중간 쪽 실패·개수 어긋남·끝없이 바뀜은 던진다', async () => {
  const items = make(900), { call } = serve(items);
  await assert.rejects(readAll(async b => { if (b.p_offset >= 400) throw new Error('http_500'); return call(b); }, where, { page: 200 }), /http_500/);
  await assert.rejects(readAll(async b => { const r = await call(b); return b.p_offset ? { ...r, rows: r.rows.slice(1) } : r; }, where, { page: 200 }), /list_pages_invalid/);
  await assert.rejects(readAll(async b => { const r = await call(b); return b.p_offset ? { ...r, rows: [], size: 0 } : r; }, where, { page: 200 }), /list_pages_invalid/);
  let k = 0;
  await assert.rejects(readAll(async b => { items.push(file(50000 + ++k)); return call(b); }, where, { page: 200 }), /list_pages_busy/);
  await assert.rejects(readView(async () => [], where, { want: 200 }), /list_pages_invalid/, '함수가 다른 것을 주면 빈 폴더로 보지 않는다');
});
test('견준 답이 가진 줄과 안 맞으면 null — 처음부터 다시 받는다', () => {
  const rows = [{ item_id: 'a', h: '1' }, { item_id: 'b', h: '2' }], line = x => x;
  assert.equal(mergeWindow(rows, { size: 3, rows: [], gone: [] }, line), null);
  assert.equal(mergeWindow(rows, { size: 1, rows: [{ item_id: 'c', h: '3', at: 4 }], gone: ['1', '2'] }, line), null);
  assert.deepEqual(mergeWindow(rows, { size: 2, rows: [{ item_id: 'c', h: '3', at: 0 }], gone: ['1'] }, line).map(r => r.item_id), ['c', 'b']);
});
test('작은 폴더가 비었다 늘어도 견주기로 따라간다', async () => {
  const items = [], { call } = serve(items);
  let v = await readView(call, where, { want: PAGE }); assert.equal(v.total, 0); assert.equal(complete(v), true);
  items.push(...make(30)); v = await readView(call, where, { view: v }); assert.equal(v.rows.length, 30); assert.equal(v.paged, false);
  items.length = 0; v = await readView(call, where, { view: v }); assert.deepEqual(v.rows, []);
});
