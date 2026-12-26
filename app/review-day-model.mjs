// 돌아보기 '그날 돌아보기'(요청 4878·4182, 웹진 ②): 날짜 하나의 읽은 것을 한 묶음으로 만드는 규칙. DOM·읽기 없음(Node 시험이 돌림), AI 없음.
// 업무 기록 줄의 꼬리표·차례·시각은 '그날 줄' 모델(day-timeline-model.mjs timelineLines) 하나를 그대로 쓴다. 읽기는 review-day-data.js.
import {timelineLines} from './day-timeline-model.mjs';
import {dayLines} from './day-lines-model.mjs';
import {plainLines} from './note-preview.mjs';
import {reportKindOf} from './report-kinds.mjs';
import {diaryPhotoItems} from './review-photo-model.mjs';
import {samePhoto} from './photo-taken-model.mjs';
import {isShot, takenMs} from './home-day-photos-model.mjs';
import {seoulClock, seoulDateKey} from './meeting-time.js';
import {calendarKey} from './report-calendar.mjs';

const SHORT = 80;
// 글에서 뽑은 사진 자리글('[사진]'·'[사진: 설명]', ed-text.mjs)은 펼침 칸에 글로 보이지 않는다(사진은 사진 줄에 있다).
const unphoto = text => String(text ?? '').replace(/\[사진(?::[^\]\n]*)?\]/g, '').trim();
const diaryShown = row => dayLines(row).map(unphoto).filter(Boolean);
const short = text => {
  const first = plainLines(unphoto(text).replace(/\u2028|\u2029/g, '\n'))[0] || '';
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
// workCalendar = 업무 캘린더 이름(주간보고와 같은 설정·규칙: 이름이 없으면 모든 일정이 업무, 있으면 그 캘린더만 — journal-weekly.js isReportCalendar).
//   업무가 아닌 일정 줄은 other(펼침 칸의 '그날 일정'), 제목에 (취소)·(연기)가 붙은 일정 줄은 off(흐리게).
const CALLED_OFF = /[(（\[［]\s*(취소|연기)(됨|함)?\s*[)）\]］]/;
const eventKey = e => `event:${e.calendarId || 'primary'}:${e.id ?? ''}`;
export function dayRecords(day, {events = [], meetings = [], orgs = [], business = [], notes = [], updates = [], workCalendar = '', mind = [], life = [], talk = []} = {}) {
  const upd = list(updates).filter(u => onDay(u.occurred_at, day)).map(u => ({kind:'update', ref:u.id, at:u.occurred_at, title:u.line}));
  const server = [
    ...list(meetings).filter(m => onDay(m.meeting_at, day)).map(m => ({kind:'report', sub:reportKindOf(m), ref:m.id, at:timed(m.meeting_at), title:m.name, more:m.summary})),
    ...list(orgs).filter(o => onDay(o.occurred_at, day)).map(o => ({kind:'org', sub:o.organization?.name || '', ref:o.id, at:timed(o.occurred_at),
      title:[o.organization?.name, short(o.raw_text) || short(o.detail_text) || '(빈 글)'].filter(Boolean).join(' · ')})),
    ...list(business).filter(b => b.day <= day && (b.end_day || b.day) >= day && !copyOfUpdate(b, upd)).map(b => ({kind:'business', sub:b.space, ref:b.key, at:null, title:b.text})),
    ...list(notes).filter(n => onDay(n.occurred_at, day) && !n.metadata?.review) // 돌아보기 노트 자신은 그날 기록이 아니다
      .map(n => ({kind:'note', ref:n.id, at:n.occurred_at, title:String(n.title || '').trim() || short(n.raw_text)})),
    ...upd, ...list(talk),
  ];
  const work = calendarKey(workCalendar), other = new Set(work ? list(events).filter(e => calendarKey(e?.calendarName) !== work).map(eventKey) : []);
  return timelineLines({server, events, mind, life}).map(l => (l.group !== 'event' ? l : {...l, ...(other.has(l.key) ? {other:true} : {}), ...(CALLED_OFF.test(l.title) ? {off:true} : {})}));
}

// 눌러서 원래 기록을 열 수 있는 줄(여는 길은 review-day-open.js). 가리킬 것이 없는 줄은 글자로만 보인다.
const OPENS = new Set(['event', 'report', 'org', 'note', 'update', 'business', 'call', 'telegram', 'mind', 'habit']);
export const lineOpens = r => OPENS.has(r?.open?.kind) && !!r.open.ref && (r.open.kind !== 'business' || !!r.open.sub);

// 펼침 칸의 사진(요청 4878 "그날 찍은 사진이 모두 나오게"): 하루 기록 사진(+별표한 원드라이브) base에 그날 원드라이브·폰 사진 items를 더한다.
// 하루 기록에 넣을 때 가져온 원본(row의 사진 출처, 또는 이름·찍은 때가 같은 것)은 한 번만. 빼는 것은 겹친 것뿐이다.
// 차례: 별표 → 하루 기록에 넣은 것 → 그 밖(찍은 시각 순) → 화면 캡처. 폰 사진의 ref는 'ph:<번호>'(다른 기기에서 못 보여 대표로 고르지 않는다).
export function dayPhotoList(day, {base = [], row = null, items = [], starred = new Set()} = {}) {
  const mine = row ? diaryPhotoItems(row) : [];
  const keys = list => list.map(t => `${t.source}:${t.key}`);
  const origin = new Set(mine.flatMap(p => keys(p.targets)));
  const files = new Map(mine.map(p => [`att:${row.id}:${p.id}`, p])), list = new Map();
  for (const p of base) {
    if (p.day !== day || (p.ref.startsWith('od:') && origin.has(`onedrive:${p.ref.slice(3)}`))) continue;
    const own = files.get(p.ref);
    list.set(p.ref, {...p, note:own?.note || '', starred:!!p.starred || !!own?.targets.some(t => starred.has(`${t.source}:${t.key}`)), taken_at:own?.file.taken_at || ''});
  }
  for (const it of items) {
    if (it.kind !== 'od' && it.kind !== 'phone') continue;
    const ref = it.kind === 'od' ? `od:${it.id}` : `ph:${it.phoneId}`, had = list.get(ref);
    const facts = {taken_at:it.taken_at || '', shot:isShot(it)};
    if (had) { list.set(ref, {...had, ...facts}); continue; }
    if (origin.has(`${it.source}:${it.key}`) || samePhoto(mine.map(p => p.file), {name:it.name, iso:it.taken_at, size:it.size_bytes || 0})) continue;
    list.set(ref, {day, ref, cap:'', starred:starred.has(`${it.source}:${it.key}`), ...facts});
  }
  const tier = p => (p.starred ? 0 : p.shot ? 3 : p.ref.startsWith('att:') ? 1 : 2), at = p => takenMs(p) ?? -Infinity;
  return [...list.values()].sort((a, b) => tier(a) - tier(b) || (tier(a) === 1 ? 0 : at(a) - at(b))); // 하루 기록에 넣은 것은 넣은 차례 그대로
}

// 그날 묶음. diary = 그날 하루 기록 행(없으면 null), photos = readReportPhotos 모양(그날 것만 남긴다).
export function composeReviewDay(day, {diary = null, photos = [], failed = [], ...rest} = {}) {
  const lines = diaryShown(diary);
  return {day, diary:diary && lines.length ? {id:diary.id, lines} : null, photos:list(photos).filter(p => p.day === day), records:dayRecords(day, rest), failed:[...failed]};
}

// 펼침 칸의 묶음(2026-12-27 사용자 요청 "이 날 기록을 다"): 업무 기록 · 일정 · 생활(마음·습관·옷장·식물) · 통화·메시지. 줄마다 하나.
export const SECTIONS = Object.freeze([['work', '그날 업무 기록'], ['events', '그날 일정'], ['life', '그날 생활'], ['talk', '그날 통화·메시지']]);
export const sectionOf = r => (r.other ? 'events' : r.group === 'life' || r.group === 'mind' ? 'life' : r.group === 'call' || r.group === 'telegram' ? 'talk' : 'work');

// 펼칠 자리 크기: 하루 기록 줄 수·업무 기록 줄 수·사진 수.
export const reviewDaySize = ({diary = null, records = [], photos = 0} = {}) => {
  const n = key => records.filter(r => sectionOf(r) === key).length, more = Object.fromEntries(['events', 'life', 'talk'].map(k => [k, n(k)]).filter(([, v]) => v)); // 따로 갈 줄 수
  return {diaryLines:diaryShown(diary).length, records:n('work'), photos, ...more};
};
