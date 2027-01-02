// CC151-I('1초 안'): 사진 첫 쪽을 미리 묻고, 들어오면 바로 쓰고, 뒤에서 새로 물어 다를 때만 바꾸는 길(app/photos-first-page.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFirstPage, swapHead} from '../app/photos-first-page.mjs';

const page = (...ids) => ({items: ids.map(id => ({id})), next: null});
function world({pages, ready = true} = {}) {
  const on = new EventTarget(), s = {key: 'all taken_desc', owner: 'u:w', reads: 0, pages: [...pages]};
  s.first = createFirstPage({key: () => s.key, owner: () => s.owner, on, ready: async () => ready, read: async () => { s.reads++; const got = s.pages.shift(); if (got instanceof Error) throw got; return got; }});
  s.saved = (path, action) => on.dispatchEvent(Object.assign(new Event('kptu:api-saved'), {detail: {path, action}}));
  s.fire = name => on.dispatchEvent(new Event(name));
  return s;
}
test('미리 물은 쪽을 한 번 쓰고, 함께 새로 물어 같으면 그대로', async () => {
  const s = world({pages: [page('a'), page('a')]});
  await s.first.ask({ahead: true}); assert.equal(s.reads, 1);
  s.first.ask(); assert.equal(s.reads, 1, '이미 물은 것이 있으면 또 묻지 않는다');
  assert.deepEqual(await s.first.take(true), page('a'));
  assert.equal(s.reads, 2, '새 물음은 쓰는 그때 함께 나간다');
  assert.equal(await s.first.recheck(), null);
  assert.equal(s.first.take(true), null, '두 번 쓰지 않는다');
});
test('사본이 있는 기기는 연결 확인과 목록을 함께 묻고, 없는 기기는 확인한 뒤에 묻는다. 쓸 수 없다는 답이면 쓰지 않는다', async () => {
  const run = async (kept, ok) => {
    const order = []; let open;
    const first = createFirstPage({key: () => 'k', owner: () => 'o', on: new EventTarget(), keptBefore: async () => kept, ready: () => new Promise(done => { open = () => { order.push('ready'); done(ok); }; }), read: async () => { order.push('read'); return page('a'); }});
    const got = first.ask().then(() => 'page', () => 'no'); await new Promise(done => setTimeout(done, 5)); open(); return [...order, await got];
  };
  assert.deepEqual(await run(true, true), ['read', 'ready', 'page']);
  const late = await run(false, true); assert.equal(late[0], 'ready'); assert.equal(late.at(-1), 'page');
  assert.equal((await run(true, false)).at(-1), 'no'); assert.deepEqual(await run(false, false), ['ready', 'no']);
});
test('지난번에 연결을 쓸 수 없었으면 다음에는 확인한 뒤에 묻는다. 다시 쓸 수 있게 되면 또 함께 묻는다', async () => {
  let ok = false, reads = 0;
  const first = createFirstPage({key: () => 'k', owner: () => 'o', on: new EventTarget(), keptBefore: async () => true, ready: () => new Promise(done => setTimeout(done, 5, ok)), read: async () => { reads++; return page('a'); }});
  const go = async () => { first.drop(); await first.ask().catch(() => null); return reads; };
  assert.equal(await go(), 1); assert.equal(await go(), 1, '풀린 것을 알면 더 묻지 않는다'); ok = true; assert.equal(await go(), 2); assert.equal(await go(), 3);
});
test('새 쪽이 다르면 그 쪽을 한 번 준다', async () => {
  const s = world({pages: [page('a'), page('b', 'a')]});
  await s.first.ask({ahead: true}); await s.first.take(true);
  assert.deepEqual(await s.first.recheck(), page('b', 'a'));
  assert.equal(s.reads, 2); assert.equal(await s.first.recheck(), null);
});
test('swapHead: 앞만 새 쪽으로 바꾸고 옛 칸은 둔다 · 지워진 칸은 빠진다 · 이어지지 않으면 null', () => {
  const at = (...ns) => ns.map(n => ({id: 'p' + n, t: n})), newest = (a, b) => b.t - a.t;
  assert.deepEqual(swapHead(at(9, 8, 7, 6, 5, 4), at(10, 9, 8), newest), at(10, 9, 8, 7, 6, 5, 4));
  assert.deepEqual(swapHead(at(9, 8, 7, 6, 5, 4), at(9, 7, 6), newest), at(9, 7, 6, 5, 4));
  assert.deepEqual(swapHead(at(9, 8, 7), at(9, 7, 6), newest), at(9, 7, 6));
  assert.equal(swapHead(at(9, 8, 7), at(20, 19, 18), newest), null);
  assert.equal(swapHead(at(9, 8, 7), [], newest), null);
});
test('들어올 때 물은 쪽(미리 받기 아님)은 다시 묻지 않는다', async () => {
  const s = world({pages: [page('a')]});
  s.first.ask(); assert.deepEqual(await s.first.take(true), page('a'));
  assert.equal(await s.first.recheck(), null); assert.equal(s.reads, 1);
});
test('다른 거르기·다른 사람·이어 받는 쪽이면 쓰지 않는다', async () => {
  for (const change of [s => { s.key = 'video taken_desc'; }, s => { s.owner = 'x:w'; }]) {
    const s = world({pages: [page('a')]}); await s.first.ask({ahead: true}); change(s); assert.equal(s.first.take(true), null);
  }
  const s = world({pages: [page('a')]}); await s.first.ask({ahead: true}); assert.equal(s.first.take(false), null);
});
test('사진을 바꾸는 저장·사람 바뀜이면 버리고, 읽기 동작은 버리지 않는다', async () => {
  const od = '/functions/v1/onedrive-photos';
  for (const [act, kept] of [[s => s.saved(od, 'library'), true], [s => s.saved(od, 'whole-drive'), true], [s => s.saved('/rest/v1/app_notes', ''), true], [s => s.saved(od, 'photo-delete'), false], [s => s.saved(od, 'folder-toggle'), false], [s => s.fire('kptu:session-changed'), false]]) {
    const s = world({pages: [page('a')]}); await s.first.ask({ahead: true}); act(s); assert.equal(s.first.held(), kept);
  }
});
test('미리 받기가 실패했거나 연결이 없으면 들고 있지 않아, 들어올 때 처음부터 묻는다', async () => {
  const s = world({pages: [new Error('x'), page('a')]});
  await assert.rejects(s.first.ask({ahead: true})); await null; assert.equal(s.first.held(), false);
  s.first.ask(); assert.deepEqual(await s.first.take(true), page('a'));
  const off = world({pages: [], ready: false}); await assert.rejects(off.first.ask({ahead: true})); assert.equal(off.reads, 0);
});
test('새로 묻기가 실패하면 던진다(화면이 못 받았다고 말한다)', async () => {
  const s = world({pages: [page('a'), new Error('망')]});
  await s.first.ask({ahead: true}); assert.deepEqual(await s.first.take(true), page('a'));
  await assert.rejects(s.first.recheck(), /망/);
});
