// ED③ 노트 화면 (설계 docs/design/unified-editor.md 11.4 순서 2): the note's body in the new editor. basket-notes.js keeps the list, menus,
// links and saves; this file is the part that knows the editor: the read view (ed-render), the edit field (ed-editor), the big window
// (ed-window), the photos in the text and the copies. Nothing here saves by itself.
//   - A note with doc reads and edits its saved form. A note without doc (written before) reads the old way (markdown-view or as written)
//     until it is edited; the edit field opens it converted in memory (note-doc.mjs noteStartDoc), and saving writes doc + the letters.
//   - Photos (사진·링크 넣기, the same [사진] as share pages): a photo is a file of this note's attachments, put in the text as drive:<file id>.
//     It goes up through the note's own basket-files upload (Drive "노트 첨부", owner only) and is shown through the owner-only photo view
//     (basket-files?action=photo) like the attachment cards. A photo of another note, or one taken off the attachments, shows as a place.
//   - Copies: a note with doc copies ed-text (toTelegram·toHangul); without, the old md-* conversions (note-preview.mjs).
import {renderDoc} from './ed-render.mjs';
import {fileHref} from './ed-schema.mjs';
import {calendarRoom} from './note-calendar-model.mjs';
import {toTelegram as docTelegram, toHangul} from './ed-text.mjs';
import {hasDoc, needsMarkdown, noteStartDoc, NOTE_PHOTOS_MAX} from './note-doc.mjs';
import {hasDrivePhotoLine} from './ed-markdown.mjs';
import {guardDateLines} from './markdown-render.mjs';
import {mdCheckLines} from './note-check-model.mjs';
import {diaryPhotoUrl, shrinkPhoto as diaryShrink} from './diary-data.js';
import {attachmentName} from './attachment-name.mjs';
import {slotLoading, slotImg, slotFailed} from './img-slot.js';
import {rememberPhoto, photoRoom} from './ed-photo-room.js';
import {openPhotoView, photoViewZoom} from './photo-view.js';
import {pinchOpens} from './photo-viewer-model.mjs';
import {imageLinkResult, imageLinkRequestFail} from './ed-image-link.mjs';

const STYLES = ['./ed-doc.css'];
function ensureStyles() {
  const have = new Set([...document.querySelectorAll('link[rel="stylesheet"]')].map(l => (l.getAttribute('href') || '').split('?')[0].split('/').at(-1)));
  for (const path of STYLES) {
    if (have.has(path.split('/').at(-1))) continue;
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = path; link.dataset.kptuViewStyle = '1'; document.head.append(link);
  }
}
// 본문 모양 파일이 다 붙으면(못 받아도) 풀린다 — 그리기 전에 기다리면 사진 자리·넣은 기록 칸의 크기가 처음부터 맞다.
export function docStyles() {
  ensureStyles();
  const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => (l.getAttribute('href') || '').split('?')[0].endsWith('ed-doc.css'));
  return !link || link.sheet ? Promise.resolve() : new Promise(done => { for (const type of ['load', 'error']) link.addEventListener(type, done, {once: true}); });
}
let mdFlight = null, mdLib = null;
const editorModule = () => import('./ed-editor.js');
async function markdownFor(note) {
  if (!needsMarkdown(note)) return null;
  mdFlight ||= editorModule().then(m => m.loadMarkdownIt()).catch(error => { mdFlight = null; throw error; });
  try { return (mdLib = await mdFlight); } catch { return null; }
}
// NRC1 노트 읽기 화면 체크: 그림이 있는 마크다운 노트(paintMarkdownPhotos)에서 체크 줄로 그려지는 줄 — 그릴 때와 같은 읽기(noteStartDoc)로 센다. 아직 불러오기 전이면 null.
export const markdownPhotoCheckLines = text => (mdLib ? mdCheckLines(mdLib, guardDateLines(String(text ?? '')).replace(/\r\n?/g, '\n'), 'ed') : null);
// The saved form the editor starts from (own doc, or the old letters converted in memory).
export async function startValue(note) { return noteStartDoc(note, await markdownFor(note)); }

// A shown photo that opens large when pressed: a button for touch, mouse and keyboard (Enter·Space), named for screen readers.
// PHOTO-글속사진확대(S73-13): 두 손가락을 사진 위에 대고 벌려도 크게 보기가 열리고, 손을 떼지 않은 채 그 손가락으로 이어 확대된다
// (열린 크게 보기의 공용 확대 손동작이 비율을 이어받음 — photo-view.js photoViewZoom). 한 손가락은 글 스크롤 그대로(막지 않음).
function zoomable(place, open, name) {
  if (place.dataset.edZoom) return;
  place.dataset.edZoom = '1'; place.tabIndex = 0; place.setAttribute('role', 'button'); place.setAttribute('aria-label', `${name} 크게 보기`);
  place.addEventListener('click', e => { e.preventDefault(); open(); });
  place.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  let d0 = 0, from = 0, live = null;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  place.addEventListener('touchstart', e => { if (e.touches.length === 2) { d0 = dist(e.touches); live = null; } else if (!live) d0 = 0; }, {passive: true});
  place.addEventListener('touchmove', e => {
    if (e.touches.length !== 2 || !d0) return;
    if (e.cancelable) e.preventDefault(); // 사진 위 두 손가락은 화면 확대가 아니라 이 사진 크게 보기
    const d = dist(e.touches);
    if (live) { live.follow(d / from); return; }
    if (!pinchOpens(d0, d) || !open()) return;
    from = d; live = photoViewZoom();
  }, {passive: false});
  const end = e => { if (e.touches.length >= 2) return; live?.release(); live = null; d0 = 0; };
  place.addEventListener('touchend', end, {passive: true}); place.addEventListener('touchcancel', end, {passive: true});
}
// The note's photos: drive:<id> of a file in this note's attachments, shown through the owner-only photo view.
const fileOf = (note, id) => (note?.attachments || []).find(f => f?.drive_file_id === id) || null;
// 표시는 공용 img-slot.js(PHOTO-못받은사진): 받는 동안 글자 없는 연한 회색 칸, 못 받으면 작은 ↻(누르면 그 사진만 다시).
// PHOTO-크게보기넘기기(S71-72): 본문에 놓인 사진(이 노트 첨부의 그림)을 본문 순서대로, 같은 사진은 한 번 — 크게 보기에서 서로 넘긴다.
function bodyPhotos(box, note) {
  const seen = new Set(), out = [];
  for (const place of box.querySelectorAll('[data-ed-drive]')) {
    const file = fileOf(note, place.dataset.edDrive);
    if (file && /^image\//.test(file.mime_type || '') && !seen.has(file.drive_file_id)) { seen.add(file.drive_file_id); out.push(file); }
  }
  return out;
}
// 글 읽기 화면(노트·잊지 말기·일기)의 본문 사진은 모두 여기서 공용 크게 보기(photo-view.js — 확대·넘기기·뒤로가기 닫기)로 연다.
// 같은 본문 사진끼리 넘긴다(bodyPhotos). 크게 보기는 본문과 같은 큰 판(1600px)을 쓴다(이미 받아 둔 것이라 바로 뜬다).
const openBody = (box, note, file, place, rt) => openPhotoView({row: note, file, files: bodyPhotos(box, note), trigger: place, rt});
// room: 처음 보는 사진도 흔한 크기로 자리를 먼저 잡는다(ed-photo-room.js guess). zoom: false = 보이기만(편집기 안에 넣은 기록 — 누르기는 편집기의 것).
export function fillPhotos(box, note, {rt = window.KPTURuntime, room: guess = false, zoom = true} = {}) {
  for (const place of box.querySelectorAll('[data-ed-drive]')) {
    const file = fileOf(note, place.dataset.edDrive);
    if (!file || !/^image\//.test(file.mime_type || '')) continue;
    const src = 'drive:' + file.drive_file_id;
    const fail = () => { place.querySelector('.ed-photo-room')?.remove(); place.classList.add('is-place'); slotFailed(place, load, 'photo'); };
    const load = () => {
      place.querySelector('.ed-photo-mark')?.remove();
      // --ed-ar: 본문에 저장된 사진 가로÷세로('전체 보이기'로 둔 사진만 있다).
      const room = photoRoom(src, {guess, ratio: Number(place.style.getPropertyValue('--ed-ar'))}); if (room) { place.prepend(room); place.classList.remove('is-place'); }
      slotLoading(place);
      diaryPhotoUrl(note.id, file.drive_file_id, 'large', {rt}).then(url => {
        if (!place.isConnected) return;
        const img = document.createElement('img');
        img.className = 'ed-photo-img'; img.alt = place.dataset.alt || attachmentName(file, '사진'); img.decoding = 'async';
        slotImg(place, img, url, {
          retry: () => { img.remove(); load(); },
          onFailed: () => { place.querySelector('.ed-photo-room')?.remove(); place.classList.add('is-place'); },
          onShown: () => {
            rememberPhoto(src, img);
            place.classList.remove('is-place'); place.removeAttribute('role'); place.removeAttribute('aria-label');
            const cap = place.querySelector(':scope > .ed-photo-cap'); place.replaceChildren(img); if (cap) place.append(cap);
            if (zoom) zoomable(place, () => openBody(box, note, file, place, rt), attachmentName(file, '사진'));
          },
        });
      }, () => { if (place.isConnected) fail(); });
    };
    load();
  }
}
// The read view of a note with doc. Returns true when it drew (false: the caller keeps the old view).
// NOTE-파일그림넣기 ② · S73-13: a shown photo in the text is pressed (or Enter/Space, or spread with two fingers) to see it large in the shared
// photo view (photo-view.js, the same one as the attachment cards) — fillPhotos does this for every reading screen.
// tasks: S69-97 — the note screen's Google task provider (noteTaskProvider). A check linked to a Google task reads Google's state
// (the source): the box is redrawn when Google says otherwise. Reading never writes the note; the next edit takes Google's state in.
// NTB2 하위 노트 블록: shape(doc) = 하위 노트 블록을 놓은 본문(노트 화면의 placeSubnotes), subnote(id) = 블록 제목(없으면 그 블록을 그리지 않음).
export function paintDoc(box, note, {rt, tasks = null, shape = null, subnote = null, embed = null, room = false} = {}) {
  if (!hasDoc(note)) return false;
  drawDoc(box, note, shape ? shape(note.doc) : note.doc, {rt, tasks, subnote, embed, room});
  return true;
}
// NTB2: 본문(doc)이 없는 노트의 하위 노트 블록 — 글 아래에 같은 모양(ed-render.mjs subnote)으로. 그린 블록 수를 돌려준다.
export function paintSubnoteRows(box, ids, subnote) {
  const list = Array.isArray(ids) ? ids : [];
  if (!list.length) { box.replaceChildren(); return 0; }
  ensureStyles();
  box.replaceChildren(renderDoc({v: 'ed1', doc: {type: 'doc', content: list.map(id => ({type: 'subnote', attrs: {id}}))}}, null, {subnote}));
  return box.querySelectorAll('.ed-subnote').length;
}
// embed: 기록 넣기 06 — 넣은 기록 칸에 줄 것(embed-view.js fillEmbeds의 ctx). 주는 화면(노트 읽기)만 칸을 그리고, 없으면 아무것도 그리지 않는다.
// embed.toNote: 넣은 기록을 읽어 채우지 않는 화면(저장한 글, 요청 5504번) — 그 자리에 노트로 가는 한 줄만. 다른 기록은 읽지 않는다.
// 글자는 data-line(::before로 그림)에만 둬 글 칸 글자(textContent — 밑줄·댓글 자리 계산)에 섞이지 않는다(text-highlights.js 댓글 줄과 같은 방식).
const EMBED_LINE = '넣은 기록 · 노트에서 보기';
function embedLines(doc, toNote) {
  for (const slot of doc.querySelectorAll('.ed-embed[data-embed-kind]')) {
    const line = document.createElement('button');
    line.type = 'button'; line.className = 'row-act ed-embed-line ed-embed-tonote';
    line.dataset.line = EMBED_LINE; line.setAttribute('aria-label', EMBED_LINE);
    line.addEventListener('click', () => toNote());
    slot.dataset.embedShow = 'line';
    slot.append(line);
  }
}
function drawDoc(box, note, value, {rt, tasks = null, subnote = null, embed = null, room = false} = {}) {
  ensureStyles();
  // NOTE-유튜브보기: 노트·업데이트 읽기 화면은 유튜브 링크 아래 영상 칸(▶ 누를 때 재생).
  // 노트 달력 블록(요청 4349): 주인의 노트 읽기 화면만 일정을 읽어 채운다. 높이는 먼저 잡아 둔다.
  const doc = renderDoc(value, null, {videos: true, tasks: true, subnote, embed: !!embed, calendar: (host, attrs) => {
    host.style.minHeight = calendarRoom(attrs);
    void import('./note-calendar-block.js').then(m => m.mountCalendarBlock(host, attrs, {rt}), () => { host.textContent = '달력을 불러오지 못했어요'; });
  }});
  box.replaceChildren(doc);
  box.dataset.noteView = 'doc';
  fillPhotos(box, note, {rt, room});
  // 그리는 부품(embed-view.js)은 넣은 기록이 있는 노트를 처음 열 때 받는다(첫 사슬을 늘리지 않는다). 받는 동안 빈 틀은 모양에 맞는 높이를 먼저 잡는다(ed-doc.css).
  if (embed?.toNote) embedLines(doc, embed.toNote);
  else if (embed && box.querySelector('.ed-embed[data-embed-kind]')) void import('./embed-view.js').then(m => { if (doc.isConnected) m.fillEmbeds(box, embed); }, () => {});
  if (tasks) void readTaskState(doc, tasks);
}
// IMG1: a markdown note without doc (written through the Claude connection) whose letters put one of its own photos on a line of its
// own (`![설명](drive:<id>)`). Its read view is the same converted form the edit field opens (noteStartDoc), so the photo shows in place
// (filled only from this note's attachments, fillPhotos); nothing is saved. Other markdown notes keep the markdown view.
export const markdownPhotoNote = note => needsMarkdown(note) && hasDrivePhotoLine(note?.raw_text);
// Returns true when it drew (false: not such a note, markdown-it did not load, or the screen moved on — the caller draws as before).
export async function paintMarkdownPhotos(box, note, {rt, isCurrent = () => true, room = false} = {}) {
  if (!markdownPhotoNote(note)) return false;
  const md = await markdownFor(note);
  if (!md || !isCurrent()) return false;
  drawDoc(box, note, noteStartDoc(note, md), {rt, room});
  return true;
}
async function readTaskState(doc, tasks) {
  const items = [...doc.querySelectorAll('li[data-gtask]')];
  const ids = [...new Set(items.map(li => li.dataset.gtask))].slice(0, 50);
  if (!ids.length) return;
  let r; try { r = await tasks.pick(ids); } catch { return; }
  const done = new Map((r?.tasks || []).map(t => [t.id, t.status === 'completed'])), gone = new Set(r?.gone || []);
  for (const li of items) {
    if (!li.isConnected) continue;
    const id = li.dataset.gtask;
    if (gone.has(id)) { li.classList.remove('ed-gtask'); li.removeAttribute('data-gtask'); continue; }
    if (!done.has(id)) continue;
    li.classList.toggle('ed-done', done.get(id));
    if (done.get(id)) li.setAttribute('data-checked', 'true'); else li.removeAttribute('data-checked');
    li.querySelector(':scope > .ed-check-btn')?.setAttribute('aria-checked', String(done.get(id))); // NRC1: 누르는 칸(note-read-check.js)의 읽기 값도 함께
  }
}

// What [복사] puts on the clipboard for a note with doc (title first), or null to use the old one.
// titleOf: 기록 넣기 — 넣은 기록의 제목 풀이({kind, id} → 제목, 노트 화면이 embed-read.js embedTitle을 준다). 없으면 '[넣은 기록]'.
export function docCopy(note, {titleOf = null} = {}) {
  if (!hasDoc(note)) return null;
  // 기록 넣기 06: 넣은 기록은 받아 둔 제목만 이름으로 들어간다(새로 묻지 않는다 — embed-view.js embedTitle).
  const title = String(note?.title || '').trim(), body = docTelegram(note.doc, titleOf).trim();
  if (!body && !title) return null;
  return {text: title && body ? `${title}\n\n${body}` : body || title, done: JSON.stringify(note.doc).includes('"record_embed"') ? '복사했어요. 넣은 기록은 이름만 들어가요.' : '복사했습니다'};
}
export function docHangul(note, {titleOf = null} = {}) { return hasDoc(note) ? toHangul(note.doc, titleOf) : null; }

// PHOTO-넣기빠르게(S86-07): 노트에 넣는 사진은 올리기 전에 기기 안에서 긴 변 2560px·JPEG 0.85로 줄인다(방향은 그림에 맞춰 다시 그려 EXIF 회전이 깨지지 않고,
// 사진 정보는 남지 않는다). 작은 사진(1.5MB 이하)·움직이는 그림(GIF·WebP)·못 여는 형식은 그대로 올린다. 노트 첨부는 이 사진이 곧 원본이다(원본 따로 두는 길 없음).
export const NOTE_PHOTO_EDGE = 2560, NOTE_PHOTO_QUALITY = 0.85, NOTE_PHOTO_KEEP_BYTES = 1500000;
export async function preparePhoto(file, shrink = null) {
  const type = String(file?.type || '').toLowerCase();
  if (/^image\/(gif|webp|svg)/.test(type)) return file;
  if (file?.size && file.size <= NOTE_PHOTO_KEEP_BYTES) return file;
  const shrinkPhoto = shrink || diaryShrink;
  try { return await shrinkPhoto(file, {edge: NOTE_PHOTO_EDGE, quality: NOTE_PHOTO_QUALITY}); }
  catch { return file; } // 줄이지 못하면 원본 그대로(올리기는 예전과 같다)
}

// photos option for the editor (ed-editor.js createDocEditor): the note's own attachments.
// getNote() — the note as it is now; upload(files) → Promise<attachments after> through the note's basket-files path.
// scan: [넣기] → [문서 스캔] (S69-98 NOTE-에버노트 ⑥, notes only — the diary and share pages give no scan).
export function notePhotos({getNote, upload, rt = window.KPTURuntime}) {
  return {
    max: NOTE_PHOTOS_MAX,
    scan: true,
    crop: true, // NOTE-사진자르기: 블록 메뉴 [자르기](노트 사진만)
    cover: true, // 공유 미리보기 사진(요청 3666): 블록 메뉴 [공유 미리보기 사진으로](노트 사진만)
    // PHOTO-넣기빠르게(S86-07): 고르는 즉시 기기 안 사본이 자리에 보이고, 줄여서(prepare) 뒤에서 올린다(편집기 photosInstant).
    instant: true,
    prepare: preparePhoto,
    parallel: 3, // 요청 3669 2단계: 같은 노트에 2~3장을 함께 올린다
    nameOf: src => (getNote()?.attachments || []).find(f => 'drive:' + f.drive_file_id === src)?.file_name || '',
    async add(file, {more = false} = {}) {
      const note = getNote();
      if (!note?.id) throw new Error('사진은 노트를 한 번 저장한 뒤 넣을 수 있어요.');
      const before = new Set((note.attachments || []).map(f => f.drive_file_id));
      const after = await upload([file], {more});
      const made = pickMade(after, before);
      if (!made) throw new Error('사진을 올리지 못했어요. 잠시 뒤 다시 눌러 주세요.');
      return {src: 'drive:' + made.drive_file_id};
    },
    // 노트 사진 주소 붙여넣기(2026-12-03 B안): 서버(note-import 사진 받기)가 받아 온 사진을 File로. 올리기는 add가 한다(같은 비공개 길).
    // 못 받으면 까닭이 든 오류(error.imageLinkFail)를 던진다 — 편집기가 글자 링크로 남기고 일상어로 알린다.
    async fromLink(url) {
      let result;
      try { result = await rt.api('/functions/v1/note-import', {method: 'POST', body: {url, as: 'image'}, singleFlight: false, timeoutMs: 40000}); }
      catch (error) { throw Object.assign(new Error('사진을 받지 못했어요.'), {imageLinkFail: imageLinkRequestFail(error)}); }
      const made = imageLinkResult(result, url);
      if (!made.file) throw Object.assign(new Error('사진을 받지 못했어요.'), {imageLinkFail: made.fail});
      return made.file;
    },
    async url(src) {
      const id = String(src || '').startsWith('drive:') ? src.slice(6) : '';
      const note = getNote(), file = fileOf(note, id);
      if (!file) return null;
      try { return await diaryPhotoUrl(note.id, id, 'large', {rt}); } catch { return null; }
    },
  };
}

// 올린 결과에서 이번에 붙은 첨부: upload는 첨부 목록 또는 {attachments, added}(서버가 알려 준 이번 요청의 첨부 id)를 돌려준다.
// 같은 노트에 여러 장을 함께 올리면 '전에 없던 첨부'가 여럿일 수 있어, 서버의 added를 먼저 믿고, 없으면(배포 전 서버) 새 첨부 가운데 마지막 것
// (서버는 이번 첨부를 목록 끝에 붙인다).
export function pickMade(after, before) {
  const list = Array.isArray(after) ? after : Array.isArray(after?.attachments) ? after.attachments : [];
  const ids = Array.isArray(after?.added) ? after.added.filter(id => typeof id === 'string' && id) : [];
  if (ids.length) return list.find(f => f?.drive_file_id === ids[ids.length - 1]) || null;
  return list.filter(f => f?.drive_file_id && !before.has(f.drive_file_id)).at(-1) || null;
}

// S48-21 files option for the editor ([파일]): the same upload as the photos (a file of this note's attachments, Drive "노트 첨부"), put in
// as a card drive:<file id> with its name and size; [열기] opens its Drive page in a new tab (the owner's Drive login decides who sees it).
export function noteFiles({getNote, upload, open = url => window.open(url, '_blank', 'noopener,noreferrer')}) {
  return {
    async add(file) {
      const note = getNote();
      if (!note?.id) throw new Error('파일은 노트를 한 번 저장한 뒤 넣을 수 있어요.');
      const before = new Set((note.attachments || []).map(f => f.drive_file_id));
      const after = await upload([file]);
      const made = pickMade(after, before);
      if (!made) throw new Error('파일을 올리지 못했어요. 잠시 뒤 다시 눌러 주세요.');
      return {src: 'drive:' + made.drive_file_id, name: attachmentName(made, file.name || '파일'), size: Number(made.size_bytes || made.size || file.size) || null};
    },
    open(src) {
      const href = fileHref(src);
      if (href) open(href);
    },
  };
}

// The edit field: the new editor in the note's detail, on the note's text. Returns {getValue, isChanged, setValue, focus, destroy}.
// lead: NOTE-제목서식줄고정 — the 제목 칸 put in the editor's top band with the button row (createDocEditor lead).
// blocks: NOTE-노션편집 ①(나) — null, or {on, onToggle(on)} (createDocEditor blocks: the handle ⋮⋮ and the [블록] switch).
// noteLinks: S69-98 NOTE-에버노트 ⑧ — null, or the '[[' note list's source (createDocEditor noteLinks).
// shape: NTB2 — the start value with the note's subnote blocks placed (note-subnote-model.mjs placeSubnotes), or null.
export async function mountEditField(host, note, {photos = null, files = null, label = '본문', lead = null, blocks = null, noteLinks = null, tasks = null, shape = null, records = null} = {}) {
  const [{createDocEditor}, opened] = await Promise.all([editorModule(), startValue(note)]);
  const start = shape ? shape(opened) : opened;
  // UI-뒤로가기겹규칙: 편집기 안의 작은 상자(글자색 목록·표 칸 메뉴·버튼 줄 판)가 열리면 라우터 겹 하나 — 뒤로가기 = 상자만 닫기(일기·창과 같은 onBox 계약).
  let editor = null, boxLayer = null;
  const dropBox = () => { if (boxLayer) { const l = boxLayer; boxLayer = null; l.close(); } };
  const onBox = open => {
    if (open) boxLayer ||= window.KPTURouter?.layer?.open('note-edit-box', {close:() => { boxLayer = null; editor?.closeBoxes(); return true; }}) || null;
    else dropBox();
  };
  editor = await createDocEditor({host, value: start, label, placeholder: '노트 본문을 쓰세요', photos, files, shortcuts: true, onBox, lead, lineWidth: true, blocks, noteLinks, tasks, records,
    calendar: !note?.record_kind}); // 달력 블록 넣기는 보통 노트만(조직·사업 보고 노트의 본문은 서버가 다시 짠다)
  let base = JSON.stringify(editor.getValue());
  // S69-97: the first read of the linked Google tasks may tick boxes (Google's state). That alone is not the person's change.
  const bare = text => text.replace(/,?"(checked|gtask)":(true|false|null|"[^"]*")/g, '');
  const first = editor.syncTasks?.();
  if (first) void first.then(() => { const now = JSON.stringify(editor.getValue()); if (bare(now) === bare(base)) base = now; });
  return {
    editor,
    getValue: opts => editor.getValue(opts),
    isChanged: () => JSON.stringify(editor.getValue()) !== base,
    setValue(value) { editor.setValue(value); },
    // NRI2: 조직 노트 맨 위 [+ 기록](records.org로 연 편집기에서만).
    addRecordLine: () => !!editor.addRecordLine?.(),
    savedValue: () => JSON.parse(base), // 서버에 있는 글(열 때·마지막 저장)
    markSaved() { base = JSON.stringify(editor.getValue()); },
    focus: () => editor.focus(),
    caretSpot: () => editor.caretSpot?.() || null,
    screenSpot: () => editor.screenSpot?.() || null,
    goTo: spot => (spot && editor.goTo ? editor.goTo(spot) : editor.focus()),
    settling: () => !!editor.settling?.(), settle: () => editor.settle?.() || Promise.resolve(), // 만드는 중인 하위 노트가 글에 자리를 잡을 때까지
    photosGoing: () => !!editor.photosGoing?.(),
    photosSettled: () => editor.photosSettled?.() || Promise.resolve(),
    pendingCount: () => editor.pendingCount?.() || 0,
    takePending: () => editor.takePending?.() || [],
    holdBack: () => editor.holdBack?.(),
    releaseHold: () => editor.releaseHold?.(),
    destroy: () => { dropBox(); editor.destroy(); },
  };
}
