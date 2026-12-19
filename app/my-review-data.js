// MY-주간월간정리 1단계: 한 주 돌아보기 노트를 읽고·만들고·다시 만드는 화면 쪽 길. 모양·규칙은 my-review-model.mjs.
// 저장은 기존 길만: 노트 = app_notes(kind note, 소유자 RLS), 폴더 = app_note_folders(note-folders-data.js). 새 표·새 칸·서버 함수·DB 변경 없음.
// 재료는 지금 화면들이 쓰는 읽기를 그대로 부른다(journal-data.js 주간 읽기 — 일요일을 주 첫날로 넘기면 일~토 7일, 하루 기록, 홈 '오늘 사진'과 같은 사진 읽기).
// 통화·텔레그램·가족 기록·원장은 읽지 않는다(설계 8절 결정 6·7). 잠근 하루 기록은 글을 옮기지 않고, 잠근 사진은 세지 않는다.
import {readNoteFolders, createNoteFolder} from './note-folders-data.js';
import {readWeekEvents, readWeekMeetings, readOrgUpdates, readProjectUpdates, meetingName, firstLine} from './journal-data.js';
import {readDiaryMonth, diaryText} from './diary-data.js';
import {toPlain} from './ed-text.mjs';
import {NOTE_TEXT_MAX} from './note-doc.mjs';
import {seoulDateKey} from './meeting-time.js';
import {REVIEW_ROOT, reviewPeriod, rebuildReview, reviewOf, buildReviewMeta} from './my-review-model.mjs';

const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const enc = encodeURIComponent;
const FIELDS = 'id,title,raw_text,doc,metadata,updated_at,occurred_at';
const lockState = () => {
  const fl = globalThis.window?.KPTUFeatureLock, s = fl?.settings?.();
  if (!fl) return {diaryText:true, photos:true};
  if (!s) return {diaryText:false, photos:false}; // 잠금 설정을 아직 모르면 옮기지도 세지도 않는다
  const on = Array.isArray(s.features) ? s.features : [];
  return {diaryText:!on.includes('diary'), photos:!fl.anyHidden('photos')};
};
const quiet = (p, empty) => Promise.resolve().then(p).catch(() => empty);

const dayList = (from, to) => { const out = []; for (let d = from; d <= to; d = seoulDateKey(new Date(Date.parse(`${d}T00:00:00+09:00`) + 86400000))) out.push(d); return out; };
const metaOf = row => (row?.metadata && typeof row.metadata === 'object' ? row.metadata : {});
// 사진 장수(날마다): 홈 '오늘 사진'과 같은 읽기·같은 고르기(별표·연속 촬영 하나) — 오늘 뒤 날은 읽지 않는다.
async function readDayCounts(days, rt, out) {
  const [{readDayPhotos}, {rankDayPhotos}] = await Promise.all([import('./home-day-fill.js'), import('./home-day-photos-model.mjs')]);
  let at = 0;
  const lane = async () => {
    while (at < days.length) {
      const day = days[at++];
      const got = await quiet(() => readDayPhotos(day, rt, {alive:() => true}), null);
      if (!got?.items?.length) continue;
      const n = rankDayPhotos(got.items, {starred:item => got.starred?.has?.(`${item.source}:${item.key}`)}).length;
      if (n) out[day] = n;
    }
  };
  await Promise.all([lane(), lane(), lane()]);
}
async function readPhotos(period, rt, today) {
  if (!lockState().photos) return {};
  const out = {};
  await readDayCounts(dayList(period.from, period.to).filter(d => d <= today), rt, out);
  return out;
}
async function readDiaryRange(period, rt) {
  const months = [...new Set(dayList(period.from, period.to).map(d => d.slice(0, 7)))];
  const rows = (await Promise.all(months.map(m => quiet(() => readDiaryMonth(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, rt), [])))).flat();
  const show = lockState().diaryText;
  return rows.filter(r => r?.journal_day >= period.from && r.journal_day <= period.to)
    .filter(r => diaryText(r) || (Array.isArray(r.attachments) && r.attachments.length))
    .map(r => ({day:r.journal_day, text:show ? firstLine(diaryText(r)) : null}));
}
async function readForget(period, rt) {
  const from = `${period.from}T00:00:00+09:00`, to = `${seoulDateKey(new Date(Date.parse(`${period.to}T00:00:00+09:00`) + 86400000))}T00:00:00+09:00`;
  const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${enc(ws(rt))}&status=eq.open&created_at=gte.${enc(from)}&created_at=lt.${enc(to)}&select=id&limit=100`);
  return Array.isArray(rows) ? rows.length : 0;
}
// 한 주 재료(짧은 칸만). 읽기 하나가 실패해도 나머지로 만든다.
export async function readReviewMaterials(period, rt = window.KPTURuntime, {today = seoulDateKey(new Date())} = {}) {
  const start = period.from;
  // DAY-합치기(요청 4273): 옛 '오늘 한 일'(업무일지 줄)은 이제 그날 하루 기록 글의 줄이라 따로 읽지 않는다(하루 기록 줄로 들어감).
  const [events, meetings, orgs, projects, diary, forget, photos] = await Promise.all([
    quiet(() => readWeekEvents(start, rt), []),
    quiet(() => readWeekMeetings(start, rt), []),
    quiet(() => readOrgUpdates(start, rt), []),
    quiet(() => readProjectUpdates(start, rt), []),
    quiet(() => readDiaryRange(period, rt), []),
    quiet(() => readForget(period, rt), 0),
    quiet(() => readPhotos(period, rt, today), {}),
  ]);
  return {
    events:events.filter(e => e?.status !== 'cancelled').map(e => ({id:e.id, calendarId:e.calendarId, title:e.title, start:e.start, end:e.end, allDay:!!e.allDay, location:e.location})),
    meetings:meetings.map(m => ({id:m.id, name:meetingName(m), at:m.meeting_at})),
    orgs:orgs.map(o => ({id:o.id, org:o.organization?.name || '', at:o.occurred_at, text:firstLine(o.raw_text)})),
    projects:projects.map(p => ({id:p.id, project:p.project?.name || '', day:p.effective_on, text:firstLine(p.summary)})),
    diary, forget, photos,
  };
}

// 이 주·이 달의 돌아보기 노트(휴지통에 간 것은 서버가 숨김). 가장 최근에 고친 것 하나, 없으면 null. 달 노트는 첫 주와 시작일이 같아 종류(kind)도 함께 본다.
export async function findReviewNote(kind, from, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws(rt))}&kind=eq.note&metadata->review->>kind=eq.${kind}&metadata->review->>from=eq.${enc(from)}&select=${FIELDS}&order=updated_at.desc&limit=1`, {singleFlight:false});
  const note = Array.isArray(rows) ? rows[0] : null;
  return note && reviewOf(note)?.kind === kind ? note : null;
}
export const findWeekNote = (from, rt) => findReviewNote('week', from, rt);

// '돌아보기' › 'YYYY년' › 'M월' 폴더(이름으로 찾고 없으면 만든다). 새 연·월 폴더는 최근 것이 위(순서 값 = 음수 연·월).
// 폴더 표를 못 읽으면 null(노트는 폴더 없이 만든다).
const byName = (list, parent, name) => list.filter(f => (f.parent_id || null) === parent && String(f.name || '').trim() === name)
  .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')))[0] || null;
export async function ensureReviewFolder(week, rt = window.KPTURuntime) {
  const read = await readNoteFolders(rt);
  if (!read.ready) return null;
  const list = [...read.folders];
  const need = async (parent, name, order) => {
    const have = byName(list, parent, name);
    if (have) return have;
    const row = await createNoteFolder({name, parent_id:parent, sort_order:order}, rt);
    list.push(row);
    return row;
  };
  const tops = list.filter(f => !f.parent_id).map(f => Number(f.sort_order) || 0);
  const root = await need(null, REVIEW_ROOT, tops.length ? Math.max(...tops) + 1 : 0);
  const year = await need(root.id, week.yearFolder, -week.year);
  const month = await need(year.id, week.monthFolder, -week.month);
  return {id:month.id, name:week.monthFolder};
}

const letters = doc => [...toPlain(doc)].slice(0, NOTE_TEXT_MAX).join('');
const changed = () => Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 불러온 뒤 다시 만들어 주세요.'), {code:'note_changed'});
async function createReviewNote(week, built, rt) {
  const folder = await ensureReviewFolder(week, rt).catch(() => null);
  const metadata = {...(folder ? {folder_id:folder.id, folder:folder.name} : {}), review:built.meta};
  const body = {workspace_id:ws(rt), kind:'note', title:week.title, raw_text:letters(built.doc), doc:built.doc, occurred_at:`${week.to}T12:00:00+09:00`, metadata};
  const rows = await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body});
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row?.id) throw new Error('돌아보기 노트를 만들지 못했어요.');
  return row;
}
// 다시 만든 본문·표시를 같은 판(updated_at)일 때만 쓴다(다른 기기에서 먼저 고쳤으면 거절 — 노트 저장 충돌과 같은 방식).
async function saveReviewNote(note, built, rt) {
  const old = note.metadata && typeof note.metadata === 'object' && !Array.isArray(note.metadata) ? note.metadata : {};
  const where = `/rest/v1/app_notes?id=eq.${enc(note.id)}&workspace_id=eq.${enc(ws(rt))}&kind=eq.note&updated_at=eq.${enc(note.updated_at)}&select=${FIELDS}`;
  const rows = await rt.api(where, {method:'PATCH', prefer:'return=representation', body:{raw_text:letters(built.doc), doc:built.doc, metadata:{...old, review:built.meta}, updated_at:new Date().toISOString()}});
  if (!Array.isArray(rows) || rows.length !== 1) throw changed();
  return rows[0];
}

// 한 주 돌아보기 노트를 맞춘다(달은 보고서 화면 review-report-data.js). 없으면 만들고, 있으면 다시 만든다(사람이 쓴 글은 그대로 — my-review-model mergeReview).
// 아직 안 끝난 주·달도 '지금까지' 자료로 만든다(final 아님 → 열 때마다 새로 맞춤). 끝난 뒤 처음 열 때 한 번 다시 만들어 굳히고(final), 그 뒤는 force일 때만 다시 만든다.
// → {note, made:'new'|'again'|'kept', week(period)}
export async function ensureWeekNote(day, rt = window.KPTURuntime, {force = false, today = seoulDateKey(new Date())} = {}) {
  const period = reviewPeriod('week', day);
  const note = await findReviewNote('week', period.from, rt);
  if (note && !force && reviewOf(note).final) return {note, made:'kept', week:period, period};
  const materials = await readReviewMaterials(period, rt, {today});
  const built = rebuildReview({period, materials, old:note, today});
  if (!built.meta) throw new Error('돌아보기를 만들지 못했어요.');
  return note ? {note:await saveReviewNote(note, built, rt), made:'again', week:period, period} : {note:await createReviewNote(period, built, rt), made:'new', week:period, period};
}

// [×] 이 제안 이번 주 그만 보기 — 노트 표시(metadata.review.dismissed)에만 더한다. 본문·판(updated_at)은 그대로(고정·폴더 쓰기와 같음).
export async function dismissSuggest(noteId, key, rt = window.KPTURuntime) {
  const base = `/rest/v1/app_notes?id=eq.${enc(noteId)}&workspace_id=eq.${enc(ws(rt))}&kind=eq.note`;
  const rows = await rt.api(`${base}&select=id,updated_at,metadata`, {singleFlight:false});
  const fresh = Array.isArray(rows) ? rows[0] : null, meta = reviewOf(fresh);
  if (!fresh || !meta) throw new Error('노트를 찾지 못했어요.');
  const next = buildReviewMeta({...meta, dismissed:[...meta.dismissed, key]});
  const saved = await rt.api(`${base}&updated_at=eq.${enc(fresh.updated_at)}&select=${FIELDS}`, {method:'PATCH', prefer:'return=representation', body:{metadata:{...fresh.metadata, review:next}}});
  if (!Array.isArray(saved) || saved.length !== 1) throw changed();
  return saved[0];
}
