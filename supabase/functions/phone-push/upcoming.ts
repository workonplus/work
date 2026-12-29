// 아침 예약(slot=morning, 08:0x 서울)이 보내는 폰 알림 두 줄기의 계산과 Google 읽기.
// ① '다가오는 것' = 내일 업무 일정 준비(FORGETWORK ④-b, 요청 4411, 설계 docs/design/forget-work-repurpose.md 4절), 종류 morning(아침 묶음).
//   화면 app/forget-upcoming-model.mjs의 일정 규칙을 서버에서 다시 계산한다(화면 파일은 Edge 묶음에 못 넣으므로 순수 계산만 옮기고,
//   두 쪽이 같은지는 tests/security/phone-push-upcoming.test.mjs가 같은 자료로 대조한다).
//   사용자 결정(2026-12-14 19:02): 하루 전 아침 · 업무 달력만(report_calendar, 이름이 없으면 고른 달력 전부) · 반복 일정·하루 종일 일정 빼기 ·
//   알림에 일정 제목까지 보이기. [준비됨]·[알림 끄기] 표시(view_prefs.upcoming_done, 일정 id 해시 열쇠)를 한 일정은 빠진다.
// ② 할 일 기한 = 기한 지난 것·오늘 마감·내일 마감을 한 통으로(요청 #4504, 사용자 2026-12-16), 종류 task_due(할 일 기한 — 설정 칸·폰 앱 채널이 이미 있음).
//   끝내지 않은 할 일은 기한이 지나도 날마다 다시 들어가고, 끝내면 Google 답(showCompleted=false)에서 빠진다. 앞에서는 ①에 '내일 기한 n'만 얹었다.
//   제목은 위 몇 개까지 싣고 나머지는 '외 n개'(요청 원문). 잠금 화면에는 폰 앱이 '새 알림'으로만 보인다(이 종류는 내용 숨김).
// - 받는 사람: 살아 있는 기기가 있는 작업공간의 단독 owner(서버가 정함, 요청 값 없음). 그 사람 자기 Google 연결(app_google_calendar_connections
//   한 행, _shared/google-calendar-token.ts)로 그 사람 일정·할 일만 읽는다 — 남의 연결로 읽지 않는다. 일정·할 일에는 쓰지 않는다.
// - 종류마다 따로 끈다(kinds.morning·kinds.task_due). 하루 한 번: 기록 열쇠 up:<서울 날짜>·td:<서울 날짜>. 기록에는 종류·열쇠·날짜·상태만
//   (제목·개수 없음). 보낼 것이 없으면 보내지도 적지도 않는다. 조용한 시간에 걸리면 held_quiet로 적고, 끝난 뒤 첫 15분 예약이 다시 읽어 보낸다.
// - 응답·로그에는 숫자·단계 코드만(제목·토큰·Google 응답 원문 없음).

import { forbiddenKind } from "../_shared/google-reply.mjs";
import { lineKey } from "../_shared/family-remind-model.mjs"; // 앱 규칙 사본(가족 기억할 것과 같은 짧은 해시)

export const UPCOMING_KIND = "morning";
export const upcomingRef = (day: string) => `up:${day}`;
export const DUE_KIND = "task_due";
export const dueRef = (day: string) => `td:${day}`;
// 구글 연결이 끊겨(다시 연결해야 풀림) ①·②를 못 보낸 날의 알림. 새 종류를 만들지 않고 못 보낸 종류(할 일 기한 먼저)로 보내 그 종류의 끄기·조용한 시간을 그대로 따른다.
// 하루 한 번: 기록 열쇠 gl:<서울 날짜>. 누르면 할 일 화면([구글 할 일 다시 연결]이 뜨는 자리, done-items.ts openPath).
export const LINK_REF = "gl:";
export const linkRef = (day: string) => `${LINK_REF}${day}`;
export const LINK_TITLE = "구글 연결이 끊겨 일정·할 일 알림이 멈췄어요. 다시 연결해 주세요"; // 40자 안(_shared/fcm-send.ts TITLE_MAX)
// 연결은 됐지만 동의 화면에서 권한 칸을 빠뜨려 구글이 403으로 막은 날(_shared/google-reply.mjs 'scope'). 연결 끊김과 같은 하루 한 번(같은 날 둘 중 하나만).
// 캘린더만 모자라면 열쇠 끝에 :cal — 누르면 다시 연결 줄이 뜨는 일정 화면으로 간다(done-items.ts openPath).
export const LINK_CALENDAR = ":cal";
export function scopeNotice(day: string, missing: string[]): { title: string; ref: string } {
  const tasks = missing.includes(DUE_KIND), calendar = missing.includes(UPCOMING_KIND);
  const what = tasks && calendar ? "구글 권한이 빠져 일정·할 일" : tasks ? "구글 할 일 권한이 빠져 할 일" : "구글 캘린더 권한이 빠져 일정";
  return { title: `${what} 알림이 멈췄어요. 다시 연결해 주세요`, ref: `${linkRef(day)}${tasks ? "" : LINK_CALENDAR}` };
}
export const DUE_TITLES = 3;       // 알림에 이름을 싣는 할 일 수(넘으면 '외 n개')
export const DUE_TITLE_MAX = 18;   // 여럿일 때 할 일 이름 한 개의 길이
export const DUE_LINE_MAX = 80;    // 한 줄 전체(_shared/fcm-send.ts titleMax('task_due')·폰 앱 PushRules MAX_TITLE과 같음)
export const TASK_PAGES = 20;      // 100개씩
export const MAX_CALENDARS = 6;
export const TITLE_MAX = 40;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;
const DONE_KEY_RE = /^[do]:[0-9a-z]{8}:\d{4}-\d{2}-\d{2}$/;

export const kstDayOf = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const dayStartIso = (day: string) => new Date(Date.parse(`${day}T00:00:00+09:00`)).toISOString();

export const idKey = (id: string) => lineKey(`e:${id}`).padEnd(8, "0").slice(0, 8);
export function readMarks(value: unknown, today: string) {
  return (Array.isArray(value) ? value : []).filter((k): k is string => typeof k === "string" && DONE_KEY_RE.test(k) && k.slice(-10) >= today);
}
export const isMarked = (marks: string[], id: string, day: string) => marks.includes(`d:${idKey(id)}:${day}`) || marks.includes(`o:${idKey(id)}:${day}`);
// app/report-calendar.mjs calendarKey와 같음.
export const calendarKey = (name: unknown) => String(name ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

// 읽을 달력: 연결에 고른 달력(calendar_ids, 없으면 primary) 중 업무 달력 이름과 같은 것. 이름이 없으면 고른 달력 전부(화면과 같음).
export function pickCalendars(list: unknown, selected: unknown, workName: unknown): string[] {
  const items = (Array.isArray(list) ? list : []) as Record<string, unknown>[];
  const ids = (Array.isArray(selected) && selected.length ? selected : ["primary"]).filter((v): v is string => typeof v === "string" && v.length > 0 && v.length <= 200);
  const key = calendarKey(workName);
  const summaryOf = (id: string) => {
    const c = items.find((x) => x?.id === id || (id === "primary" && x?.primary === true));
    return c ? String(c.summary ?? "") : "";
  };
  return [...new Set(ids)].filter((id) => !key || calendarKey(summaryOf(id)) === key).slice(0, MAX_CALENDARS);
}

export type PrepEvent = { id: string; at: number; title: string };
// 내일(서울) 시작하는 시각 있는 일정만. 취소·하루 종일·반복·표시한 것 뺌. Google 원본 모양(start.dateTime·recurringEventId)을 받는다.
export function prepEvents(raw: unknown, tomorrow: string, marks: string[]): PrepEvent[] {
  const out: PrepEvent[] = [];
  // deno-lint-ignore no-explicit-any
  for (const e of (Array.isArray(raw) ? raw : []) as Record<string, any>[]) {
    if (typeof e?.id !== "string" || !e.id || e.status === "cancelled") continue;
    if (e.recurringEventId || (Array.isArray(e.recurrence) && e.recurrence.length)) continue;
    const at = Date.parse(typeof e.start?.dateTime === "string" ? e.start.dateTime : "");
    if (!Number.isFinite(at)) continue; // 날짜만 = 하루 종일
    if (kstDayOf(at) !== tomorrow || isMarked(marks, e.id, tomorrow)) continue;
    if (out.some((x) => x.id === e.id)) continue;
    out.push({ id: e.id, at, title: String(e.summary || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim() || "(제목 없음)" });
  }
  return out.sort((a, b) => a.at - b.at);
}

const oneLine = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
export type DueTask = { id: string; due: string; title: string };
export type DueTasks = { overdue: DueTask[]; today: DueTask[]; tomorrow: DueTask[] };
// 끝내지 않은 할 일을 기한 지난 것·오늘·내일로 나눈다(기한 이른 것부터 — 할 일 화면 묶음 차례와 같음). 기한 없는 것·모레부터는 뺀다.
export function dueTasks(raw: unknown, today: string): DueTasks {
  const tomorrow = addDays(today, 1), seen = new Set<string>(), all: DueTask[] = [];
  for (const t of (Array.isArray(raw) ? raw : []) as Record<string, unknown>[]) {
    if (typeof t?.id !== "string" || !t.id || seen.has(t.id) || t.status === "completed" || t.deleted === true) continue;
    const due = String(t.due || "").slice(0, 10); // Google 기한은 날짜만(그 날짜의 UTC 0시)
    if (!DAY.test(due) || due > tomorrow) continue;
    seen.add(t.id);
    all.push({ id: t.id, due, title: oneLine(t.title) || "(제목 없음)" });
  }
  all.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.title.localeCompare(b.title, "ko"));
  return { overdue: all.filter((t) => t.due < today), today: all.filter((t) => t.due === today), tomorrow: all.filter((t) => t.due === tomorrow) };
}

const clock = (ms: number) => { const d = new Date(ms + 9 * 3600000); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
const cut = (s: string, max = TITLE_MAX) => { const c = [...s]; return c.length > max ? c.slice(0, max - 1).join("") + "…" : s; };
// ① 알림 제목 한 줄: '내일 10:00 제목 외 2'. 일정이 없으면 null.
export function morningTitle(events: PrepEvent[]): string | null {
  return events.length ? `내일 ${clock(events[0].at)} ${cut(events[0].title)}${events.length > 1 ? ` 외 ${events.length - 1}` : ""}` : null;
}
// ② 알림 제목 한 줄: 하나면 '기한 지남 · 제목', 여럿이면 '기한 지남 2 · 오늘 1 · 내일 1: 제목, 제목, 제목 외 1개'. 할 일이 없으면 null.
// 한 줄이 DUE_LINE_MAX를 넘으면 이름 수를 줄인다('외 n개'가 잘리지 않게).
export function dueTitle(d: DueTasks): string | null {
  const groups = ([["기한 지남", d.overdue], ["오늘", d.today], ["내일", d.tomorrow]] as [string, DueTask[]][]).filter(([, list]) => list.length);
  const all = groups.flatMap(([, list]) => list);
  if (!all.length) return null;
  if (all.length === 1) return `${groups[0][0]}${d.overdue.length ? "" : " 마감"} · ${cut(all[0].title)}`;
  const head = groups.map(([name, list]) => `${name} ${list.length}`).join(" · ");
  let line = head;
  for (let n = Math.min(DUE_TITLES, all.length); n >= 1; n--) {
    line = `${head}: ${all.slice(0, n).map((t) => cut(t.title, DUE_TITLE_MAX)).join(", ")}${all.length > n ? ` 외 ${all.length - n}개` : ""}`;
    if ([...line].length <= DUE_LINE_MAX) break;
  }
  return line;
}
// 누르면 여는 자리에 붙일 할 일 하나(그 할 일 창). 여럿이거나 id 모양이 주소에 못 넣는 것이면 null(할 일 화면).
export function dueOpenTask(d: DueTasks): string | null {
  const all = [...d.overdue, ...d.today, ...d.tomorrow];
  return all.length === 1 && /^[A-Za-z0-9_-]{1,80}$/.test(all[0].id) ? all[0].id : null;
}

// ---- Google 읽기(그 사람 자기 연결 토큰) -------------------------------------------------------------------------------

export class GoogleReadError extends Error {
  code: string;
  retry: boolean;
  constructor(code: string, retry = false) { super(code); this.code = code; this.retry = retry; }
}
// 잠깐 끊긴 것(연결 실패·5xx·429)은 바로 한 번만 더 읽는다 — 아침 예약은 하루 한 번이라 그냥 두면 그날 알림이 빠진다.
async function google(doFetch: typeof fetch, url: string, token: string) {
  try { return await googleOnce(doFetch, url, token); }
  catch (e) {
    if (!(e instanceof GoogleReadError) || !e.retry) throw e;
    return await googleOnce(doFetch, url, token);
  }
}
async function googleOnce(doFetch: typeof fetch, url: string, token: string) {
  let r: Response;
  try {
    r = await doFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(10000) });
  } catch { throw new GoogleReadError("google_unreachable", true); }
  if (r.status === 403) { // 권한 칸이 빠진 것(다시 연결하면 풀림)과 사용량 제한(기다리면 풀림)을 가른다
    const kind = forbiddenKind(403, await r.json().catch(() => null));
    throw new GoogleReadError(kind === "scope" ? "google_scope" : kind === "rate" ? "google_rate" : "google_auth", kind === "rate");
  }
  if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new GoogleReadError(r.status === 401 ? "google_auth" : "google_failed", r.status >= 500 || r.status === 429); }
  try { return await r.json() as Record<string, unknown>; } catch { throw new GoogleReadError("google_failed"); }
}

export async function readCalendarEvents(doFetch: typeof fetch, token: string, selected: unknown, workName: unknown, tomorrow: string) {
  const list = await google(doFetch, "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=250", token);
  const ids = pickCalendars(list.items, selected, workName);
  const out: unknown[] = [];
  for (const id of ids) {
    const q = new URLSearchParams({ timeMin: dayStartIso(tomorrow), timeMax: dayStartIso(addDays(tomorrow, 1)), singleEvents: "true", orderBy: "startTime", maxResults: "100" });
    const d = await google(doFetch, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events?${q}`, token);
    if (Array.isArray(d.items)) out.push(...d.items);
  }
  return out;
}

// 기본 할 일 목록(google-tasks 화면 읽기와 같은 '@default')의 끝내지 않은 할 일 중 기한이 내일까지인 것 전부(아래쪽 경계 없음 = 기한 지난 것 포함).
// 기한 비교 규칙이 문서에 없어 하루 넓혀 읽고 날짜로 거른다(dueTasks). 다음 쪽이 있으면 이어 읽는다.
export async function readDueTasks(doFetch: typeof fetch, token: string, today: string) {
  const out: unknown[] = [];
  let pageToken = "";
  for (let page = 0; page < TASK_PAGES; page++) {
    const q = new URLSearchParams({ showCompleted: "false", maxResults: "100", dueMax: `${addDays(today, 3)}T00:00:00.000Z`, ...(pageToken ? { pageToken } : {}) });
    const d = await google(doFetch, `https://tasks.googleapis.com/tasks/v1/lists/%40default/tasks?${q}`, token);
    if (Array.isArray(d.items)) out.push(...d.items);
    pageToken = typeof d.nextPageToken === "string" ? d.nextPageToken : "";
    if (!pageToken) break;
  }
  return out;
}
