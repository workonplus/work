// 돌아보기 보고서(요청 4182)의 읽기·만들기·저장 한 곳. 화면은 review-report.js, 계산은 review-report-model.mjs.
// - 저장은 돌아보기 노트 행(app_notes kind note, 소유자 RLS)의 metadata.review.report와 본문. 새 표·새 칸·기기 저장 없음.
// - 글은 서버 ai-assist(review_report)가 기록을 직접 읽어 만든다. 화면은 서버가 못 읽는 구글 일정만 보낸다(반복·남의 구독 일정은 보내지 않음).
// - 사진은 하루 기록에 넣은 사진(글 안에 넣은 것과 첨부 모두)을 먼저, 그날 사진이 없으면 별표한 사진. 식사 사진·경기는 지금 있는 자료(꾸준히·아스날)에서 읽는다.
// - 한 번 만든 것은 저장된 것을 그대로 연다. 새로 쓰는 것은 remake뿐이고, 새 글이 실패하면 전에 쓴 글을 지킨다.
import {readWeekEvents, changeWorkDay, addLine} from './journal-data.js';
import {readDiaryMonth, diaryPhotoUrl} from './diary-data.js';
import {diaryPhotoItems, subjectOf, captionOf, foodLabel} from './review-photo-model.mjs';
import {readWordsOf} from './photo-words.js';
import {readStars} from './diary-onedrive.js';
import {readEntries} from './repeat-data.js';
import {isShot} from './home-day-photos-model.mjs';
import {photoRefs} from './repeat-meal-model.mjs';
import {myFeatures} from './my-features.js';
import {callAiAssist, AI_SUMMARY_TEXT} from './basket-ai-summary.js';
import {NOTE_TEXT_MAX, stampDoc} from './note-doc.mjs';
import {toPlain} from './ed-text.mjs';
import {seoulDateKey, seoulClock} from './meeting-time.js';
import {reviewPeriod, reviewOf, buildReviewMeta, periodOver} from './my-review-model.mjs';
import {findReviewNote, ensureReviewFolder} from './my-review-data.js';
import {KEPT, keptNow, keptOf, keptWith} from './review-keep-model.mjs';
import {noteSaved} from './review-keep-data.js';
import {buildReport, humanNodes, reportDoc, reportOf, nextRuns, looksPaper, pixelStats, lineStats, bigOk, withEdit, hiddenOf, aiPhotos, keepThemes, rewriteAsk, applyRewrite, lookOrder} from './review-report-model.mjs';

const enc = encodeURIComponent;
const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const FIELDS = 'id,title,raw_text,doc,metadata,updated_at,occurred_at';
const quiet = (work, empty) => Promise.resolve().then(work).catch(() => empty);
const shift = (day, n) => seoulDateKey(new Date(Date.parse(`${day}T00:00:00+09:00`) + n * 86400000));
const hidden = feature => !!globalThis.window?.KPTUFeatureLock?.anyHidden?.(feature);
// 서버는 AI를 두 번(사실 뽑기 55초·글쓰기 60초까지) 기다린다. 화면은 그보다 조금 더.
export const REPORT_TIMEOUT_MS = 145000;
const TEXT = {...AI_SUMMARY_TEXT, not_ready:'보고서 쓰기는 아직 준비 중이에요.', monthly_limit:'이번 달 AI 한도에 닿아 글을 쓰지 못했어요.', review_rewrite_empty:'기록으로 확인되는 글을 만들지 못했어요. 요청을 바꿔 다시 눌러 주세요.', daily_limit:'오늘 보고서를 만들 수 있는 횟수를 다 썼어요.'};

// ---- 재료 ----
const LANE_LEAD = 9, AHEAD_DAYS = 7, EVENTS_MAX = 220, TITLE_MAX = 120; // 서버 review-report.ts REVIEW_REPORT_LIMITS와 같은 값
// 끝 날짜는 기간 밖이어도 그대로 보낸다(서버가 기록의 날짜와 맞춰 본다).
export function eventRows(events, from, to) {
  const out = [];
  for (const e of events || []) {
    if (!e?.start || e.status === 'cancelled' || e.recurring || e.mine === false) continue;
    const day = e.allDay ? String(e.start).slice(0, 10) : seoulDateKey(e.start);
    let last = e.allDay ? (e.end ? shift(String(e.end).slice(0, 10), -1) : day) : seoulDateKey(e.end || e.start);
    if (last < day) last = day;
    const title = [...String(e.title || '').replace(/\s+/g, ' ').trim()].slice(0, TITLE_MAX).join('');
    if (!title || title === '(제목 없음)' || last < from || day > to) continue;
    out.push({day:day < from ? from : day, to:last, time:e.allDay ? '' : seoulClock(e.start) || '', title, skip:false});
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time)).slice(0, EVENTS_MAX);
}
async function readEvents(period, rt) {
  const from = period.kind === 'month' ? shift(period.from, -LANE_LEAD) : period.from;
  const to = shift(period.to, AHEAD_DAYS), days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1; // 기간 바로 뒤 이레는 서버가 예정 날짜를 맞춰 볼 때만 쓰인다
  return eventRows(await readWeekEvents(from, rt, {days}), from, to);
}
const monthsOf = period => [...new Set([period.from.slice(0, 7), period.to.slice(0, 7)])].map(m => [Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1]);
export async function readReportPhotos(period, rt, today) {
  if (hidden('photos')) return [];
  const months = monthsOf(period), lists = fn => Promise.all(months.map(([y, m]) => quiet(() => fn(y, m), []))).then(x => x.flat());
  const [rows, stars] = await Promise.all([hidden('diary') ? [] : lists((y, m) => readDiaryMonth(y, m, rt)), lists((y, m) => readStars(y, m, rt))]);
  const inside = d => d >= period.from && d <= period.to && d <= today, starred = new Set(stars.map(s => `${s.source}:${s.item_key}`)), out = [];
  const found = rows.filter(row => row && inside(row.journal_day)).flatMap(row => diaryPhotoItems(row).map(p => ({...p, day:row.journal_day, row:row.id})));
  // 무엇을 찍은 사진인지: 이미 있는 찾는 말만 읽는다(AI를 새로 부르지 않음). 못 읽으면 앞뒤 글로만 짐작한다.
  const known = await quiet(() => readWordsOf(rt, [...found.flatMap(p => p.targets), ...stars.filter(s => s.source === 'onedrive' && inside(s.taken_day)).map(s => ({source:'onedrive', key:s.item_key}))]), {});
  const wordsOf = targets => targets.flatMap(t => known[`${t.source}|${t.key}`] || []);
  for (const p of found) {
    const list = wordsOf(p.targets), near = p.body ? [p.near?.before, p.near?.after].filter(Boolean) : [], kind = subjectOf(list, p.note || near.join(' '));
    const cap = p.note || (p.body ? captionOf(p.near, list, kind) : '');
    const read = list.length > 0 || ['done', 'empty'].includes(p.file.ocr?.state); // 이미 알아본 말이나 읽은 글자가 있는 사진(요청 4844번: 큰 자리에는 읽은 사진을 앞세운다)
    out.push({day:p.day, ref:`att:${p.row}:${p.id}`, starred:starred.has(`upload:${p.id}`), cap, shot:isShot({file:p.file}), words:[...String(p.file.ocr?.text || '')].length, kind, ...(read ? {} : {unsure:true}), ...(kind === 'food' ? {food:foodLabel(list, p.note, cap, ...near)} : {})});
  }
  // 그날 별표한 사진은 모자랄 때만 쓴다(extra — 하루 기록에 넣은 쓸 만한 사진이 없는 날). 폰 사진첩 사진은 폰 앱에서만 보여 쓰지 않는다.
  for (const s of stars) if (s.source === 'onedrive' && inside(s.taken_day)) out.push({day:s.taken_day, ref:`od:${s.item_key}`, starred:true, cap:'', shot:false, words:0, extra:true, kind:subjectOf(wordsOf([{source:'onedrive', key:s.item_key}]))});
  return out;
}
// 달력 칸에 쓸 그날 사진: 하루 기록 달력과 같은 고르기(diaryCover) — 원드라이브 그 달 목록은 받아 둔 것을 쓴다. 화면 갈무리는 뺀다. 잠긴 것은 읽지 않는다.
export async function readDayPhotosFor(period, rt = window.KPTURuntime, today = seoulDateKey(new Date())) {
  const picks = {}, autos = {}, inside = d => d >= period.from && d <= period.to && d <= today;
  if (hidden('photos')) return {picks, autos};
  const [{diaryCover, coverPick}, od, {isShot}] = await Promise.all([import('./diary-data.js'), import('./diary-onedrive.js'), import('./home-day-photos-model.mjs')]);
  const on = await quiet(async () => { const s = await od.odStatusCached(rt); return !!(s.connected && s.folder); }, false);
  await Promise.all(monthsOf(period).map(async ([y, m]) => {
    const [rows, month] = await Promise.all([hidden('diary') ? [] : quiet(() => readDiaryMonth(y, m, rt), []), on ? quiet(() => od.odTakeWarmMonth(rt, y, m) || od.odPhotos(rt, y, m), null) : null]);
    const byDay = new Map((rows || []).map(r => [r.journal_day, r])), days = month?.days || {};
    for (const day of new Set([...byDay.keys(), ...Object.keys(days)])) {
      if (!inside(day)) continue;
      const row = byDay.get(day) || null, list = (days[day] || []).filter(p => !isShot(p)), got = diaryCover(row, list);
      const ref = !got ? '' : got.kind === 'od' ? `od:${got.item.id}` : `att:${row.id}:${got.file.drive_file_id}`;
      if (!ref) continue;
      if (coverPick(row) && got.key.endsWith(coverPick(row).replace(/^(od|file):/, ''))) picks[day] = ref; else if (got.kind === 'od') autos[day] = ref;
    }
  }));
  return {picks, autos};
}
// 식사는 보기만 한다(look): 습관 화면이 띄워 둔 옛 줄의 견줄 값을 새 줄로 바꾸면, 거기서 고칠 때 다른 기기의 고침을 묻지 않고 덮는다.
export async function readMeals(period, rt) {
  const rows = await readEntries({from:period.from, to:period.to, kinds:['meal'], look:true}, rt), out = [];
  for (const e of rows) {
    const name = (Array.isArray(e?.data?.items) ? e.data.items : []).map(i => String(i?.name || '').trim()).find(Boolean) || '';
    for (const r of photoRefs(e?.photo).slice(0, 1)) if (r.src === 'att' || r.src === 'ph') out.push({day:e.day, ref:`${r.src}:${r.id}`, name});
  }
  return out;
}
async function readMatches(rt) {
  if (!(await myFeatures(rt)).includes('arsenal')) return [];
  const {loadArsenalMatches} = await import('./arsenal-data.js');
  return loadArsenalMatches();
}
// 날마다 앞의 네 장을 작은 그림으로 받아(달력 칸이 어차피 쓸 그림, 같은 주소는 한 번만) 종이·화면 갈무리처럼 보이는지 본다. 못 보면 판단하지 않는다.
const LOOK_PER_DAY = 4, LOOK_MAX = 80, LOOK_LANES = 4, LOOK_EDGE = 128, LINE_EDGE = 512, LOOK_MS = 8000;
async function lookPaper(url) {
  const img = new Image(); img.decoding = 'async'; img.src = url;
  await Promise.race([img.decode(), new Promise((_, no) => setTimeout(no, LOOK_MS))]);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = LOOK_EDGE;
  const g = canvas.getContext('2d', {willReadFrequently:true}); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, LOOK_EDGE, LOOK_EDGE);
  const natural = {w:img.naturalWidth || 1, h:img.naturalHeight || 1}, look = pixelStats(g.getImageData(0, 0, LOOK_EDGE, LOOK_EDGE).data, LOOK_EDGE, LOOK_EDGE, natural);
  const k = Math.min(1, LINE_EDGE / Math.max(natural.w, natural.h)), w = canvas.width = Math.max(1, Math.round(natural.w * k)), h = canvas.height = Math.max(1, Math.round(natural.h * k)); // 선은 제 비율 그림에서 본다
  g.drawImage(img, 0, 0, w, h);
  return looksPaper({...look, ...lineStats(g.getImageData(0, 0, w, h).data, w, h)});
}
async function markPaper(photos, rt) {
  const todo = lookOrder(photos.filter(p => p.ref.startsWith('att:') && bigOk(p)), {perDay:LOOK_PER_DAY, max:LOOK_MAX});
  const seen = new Set(todo); for (const p of photos) if (p.ref.startsWith('att:') && bigOk(p) && !seen.has(p)) p.unsure = true; // 그림을 못 본 사진은 본 사진 뒤로
  let at = 0;
  const lane = async () => { while (at < todo.length) { const p = todo[at++], [, note, file] = p.ref.split(':'); p.paper = await quiet(async () => lookPaper(await diaryPhotoUrl(note, file, 'small', {rt})), null); if (p.paper === null) p.unsure = true; } };
  await Promise.all(Array.from({length:LOOK_LANES}, lane));
  return photos;
}

// ---- 노트 행 ----
const letters = doc => [...toPlain(doc)].slice(0, NOTE_TEXT_MAX).join('');
const rawReview = note => (note?.metadata?.review && typeof note.metadata.review === 'object' ? note.metadata.review : {});
const written = new Map(); // 노트 id → 이 화면에서 보낸 저장이 끝난 횟수(됨·안 됨 모두). 읽는 사이 끝난 저장이 있었는지 본다.
async function write(note, body, rt) {
  try { const saved = await patch(note, body, rt); noteSaved(saved, rt); return saved; } finally { written.set(note.id, (written.get(note.id) || 0) + 1); }
}
async function patch(note, body, rt) {
  const rows = await rt.api(`/rest/v1/app_notes?id=eq.${enc(note.id)}&workspace_id=eq.${enc(ws(rt))}&kind=eq.note&updated_at=eq.${enc(note.updated_at)}&select=${FIELDS}`,
    {method:'PATCH', prefer:'return=representation', body:{...body, ...(body.doc ? {doc:stampDoc(body.doc)} : {}), updated_at:new Date().toISOString()}}); // 본문을 보낼 때는 블록 세대 표시(note-doc.mjs stampDoc)
  if (!Array.isArray(rows) || rows.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요. 다시 눌러 주세요.'), {code:'note_changed'});
  return rows[0];
}
// 오늘 몇 번째 만들기인지 먼저 적는다(서버가 이 값을 더해 하루 상한을 센다). 노트가 없으면 자리 노트를 만든다.
async function reserve(period, note, rt, today) {
  const runs = nextRuns(rawReview(note).runs, today);
  if (note) return write(note, {metadata:{...note.metadata, review:{...rawReview(note), runs}}}, rt);
  const folder = await ensureReviewFolder(period, rt).catch(() => null), made = reportDoc(null);
  const review = {...buildReviewMeta({kind:period.kind, from:period.from, to:period.to, blocks:made.blocks}), runs};
  const rows = await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body:{workspace_id:ws(rt), kind:'note', title:period.title, raw_text:letters(made.doc), doc:stampDoc(made.doc),
    occurred_at:`${period.to}T${period.kind === 'month' ? '23' : '12'}:00:00+09:00`, metadata:{...(folder ? {folder_id:folder.id, folder:folder.name} : {}), review}}});
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row?.id) throw new Error('돌아보기를 만들지 못했어요.');
  return row;
}
// 옛 보고서의 진행 그림 자료(lanes, 2026-12-24 보류)는 화면이 읽지 않으므로, 노트에 저장된 그대로 옮겨 적어 잃지 않는다.
export async function saveReport(note, report, rt = window.KPTURuntime, {today = seoulDateKey(new Date())} = {}) {
  const meta = reviewOf(note), period = reviewPeriod(meta.kind, meta.from), made = reportDoc(report, humanNodes(note), period), lanes = rawReview(note).report?.lanes;
  const review = {...buildReviewMeta({kind:period.kind, from:period.from, to:period.to, made_at:report.made_at, final:periodOver(period, today), blocks:made.blocks}), runs:rawReview(note).runs, report:{...report, ...(lanes ? {lanes} : {})}};
  return write(note, {raw_text:letters(made.doc), doc:made.doc, metadata:{...note.metadata, review, ...keptWith(note, report, period)}}, rt); // 확정한 때는 그대로, 표지에 쓰는 것은 이 보고서로
}

// ---- 열기·만들기 ----
// 저장은 이 줄 하나에 차례대로 선다(고치기·답·만들기의 첫 저장과 끝 저장). 서로의 판(updated_at)을 밀어내지 않고, 답이 온 차례가 곧 저장된 차례다.
let line = Promise.resolve();
export function inLine(work) { const run = line.then(work, work); line = run.catch(() => {}); return run; }
// ready = 읽은 뒤 그리기 전에 더 기다릴 일(그사이 선 저장도 놓치지 않게 여기서 함께 기다린다).
export async function openReport(kind, from, rt = window.KPTURuntime, ready = async () => {}) {
  for (;;) { // 가는 중인 저장은 기다리지 않는다(화면이 그 고침을 얹어 그린다). 읽는 사이 그 노트의 저장이 끝났으면 다시 읽는다(옛 글을 보지 않게).
    const before = new Map(written);
    const note = await findReviewNote(kind, from, rt), report = note ? reportOf(note) : null;
    if (report) await ready(report);
    if (!note || before.get(note.id) === written.get(note.id)) return {note, report};
  }
}
const hasWriting = r => !!(r.lead || r.weeks.some(w => w.text.length) || r.themes?.length || Object.keys(r.edits).some(k => k.startsWith('t:')));
const flights = new Map(); // 같은 기간을 두 번 만들지 않는다(화면을 나갔다 와도 이어서 기다림)
const flightKey = (kind, from, rt) => `${rt.context.read()?.user?.id || ''}:${ws(rt)}:${kind}:${from}`;
export const making = (kind, from, rt = window.KPTURuntime) => flights.get(flightKey(kind, from, rt)) || null;
export function makeReport(kind, from, rt = window.KPTURuntime, {today = seoulDateKey(new Date())} = {}) {
  const key = flightKey(kind, from, rt);
  if (flights.has(key)) return flights.get(key);
  const flight = (async () => {
    const period = reviewPeriod(kind, from);
    // 누르기 직전에 쓴 글의 저장이 끝난 뒤 시작한다(그 글도 마무리한 것으로 남고, 노트 판이 엇갈려 실패하지 않는다)
    const reserved = await inLine(async () => reserve(period, await findReviewNote(kind, period.from, rt), rt, today)), old = reportOf(reserved);
    const [events, photos, meals, matches] = await Promise.all([quiet(() => readEvents(period, rt), []), quiet(async () => markPaper(await readReportPhotos(period, rt, today), rt), []),
      quiet(() => (kind === 'week' || hidden('photos') ? [] : readMeals(period, rt)), []), quiet(() => (kind === 'week' ? [] : readMatches(rt)), [])]);
    const hide = hiddenOf(old?.edits); // 옛 진행 그림에서 뺀 줄·표시
    const kept = keepThemes(old, period); // 마무리한 덩어리는 다시 쓰지 않는다(거기 넣은 사진도 후보에서 뺀다)
    const got = await callAiAssist({kind:'review_report', unit:kind, from:period.from, diary:!hidden('diary'), events, ...(hide.length ? {hide} : {}),
      v:2, photos:aiPhotos(photos, {skip:kept.refs}), ...(kept.keep.length ? {keep:kept.keep} : {})}, {rt, timeoutMs:REPORT_TIMEOUT_MS}, TEXT);
    const answer = got.ok ? got.data : {today, report:null, reason:got.code, message:TEXT[got.code] || TEXT.internal_error, asks:[]};
    // 새 글을 못 받았는데 전에 쓴 글이 있으면 전 보고서를 그대로 둔다(까닭만 알린다).
    if (!answer.report && old && hasWriting(old)) return {note:reserved, report:old, kept:answer.message || TEXT.internal_error};
    let report = buildReport({period, answer, photos, meals, matches, edits:kept.edits});
    // 만드는 사이 노트에 글을 덧붙였으면(판이 다름) 다시 읽어 그 글을 지킨 채 한 번 더 저장한다.
    return inLine(async () => {
      try { return {note:await saveReport(reserved, report, rt, {today}), report}; }
      catch (error) {
        if (error?.code !== 'note_changed') throw error;
        const fresh = await findReviewNote(kind, period.from, rt);
        if (!fresh) throw error;
        report = {...report, edits:{...report.edits, ...reportOf(fresh)?.edits}}; // 만드는 사이 다른 기기에서 고친 곳도 지킨다
        return {note:await saveReport(fresh, report, rt, {today}), report};
      }
    });
  })().finally(() => flights.delete(key));
  flights.set(key, flight);
  return flight;
}

// ---- 덩어리 하나 다시 쓰기 ----
// 그 기간 기록을 근거로 서버가 덩어리(또는 문단 하나, part)를 다시 쓴다. 확인되는 글이 없으면 까닭을 던진다.
// 돌려주는 것은 '지금 덩어리 → 새 덩어리' 함수: 기다리기 전의 덩어리로 덮지 않게, 저장은 부른 쪽이 그 순간의 덩어리에 얹어 고친 곳(t:<id>)으로.
export async function rewriteTheme(kind, from, theme, {ask, part = null}, rt = window.KPTURuntime, {today = seoulDateKey(new Date())} = {}) {
  const period = reviewPeriod(kind, from), refs = theme.body.filter(x => x.t === 'photo').map(x => x.photo.ref);
  const [events, all] = await Promise.all([quiet(() => readEvents(period, rt), []), quiet(() => readReportPhotos(period, rt, today), [])]);
  const photos = aiPhotos(all, {first:refs}), rewrite = rewriteAsk(theme, {ask, part}, photos);
  const got = await callAiAssist({kind:'review_report', unit:kind, from:period.from, diary:!hidden('diary'), events, v:2, photos, rewrite}, {rt, timeoutMs:REPORT_TIMEOUT_MS}, TEXT);
  if (!got.ok) throw new Error(TEXT[got.code] || TEXT.internal_error);
  if (!got.data.rewrite) throw new Error(got.data.message || TEXT.internal_error);
  return latest => applyRewrite(latest, got.data.rewrite, rewrite);
}

// ---- 고치기(무엇을·언제·되돌리기는 review-edits.mjs가 정한다. 여기는 서버에 읽고 쓰는 길) ----
// 그 노트의 보고서를 지금 서버 것으로 읽는다.
export async function readReport(note, rt = window.KPTURuntime) {
  const meta = reviewOf(note), now = await findReviewNote(meta.kind, meta.from, rt), report = now && reportOf(now);
  if (!report) throw new Error('보고서를 찾지 못했어요.');
  return {note:now, report};
}
// 자리 하나를 고쳐 저장한다. value = 읽은 보고서를 보고 값을 정하는 함수(null = 만든 값으로, undefined = 저장하지 않음). 그사이 다른 곳에서 바뀌었으면 새로 읽어 그 위에 이 자리만 다시 고친다.
// value가 그 자리에 둘 수 없다고 던지면 그때 읽은 것을 error.now에 담아 넘긴다. 차례(inLine)는 부르는 쪽이 세운다.
export async function writeEdit(note, key, value, rt = window.KPTURuntime) {
  const meta = reviewOf(note), period = reviewPeriod(meta.kind, meta.from);
  for (let attempt = 0; ; attempt++) {
    const now = await readReport(note, rt);
    let v; try { v = value(now.report); } catch (error) { throw Object.assign(error, {now}); }
    if (v === undefined) return {...now, skipped:true};
    const next = withEdit(now.report, key, v, period);
    try { return {note:await saveReport(now.note, next, rt), report:next}; }
    catch (error) { if (error?.code !== 'note_changed' || attempt) throw error; }
  }
}
// 확정(on)·확정 취소. 고치기와 같은 판 확인: 그사이 다른 기기에서 바뀌었으면 새로 읽어 그 위에 확정 칸만 다시 적는다. 벌써 그 상태면 저장하지 않는다(먼저 확정한 때를 지킨다).
export async function writeKept(note, on, rt = window.KPTURuntime, {at = new Date().toISOString(), today = seoulDateKey(new Date())} = {}) {
  const meta = reviewOf(note), period = reviewPeriod(meta.kind, meta.from);
  if (on && !periodOver(period, today)) throw new Error('아직 끝나지 않아 확정할 수 없어요.');
  for (let attempt = 0; ; attempt++) {
    const now = await readReport(note, rt);
    if (!!keptOf(now.note) === on) return now;
    const metadata = {...now.note.metadata}; if (on) metadata[KEPT] = keptNow(now.report, period, at); else delete metadata[KEPT];
    try { return {note:await write(now.note, {metadata}, rt), report:now.report}; }
    catch (error) { if (error?.code !== 'note_changed' || attempt) throw error; }
  }
}
// 빠진 것 물음의 답: 그날 하루 기록 끝에 한 줄로 더한다(다른 기록 줄 더하기와 같은 길). 보고서에 답한 것으로 남기는 것은 고치기(a:<물음>)로.
export const addAnswer = (ask, text, rt = window.KPTURuntime) => changeWorkDay({day:ask.day, change:addLine(`${ask.title} ${text}`)}, rt);
