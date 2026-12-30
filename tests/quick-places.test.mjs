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

// 새로고침·앱 닫기: 그 신호(pagehide)에 차례를 기다리던 일을 보낸다. 줄이 겹치는 일은 순서가 뒤집힐 수 있어 그대로 기다린다.
const leaving = [], listen = globalThis.addEventListener;
async function withLeave(run) {
  globalThis.addEventListener = (type, fn) => { if (type === 'pagehide') leaving.push(fn); };
  try { await run(() => { for (const fn of leaving) fn(); }); } finally { globalThis.addEventListener = listen; leaving.length = 0; }
}
test('화면을 떠나면 차례를 기다리던 다른 줄도 곧바로 보내고, 그 뒤 누른 것은 앞엣것이 모두 끝난 다음에 간다', () => withLeave(async leave => {
  const b = board({a: 1, b: 1, c: 1}), one = b.move({a: 2}), two = b.move({b: 2});
  await tick(); assert.equal(b.server.length, 1);
  leave(); await tick(); assert.equal(b.server.length, 2);
  const three = b.move({c: 2}); b.server[1].ok(); await two; await tick();
  assert.equal(b.server.length, 2, '먼저 누른 a가 아직 가는 중');
  b.server[0].ok(); await until(() => b.server.length === 3); b.server[2].ok(); await one; await three;
  assert.deepEqual([...b.shown], [['a', 2], ['b', 2], ['c', 2]]);
}));

test('화면을 떠나도 같은 줄을 두 번 옮긴 것은 차례를 건너뛰지 않는다', () => withLeave(async leave => {
  const b = board({a: 1, b: 1}), one = b.move({b: 2}), two = b.move({a: 2}), back = b.move({a: 1});
  await tick(); leave(); await tick(); assert.equal(b.server.length, 1);
  b.server[0].ok(); await until(() => b.server.length === 2); b.server[1].ok(); await until(() => b.server.length === 3); b.server[2].ok();
  await Promise.all([one, two, back]); assert.equal(b.shown.get('a'), 1);
}));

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

// ---- 남은 곳(2026-12-28): 폴더 이름·색·이름 순 정리, 노트 폴더 순서 ----
function folderDesk({deny = () => false} = {}) {
  const folders = [{id: 'f1', name: '가', color: null, item_sort: null, parent_id: null, sort_order: 1024}, {id: 'f2', name: '나', color: null, parent_id: null, sort_order: 2048}];
  const items = [{document_id: 'd1', folder_id: 'f1', sort_order: null}, {document_id: 'd2', folder_id: 'f1', sort_order: null}], note = {id: 'n1', order: null}, sent = [], seen = [];
  setFailReport(r => seen.push(r.text));
  const api = async (path, {body} = {}) => { sent.push(body); await tick(); if (deny(path, body)) throw new Error('거절'); return {ok: true}; };
  const notes = {inFolder: id => (id === 'f1' ? [note] : []), putOrder: (_, v) => { note.order = v; }, setOrder: async (_, v) => { sent.push({note: v}); await tick(); if (deny('note', v)) throw new Error('거절'); }};
  return {folders, items, note, sent, seen, moves: createQuickMoves({api, notes, state: () => ({workspace: 'w', items, folders})})};
}

test('업무 자료 폴더 이름·색: 바로 바뀌고, 이름이 거절돼도 그 사이 옮긴 자리는 그대로', async () => {
  const d = folderDesk({deny: (_, body) => body?.name === '새 이름'});
  const name = d.moves.renameFolder('f1', '새 이름'), move = d.moves.moveFolders([{id: 'f1', sort_order: 4096}]), color = d.moves.colorFolder('f1', 3);
  assert.deepEqual([d.folders[0].name, d.folders[0].sort_order, d.folders[0].color], ['새 이름', 4096, 3]);
  assert.equal((await name.job).ok, false); assert.ok((await move.job).ok && (await color.job).ok);
  assert.deepEqual([d.folders[0].name, d.folders[0].sort_order, d.folders[0].color], ['가', 4096, 3]);
  assert.equal(await color.undo(), true); assert.equal(d.folders[0].color, null); assert.deepEqual(d.sent.at(-1), {p_id: 'f1', p_color: null});
});

test('업무 자료 [이름 순으로 정리]: 파일·노트·정한 순서 표시가 바로 바뀌고, 노트만 거절되면 노트만 제자리, 그 사이 다른 폴더로 옮긴 자료는 그대로', async () => {
  const files = [{document_id: 'd2', sort_order: 1024}, {document_id: 'd1', sort_order: 2048}], rows = [{id: 'n1', order: 3072}];
  const d = folderDesk(), m = d.moves.orderInside('f1', files, rows);
  assert.deepEqual([d.items.map(x => x.sort_order), d.note.order, d.folders[0].item_sort], [[2048, 1024], 3072, 'manual']);
  assert.ok((await m.job).ok); assert.equal(await m.undo(), true);
  assert.deepEqual([d.items.map(x => x.sort_order), d.note.order, d.folders[0].item_sort], [[null, null], null, null]);
  const n = folderDesk({deny: path => path === 'note'}); assert.equal((await n.moves.orderInside('f1', files, rows).job).ok, false);
  assert.deepEqual([n.items.map(x => x.sort_order), n.note.order, n.folders[0].item_sort], [[2048, 1024], null, 'manual']);
  const all = folderDesk({deny: path => path.includes('app_library_folder_order')}), job = all.moves.orderInside('f1', files, rows).job;
  all.items[0] = {...all.items[0], folder_id: 'f2', sort_order: null}; await job;
  assert.deepEqual(all.items[0], {document_id: 'd1', folder_id: 'f2', sort_order: null}); assert.equal(all.items[1].sort_order, null);
});

test('노트 폴더 순서: 이어 바꿔도 누른 순서대로 들어가고, 거울 폴더에는 서버에 실제로 있는 위 폴더를 판으로 보낸다', async () => {
  const {createNoteFolderOrder} = await import('../app/note-folder-order.js');
  const run = async deny => {
    let folders = [{id: 'r', name: '맨 위', parent_id: null, sort_order: 0, record_role: 'work_root'}, ...['a', 'b', 'c'].map((id, i) => ({id, name: id, parent_id: 'r', sort_order: (i + 1) * 1024, record_role: 'work', record_ref: 'L' + id}))];
    const real = structuredClone(folders), sent = [], again = []; setFailReport(() => {});
    const api = async (path, {method = 'GET', body} = {}) => {
      await tick();
      if (method === 'GET') return [structuredClone(real.find(f => path.includes(`id=eq.${f.id}&`)))];
      if (!path.includes('app_note_work_folder_edit')) return {}; // 드라이브 맞추기 부탁
      sent.push(body); if (deny) throw new Error('거절');
      const f = real.find(x => x.id === body.p_folder); if (f.parent_id !== body.p_base.parent_id) throw new Error('WORK_FOLDER_CHANGED');
      Object.assign(f, {parent_id: body.p_target, sort_order: body.p_sort}); return {ok: true};
    };
    const order = createNoteFolderOrder({rt: {context: {read: () => ({workspace: {id: 'w'}})}, api}, scope: () => 'w', folders: () => folders, putFolder: (id, f) => { folders = folders.map(x => (x.id === id ? f(x) : x)); },
      nameOnly: () => [], adopt: async () => {}, render: () => {}, reread: () => again.push(1), open: () => {}, moved: () => {}});
    const line = () => folders.filter(f => f.parent_id === 'r').sort((x, y) => x.sort_order - y.sort_order).map(f => f.id).join('');
    order.step('c', -1); assert.equal(line(), 'acb'); order.step('c', -1); assert.equal(line(), 'cab');
    order.drop({id: 'b', parent: 'a', over: '', after: false}); assert.equal(line(), 'ca'); // 위 폴더까지 바뀜
    order.step('b', 1); order.drop({id: 'b', parent: 'r', over: 'c', after: false}); assert.equal(line(), 'bca'); // 앞 저장이 끝나기 전에 다시 밖으로
    await order.idle(); await writesSettled(); await tick();
    return {line: line(), sent, again: again.length, real};
  };
  const ok = await run(false); assert.equal(ok.line, 'bca'); assert.equal(ok.again, 0);
  assert.deepEqual(ok.sent.map(b => [b.p_folder, b.p_base.parent_id, b.p_target]), [['c', 'r', 'r'], ['c', 'r', 'r'], ['b', 'r', 'a'], ['b', 'a', 'r']]);
  assert.equal(ok.real.filter(f => f.parent_id === 'r').sort((x, y) => x.sort_order - y.sort_order).map(f => f.id).join(''), 'bca');
  const no = await run(true); assert.equal(no.line, 'abc'); assert.ok(no.again > 0);
});
