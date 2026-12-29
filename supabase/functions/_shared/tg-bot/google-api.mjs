// 텔레그램 봇이 쓰는 구글 할 일·일정 동작(TGBOT 5번). 약속: docs/design/tg-bot-build.md 3절, 설계: docs/design/tg-bot-commands.md 4절.
// - 문지기를 통과한 ctx.userId 한 사람의 구글 연결만 읽는다. 열쇠 읽기·갱신·오류 처리는 _shared/google-calendar-token.ts를 그대로 쓴다
//   (읽기 전용: 연결 줄에 다시 쓰지 않는다). 서버 열쇠로 읽는 길은 아래 READ_PATHS 셋뿐이고 기록 표는 읽지도 쓰지도 않는다.
// - 구글 열쇠를 읽기 전에 반드시 DB 문지기 ctx.tool('tgb_google_gate', …)를 통과한다:
//   읽기 { mode: 'read' }, 쓰기 { mode: 'write', what: 'task'|'event', action: 'create'|'edit'|'undo' }.
//   문지기가 봇 연결·끊김·상한·호출 기록을 맡는다. 답의 user_id가 ctx.userId와 같아야 한다.
//   쓰기는 부를 때마다, 읽기는 같은 ctx에서 한 번 통과한다. 읽기 통과로는 쓰지 못한다.
// - 봇이 쓰는 동작만 있다: 할 일 보기·더하기·끝냄·끝냄 취소·날짜 옮기기, 일정 보기·더하기.
// - **일반 지우기는 없다.** 지우는 곳은 undoCreated 한 곳뿐이다(좁은 예외, 사용자 결정 '방금 만든 것만·10분'):
//   이 연결이 만든 것으로 서버에 적힌 할 일·일정 하나, 만든 지 10분 안, 지금 다시 읽은 etag·updated가 만든 때와 똑같을 때만.
// - 일정은 내가 주인인 달력에만 쓴다(남의 달력에는 쓰지 않는다).
// - 예외를 던지지 않는다. 로그를 남기지 않는다(토큰·제목·구글 주소·구글 답 원문 없음). 실패는 코드만 돌려준다.
import { calendarAccessToken, CalendarTokenError } from '../google-calendar-token.ts';
import { forbiddenKind } from '../google-reply.mjs';

const TASKS = 'https://tasks.googleapis.com/tasks/v1/lists/%40default/tasks'; // 앱과 같이 기본 목록('내 할 일')만
const CAL = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_HOSTS = ['https://tasks.googleapis.com/tasks/v1/', 'https://www.googleapis.com/calendar/v3/'];
const TIMEOUT_MS = 8000, CONCURRENCY = 4, MAX_CALENDARS = 10, MAX_PAGES = 5;
const KST_MS = 9 * 60 * 60 * 1000, DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_DONE_MS = 3 * DAY_MS;
const USER = /^[A-Za-z0-9_-]{1,64}$/, TASK_ID = /^[A-Za-z0-9_-]{1,200}$/, EVENT_ID = /^[A-Za-z0-9_]{1,1024}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_TITLE = 1024, MAX_NOTES = 8000;

const fail = (code) => ({ ok: false, code });
// 구글 답이 실패였을 때: 권한 칸이 빠진 것(scope: true)은 읽기 답에도 남긴다(알림 엔진이 하루 한 번 알린다).
const failOf = (r) => ({ ...fail(r.code === 'NOT_FOUND' ? 'FAILED' : r.code), ...(r.scope === true ? { scope: true } : {}) });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const oneLine = (v, max) => clean(v, max).replace(/\s+/g, ' ');
const sameText = (a, b) => oneLine(a, MAX_TITLE).normalize('NFC') === oneLine(b, MAX_TITLE).normalize('NFC');

export const isDay = (v) => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
export const isTime = (v) => typeof v === 'string' && TIME.test(v);
export const kstDay = (ms) => new Date(ms + KST_MS).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
export const dayStartMs = (day) => Date.parse(day + 'T00:00:00+09:00');
export function nowMs(ctx) {
  const n = typeof ctx?.now === 'function' ? ctx.now() : Date.now();
  const ms = n instanceof Date ? n.getTime() : typeof n === 'string' ? Date.parse(n) : Number(n);
  return Number.isFinite(ms) ? ms : Date.now();
}
// app/report-calendar.mjs calendarKey와 같음(대소문자·띄어쓰기 차이 무시).
const calendarKey = (name) => String(name ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

// ---- 서버 열쇠로 읽는 길(셋뿐, 모두 GET, 내 한 줄) -----------------------------------------------------------------
const READ_PATHS = (userId) => [
  `app_google_calendar_connections?user_id=eq.${userId}&`, // 열쇠·고른 달력
  'public_policy_drive_config?id=eq.1&',                   // 구글 앱 값(앱 하나에 하나)
  `app_profiles?user_id=eq.${userId}&`,                    // 업무 달력 이름 한 칸
];
function reader(ctx) {
  const allowed = READ_PATHS(encodeURIComponent(ctx.userId));
  return {
    rest: async (path) => {
      if (typeof path !== 'string' || !allowed.some((p) => path.startsWith(p))) throw new Error('path_not_allowed');
      const r = await ctx.serviceFetch('/rest/v1/' + path, { method: 'GET', headers: { Accept: 'application/json' } });
      if (!r?.ok) throw new Error('read_failed');
      return await r.json();
    },
  };
}

// ---- 문지기 → 열쇠 ------------------------------------------------------------------------------------------------
// 같은 ctx(메시지 하나·사람 하나) 안에서는 열쇠와 달력 설정을 한 번만 읽는다. 값은 ctx와 함께 사라진다.
const sessions = new WeakMap();
const GATE_CODES = new Set(['NOT_ALLOWED', 'RATE_LIMITED', 'LOCKED', 'NOT_READY']);
// 문지기를 통과하지 못하면 서버 열쇠로 아무것도 읽지 않는다. 문지기가 답하지 않으면(UNKNOWN 등) 막힌 것으로 본다.
// 통과 답의 user_id(Auth가 확인한 열쇠의 주인)가 ctx.userId와 다르면 막는다.
async function gate(ctx, args) {
  let r;
  try { r = await ctx.tool('tgb_google_gate', args); } catch { r = null; }
  if (r?.ok === true) return r.data && typeof r.data === 'object' && r.data.user_id === ctx.userId ? { ok: true } : fail('NOT_ALLOWED');
  return fail(GATE_CODES.has(r?.code) ? r.code : r?.code === 'DISCONNECTED' ? 'NOT_ALLOWED' : 'UNAVAILABLE');
}
function stateOf(ctx) {
  let st = sessions.get(ctx);
  if (!st) { st = { read: null, opened: null }; sessions.set(ctx, st); }
  return st;
}
async function session(ctx, op) {
  if (!ctx || typeof ctx !== 'object' || typeof ctx.userId !== 'string' || !USER.test(ctx.userId) || typeof ctx.serviceFetch !== 'function' || typeof ctx.tool !== 'function') return fail('NOT_ALLOWED');
  const st = stateOf(ctx);
  let g;
  if (op !== 'read') g = await gate(ctx, { mode: 'write', what: op.what, action: op.action }); // 쓰기는 한 번 쓸 때마다 문지기(상한·호출 기록)
  else {
    g = await (st.read ??= gate(ctx, { mode: 'read' }));
    if (!g.ok) st.read = null; // 거절은 기억하지 않는다
  }
  if (!g.ok) return g;
  const s = await (st.opened ??= openSession(ctx));
  if (!s.ok) st.opened = null;
  return s;
}
async function openSession(ctx) {
  const rd = reader(ctx);
  let token;
  try {
    token = await calendarAccessToken(rd, ctx.userId, { fetch: fetchOf(ctx), now: () => nowMs(ctx), log: () => {} });
  } catch (e) {
    const code = e instanceof CalendarTokenError ? e.code : '';
    // calendar_not_connected·calendar_auth = 앱에서 다시 연결해야 함. 그 밖(설정·통신)은 구글에 닿기 전에 멈춘 것.
    // reconnect: 연결했던 것이 끊겨 다시 연결해야만 풀림(알림 엔진이 하루 한 번 알린다). 한 번도 연결하지 않은 것·잠깐의 오류에는 없다.
    return { ...fail(code === 'calendar_not_connected' || code === 'calendar_auth' ? 'NOT_CONNECTED' : 'UNAVAILABLE'), ...(e?.reconnect === true ? { reconnect: true } : {}) };
  }
  return { ok: true, token, rd, prefs: null, calendars: null };
}
// 고른 달력·업무 달력 이름(일정에서만 필요). 못 읽으면 앱 기본값(primary, 이름 없음)으로 둔다.
async function prefsOf(ctx, s) {
  if (!s.prefs) {
    s.prefs = (async () => {
      const uid = encodeURIComponent(ctx.userId);
      const [conn, profile] = await Promise.all([
        s.rd.rest(`app_google_calendar_connections?user_id=eq.${uid}&select=user_id,calendar_ids&limit=1`).then((r) => (Array.isArray(r) ? r[0] : null), () => null),
        s.rd.rest(`app_profiles?user_id=eq.${uid}&select=report_calendar:view_prefs->report_calendar&limit=1`).then((r) => (Array.isArray(r) ? r[0] : null), () => null),
      ]);
      const ids = (Array.isArray(conn?.calendar_ids) ? conn.calendar_ids : []).filter((v) => typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[\u0000-\u001f\u007f]/.test(v));
      return { selected: ids.length ? [...new Set(ids)] : ['primary'], workKey: calendarKey(typeof profile?.report_calendar === 'string' ? profile.report_calendar : '') };
    })();
  }
  return s.prefs;
}
async function calendarsOf(ctx, s) {
  if (!s.calendars) s.calendars = google(ctx, s, `${CAL}/users/me/calendarList?minAccessRole=reader&maxResults=250`).then((r) => (r.ok ? { ok: true, items: Array.isArray(r.data?.items) ? r.data.items : [] } : r));
  const r = await s.calendars;
  if (!r.ok) s.calendars = null; // 실패는 기억하지 않는다
  return r;
}

// ---- 구글 부르기 ---------------------------------------------------------------------------------------------------
const METHODS = new Set(['GET', 'POST', 'PATCH']); // 통째 바꾸기는 보내지 않는다. 지우기는 undoCreated만(아래 UNDO 표식)
const UNDO = Symbol('undo'); // 이 파일 안에서만 쓰는 표식: 이것 없이는 위 셋 말고 다른 방식으로 부를 수 없다
const fetchOf = (ctx) => (typeof ctx?.fetch === 'function' ? ctx.fetch : globalThis.fetch);
// → { ok: true, data } | { ok: false, code, status? }
// code: NOT_CONNECTED(401·권한 모자람) · RATE_LIMITED · NOT_FOUND(404·410) · CHANGED(412) · UNKNOWN(시간 넘김·통신 끊김·5xx = 됐는지 모름) · FAILED
async function google(ctx, s, url, { method = 'GET', body, ifMatch, only } = {}) {
  if (!GOOGLE_HOSTS.some((h) => url.startsWith(h)) || !(METHODS.has(method) || only === UNDO)) return fail('FAILED');
  let r;
  try {
    r = await fetchOf(ctx)(url, {
      method,
      headers: { Authorization: `Bearer ${s.token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(ifMatch ? { 'If-Match': ifMatch } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return fail('UNKNOWN');
  }
  if (r.status === 204) return { ok: true, data: {} };
  let d = null;
  try { d = await r.json(); } catch { d = null; }
  if (r.ok) return d && typeof d === 'object' ? { ok: true, data: d } : fail('UNKNOWN');
  const status = r.status;
  if (status >= 500 || status === 408) return { ...fail('UNKNOWN'), status };
  if (status === 401) return { ...fail('NOT_CONNECTED'), status };
  if (status === 404 || status === 410) return { ...fail('NOT_FOUND'), status };
  if (status === 412) return { ...fail('CHANGED'), status };
  if (status === 429) return { ...fail('RATE_LIMITED'), status };
  if (status === 403) {
    const kind = forbiddenKind(403, d);
    if (kind === 'rate') return { ...fail('RATE_LIMITED'), status };
    if (kind === 'scope') return { ...fail('NOT_CONNECTED'), status, scope: true };
  }
  return { ...fail('FAILED'), status };
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---- 할 일 ---------------------------------------------------------------------------------------------------------
function normTask(t) {
  const due = String(t?.due || '').slice(0, 10);
  return {
    id: String(t?.id || ''), title: oneLine(t?.title, MAX_TITLE) || '(제목 없음)', notes: typeof t?.notes === 'string' ? t.notes : '',
    due: isDay(due) ? due : null, done: t?.status === 'completed',
    completedAt: typeof t?.completed === 'string' ? t.completed : null, updated: typeof t?.updated === 'string' ? t.updated : null,
    url: typeof t?.webViewLink === 'string' && t.webViewLink.startsWith('https://') ? t.webViewLink : '', etag: typeof t?.etag === 'string' ? t.etag : '',
  };
}
const byDue = (a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1) || (a.due || '9999-99-99').localeCompare(b.due || '9999-99-99') || a.title.localeCompare(b.title, 'ko');
async function taskPages(ctx, s, params) {
  const items = [];
  let pageToken = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({ maxResults: '100', ...params });
    if (pageToken) q.set('pageToken', pageToken);
    const r = await google(ctx, s, `${TASKS}?${q}`);
    if (!r.ok) return r;
    items.push(...(Array.isArray(r.data?.items) ? r.data.items : []));
    pageToken = typeof r.data?.nextPageToken === 'string' ? r.data.nextPageToken : '';
    if (!pageToken) break;
  }
  return { ok: true, items };
}

// 끝내지 않은 할 일 모두(기본 목록). done: true면 최근 3일 안에 끝낸 것도 함께.
export async function listTasks(ctx, { done = false } = {}) {
  const s = await session(ctx, 'read');
  if (!s.ok) return s;
  const jobs = [taskPages(ctx, s, { showCompleted: 'false' })];
  if (done) jobs.push(taskPages(ctx, s, { showCompleted: 'true', showHidden: 'true', completedMin: new Date(nowMs(ctx) - RECENT_DONE_MS).toISOString() }));
  const [pending, finished] = await Promise.all(jobs);
  if (!pending.ok) return failOf(pending);
  const out = [], seen = new Set();
  for (const [list, wantDone] of [[pending.items, false], [finished?.ok ? finished.items : [], true]]) {
    for (const raw of list) {
      if (!raw || typeof raw.id !== 'string' || raw.deleted === true || seen.has(raw.id) || (raw.status === 'completed') !== wantDone) continue;
      seen.add(raw.id);
      out.push(normTask(raw));
    }
  }
  return { ok: true, tasks: out.sort(byDue) };
}
// 한 건. 없거나 지워졌으면 task: null.
export async function getTask(ctx, taskId) {
  if (typeof taskId !== 'string' || !TASK_ID.test(taskId)) return fail('BAD_INPUT');
  const s = await session(ctx, 'read');
  if (!s.ok) return s;
  const r = await google(ctx, s, `${TASKS}/${encodeURIComponent(taskId)}`);
  if (!r.ok) return r.code === 'NOT_FOUND' ? { ok: true, task: null } : failOf(r);
  return { ok: true, task: r.data.deleted === true ? null : normTask(r.data) };
}
// 날짜를 안 주면 기한 없는 할 일. 구글 할 일은 날짜만 받는다(시각은 봇 알림이 따로 가진다).
export async function addTask(ctx, { title, due = null, notes = '' } = {}) {
  const name = oneLine(title, MAX_TITLE);
  if (!name || (due !== null && !isDay(due))) return fail('BAD_INPUT');
  const s = await session(ctx, { what: 'task', action: 'create' });
  if (!s.ok) return s;
  const body = { title: name, notes: clean(notes, MAX_NOTES) };
  if (due) body.due = due + 'T00:00:00.000Z';
  const r = await google(ctx, s, TASKS, { method: 'POST', body });
  if (!r.ok) return fail(r.code === 'NOT_FOUND' ? 'FAILED' : r.code);
  return typeof r.data.id === 'string' && r.data.id ? { ok: true, task: normTask(r.data) } : fail('UNKNOWN');
}
async function patchTask(ctx, taskId, patch) {
  if (typeof taskId !== 'string' || !TASK_ID.test(taskId)) return fail('BAD_INPUT');
  const s = await session(ctx, { what: 'task', action: 'edit' });
  if (!s.ok) return s;
  const r = await google(ctx, s, `${TASKS}/${encodeURIComponent(taskId)}`, { method: 'PATCH', body: patch });
  return r.ok ? { ok: true, task: normTask(r.data) } : fail(r.code);
}
// 끝냄(true)·끝냄 취소(false). 없는 할 일은 NOT_FOUND.
export const setTaskDone = (ctx, taskId, done) => patchTask(ctx, taskId, done ? { status: 'completed', completed: new Date(nowMs(ctx)).toISOString() } : { status: 'needsAction', completed: null });
// 날짜 옮기기. due: null이면 기한 없음으로.
export const moveTask = (ctx, taskId, due) => (due === null || isDay(due) ? patchTask(ctx, taskId, { due: due ? due + 'T00:00:00.000Z' : null }) : Promise.resolve(fail('BAD_INPUT')));
// 다시 확인용: 끝내지 않은 할 일 중 제목·날짜가 같은 것.
export async function findSameTask(ctx, { title, due = null } = {}) {
  const r = await listTasks(ctx);
  if (!r.ok) return r;
  return { ok: true, task: r.tasks.find((t) => sameText(t.title, title) && (t.due || null) === (due || null)) ?? null };
}

// ---- 일정 ----------------------------------------------------------------------------------------------------------
const calOf = (items, id) => items.find((c) => c?.id === id || (id === 'primary' && c?.primary === true)) ?? null;
// 일정에 붙인 담당조직(앱 일정 창이 비공개 확장 칸 kptu_suborg_ids에 적은 id 목록). 모양이 다르면 빈 목록.
function organizationIds(e) {
  try {
    const ids = JSON.parse(e?.extendedProperties?.private?.kptu_suborg_ids || '[]');
    return (Array.isArray(ids) ? ids : []).filter((v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)).slice(0, 10);
  } catch { return []; }
}
function normEvent(e, calendarId, cal, workKey) {
  const allDay = typeof e?.start?.date === 'string';
  const start = allDay ? e.start.date : String(e?.start?.dateTime || ''), end = allDay ? String(e?.end?.date || '') : String(e?.end?.dateTime || '');
  const startMs = allDay ? dayStartMs(start) : Date.parse(start), endRaw = allDay ? dayStartMs(end) : Date.parse(end);
  if (!Number.isFinite(startMs)) return null;
  return {
    id: String(e.id), calendarId, title: oneLine(e.summary, MAX_TITLE) || '(제목 없음)', allDay, start, end,
    startMs, endMs: Number.isFinite(endRaw) ? endRaw : startMs, day: kstDay(startMs),
    location: oneLine(e.location, 500), url: typeof e.htmlLink === 'string' && e.htmlLink.startsWith('https://') ? e.htmlLink : '',
    organizationIds: organizationIds(e),
    recurring: !!(e.recurringEventId || (Array.isArray(e.recurrence) && e.recurrence.length)),
    own: cal?.accessRole === 'owner', work: !workKey || calendarKey(cal?.summary) === workKey,
    etag: typeof e.etag === 'string' ? e.etag : '', updated: typeof e.updated === 'string' ? e.updated : null,
  };
}
const byStart = (a, b) => a.day.localeCompare(b.day) || (a.allDay === b.allDay ? 0 : a.allDay ? -1 : 1) || a.startMs - b.startMs || a.title.localeCompare(b.title, 'ko');
const toMs = (v) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(String(v)));

// [from, to) 사이에 걸친 일정. 읽는 달력은 앱 달력 화면과 같다(연결에 고른 달력, 없으면 primary).
// ownOnly: 내가 주인인 달력만(구독한 남의 달력 뺌). 차례: 날짜 → 하루 종일 먼저 → 시작 시각.
export async function listEvents(ctx, from, to, { ownOnly = false } = {}) {
  const a = toMs(from), b = toMs(to);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a || b - a > 62 * DAY_MS) return fail('BAD_INPUT');
  const s = await session(ctx, 'read');
  if (!s.ok) return s;
  const [prefs, list] = await Promise.all([prefsOf(ctx, s), calendarsOf(ctx, s)]);
  if (!list.ok) return failOf(list);
  const ids = prefs.selected.filter((id) => !ownOnly || calOf(list.items, id)?.accessRole === 'owner').slice(0, MAX_CALENDARS);
  if (!ids.length) return { ok: true, events: [], partial: false };
  const q = new URLSearchParams({ timeMin: new Date(a).toISOString(), timeMax: new Date(b).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
  const results = await mapLimit(ids, CONCURRENCY, (id) => google(ctx, s, `${CAL}/calendars/${encodeURIComponent(id)}/events?${q}`));
  const failed = results.filter((r) => !r.ok);
  if (failed.length === results.length) return failOf(failed.find((r) => r.scope) ?? failed[0]);
  const out = [], seen = new Set();
  results.forEach((r, i) => {
    if (!r.ok) return;
    const cal = calOf(list.items, ids[i]);
    for (const raw of Array.isArray(r.data?.items) ? r.data.items : []) {
      if (!raw || typeof raw.id !== 'string' || !raw.id || raw.status === 'cancelled' || seen.has(raw.id)) continue;
      const e = normEvent(raw, ids[i], cal, prefs.workKey);
      if (!e) continue;
      seen.add(raw.id);
      out.push(e);
    }
  });
  return { ok: true, events: out.sort(byStart), partial: failed.length > 0 };
}
// 한 건. 없거나 취소됐으면 event: null.
export async function getEvent(ctx, calendarId, eventId) {
  if (typeof calendarId !== 'string' || !calendarId || calendarId.length > 200 || /[\u0000-\u001f\u007f]/.test(calendarId) || typeof eventId !== 'string' || !EVENT_ID.test(eventId)) return fail('BAD_INPUT');
  const s = await session(ctx, 'read');
  if (!s.ok) return s;
  const r = await google(ctx, s, `${CAL}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`);
  if (!r.ok) return r.code === 'NOT_FOUND' ? { ok: true, event: null } : failOf(r);
  if (r.data.status === 'cancelled') return { ok: true, event: null };
  const [prefs, list] = await Promise.all([prefsOf(ctx, s), calendarsOf(ctx, s)]);
  return { ok: true, event: normEvent(r.data, calendarId, list.ok ? calOf(list.items, calendarId) : null, prefs.workKey) };
}
// 새 일정을 쓸 달력: 앱의 일정 만들기 기본값과 같은 차례(app/calendar-plus.js cmPopulateGoogleCalendars)
// ① 업무 달력 이름과 같은 달력이 딱 하나 ② 고른 달력 중 첫째 ③ 쓸 수 있는 첫째.
// 다만 봇은 내가 주인인 달력(accessRole owner)만 후보로 본다 — 남이 쓰기 권한을 준 달력에는 쓰지 않는다.
export function pickWriteCalendar(items, selected, workKey) {
  const own = (Array.isArray(items) ? items : []).filter((c) => c && typeof c.id === 'string' && c.id && c.accessRole === 'owner');
  const named = workKey ? own.filter((c) => calendarKey(c.summary) === workKey) : [];
  const sel = Array.isArray(selected) ? selected : [];
  return (named.length === 1 ? named[0] : null) ?? own.find((c) => sel.includes(c.id) || (c.primary === true && sel.includes('primary'))) ?? own[0] ?? null;
}
// 한국 시간 벽시계 → RFC3339(+09:00). 한국은 서머타임이 없다.
const kstIso = (day, time) => `${day}T${time}:00+09:00`;
function eventTimes({ day, time = null, endDay = null, endTime = null }) {
  if (!isDay(day) || (time !== null && !isTime(time)) || (endDay !== null && !isDay(endDay)) || (endTime !== null && !isTime(endTime))) return null;
  if (!time) { // 하루 종일: 끝 날짜는 구글처럼 다음 날(배타)
    const last = endDay && endDay >= day ? endDay : day;
    return { start: { date: day }, end: { date: addDays(last, 1) } };
  }
  const startMs = Date.parse(kstIso(day, time));
  let endMs = endTime ? Date.parse(kstIso(endDay || day, endTime)) : startMs + 60 * 60 * 1000; // 끝 시각이 없으면 1시간
  if (endTime && !endDay && endMs <= startMs) endMs += DAY_MS; // 23:00~01:00처럼 자정을 넘김
  if (!(endMs > startMs)) return null;
  const iso = (ms) => new Date(ms + KST_MS).toISOString().slice(0, 19) + '+09:00';
  return { start: { dateTime: iso(startMs), timeZone: 'Asia/Seoul' }, end: { dateTime: iso(endMs), timeZone: 'Asia/Seoul' } };
}
async function writeCalendar(ctx, s) {
  const [prefs, list] = await Promise.all([prefsOf(ctx, s), calendarsOf(ctx, s)]);
  if (!list.ok) return fail(list.code === 'NOT_FOUND' ? 'FAILED' : list.code === 'UNKNOWN' ? 'UNAVAILABLE' : list.code); // 아직 아무것도 쓰지 않음
  const cal = pickWriteCalendar(list.items, prefs.selected, prefs.workKey);
  return cal ? { ok: true, cal, prefs } : fail('NO_CALENDAR');
}
// time이 없으면 하루 종일. → { ok, event, calendarName }
export async function addEvent(ctx, { title, day, time = null, endDay = null, endTime = null, location = '', notes = '' } = {}) {
  const name = oneLine(title, MAX_TITLE), when = eventTimes({ day, time, endDay, endTime });
  if (!name || !when) return fail('BAD_INPUT');
  const s = await session(ctx, { what: 'event', action: 'create' });
  if (!s.ok) return s;
  const w = await writeCalendar(ctx, s);
  if (!w.ok) return w;
  const body = { summary: name, description: clean(notes, MAX_NOTES), location: oneLine(location, 500), ...when };
  const r = await google(ctx, s, `${CAL}/calendars/${encodeURIComponent(w.cal.id)}/events`, { method: 'POST', body });
  if (!r.ok) return fail(r.code === 'NOT_FOUND' ? 'FAILED' : r.code);
  const event = typeof r.data.id === 'string' && r.data.id ? normEvent(r.data, w.cal.id, w.cal, w.prefs.workKey) : null;
  return event ? { ok: true, event, calendarName: oneLine(w.cal.summary, 100) } : fail('UNKNOWN');
}
// 다시 확인용: 쓸 달력의 그날 일정 중 제목·시작이 같은 것.
export async function findSameEvent(ctx, { title, day, time = null } = {}) {
  if (!isDay(day) || (time !== null && !isTime(time))) return fail('BAD_INPUT');
  const s = await session(ctx, 'read');
  if (!s.ok) return s;
  const w = await writeCalendar(ctx, s);
  if (!w.ok) return w;
  const q = new URLSearchParams({ timeMin: new Date(dayStartMs(day)).toISOString(), timeMax: new Date(dayStartMs(day) + DAY_MS).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
  const r = await google(ctx, s, `${CAL}/calendars/${encodeURIComponent(w.cal.id)}/events?${q}`);
  if (!r.ok) return fail(r.code === 'NOT_FOUND' ? 'FAILED' : r.code);
  const wantMs = time ? Date.parse(kstIso(day, time)) : dayStartMs(day);
  for (const raw of Array.isArray(r.data?.items) ? r.data.items : []) {
    if (!raw || typeof raw.id !== 'string' || raw.status === 'cancelled') continue;
    const e = normEvent(raw, w.cal.id, w.cal, w.prefs.workKey);
    if (e && e.allDay === !time && e.startMs === wantMs && sameText(e.title, title)) return { ok: true, event: e, calendarName: oneLine(w.cal.summary, 100) };
  }
  return { ok: true, event: null };
}

// ---- 만들기 되돌리기(지우는 곳은 여기 한 곳) -----------------------------------------------------------------------
// 사용자 결정: 봇이 방금 만든 것만, 10분 안. 일반 지우기 길이 아니다. 아래를 모두 지나야 지운다.
//  ① slot: core가 서버 표(app_tg_bot_messages)에서 읽어 준 '이 봇 메시지가 만든 기록'. 종류·id·만든 때의 etag가 요청과 같아야 한다.
//  ② 만든 지 10분 안(at = 만든 때 서버가 단추 자료에 적어 둔 시각).
//  ③ 문지기 쓰기(action 'undo')를 먼저 통과.
//  ④ 일정은 내가 주인인 달력만. 되풀이 일정·손님 있는 일정은 거절.
//  ⑤ 구글에서 지금 다시 읽어 etag·updated가 만든 때와 똑같을 때만(바뀌었거나 끝냈으면 CHANGED).
//  ⑥ 지우기 요청에 If-Match(만든 때 etag)를 실어, 읽은 뒤 바뀐 것도 구글이 거절하게 한다(할 일 API가 이 머리글을 따르는지는 추정).
// 할 일은 지우면 사용자가 되살릴 화면이 없다(추정). 일정은 구글 달력 휴지통으로 간다(추정).
// → { ok: true, gone } | { ok: false, code }  code: NOT_FOUND(서버 기록 없음·다름) · EXPIRED · CHANGED · REFUSED(되풀이·손님) · NOT_ALLOWED · …
export const UNDO_WINDOW_MS = 10 * 60 * 1000;
export async function undoCreated(ctx, { kind, id, calendarId = null, etag, updated = null, at, slot } = {}) {
  const isEvent = kind === 'event';
  if (!isEvent && kind !== 'task') return fail('BAD_INPUT');
  if (typeof id !== 'string' || !(isEvent ? EVENT_ID : TASK_ID).test(id) || typeof etag !== 'string' || !etag || etag.length > 200 || !Number.isFinite(at)) return fail('BAD_INPUT');
  if (isEvent && (typeof calendarId !== 'string' || !calendarId || calendarId.length > 200 || /[\u0000-\u001f\u007f]/.test(calendarId))) return fail('BAD_INPUT');
  if (!slot || typeof slot !== 'object' || slot.kind !== (isEvent ? 'google_event' : 'google_task') || slot.id !== id || String(slot.version ?? '') !== etag) return fail('NOT_FOUND');
  const age = nowMs(ctx) - at;
  if (!(age >= 0 && age <= UNDO_WINDOW_MS)) return fail('EXPIRED');
  const s = await session(ctx, { what: kind, action: 'undo' });
  if (!s.ok) return s;
  let url = `${TASKS}/${encodeURIComponent(id)}`;
  if (isEvent) {
    const list = await calendarsOf(ctx, s);
    if (!list.ok) return fail(list.code === 'UNKNOWN' ? 'UNAVAILABLE' : list.code === 'NOT_FOUND' ? 'FAILED' : list.code);
    if (calOf(list.items, calendarId)?.accessRole !== 'owner') return fail('NOT_ALLOWED');
    url = `${CAL}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(id)}`;
  }
  const cur = await google(ctx, s, url);
  if (!cur.ok) return cur.code === 'NOT_FOUND' ? { ok: true, gone: true } : fail(cur.code === 'UNKNOWN' ? 'UNAVAILABLE' : cur.code);
  const now = cur.data;
  if (isEvent ? now.status === 'cancelled' : now.deleted === true) return { ok: true, gone: true };
  if (isEvent && (now.recurringEventId || (Array.isArray(now.recurrence) && now.recurrence.length) || (Array.isArray(now.attendees) && now.attendees.length))) return fail('REFUSED');
  if (now.etag !== etag || (updated !== null && now.updated !== updated) || (!isEvent && now.status === 'completed')) return fail('CHANGED');
  const gone = await google(ctx, s, isEvent ? `${url}?sendUpdates=none` : url, { method: 'DELETE', ifMatch: etag, only: UNDO });
  if (!gone.ok) return gone.code === 'NOT_FOUND' ? { ok: true, gone: true } : fail(gone.code);
  return { ok: true, gone: false };
}
