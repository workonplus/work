// JOURNAL-일기 1차: diary rows are app_notes with kind=diary, one per day (journal_day, unique per workspace),
// read and written through the existing owner-RLS REST paths. DAY-합치기(2026-12-12 사용자 결정 "하루 기록도 AI 재료로 써도 된다"):
// a new diary is AI material like any record (ai_export_allowed=true; the 'AI에 보내지 않음' check was removed by migration
// 20261213010000_diary_ai_open). It is also the one source of the home's '오늘 한 일' lines (journal-data.js). Photos go through the existing basket-files upload with note_id, one at a
// time, and are shown through its owner-only photo view (GET ?action=photo). No browser storage, no new save path.
import {seoulDateKey} from './meeting-time.js';
import {asPicture} from './picture-file.mjs';
import {uploadBasketFile, driveFileUrl} from './basket-upload.js';
import {trackUpload} from './upload-progress.js';
import {cutoutPicBlob} from './wardrobe-cutout-blob.js';
import {inPhotoLane, whenNear} from './photo-queue.mjs';
import {findThumb, makeThumb, saveThumb, thumbEdge, thumbVer} from './photo-thumbs.js';
import {holdPhotoMaker, forgetPhotoBlob, localImageBlob} from './photo-share.js';
import {slotBox, slotLoading, slotShown, slotFailed, slotPreview, slotTiming} from './img-slot.js';
import {diaryDocToStore, diaryDocError, docPhotoIds} from './diary-doc.mjs';
import {withMark, withOrigins} from './diary-list-model.mjs';

export const DIARY_MAX_PHOTOS = 20;
export const DIARY_TEXT_MAX = 20000;
// PHOTOSPEED(요청 4379 ③): 하루 기록 사진은 긴 변 1280px·JPEG 품질 0.82로 줄여 올린다(전에는 2048px·0.86 — 올리는 바이트가 약 1/3).
// 서버 축소 그림(basket-files photo, 작은 그림·큰 그림 1600px)보다 작거나 같은 크기라 화면에 보이는 그림은 거의 같다.
export const DIARY_PHOTO_EDGE = 1280;
export const DIARY_PHOTO_QUALITY = 0.82;
export const DIARY_COMMENT_MAX = 200;
// app_notes_raw_text_check needs text or an attachment. A photo-only day is created with this one space, and the
// space is cleared again as soon as its first photo is attached (or the empty row is removed if none could be).
export const HOLD_TEXT = ' ';
// ED③ 일기: doc = the new editor's saved form (null = a diary written before it, opened converted in memory; diary-doc.mjs).
const FIELDS = 'id,journal_day,raw_text,doc,attachments,metadata,updated_at';
const encode = encodeURIComponent;
const dayKey = /^\d{4}-\d{2}-\d{2}$/;

function workspace(rt) {
  const id = rt.context.read()?.workspace?.id;
  if (!id) throw new Error('업무 공간을 확인할 수 없어요.');
  return id;
}
export const ownerScope = (rt = window.KPTURuntime) => { const c = rt.context.read(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
export const diaryText = row => String(row?.raw_text ?? '').trim() ? String(row.raw_text) : '';
const imageFiles = row => (Array.isArray(row?.attachments) ? row.attachments : []).filter(file => /^image\//.test(file?.mime_type || ''));
// The day's photos (the grid, calendar cell, preview, list, photo views). S67-20 본문 사진: a photo put in the text (row.doc drive:<id>) is a
// copy on the same row (the same basket-files upload, Drive "노트 첨부", owner only) but not one of the day's photos: it is drawn only inside
// the text. Which files are text photos is written with the text in the row's existing metadata (metadata.body_photos = [drive_file_id],
// no new column), so the month list that reads no doc knows them too; the doc's own photos count as well (either one is enough).
export const bodyPhotoIds = row => {
  const ids = docPhotoIds(row?.doc), raw = row?.metadata?.body_photos;
  if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string' && id) ids.add(id);
  return ids;
};
export const diaryPhotos = row => { const body = bodyPhotoIds(row); return imageFiles(row).filter(file => !body.has(file.drive_file_id)); };
export const diaryBodyPhotos = row => { const body = bodyPhotoIds(row); return imageFiles(row).filter(file => body.has(file.drive_file_id)); };
// DAYTHUMB(요청 4376): 하루를 사진 하나로 보이는 곳(달력 칸·목록 줄·그날 미리보기)의 대표 사진은 이 한 곳에서 고른다.
// 사진 칸 첫 장 → 없으면 글 속 사진 첫 장 → 없으면 그날 원드라이브 첫 장(odItems: 달 단위로 이미 읽은 그날 목록, 새 호출 없음).
// 돌려주는 key는 칸 다시 그리기 서명·사진 칸 옮겨 쓰기에 쓴다.
// DIARY-대표사진: 사람이 정한 사진(metadata.cover_photo = 'od:<원드라이브 id>' | 'file:<drive_file_id>')이 있으면 그것이 먼저다. 그 사진이 그날에서 없어졌으면 위 차례로 돌아간다.
// wait: 그달 원드라이브 목록을 아직 못 받음 → 정한 원드라이브 사진을 id로 바로 그린다(다른 사진을 먼저 보였다가 바꾸지 않게).
export const coverPick = row => { const v = row?.metadata?.cover_photo; return typeof v === 'string' && /^(od|file):./.test(v) ? v : ''; };
export const coverValue = item => (!item?.key ? '' : item.source === 'onedrive' ? 'od:' + item.key : item.source === 'upload' ? 'file:' + item.key : ''); // 폰에만 있는 사진은 다른 기기에서 안 보여 정하지 못한다
export const diaryCover = (row, odItems = [], {wait = false} = {}) => {
  const pick = coverPick(row), pickId = pick.slice(pick.indexOf(':') + 1);
  if (pick.startsWith('od:')) {
    const chosen = (Array.isArray(odItems) ? odItems : []).find(it => it.id === pickId) || (wait ? {id:pickId} : null);
    if (chosen) return {kind:'od', item:chosen, key:pick};
  }
  const file = (pick && imageFiles(row).find(f => f.drive_file_id === pickId)) || diaryPhotos(row)[0] || diaryBodyPhotos(row)[0];
  if (file) return {kind:'row', row, file, key:`${row.id}:${file.drive_file_id}`};
  const od = Array.isArray(odItems) ? odItems[0] : null;
  return od ? {kind:'od', item:od, key:`od:${od.id}`} : null;
};
// metadata with body_photos set to the text photos of doc that are on the row (other keys kept; removed when none).
function withBody(metadata, doc, attachments) {
  const on = new Set((attachments || []).map(file => file?.drive_file_id).filter(Boolean));
  const ids = [...docPhotoIds(doc)].filter(id => on.has(id));
  const next = {...(metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {})};
  if (ids.length) next.body_photos = ids; else delete next.body_photos;
  return next;
}
const sameList = (a, b) => JSON.stringify(Array.isArray(a) ? a : []) === JSON.stringify(Array.isArray(b) ? b : []);
// Per-photo comments live in the row's existing metadata jsonb (no new column, no database change):
// metadata.photo_comments = {<drive_file_id>: '짧은 코멘트'}. Only comments of photos still on the day are read.
export function photoComments(row) {
  const raw = row?.metadata?.photo_comments;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const file of diaryPhotos(row)) {
    const value = raw[file.drive_file_id];
    if (typeof value === 'string' && value.trim()) out[file.drive_file_id] = value;
  }
  return out;
}
export function cleanComment(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if ([...text].length > DIARY_COMMENT_MAX) throw new Error(`사진 코멘트는 ${DIARY_COMMENT_MAX}자까지 쓸 수 있어요.`);
  return text;
}
// A comments map reduced to the given photos, cleaned, empty ones dropped.
export function cleanComments(comments, photos) {
  const out = {};
  for (const file of photos) {
    const text = cleanComment(comments?.[file.drive_file_id]);
    if (text) out[file.drive_file_id] = text;
  }
  return out;
}
const sameComments = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(key => a[key] === b[key]); };
// Other metadata keys stay as they are; photo_comments is removed when no comment is left.
function withComments(metadata, comments) {
  const next = {...(metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {})};
  if (Object.keys(comments).length) next.photo_comments = comments; else delete next.photo_comments;
  return next;
}
// strict(요청 3665 ②): 읽은 그대로일 때만 쓴다(그사이 뒤에서 글 안 사진 자리를 채운 저장이 metadata를 바꿨으면 note_changed — 부른 쪽이 다시 읽어 시도).
export async function saveDiaryComments(row, comments, rt = window.KPTURuntime, {strict = false} = {}) {
  const next = cleanComments(comments, diaryPhotos(row));
  const have = photoComments(row);
  if (sameComments(next, have) && (Object.keys(next).length || !row?.metadata?.photo_comments)) return row;
  const rows = await patch(row, {metadata:withComments(row.metadata, next)}, rt, {strict});
  if (strict && Array.isArray(rows) && !rows.length) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return one(rows);
}
// DIARY-넣은사진원본: 사진 화면에서 일기에 넣은 원드라이브·폰 사진의 원본 식별값을 행의 metadata.photo_origins에 더한다(기존 metadata 칸, 서버 저장).
// added = {<방금 붙은 첨부의 drive_file_id>: 'onedrive:<id>' | 'phone:<key>'}. 읽은 그대로일 때만 쓰고(updated_at), 그사이 바뀌었으면 다시 읽어 한 번 더 시도한다.
// 실패해도 사진은 이미 일기에 들어가 있으므로 던지지 않는다(원본 칸 표시만 빠짐). 돌려주는 값: 저장된 행 또는 원래 행.
export async function saveDiaryOrigins(row, added, rt = window.KPTURuntime) {
  if (!row || !added || !Object.keys(added).length) return row;
  const body = (from, list) => { const own = {}; for (const [id, value] of Object.entries(added)) if (list.has(id)) own[id] = value; return Object.keys(own).length ? {metadata:withOrigins(from.metadata, own)} : null; };
  let current = row;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const next = body(current, new Set(diaryPhotos(current).map(file => file.drive_file_id)));
      if (!next) return current;
      const rows = await patch(current, next, rt, {strict:true});
      if (Array.isArray(rows) && rows.length === 1) return rows[0];
      current = await readDiaryDay(current.journal_day, rt) || current;
    } catch { return current; }
  }
  return current;
}
export const todayKey = () => seoulDateKey(new Date());
function checkDay(day) {
  if (typeof day !== 'string' || !dayKey.test(day) || seoulDateKey(day) !== day) throw new Error('날짜를 확인해 주세요.');
  return day;
}
export function validateDiaryText(text) {
  if (typeof text !== 'string') throw new Error('글을 확인해 주세요.');
  // PostgreSQL length(text) counts Unicode characters, not UTF-16 code units.
  if ([...text].length > DIARY_TEXT_MAX) throw new Error('하루 기록 글은 20,000자까지 쓸 수 있어요.');
  return text;
}
const one = rows => {
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('저장 결과를 확인할 수 없어요. 접근 권한을 확인해 주세요.');
  return rows[0];
};
const base = rt => `/rest/v1/app_notes?workspace_id=eq.${encode(workspace(rt))}&kind=eq.diary`;

// month is zero-based. Only that month's days: the calendar leaves other days empty.
export async function readDiaryMonth(year, month, rt = window.KPTURuntime) {
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const last = seoulDateKey(new Date(Date.UTC(year, month + 1, 0, 3)));
  return rt.api(`${base(rt)}&journal_day=gte.${first}&journal_day=lte.${last}&select=${FIELDS}&order=journal_day.asc&limit=40`);
}
// JOURNAL-일기목록: every diary for the [목록] view, newest first (doc is left out: the list shows letters only). One read of up to
// DIARY_LIST_MAX rows; truncated tells the screen that older ones were not read.
export const DIARY_LIST_MAX = 1000;
export async function readDiaryList(rt = window.KPTURuntime, {max = DIARY_LIST_MAX} = {}) {
  const rows = await rt.api(`${base(rt)}&select=id,journal_day,raw_text,attachments,metadata,updated_at&order=journal_day.desc&limit=${max + 1}`);
  const list = Array.isArray(rows) ? rows : [];
  return {rows:list.slice(0, max), truncated:list.length > max};
}
// JOURNAL-일기목록: 📌 고정·★ 별표 = metadata.pinned_at·metadata.starred_at (diary-list-model.mjs withMark). Like the note pin, marking is
// not an edit: updated_at is not touched. The row is read again and the PATCH applies only while updated_at and both marks are still
// what was read, so a change made elsewhere (text, photos, comments, the other mark) is never overwritten; then note_changed.
const markGuard = (key, value) => typeof value === 'string' ? `&metadata->>${key}=eq.${encode(value)}` : `&metadata->>${key}=is.null`;
export async function setDiaryMark(row, key, on, rt = window.KPTURuntime, now = new Date()) {
  const where = `${base(rt)}&id=eq.${encode(row.id)}`;
  const rows = await rt.api(`${where}&select=id,journal_day,metadata,updated_at`, {singleFlight:false});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('하루 기록을 찾지 못했어요.');
  const fresh = rows[0], old = fresh.metadata && typeof fresh.metadata === 'object' && !Array.isArray(fresh.metadata) ? fresh.metadata : {};
  const metadata = withMark(old, key, on, now);
  const guard = `&updated_at=eq.${encode(fresh.updated_at)}${markGuard('pinned_at', old.pinned_at)}${markGuard('starred_at', old.starred_at)}`;
  const saved = await rt.api(`${where}${guard}&select=id,journal_day,metadata,updated_at`, {method:'PATCH', prefer:'return=representation', body:{metadata}});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 눌러 주세요.'), {code:'note_changed'});
  return saved[0];
}
// DIARY-대표사진: value = 'od:…'·'file:…', ''이면 뺀다. 📌·★처럼 고침으로 세지 않아 updated_at은 그대로다. 다시 읽은 그대로일 때만 쓴다(그사이 바뀌었으면 한 번 더 읽어 다시).
// 그날 기록이 없으면 그 값을 든 기록을 만든다(글 자리는 HOLD_TEXT). 뺄 때 대표 사진만 든 기록이면 지우고 null을 돌려준다.
export async function setDiaryCover(row, day, value, rt = window.KPTURuntime) {
  if (value && !coverPick({metadata:{cover_photo:value}})) throw new Error('대표 사진을 확인해 주세요.');
  for (let turn = 0; ; turn++) {
    const where = row?.id ? `id=eq.${encode(row.id)}` : `journal_day=eq.${checkDay(day)}`;
    const found = await rt.api(`${base(rt)}&${where}&select=${FIELDS}&limit=1`, {singleFlight:false});
    const fresh = Array.isArray(found) ? found[0] : null;
    if (!fresh) {
      if (row?.id) throw new Error('하루 기록을 찾지 못했어요.');
      if (!value) return null;
      try { return await createDiary({day, metadata:{cover_photo:value}}, rt); }
      catch (error) { if (error?.code !== 'diary_exists' || turn) throw error; continue; }
    }
    const old = fresh.metadata && typeof fresh.metadata === 'object' && !Array.isArray(fresh.metadata) ? fresh.metadata : {};
    const metadata = {...old}; if (value) metadata.cover_photo = value; else delete metadata.cover_photo;
    const guard = `${base(rt)}&id=eq.${encode(fresh.id)}&updated_at=eq.${encode(fresh.updated_at)}${markGuard('pinned_at', old.pinned_at)}${markGuard('starred_at', old.starred_at)}${markGuard('cover_photo', old.cover_photo)}`;
    const only = !value && !!old.cover_photo && !Object.keys(metadata).length && fresh.raw_text === HOLD_TEXT && !fresh.doc && !fresh.attachments?.length;
    const saved = only ? await rt.api(`${guard}&attachments=eq.%5B%5D`, {method:'DELETE', prefer:'return=representation'})
      : await rt.api(`${guard}&select=${FIELDS}`, {method:'PATCH', prefer:'return=representation', body:{metadata}});
    if (Array.isArray(saved) && saved.length === 1) return only ? null : saved[0];
    if (turn) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 눌러 주세요.'), {code:'note_changed'});
  }
}
export async function readDiaryDay(day, rt = window.KPTURuntime) {
  const rows = await rt.api(`${base(rt)}&journal_day=eq.${checkDay(day)}&select=${FIELDS}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}
// DIARY-날짜바꾸기(요청 5190): 하루 기록은 날짜가 바뀔 수 있어, 이미 있는 기록을 다시 읽을 때는 날짜가 아니라 번호로 읽는다.
export async function readDiaryById(id, rt = window.KPTURuntime) {
  const rows = await rt.api(`${base(rt)}&id=eq.${encode(id)}&select=${FIELDS}&limit=1`, {singleFlight:false});
  return Array.isArray(rows) ? rows[0] || null : null;
}
// 돌아보기 크게 보기 별표: 사진이 붙은 하루 기록 행(가져온 원본·날 확인용).
export async function readDiaryRowsById(ids, rt = window.KPTURuntime) {
  const rows = await rt.api(`${base(rt)}&id=in.(${ids.map(encodeURIComponent).join(',')})&select=id,journal_day,attachments,metadata`);
  return Array.isArray(rows) ? rows : [];
}
// S67-69 홈 '오늘 사진': 그날 하루 기록에 넣은 사진 정보만 읽는다 — 글(raw_text·doc)·제목·사진 코멘트는 읽지 않는다. 하루 기록이 잠겨 있어도
// 사진 잠금만 따르는 홈 사진 칸이 쓴다(2026-11-21 08:32 명진). 같은 소유자 RLS 표(app_notes)·같은 열쇠. metadata는 body_photos(글 안 사진 표)만
// 골라 읽어 diaryPhotos()가 글 안 사진을 빼게 한다. 돌려주는 행은 사진 그리기(photoElement: row.id)에만 쓴다.
export const DIARY_PHOTO_FIELDS = 'id,journal_day,attachments,body_photos:metadata->body_photos';
export async function readDiaryDayPhotos(day, rt = window.KPTURuntime) {
  const rows = await rt.api(`${base(rt)}&journal_day=eq.${checkDay(day)}&select=${DIARY_PHOTO_FIELDS}&limit=1`);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  return {id:row.id, journal_day:row.journal_day, attachments:Array.isArray(row.attachments) ? row.attachments : [],
    metadata:Array.isArray(row.body_photos) ? {body_photos:row.body_photos} : {}};
}
// The same day twice is refused by app_notes_journal_day_unique (409); the screen then opens that day to edit.
export async function createDiary({day, text = '', doc = null, metadata = null}, rt = window.KPTURuntime) {
  validateDiaryText(text);
  const form = diaryDocToStore(doc, text);
  const bad = diaryDocError(form); if (bad) throw new Error(bad);
  const workspace_id = workspace(rt);
  try {
    return one(await rt.api('/rest/v1/app_notes', {method:'POST', prefer:'return=representation', body:{workspace_id, kind:'diary', journal_day:checkDay(day), raw_text:text.trim() ? text : HOLD_TEXT, ...(form ? {doc:form} : {}), ...(metadata ? {metadata} : {}), ai_export_allowed:true}}));
  } catch (error) {
    if (error?.status === 409) throw Object.assign(new Error('이 날 하루 기록이 이미 있어요. 수정으로 열게요.'), {code:'diary_exists'});
    throw error;
  }
}
function patch(row, body, rt, {strict = false} = {}) {
  const guard = strict ? `&updated_at=eq.${encode(row.updated_at)}` : '';
  return rt.api(`${base(rt)}&id=eq.${encode(row.id)}${guard}`, {method:'PATCH', prefer:'return=representation', body:{...body, updated_at:new Date().toISOString()}});
}
// doc: the new editor's saved form written with the letters in one PATCH (null = no form). Without the doc option this is a letters-only
// write, so a row that carries a form drops it with the same write (the form must never differ from its letters).
// strict: the write applies only while the row is still the version given (updated_at); a diary changed on another device is refused (note_changed).
// day: 날짜도 함께 바꾼다(글과 같은 한 번의 저장 — 글만 또는 날짜만 바뀌는 순간이 없다). 그 날에 이미 있으면 아무것도 바뀌지 않는다(diary_exists).
export async function saveDiaryText(row, text, rt = window.KPTURuntime, {doc, strict = false, day = row.journal_day} = {}) {
  validateDiaryText(text);
  if (!text.trim() && !row.attachments?.length) throw new Error('사진이나 글을 넣어 주세요.');
  const body = {raw_text:text.trim() ? text : ''};
  let form = null;
  if (doc !== undefined) { form = diaryDocToStore(doc, text); const bad = diaryDocError(form); if (bad) throw new Error(bad); body.doc = form; }
  else if (row.doc) body.doc = null;
  // S67-20: the text photos are written with the text (same PATCH), so the day's photos never count them.
  if (doc !== undefined || row.doc) { const metadata = withBody(row.metadata, form, row.attachments); if (!sameList(metadata.body_photos, row.metadata?.body_photos)) body.metadata = metadata; }
  if (day !== row.journal_day) body.journal_day = checkDay(day);
  const rows = await patch(row, body, rt, {strict}).catch(dayTaken);
  if (strict && Array.isArray(rows) && !rows.length) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'});
  return one(rows);
}
// The photo leaves this day (saved first). Its Drive original is then sent to the Drive trash by pruneDiaryPhotos below.
export function removeDiaryPhoto(row, fileId, rt = window.KPTURuntime) { return removeDiaryPhotos(row, [fileId], rt); }
// DIARY-사진바로올리기(S52-21): several photos out of the day in one write (the photos picked and already sent, then taken out with ✕
// before [저장], or the ones sent in an editor closed without saving). Same rules as one photo: their comments go in the same write.
export async function removeDiaryPhotos(row, fileIds, rt = window.KPTURuntime) {
  const gone = new Set(fileIds);
  const attachments = (row.attachments || []).filter(file => !gone.has(file.drive_file_id));
  if (attachments.length === (row.attachments || []).length) throw new Error('이미 빠진 사진이에요.');
  if (!attachments.length && !diaryText(row)) throw Object.assign(new Error('글 없이 사진 한 장만 있는 하루 기록이라 이 사진은 뺄 수 없어요. 하루 기록을 삭제하려면 [하루 기록 삭제]를 눌러 주세요.'), {code:'last_photo'});
  // The comment of the removed photo goes in the same write, so no orphan comment stays behind.
  const body = {attachments};
  let metadata = row.metadata;
  if (row.metadata?.photo_comments !== undefined) { const rest = {...photoComments(row)}; for (const id of gone) delete rest[id]; metadata = withComments(metadata, rest); }
  // DIARY-넣은사진원본: 빠진 사진의 원본 식별값도 같은 저장에서 뺀다.
  // S67-20: a text photo taken out of the row leaves body_photos in the same write.
  if (Array.isArray(row.metadata?.body_photos)) { const rest = row.metadata.body_photos.filter(id => !gone.has(id)); metadata = {...metadata}; if (rest.length) metadata.body_photos = rest; else delete metadata.body_photos; }
  if (row.metadata?.photo_origins !== undefined) { const rest = {...(metadata?.photo_origins || {})}; for (const id of gone) delete rest[id]; metadata = {...metadata}; if (Object.keys(rest).length) metadata.photo_origins = rest; else delete metadata.photo_origins; }
  if (metadata !== row.metadata) body.metadata = metadata;
  const rows = await patch(row, body, rt, {strict:true});
  if (Array.isArray(rows) && !rows.length) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 불러온 뒤 확인해 주세요.'), {code:'note_changed'});
  return one(rows);
}
// The day's unique key refuses a day that already has a diary (409): nothing was written.
function dayTaken(error) {
  if (error?.status === 409) throw Object.assign(new Error('그 날은 이미 하루 기록이 있어 날짜를 바꾸지 않았어요.'), {code:'diary_exists'});
  throw error;
}
// DIARY-사진바로올리기: a diary made in this editor only to hold the photos sent right away (no text saved yet) follows the date chosen
// afterwards; a saved diary moves the same way (요청 5190). Only journal_day is written: text, form, photos, comments, 📌·★ and links stay on the row.
export async function moveDiaryDay(row, day, rt = window.KPTURuntime) {
  const rows = await patch(row, {journal_day:checkDay(day)}, rt, {strict:true}).catch(dayTaken);
  if (Array.isArray(rows) && !rows.length) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 불러온 뒤 확인해 주세요.'), {code:'note_changed'});
  return one(rows);
}
// [되돌리기]: to로 옮긴 기록을 from으로. 그사이 글·사진이 바뀐 것은 그대로 두고 날짜만 되돌린다(뒤에서 올라간 사진으로 판만 바뀌면 다시 읽어 한다).
// 그사이 다른 곳에서 날짜를 또 바꿨거나 없앴으면 null(되돌리지 않음).
export async function returnDiaryDay(id, {from, to}, rt = window.KPTURuntime) {
  for (let turn = 0; ; turn++) {
    const fresh = await readDiaryById(id, rt);
    if (!fresh || fresh.journal_day !== to) return null;
    try { return await moveDiaryDay(fresh, from, rt); } catch (error) { if (error?.code !== 'note_changed' || turn >= 2) throw error; }
  }
}
// JOURNAL-일기사진정리: after a photo was taken out of the day, ask basket-files to send its Drive original to the Drive trash
// (30 days, never a permanent delete). The server trashes a file only when no other note or document still lists it. Best effort:
// it never throws; null means "not done" (offline, server not updated, error) and the file stays for the later cleanup list.
// Returns {trashed, kept, failed, unknown} counts of the files asked about.
export async function pruneDiaryPhotos(fileIds, {rt = window.KPTURuntime, fetcher = globalThis.fetch} = {}) {
  const ids = [...new Set(fileIds)].filter(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,255}$/.test(id));
  if (!ids.length || ids.length > 20) return null;
  try {
    if (!(await rt.session.ensure())) return null;
    const token = rt.session.read()?.access_token;
    if (!token) return null;
    const response = await fetcher(`${rt.config.url}/functions/v1/basket-files?action=photo-prune`, {method:'POST', cache:'no-store',
      headers:{apikey:rt.config.key, Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify({action:'photo-prune', file_ids:ids})});
    const data = await response.json();
    if (!response.ok || data?.ok !== true || data.action !== 'photo-prune') return null;
    const count = key => Number.isInteger(data[key]) ? data[key] : 0;
    return {trashed:count('trashed'), kept:count('kept'), failed:count('failed'), unknown:count('unknown')};
  } catch { return null; }
}
// A row created only to hold photos that all failed is removed again (no attachment, plain owner-RLS delete).
export async function dropEmptyDiary(row, rt = window.KPTURuntime) {
  await rt.api(`${base(rt)}&id=eq.${encode(row.id)}&attachments=eq.%5B%5D`, {method:'DELETE', prefer:'return=representation'});
}

// J3: shrink to a DIARY_PHOTO_EDGE (1280px) long edge JPEG on the phone before upload. A JPEG already within the edge is sent as is.
// redraw: always draw again, even a small JPEG (share photos: the new JPEG carries no EXIF, so no location goes out).
export async function shrinkPhoto(file, {edge = DIARY_PHOTO_EDGE, quality = DIARY_PHOTO_QUALITY, redraw = false} = {}) {
  const name0 = file?.name;
  if (!file?.size) throw new Error('빈 파일은 올릴 수 없어요.');
  file = await asPicture(file);
  if (!file) throw new Error(`${name0 || '이 파일'}은 사진이 아니에요.`);
  let bitmap;
  try { bitmap = await createImageBitmap(file, {imageOrientation:'from-image'}); }
  catch { throw new Error(`${file.name || '이 사진'}은 이 기기에서 열 수 없는 형식이에요. JPEG·PNG로 바꿔 올려 주세요.`); }
  try {
    const long = Math.max(bitmap.width, bitmap.height), scale = Math.min(1, edge / long);
    if (scale === 1 && file.type === 'image/jpeg' && !redraw) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d'); ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ds-photo-paper').trim() || 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob?.size) throw new Error('사진을 줄이지 못했어요. 다른 사진으로 다시 선택해 주세요.');
    const name = (String(file.name || 'photo').replace(/\.[^./]{1,8}$/, '') || 'photo').slice(0, 200) + '.jpg';
    return new File([blob], name, {type:'image/jpeg', lastModified:file.lastModified || Date.now()});
  } finally { bitmap.close?.(); }
}
const uploadText = error => {
  if (error?.status === 401) return '로그인이 필요해요. 다시 로그인한 뒤 올려 주세요.';
  if (error?.code === 'too_many_attachments') return '하루 기록 사진은 20장까지예요.';
  if (error?.code === 'note_changed') return '하루 기록이 그사이 바뀌었어요. 다시 불러온 뒤 확인해 주세요.';
  if (error?.code === 'upload_not_sent' || error?.code === 'upload_timeout_sending') return '연결이 끊겨 다 보내지 못했어요. 연결을 확인해 주세요.';
  if (error?.code === 'note_save_result_unknown' || !error?.status || error.status >= 500) return '저장 결과를 확인하지 못했어요. 하루 기록을 다시 불러와 확인해 주세요.';
  return '사진을 올리지 못했어요. Drive 연결 상태를 확인해 주세요.';
};
// One photo onto the day's row. photo: the shrunk photo (or a promise of it — the next photos are shrunk while one is being sent).
// source: the picked photo (the upload display's key). job: a display made before (S52-21: shown from the moment its turn starts,
// shrinking included). Returns the row's attachments after the save and the new one.
// basket-files saves a note's attachments compare-and-swap; since 요청 3669 it re-reads and appends again when another upload of the
// same note saved first, and answers `added` (this request's file ids). The new one is taken from `added` (several at once stay right),
// and only an old answer without it falls back to comparing the lists.
// ownEnd(MEALFIX4): 부른 곳이 끝·실패를 스스로 알린다 — 하단 한 줄에 'n개 올림'을 더하지 않는다(올리는 중 표시는 그대로). 원인: job 없이 부르면 basket-files 올리기가 끝 알림 개수(dock.done)를 올렸다.
// taken: 부른 곳이 이미 정한 찍은 때(ISO 또는 null = 모름, 식물 사진 — photo-taken-model.mjs photoTaken). 안 주면 여기서 원본을 읽는다.
export async function uploadDiaryPhoto(row, photo, {rt = window.KPTURuntime, isCurrent = () => true, source = null, job = null, request = uploadBasketFile, ownEnd = false, taken = undefined} = {}) {
  const file = await photo;
  if (ownEnd && !job) job = trackUpload({file: source || file, name: (source || file)?.name, size: file?.size, ownEnd: true});
  const fd = new FormData(); fd.append('file', file); fd.append('note_id', row.id);
  // TODAYPHOTO(요청 4377): 원본의 찍은 때(EXIF·파일 시각, 모르면 안 보냄)를 첨부 칸 taken_at으로 남긴다 — 홈 '오늘 사진'이 옛 사진을 빼는 근거.
  if (taken === undefined) taken = await import('./photo-taken-model.mjs').then(m => m.fileTakenAt(source || file)).catch(() => null);
  if (taken) fd.append('taken_at', taken);
  const result = await request(fd, file, rt, null, isCurrent, {source: source || file, job});
  if (!result?.ok || result.note_id !== row.id || !Array.isArray(result.attachments)) throw Object.assign(new Error(), {code:'note_save_result_unknown'});
  const mine = Array.isArray(result.added) ? result.added.find(id => typeof id === 'string' && id) : '';
  if (mine) return {attachments:result.attachments, added:result.attachments.find(item => item?.drive_file_id === mine) || null};
  const had = new Set((row.attachments || []).map(item => item.drive_file_id));
  return {attachments:result.attachments, added:result.attachments.find(item => !had.has(item.drive_file_id)) || null};
}
export const diaryUploadText = error => error instanceof Error && error.message && !error.code && !error.status ? error.message : uploadText(error);
// Photos onto the day's row (note → diary send). A failure stops the rest; photos already up stay on the row.
// UI-올리기진행표시: 사진마다 올리는 중 표시(upload-progress.js)가 고른 사진(file)을 열쇠로 막대 + %를 그린다(보내는 것은 줄인 사진).
// ✕로 취소한 사진은 건너뛰고 다음 사진을 이어서 올린다. uploaded = 올라간 사진의 고른 순서 번호(댓글을 그 사진에 붙이는 데 씀).
// PHOTOSPEED(요청 4379 ③): parallel(1~3, 기본 1 = 예전처럼 한 장씩) 장을 함께 보낸다(서버가 같은 노트 동시 저장을 다시 붙여 받는다, 요청 3669).
// 결과(uploaded·addedIds)는 늘 고른 순서 번호로 돌려준다. 함께 보내면 하루 기록 안 첨부 차례는 끝난 차례가 된다(부르는 곳이 정한다).
// onAdded(고른 순서 번호, 첨부 파일 id, 하루 기록 행 id): 한 장이 올라갈 때마다(사진 칸을 한 장씩 채우는 데 씀).
export const DIARY_PARALLEL_MAX = 3;
export async function uploadDiaryPhotos(row, files, {rt = window.KPTURuntime, isCurrent = () => true, onProgress = () => {}, shrink = shrinkPhoto, request = uploadBasketFile, ownEnd = false, parallel = 1, onAdded = () => {}} = {}) {
  let attachments = row.attachments || [], done = 0, next = 0, stop = null;
  const uploaded = [], addedIds = {};
  if (attachments.length + files.length > DIARY_MAX_PHOTOS) throw new Error(`하루 기록 사진은 ${DIARY_MAX_PHOTOS}장까지예요.`);
  const lanes = Math.max(1, Math.min(DIARY_PARALLEL_MAX, Number.isInteger(parallel) ? parallel : 1, files.length || 1));
  const lane = async () => {
    while (!stop && next < files.length && isCurrent()) {
      const index = next++, file = files[index];
      onProgress({done, total:files.length, attachments});
      try {
        const sent = await uploadDiaryPhoto({...row, attachments}, shrink(file), {rt, isCurrent, source:file, request, ownEnd});
        if (lanes === 1 || sent.attachments.length >= attachments.length) attachments = sent.attachments; // 함께 보내면 늦게 온 답이 더 짧은 목록일 수 있다
        done++; uploaded.push(index);
        if (sent.added) { addedIds[index] = sent.added.drive_file_id; try { onAdded(index, sent.added.drive_file_id, row.id); } catch { /* 알림 쪽 실패가 올리기를 막지 않게 */ } }
      } catch (error) {
        if (error?.code === 'upload_cancelled') continue;
        if (!stop || index < stop.index) stop = {index, failed:file.name || `${index + 1}번째 사진`, message:diaryUploadText(error)};
      }
    }
  };
  await Promise.all(Array.from({length:lanes}, lane));
  uploaded.sort((a, b) => a - b);
  if (stop) return {done, attachments, uploaded, addedIds, failed:stop.failed, message:stop.message};
  onProgress({done, total:files.length, attachments});
  return {done, attachments, uploaded, addedIds};
}

// Owner-only reduced photo from basket-files (PR 1). Kept as object URLs in memory for this sign-in only.
// UI-PC일기 ①: kptu:session-changed also fires when the same owner's sign-in is only refreshed (new token, runtime
// write()). Revoking then broke every photo already on screen (object URL gone, img fails), so the cache is dropped only
// when the signed-in owner really changes or signs out; diaryPhotoUrl's owner-scope check still guards each read.
const PHOTO_WAIT_MS = 60000;
const photoCache = new Map();
// PHOTO-크게보기빨리: 이미 다 받은 그림 주소(같은 키). 크게 보기가 큰 그림을 받는 동안 작은 그림을 바로 띄울 때 쓴다(요청 없음).
const photoReady = new Map();
// 화면이 못 그린 그림의 키: 다음 읽기는 브라우저가 들고 있던 것을 쓰지 않고 새로 받는다.
const rereads = new Set();
// ver(옷장 시트 그림, 요청 4857번) = 원본 내용의 지문. 드라이브에서 같은 파일의 내용이 바뀌면 지문이 달라져 다른 그림으로 다룬다(옛 그림 주소·브라우저가 들고 있던 것을 쓰지 않음).
const photoKey = (noteId, fileId, size, ver = '') => `${noteId}:${fileId}:${size}${ver ? `:${ver}` : ''}`;
export const readyDiaryPhotoUrl = (noteId, fileId, size = 'small', ver = '') => photoReady.get(photoKey(noteId, fileId, size, ver)) || '';
// 서버가 '그 지문의 내용'이라고 확인해 주지 못한 그림(아주 큰 파일, 그사이 또 바뀐 파일). 사본으로 남기지 않고, 화면이 다음에 확인할 때 잊고 다시 받는다.
const loosePhotos = new Set();
export const isLoosePhoto = (noteId, fileId, size, ver = '') => loosePhotos.has(photoKey(noteId, fileId, size, ver));
export function dropLoosePhotos() { for (const key of loosePhotos) { photoCache.delete(key); photoReady.delete(key); } loosePhotos.clear(); } // 화면에 떠 있는 그림 주소는 새 그림이 올 때까지 살려 둔다
let cacheScope = '';
let cacheSessionOwner = globalThis.window?.KPTURuntime?.session?.read?.()?.user?.id || '';
export function photoSessionChanged(session) {
  const next = session?.user?.id || '';
  if (next && next === cacheSessionOwner) return false;
  cacheSessionOwner = next; clearPhotoCache(); // 이 기기의 사본(photo-thumbs.js)은 loader-v2.js가 화면을 넘기기 전에 지운다
  return true;
}
globalThis.window?.addEventListener?.('kptu:session-changed', event => { photoSessionChanged(event?.detail?.session || null); });
export function clearPhotoCache() { for (const flight of photoCache.values()) flight.then(url => URL.revokeObjectURL(url), () => {}); photoCache.clear(); photoReady.clear(); loosePhotos.clear(); rereads.clear(); }
// The browser could not draw this cached photo (revoked or undecodable): forget it so the next read fetches again.
// Only the cached copy that failed is dropped (another photo element may already have read a fresh one).
export function forgetDiaryPhoto(noteId, fileId, size, failedUrl, ver = '') {
  const key = photoKey(noteId, fileId, size, ver), flight = photoCache.get(key);
  if (!flight) return Promise.resolve();
  return flight.then(url => { if (url === failedUrl && photoCache.get(key) === flight) { rereads.add(key); photoCache.delete(key); photoReady.delete(key); URL.revokeObjectURL(url); } }, () => {});
}
// via(옷장 시트, 요청 4756): 'pic'·'photo'·'wear'(입은 그림)·'body'(기준 몸)·'plain-pic'·'plain-wear'(기본 무지티)면 노트 첨부가 아니라 옷 노트에 적힌 시트 그림·사진이다 — 그 권한을 따로 보는 서버 함수 wardrobe-sheet에서 받는다.
export function diaryPhotoUrl(noteId, fileId, size = 'small', {rt = window.KPTURuntime, fetcher = globalThis.fetch, via = '', keep = false, ver = ''} = {}) {
  const scope = ownerScope(rt);
  if (scope !== cacheScope) { clearPhotoCache(); cacheScope = scope; }
  const key = photoKey(noteId, fileId, size, ver);
  if (photoCache.has(key)) return photoCache.get(key);
  // 동시에 몇 장까지만(photo-queue.mjs): 사진이 많은 화면이 서버를 한꺼번에 붙잡아 다른 읽기를 밀지 않게. 답 없는 요청은 PHOTO_WAIT_MS에 자리를 놓는다.
  const art = !!via && via !== 'photo', fresh = !!via && !ver; // 지문을 모르는 시트 그림은 브라우저가 들고 있던 옛 그림을 쓰지 않는다(지문이 있으면 주소가 달라 섞이지 않음)
  const kept = size === 'small' && (!!via || keep); // keep: 늘 같은 목록 대표 사진(식물 카드)도 작은 사본을 남겨 한 번에 읽는다. 첨부 사진은 내용이 바뀌지 않는다
  const again = rereads.delete(key), mark = thumbVer(via, ver); // mark: 사본의 판(지문을 모르는 시트 그림은 이 기기에 두지 않음)
  let loose = false;
  const receive = () => inPhotoLane(async () => {
    if (!(await rt.session.ensure())) throw new Error('session');
    const token = rt.session.read()?.access_token;
    if (!token) throw new Error('session');
    const query = new URLSearchParams({...(via ? {action:'picture', which:via} : {action:'photo'}), note_id:noteId, file_id:fileId, size, ...(via ? {exact:'1'} : {}), ...(ver ? {v:ver} : {})}); // exact: 구글이 줄여 둔 그림은 방금 바뀐 파일이면 옛 그림일 수 있어 원본에서 받는다
    // 첨부의 작은 그림은 내용이 바뀌지 않는다(바꾸면 파일 id가 바뀜): 한 번 받았으면 브라우저 HTTP 캐시 것을 쓰고 서버에 다시 달라고 하지 않는다(요청 4954).
    // 서버의 주인 확인은 처음 받을 때 거친다. 지운 사진·다른 사람의 사진은 목록에 없어 부르지 않는다.
    const cache = fresh || again ? 'reload' : !via && size === 'small' ? 'force-cache' : '';
    const response = await fetcher(`${rt.config.url}/functions/v1/${via ? 'wardrobe-sheet' : 'basket-files'}?${query}`, {headers:{apikey:rt.config.key, Authorization:'Bearer ' + token}, signal:AbortSignal.timeout(PHOTO_WAIT_MS), ...(cache ? {cache} : {})});
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !/^image\//.test(type)) throw new Error('photo');
    loose = !!via && response.headers.get('X-Photo-Exact') === '0'; // 머리글이 없으면 예전 서버 함수
    const blob = await response.blob();
    return art ? await cutoutPicBlob(blob) : blob; // 시트 그림은 옷만 남겨 붙인다(별 표시 제거, 깜박임 없이 한 번에)
  }, {front: size === 'large'});
  // 시트 그림의 작은 것: 저장해 둔 작은 사본 먼저, 없으면 원본을 한 번 받아 줄여 쓰고 사본을 남긴다(photo-thumbs.js).
  const flight = (async () => {
    if (!kept) return receive();
    const had = await findThumb(fileId, rt, {ver: mark, again}); if (had) return had;
    const whole = await receive(), small = await makeThumb(whole, thumbEdge(via));
    if (small && !loose && scope === ownerScope(rt)) void saveThumb(fileId, small, rt, undefined, {ver: mark}).catch(() => {}); // 못 남겨도 그림은 보인다(다음에 다시 만든다)
    return small || whole;
  })().then(blob => { if (loose && photoCache.get(key) === flight) loosePhotos.add(key); return URL.createObjectURL(blob); });
  photoCache.set(key, flight);
  flight.then(url => { if (photoCache.get(key) === flight) photoReady.set(key, url); }, () => { if (photoCache.get(key) === flight) photoCache.delete(key); });
  return flight;
}
// One photo element (shared img-slot.js rule, PHOTO-못받은사진): light gray while loading, the reduced image once drawn, and a small ↻
// when the photo view cannot answer (tap = that photo again). The day's large view (link:true) also keeps the "Drive에서 열기" link.
// keep: 목록의 대표 사진처럼 열 때마다 다시 보는 작은 그림은 작은 사본을 서버에 남긴다(photo-thumbs.js). 사진마다 남기지 않는다(DB 크기).
// file.ver: 시트 그림의 내용 지문. before: 새 그림이 올 때까지 보일 그림 주소(바뀐 그림이 깜박이지 않게 앞 그림을 남김).
// lazy: 화면 가까이 올 때 받는다(작은 그림은 늘, 큰 그림은 목록처럼 여러 장을 늘어놓는 곳만 부르는 쪽이 켠다).
// retry:false: 더 큰 누르기 칸의 바탕(달력 날짜 칸·하루 미리보기·목록 줄)이라 ↻는 표시만(img-slot.js passive).
export function photoElement(row, file, size, {label = '', rt = window.KPTURuntime, link = true, retry = true, via = '', lazy = size === 'small', keep = false, before = ''} = {}) {
  const ver = file.ver || '';
  const box = document.createElement('span');
  box.className = 'diary-photo'; box.dataset.diaryPhoto = file.drive_file_id;
  const img = document.createElement('img');
  img.alt = label || file.file_name || '하루 기록 사진'; img.decoding = 'async'; img.loading = 'lazy';
  box.append(img); box.dataset.state = 'loading'; slotBox(box);
  let anchor = null;
  // 큰 그림(크게 보기): 누른 때부터 시간을 재고, 이미 받아 둔 작은 그림이 있으면 받는 동안 먼저 띄운다(PHOTO-크게보기빨리).
  const big = size === 'large';
  if (before) slotPreview(box, before);
  if (big) { slotTiming(box); slotPreview(box, readyDiaryPhotoUrl(row.id, file.drive_file_id, 'small', ver)); }
  // 'shown' only after the browser really drew the image (load). An error (revoked URL, undecodable file) forgets the
  // cached copy and reads once more; a second failure shows the same ↻ as a failed photo view.
  const attempt = tries => diaryPhotoUrl(row.id, file.drive_file_id, size, {rt, via, keep, ver}).then(url => {
    if (big) slotTiming(box, 'url');
    img.onload = () => { img.onload = img.onerror = null; holdPhotoMaker(box, () => localImageBlob(url)); box.dataset.state = 'shown'; slotShown(box); };
    img.onerror = () => {
      img.onload = img.onerror = null; forgetPhotoBlob(box); img.removeAttribute('src');
      const forgotten = forgetDiaryPhoto(row.id, file.drive_file_id, size, url, ver);
      if (tries < 2) { box.dataset.state = 'retry'; forgotten.then(() => attempt(tries + 1)); } else fallback('img');
    };
    img.src = url;
  }, () => fallback('photo'));
  function again() { anchor?.remove(); anchor = null; box.dataset.state = 'loading'; slotLoading(box); attempt(1); }
  function fallback(why) {
    img.onload = img.onerror = null; img.removeAttribute('src'); box.dataset.state = 'link';
    slotFailed(box, again, why, {passive: !retry});
    const href = driveFileUrl(file.drive_file_id);
    if (!link || !href || anchor) return;
    anchor = document.createElement('a');
    anchor.href = href; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.className = 'diary-photo-link';
    anchor.textContent = 'Drive에서 열기'; anchor.setAttribute('aria-label', `${label || file.file_name || '사진'} Drive에서 열기`);
    box.append(anchor);
  }
  if (lazy) whenNear(box, () => attempt(1)); else attempt(1);
  return box;
}

// [달력] day list: that day's diary first photo, small, on top. Opening it goes to [일기] on that day.
let requestedDay = null;
export function requestDiaryDay(day) { requestedDay = {day, scope:ownerScope()}; }
export function takeRequestedDay(rt = window.KPTURuntime) { const value = requestedDay; requestedDay = null; return value && value.scope === ownerScope(rt) ? value.day : null; }
// HOME-하루채우기 ③ '이런 기록은 어때요?' [일기 쓰기]: 그날 일기 쓰기 창을 첫 줄(제안 한 줄)이 채워진 채로 연다. 저장하면 onSaved(제안 지우기)를 한 번 부른다.
let requestedWrite = null;
export function requestDiaryWrite(day, line, onSaved = null) { requestDiaryDay(day); requestedWrite = {day, line:String(line ?? '').slice(0, 200), onSaved, scope:ownerScope()}; }
// INPUT-쓰던글임시저장: 맡겨 둔 하루 기록을 그날 쓰기 창에 이어 쓰기(input-draft.js가 부름, 한 번만).
// 고치던 기록(target)이면 그사이 날짜가 바뀌었어도 그 기록의 지금 날짜로 연다(diaryDayOf) — 옛 날짜에 새 기록으로 되살아나지 않게.
export const diaryDayOf = async (id, day, rt = window.KPTURuntime) => (id && (await readDiaryById(id, rt))?.journal_day) || day;
export function requestDiaryResume(day, resume) { requestDiaryDay(day); requestedWrite = {day, line:'', onSaved:null, resume, scope:ownerScope()}; }
export function takeRequestedWrite(day, rt = window.KPTURuntime) { const value = requestedWrite; requestedWrite = null; return value && value.day === day && value.scope === ownerScope(rt) ? value : null; }
export async function diaryDayPreview(day, {rt = window.KPTURuntime} = {}) {
  const row = await readDiaryDay(day, rt);
  if (!row) return null;
  const photos = diaryPhotos(row), text = diaryText(row), cover = diaryCover(row);
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'diary-day-preview'; button.dataset.diaryPreview = day;
  button.setAttribute('aria-label', `이 날 하루 기록 보기${photos.length ? `, 사진 ${photos.length}장` : ''}`);
  if (cover) button.append(photoElement(row, cover.file, 'small', {label:'하루 기록 첫 사진', rt, link:false, retry:false}));
  const body = document.createElement('span'); body.className = 'diary-day-preview-text';
  const title = document.createElement('b'); title.textContent = '하루 기록';
  const line = document.createElement('span'); line.textContent = text ? [...text.replace(/\s+/g, ' ').trim()].slice(0, 60).join('') : `사진 ${photos.length}장`;
  body.append(title, line); button.append(body);
  return button;
}
