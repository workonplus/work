// 요청 4954: 노트 화면에 다시 들어올 때 연결 줄(basket-data.js readNoteLinksAgain). 판이 같으면 줄을 받지 않고, 다르면 다시 읽는다. 네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = {addEventListener() {}, dispatchEvent() {}};
let clock = 1_000_000; Date.now = () => clock;
const {readNoteLinksAgain} = await import('../app/basket-data.js');
const state = {user: 'u1', marks: true, x: '1', log: [], links: [{id: 'l1', note_id: 'n1', status: 'confirmed'}, {id: 'l2', note_id: 'n2', status: 'confirmed'}], during: null};
const rt = {context: {read: () => ({user: {id: state.user}, workspace: {id: 'w'}})}, session: {epoch: () => 1}, api: async (path, options = {}) => {
  if (/app_list_stamp/.test(path)) { state.log.push('판'); if (!state.marks) throw Object.assign(new Error('없음'), {status: 404}); return Object.fromEntries(options.body.p_lists.map(n => [n, {n: 1, x: state.x, b: {}}])); }
  const ids = /note_id=in\.\(([^)]*)\)/.exec(path)[1].split(','), got = structuredClone(state.links.filter(l => ids.includes(l.note_id)));
  state.log.push('줄 ' + ids.join(',')); state.during?.(); state.during = null; return got;
}};
const read = async (ids = ['n1', 'n2']) => { clock += 10_000; state.log.length = 0; const rows = await readNoteLinksAgain(ids, rt); return [rows.map(l => l.id), [...state.log]]; };
test('같으면 판만, 새 노트는 그 노트 것만, 바뀌면 다시', async () => {
  assert.deepEqual(await read(), [['l1', 'l2'], ['판', '줄 n1,n2']]);
  assert.deepEqual(await read(), [['l1', 'l2'], ['판']]);
  state.links.push({id: 'l3', note_id: 'n3', status: 'confirmed'});
  assert.deepEqual(await read(['n1', 'n3']), [['l1', 'l3'], ['판', '줄 n3']]);
  state.x = '2'; state.links[0].status = 'ignored'; assert.deepEqual(await read(['n1']), [['l1'], ['판', '줄 n1']]);
});
test('줄을 읽는 사이 바뀌면 다음에 다시 읽는다. 받은 줄을 고쳐도 가진 것은 그대로다', async () => {
  state.x = '3'; state.during = () => { state.x = '4'; state.links.push({id: 'l4', note_id: 'n1', status: 'confirmed'}); };
  assert.deepEqual((await read(['n1']))[0], ['l1']);
  assert.deepEqual(await read(['n1']), [['l1', 'l4'], ['판', '줄 n1']]);
  clock += 10_000; const rows = await readNoteLinksAgain(['n1'], rt); rows[0].id = '고침'; assert.deepEqual((await read(['n1']))[0], ['l1', 'l4']);
});
test('사람이 바뀌거나 판을 모르는 서버면 다시 읽는다', async () => {
  state.user = 'u2'; assert.deepEqual((await read(['n1']))[1], ['판', '줄 n1']);
  state.marks = false; assert.deepEqual((await read(['n1']))[1], ['판', '줄 n1']); assert.deepEqual((await read(['n1']))[1], ['판', '줄 n1']);
});
