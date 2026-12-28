// 기능 점검 12/28: 전체 검색이 할 일을 지우거나 만든 뒤에도 옛 목록을 쓰지 않는다(전: 새로 고칠 때까지 지운 것이 나오고 새것은 안 나왔다).
import {test} from 'node:test';
import assert from 'node:assert/strict';

const win = new EventTarget();
let server = [{id: 'a', title: '가상 할 일 가', status: 'needsAction'}], copy = null, reads = 0;
Object.assign(win, {
  KPTURuntime: {session: {read: () => ({user: {id: 'u1'}})}},
  KPTUGoogleTasks: {
    peekTasks: () => copy,
    listTasks: async () => { reads++; return {status: 'ok', tasks: server.map(t => ({...t}))}; },
  },
});
globalThis.window = win;
globalThis.CustomEvent ||= class extends Event { constructor(name, init) { super(name); this.detail = init?.detail; } };
const data = await import('../app/global-search-data.js');
const titles = async () => (await data.loadTasks()).list.map(t => t.title);

test('할 일이 바뀌었다는 알림 뒤에는 기기 저장본·앞서 읽은 목록을 쓰지 않고 다시 읽는다', async () => {
  copy = {owner: 'u1', tasks: server.map(t => ({...t}))};
  assert.deepEqual(await titles(), ['가상 할 일 가']);
  assert.equal(reads, 0, '바뀐 것이 없으면 기기 저장본을 쓴다(읽기 없음)');
  // 하나 지우고 하나 만든다: 기기 저장본은 아직 옛 것
  server = [{id: 'b', title: '가상 할 일 나', status: 'needsAction'}];
  assert.deepEqual(await titles(), ['가상 할 일 가'], '알림 전에는 이어 쓴다');
  win.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
  assert.deepEqual(await titles(), ['가상 할 일 나']);
  assert.equal(reads, 1);
  assert.deepEqual(await titles(), ['가상 할 일 나']);
  assert.equal(reads, 1, '그 뒤에는 다시 이어 쓴다');
});
test('읽는 중에 바뀌면 그 답을 버리고 다시 읽는다', async () => {
  win.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
  const slow = data.loadTasks();
  server = [{id: 'c', title: '가상 할 일 다', status: 'needsAction'}];
  win.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
  await slow;
  assert.deepEqual(await titles(), ['가상 할 일 다']);
});
