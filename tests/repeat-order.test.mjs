// 습관 순서 계산(app/repeat-order.mjs)과 저장(app/repeat-order-drag.js moveTrack): 가짜 값만, 서버는 메모리 흉내.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orderTracks, placeTrack, placeOf, keepOrder, planMove, GAP, SORT_MAX} from '../app/repeat-order.mjs';

const T = (id, sort, n = 0) => ({id, sort, created_at: `2026-10-01T00:00:${String(n).padStart(2, '0')}+00:00`});
const ids = rows => orderTracks(rows).map(t => t.id).join('');
const apply = (rows, step) => rows.map(t => (t.id === step.id ? (assert.equal(t.sort, step.from), {...t, sort: step.sort}) : t));
const run = (rows, steps) => steps.reduce(apply, rows);

test('차례: 같은 sort·빈 sort는 만든 때, 그것도 같으면 id로 늘 한 가지', () => {
  assert.equal(ids([T('c', 0, 3), T('b', 0, 2), T('a', 0, 1)]), 'abc');
  assert.equal(ids([{id: 'b', sort: null, created_at: 'x'}, {id: 'a', created_at: 'x'}, T('z', -1)]), 'zab');
});
test('옆 습관으로 적은 자리: 앞이 먼저, 없으면 뒤, 둘 다 없으면 맨 아래', () => {
  const rows = ['a', 'b', 'c', 'd'].map(id => ({id})), at = p => placeTrack(rows, 'c', p).map(t => t.id).join('');
  assert.equal(at({after: null, before: 'a'}), 'cabd');
  assert.equal(at({after: 'a', before: 'b'}), 'acbd');
  assert.equal(at({after: '없음', before: 'b'}), 'acbd');
  assert.equal(at({}), 'abdc');
  assert.deepEqual(placeOf(rows, 'a'), {after: null, before: 'b'});
  assert.equal(keepOrder([{id: 'a'}, {id: 'n'}, {id: 'b'}], [{id: 'b'}, {id: 'a'}]).map(t => t.id).join(''), 'ban');
});
test('모든 자리 옮기기(같은 값·붙은 값·벌어진 값·끝값): 결과가 맞고, 도중 어디서 끊겨도 원래 순서', () => {
  const sets = {
    '모두 0': [0, 0, 0, 0, 0], '붙은 값': [1, 2, 3, 4, 5], '섞임': [0, 0, 1, 1, 7], '벌어진 값': [1024, 2048, 3072, 4096, 5120],
    '큰 끝값': [SORT_MAX - 1, SORT_MAX, SORT_MAX, SORT_MAX, SORT_MAX], '작은 끝값': [-SORT_MAX, -SORT_MAX, 0, 5, 6], '양 끝': [-SORT_MAX, -SORT_MAX, 0, SORT_MAX, SORT_MAX],
  };
  for (const [name, values] of Object.entries(sets)) {
    const rows = values.map((v, i) => T('abcde'[i], v, i)), was = ids(rows);
    for (const id of was) for (let to = 0; to < 5; to++) {
      const rest = was.replace(id, ''), want = rest.slice(0, to) + id + rest.slice(to), place = {after: rest[to - 1] ?? null, before: rest[to] ?? null};
      const steps = planMove(rows, id, place);
      assert.equal(ids(run(rows, steps)), want, `${name} ${id}→${to}`);
      if (want === was) assert.deepEqual(steps, []);
      for (let cut = 0; cut < steps.length; cut++) assert.equal(ids(run(rows, steps.slice(0, cut))), was, `${name} ${id}→${to} ${cut}번째에서 끊김`);
      for (const s of steps) assert.ok(Number.isInteger(s.sort) && Math.abs(s.sort) <= SORT_MAX);
    }
  }
});
test('벌어진 뒤에는 한 줄만 고치고, 수백 번 옮겨도 범위 안·겹침 없음', () => {
  let rows = Array.from({length: 8}, (_, i) => T('abcdefgh'[i], (i + 1) * GAP, i)), more = 0;
  for (let n = 0; n < 1500; n++) {
    const order = ids(rows), id = order[(n * 5) % 8], rest = order.replace(id, ''), to = (n * 3) % 8, steps = planMove(rows, id, {after: rest[to - 1] ?? null, before: rest[to] ?? null});
    if (steps.length > 1) more++;
    rows = run(rows, steps);
    assert.equal(ids(rows), rest.slice(0, to) + id + rest.slice(to));
  }
  assert.ok(more < 200, `벌리기 ${more}번`);
  assert.equal(new Set(rows.map(t => t.sort)).size, 8);
});

// ---- 저장(메모리 서버): 두 기기·실패 ----
globalThis.window ??= globalThis;
function server(rows) {
  const S = {rows: rows.map(t => ({updated_at: '1', archived_at: null, ...t})), patches: 0, before: null};
  S.rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async (path, {method = 'GET', body} = {}) => {
    await new Promise(r => setTimeout(r, 0));
    const q = new URL('http://x' + path).searchParams, eq = k => q.get(k)?.replace(/^eq\./, '');
    if (method === 'GET') return structuredClone(orderTracks(S.rows));
    S.patches++; await S.before?.(S.patches);
    const row = S.rows.find(t => t.id === eq('id')); if (!row || (q.has('sort') && row.sort !== +eq('sort'))) return [];
    Object.assign(row, body); return [structuredClone(row)];
  }};
  return S;
}
const m = await import('../app/repeat-order-drag.js'), other = await import('../app/repeat-order-drag.js?다른기기');
test('저장: 도중에 다른 기기가 바꾸면 다시 읽어 그 위에 옮기고, 습관이 사라지거나 겹치지 않는다', async () => {
  const S = server(['a', 'b', 'c', 'd'].map((id, i) => T(id, 0, i)));
  S.before = n => { if (n === 2) S.rows.find(x => x.id === 'd').sort = -5; if (n === 2) S.rows.find(x => x.id === 'c').sort = 9; }; // 다른 기기가 끼어듦
  await m.moveTrack('a', {after: 'b', before: 'c'}, S.rt);
  assert.equal(ids(S.rows).length, 4);
  assert.match(ids(S.rows), /ba/);
  // 두 기기가 함께: 넷이 그대로 있고 순서 값이 겹치지 않는다.
  await Promise.all([m.moveTrack('d', {after: null, before: ids(S.rows)[0]}, S.rt), m.moveTrack('c', {}, S.rt)]);
  assert.equal([...ids(S.rows)].sort().join(''), 'abcd');
  assert.equal(ids(S.rows).at(-1), 'c');
});
test('두 기기가 엇갈려 잇달아 옮겨도 습관 수·이름이 그대로이고, 혼자 남은 마지막 옮기기는 뜻대로 된다', async () => {
  const S = server('abcde'.split('').map((id, i) => T(id, 0, i)));
  for (let n = 0; n < 40; n++) {
    const now = ids(S.rows), x = now[n % 5], y = now[(n * 3 + 1) % 5];
    await Promise.allSettled([m.moveTrack(x, {after: now.replace(x, '')[n % 4], before: null}, S.rt), other.moveTrack(y, {after: null, before: now.replace(y, '')[(n + 1) % 4]}, S.rt)]);
    assert.equal([...ids(S.rows)].sort().join(''), 'abcde');
  }
  const last = ids(S.rows); await other.moveTrack(last[4], {after: null, before: last[0]}, S.rt);
  assert.equal(ids(S.rows), last[4] + last.slice(0, 4));
});
test('저장 실패: 벌리던 도중이어도 서버 순서는 원래대로, 다음 저장은 다시 된다', async () => {
  const S = server(['a', 'b', 'c'].map((id, i) => T(id, i, i)));
  S.before = n => { if (n === 3) throw new Error('끊김'); };
  await assert.rejects(m.moveTrack('c', {after: 'a', before: 'b'}, S.rt), error => Array.isArray(error.rows));
  assert.equal(ids(S.rows), 'abc');
  await m.moveTrack('c', {after: 'a', before: 'b'}, S.rt);
  assert.equal(ids(S.rows), 'acb');
});
test('다시 챙기기: 맨 아래로 옮긴 뒤에 풀고, 옮기기가 실패하면 보관된 채', async () => {
  const S = server([T('a', 1), {...T('o', 2), archived_at: 'x'}, T('b', 3), T('c', 4)]);
  S.before = () => { throw new Error('끊김'); };
  await assert.rejects(m.unarchiveTrack('o', S.rt));
  assert.equal(S.rows.find(t => t.id === 'o').archived_at, 'x');
  S.before = null;
  await m.unarchiveTrack('o', S.rt);
  assert.equal(ids(S.rows), 'abco');
  assert.equal(S.rows.find(t => t.id === 'o').archived_at, null);
});
