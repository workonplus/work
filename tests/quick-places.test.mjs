// UI-바로반영(요청 #3885): 여럿의 자리를 한 번에 바꾸는 일(폴더로 옮기기·순서 끌기)의 공용 바탕(app/quick-places.js)과 업무 자료 옮기기(app/library-quick-move.js).
// 화면 시험은 tests/app-e2e/move-at-once.spec.mjs(흉내 서버가 답을 붙잡음·거절).
import test from 'node:test';
import assert from 'node:assert/strict';

const {createPlaces} = await import('../app/quick-places.js');
const {createQuickMoves} = await import('../app/library-quick-move.js');
const {setFailReport, writesSettled} = await import('../app/quick-act-core.mjs');
const {setNoteOrder, setNotePinned} = await import('../app/basket-data.js');
const tick = () => new Promise(r => setTimeout(r, 0));
const until = async fn => { for (let i = 0; i < 200 && !fn(); i++) await tick(); assert.ok(fn()); };

function board(start) {
  const shown = new Map(Object.entries(start)), server = [], seen = [];
  setFailReport(r => seen.push(r));
  let reads = 0;
  const spots = createPlaces({name: 't', reload: async () => { reads++; }}), line = spots.lane(id => shown.get(id), (id, v) => shown.set(id, v));
  const move = to => spots.act(line, new Map(Object.entries(to)), () => new Promise((resolve, reject) => server.push({
    ok: failed => { for (const [id, v] of Object.entries(to)) if (!failed?.includes(id)) line.places.set(id, v); resolve({failed}); }, no: reject})), {fail: e => '까닭: ' + e.message});
  return {shown, server, seen, move, reads: () => reads, line};
}

test('놓으면 화면이 먼저 바뀌고, 이어 옮긴 다른 줄도 버리지 않고 누른 순서대로 하나씩 보낸다', async () => {
  const b = board({a: 1, b: 1});
  const one = b.move({a: 2}), two = b.move({b: 3});
  assert.deepEqual([...b.shown], [['a', 2], ['b', 3]]);
  await tick(); assert.equal(b.server.length, 1);
  b.server[0].ok(); await until(() => b.server.length === 2); b.server[1].ok();
  assert.ok((await one).ok && (await two).ok);
  await writesSettled(); await until(() => b.reads() > 0 && !b.line.places.size);
});

test('거절되면 서버에 있는 자리로 돌리고 까닭을 알린다. 그 뒤 또 옮긴 줄은 건드리지 않는다', async () => {
  const b = board({a: 1, b: 1});
  const one = b.move({a: 2, b: 2}), two = b.move({a: 5});
  await tick(); b.server[0].no(new Error('막힘'));
  assert.equal((await one).ok, false);
  assert.deepEqual([...b.shown], [['a', 5], ['b', 1]]);
  assert.equal(b.seen[0].text, '까닭: 막힘');
  await until(() => b.server.length === 2); b.server[1].no(new Error('또')); await two;
  assert.equal(b.shown.get('a'), 1, '처음 자리(서버에 있는 자리)로');
});

test('일부만 거절되면 그것만 제자리로, [다시 시도]는 같은 일을 다시 보낸다', async () => {
  const b = board({a: 1, b: 1});
  const one = b.move({a: 2, b: 2}); await tick(); b.server[0].ok(['b']);
  assert.ok((await one).ok); assert.deepEqual([...b.shown], [['a', 2], ['b', 1]]);
  const two = b.move({b: 7}); await until(() => b.server.length === 2); b.server[1].no(new Error('x')); await two;
  assert.equal(b.shown.get('b'), 1);
  b.seen.at(-1).retry(); assert.equal(b.shown.get('b'), 7);
  await until(() => b.server.length === 3); b.server[2].ok(); await writesSettled(); assert.equal(b.shown.get('b'), 7);
});

// 업무 자료 표 흉내: 폴더 줄 PATCH, 자료 연결 줄 POST·PATCH·DELETE.
function library({deny = () => false} = {}) {
  const items = [{document_id: 'd1', folder_id: 'f1'}], folders = [{id: 'f1', parent_id: null, sort_order: 1024}, {id: 'f2', parent_id: null, sort_order: 2048}], real = new Map([['d1', 'f1']]), calls = [];
  setFailReport(() => {});
  const api = async (path, {method = 'GET', body} = {}) => {
    calls.push(method); await tick();
    if (deny(path, method, body)) throw Object.assign(new Error('거절'), {status: 400});
    if (path.includes('app_library_folders')) return null;
    const id = /document_id=(?:eq\.|in\.\()([^&)]+)/.exec(path)?.[1];
    if (method === 'POST') { const r = [body].flat(); for (const x of r) real.set(x.document_id, x.folder_id); return null; }
    if (method === 'PATCH') { for (const x of id.split(',')) real.set(x, body.folder_id); return id.split(',').map(document_id => ({document_id})); }
    if (method === 'DELETE') { for (const x of id.split(',')) real.delete(x); return id.split(',').map(document_id => ({document_id})); }
    return [];
  };
  return {items, folders, real, calls, moves: createQuickMoves({api, state: () => ({workspace: 'w', items, folders})}), at: id => items.find(x => x.document_id === id)?.folder_id || null};
}

test('업무 자료: 폴더로 옮기고 이어 폴더 밖으로 — 화면은 바로, 서버는 순서대로, 되돌리기는 마지막 자리로', async () => {
  const l = library(), one = l.moves.moveItems(['d1', 'd2'], 'f2');
  assert.deepEqual([l.at('d1'), l.at('d2')], ['f2', 'f2']); assert.equal(l.real.get('d1'), 'f1');
  const two = l.moves.moveItems(['d2'], null); assert.equal(l.at('d2'), null);
  assert.ok((await one.job).ok && (await two.job).ok);
  assert.deepEqual([...l.real], [['d1', 'f2']]);
  assert.equal(await two.undo(), true); assert.equal(l.at('d2'), 'f2'); assert.equal(l.real.get('d2'), 'f2');
  assert.equal(await one.undo(), true); assert.equal(l.at('d1'), 'f1'); assert.equal(l.at('d2'), null); assert.deepEqual([...l.real], [['d1', 'f1']]);
});

test('업무 자료: 사진 묶음은 하나라도 거절되면 모두 이전 자리로', async () => {
  const l = library({deny: (path, method, body) => method === 'POST' && body.document_id === 'd3'});
  const m = l.moves.moveItems(['d1', 'd2', 'd3'], 'f2', {all: true}), r = await m.job;
  assert.equal(r.ok, false); assert.deepEqual([l.at('d1'), l.at('d2'), l.at('d3')], ['f1', null, null]); assert.deepEqual([...l.real], [['d1', 'f1']]);
});

test('업무 자료: 폴더를 안으로 옮기고 거절되면 제자리', async () => {
  const l = library({deny: (path, method, body) => body?.parent_id === 'f1'});
  const m = l.moves.moveFolders([{id: 'f2', parent_id: 'f1', sort_order: 0}]);
  assert.equal(l.folders[1].parent_id, 'f1'); assert.equal((await m.job).ok, false);
  assert.deepEqual({...l.folders[1]}, {id: 'f2', parent_id: null, sort_order: 2048});
});

test('같은 노트의 고정과 순서를 이어 눌러도 뒤 쓰기가 앞 것을 지우지 않는다', async () => {
  const row = {id: 'n1', updated_at: '2026-12-27T00:00:00Z', metadata: {}};
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async (path, {method = 'GET', body} = {}) => { const now = structuredClone(row); await tick(); if (method === 'PATCH') { Object.assign(row, structuredClone(body)); return [structuredClone(row)]; } return [now]; }};
  await Promise.all([setNotePinned({id: 'n1'}, true, rt, new Date('2026-12-27T01:00:00Z')), setNoteOrder({id: 'n1'}, 2048, rt)]);
  assert.deepEqual(row.metadata, {pinned_at: '2026-12-27T01:00:00.000Z', order: 2048});
});

test('노트 순서 저장 모듈: 순서와 폴더 정렬을 함께 바꾸고, 거절되면 둘 다 제자리', async () => {
  const {createNoteOrder} = await import('../app/note-order.js');
  const run = async deny => {
    let notes = [{id: 'n1', metadata: {order: 1024}}, {id: 'n2', metadata: {folder: '가'}}], sort = 'changed', again = 0; const sent = [];
    const api = async (path, {method = 'GET', body} = {}) => { await tick(); if (method === 'GET') return [{id: 'x', updated_at: 'a', metadata: {}}]; sent.push(body); if (deny) throw new Error('거절'); return path.includes('app_note_folder_set_sort') ? {ok: true, id: body.p_id, note_sort: body.p_sort} : [{id: 'x', updated_at: 'a', metadata: body.metadata}]; };
    const apply = createNoteOrder({rt: {context: {read: () => ({workspace: {id: 'w'}})}, api}, scope: () => 'w', note: id => notes.find(n => n.id === id), putNote: (id, f) => { notes = notes.map(n => (n.id === id ? f(n) : n)); },
      sortOf: () => sort, putSort: (_, v) => { sort = v; }, tableFolder: () => ({}), render: () => {}, reread: () => { again++; }, moved: () => {}});
    apply([{id: 'n2', order: 512}], 'f1');
    assert.deepEqual([notes[1].metadata, sort], [{folder: '가', order: 512}, 'manual']); // 서버 답 전
    await writesSettled(); await tick();
    return {notes, sort, again, sent};
  };
  const ok = await run(false); assert.deepEqual([ok.notes[1].metadata.order, ok.sort, ok.again, ok.sent.length], [512, 'manual', 0, 2]);
  const no = await run(true); assert.deepEqual([no.notes[1].metadata, no.sort, no.again], [{folder: '가'}, 'changed', 1]);
});
