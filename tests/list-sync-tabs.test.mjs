// 요청 4954: 새 탭의 첫 읽기가 다른 앱 탭이 든 목록으로 시작한다(app/list-sync.mjs fromTab). 옛것이면 바뀐 줄만, 고르는 칸이 다른 앱 판이면 쓰지 않는다. 네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
const channels = new Set();
class Channel { constructor() { channels.add(this); this.onmessage = null; } postMessage(data) { const copy = structuredClone(data); for (const c of channels) if (c !== this) setTimeout(() => c.onmessage?.({data: copy}), 0); } }
globalThis.window = {addEventListener() {}, BroadcastChannel: Channel, navigator: {locks: {query: async () => ({held: [{name: 'kptu-tab-share-1'}]}), request: async () => {}}}};
const {LISTS, readList} = await import('../app/list-sync.mjs');
const {makeShare} = await import('../app/tab-share.mjs');
const {stampLists, selectRows} = await import('./app-e2e/helpers/speed-real-data.mjs');
const WS = '11111111-2222-4333-8444-555555555555';
const rows = Array.from({length: 40}, (_, i) => ({id: `${(i % 16).toString(16)}${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`, workspace_id: WS, project_id: null, parent_id: null, name: `폴더 ${i}`, sort_order: i, created_at: '2026-10-01T00:00:00+00:00', color: null, item_sort: null}));
const tables = {app_library_folders: rows}, log = [];
const rt = {context: {read: () => ({user: {id: 'u1'}, workspace: {id: WS}})}, session: {epoch: () => 1}, api: async (path, options = {}) => {
  const url = new URL(path, 'https://x.invalid'), table = url.pathname.replace('/rest/v1/', ''); log.push(table);
  if (table === 'rpc/app_list_stamp') return stampLists(tables, options.body.p_lists);
  return structuredClone(selectRows(tables, table, url.searchParams, {marks: true}));
}};
window.KPTURuntime = rt;
const def = LISTS.library_folders, path = def.first(WS, 0);
const held = () => structuredClone(selectRows(tables, 'app_library_folders', new URL(path, 'https://x.invalid').searchParams, {marks: true}));
test('다른 탭이 든 목록 그대로면 판 하나만 묻고, 옛것이면 바뀐 줄만 받아 서버와 같다. 칸이 다른 앱 판에는 주지 않는다', async () => {
  const old = held(), asked = [];
  const other = makeShare({channel: new Channel(), owner: () => `u1:${WS}`, id: 'other'});
  other.serve('list', what => { asked.push(what); return what.path === path ? old : null; });
  rows[3].name = '바뀐 이름'; // 다른 탭이 받은 뒤에 바뀜
  const got = await readList('library_folders', {rt});
  assert.deepEqual(got.map(r => r.name), rows.map(r => r.name)); assert.equal(got.length, 40); assert.ok(got.every(r => !('m' in r)));
  assert.deepEqual(asked, [{name: 'library_folders', path}]);
  assert.deepEqual(log.splice(0), ['rpc/app_list_stamp', 'app_library_folders', 'app_library_folders'], '판 → 그 칸의 지문 → 바뀐 줄');
  // 이 탭도 이제 든 것을 건넨다. 주소(칸)가 다르면 주지 않는다.
  assert.equal((await other.ask('list', {name: 'library_folders', path})).length, 40);
  assert.equal(await other.ask('list', {name: 'library_folders', path: path + ',new_column'}), null);
});
test('지문 없는 줄이 오면 쓰지 않고 서버에서 받는다', async () => {
  const other = [...channels].at(-1); assert.ok(other);
  const bad = makeShare({channel: new Channel(), owner: () => `u2:${WS}`, id: 'bad'}); bad.serve('list', () => [{id: 'x'}]);
  const rt2 = {...rt, context: {read: () => ({user: {id: 'u2'}, workspace: {id: WS}})}}; window.KPTURuntime = rt2; log.length = 0;
  const got = await readList('library_folders', {rt: rt2});
  assert.equal(got.length, 40); assert.deepEqual(log, ['app_library_folders']);
});
