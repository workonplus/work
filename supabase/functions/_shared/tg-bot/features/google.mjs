// 텔레그램 봇 기능 'google': 할일·일정·오늘·내일·이번주 (TGBOT 5번). 약속은 docs/design/tg-bot-build.md 3절.
// - 구글 부르기는 ../google-api.mjs만 쓴다(DB 문지기 tgb_google_gate 통과 뒤, ctx.userId의 연결만).
// - 지우기 명령은 없다. 예외 하나: 봇이 방금 만든 할 일·일정의 [되돌리기](10분 안, 만든 뒤 바뀌지 않았을 때만 — google-api.mjs undoCreated가 다시 확인).
// - 동작 이름은 core 규칙대로 '기능.동작'(점 하나)이다.
// - 날짜 말은 ../commands.mjs(parseTask·parseEvent)가 푼다. 못 알아들으면 만들지 않고 되묻는다. AI를 부르지 않는다.
// - 저장됐는지 모르면 "확인 못 했어요" + [다시 확인]. 다시 확인은 같은 제목·날짜가 이미 있는지 먼저 본다(두 번 만들지 않기).
// - 로그를 남기지 않는다(제목·본문·토큰·구글 주소·구글 답 없음).
import * as api from '../google-api.mjs';
import { undoRetry } from '../core.mjs';
import { openPath } from '../open-path.mjs';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_MS = 24 * 60 * 60 * 1000, KST_MS = 9 * 60 * 60 * 1000;
const LIST_ROWS = 8, AGENDA_EVENTS = 20, AGENDA_TASKS = 15, BUTTON_DATA_MAX = 1800;
const { isDay, isTime, addDays, kstDay, dayStartMs, nowMs } = api;

const fmtDay = (day) => `${+day.slice(5, 7)}/${+day.slice(8, 10)}(${DOW[new Date(day + 'T00:00:00Z').getUTCDay()]})`;
// 만들기·옮기기·'지난 날짜' 답: 올해와 다른 해의 날짜는 해를 함께 보인다(해 넘김 때 1년 뒤·지난해로 잡힌 것을 답에서 바로 알게).
const fmtDayY = (ctx, day) => (day.slice(0, 4) === kstDay(nowMs(ctx)).slice(0, 4) ? '' : `${day.slice(0, 4)}/`) + fmtDay(day);
// 말로 옮긴 답: 날짜를 풀어 쓴다('2027년 1월 4일(월)'). 올해면 해를 뺀다.
const fmtLong = (ctx, day) => `${day.slice(0, 4) === kstDay(nowMs(ctx)).slice(0, 4) ? '' : `${day.slice(0, 4)}년 `}${+day.slice(5, 7)}월 ${+day.slice(8, 10)}일(${DOW[new Date(day + 'T00:00:00Z').getUTCDay()]})`;
const clock = (ms) => new Date(ms + KST_MS).toISOString().slice(11, 16);
const short = (s, n = 60) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const firstLine = (s) => String(s ?? '').split('\n')[0].trim();
const restLines = (s) => String(s ?? '').split('\n').slice(1).join('\n').trim();
const fits = (data) => new TextEncoder().encode(JSON.stringify(data)).length <= BUTTON_DATA_MAX;
const appUrl = (ctx, path) => { try { const u = ctx.appUrl?.(path); return typeof u === 'string' ? u : ''; } catch { return ''; } };

const TASK_EXAMPLE = '예: 할일 내일 15:00 자료 보내기';
const WORD_EXAMPLE = '예: 다음주 월요일로 · 2번 1/4로 · 1번 끝냄';
const EVENT_EXAMPLE = '예: 일정 12/28 14:00 가상회의 @회의실';

// 코드 → 사용자에게 보일 한 줄. nothing = 이 동작이 아무것도 바꾸지 않았음을 알리는 말.
function problem(code, nothing = '바뀐 것은 없어요.') {
  switch (code) {
    case 'NOT_CONNECTED': return '구글 연결이 끊겨 있어요. 앱 설정에서 구글 계정을 다시 연결해 주세요.';
    case 'UNAVAILABLE': return `지금 구글에 닿지 못했어요. ${nothing} 잠시 뒤 다시 해 주세요.`;
    case 'RATE_LIMITED': return `너무 잦아서 잠깐 막혔어요. ${nothing} 잠시 뒤 다시 해 주세요.`;
    case 'NOT_ALLOWED': return `이 연결로는 할 수 없어요. ${nothing}`;
    case 'LOCKED': return `앱이 잠겨 있어요. ${nothing} 앱에서 잠금을 푼 뒤 다시 해 주세요.`;
    case 'NOT_READY': return `아직 준비 중인 기능이에요. ${nothing}`;
    case 'NO_CALENDAR': return `일정을 넣을 내 달력을 찾지 못했어요. ${nothing}`;
    case 'NOT_FOUND': return '찾지 못했어요. 이미 없어졌을 수 있어요.';
    case 'UNKNOWN': return '확인 못 했어요. 잠시 뒤 다시 해 주세요.';
    default: return `구글이 받아 주지 않았어요. ${nothing}`;
  }
}
const retry = (label, action, data) => [[{ label, action, data }]];

// ---- 할 일 ---------------------------------------------------------------------------------------------------------
// record.version = 만든 때의 etag(core가 서버 표에 적는다). undo를 주면 core가 한 번 쓰는 [되돌리기] 단추를 붙인다.
// fresh = 방금 이 요청이 만든 것일 때만 되돌리기를 붙인다(다시 확인으로 '만들어져 있어요'를 찾은 것에는 붙이지 않는다).
const undoOf = (ctx, data) => (data.etag ? { undo: { action: 'google.undo', data: { ...data, at: nowMs(ctx) } } } : {});
const taskRecord = (ctx, task, fresh = false) => ({
  kind: 'google_task', id: task.id, version: task.etag, title: task.title, url: appUrl(ctx, openPath('google_task', task.id)) || task.url,
  ...(fresh ? undoOf(ctx, { kind: 'task', id: task.id, etag: task.etag, updated: task.updated }) : {}),
});
const eventRecord = (ctx, event, fresh = false) => ({
  kind: 'google_event', id: event.id, version: event.etag, title: event.title, url: appUrl(ctx, openPath('google_event', event.id, { day: event.day })) || event.url,
  ...(fresh ? undoOf(ctx, { kind: 'event', calendarId: event.calendarId, id: event.id, etag: event.etag, updated: event.updated }) : {}),
});

// 할 일에 시각이 있으면 알림 시각을 알림 쪽(tgb_alert_time_set)에 맡긴다. 실패해도 할 일은 이미 만들어졌다.
async function setAlert(ctx, task, due, time) {
  if (!time || !due) return '';
  let r;
  try { r = await ctx.tool('tgb_alert_time_set', { task_id: task.id, at: `${due}T${time}:00+09:00` }); } catch { r = null; }
  return r?.ok ? '\n그 시각에 알려 드릴게요.' : '\n할 일은 만들었고, 알림만 못 걸었어요.';
}
// 읽은 날짜·요일·시각과 날짜를 뺀 제목을 늘 따로 보인다('일 끝내기'의 '일'처럼 낱말이 날짜로 읽혔는지 바로 보이게).
async function madeTask(ctx, task, { due, time }, head = '할 일 만들었어요', fresh = false) {
  const alert = await setAlert(ctx, task, due, time);
  return { text: `${head}\n제목: ${short(task.title)}\n날짜: ${due ? fmtDayY(ctx, due) : '기한 없음'}${time && due ? ' ' + time : ''}${alert}`, record: taskRecord(ctx, task, fresh) };
}
function recheckReply(what, data) {
  // 단추에 다 담기지 않는 긴 본문은 빼고, 다시 확인만 한다(없으면 다시 보내라고 알림).
  const keep = fits({ ...data, full: true }) ? { ...data, full: true } : { ...data, notes: '', full: false };
  return { text: `확인 못 했어요. ${what} 만들어졌는지 모르겠어요.`, buttons: retry('다시 확인', 'google.recheck', keep) };
}
async function createTask(ctx, t) {
  const r = await api.addTask(ctx, { title: t.title, due: t.due, notes: t.notes || '' });
  if (r.ok) return madeTask(ctx, r.task, t, '할 일 만들었어요', true);
  if (r.code === 'UNKNOWN') return recheckReply('할 일이', { kind: 'task', title: t.title, due: t.due, time: t.time || null, notes: t.notes || '' });
  return { text: problem(r.code, '할 일은 만들지 않았어요.') };
}
// 글 한 덩이(첫 줄 = 날짜·제목, 다음 줄부터 = 메모)를 할 일로.
async function taskFromText(ctx, parser, line, notes) {
  if (!parser?.parseTask) return { text: '지금은 날짜를 읽을 수 없어요. 할 일은 만들지 않았어요.' };
  const p = parser.parseTask(line, nowMs(ctx));
  if (!p || p.unknown || !isDay(p.date) || (p.time != null && !isTime(p.time))) return { text: `날짜를 못 알아들었어요. 만들지 않았어요.\n${TASK_EXAMPLE}` };
  if (p.empty || !String(p.title || '').trim()) return { text: `할 일 내용이 없어요. 만들지 않았어요.\n${TASK_EXAMPLE}` };
  const t = { title: String(p.title).trim(), due: p.date, time: p.time || null, notes: notes || '' };
  if (p.past) {
    if (!fits(t)) return { text: `지난 날짜예요(${fmtDayY(ctx, t.due)}). 만들지 않았어요. 날짜를 고쳐 다시 보내 주세요.` };
    return { text: `지난 날짜예요.\n제목: ${short(t.title)}\n날짜: ${fmtDayY(ctx, t.due)}${t.time ? ' ' + t.time : ''}\n그래도 만들까요?`, buttons: [[{ label: '그래도 만들기', action: 'google.taskMake', data: t }, { label: '그만', action: 'google.cancel', data: {} }]] };
  }
  return createTask(ctx, t);
}

const overdueMark = (t, today) => (t.due && t.due < today ? ' 지남' : '');
async function taskList(ctx) {
  const r = await api.listTasks(ctx);
  if (!r.ok) return { text: problem(r.code) };
  const today = kstDay(nowMs(ctx)), rows = r.tasks.slice(0, LIST_ROWS);
  const add = [{ label: '새 할 일', action: 'google.taskNew', data: {} }];
  if (!rows.length) return { text: '남은 할 일이 없어요.', buttons: [add] };
  const lines = rows.map((t, i) => `${i + 1}. ${short(t.title)} · ${t.due ? fmtDay(t.due) + overdueMark(t, today) : '기한 없음'}`);
  if (r.tasks.length > rows.length) lines.push(`외 ${r.tasks.length - rows.length}개`);
  const buttons = rows.map((t, i) => [
    { label: `${i + 1} 끝냄`, action: 'google.taskDone', data: { id: t.id } },
    { label: `${i + 1} 내일로`, action: 'google.taskTomorrow', data: { id: t.id } },
  ]);
  return { text: `남은 할 일 ${r.tasks.length}개\n${lines.join('\n')}`, buttons: [...buttons, add], tasks: { list: rows.map((t) => ({ id: t.id })), numbered: true, more: r.tasks.length - rows.length } };
}

async function taskDone(ctx, data, done) {
  const id = String(data?.id || '');
  const r = await api.setTaskDone(ctx, id, done);
  if (r.ok) return done
    ? { text: `끝냈어요 · ${short(r.task.title)}`, buttons: [[{ label: '끝냄 취소', action: 'google.taskUndone', data: { id } }]] }
    : { text: `다시 남은 할 일로 돌렸어요 · ${short(r.task.title)}` };
  // 끝냄·끝냄 취소는 여러 번 해도 결과가 같아서 그대로 다시 해도 된다.
  if (r.code === 'UNKNOWN') return { text: `확인 못 했어요. ${done ? '끝냄이' : '끝냄 취소가'} 됐는지 모르겠어요.`, buttons: retry('다시 확인', done ? 'google.taskDone' : 'google.taskUndone', { id }) };
  return { text: problem(r.code) };
}
// 할 일에 딸린 시각 알림을 같은 시각으로 그날에 다시 건다(alerts.task_tomorrow와 같은 규칙). 이미 지난 시각이면 닫는다.
// alert = { item, hm }: 알림 번호와 시각. 딸린 알림이 없으면 {} — 하루치 복사본을 다시 읽으라는 표시만 남긴다.
async function moveAlert(ctx, due, { item, hm }) {
  let note = '';
  if (item && isTime(hm) && due) {
    const at = `${due}T${hm}:00+09:00`, ahead = Date.parse(at) > nowMs(ctx);
    const r = await ctx.tool('tgb_alert_time_set', ahead ? { id: item, at } : { id: item, state: 'cancelled' });
    if (ahead && !r?.ok) note = '\n시각 알림은 못 옮겼어요.';
  }
  await ctx.tool('tgb_alert_mark', { stale: true });
  return note;
}
// alert를 주면(말로 옮기기) 시각 알림도 함께 옮기고 날짜를 풀어 답한다. 단추로 옮기는 길은 그대로다.
async function taskMove(ctx, id, due, { back = false, alert = null } = {}) {
  const day = (d) => (alert ? fmtLong(ctx, d) : fmtDayY(ctx, d));
  let prev;
  if (!back) { // 원래 날짜로 돌릴 수 있게 옮기기 전 날짜를 읽어 둔다
    const cur = await api.getTask(ctx, id);
    if (!cur.ok) return { text: problem(cur.code) };
    if (!cur.task) return { text: problem('NOT_FOUND') };
    if (cur.task.done) return { text: `이미 끝낸 할 일이에요 · ${short(cur.task.title)}` };
    prev = cur.task.due;
    if (alert && prev === due) return { text: `이미 ${day(due)}이에요 · ${short(cur.task.title)}` };
  }
  const more = alert ? { alert } : {};
  const r = await api.moveTask(ctx, id, due);
  if (r.ok) {
    const note = alert ? await moveAlert(ctx, due, alert) : '';
    const text = `${due ? day(due) + '로 옮겼어요' : '기한 없음으로 돌렸어요'} · ${short(r.task.title)}${note}`;
    return back || prev === due ? { text } : { text, buttons: [[{ label: '원래 날짜로', action: 'google.taskMove', data: { id, due: prev, back: true, ...more } }]] };
  }
  // 날짜 옮기기도 여러 번 해도 결과가 같다.
  if (r.code === 'UNKNOWN') return { text: '확인 못 했어요. 날짜가 옮겨졌는지 모르겠어요.', buttons: retry('다시 확인', 'google.taskMove', { id, due, back: true, ...more }) };
  return { text: problem(r.code) };
}

// ---- 할 일을 말로 옮기기·끝내기(2026-12-28 사용자 결정) ---------------------------------------------------------------
// word = commands.parseTaskWord 결과, list = core가 서버 표에서 찾은 '그 봇 메시지의 할 일'({ tasks: [{ id, item?, hm? }], numbered, more }).
// 짐작으로 고르지 않는다: 하나면 바로, 번호가 있으면 그 번호, 그 밖에는 단추로 묻는다. '다'는 확인 단추를 먼저 보인다.
const APPLY_DATA_MAX = 1400; // core의 단추 자료 상한(1,500바이트) 안쪽
const applyFits = (data) => new TextEncoder().encode(JSON.stringify(data)).length <= APPLY_DATA_MAX;
const pickedTask = (t, i) => ({ id: t.id, n: Number.isInteger(t.n) ? t.n : i + 1, ...(typeof t.item === 'string' && isTime(t.hm) ? { item: t.item, hm: t.hm } : {}) });
const pickedTasks = (list) => (Array.isArray(list) ? list : []).filter((t) => t && typeof t.id === 'string' && t.id).slice(0, 15).map(pickedTask);

async function taskWord(ctx, { word, list } = {}) {
  const all = pickedTasks(list?.tasks);
  const op = word?.op === 'done' ? 'done' : 'move';
  if (!all.length || !word) return { text: problem('NOT_FOUND') };
  if (word.bad === 'time') return { text: `날짜만 옮길 수 있어요. 옮기지 않았어요.\n${WORD_EXAMPLE}` };
  if (word.bad) return { text: `날짜를 못 알아들었어요. 옮기지 않았어요.\n${WORD_EXAMPLE}` };
  if (word.past) return { text: `지난 날짜예요(${fmtLong(ctx, word.date)}). 옮기지 않았어요.` };
  let tasks = all, go = false;
  // 번호는 번호가 보이는 글에서만 뜻이 있다(할 일이 하나뿐이면 1번은 그것이다).
  if (word.numbers && (list.numbered === true || all.length === 1)) {
    const missing = word.numbers.filter((n) => !all.some((t) => t.n === n));
    if (missing.length) return { text: `${missing.join(', ')}번은 없어요. 바뀐 것은 없어요. ${all.length > 1 ? `1~${all.length}번에서` : '1번만'} 고를 수 있어요.` };
    tasks = all.filter((t) => word.numbers.includes(t.n));
    go = true;
  }
  const data = { op, due: word.date ?? null, tasks, go, ...(word.all ? { all: true } : {}), ...(list.more > 0 ? { more: list.more } : {}) };
  if (word.week) return askDay(ctx, word.week, data);
  return taskApply(ctx, data);
}
// 요일 없이 주만 쓴 것: 요일을 짐작하지 않고 단추로 묻는다(지난 날은 뺀다).
function askDay(ctx, monday, data) {
  if (!applyFits({ ...data, due: monday })) return { text: `요일까지 써 주세요. 옮기지 않았어요.\n${WORD_EXAMPLE}` };
  const today = kstDay(nowMs(ctx));
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i)).filter((d) => d >= today);
  const cells = days.map((d) => ({ label: `${DOW[new Date(d + 'T00:00:00Z').getUTCDay()]} ${+d.slice(5, 7)}/${+d.slice(8, 10)}`, action: 'google.taskApply', data: { ...data, due: d } }));
  const weeks = Math.round((Date.parse(monday) - Date.parse(today)) / DAY_MS);
  return { text: `${weeks <= 0 ? '이번 주' : weeks <= 7 ? '다음 주' : '다다음 주'} 무슨 요일로 옮길까요? 아래에서 골라 주세요.`, buttons: [cells.slice(0, 4), cells.slice(4)].filter((r) => r.length) };
}
// data = { op, due, tasks, go(어느 것인지 정해짐), all('다'), more }. 단추에서 다시 들어오는 자료도 여기서 다시 확인한다.
async function taskApply(ctx, d) {
  const tasks = pickedTasks(d?.tasks), op = d?.op === 'done' ? 'done' : 'move', due = d?.due ?? null;
  if (!tasks.length || (op === 'move' && !isDay(due))) return { text: problem('BAD_INPUT') };
  if (d.go !== true && tasks.length > 1) return askWhich(ctx, { ...d, op, due, tasks });
  const alerts = op === 'move' && tasks.some((t) => !t.item) ? await waitingAlerts(ctx) : new Map();
  const replies = [];
  for (const t of tasks) {
    replies.push(op === 'done' ? await doneByWord(ctx, t.id) : await taskMove(ctx, t.id, due, { alert: t.item ? { item: t.item, hm: t.hm } : alerts.get(t.id) || {} }));
  }
  if (replies.length === 1) return { ...replies[0], tasks: { list: [{ id: tasks[0].id }], latest: false } };
  return {
    text: replies.map((r, i) => (!r.text.includes(' · ') ? /* 제목이 없는 실패 답 */ `${tasks[i].n}번: ${r.text}` : r.text)).join('\n'),
    buttons: replies.flatMap((r, i) => (r.buttons || []).map((row) => row.map((b) => ({ ...b, label: `${tasks[i].n} ${b.label}` })))),
  };
}
// 어느 것인지 묻기. 제목은 지금 구글에서 읽어 보이기만 하고(저장하지 않음), 끝냈거나 없어진 것은 뺀다. 번호는 처음 목록의 번호 그대로.
async function askWhich(ctx, d) {
  const r = await api.listTasks(ctx);
  if (!r.ok) return { text: problem(r.code) };
  const title = new Map(r.tasks.map((t) => [t.id, t.title]));
  const open = d.tasks.filter((t) => title.has(t.id));
  if (!open.length) return { text: '그 목록에 남은 할 일이 없어요. 바뀐 것은 없어요.' };
  const lines = open.map((t) => `${t.n}. ${short(title.get(t.id))}`).join('\n');
  const verb = d.op === 'done' ? '끝낼까요?' : '옮길까요?', to = d.op === 'move' ? ` ${fmtLong(ctx, d.due)}` : '';
  const one = (t) => ({ op: d.op, due: d.due, tasks: [t], go: true });
  if (d.all === true) {
    const data = { op: d.op, due: d.due, tasks: open, go: true };
    if (!applyFits(data)) return { text: '한 번에 하기에는 많아요. 바뀐 것은 없어요. 번호로 나눠 써 주세요.' };
    return { text: `할 일 ${open.length}개를 모두${to ? to + '로' : ''} ${verb}\n${lines}`, buttons: [[{ label: d.op === 'done' ? '모두 끝냄' : '모두 옮기기', action: 'google.taskApply', data }, { label: '그만', action: 'google.taskStop', data: {} }]] };
  }
  const cells = open.map((t) => ({ label: `${t.n}번`, action: 'google.taskApply', data: one(t) }));
  const rows = [];
  for (let i = 0; i < cells.length; i += 5) rows.push(cells.slice(i, i + 5));
  return { text: `어느 것을 ${verb}${to ? ` (${to.trim()})` : ''}\n${lines}${d.more > 0 ? `\n외 ${d.more}개는 \`할일\`로 보세요.` : ''}`, buttons: rows };
}
// 기다리는 시각 알림이 딸린 할 일: 할 일 번호 → { item, hm }. 못 읽으면 비운다(뒤로 옮긴 것은 알림 엔진이 보내기 직전에 다시 건다).
async function waitingAlerts(ctx) {
  const out = new Map();
  const r = await ctx.tool('tgb_alerts_get', {});
  for (const it of r?.ok && Array.isArray(r.data?.items) ? r.data.items : []) {
    const at = Date.parse(it?.at);
    if (it?.kind === 'task' && typeof it.task_id === 'string' && typeof it.id === 'string' && Number.isFinite(at)) out.set(it.task_id, { item: it.id, hm: clock(at) });
  }
  return out;
}
// 끝낸 할 일의 시각 알림은 알림 엔진이 보내기 직전에 확인해 닫는다([끝냄 취소]를 누르면 알림도 그대로 산다).
async function doneByWord(ctx, id) {
  const cur = await api.getTask(ctx, id);
  if (!cur.ok) return { text: problem(cur.code) };
  if (!cur.task) return { text: problem('NOT_FOUND') };
  if (cur.task.done) return { text: `이미 끝낸 할 일이에요 · ${short(cur.task.title)}` };
  const reply = await taskDone(ctx, { id }, true);
  await ctx.tool('tgb_alert_mark', { stale: true });
  return reply;
}

// ---- 일정 ----------------------------------------------------------------------------------------------------------
const eventWhen = (e, ctx) => { const day = ctx ? fmtDayY(ctx, e.day) : fmtDay(e.day); return e.allDay ? `${day} 하루 종일` : `${day} ${clock(e.startMs)}~${clock(e.endMs)}`; };
function madeEvent(ctx, event, calendarName, head = '일정 만들었어요', fresh = false) {
  return {
    text: `${head}\n제목: ${short(event.title)}\n날짜: ${eventWhen(event, ctx)}${event.location ? `\n장소: ${short(event.location, 40)}` : ''}${calendarName ? `\n달력: ${short(calendarName, 40)}` : ''}`,
    record: eventRecord(ctx, event, fresh),
  };
}
const eventOf = (d) => ({
  title: String(d?.title || '').trim(), day: d?.day, time: isTime(d?.time) ? d.time : null,
  endDay: isDay(d?.endDay) ? d.endDay : null, endTime: isTime(d?.time) && isTime(d?.endTime) ? d.endTime : null,
  location: String(d?.location || ''), notes: String(d?.notes || ''),
});
async function createEvent(ctx, e) {
  const r = await api.addEvent(ctx, e);
  if (r.ok) return madeEvent(ctx, r.event, r.calendarName, '일정 만들었어요', true);
  if (r.code === 'UNKNOWN') return recheckReply('일정이', { kind: 'event', ...e });
  return { text: problem(r.code, '일정은 만들지 않았어요.') };
}
async function eventFromText(ctx, parser, line, notes) {
  if (!parser?.parseEvent) return { text: '지금은 날짜를 읽을 수 없어요. 일정은 만들지 않았어요.' };
  const p = parser.parseEvent(line, nowMs(ctx));
  if (!p || p.unknown || (p.date != null && !isDay(p.date)) || (p.time != null && !isTime(p.time))) return { text: `날짜를 못 알아들었어요. 만들지 않았어요.\n${EVENT_EXAMPLE}` };
  if (!p.date) return { text: `언제인지 써 주세요. 만들지 않았어요.\n${EVENT_EXAMPLE}` };
  if (p.empty || !String(p.title || '').trim()) return { text: `일정 제목이 없어요. 만들지 않았어요.\n${EVENT_EXAMPLE}` };
  const e = eventOf({ title: p.title, day: p.date, time: p.time, endDay: p.endDate, endTime: p.endTime, location: p.location, notes });
  if (p.past) {
    if (!fits(e)) return { text: `지난 날짜예요(${fmtDayY(ctx, e.day)}). 만들지 않았어요. 날짜를 고쳐 다시 보내 주세요.` };
    return { text: `지난 날짜예요.\n제목: ${short(e.title)}\n날짜: ${fmtDayY(ctx, e.day)}${e.time ? ' ' + e.time : ''}\n그래도 만들까요?`, buttons: [[{ label: '그래도 만들기', action: 'google.eventMake', data: e }, { label: '그만', action: 'google.cancel', data: {} }]] };
  }
  return createEvent(ctx, e);
}

// ---- 오늘·내일·이번주 ----------------------------------------------------------------------------------------------
function eventLine(e) {
  const place = e.location ? ` @${short(e.location, 40)}` : '';
  return `· ${e.allDay ? '하루 종일' : `${clock(e.startMs)}~${clock(e.endMs)}`} ${short(e.title)}${place}`;
}
// 그날에 걸친 일정: 하루 종일은 [시작, 끝) 날짜 사이, 시각 있는 일정은 시작한 날(범위 전에 시작했으면 첫날).
const eventsOn = (events, day, first) => events.filter((e) => (e.allDay ? e.start <= day && day < (e.end || addDays(e.start, 1)) : (e.day < first ? first : e.day) === day));
async function agenda(ctx, kind) {
  const today = kstDay(nowMs(ctx));
  const first = kind === 'tomorrow' ? addDays(today, 1) : today;
  const dow = new Date(today + 'T00:00:00Z').getUTCDay();
  const last = kind === 'week' ? addDays(today, (7 - dow) % 7) : first; // 이번 주 = 오늘부터 일요일까지
  const [ev, tk] = await Promise.all([api.listEvents(ctx, dayStartMs(first), dayStartMs(last) + DAY_MS), api.listTasks(ctx)]);
  if (!ev.ok && !tk.ok) return { text: problem(ev.code) };
  const title = kind === 'today' ? `오늘 ${fmtDay(first)}` : kind === 'tomorrow' ? `내일 ${fmtDay(first)}` : `이번 주 ${fmtDay(first)}~${fmtDay(last)}`;
  const out = [title, ''];
  if (!ev.ok) out.push('일정은 지금 확인 못 했어요.');
  else {
    let shown = 0, total = 0;
    const blocks = [];
    for (let d = first; d <= last; d = addDays(d, 1)) {
      const list = eventsOn(ev.events, d, first); // google-api가 하루 종일 먼저·시각순으로 준다
      total += list.length;
      const take = list.slice(0, Math.max(0, AGENDA_EVENTS - shown));
      shown += take.length;
      if (take.length) blocks.push((kind === 'week' ? fmtDay(d) + '\n' : '') + take.map(eventLine).join('\n'));
    }
    out.push(total ? `일정 ${total}개` : '일정이 없어요.');
    if (blocks.length) out.push(blocks.join(kind === 'week' ? '\n\n' : '\n'));
    if (total > shown) out.push(`외 ${total - shown}개`);
    if (ev.partial) out.push('(달력 몇 개는 지금 확인 못 했어요.)');
  }
  out.push('');
  let shownTasks = [];
  if (!tk.ok) out.push('할 일은 지금 확인 못 했어요.');
  else {
    // 오늘·이번 주에는 기한 지난 것도 함께, 내일은 내일 마감만. 기한 없는 할 일은 `할일` 목록에서 본다.
    const list = tk.tasks.filter((t) => t.due && (kind === 'tomorrow' ? t.due === first : t.due <= last));
    shownTasks = list;
    out.push(list.length ? `할 일 ${list.length}개` : '마감인 할 일이 없어요.');
    for (const t of list.slice(0, AGENDA_TASKS)) out.push(`· ${short(t.title)}${t.due === first && kind !== 'week' ? '' : ` (${fmtDay(t.due)}${overdueMark(t, today)})`}`);
    if (list.length > AGENDA_TASKS) out.push(`외 ${list.length - AGENDA_TASKS}개`);
  }
  const reply = { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
  if (shownTasks.length) {
    reply.buttons = [[{ label: '할 일 목록', action: 'google.taskList', data: {} }]];
    // 번호 없이 보인 할 일이라 말로 옮길 때 여럿이면 어느 것인지 되묻는다.
    reply.tasks = { list: shownTasks.slice(0, LIST_ROWS).map((t) => ({ id: t.id })), more: Math.max(0, shownTasks.length - LIST_ROWS) };
  }
  return reply;
}

// ---- 다시 확인 -----------------------------------------------------------------------------------------------------
// 같은 제목·날짜가 이미 있으면 새로 만들지 않는다. 없을 때만 한 번 더 만든다.
async function recheck(ctx, d) {
  const again = () => ({ text: '아직 확인 못 했어요.', buttons: retry('다시 확인', 'google.recheck', d) });
  if (d?.kind === 'task') {
    const t = { title: String(d.title || '').trim(), due: isDay(d.due) ? d.due : null, time: isTime(d.time) ? d.time : null, notes: String(d.notes || '') };
    if (!t.title) return { text: problem('BAD_INPUT') };
    const f = await api.findSameTask(ctx, t);
    if (!f.ok) return f.code === 'UNKNOWN' ? again() : { text: problem(f.code, '할 일은 만들지 않았어요.') };
    if (f.task) return madeTask(ctx, f.task, t, '만들어져 있어요');
    if (d.full !== true) return { text: '만들어지지 않았어요. 다시 보내 주세요.' };
    return createTask(ctx, t);
  }
  if (d?.kind === 'event') {
    const e = eventOf(d);
    if (!e.title || !isDay(e.day)) return { text: problem('BAD_INPUT') };
    const f = await api.findSameEvent(ctx, e);
    if (!f.ok) return f.code === 'UNKNOWN' ? again() : { text: problem(f.code, '일정은 만들지 않았어요.') };
    if (f.event) return madeEvent(ctx, f.event, f.calendarName, '만들어져 있어요');
    if (d.full !== true) return { text: '만들어지지 않았어요. 다시 보내 주세요.' };
    return createEvent(ctx, e);
  }
  return { text: problem('BAD_INPUT') };
}

// ---- 만들기 되돌리기 -----------------------------------------------------------------------------------------------
// 단추는 한 번만 쓰인다(core). data.slot은 core가 서버 표에서 읽어 주는 '누른 봇 메시지가 만든 기록'이다 — 없으면 지우지 않는다.
// 답을 못 받았거나 너무 자주 부른 것만 [다시 되돌리기]를 주고, 그 밖에 지우지 않은 경우에는 [열기]만 다시 붙인다.
// 다시 눌러도 undoCreated의 확인(자리표·10분·지금 상태)을 처음부터 다 거친다. unsure = 앞선 누름에서 지워졌을 수 있다.
async function undo(ctx, d) {
  const isEvent = d?.kind === 'event', what = isEvent ? '일정' : '할 일';
  const open = typeof d?.id === 'string' && d.id
    ? { record: { kind: isEvent ? 'google_event' : 'google_task', id: d.id, version: typeof d.etag === 'string' ? d.etag : null, url: appUrl(ctx, openPath(isEvent ? 'google_event' : 'google_task', d.id)) } }
    : {};
  const r = await api.undoCreated(ctx, { kind: d?.kind, id: d?.id, calendarId: d?.calendarId ?? null, etag: d?.etag, updated: d?.updated ?? null, at: d?.at, slot: d?.slot });
  const unsure = d?.unsure === true;
  if (r.ok) return { text: r.gone ? (unsure ? `되돌렸어요. ${what}은 지워져 있어요.` : `이미 없어요. ${what}은 지워져 있어요.`) : `되돌렸어요. 방금 만든 ${what}을 지웠어요.` };
  if (['UNKNOWN', 'UNAVAILABLE', 'RATE_LIMITED'].includes(r.code)) {
    const mark = unsure || r.code === 'UNKNOWN';
    const text = r.code === 'RATE_LIMITED' ? `너무 잦아서 잠깐 막혔어요. ${mark ? '' : '지우지 않았어요. '}조금 뒤에 다시 눌러 주세요.`
      : mark ? '되돌렸는지 확인하지 못했어요. 다시 눌러 주세요.' : '지금 구글에 닿지 못해 지우지 않았어요. 다시 눌러 주세요.';
    const { slot: _slot, ...keep } = d;
    return { ...open, ...undoRetry(text, 'google.undo', { ...keep, unsure: mark }) };
  }
  // 앞선 누름에서 지워졌을 수 있으면 '지우지 않았어요'라고 말하지 않는다.
  if (unsure && (r.code === 'EXPIRED' || r.code === 'NOT_FOUND')) return { text: '되돌렸는지 확인하지 못했어요. 앱에서 확인해 주세요.', ...open };
  switch (r.code) {
    case 'CHANGED': return { text: `만든 뒤에 바뀌었거나 끝낸 ${what}이라 지우지 않았어요. 앱에서 확인해 주세요.`, ...open };
    case 'REFUSED': return { text: '되풀이 일정이거나 손님이 있는 일정이라 지우지 않았어요. 앱에서 확인해 주세요.', ...open };
    case 'EXPIRED': return { text: '만든 지 10분이 지나 되돌릴 수 없어요. 지우지 않았어요. 앱에서 지워 주세요.', ...open };
    case 'NOT_FOUND': return { text: '봇이 방금 만든 것인지 확인하지 못해 지우지 않았어요. 앱에서 확인해 주세요.', ...open };
    default: return { text: problem(r.code, '지우지 않았어요.'), ...open };
  }
}

// 기다리는 답(10분 안의 다음 글). 전달된 글은 받지 않는다(글 속 내용을 명령처럼 쓰지 않기).
function inputText(data) {
  const input = data?.input;
  if (!input || input.forwarded) return null;
  const raw = typeof input.raw === 'string' ? input.raw : [input.title, input.body].filter((v) => typeof v === 'string' && v).join('\n');
  return raw.trim() ? raw : null;
}

export function createFeature({ parser } = {}) {
  let loaded;
  // 날짜 풀이(../commands.mjs)는 1번 갈래 파일이다. 없거나 못 읽으면 만들지 않고 알린다.
  const getParser = () => (parser ? Promise.resolve(parser) : (loaded ??= import('../commands.mjs').catch(() => null)));
  return Object.freeze({
    id: 'google',
    commands: {
      '할일': {
        help: '할 일 만들기 (할일 내일 15:00 자료 보내기) · 내용 없이 쓰면 남은 할 일',
        run: async (ctx, cmd) => {
          const line = String(cmd?.title ?? '').trim(), notes = String(cmd?.body ?? '').trim();
          if (!line && !notes) return taskList(ctx);
          if (!line) return { text: `첫 줄에 할 일을 써 주세요. 만들지 않았어요.\n${TASK_EXAMPLE}` };
          return taskFromText(ctx, await getParser(), line, notes);
        },
      },
      '일정': {
        help: '일정 만들기 (일정 12/28 14:00 제목 @장소)',
        run: async (ctx, cmd) => {
          const line = String(cmd?.title ?? '').trim(), notes = String(cmd?.body ?? '').trim();
          if (!line) return { text: `일정을 써 주세요.\n${EVENT_EXAMPLE.replace('일정 ', '')}`, expect: { action: 'google.eventInput', data: {} } };
          return eventFromText(ctx, await getParser(), line, notes);
        },
      },
      '오늘': { help: '오늘 일정과 할 일', run: (ctx) => agenda(ctx, 'today') },
      '내일': { help: '내일 일정과 할 일', run: (ctx) => agenda(ctx, 'tomorrow') },
      '이번주': { help: '이번 주 일정과 할 일', run: (ctx) => agenda(ctx, 'week') },
    },
    actions: {
      'google.taskList': (ctx) => taskList(ctx),
      'google.taskNew': () => ({ text: `할 일을 써 주세요.\n${TASK_EXAMPLE.replace('할일 ', '')}`, expect: { action: 'google.taskInput', data: {} } }),
      'google.taskInput': async (ctx, data) => {
        const raw = inputText(data);
        if (!raw) return { text: '받은 글이 없어요. 할 일은 만들지 않았어요.' };
        return taskFromText(ctx, await getParser(), firstLine(raw), restLines(raw));
      },
      'google.taskMake': (ctx, d) => (typeof d?.title === 'string' && d.title.trim() && isDay(d.due)
        ? createTask(ctx, { title: d.title.trim(), due: d.due, time: isTime(d.time) ? d.time : null, notes: String(d.notes || '') })
        : { text: problem('BAD_INPUT', '할 일은 만들지 않았어요.') }),
      // 다른 기능(바로 넣기의 전달한 글 → [할 일])이 넘기는 길: { title, notes, source }.
      // 넘겨받은 제목은 자료다 — 날짜 말로 풀지 않고 글자 그대로 제목으로 쓰며, 날짜는 오늘로 둔다.
      'google.taskAdd': (ctx, d) => {
        const title = typeof d?.title === 'string' ? firstLine(d.title) : '';
        return title
          ? createTask(ctx, { title, due: kstDay(nowMs(ctx)), time: null, notes: typeof d?.notes === 'string' ? d.notes : '' })
          : { text: problem('BAD_INPUT', '할 일은 만들지 않았어요.') };
      },
      'google.taskDone': (ctx, d) => taskDone(ctx, d, true),
      'google.taskUndone': (ctx, d) => taskDone(ctx, d, false),
      'google.taskTomorrow': (ctx, d) => taskMove(ctx, String(d?.id || ''), addDays(kstDay(nowMs(ctx)), 1)),
      'google.taskMove': (ctx, d) => (d?.due === null || isDay(d?.due) ? taskMove(ctx, String(d?.id || ''), d.due, { back: d?.back === true, alert: d?.alert && typeof d.alert === 'object' ? d.alert : null }) : { text: problem('BAD_INPUT') }),
      // 할 일 알림·목록 뒤에 말로 옮기기·끝내기. word·list는 core가 넘긴다(직접 친 글만). taskApply는 물음에 단 단추의 길.
      'google.taskWord': (ctx, d) => taskWord(ctx, d),
      'google.taskApply': (ctx, d) => taskApply(ctx, d),
      'google.taskStop': () => ({ text: '그만뒀어요. 바뀐 것은 없어요.' }),
      'google.eventInput': async (ctx, data) => {
        const raw = inputText(data);
        if (!raw) return { text: '받은 글이 없어요. 일정은 만들지 않았어요.' };
        return eventFromText(ctx, await getParser(), firstLine(raw), restLines(raw));
      },
      'google.eventMake': (ctx, d) => {
        const e = eventOf(d);
        return e.title && isDay(e.day) ? createEvent(ctx, e) : { text: problem('BAD_INPUT', '일정은 만들지 않았어요.') };
      },
      'google.recheck': (ctx, d) => recheck(ctx, d),
      'google.undo': (ctx, d) => undo(ctx, d),
      'google.cancel': () => ({ text: '그만뒀어요. 만들지 않았어요.' }),
    },
  });
}

export const feature = createFeature();
