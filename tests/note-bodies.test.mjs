import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoteBodies, carryBodies, hasBody, bodyAt, mergeNote, BODY_CHUNK } from '../app/note-bodies.mjs';
// NFT1(요청 4855번): 노트 글 나중에 채우기 — 순서·판 규칙.
const tick = () => new Promise(r => setTimeout(r, 2));
function fixture(n, { version = () => 'v1', fail = () => false, full = null } = {}) {
  let rows = Array.from({ length: n }, (_, i) => ({ id: 'n' + i, title: 't' + i, updated_at: 'v1', metadata: {} }));
  const asked = [], took = [], done = [];
  const bodies = createNoteBodies({ rowOf: id => rows.find(r => r.id === id), takeRow: row => { took.push(row.id); rows = rows.map(r => r.id === row.id ? { ...r, ...row } : r); },
    readBodies: async ids => { asked.push(ids); await tick(); if (fail(ids, asked.length)) throw new Error('x'); return ids.filter(id => version(id)).map(id => ({ id, updated_at: version(id), raw_text: '글 ' + id, doc: null })); },
    readRows: async ids => (full ? full(ids) : ids.map(id => ({ id, updated_at: 'v2', raw_text: '새 글', doc: null, title: '새 제목' }))), onDone: ok => done.push(ok) });
  bodies.track(rows);
  return { bodies, asked, took, done, rows: () => rows };
}
test('뒤 채우기는 묶음으로 모두 채우고 한 번 끝을 알린다', async () => {
  const f = fixture(BODY_CHUNK * 3 + 5); f.bodies.fill({ first: ['n250'] });
  assert.equal(f.asked[0][0], 'n250');
  while (!f.done.length) await tick();
  assert.deepEqual(f.done, [true]); assert.ok(f.rows().every(hasBody)); assert.equal(f.asked.length, 4); assert.ok(f.bodies.done());
});
test('need는 차례를 기다리지 않고 바로 묻고, 받는 중인 것은 다시 묻지 않는다', async () => {
  const f = fixture(900); f.bodies.fill(); const before = f.asked.length;
  assert.equal(await f.bodies.need(['n0', 'n899']), true);
  assert.deepEqual(f.asked[before], ['n899']);
  const n = f.asked.length; assert.equal(await f.bodies.need(['n899']), true); assert.equal(f.asked.length, n);
  assert.ok(hasBody(f.rows()[899]) && hasBody(f.rows()[0]));
});
test('own: 큰 묶음에 섞여 오는 중이어도 그것만 따로 묻는다', async () => {
  const f = fixture(90); f.bodies.fill(); const all = f.bodies.need(['n7'], { own: true }); assert.deepEqual(f.asked.at(-1), ['n7']); assert.equal(await all, true);
});
test('판이 다르면 글만 끼우지 않고 줄 전체를 새로 받는다', async () => {
  const f = fixture(3, { version: id => id === 'n1' ? 'v2' : 'v1' });
  assert.equal(await f.bodies.need(['n0', 'n1']), true);
  assert.deepEqual(f.took, ['n1']); assert.equal(f.rows()[1].title, '새 제목'); assert.equal(f.rows()[1].updated_at, 'v2'); assert.equal(f.rows()[0].raw_text, '글 n0');
});
test('서버에 없는 노트는 더 기다리지 않지만 글이 있는 척하지 않는다', async () => {
  const f = fixture(2, { version: id => id === 'n1' ? '' : 'v1' });
  f.bodies.fill(); while (!f.done.length) await tick();
  assert.deepEqual(f.done, [true]); assert.equal(hasBody(f.rows()[1]), false); assert.equal(await f.bodies.need(['n1']), false);
});
test('실패한 묶음은 한 번 더, 그래도 안 되면 끝(false) — need로 다시 받을 수 있다', async () => {
  let down = true; const f = fixture(5, { fail: () => down }); f.bodies.fill(); while (!f.done.length) await tick();
  assert.equal(f.asked.length, 2); assert.deepEqual(f.done, [false]); assert.equal(f.bodies.done(), false);
  down = false; assert.equal(await f.bodies.need(['n2']), true);
});
test('reset 뒤 늦게 온 답은 버린다', async () => {
  const f = fixture(2); const late = f.bodies.need(['n0']); f.bodies.reset(); assert.equal(await late, false); assert.equal(hasBody(f.rows()[0]), false); assert.deepEqual(f.done, []);
});
test('carryBodies: 같은 판만 이어 쓴다', () => {
  const got = carryBodies([{ id: 'a', updated_at: '1' }, { id: 'b', updated_at: '2' }, { id: 'c', updated_at: '1' }], [{ id: 'a', updated_at: '1', raw_text: '', doc: null }, { id: 'b', updated_at: '1', raw_text: '옛 글' }]);
  assert.equal(got[0].raw_text, ''); assert.equal(hasBody(got[1]), false); assert.equal(hasBody(got[2]), false);
});
// 글을 잃는 길 막기(요청 4855번 검토): 글의 판(body_at)은 updated_at과 따로 — 메타 쓰기 답(글 없음)이 판만 올려도 옛 글이 새 판인 척하지 않는다.
test('mergeNote: 글 없는 답은 판만 올리고 글의 판은 그대로 — 그 글은 쓸 수 없는 글', () => {
  const held = { id: 'a', updated_at: 'v1', raw_text: '옛 글', doc: null, metadata: {} };
  const after = mergeNote(held, { metadata: { pinned_at: 'x' }, updated_at: 'v2' });
  assert.equal(after.updated_at, 'v2'); assert.equal(bodyAt(after), 'v1'); assert.equal(hasBody(after), false);
  const same = mergeNote(held, { metadata: {}, updated_at: 'v1' }); assert.equal(hasBody(same), true);
  const full = mergeNote(after, { updated_at: 'v3', raw_text: '새 글', doc: null }); assert.equal(hasBody(full), true); assert.equal(bodyAt(full), 'v3');
  const light = mergeNote({ id: 'b', updated_at: 'v1' }, { updated_at: 'v2' }); assert.equal(Object.hasOwn(light, 'body_at'), false); assert.equal(bodyAt(light), null);
});
test('carryBodies: 판만 오른 옛 글은 새 판 줄로 넘기지 않는다', () => {
  const before = [mergeNote({ id: 'a', updated_at: 'v1', raw_text: '옛 글', doc: null }, { updated_at: 'v2' })];
  const got = carryBodies([{ id: 'a', updated_at: 'v2' }], before);
  assert.equal(Object.hasOwn(got[0], 'raw_text'), false);
  const kept = carryBodies([{ id: 'a', updated_at: 'v1' }], before); assert.equal(hasBody(kept[0]), true); assert.equal(kept[0].raw_text, '옛 글');
});
test('need: 판이 뒤처진 글(목록에서 다 받았다고 센 뒤)도 다시 받아 새 판 글로 바꾼다', async () => {
  const f = fixture(2, { version: id => (id === 'n0' ? 'v2' : 'v1') }); f.bodies.fill(); while (!f.done.length) await tick();
  const row = f.rows()[0]; Object.assign(row, mergeNote({ ...row, raw_text: '옛 글', doc: null, body_at: 'v1' }, { updated_at: 'v2' }));
  assert.equal(hasBody(row), false);
  assert.equal(await f.bodies.need(['n0']), true);
  const now = f.rows()[0]; assert.equal(now.raw_text, '글 n0'); assert.equal(bodyAt(now), 'v2'); assert.ok(hasBody(now));
});

test('join(이슈 4876번): 목록과 나란히 물은 글은 그 답을 쓰고 또 묻지 않으며, 답에 없던 노트만 다시 묻는다', async () => {
  const rows = new Map(['a', 'b', 'c'].map(id => [id, {id, updated_at: '1'}])), asked = [], done = [];
  const bodies = createNoteBodies({rowOf: id => rows.get(id), readRows: async () => [], takeRow() {}, onDone: ok => done.push(ok),
    readBodies: async ids => { asked.push(ids.slice()); return ids.map(id => ({id, updated_at: '1', raw_text: '글 ' + id, doc: null})); }});
  bodies.track([...rows.values()]);
  let give; const given = new Promise(r => { give = r; });
  bodies.join(['a', 'b'], given); bodies.fill({first: ['a', 'b']});
  assert.deepEqual(asked, [['c']], '미리 물은 a·b는 또 묻지 않는다');
  const need = bodies.need(['b']);
  give([{id: 'a', updated_at: '1', raw_text: '글 a', doc: null}]);
  assert.equal(await need, true);
  assert.deepEqual(asked, [['c'], ['b']]);
  assert.equal(bodies.done(), true); await new Promise(r => setTimeout(r)); assert.deepEqual(done, [true]);
});
test('join: 미리 물은 읽기가 실패해도 여느 묶음처럼 다시 묻는다', async () => {
  const row = {id: 'a', updated_at: '1'}, asked = [];
  const bodies = createNoteBodies({rowOf: () => row, readRows: async () => [], takeRow() {}, readBodies: async ids => { asked.push(ids); return [{id: 'a', updated_at: '1', raw_text: '글', doc: null}]; }});
  bodies.track([row]); bodies.join(['a'], Promise.reject(new Error('합성 실패'))); bodies.fill();
  assert.equal(await bodies.need(['a']), true); assert.equal(asked.length, 1); assert.equal(row.raw_text, '글');
});
