// TASK-넣자마자보임(2026-12-25 사용자 지적): 이 탭에서 방금 만든 할 일의 한 곳. 화면(DOM)을 모른다.
// 원본은 Google Tasks다 — 여기 것은 이 탭 메모리에만 잠깐 있고 기기·서버 어디에도 따로 저장하지 않는다.
//
// 왜: 할 일 만들기의 답(만들어진 할 일)을 어느 목록도 받지 않고 '구글 목록을 처음부터 다시 읽기'만 기다렸다. 그래서 다시 읽기가 느리거나 실패하거나,
// 만들기 전에 떠난 읽기가 늦게 오거나, 알림이 그 화면에 닿지 않으면 새로고침할 때까지 새 줄이 없었다.
//
//  1) 만들어진 할 일: 모든 만들기 길(quick-save.js createGoogleTask)이 noteTaskMade로 알린다 → 할 일 화면·홈·달력이 그 줄을 바로 넣는다.
//  2) 빠른 입력(sendNewTask): 누르자마자 임시 번호('new:…') 줄로 알리고(add) 저장은 뒤에서 차례로 한다. 되면 진짜 번호로 바꾸고(saved), 안 되면 줄에
//     실패를 남긴다(failed). 다시 보내기(retryNewTask)는 됐는지 모르는 실패(답 끊김·서버 오류)면 구글 목록을 새로 읽어 이미 들어갔는지부터 본다.
//  3) 목록 읽기: withNew가 읽은 답에 빠진 새 줄을 얹는다. 만들기 전에 떠난 옛 답은 새 줄을 지우지 못하고, 만든 뒤 떠난 읽기에 한 번 보였다가
//     다음 읽기에서 빠졌으면 다른 곳에서 지운 것이라 얹지 않는다. 구글 목록에 늦게 나타나는 경우는 HOLD_MS까지만 얹는다.

const dueDay = task => { const key = String(task?.due || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : ''; }; // task-due.mjs dueDay와 같은 규칙(그쪽이 이 파일을 불러 여기서 되부르지 않는다)
const PREFIX = 'new:', HOLD_MS = 60 * 1000;
export const isNewId = id => typeof id === 'string' && id.startsWith(PREFIX);
let rows = [], serial = 0, line = Promise.resolve();
const listeners = new Set(), renamed = new Map();
const clock = () => performance.now(); // 읽기와 만들기의 앞뒤만 견준다(기기 시계를 바꿔도 흔들리지 않게)
export const readMark = () => clock();
export const onNewTask = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const tell = event => { for (const fn of [...listeners]) { try { fn(event); } catch (e) { console.error('[new task]', e); } } };
const event = (type, row) => ({type, key: row.key, owner: row.owner, task: row.task, error: row.error || ''});
const ownerOf = rt => rt?.session?.read?.()?.user?.id || '';

// 임시 번호로 들고 있던 할 일의 지금 번호(저장된 뒤면 진짜 번호).
export const currentTaskId = id => renamed.get(id) || id;
const find = id => rows.find(r => r.key === id || r.task.id === id);
export const newTaskState = id => find(id)?.state || '';
// 아직 구글에 들어가지 않은 것(보내는 중·실패) — 화면을 닫을 때 묻기·새로고침 막기에 쓴다.
export const unsavedNewTasks = owner => rows.filter(r => r.owner === owner && r.state !== 'saved').map(r => ({key: r.key, state: r.state, title: r.task.title}));

// 서버 목록과 같은 차례(끝나지 않은 것 먼저 → 기한 이른 것 → 제목): 다음에 새로 읽어도 줄이 자리를 옮기지 않는다.
function before(a, b) {
  const ac = a?.status === 'completed', bc = b?.status === 'completed';
  if (ac !== bc) return bc;
  const ad = dueDay(a) || '9999-99-99', bd = dueDay(b) || '9999-99-99';
  return ad !== bd ? ad < bd : String(a.title).localeCompare(String(b.title), 'ko') < 0;
}
export function placeTask(list, task) {
  const at = list.findIndex(t => before(task, t));
  return at < 0 ? [...list, task] : [...list.slice(0, at), task, ...list.slice(at)];
}
// 화면이 들고 있는 목록에 알림 하나를 옮긴다. failed: 실패한 줄도 두는 화면(할 일 화면)만 true, 다른 화면은 줄을 뺀다.
export function applyNew(list, e, {failed = false} = {}) {
  const at = list.findIndex(t => t.id === e.key || t.id === e.task.id);
  if (e.type === 'drop' || (e.type === 'failed' && !failed)) return at < 0 ? list : list.filter(t => t.id !== e.key && t.id !== e.task.id);
  if (e.type === 'saved') { // 그 사이 이 화면에서 고친 값(기한·끝냄)은 그대로 두고 번호만 진짜로
    if (at < 0) return list;
    const {title, due = null, notes, status, completed = null} = list[at], next = {...list[at], ...e.task, title, due, notes, status, completed};
    return list.filter((t, i) => i === at || (t.id !== e.key && t.id !== e.task.id)).map(t => t === list[at] ? next : t);
  }
  return at < 0 ? placeTask(list, e.task) : list;
}
// 읽은 목록에 빠진 새 할 일을 얹는다. since = 그 읽기를 보내기 직전의 readMark().
export function withNew(list, {owner, since = clock(), failed = false} = {}) {
  let out = list.filter(t => !isNewId(t?.id));
  for (const r of [...rows]) {
    if (r.owner !== owner || r.hidden) continue;
    if (r.state === 'failed' && !failed) continue;
    if (out.some(t => t.id === r.task.id)) { if (r.savedAt && since > r.savedAt) r.seenAt = Math.max(r.seenAt || 0, since); continue; }
    if (r.state === 'saved' && since > r.savedAt && ((r.seenAt && since > r.seenAt) || since - r.savedAt > HOLD_MS)) { rows = rows.filter(x => x !== r); continue; }
    out = placeTask(out, r.task);
  }
  return out;
}
// 새 할 일을 고쳤다(기한·끝냄·글): 옛 답 위에 얹을 때도 고친 값으로. 지웠다(hideNewTask): 얹지 않는다.
export function patchNewTask(task) { const r = task?.id && find(task.id); if (r) r.task = {...r.task, ...task, id: r.task.id}; }
export function hideNewTask(id, hidden = true) { const r = find(id); if (r) r.hidden = hidden; }

// 만들기 답이 왔다(빠른 입력 말고 모든 만들기 길): 이미 진짜 번호가 있다.
export function noteTaskMade(task, {links = [], rt = globalThis.window?.KPTURuntime} = {}) {
  const owner = ownerOf(rt);
  if (!owner || typeof task?.id !== 'string' || !task.id || find(task.id)) return;
  const row = {key: task.id, owner, state: 'saved', savedAt: clock(), task: {...task, unlinked: !links.length}};
  rows.push(row); tell(event('add', row));
}

const known = ids => new Set(ids || []);
const sameTask = (task, body) => task?.title === body.title && String(task.notes || '') === body.notes && dueDay(task) === (body.due || '');
// 서버가 '만들지 않았다'고 분명히 답한 실패(요청이 틀림·권한 없음 4xx). 그 밖(답 끊김·시간 초과·5xx)은 들어갔는지 모른다.
const refused = e => { const s = Number(e?.status) || 0; return s >= 400 && s < 500 && s !== 408; };
function run(row) {
  row.state = 'saving'; row.error = '';
  row.done = new Promise(resolve => { row.finish = resolve; });
  const job = async () => {
    try {
      if (row.gone) return; // 보내기 전에 지웠다
      let task = null;
      if (row.unsure) task = (await row.read()).find(t => t?.id && !row.known.has(t.id) && !rows.some(r => r !== row && r.task.id === t.id) && sameTask(t, row.body)) || null;
      if (!task) { row.sent = true; task = (await row.send(row.body))?.task; row.sent = false; }
      if (typeof task?.id !== 'string' || !task.id || !sameTask(task, row.body)) throw new Error('저장 결과를 확인하지 못했어요.');
      const shown = row.task, key = row.key;
      row.state = 'saved'; row.savedAt = clock(); row.made = task;
      // 그 사이 고친 값은 화면 값 그대로(고친 저장은 이 뒤에 간다).
      row.task = {...shown, ...task, title: shown.title, due: shown.due, notes: shown.notes, status: shown.status, completed: shown.completed ?? null};
      renamed.set(key, task.id);
      tell(event('saved', row));
    } catch (e) {
      row.unsure = row.sent ? !refused(e) : row.unsure; row.sent = false;
      row.state = 'failed'; row.error = String(e?.message || e);
      tell(event('failed', row));
    } finally { row.finish(row.state === 'saved' ? row.made : null); }
  };
  line = line.then(job, job); // 여러 개를 이어 넣으면 넣은 차례대로 하나씩
  return row.done;
}
// 빠른 입력: 바로 add를 알리고 뒤에서 보낸다. send(body) → {task}, read() → 지금 구글 목록(새로 읽은 것), knownIds = 넣기 전 목록의 번호.
export function sendNewTask({title, due = null, notes = '', owner, send, read, knownIds = []}) {
  const key = `${PREFIX}${Date.now().toString(36)}-${++serial}`, body = Object.freeze({title, due, notes, links: Object.freeze([])});
  const row = {key, owner, body, send, read, known: known(knownIds), state: 'saving', task: {id: key, title, notes, due, status: 'needsAction', completed: null, source: 'google-task', unlinked: true}};
  rows.push(row);
  const done = run(row);
  tell(event('add', row));
  return {key, done};
}
export function retryNewTask(id) { const r = find(id); if (!r || r.state !== 'failed') return null; const done = run(r); tell(event('retry', r)); return done; }
// 저장 안 된 줄을 지운다(구글에는 없거나, 들어갔는지 모르면 다음 읽기에 그대로 보인다).
export function dropNewTask(id) { const r = find(id); if (!r || r.state === 'saved') return false; r.gone = true; rows = rows.filter(x => x !== r); tell(event('drop', r)); return true; }
// 임시 번호 할 일을 고치기·끝내기·지우기 전에: 저장이 끝나길 기다려 진짜 번호의 할 일을 돌려준다(저장 안 됐으면 null).
export async function savedTask(task) {
  if (!isNewId(task?.id)) return task;
  const r = find(task.id);
  if (!r) { const id = renamed.get(task.id); return id ? {...task, id, taskListId: task.taskListId || '@default'} : null; }
  const made = r.state === 'saved' ? r.made : await r.done;
  return made ? {...task, id: made.id, taskListId: made.taskListId, taskListTitle: made.taskListTitle} : null;
}
// 계정이 바뀌었다: 앞 사람의 것은 버린다.
export function forgetNewTasks(owner) { rows = rows.filter(r => { if (r.owner === owner) return true; r.gone = true; return false; }); }
