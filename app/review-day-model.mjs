// 돌아보기 '그날 돌아보기'(요청 4878·4182, 웹진 ②): 날짜 하나의 읽은 것을 한 묶음으로 만드는 규칙. DOM·읽기 없음(Node 시험이 돌림), AI 없음.
// 업무 기록 줄의 꼬리표·차례·시각은 '그날 줄' 모델(day-timeline-model.mjs timelineLines) 하나를 그대로 쓴다. 읽기는 review-day-data.js.
import {timelineLines} from './day-timeline-model.mjs';
import {dayLines} from './day-lines-model.mjs';
import {plainLines} from './note-preview.mjs';
import {reportKindOf} from './report-kinds.mjs';
import {seoulClock, seoulDateKey} from './meeting-time.js';

const SHORT = 80;
const short = text => {
  const first = plainLines(String(text ?? '').replace(/\u2028|\u2029/g, '\n'))[0] || '';
  return [...first].length > SHORT ? `${[...first].slice(0, SHORT).join('')}…` : first;
};
// 조직 기록·사업 보고의 00:00은 '시각 없음'이다('그날 줄' 서버 함수와 같은 규칙).
const timed = at => (at && seoulClock(at) !== '00:00' ? at : null);
const list = v => (Array.isArray(v) ? v : []);
const onDay = (at, day) => !!at && Number.isFinite(Date.parse(at)) && seoulDateKey(at) === day;

// 업데이트를 사업에 넣으면 같은 글의 사업 기록 줄이 하나 더 생긴다 — 그날 업데이트에 같은 첫 줄이 있으면 사업 줄은 뺀다.
const bare = text => String(text).replace(/…$/, '').trim();
const copyOfUpdate = (record, updates) => record.source_kind === 'update' && updates.some(u => bare(u.title) && bare(record.text).startsWith(bare(u.title)));

// 업무 기록 줄 [{key, at, time, group, label, title, more, s2, open}] — 시각 없는 줄 먼저, 그다음 시각순.
//   events  = 그날에 걸친 Google 일정   meetings = 그날 사업 보고(회의 포함, {…, name, summary})
//   orgs    = 그날 조직 기록            business = 사업 기록 줄(business-now-model bizRecordItem)
//   notes   = 그날 쓴 노트              updates  = 그날 업데이트({…, line})
export function dayRecords(day, {events = [], meetings = [], orgs = [], business = [], notes = [], updates = []} = {}) {
  const upd = list(updates).filter(u => onDay(u.occurred_at, day)).map(u => ({kind:'update', ref:u.id, at:u.occurred_at, title:u.line}));
  const server = [
    ...list(meetings).filter(m => onDay(m.meeting_at, day)).map(m => ({kind:'report', sub:reportKindOf(m), ref:m.id, at:timed(m.meeting_at), title:m.name, more:m.summary})),
    ...list(orgs).filter(o => onDay(o.occurred_at, day)).map(o => ({kind:'org', sub:o.organization?.name || '', ref:o.id, at:timed(o.occurred_at),
      title:[o.organization?.name, short(o.raw_text) || short(o.detail_text) || '(빈 글)'].filter(Boolean).join(' · ')})),
    ...list(business).filter(b => b.day <= day && (b.end_day || b.day) >= day && !copyOfUpdate(b, upd)).map(b => ({kind:'business', ref:b.key, at:null, title:b.text})),
    ...list(notes).filter(n => onDay(n.occurred_at, day) && !n.metadata?.review) // 돌아보기 노트 자신은 그날 기록이 아니다
      .map(n => ({kind:'note', ref:n.id, at:n.occurred_at, title:String(n.title || '').trim() || short(n.raw_text)})),
    ...upd,
  ];
  return timelineLines({server, events});
}

// 그날 묶음. diary = 그날 하루 기록 행(없으면 null), photos = readReportPhotos 모양(그날 것만 남긴다).
export function composeReviewDay(day, {diary = null, photos = [], failed = [], ...rest} = {}) {
  const lines = dayLines(diary);
  return {day, diary:diary && lines.length ? {id:diary.id, lines} : null, photos:list(photos).filter(p => p.day === day), records:dayRecords(day, rest), failed:[...failed]};
}

// 펼칠 자리 크기: 하루 기록 줄 수·업무 기록 줄 수·사진 수.
export const reviewDaySize = ({diary = null, records = [], photos = 0} = {}) => ({diaryLines:dayLines(diary).length, records:records.length, photos});
