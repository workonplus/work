// FW111-4a FORGETWORK ④-a(요청 4411): 잊지 말기 '다가오는 것' 묶음의 재료 읽기·상태. 그리는 곳은 forget-list.js 하나(유일한 renderer).
// - 일정·할 일 원본은 Google: 화면이 이미 쓰는 길(google-calendar action=events·status, google-tasks action=tasks)을 그대로 읽는다. 새 권한 범위 없음, AI 호출 없음.
// - [준비됨]·[알림 끄기] 표시(일정 id 해시·날짜만, 제목 저장 없음)는 서버 화면 기억 view_prefs.upcoming_done에 둔다(FW112, 공용 저장 길 view-prefs.js 그대로, 기기 저장 없음).
//   새로 고쳐도·다른 기기에서도 그대로다. 지난 날짜 열쇠는 새로 표시할 때 저절로 버린다(forget-upcoming-model.mjs addMark).
//   서버가 칸을 받지 않으면(검사 거절 400 — 예: 화면 기억 전체 크기 한도) view-prefs가 이 칸만 되돌리므로 이번 접속 동안만 화면 메모리로 기억하고,
//   그리는 쪽(onRefused)에 알려 상태 줄로 '저장하지 못했어요'를 띄운다(FGUPC — 전에는 조용히 넘겨 새로 고치면 줄이 다시 떴다).
// - 할 일 [했음]은 google-tasks toggle(기존 길), [기한 바꾸기]는 기존 할 일 편집 창(KPTUGoogleTasks.openEditor).
import {seoulDateKey, addSeoulDays} from './meeting-time.js';
import {reportCalendarName} from './report-calendar.mjs';
import {viewPrefs} from './view-prefs.js';
import {sharedCalendar, sharedCalendarStatus} from './calendar-week-share.mjs';
import {upcomingItems, doneKey, readMarks, addMark as withMark} from './forget-upcoming-model.mjs';

const enc = encodeURIComponent;
// [준비됨]·[알림 끄기] 표. 홈 숫자와 묶음이 같은 표(서버 칸 하나)를 본다. session = 서버가 칸을 거절했을 때만 쓰는 이번 접속 값.
// FGUPC(2026-12-16): 서버가 표시를 받지 않으면(검사 거절 400·화면 기억 칸을 못 읽은 접속) 화면에서는 빠진 채 두되 조용히 넘기지 않는다 —
// 표시를 그리는 쪽(forget-list.js)에 알려 상태 줄에 '저장하지 못했어요'를 띄운다(새로 고치면 다시 보인다는 것을 사용자가 안다).
let session = null, serverRefused = false;
const refusedListeners = new Set();
const tellRefused = () => { for (const fn of refusedListeners) { try { fn(); } catch { /* 알림만 */ } } };
globalThis.addEventListener?.('kptu:view-prefs-rejected', e => { if ((e.detail?.paths || []).includes('upcoming_done')) { serverRefused = true; tellRefused(); } });
const savedMarks = () => (serverRefused && session ? session : viewPrefs.get('upcoming_done'));
const marksOf = (now = new Date()) => readMarks(savedMarks(), seoulDateKey(now));
async function addMark(key, now = new Date()) {
  const next = withMark(savedMarks(), key, seoulDateKey(now));
  session = next || [];
  viewPrefs.set('upcoming_done', next, {rejectable: true});
  // 화면 기억 칸을 읽지 못한 접속(pending)은 보내지 않고 이번 접속만 기억한다 — 이것도 저장 실패로 알린다.
  if (viewPrefs.status?.() === 'pending') { serverRefused = true; tellRefused(); return; }
  await viewPrefs.flush?.();
  if (viewPrefs.status?.() === 'pending') { serverRefused = true; tellRefused(); }
}
const dayStart = key => new Date(`${key}T00:00:00+09:00`).toISOString();

// 홈 숫자(home-summary.js)와 잊지 말기 묶음이 같은 재료를 한 번만 읽는다(같은 사람·작업공간, 60초 안이면 이어 쓰고 동시에 부르면 한 번만 읽음).
// 읽는 쪽은 실패해도 던지지 않는다(못 읽은 쪽은 빈 목록).
const TTL_MS = 60 * 1000;
let shared = null;
const sharedScope = rt => { const c = rt.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
export function readUpcomingMaterial(rt = window.KPTURuntime, {fresh = false, now = () => new Date(), tasks = null} = {}) {
  // tasks(요청 4823): 홈이 방금 읽은 할 일 전체(google-tasks.js listTasks, 같은 서버 범위). 있으면 같은 목록을 또 묻지 않는다.
  const scope = sharedScope(rt), t = Date.now();
  if (!fresh && shared && shared.scope === scope && t - shared.at < TTL_MS) return shared.promise;
  const promise = (async () => {
    const [e, k] = await Promise.allSettled([readEvents(rt, now, fresh), tasks || readTasks(rt)]);
    // failed(기능 점검 12/28): 읽다가 실패한 쪽(연결하지 않은 것은 실패가 아니다). 그리는 쪽이 '없음' 대신 못 읽었다고 알린다. 실패한 답은 이어 쓰지 않는다([다시]·다음 읽기가 새로 묻게).
    const got = {events: e.status === 'fulfilled' ? e.value : [], tasks: k.status === 'fulfilled' ? k.value : [], failed: {events: e.status !== 'fulfilled', tasks: k.status !== 'fulfilled'}};
    if ((got.failed.events || got.failed.tasks) && shared?.promise === promise) shared = null;
    return got;
  })();
  shared = {scope, at: t, promise};
  return promise;
}
export const dropUpcomingMaterial = () => { shared = null; };
// 홈 숫자용: 지금 보이는 '다가오는 것' 줄(재료를 못 읽으면 빈 목록). 숫자는 이 줄 가운데 안 본 것만 센다(forget-seen-model.mjs).
export async function readUpcomingItems(rt = window.KPTURuntime, now = () => new Date(), read = null) {
  const {events, tasks} = await readUpcomingMaterial(rt, {now, tasks: read});
  return upcomingItems({events, tasks, now: now(), calName: reportCalendarName(), marks: marksOf(now())});
}

async function readEvents(rt, now, fresh = false) {
  const today = seoulDateKey(now()), end = seoulDateKey(addSeoulDays(today, 2));
  // 홈이 그 주 일정을 읽었으면(읽는 중이면) 그 답에서 고른다 — 오늘·내일이 그 주 안일 때. 토요일은 내일이 다음 주라 아래처럼 따로 읽는다(캘린더 목록 답은 그대로 쓴다).
  const home = fresh ? null : sharedCalendar({rt, from: Date.parse(dayStart(today)), to: Date.parse(dayStart(end))});
  const [data, status] = home ? await home.then(got => [{events: got.events}, got.status]) : await Promise.all([
    rt.api(`/functions/v1/google-calendar?action=events&timeMin=${enc(dayStart(today))}&timeMax=${enc(dayStart(end))}`),
    (!fresh && sharedCalendarStatus(rt)) || rt.api('/functions/v1/google-calendar?action=status').catch(() => null)]);
  if (!Array.isArray(data?.events) || data?.connected === false || data?.needs_reconnect || data?.authorized === false) return [];
  const names = new Map((Array.isArray(status?.calendars) ? status.calendars : []).map(c => [c?.id, String(c?.summary ?? '')]));
  return data.events.map(e => ({...e, calendarName: names.get(e.calendarId) ?? ''}));
}
async function readTasks(rt) {
  const data = await rt.api('/functions/v1/google-tasks?action=tasks&pending_scope=all');
  if (data?.error && !data?.needs_reconnect) throw new Error('tasks'); // 서버가 못 읽었다고 답함: 빈 목록이 아니라 실패
  return Array.isArray(data?.tasks) && !data?.needs_reconnect ? data.tasks : [];
}

// onRefused: [준비됨]·[알림 끄기] 표시를 서버가 받지 않았을 때 한 번씩 불린다(그리는 쪽이 상태 줄로 알림).
export function createUpcoming({rt = window.KPTURuntime, win = window, now = () => new Date(), onChange = () => {}, onRefused = () => {}} = {}) {
  refusedListeners.add(onRefused);
  let events = [], tasks = [], loaded = false, run = 0, busy = new Set(), failed = {events: false, tasks: false};
  const marks = () => marksOf(now());
  const items = () => upcomingItems({events, tasks, now: now(), calName: reportCalendarName(), marks: marks()});

  // 두 읽기는 따로 실패해도 된다(Google을 연결하지 않았거나 한쪽이 느려도 다른 쪽 줄은 그린다). 끝나면 loaded = true(그 전에는 묶음을 그리지 않는다).
  async function refresh({fresh = false} = {}) {
    const mine = ++run;
    const got = await readUpcomingMaterial(rt, {fresh, now});
    if (mine !== run) return;
    events = got.events; tasks = got.tasks; failed = got.failed || {events: false, tasks: false}; loaded = true;
    onChange();
  }
  // 누르면 그 줄은 바로 빠진다(표가 먼저 바뀌고 다시 그림). 서버 저장은 뒤에서 하고, 받지 않으면 onRefused.
  function mark(kind, item) {
    const saving = addMark(doneKey(kind, item.id, item.day), now());
    onChange();
    return saving;
  }
  async function taskDone(item) {
    const task = item.task;
    busy.add(`t:${item.id}`); onChange();
    try {
      const data = await rt.api('/functions/v1/google-tasks?action=toggle', {method: 'POST', body: {action: 'toggle', task_list_id: task.taskListId || '@default', task_id: task.id, completed: true}});
      if (data?.error) throw new Error('toggle');
      tasks = tasks.filter(x => x.id !== task.id); dropUpcomingMaterial();
      win.dispatchEvent(new CustomEvent('kptu:todo-radar-changed', {detail: {reload: true}}));
      return true;
    } catch { return false; }
    finally { busy.delete(`t:${item.id}`); onChange(); }
  }
  // FGUPC(같은 종류 전수): [기한 바꾸기]로 기한을 고치거나 다른 화면에서 할 일을 끝내면 그 줄도 바로 다시 판정한다(전에는 화면에 다시 들어올 때까지 남았다).
  // 할 일 창이 알려 주는 바뀐 할 일(detail.task)로 표를 고치고, 모르면 새로 읽는다.
  win.addEventListener?.('kptu:google-tasks-changed', e => {
    const t = e.detail?.task;
    dropUpcomingMaterial();
    if (!loaded) return;
    if (t?.id && tasks.some(x => x.id === t.id)) { tasks = tasks.map(x => x.id === t.id ? {...x, ...t} : x); onChange(); }
    else void refresh({fresh: true});
  });
  // [기한 바꾸기]: 할 일 창이 아직 붙지 않은 화면에서도 열리게 창 모듈을 먼저 붙인다(가족 줄 [할 일로]와 같은 길).
  async function editTask(item) {
    try { await Promise.all([import('./organization-order.js'), import('./google-tasks.js')]); } catch { return false; }
    if (!win.KPTUGoogleTasks?.openEditor) return false;
    win.KPTUGoogleTasks.openEditor(item.task);
    return true;
  }
  return {
    refresh, items, mark, taskDone, editTask,
    get loaded() { return loaded; },
    get failed() { return failed; },
    isBusy: item => busy.has(`${item.kind[0]}:${item.id}`),
  };
}
