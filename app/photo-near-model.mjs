// PHOTO-더하기 P5(요청 4180번 ①-6, 고른 모양 docs/design/approved/photo-more.md B①): 사진 크게 보기 '그 무렵' 한 줄의 계산 한 곳.
// 찍은 날의 일정·사업 보고·조직 기록·하루 기록을 찍은 시각에 가까운 순서로 줄 세운다(시각이 없는 것 — 종일 일정·하루 기록 — 은 뒤).
// 화면에 보이는 것은 시각·종류·제목 한 줄뿐이고, 사진·위치·본문은 쓰지 않는다. 저장 없음(읽기만).
import {word} from './brand/brand.mjs';
export const NEAR_MAX = 8;
export const NEAR_WORD = '그 무렵';
// 종류 이름: 사업 보고·조직 기록은 사람마다 고친 이름(word)을 따른다.
export const nearKind = kind => (kind === 'event' ? '일정' : kind === 'meeting' ? word('사업 보고') : kind === 'org' ? word('조직 기록') : kind === 'day' ? '하루 기록' : '');
const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const ms = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

/**
 * got: {events(그날 일정, 종일은 allDay), meetings(그날 사업 보고), updates(그날 조직 기록, organization.name), diary(그날 하루 기록이 있는지)}
 * at: {takenAt(찍은 시각 ISO), clock(시각 ISO → 'HH:MM')}
 * 답: [{key, kind, time, title, open}] — open은 여는 데 필요한 id만.
 */
export function nearRows(got, {takenAt = '', clock = () => ''} = {}) {
  const taken = ms(takenAt), rows = [];
  for (const e of Array.isArray(got?.events) ? got.events : []) {
    if (!e || !e.id) continue;
    const at = e.allDay ? null : ms(e.start);
    rows.push({key: `event:${e.calendarId || 'primary'}:${e.id}`, kind: 'event', at, time: e.allDay ? '종일' : clock(e.start), title: one(e.title), open: {id: String(e.id), calendarId: e.calendarId || 'primary'}});
  }
  for (const m of Array.isArray(got?.meetings) ? got.meetings : []) {
    if (!m || !m.id) continue;
    rows.push({key: `meeting:${m.id}`, kind: 'meeting', at: ms(m.meeting_at), time: clock(m.meeting_at), title: one(m.series_name || m.title), open: {id: String(m.id)}});
  }
  for (const u of Array.isArray(got?.updates) ? got.updates : []) {
    if (!u || !u.id || !u.organization_id) continue;
    rows.push({key: `org:${u.id}`, kind: 'org', at: ms(u.occurred_at), time: clock(u.occurred_at), title: one(u.organization?.name), open: {id: String(u.organization_id)}});
  }
  if (got?.diary) rows.push({key: 'day', kind: 'day', at: null, time: '', title: '', open: {}});
  const far = r => (r.at === null || taken === null ? Infinity : Math.abs(r.at - taken));
  return rows.map((r, i) => ({r, i})).sort((a, b) => far(a.r) - far(b.r) || a.i - b.i).slice(0, NEAR_MAX).map(({r}) => r);
}
// 한 줄 글: '14:00 · 사업 보고 · 가상지부 간담회'(없는 칸은 뺀다).
export const nearText = row => (row ? [row.time, nearKind(row.kind), row.title].filter(Boolean).join(' · ') : '');
// 줄 넘기기: 끝에서 멈춘다(돌지 않음).
export const nearStep = (at, count, dir) => Math.max(0, Math.min(Math.max(0, count - 1), at + (dir < 0 ? -1 : 1)));
// 목록이 같은지(같은 날 같은 기록이면 글을 다시 그리지 않는다).
export const nearSame = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r, i) => r.key === b[i].key && r.time === b[i].time && r.title === b[i].title);
// 줄 위 손가락: 가로로 SWIPE_PX 넘게 밀었고 가로가 세로보다 크면 넘기기(-1 = 이전, 1 = 다음), 아니면 0(위아래는 아무것도 하지 않음).
export const NEAR_SWIPE_PX = 30;
export const nearSwipe = (dx, dy) => (Math.abs(dx) >= NEAR_SWIPE_PX && Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : 0);
