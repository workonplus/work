// 텔레그램 봇 알림 엔진(설계 docs/design/tg-bot-commands.md 2.5절·10절, 약속 docs/design/tg-bot-build.md 3절).
// 두 부분으로 나뉜다.
//   1) 순수 함수: 무엇을 보낼지 고르기(pickAlerts)·구글을 다시 읽을지(needsRefresh)·다음에 깰 시각(nextWake)·알림 글(build*). 시계·통신 없음.
//   2) 실행(runTick): DB 도구와 구글 읽기를 부르고, 보내기 직전에 그 한 건을 다시 확인한 뒤 reply 배열을 돌려준다.
// 예약은 읽기만 한다. 기록(노트·조직·원장·구글 할 일·일정)을 만들거나 고치지 않는다.
//   바뀌는 것은 알림 장부뿐이다: '보냈다' 표시, 하루치 달력·할 일 복사본, 다음에 깰 시각, 끝난 예약 닫기.
// 열쇠를 다루지 않는다: 위임 열쇠 갱신은 core가 줄 잠금으로 하고(예약과 웹훅이 동시에 갱신하지 않게), 이 파일은 받은 ctx만 쓴다.
//   구글 읽기는 5번 갈래 google-api.mjs만 거친다(그 안에서 DB 문지기 tgb_google_gate를 지난다). 이 파일은 구글 열쇠·주소를 모른다.
// 가족·통화 내용은 재료로 읽지 않는다(구글 달력·할 일, 원장 약속, 조직 기록만).
// 로그를 남기지 않는다(제목·이름·본문이 새지 않게 이 파일에는 로그 호출이 없다).

import { openPath } from './open-path.mjs';
import { isSheetEvent, sheetKey, readSheet, buildSheet, readOpenTasks } from './event-sheet.mjs';

const KST = 9 * 3600 * 1000;
const MIN = 60 * 1000;
const DAY_MS = 24 * 3600 * 1000;

export const RETRY_WINDOW_MIN = 30; // 못 보낸 알림은 이 시간 안에서만 다시 보낸다.
export const NIGHT_FROM = 22 * 60; // 22:00
export const NIGHT_TO = 7 * 60; // 07:00
export const REFRESH_SLOTS = Object.freeze(['00:05', '12:00', '15:00', '20:00']); // 정해진 다시 읽기 시각(한국 시간)
export const DIGEST_FRESH_MIN = 10; // 묶음 알림(아침·저녁·하루 전)은 이보다 오래된 복사본이면 다시 읽고 보낸다.
export const DIGEST_KINDS = Object.freeze(['morning', 'evening', 'prep_eve', 'sheet']);
export const SHEETS_PER_TICK = 8; // 일정 전 한 장은 한 판에 8개까지 보고, 남으면 5분 뒤 판에서 이어서 본다.
export const TICK_REPLIES = 20; // core가 한 판에 보내는 알림 수(core.mjs tick). 넘칠 한 장은 열쇠를 잡지 않고 다음 판으로 미룬다.
export const TASK_ROWS = 5; // 할 일은 위 5개 + '외 n개'
export const PROMISE_ROWS = 3; // 기다리는 약속은 한 번에 3건까지 따로 보낸다.
export const BUTTON_TTL = 24 * 3600; // 알림 단추는 하루 동안 누를 수 있다(초).
export const RETRY_WAKE_MIN = 5; // 확인·보내기에 실패했을 때 다시 깰 간격
export const IDLE_WAKE_MIN = 6 * 60; // 할 것이 없어도 이만큼 뒤에는 한 번 깬다.
export const LOCK_DAYS = 30; // 직접 보낸 명령·단추가 이만큼 없으면 잠긴다(잠그는 것은 DB·core).
export const LOCK_WARN_DAYS = 3; // 잠기기 사흘 전부터 아침 알림에 한 줄

// 알림 종류와 처음 값(설계 2.5절 표).
export const ALERT_KINDS = Object.freeze({
  morning: { label: '아침 알림', word: '아침', on: true, time: '07:30' },
  prep_eve: { label: '회의 준비(하루 전)', word: '하루전', on: true, time: '09:00' },
  prep_day: { label: '회의 준비(당일 1시간 전)', word: '당일', on: true, lead: 60 },
  event: { label: '일정 알림(30분 전)', word: '일정', on: true, lead: 30 },
  task: { label: '할 일 알림', word: '할일', on: true },
  evening: { label: '저녁 남은 일·내일 한 장', word: '저녁', on: true, time: '17:30' },
  waiting: { label: '기다리는 약속', word: '약속', on: true, time: '09:00' },
});
export const KIND_ALIASES = Object.freeze({
  아침: 'morning', 아침알림: 'morning', 하루전: 'prep_eve', 회의하루전: 'prep_eve', 회의준비: 'prep_eve', 당일: 'prep_day', 회의당일: 'prep_day',
  일정: 'event', 일정알림: 'event', 할일: 'task', 할일알림: 'task', 저녁: 'evening', 저녁남은일: 'evening', 약속: 'waiting', 기다리는약속: 'waiting',
});

const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = n => String(n).padStart(2, '0');
export const clip = (s, n) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// 한국 시간 조각. 한국은 서머타임이 없어 +9시간 고정이다.
export function kst(ms) {
  const d = new Date(ms + KST);
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  return { day, minutes, hm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}
export const hmToMin = hm => (HM_RE.test(String(hm || '')) ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) : null);
export const dayStartMs = day => Date.parse(`${day}T00:00:00+09:00`);
export const addDays = (day, n) => kst(dayStartMs(day) + n * DAY_MS + 12 * 3600 * 1000).day;
export const atMs = (day, hm) => dayStartMs(day) + hmToMin(hm) * MIN;
export const isNight = minutes => minutes >= NIGHT_FROM || minutes < NIGHT_TO;
export const hmOf = ms => kst(ms).hm;
const md = day => String(day || '').slice(5).replace('-', '/');

// 저장된 설정(바꾼 것만 들어 있음)에 처음 값을 채운다. 모르는 종류·틀린 시각은 버린다.
export function fullPrefs(saved) {
  const out = {};
  for (const [kind, base] of Object.entries(ALERT_KINDS)) {
    const s = saved && typeof saved === 'object' ? saved[kind] : null;
    const one = { on: typeof s?.on === 'boolean' ? s.on : base.on };
    if (base.time) one.time = HM_RE.test(String(s?.time || '')) ? s.time : base.time;
    if (base.lead) one.lead = base.lead;
    out[kind] = one;
  }
  return out;
}

// 잠기기까지 남은 날(올림). 마지막 직접 사용 시각을 모르면 null(한 줄을 넣지 않는다).
export function lockInDays(now, lastDirectMs) {
  if (!Number.isFinite(lastDirectMs)) return null;
  return Math.ceil((lastDirectMs + LOCK_DAYS * DAY_MS - now) / DAY_MS);
}

// 구글을 다시 읽어야 하나. cache = { day, fetchedAt(ms), stale } | null.
//   복사본이 없거나 어제 것 · 봇이 할 일·일정을 바꿔 '낡음' 표시가 있음 · 정해진 시각을 지났는데 그 뒤로 안 읽음.
//   묶음 알림 직전(digest=true)에는 10분보다 오래됐으면 다시 읽는다. 그 밖에는 읽지 않는다(5분마다 구글을 부르지 않음).
export function needsRefresh({ now, cache, digest = false }) {
  const today = kst(now).day;
  if (!cache || cache.day !== today || !Number.isFinite(cache.fetchedAt)) return true;
  if (cache.stale) return true;
  if (digest && now - cache.fetchedAt > DIGEST_FRESH_MIN * MIN) return true;
  return REFRESH_SLOTS.some(hm => { const t = atMs(today, hm); return t <= now && cache.fetchedAt < t; });
}

// 구글이 준 일정·할 일을 알림에 쓰는 작은 모양으로 줄인다(복사본에 넣을 것만, 남의 달력은 넣지 않는다).
export function toSnapshot({ events = [], tasks = [], partial = false }, now) {
  const tomorrow = addDays(kst(now).day, 1);
  return {
    partial: !!partial,
    events: events.filter(e => e && e.own !== false && e.id && Number.isFinite(e.startMs)).slice(0, 100).map(e => ({
      id: String(e.id), cal: String(e.calendarId || ''), title: clip(e.title || '(제목 없음)', 120), allDay: !!e.allDay,
      startMs: e.startMs, day: e.day || kst(e.startMs).day, location: clip(e.location || '', 80), recurring: !!e.recurring, work: e.work !== false,
      ...(Array.isArray(e.organizationIds) && e.organizationIds.length ? { orgs: e.organizationIds } : {}),
    })),
    tasks: tasks.filter(t => t && t.id && !t.done && t.due && t.due <= tomorrow).slice(0, 200)
      .map(t => ({ id: String(t.id), title: clip(t.title || '(제목 없음)', 120), due: t.due })),
  };
}

const isMeeting = e => e.work && !e.allDay && !e.recurring; // 준비 알림 대상: 업무 달력, 하루 종일·반복 제외
const inWindow = (now, dueAt) => now >= dueAt && now < dueAt + RETRY_WINDOW_MIN * MIN;
export const eventKey = (kind, e) => `${kind}:${e.id}:${e.startMs}`;
export const itemKey = it => `item:${it.id}:${it.atMs}`;

// 지금 보낼 알림을 고른다(순수 함수).
//   now: ms · prefs: fullPrefs 결과 · muted: '이 회의 그만'을 누른 일정 id 목록 · sent: 이미 잡았거나 보낸 알림 열쇠 묶음(Set)
//   items: 예약 [{ id, kind:'once'|'task', text, taskId, atMs }] · snapshot: toSnapshot 결과(없으면 구글 알림은 고르지 않음)
//   sheetEvents: 일정 전 한 장이 볼 일정(보통 snapshot의 일정. 할 일만 못 읽은 판에는 새로 읽은 달력)
//   waiting: { count, hidden, canClose, fresh:[{ id, title, who, due }] } · lastDirectMs: 마지막 직접 사용 시각
// 답 { send: [알림], skip: [{ key, itemId }], more: 일정 전 한 장이 다음 판에 남음 } — skip은 30분을 넘겨 버리는 예약(다시 고르지 않게 표시만 한다).
export function pickAlerts({ now, prefs, muted = [], sent = new Set(), items = [], snapshot = null, sheetEvents = snapshot?.events || null, waiting = null, lastDirectMs = null }) {
  const { day: today, minutes } = kst(now);
  const tomorrow = addDays(today, 1);
  const night = isNight(minutes);
  const has = key => sent.has(key);
  const mutedSet = new Set(muted);
  const send = [];
  const skip = [];
  let more = false;
  const events = snapshot?.events || [];
  const tasks = snapshot?.tasks || [];

  // 1) 내가 시각을 정한 예약(알림 HH:MM, 할 일 시각). 밤에도 보낸다.
  for (const it of items) {
    const key = itemKey(it);
    if (has(key) || now < it.atMs) continue;
    if (it.kind === 'task' && !prefs.task.on) continue;
    if (!inWindow(now, it.atMs)) { skip.push({ key, itemId: it.id }); continue; }
    if (it.kind === 'task' && !snapshot) continue; // 구글을 못 읽으면 끝냈는지 확인할 수 없어 보내지 않는다.
    send.push({ key, kind: it.kind === 'task' ? 'task' : 'once', item: it });
  }

  if (snapshot) {
    for (const e of events) {
      if (e.allDay) continue;
      // 2) 회의 준비 — 당일(시작 1시간 전). 밤에는 보내지 않는다(아침 알림에 '밤사이'로 합친다).
      if (prefs.prep_day.on && isMeeting(e) && !mutedSet.has(e.id)) {
        const key = eventKey('prep_day', e);
        if (!has(key) && !night && inWindow(now, e.startMs - prefs.prep_day.lead * MIN) && now < e.startMs) send.push({ key, kind: 'prep_day', event: e });
      }
      // 3) 일정 알림(시작 30분 전). 내 달력 모두, 밤에도 보낸다. 당일 준비 알림이 나간 회의는 건너뛴다.
      if (prefs.event.on) {
        const key = eventKey('event', e);
        if (!has(key) && !has(eventKey('prep_day', e)) && inWindow(now, e.startMs - prefs.event.lead * MIN) && now < e.startMs) {
          send.push({ key, kind: 'event', event: e });
        }
      }
    }
    // 4) 회의 준비 — 하루 전(정한 시각에 내일 회의마다 하나).
    if (prefs.prep_eve.on && inWindow(now, atMs(today, prefs.prep_eve.time))) {
      for (const e of events) {
        if (e.day !== tomorrow || !isMeeting(e) || mutedSet.has(e.id)) continue;
        const key = eventKey('prep_eve', e);
        if (!has(key)) send.push({ key, kind: 'prep_eve', event: e });
      }
    }
    // 5) 아침 알림.
    if (prefs.morning.on && !has(`morning:${today}`) && inWindow(now, atMs(today, prefs.morning.time))) {
      const todays = events.filter(e => e.day === today);
      // 밤이라 못 보낸 당일 준비 알림(시작 1시간 전이 밤 시간이었던 오늘 회의).
      const held = prefs.prep_day.on ? todays.filter(e => isMeeting(e) && !mutedSet.has(e.id) && !has(eventKey('prep_day', e))
        && e.startMs > now && isNight(kst(e.startMs - prefs.prep_day.lead * MIN).minutes)).map(e => e.id) : [];
      const left = lockInDays(now, lastDirectMs);
      send.push({
        key: `morning:${today}`, kind: 'morning', day: today, events: todays, held,
        overdue: tasks.filter(t => t.due < today), dueToday: tasks.filter(t => t.due === today), dueTomorrow: tasks.filter(t => t.due === tomorrow),
        waitingCount: waiting?.count || 0, lockIn: left !== null && left >= 1 && left <= LOCK_WARN_DAYS ? left : 0,
      });
    }
    // 6) 저녁 남은 일: 오늘 마감이 남았을 때만.
    if (prefs.evening.on && !has(`evening:${today}`) && inWindow(now, atMs(today, prefs.evening.time))) {
      const left = tasks.filter(t => t.due === today);
      if (left.length) send.push({ key: `evening:${today}`, kind: 'evening', day: today, tasks: left });
    }
  }

  // 7) 기다리는 약속: 정한 시각에, 새로 기한이 지난 것만(약속마다 한 번).
  if (prefs.waiting.on && waiting && inWindow(now, atMs(today, prefs.waiting.time))) {
    const fresh = (waiting.fresh || []).filter(p => p?.id && !has(`promise:${p.id}`));
    const n = Math.min(fresh.length, PROMISE_ROWS);
    fresh.slice(0, n).forEach((p, i) => send.push({
      key: `promise:${p.id}`, kind: 'waiting', promise: p, canClose: waiting.canClose === true,
      more: i === n - 1 ? fresh.length - n : 0, hidden: i === n - 1 ? waiting.hidden || 0 : 0,
    }));
  }

  // 8) 일정 전 한 장: 저녁 알림과 같은 스위치·같은 시각에, 내일 업무 달력의 시각 있는 일정마다 하루 한 번.
  //    맞는 조직·기록이 있는지는 보내기 직전에 읽어 본다(없으면 보내지 않는다).
  //    맨 뒤에 둔다: 한 판 20개 한도에서 다른 알림을 밀어내지 않고, 자리가 없으면 한 장만 다음 판으로 간다.
  if (sheetEvents && prefs.evening.on && inWindow(now, atMs(today, prefs.evening.time))) {
    const left = sheetEvents.filter(e => isSheetEvent(e, tomorrow) && !mutedSet.has(e.id) && !has(sheetKey(today, e)));
    more = left.length > SHEETS_PER_TICK;
    for (const e of left.slice(0, SHEETS_PER_TICK)) send.push({ key: sheetKey(today, e), kind: 'sheet', event: e });
  }
  return { send, skip, more };
}

// 다음에 깰 시각(ms). 예약은 5분마다 돌지만, 서버는 이 시각이 된 사람만 깨운다(읽기 상한을 아끼려고).
//   후보: 종류마다 정한 시각 · 정해진 다시 읽기 시각 · 예약 · 일정의 1시간 전·30분 전. retry면 5분 뒤, 달력을 못 읽었으면 30분 뒤.
export function nextWake({ now, prefs, items = [], snapshot = null, retry = false }) {
  const { day: today } = kst(now);
  const c = [now + IDLE_WAKE_MIN * MIN];
  const add = t => { if (Number.isFinite(t) && t > now) c.push(t); };
  if (retry) add(now + RETRY_WAKE_MIN * MIN);
  if (!snapshot) add(now + RETRY_WINDOW_MIN * MIN);
  for (const d of [today, addDays(today, 1)]) {
    for (const hm of REFRESH_SLOTS) add(atMs(d, hm));
    for (const k of ['morning', 'prep_eve', 'evening', 'waiting']) if (prefs[k].on) add(atMs(d, prefs[k].time));
  }
  for (const it of items) if (it.kind !== 'task' || prefs.task.on) add(it.atMs);
  for (const e of snapshot?.events || []) {
    if (e.allDay) continue;
    if (prefs.prep_day.on && isMeeting(e)) add(e.startMs - prefs.prep_day.lead * MIN);
    if (prefs.event.on) add(e.startMs - prefs.event.lead * MIN);
  }
  return Math.max(Math.min(...c), now + MIN);
}

// ── 알림 글(순수 함수). HTML 꾸밈 없이 일반 글자만 쓴다. ─────────────────────────────────────────
const btn = (label, action, data, ttl = BUTTON_TTL) => ({ label, action, data, ttl });
const eventLine = e => (e.allDay ? `종일 ${e.title}` : `${hmOf(e.startMs)} ${e.title}`) + (e.location ? ` @${e.location}` : '');
const dueWord = (due, today) => (due < today ? `${md(due)} 지남` : due === today ? '오늘' : '내일');
const DAY_WORDS = ['', '내일', '이틀 뒤', '사흘 뒤'];

function taskRows(tasks, today) {
  const shown = tasks.slice(0, TASK_ROWS);
  const lines = shown.map((t, i) => `${i + 1}. ${t.title} (${dueWord(t.due, today)})`);
  if (tasks.length > shown.length) lines.push(`외 ${tasks.length - shown.length}개`);
  const buttons = shown.map((t, i) => [btn(`${i + 1} 끝냄`, 'alerts.task_done', { id: t.id }), btn(`${i + 1} 내일로`, 'alerts.task_tomorrow', { id: t.id })]);
  // tasks = 이 글의 할 일 번호(제목 없음). core가 서버 표에 적어, 뒤이어 친 `2번 금요일로`가 어느 할 일인지 찾는다.
  return { lines, buttons, tasks: { list: shown.map(t => ({ id: t.id })), numbered: true, more: tasks.length - shown.length } };
}

export function buildMorning(a) {
  const lines = [`아침 알림 · ${md(a.day)}`];
  lines.push('', a.events.length ? '오늘 일정' : '오늘 일정 없음');
  const held = new Set(a.held || []);
  for (const e of a.events.slice(0, 12)) lines.push(`- ${eventLine(e)}${held.has(e.id) ? ' (밤사이 준비 알림을 보내지 않았어요)' : ''}`);
  if (a.events.length > 12) lines.push(`외 ${a.events.length - 12}개`);
  const tasks = [...a.overdue, ...a.dueToday, ...a.dueTomorrow];
  const rows = taskRows(tasks, a.day);
  lines.push('', tasks.length ? `할 일 (지남 ${a.overdue.length} · 오늘 ${a.dueToday.length} · 내일 ${a.dueTomorrow.length})` : '기한이 가까운 할 일 없음', ...rows.lines);
  if (a.waitingCount > 0) lines.push('', `기다리는 약속 ${a.waitingCount}건`);
  const buttons = [...rows.buttons];
  if (a.lockIn >= 1 && a.lockIn <= LOCK_WARN_DAYS) {
    // 알림만 받고 명령을 안 쓰는 사람이 모르게 끊기지 않게: 잠기기 사흘 전부터 한 줄과 단추.
    lines.push('', `${DAY_WORDS[a.lockIn]} 잠겨요. ${LOCK_DAYS}일 동안 직접 보낸 명령이 없어서요. 잠기면 알림도 멈춰요.`);
    buttons.push([btn('계속 쓰기', 'alerts.keep_using', {})]);
  }
  return { text: lines.join('\n'), buttons, alert: a.key, tasks: rows.tasks };
}

export function buildEvening(a) {
  const rows = taskRows(a.tasks, a.day);
  return { text: [`오늘 마감인데 남은 할 일 ${a.tasks.length}개`, ...rows.lines].join('\n'), buttons: rows.buttons, alert: a.key, tasks: rows.tasks };
}

export function buildEvent(a) {
  const e = a.event;
  return {
    text: `곧 시작 · ${hmOf(e.startMs)} ${e.title}${e.location ? `\n장소 ${e.location}` : ''}`,
    buttons: [[btn('10분 뒤 다시', 'alerts.event_again', { title: clip(e.title, 80), start: e.startMs }, 3600)]], alert: a.key,
  };
}

// brief = tgb_meeting_brief 답(없으면 일정 정보만). { orgs:[이름], records:[{ date, text }], last:{ date, text }|null }
export function briefLines(brief, title, rows = 3) {
  const out = [];
  if (!brief) return out;
  if (brief.orgs?.length > 1) { out.push('', `이어진 조직이 여럿이라 기록을 붙이지 않았어요: ${brief.orgs.slice(0, 4).map(n => clip(n, 30)).join(', ')}`); return out; }
  if (brief.records?.length) {
    out.push('', title);
    for (const r of brief.records.slice(0, rows)) out.push(`- ${md(r.date)} ${clip(r.text, 140)}`);
  }
  if (brief.last?.text) out.push('', `지난 회의 결과(${md(brief.last.date)})`, clip(brief.last.text, 240));
  return out;
}
const meetingButtons = (e, ttl) => [[btn('자세히', 'alerts.meeting_more', { title: clip(e.title, 80) }, ttl), btn('이 회의 그만', 'alerts.meeting_mute', { id: e.id }, ttl)]];

export function buildPrepEve(a, brief) {
  const e = a.event;
  const lines = [`내일 회의 · ${hmOf(e.startMs)} ${e.title}${e.location ? ` @${e.location}` : ''}`, ...briefLines(brief, `${clip(brief?.orgs?.[0] || '조직', 30)} 최근 기록`)];
  return { text: lines.join('\n'), alert: a.key, buttons: meetingButtons(e, BUTTON_TTL) };
}

export function buildPrepDay(a, brief) {
  const e = a.event;
  const lines = [`1시간 뒤 회의 · ${hmOf(e.startMs)} ${e.title}`, e.location ? `장소 ${e.location}` : '장소 없음', ...briefLines(brief, '하루 전 뒤로 새로 생긴 기록')];
  return { text: lines.join('\n'), alert: a.key, buttons: meetingButtons(e, 6 * 3600) };
}

export function buildTask(a, task) {
  return {
    text: `할 일 · ${clip(task?.title || '(제목 없음)', 200)}`, alert: a.key,
    tasks: { list: [{ id: a.item.taskId, item: a.item.id, hm: hmOf(a.item.atMs) }] },
    buttons: [[btn('끝냄', 'alerts.task_done', { id: a.item.taskId, item: a.item.id }), btn('1시간 뒤', 'alerts.item_later', { item: a.item.id, minutes: 60 }),
      btn('내일로', 'alerts.task_tomorrow', { id: a.item.taskId, item: a.item.id })]],
  };
}

export function buildOnce(a) {
  return { text: `알림 · ${clip(a.item.text || '', 200)}`, alert: a.key, buttons: [[btn('1시간 뒤', 'alerts.item_later', { item: a.item.id, minutes: 60 })]] };
}

// 약속 한 건. [지킴]·[됐어]는 서버 스위치가 켜진 작업공간에서만 붙고, 꺼져 있으면 [앱에서 열기]만 붙는다.
export function promiseButtons(p, canClose, appUrl) {
  if (canClose) return [[btn('지킴', 'alerts.promise_close', { id: p.id, to: 'fulfilled' }), btn('됐어', 'alerts.promise_close', { id: p.id, to: 'cancelled' })]];
  return appUrl ? [[{ label: '앱에서 열기', url: appUrl }]] : [];
}
export function buildPromise(a, appUrl = '') {
  const p = a.promise;
  const lines = ['기한이 지난 약속', clip(p.title || '(제목 없음)', 200), [p.who ? `상대 ${clip(p.who, 40)}` : '', p.due ? `기한 ${md(p.due)}` : ''].filter(Boolean).join(' · ')].filter(Boolean);
  if (a.more > 0) lines.push('', `그 밖 ${a.more}건은 '약속'이라고 쳐서 보세요.`);
  if (a.hidden > 0) lines.push(`알림에 내용을 넣지 않은 약속 ${a.hidden}건은 앱에서 보세요.`);
  return { text: lines.join('\n'), alert: a.key, buttons: promiseButtons(p, a.canClose, appUrl) };
}

// 구글 연결이 끊긴 날의 한 줄. 구글을 읽어야 하는 알림을 하나도 안 켰으면 알리지 않는다. 밤에는 미뤘다가 아침 첫 판에 보낸다. 하루 한 번(열쇠 glink:<날짜>).
export const LINK_PATH = openPath('google_task'); // [구글 할 일 다시 연결]이 뜨는 자리
export const linkKey = now => `glink:${kst(now).day}`;
// 까닭(why): 'link' = 연결이 끊김, 'calendar'·'tasks' = 연결은 됐지만 그 권한 칸이 빠짐. 셋이 같은 열쇠라 하루에 하나만 간다.
const LINK_LINES = {
  link: '구글 연결이 끊겨 일정·할 일 알림이 멈췄어요. 앱에서 다시 연결해 주세요.',
  calendar: '구글 캘린더 권한이 빠져 일정 알림이 멈췄어요. 앱에서 다시 연결해 주세요.',
  tasks: '구글 할 일 권한이 빠져 할 일 알림이 멈췄어요. 앱에서 다시 연결해 주세요.',
};
const linkWhy = (r, part) => r?.reconnect === true ? 'link' : r?.scope === true ? part : '';
export const linkPathOf = why => why === 'calendar' ? openPath('google_event') : LINK_PATH;
export const wantsLink = ({ now, prefs, items = [], sent = new Set(), why = 'link' }) => !isNight(kst(now).minutes) && !sent.has(linkKey(now))
  && ((why === 'tasks' ? ['morning', 'evening'] : ['morning', 'prep_eve', 'prep_day', 'event', 'evening']).some(k => prefs[k].on) || (why !== 'calendar' && prefs.task.on && items.some(it => it.kind === 'task')));
export function buildLink(key, appUrl = '', why = 'link') {
  return { text: LINK_LINES[why] || LINK_LINES.link, alert: key, buttons: appUrl ? [[{ label: '앱에서 열기', url: appUrl }]] : [] };
}
export const FORGET_PATH = '?view=basket'; // 잊지 말기(지난 약속 묶음이 있는 화면)

// ── 실행 ────────────────────────────────────────────────────────────────────────────────────
// 구글 읽기는 5번 갈래의 google-api.mjs를 쓴다. 그 파일이 아직 없으면(갈래를 합치기 전) 구글 알림만 쉬고 예약·약속 알림은 간다.
let googlePromise = null;
export function loadGoogle() {
  if (!googlePromise) {
    const path = './google-api.mjs';
    googlePromise = import(path).then(m => (typeof m?.listEvents === 'function' ? m : null)).catch(() => null);
  }
  return googlePromise;
}

export const toMs = v => { const n = typeof v === 'number' ? v : Date.parse(String(v || '')); return Number.isFinite(n) ? n : null; };
const mark = (ctx, args) => ctx.tool('tgb_alert_mark', args);
export const appUrlOf = (ctx, path) => { try { return typeof ctx.appUrl === 'function' ? String(ctx.appUrl(path) || '') : ''; } catch { return ''; } };

// 하루치 복사본을 구글에서 새로 읽어 저장한다(오늘·내일 이틀). 답 { snapshot, events, broken? }(broken = 다시 연결해야 풀림, 까닭 linkWhy): 달력이나 할 일을 못 읽으면(예외 포함) snapshot은 null(옛 복사본을 그대로 쓴다).
//   할 일만 못 읽었으면 새로 읽은 일정(events)은 준다 — 일정 전 한 장은 할 일 없이도 보낸다.
async function refreshDay(ctx, google, now) {
  const today = kst(now).day;
  const from = dayStartMs(today);
  const ev = await google.listEvents(ctx, new Date(from).toISOString(), new Date(from + 2 * DAY_MS).toISOString(), { ownOnly: true }).catch(() => null);
  if (!ev?.ok) return { snapshot: null, events: null, broken: linkWhy(ev, 'calendar') };
  let broken = '';
  const tasks = await readOpenTasks(ctx, google, r => { broken = linkWhy(r, 'tasks'); });
  const snapshot = toSnapshot({ events: ev.events, tasks: tasks || [], partial: ev.partial }, now);
  if (!tasks) return { snapshot: null, events: snapshot.events, broken };
  await mark(ctx, { cache: { day: today, snapshot } }); // 저장을 못 해도 이번 판은 새로 읽은 것으로 보낸다.
  return { snapshot, events: snapshot.events };
}

// 보내기 직전에 그 한 건을 다시 확인한다. 답: { go: true, ...새 값 } | { go: false, why: 'gone'|'moved'|'unknown' }
async function recheck(ctx, google, a, now) {
  if (a.kind === 'event' || a.kind === 'prep_day' || a.kind === 'prep_eve' || a.kind === 'sheet') {
    const r = await google.getEvent(ctx, a.event.cal, a.event.id);
    if (!r?.ok) return { go: false, why: 'unknown', broken: linkWhy(r, 'calendar') };
    if (!r.event || r.event.own === false) return { go: false, why: 'gone' };
    if (r.event.allDay || r.event.startMs !== a.event.startMs) return { go: false, why: 'moved' };
    return { go: true, event: { ...a.event, title: clip(r.event.title || a.event.title, 120), location: clip(r.event.location || '', 80), orgs: r.event.organizationIds || [] } };
  }
  if (a.kind === 'task') {
    const r = await google.getTask(ctx, a.item.taskId);
    if (!r?.ok) return { go: false, why: 'unknown', broken: linkWhy(r, 'tasks') };
    if (!r.task || r.task.done) return { go: false, why: 'gone' };
    if (r.task.due && r.task.due > kst(now).day) return { go: false, why: 'moved', due: r.task.due };
    return { go: true, task: r.task };
  }
  return { go: true };
}

async function briefFor(ctx, e, since) {
  const r = await ctx.tool('tgb_meeting_brief', { title: e.title, ...(since ? { since } : {}) });
  return r?.ok ? r.data : null;
}

// 일정 전 한 장 하나(열쇠를 잡은 뒤). 답 { reply } 보낼 글 | { again: true } 열쇠를 풀고 다음 판에 다시 | { stale: true } 달력을 다시 읽어야 함 | {} 보낼 것 없음(열쇠는 잡아 둠)
//   예외도 again으로 본다: 잡아 둔 열쇠가 버려져 그날 저녁에 통째로 사라지지 않게.
async function sheetReply(ctx, google, a, now, tasksOnce) {
  try {
    const extra = google ? await recheck(ctx, google, a, now) : { go: false, why: 'unknown' };
    // 열쇠에는 시작 시각이 없다: 시각만 바뀌었으면 풀어 두고 다음 판에 새 시각으로 보낸다. 지워졌으면 풀지 않는다.
    if (!extra.go) return { again: extra.why !== 'gone', stale: extra.why !== 'unknown' };
    const got = await readSheet(ctx, { title: extra.event.title, orgs: extra.event.orgs });
    if (!got.ok) return { again: got.again };
    if (!got.sheet) return {}; // 맞는 조직·기록이 없으면 보내지 않는다. 열쇠는 잡아 둬 같은 저녁에 다시 읽지 않는다.
    const made = buildSheet({ event: extra.event, sheet: got.sheet, tasks: await tasksOnce(), now });
    return { reply: { text: made.text, alert: a.key, tasks: made.tasks, buttons: [...made.buttons.map(row => row.map(b => ({ ...b, ttl: BUTTON_TTL }))), [btn('이 회의 그만', 'alerts.meeting_mute', { id: a.event.id })]] } };
  } catch { return { again: true }; }
}

// 예약 실행 한 번(깨울 사람마다 한 번 부른다). 보낼 reply 배열을 돌려준다. 예외를 던지지 않는다.
//   reply.alert = 알림 열쇠. 보내기에 실패하면 core가 tickFailed(ctx, [열쇠])를 불러 주면 30분 안에서 다시 보낸다(안 불러도 됨 — 그러면 한 번만).
export async function runTick(ctx, deps = {}) {
  const replies = [];
  try {
    const now = toMs(ctx.now()) ?? Date.now();
    const due = await ctx.tool('tgb_alerts_due', {});
    if (!due?.ok || !due.data) return replies;
    const d = due.data;
    const prefs = fullPrefs(d.prefs);
    const sent = new Set(Array.isArray(d.sent) ? d.sent : []);
    const items = (Array.isArray(d.items) ? d.items : []).map(it => ({ id: it.id, kind: it.kind, text: it.text || '', taskId: it.task_id || null, atMs: toMs(it.at) }))
      .filter(it => it.id && Number.isFinite(it.atMs));
    const waiting = d.waiting ? { count: d.waiting.count || 0, hidden: d.waiting.hidden || 0, canClose: d.waiting.can_close === true, fresh: d.waiting.fresh || [] } : null;
    const base = { now, prefs, muted: Array.isArray(d.muted) ? d.muted : [], sent, items, waiting, lastDirectMs: toMs(d.last_direct_at) };
    let retry = false;
    let broken = ''; // 구글 연결이 끊겼거나 권한 칸이 빠짐(다시 연결해야 풀림)

    const google = deps.google === undefined ? await loadGoogle() : deps.google;
    const cache = d.cache && d.cache.day ? { day: d.cache.day, fetchedAt: toMs(d.cache.fetched_at), stale: !!d.cache.stale } : null;
    let snapshot = google && cache && cache.day === kst(now).day ? d.cache.snapshot || null : null;
    let picked = pickAlerts({ ...base, snapshot });
    if (google) {
      // 저녁 시각에는 보낼 것이 안 보여도 한 번 새로 읽는다(오후에 넣은 내일 일정이 옛 복사본에는 없다).
      const eveAt = atMs(kst(now).day, prefs.evening.time);
      const eveDue = prefs.evening.on && inWindow(now, eveAt) && !(cache && cache.fetchedAt >= eveAt);
      const digest = picked.send.some(a => DIGEST_KINDS.includes(a.kind)) || !snapshot || eveDue;
      if (needsRefresh({ now, cache, digest })) {
        const fresh = await refreshDay(ctx, google, now);
        broken = fresh.broken || '';
        if (fresh.snapshot) snapshot = fresh.snapshot; else retry = true;
        if (fresh.events) picked = pickAlerts({ ...base, snapshot, sheetEvents: fresh.events });
      }
    }

    if (picked.more) retry = true;
    // 일정 전 한 장의 '우리 할 일'은 끝내지 않은 할 일 전체에서 고른다(복사본에는 내일 마감까지만 있다). 한 판에 한 번만 읽는다.
    let openTasks;
    const tasksOnce = async () => {
      if (openTasks === undefined) openTasks = await readOpenTasks(ctx, google);
      return openTasks;
    };

    for (const s of picked.skip) await mark(ctx, { skip: s.key, item: s.itemId });

    for (const a of picked.send) {
      if (a.kind === 'sheet' && replies.length >= TICK_REPLIES) { retry = true; continue; } // 잡지 않고 다음 판에
      // 같은 알림은 한 번만: DB의 유일 칸에 먼저 잡는다. 예약·약속은 DB가 그 한 건이 아직 그대로인지 함께 본다.
      const claim = await mark(ctx, { claim: a.key, ...(a.item ? { item: a.item.id } : {}), ...(a.promise ? { promise: a.promise.id } : {}) });
      if (!claim?.ok) { retry = true; continue; }
      if (claim.data?.claimed !== true) continue;
      if (a.kind === 'sheet') {
        const r = await sheetReply(ctx, google, a, now, tasksOnce);
        if (r.again) await mark(ctx, { release: a.key });
        if (r.stale) await mark(ctx, { stale: true });
        if (r.again || r.stale) retry = true;
        if (r.reply) replies.push(r.reply);
        continue;
      }
      let extra = { go: true };
      if (a.kind === 'event' || a.kind === 'prep_day' || a.kind === 'prep_eve' || a.kind === 'task') {
        extra = google ? await recheck(ctx, google, a, now) : { go: false, why: 'unknown' };
      }
      if (!extra.go) {
        broken ||= extra.broken || '';
        if (extra.why === 'unknown') { await mark(ctx, { release: a.key }); retry = true; continue; } // 확인을 못 했으면 다음 번에 다시 본다(30분 안).
        if (a.kind === 'task') {
          // 끝냈거나 지운 할 일은 알리지 않고 예약을 닫는다. 날짜를 뒤로 옮겼으면 같은 시각으로 그날에 다시 건다(알림 장부만 바뀜).
          if (extra.why === 'moved') await mark(ctx, { item_move: a.item.id, at: new Date(atMs(extra.due, hmOf(a.item.atMs))).toISOString() });
          else await mark(ctx, { item_done: a.item.id });
        } else {
          await mark(ctx, { stale: true }); // 지워졌거나 시각이 바뀐 일정: 다음 번에 달력을 다시 읽는다.
          retry = true;
        }
        continue;
      }
      let reply = null;
      if (a.kind === 'morning') reply = buildMorning(a);
      else if (a.kind === 'evening') reply = buildEvening(a);
      else if (a.kind === 'event') reply = buildEvent({ ...a, event: extra.event });
      else if (a.kind === 'prep_eve') reply = buildPrepEve({ ...a, event: extra.event }, await briefFor(ctx, extra.event, null));
      else if (a.kind === 'prep_day') {
        // 하루 전 알림 뒤로 새로 생긴 기록만 붙인다(하루 전 알림 시각 = 어제의 그 시각).
        const since = new Date(atMs(addDays(kst(a.event.startMs).day, -1), prefs.prep_eve.time)).toISOString();
        reply = buildPrepDay({ ...a, event: extra.event }, await briefFor(ctx, extra.event, since));
      } else if (a.kind === 'task') reply = buildTask(a, extra.task);
      else if (a.kind === 'once') reply = buildOnce(a);
      else if (a.kind === 'waiting') reply = buildPromise(a, appUrlOf(ctx, FORGET_PATH));
      if (reply) replies.push(reply);
    }
    if (broken && wantsLink({ now, prefs, items, sent, why: broken })) {
      const key = linkKey(now);
      const claim = await mark(ctx, { claim: key });
      if (claim?.ok && claim.data?.claimed === true) replies.push(buildLink(key, appUrlOf(ctx, linkPathOf(broken)), broken));
    }
    // 다음에 깰 시각을 적는다(서버는 이 시각이 된 사람만 깨운다).
    const left = items.filter(it => it.atMs > now);
    await mark(ctx, { wake: new Date(nextWake({ now, prefs, items: left, snapshot: google ? snapshot : { events: [] }, retry })).toISOString() });
  } catch {
    // 알림 한 판이 실패해도 다음에 다시 돈다. 여기서 로그를 남기지 않는다(본문이 섞일 수 있음).
  }
  return replies;
}

// core가 보내기에 실패한 알림을 알려 주는 길: 30분 안의 다음 판에서 다시 잡을 수 있게 푼다(다음 판은 5분 뒤).
export async function tickFailed(ctx, keys) {
  for (const key of Array.isArray(keys) ? keys.slice(0, 20) : []) await mark(ctx, { release: String(key) });
}

// 봇이 할 일·일정을 만들거나 고친 뒤 부르면, 다음 판에서 달력·할 일을 다시 읽는다(5번 갈래가 쓰기 뒤에 부른다).
export const markDayStale = ctx => mark(ctx, { stale: true });
