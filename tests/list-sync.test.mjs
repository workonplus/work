// 목록 판 견주기(요청 #4954, app/list-sync.mjs, 약속 docs/design/list-sync.md). 가짜 서버가 요청과 답 바이트를 센다. 네트워크 없음.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {selectRows, stampLists, budgetTables} from './app-e2e/helpers/speed-real-data.mjs';

const listeners = {};
globalThis.window = {addEventListener: (name, fn) => (listeners[name] ||= []).push(fn)};
const fire = name => (listeners[name] || []).forEach(fn => fn({}));
const {LISTS, readList, listSyncState, sortRows, stampOf} = await import('../app/list-sync.mjs');
const {readNoteFolders, updateNoteFolder, setNoteFolderColor} = await import('../app/note-folders-data.js');
const {readLibraryFolders, readLibraryFolderItems} = await import('../app/library-folder-data.js');
const {viewFirstReadPaths} = await import('../app/view-first-reads.mjs');

const WS = '11111111-2222-4333-8444-555555555555', WS2 = '21111111-2222-4333-8444-555555555555';
const uid = (c, n) => `${c}${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;
const HEX = '0123456789abcdef';
// 시계: 2초 규칙을 시험이 정한 시각으로 본다.
let clock = 1_000_000; Date.now = () => clock;
const wait = ms => { clock += ms; };
const refuse = (status, message, code = '') => Object.assign(new Error(message), {status, code});

function world({marks = true, rows = 40} = {}) {
  const tables = {
    app_note_folders: Array.from({length: rows}, (_, i) => ({id: uid(HEX[i % 16], i), workspace_id: WS, parent_id: null, name: `폴더 ${i}`, sort_order: i % 7, created_at: `2026-10-01T00:00:${String(i % 60).padStart(2, '0')}+00:00`, updated_at: 'x',
      record_role: null, record_ref: null, color: null, note_sort: null, props_def: i % 3 ? null : [{id: 'p', options: ['하나']}], table_view: null})),
    app_library_folders: Array.from({length: 20}, (_, i) => ({id: uid(HEX[i % 16], i), workspace_id: WS, project_id: null, parent_id: null, name: `자료 폴더 ${i}`, sort_order: i, created_at: '2026-10-01T00:00:00+00:00', color: null, item_sort: null})),
    app_library_folder_items: Array.from({length: 2500}, (_, i) => ({document_id: uid(HEX[i % 16], i), workspace_id: WS, folder_id: uid('a', 1), sort_order: null, moved_at: 'x'})),
  };
  const state = {tables, marks, log: [], before: null, fail: null, bytes: 0, user: 'u1', ws: WS, epoch: 1};
  const visible = () => Object.fromEntries(Object.entries(tables).map(([t, list]) => [t, list.filter(r => r.workspace_id === state.ws && !r.deleted_at)]));
  const order = {app_note_folders: LISTS.note_folders.order, app_library_folders: LISTS.library_folders.order, app_library_folder_items: LISTS.library_items.order};
  const api = async (path, options = {}) => {
    const url = new URL(path, 'https://x.invalid'), table = url.pathname.replace('/rest/v1/', '');
    state.log.push({path, table, options, q: Object.fromEntries(url.searchParams)});
    const turn = state.log.length;
    await new Promise(r => setTimeout(r, 1));
    if (options.expectedSessionEpoch != null && options.expectedSessionEpoch !== state.epoch) throw Object.assign(new Error('로그인 바뀜'), {code: 'session_changed'});
    state.before?.({path, table, turn, url});
    if (state.fail) throw state.fail;
    if ((options.method || 'GET') !== 'GET' && !options.readOnly) { const out = state.write?.(path, options); fire('kptu:api-saved'); return out; }
    if (table === 'rpc/app_list_stamp') { if (!state.marks) throw refuse(404, 'Could not find the function', 'PGRST202'); return answer(stampLists(visible(), options.body.p_lists)); }
    const select = url.searchParams.get('select');
    if (!state.marks && state.marks !== null && /_mark/.test(select)) throw refuse(400, `column ${table}.${table}_mark does not exist`);
    const live = visible();
    if (table in live) live[table] = sortRows(live[table], url.searchParams.get('order')?.startsWith('document_id') || /^id\.asc/.test(url.searchParams.get('order')) ? [[LISTS_KEY[table], 'text']] : order[table]);
    return answer(selectRows(live, table, url.searchParams, {marks: !!state.marks}));
  };
  const LISTS_KEY = {app_note_folders: 'id', app_library_folders: 'id', app_library_folder_items: 'document_id'};
  const answer = value => { const text = JSON.stringify(value); state.bytes += Buffer.byteLength(text); return JSON.parse(text); };
  const rt = {api, context: {read: () => (state.ws ? {user: {id: state.user}, workspace: {id: state.ws}} : null)}, session: {epoch: () => state.epoch}};
  window.KPTURuntime = rt;
  const strip = (table, fields) => sortRows(visible()[table], order[table]).map(r => Object.fromEntries(fields.map(f => [f, r[f]])));
  const NF = ['id', 'parent_id', 'name', 'sort_order', 'created_at', 'record_role', 'record_ref', 'color', 'note_sort', 'props_def', 'table_view'];
  return {state, rt, tables, take: () => state.log.splice(0), folders: async () => { const got = await readNoteFolders(rt); assert.equal(got.ready, true); return got.folders; }, truth: () => strip('app_note_folders', NF),
    find: (table, id) => tables[table].find(r => (r.id || r.document_id) === id), libFolders: () => readLibraryFolders(rt.api, WS), libItems: () => readLibraryFolderItems(rt.api, WS),
    libTruth: () => strip('app_library_folders', ['id', 'project_id', 'parent_id', 'name', 'sort_order', 'created_at', 'color', 'item_sort']), itemTruth: () => strip('app_library_folder_items', ['document_id', 'folder_id', 'sort_order'])};
}
// 순서 값이 모두 같은 줄의 차례는 서버도 정하지 않는다: 줄 내용은 id로 맞춰 보고, 순서는 (sort_order, created_at)이 커지기만 하는지 본다.
const byId = rows => [...rows].sort((a, b) => ((a.id || a.document_id) < (b.id || b.document_id) ? -1 : 1));
const equalLists = (got, want) => { assert.deepEqual(byId(got), byId(want)); assert.deepEqual(got.map(r => [r.sort_order, r.created_at]), want.map(r => [r.sort_order, r.created_at])); };
const tablesOf = log => log.map(l => l.table);
beforeEach(() => wait(60_000));

test('처음은 전부 한 번, 바뀐 것이 없으면 둘째부터 판 요청 하나뿐 — 답은 같다', async () => {
  const w = world();
  const first = await w.folders(); equalLists(first, w.truth());
  assert.deepEqual(tablesOf(w.take()), ['app_note_folders']);
  assert.ok(first.every(r => !Object.keys(r).some(k => /_mark$/.test(k))), '지문 칸은 화면에 주지 않는다');
  for (let i = 0; i < 3; i++) {
    wait(5000); w.state.bytes = 0; const again = await w.folders();
    assert.deepEqual(again, first); const log = w.take();
    assert.deepEqual(tablesOf(log), ['rpc/app_list_stamp']); assert.deepEqual(log[0].options.body, {p_lists: ['note_folders']}); assert.equal(log[0].options.readOnly, true, '읽기를 저장으로 알리지 않는다');
    assert.ok(w.state.bytes < 700, `${w.state.bytes}`);
  }
});

test('한 줄 바뀜·사라짐·생김: 판 + 그 칸의 지문 + 그 줄만 받고 서버와 같다', async () => {
  const w = world(); await w.folders(); w.take();
  const step = async (change, tables, ids) => {
    wait(5000); change(); const got = await w.folders(); equalLists(got, w.truth());
    const log = w.take(); assert.deepEqual(tablesOf(log), tables);
    if (tables.length > 1) { assert.match(log[1].path, /&id=gte\.[0-9a-f]0000000-0000-0000-0000-000000000000/); assert.match(log[1].path, /select=id,app_note_folders_mark&/); }
    if (ids) assert.equal(log[2].q.id, `in.(${ids.join(',')})`);
  };
  const S = 'rpc/app_list_stamp', F = 'app_note_folders';
  await step(() => { w.find(F, uid('3', 3)).name = '새 이름'; }, [S, F, F], [uid('3', 3)]);
  await step(() => { w.find(F, uid('f', 15)).sort_order = 0; }, [S, F, F], [uid('f', 15)]); // 마지막 칸(f)은 위 끝이 없다
  await step(() => { w.find(F, uid('5', 5)).deleted_at = 'now'; }, [S, F]); // 휴지통
  await step(() => { delete w.find(F, uid('5', 5)).deleted_at; }, [S, F, F], [uid('5', 5)]); // 되살리기
  await step(() => { w.tables[F].splice(w.tables[F].findIndex(r => r.id === uid('7', 7)), 1); }, [S, F]); // 아주 지움
  await step(() => { w.tables[F].push({...w.find(F, uid('0', 0)), id: uid('9', 900), name: '새 폴더', sort_order: 3}); }, [S, F, F], [uid('9', 900)]);
});

test('고친 시각이 그대로인데 목록에 안 보이는 칸만 바뀐 줄도 잡아 다시 맞춘다', async () => {
  const w = world(); await w.folders(); w.take(); wait(5000);
  w.find('app_note_folders', uid('2', 2)).hidden_state = 'x';
  await w.folders(); assert.equal(w.take().length, 3); wait(5000);
  await w.folders(); assert.equal(w.take().length, 1);
});

test('두 줄의 값을 맞바꿔도(합이 상쇄될 듯한 바뀜) 놓치지 않고, 합만 다르고 다른 칸이 없으면 전부 다시 읽는다', async () => {
  const w = world(); await w.folders(); w.take(); wait(5000);
  const a = w.find('app_note_folders', uid('1', 1)), b = w.find('app_note_folders', uid('1', 17)); [a.name, b.name] = [b.name, a.name];
  equalLists(await w.folders(), w.truth()); assert.equal(w.take().length, 3);
  wait(5000); a.name = '또 바뀜';
  const real = w.rt.api; let lie = true; const held = stampOf([], 'x', 'id'); assert.equal(held.x, '0');
  w.rt.api = async (path, o) => { const got = await real(path, o); if (lie && /app_list_stamp/.test(path)) { lie = false; const s = got.note_folders; return {note_folders: {...s, b: listCells(w)}}; } return got; };
  equalLists(await w.folders(), w.truth()); w.rt.api = real;
  const log = w.take(); assert.deepEqual(tablesOf(log), ['rpc/app_list_stamp', 'app_note_folders']); assert.match(log[1].path, /limit=2000$/);
});
// 앱이 지금 들고 있는 칸별 합(= 바뀌기 전 서버의 칸별 합): 칸은 같은데 전체 합만 다른 판을 지어내는 데 쓴다.
let lastCells = null;
function listCells(w) { const row = w.find('app_note_folders', uid('1', 1)), now = row.name; row.name = '폴더 17'; lastCells = stampLists({app_note_folders: w.tables.app_note_folders}, ['note_folders']).note_folders.b; row.name = now; return lastCells; }

test('견주는 사이 또 바뀌면 한 번 더, 그래도 다르면 전부 다시 읽는다', async () => {
  for (const times of [1, 9]) {
    const w = world(); await w.folders(); w.take(); wait(5000);
    w.find('app_note_folders', uid('4', 4)).name = '첫 바뀜';
    let n = 0; w.state.before = ({url, table}) => { if ((/^in\./.test(url.searchParams.get('id') || '') || (times > 1 && /stamp/.test(table))) && n < times) { n++; w.find('app_note_folders', uid('4', 4)).name = `사이에 바뀜 ${n}`; } };
    const got = await w.folders(), log = w.take(); w.state.before = null;
    equalLists(got, w.truth());
    assert.equal(log.filter(l => l.table === 'rpc/app_list_stamp').length, 2);
    assert.equal(/limit=2000$/.test(log.at(-1).path), times === 9, times === 9 ? '두 번 해도 다르면 전부' : '한 번 더로 끝');
  }
});

test('쪽이 여럿인 목록(연결 줄 2,500): 처음은 이어 읽고, 한 줄 옮기면 그 줄만', async () => {
  const w = world(); const first = await w.libItems(); assert.deepEqual(first, w.itemTruth()); w.take();
  wait(5000); w.find('app_library_folder_items', uid('c', 12)).folder_id = uid('b', 2);
  assert.deepEqual(await w.libItems(), w.itemTruth());
  const log = w.take(); assert.equal(log.length, 3); assert.equal(log[2].q.document_id, `in.(${uid('c', 12)})`);
  // 많이 바뀌면(절반 넘게) 줄마다 묻지 않고 전부.
  wait(5000); for (const r of w.tables.app_library_folder_items) r.folder_id = uid('d', 3);
  assert.deepEqual(await w.libItems(), w.itemTruth()); assert.ok(w.take().every(l => !/in\./.test(l.path)));
});

test('같은 때 여러 곳이 읽으면 요청 한 벌, 다른 목록의 판은 한 요청으로 묶는다', async () => {
  const w = world(); const three = await Promise.all([w.folders(), w.folders(), w.folders()]);
  assert.equal(w.take().length, 1); assert.deepEqual(three[0], three[1]); assert.notEqual(three[0][0], three[1][0], '받는 쪽마다 새 사본');
  await Promise.all([w.libFolders(), w.libItems()]); w.take(); wait(5000);
  await Promise.all([w.folders(), w.libFolders(), w.libItems(), w.libFolders()]);
  const log = w.take(); assert.equal(log.length, 1); assert.deepEqual(log[0].options.body.p_lists.sort(), ['library_folders', 'library_items', 'note_folders']);
});

test('방금(2초) 물은 판은 다시 묻지 않지만, 이 탭이 저장하면 바로 다시 묻는다', async () => {
  const w = world(); await w.folders(); w.take(); wait(1500); await w.folders(); assert.equal(w.take().length, 0);
  fire('kptu:api-saved'); await w.folders(); assert.deepEqual(tablesOf(w.take()), ['rpc/app_list_stamp']);
  wait(2100); await w.folders(); assert.equal(w.take().length, 1);
  // 저장 바로 뒤 읽기에는 방금 저장한 값이 보인다.
  w.state.write = (path, o) => { Object.assign(w.find('app_note_folders', uid('6', 6)), o.body); return [{id: uid('6', 6), ...o.body}]; };
  await updateNoteFolder(uid('6', 6), {name: '저장한 이름'}, w.rt);
  assert.equal((await w.folders()).find(r => r.id === uid('6', 6)).name, '저장한 이름');
});

test('거절되거나 답을 잃은 저장 뒤에도 다시 묻는다(다른 기기가 먼저 고친 줄이 그대로 남지 않게)', async () => {
  const w = world(); await w.folders(); w.take(); wait(500);
  w.find('app_note_folders', uid('6', 6)).name = '다른 기기 이름';
  const real = w.rt.api; w.rt.api = (path, o) => (o?.method === 'POST' && !o.readOnly ? Promise.reject(refuse(409, 'x')) : real(path, o));
  await assert.rejects(setNoteFolderColor(uid('6', 6), 3, w.rt)); w.rt.api = real;
  assert.equal((await w.folders()).find(r => r.id === uid('6', 6)).name, '다른 기기 이름');
});

test('읽는 사이 저장하면, 저장 뒤 읽기는 앞 읽기에 붙지 않고 새로 묻고, 늦게 온 앞 답이 한 벌을 덮지 않는다', async () => {
  const w = world(); await w.folders(); w.take(); wait(5000);
  const real = w.rt.api; let open; const gate = new Promise(r => { open = r; }); let held = false;
  w.rt.api = async (path, o) => { const got = await real(path, o); if (!held && /app_list_stamp/.test(path)) { held = true; await gate; } return got; }; // 앞 읽기의 판은 저장 전 것
  const early = w.folders(); await new Promise(r => setTimeout(r, 10));
  w.find('app_note_folders', uid('6', 6)).name = '사이에 저장'; fire('kptu:api-saved');
  assert.equal((await w.folders()).find(r => r.id === uid('6', 6)).name, '사이에 저장');
  open(); await early; w.rt.api = real; w.take();
  assert.equal((await w.folders()).find(r => r.id === uid('6', 6)).name, '사이에 저장'); assert.equal(w.take().length, 0, '새로 물은 것이 한 벌');
});

test('주인이 바뀌면 앞 사람 줄이 남지 않고, 도는 중에 바뀌면 섞이지 않는다. 같은 사람의 로그인 이어 가기는 그대로', async () => {
  const w = world(); await w.folders(); w.take(); fire('kptu:session-changed'); wait(5000);
  await w.folders(); assert.deepEqual(tablesOf(w.take()), ['rpc/app_list_stamp'], '같은 사람이면 한 벌을 지킨다');
  Object.assign(w.state, {ws: WS2, user: 'u2', epoch: 2}); w.tables.app_note_folders.push({...w.find('app_note_folders', uid('0', 0)), id: uid('0', 777), workspace_id: WS2, name: '둘째 사람'}); fire('kptu:session-changed');
  assert.deepEqual((await w.folders()).map(r => r.name), ['둘째 사람']); assert.match(w.take()[0].path, new RegExp(WS2));
  // 첫 사람이 견주는 도중 로그인이 바뀜
  const v = world(); await v.folders(); wait(5000); v.find('app_note_folders', uid('1', 1)).name = 'x';
  v.state.before = ({table}) => { if (table === 'rpc/app_list_stamp') Object.assign(v.state, {ws: WS2, user: 'u2', epoch: 2}); };
  await assert.rejects(readList('note_folders', {rt: v.rt}), {code: 'session_changed'});
  v.state.before = null; assert.deepEqual(await v.folders(), []);
  v.state.ws = null; assert.equal(await readList('note_folders', {rt: v.rt}), null);
  // 자료실: 앱이 연 작업공간이 아닌 목록은 한 벌에 넣지 않는다.
  const u = world(); await readLibraryFolders(u.rt.api, WS2); assert.doesNotMatch(u.take()[0].path, /_mark/);
});

test('돌려준 줄을 화면이 고쳐도(안의 값까지) 다음 답이 상하지 않는다', async () => {
  const w = world(); const got = await w.folders(); const want = structuredClone(got);
  got[0].name = '더럽힘'; got.find(r => r.props_def).props_def[0].options.push('더럽힘'); got.reverse(); got.length = 3;
  assert.deepEqual(await w.folders(), want); wait(5000); assert.deepEqual(await w.folders(), want);
});

test('순서: 빈 값은 뒤, 시각은 소수 자리 수가 달라도 시각 차례로, 같은 값은 앞 차례 그대로', () => {
  const r = (id, sort_order, created_at) => ({id, sort_order, created_at});
  const rows = [r('n', null, '2026-01-01T00:00:00+00:00'), r('c', 1, '2026-01-01T00:00:00.12+00:00'), r('b', 1, '2026-01-01T00:00:00.119999+00:00'), r('a', 1, '2026-01-01T00:00:00+00:00'), r('t1', 0, '2026-01-01T09:00:00+09:00'), r('t2', 0, '2026-01-01T00:00:00Z'), r('z', 10, null), r('y', 9, null)];
  assert.deepEqual(sortRows(rows, LISTS.note_folders.order).map(x => x.id), ['t1', 't2', 'a', 'b', 'c', 'y', 'z', 'n']);
});

test('판을 모르는 서버(함수 적용 전): 한 번 거절된 뒤 지금과 똑같은 읽기로, 이번 접속 동안 계속', async () => {
  const w = world({marks: false}); equalLists(await w.folders(), w.truth());
  const paths = w.take().map(l => l.path); assert.equal(paths.length, 2); assert.match(paths[0], /_mark/); assert.doesNotMatch(paths[1], /_mark/); assert.match(paths[1], /table_view&order=sort_order\.asc,created_at\.asc&limit=2000$/);
  for (let i = 0; i < 2; i++) { wait(5000); await w.folders(); assert.deepEqual(w.take().map(l => l.path), [paths[1]]); }
  assert.deepEqual(await w.libFolders(), w.libTruth()); assert.deepEqual(await w.libItems(), w.itemTruth()); w.take();
  assert.deepEqual(await w.libFolders(), w.libTruth()); assert.deepEqual(w.take().map(l => /_mark/.test(l.path)), [false]);
  assert.equal(listSyncState(w.rt).note_folders.old, true);
});

test('지문 칸을 조용히 빼고 답하는 가짜 서버: 받은 답을 그대로 쓰고(요청 하나) 다음부터 예전 길', async () => {
  const w = world({marks: null}); equalLists(await w.folders(), w.truth()); assert.equal(w.take().length, 1);
  wait(5000); equalLists(await w.folders(), w.truth()); const log = w.take(); assert.equal(log.length, 1); assert.doesNotMatch(log[0].path, /_mark/);
});

test('판 함수만 없거나 답 모양이 다르면 예전 길, 되돌린 서버도 같다', async () => {
  for (const reply of [() => null, () => ({}), () => ({note_folders: {n: '3'}}), () => { throw refuse(404, 'x', 'PGRST202'); }, () => { throw refuse(403, 'permission denied', '42501'); }]) {
    const w = world(); await w.folders(); w.take(); wait(5000); const real = w.rt.api;
    w.find('app_note_folders', uid('1', 1)).name = '바뀜';
    w.rt.api = async (path, o) => { if (/app_list_stamp/.test(path)) { await real(path, o); return reply(); } return real(path, o); };
    equalLists(await w.folders(), w.truth()); assert.equal(w.take().length, 2);
    await w.folders(); assert.deepEqual(tablesOf(w.take()), ['app_note_folders']);
  }
});

test('읽기 실패(네트워크·서버)는 옛 목록을 새것처럼 주지 않고 지금처럼 실패다. 다음에는 다시 견준다', async () => {
  const w = world(); await w.folders(); await w.libFolders(); w.take(); wait(5000);
  for (const error of [refuse(0, 'network'), refuse(503, 'busy'), refuse(401, 'login')]) {
    w.state.fail = error; assert.equal((await readNoteFolders(w.rt)).ready, false); await assert.rejects(w.libFolders(), error); w.state.fail = null; w.take();
  }
  await w.folders(); assert.deepEqual(tablesOf(w.take()), ['rpc/app_list_stamp']);
});

test('빈 목록은 들고 있지 않고 매번 전부(빈 답) 읽는다', async () => {
  const w = world({rows: 0}); assert.deepEqual(await w.folders(), []); assert.deepEqual(await w.folders(), []); assert.deepEqual(tablesOf(w.take()), ['app_note_folders', 'app_note_folders']);
});

test('미리 보내는 첫 읽기 주소 = 한 벌의 첫 읽기 주소(글자 그대로)', async () => {
  const w = world(); await w.folders(); assert.deepEqual(viewFirstReadPaths('?view=plants', WS), [w.take()[0].path]);
});

test('서버 함수와 짝: 목록 이름·표·열쇠·지문 칸이 migration에 있고, 저장은 기기에 남기지 않는다', () => {
  const file = readdirSync('supabase/migrations').filter(f => /_list_marks\.sql$/.test(f)).at(-1), sql = readFileSync('supabase/migrations/' + file, 'utf8'), src = readFileSync('app/list-sync.mjs', 'utf8');
  for (const [name, def] of Object.entries(LISTS)) {
    assert.ok(sql.includes(`select '${name}', pg_catalog.left(t.${def.key}::text, 1), public.${def.table}_mark(t) from public.${def.table} t\n`), name);
    assert.ok(sql.includes(`grant execute on function public.${def.table}_mark(public.${def.table}) to authenticated;`), def.table);
    assert.ok(new URL(def.first(WS, 0), 'https://x.invalid').searchParams.get('select').split(',').includes(def.table + '_mark'), name);
  }
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /localStorage|sessionStorage|indexedDB|caches\./);
});

// 줄어든 양(운영과 비슷한 지어낸 자료 budgetTables): 둘째 읽기는 첫 읽기의 5% 아래. 고치기 전에는 100%였다.
test('바이트: 바뀐 것이 없는 둘째 읽기와 한 줄 바뀐 읽기는 첫 읽기의 5% 아래', async () => {
  const big = budgetTables(WS, 'u1'), w = world(); Object.assign(w.tables, {app_note_folders: big.app_note_folders, app_library_folders: big.app_library_folders, app_library_folder_items: big.app_library_folder_items});
  const all = async () => { w.state.bytes = 0; await Promise.all([w.folders(), w.libFolders(), w.libItems()]); return [w.state.bytes, w.take().length]; };
  const first = await all(); wait(5000); const second = await all(); wait(5000);
  w.tables.app_note_folders[7].name = '바뀜'; const third = await all();
  console.info('LIST_SYNC_BYTES ' + JSON.stringify({first, second, third}));
  assert.ok(second[0] / first[0] < 0.05 && third[0] / first[0] < 0.05, JSON.stringify([first, second, third])); assert.equal(second[1], 1);
});

