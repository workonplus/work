// TASK-넣자마자보임(2026-12-25 사용자 지적): 방금 만든 할 일 한 곳(app/task-new.mjs)의 규칙 — 옛 답·두 줄·다시 보내기·다른 사람.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sendNewTask, retryNewTask, dropNewTask, noteTaskMade, onNewTask, withNew, applyNew, placeTask, readMark, isNewId, currentTaskId, savedTask, hideNewTask, patchNewTask, unsavedNewTasks, forgetNewTasks} from '../app/task-new.mjs';

const T = (id, title, due = null, more = {}) => ({id, title, due, notes: '', status: 'needsAction', taskListId: '@default', ...more});
const ids = list => list.map(t => t.id);
const rtOf = id => ({session: {read: () => ({user: {id}})}});
const tick = () => new Promise(r => setTimeout(r, 2));
let n = 0;
const made = body => ({task: T('g' + (++n), body.title, body.due)});

test('누르자마자 줄이 있고, 저장되면 같은 줄의 번호만 바뀐다. 여러 개는 넣은 차례대로 하나씩 보낸다', async () => {
  const seen = [], off = onNewTask(e => seen.push(e.type)), sent = [];let open; const gate = new Promise(r => { open = r; });
  const send = async body => { sent.push(body.title); await gate; return made(body); };
  const a = sendNewTask({title: '가', due: '2026-10-06', owner: 'u1', send}), b = sendNewTask({title: '나', due: '2026-10-06', owner: 'u1', send});
  assert.deepEqual(seen, ['add', 'add']); assert.ok(isNewId(a.key));
  let list = withNew([T('x', '라', '2026-10-06')], {owner: 'u1'});
  assert.deepEqual(list.map(t => t.title), ['가', '나', '라']);
  const off2 = onNewTask(e => { list = applyNew(list, e); });
  await tick(); assert.deepEqual(sent, ['가']);
  assert.equal(unsavedNewTasks('u1').length, 2);
  open(); const one = await a.done; await b.done;
  assert.equal(currentTaskId(a.key), one.id); assert.equal(list.length, 3); assert.ok(list.every(t => !isNewId(t.id)));
  assert.equal((await savedTask({id: a.key, title: '가'})).id, one.id); assert.equal(unsavedNewTasks('u1').length, 0);
  off(); off2(); forgetNewTasks('');
});

test('만들기 전에 떠난 답은 새 줄을 못 지우고, 한 번 읽힌 뒤 빠지면 지운 것으로 본다', async () => {
  const before = readMark(); await tick();
  noteTaskMade(T('m1', '새 일', '2026-10-06'), {rt: rtOf('u1')}); await tick();
  assert.deepEqual(ids(withNew([], {owner: 'u1', since: before})), ['m1']);
  assert.deepEqual(ids(withNew([], {owner: 'u1', since: readMark()})), ['m1'], '구글 목록에 늦게 나타나는 동안');
  assert.deepEqual(ids(withNew([T('m1', '새 일', '2026-10-06')], {owner: 'u1', since: readMark()})), ['m1'], '두 줄이 되지 않는다'); await tick();
  assert.deepEqual(ids(withNew([], {owner: 'u1', since: before})), ['m1'], '더 늦게 온 옛 답');
  assert.deepEqual(ids(withNew([], {owner: 'u1', since: readMark()})), []);
  noteTaskMade(T('m2', '지울 일', '2026-10-06'), {rt: rtOf('u1')}); hideNewTask('m2');
  assert.deepEqual(ids(withNew([], {owner: 'u1', since: 0})), []);
  noteTaskMade(T('m3', '고칠 일', '2026-10-06'), {rt: rtOf('u1')}); patchNewTask({id: 'm3', due: '2026-10-07'});
  assert.equal(withNew([], {owner: 'u1', since: 0})[0].due, '2026-10-07');
  assert.deepEqual(ids(withNew([], {owner: 'u2', since: 0})), [], '다른 사람 목록에는 없다');
  forgetNewTasks('');
});

test('실패: 할 일 화면에만 남고, 됐는지 모르면 새로 읽어 이미 있으면 그것을 쓴다(제목이 같은 옛 할 일은 아님)', async () => {
  let sent = 0; const google = [T('old', '같은 글', '2026-10-06')];
  const send = async body => { sent++; google.push(T('real', body.title, body.due)); throw Object.assign(new Error('끊김'), {status: 504}); };
  const a = sendNewTask({title: '같은 글', due: '2026-10-06', owner: 'u1', knownIds: ['old'], send, read: async () => google});
  assert.equal(await a.done, null);
  assert.deepEqual(ids(withNew([], {owner: 'u1', since: 0})), []); assert.deepEqual(ids(withNew([], {owner: 'u1', since: 0, failed: true})), [a.key]);
  assert.equal(await savedTask({id: a.key}), null);
  assert.equal((await retryNewTask(a.key)).id, 'real'); assert.equal(sent, 1);
  // 서버가 분명히 거절한 것은 읽지 않고 그대로 다시 보낸다.
  let read = 0, refuse = true;
  const b = sendNewTask({title: '거절', owner: 'u1', send: async body => { if (refuse) throw Object.assign(new Error('x'), {status: 400}); return made(body); }, read: async () => { read++; return []; }});
  await b.done; refuse = false; assert.ok(await retryNewTask(b.key)); assert.equal(read, 0);
  // 새로 읽기까지 실패하면 만들지 않는다.
  let tries = 0;
  const c = sendNewTask({title: '모름', owner: 'u1', send: async () => { tries++; throw new Error('끊김'); }, read: async () => { throw new Error('읽기 실패'); }});
  await c.done; assert.equal(await retryNewTask(c.key), null); assert.equal(tries, 1);
  assert.equal(dropNewTask(c.key), true); assert.equal(unsavedNewTasks('u1').length, 0);
  forgetNewTasks('');
});

test('저장 중에 고친 값은 저장 답이 와도 그대로이고 번호만 바뀐다. 이 화면에서 뺀 줄은 되살아나지 않는다', () => {
  const row = T('new:1', '글', '2026-10-06'), e = {type: 'saved', key: 'new:1', task: T('g1', '글', '2026-10-06')};
  const [out] = applyNew([{...row, due: '2026-10-07', status: 'completed'}], e);
  assert.equal(out.id, 'g1'); assert.equal(out.due, '2026-10-07'); assert.equal(out.status, 'completed');
  assert.deepEqual(applyNew([], e), []);
  assert.equal(applyNew([row, T('g1', '글', '2026-10-06')], e).length, 1);
  assert.deepEqual(applyNew([row], {...e, type: 'failed', task: row}), []); assert.equal(applyNew([row], {...e, type: 'failed', task: row}, {failed: true}).length, 1);
  assert.deepEqual(placeTask([T('a', '가', '2026-10-05'), T('c', '다', '2026-10-06'), T('u', '하')], T('b', '나', '2026-10-06')).map(t => t.title), ['가', '나', '다', '하']);
});

test('할 일 만들기는 모두 목록에 알리는 길을 지난다', () => {
  const read = f => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8');
  assert.match(read('quick-save.js'), /noteTaskMade\(made\.task/);
  // createGoogleTask를 쓰지 않고 바로 만드는 곳(연결 줄이 다름)은 답을 받은 자리에서 알린다.
  for (const f of ['team.js', 'business-area-fields.js', 'meeting-round-detail.js', 'note-gtasks.js']) assert.match(read(f), /noteTaskMade\(/, f);
  for (const f of ['google-tasks.js', 'calendar-tasks.js', 'home-tasks-live.js']) assert.match(read(f), /onNewTask\(/, f);
});
