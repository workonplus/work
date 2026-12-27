// PHOTO-더하기 P7 사진에서 업무 기록에 넣기(요청 4180번 ①-7, 설계 docs/design/photo-more-features.md 7절)의 계산 한 곳. 화면은 photo-to-record.js.
// 고르기 창 한 줄들(그 무렵 기록·찾은 기록), 창 머리·묻는 말·끝 알림 글. DOM 없이 읽히는 순수 모듈(시험이 그대로 읽는다). 저장 없음.
import {word} from './brand/brand.mjs';
import {NEAR_WORD} from './photo-near-model.mjs';

export const RECORD_MAX = 20; // 한 번에 넣는 사진 수(사진 화면 SHARE_MAX와 같다)
export const RECORD_SIDES = Object.freeze(['meeting', 'org']);
export const RECORD_FIND_MIN = 2, RECORD_FIND_MAX = 20;
export const sideName = side => (side === 'org' ? word('조직 기록') : word('사업 보고'));
export const RECORD_WORD = Object.freeze({near: NEAR_WORD, find: '다른 기록 찾기', add: '넣기', cancel: '취소', look: '보기', retry: '다시', text: '글(없어도 돼요)'});
export const newText = side => `＋ 새 ${sideName(side)} 쓰기`;
export const headText = (count, over = false) => `사진 ${count}장${over ? '까지' : ''} 넣기`;

const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const ms = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// 고른 사진의 찍은 날(서울 날짜, 겹치지 않게, 앞에서 DAYS_MAX개까지)과 기준 시각(첫 사진).
export const RECORD_DAYS_MAX = 3;
export function photoDays(items) {
  const days = [];
  for (const it of items || []) { const d = String(it?.day || ''); if (DAY.test(d) && !days.includes(d)) days.push(d); if (days.length >= RECORD_DAYS_MAX) break; }
  return days;
}
export const photoTaken = items => (items || []).map(it => it?.taken_at).find(v => ms(v) !== null) || '';

/**
 * 사업 보고 줄: meetings = journal-data.js readWeekMeetings 줄({id, title, series_name, meeting_at, activity_kind, project_id, business_area_id}).
 * 답: [{key, side:'meeting', id, time, day, title, sub, target:{id, project_id, kind, day}}] — target은 기존 보고 올리기 길(sendForMeeting)이 받는 모양.
 */
export function meetingRows(meetings, {clock = () => '', dayOf = () => '', kindOf = () => ''} = {}) {
  const rows = [];
  for (const m of Array.isArray(meetings) ? meetings : []) {
    if (!m || !m.id) continue;
    const day = dayOf(m.meeting_at);
    rows.push({key: `meeting:${m.id}`, side: 'meeting', id: String(m.id), at: ms(m.meeting_at), time: clock(m.meeting_at), day, title: one(m.series_name || m.title) || '이름 없는 보고', sub: '',
      target: {id: m.id, project_id: m.business_area_id || m.project_id || '', kind: kindOf(m), day}});
  }
  return rows;
}
/**
 * 조직 기록 줄: links = basket-link-records.js readLinkRecords({kind:'organization', withFiles:true}) 줄, names = 조직 id → 이름.
 * 파일을 붙일 수 있는 기록(업데이트 원본이 있는 줄)만. 이름을 모르는 조직(지금 고를 수 없는 조직)의 줄은 뺀다.
 * 답: [{key, side:'org', id(업데이트 id), orgId, time, day, title(조직 이름), sub(요약 한 줄), attachments}]
 */
export function orgRows(links, names, {clock = () => '', dayOf = () => '', excerpt = v => one(v)} = {}) {
  const rows = [], seen = new Set();
  for (const r of Array.isArray(links) ? links : []) {
    if (!r || !r.note_id || !r.organization_id || r.locked) continue;
    const name = names?.get?.(r.organization_id); if (!name) continue;
    const key = `org:${r.note_id}:${r.organization_id}`; if (seen.has(key)) continue; seen.add(key);
    rows.push({key, side: 'org', id: String(r.note_id), orgId: String(r.organization_id), at: ms(r.occurred_at), time: clock(r.occurred_at), day: dayOf(r.occurred_at), title: one(name),
      sub: one(r.summary != null ? r.summary : excerpt(r.raw_text)).slice(0, 80), attachments: Array.isArray(r.attachments) ? r.attachments : []});
  }
  return rows;
}
// 찍은 시각에 가까운 순서(시각을 모르면 뒤, 같으면 받은 순서).
export function nearFirst(rows, takenAt = '') {
  const taken = ms(takenAt), far = r => (r.at === null || taken === null ? Infinity : Math.abs(r.at - taken));
  return (rows || []).map((r, i) => ({r, i})).sort((a, b) => far(a.r) - far(b.r) || a.i - b.i).map(({r}) => r);
}
// 최근 순서(찾은 기록).
export const recentFirst = rows => (rows || []).map((r, i) => ({r, i})).sort((a, b) => (b.r.at ?? -Infinity) - (a.r.at ?? -Infinity) || a.i - b.i).map(({r}) => r);
// 한 줄 글: '14:00 · 가상지부 간담회'(그 무렵) / '12.3 · 가상지부 간담회'(찾은 기록은 날짜).
export const shortDay = day => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(day || '')); return m ? `${Number(m[1])}.${Number(m[2])}` : ''; };
export const rowText = (row, {dated = false} = {}) => (row ? [dated ? shortDay(row.day) : row.time, row.title].filter(Boolean).join(' · ') : '');
// 찾는 말: 서버 거르기에 넣을 글(특수 글자는 뺀다 — 거르기 식을 깨지 않게). 짧으면 ''.
export function findWord(value) {
  const q = one(value).replace(/[,()*%\\"':.]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...q].length >= RECORD_FIND_MIN ? [...q].slice(0, 40).join('') : '';
}
const flat = v => one(v).toLowerCase().replace(/\s+/g, '');
export const nameHit = (name, q) => !!flat(q) && flat(name).includes(flat(q));

// 묻는 말·알림 글.
export const askText = (row, count) => `사진 ${count}장을 이 ${row?.side === 'org' ? '기록' : '보고'}에 넣을까요?`;
// 뒤 줄에 세운 뒤 한 줄(올리는 진행·끝·[다시 올리기]는 하단바 위 올리기 한 줄이 맡는다 — 알림은 하나씩).
export const queuedText = (side, count) => `${sideName(side)}에 사진 ${count}장을 넣는 중이에요`;
export const failText = side => `${sideName(side)}에 넣지 못했어요`;
// 사진을 파일로 받는 동안 한 줄.
export const takeText = count => `사진 ${count}장을 가져와요…`;
export const missText = n => `사진 ${n}장을 받지 못했어요`;
