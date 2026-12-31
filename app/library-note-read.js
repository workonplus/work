// 요청 4420 LIBNOTE: 업무 자료에서 노트를 누르면 오른쪽 칸에 '읽기'로 먼저 여는 읽기 화면(그리기만 — 열고 닫기·길·뒤로가기는 library-upload.js, 수정은 library-notes.js).
// 본문 그리기는 노트 화면과 같은 부품 하나(note-read-body.js), 사진·첨부 줄도 노트 화면이 쓰는 공용 부품(note-photos.js·meeting-compact.js fileLine). 새 읽기 그리기를 만들지 않는다.
// 잠금: 열기 전에 library-notes.js가 같은 판정(feature-lock noteHidden)으로 거른다. 이 화면은 본문을 읽어 온 노트 값만 그린다.
import {paintNoteBody} from './note-read-body.js';
export {prepareNoteText} from './note-read-body.js';
import {paintNotePhotos} from './note-photos.js';
import {paintHtmlAttachments} from './html-frame.js';
import {photoOnlyFiles} from './note-board-image-model.mjs';
import {fileLine} from './meeting-compact.js';
import {driveFileUrl, fileSize} from './basket-upload.js';
import {attachmentName} from './attachment-name.mjs';
import {noteRowDate} from './library-notes-model.mjs';
import {hasDoc} from './note-doc.mjs';
import {openPhotoView} from './photo-view.js';
import {chevHtml} from './fold-chevron.mjs';
import {bindSelectZone, selectBarActs, runSelectBarAct, selectedInZone} from './text-select-bar.js';

// 읽기 틀: 머리 한 줄([‹]·길·[수정]) → 제목·수정한 날 → 본문 → HTML 첨부 → 사진 → 첨부. 차례는 노트 화면(NTM1)과 같다.
const trailHtml = (esc, crumb) => crumb.map(c => `<span class="lu-nr-crumb-i">${esc(c)}</span>`).join('<span class="lu-nr-crumb-sep" aria-hidden="true">›</span>');
export function noteReadShell({esc, crumb = []}) {
  const trail = trailHtml(esc, crumb);
  return `<article class="lu-note-read" data-lu-note-read data-ctx-read tabindex="-1" aria-label="노트 읽기">`
    + `<div class="lu-nr-head"><button type="button" class="icon-btn fp-up lu-nr-back" data-lu-nr-back aria-label="폴더 내용으로" title="폴더 내용으로 (Esc)">‹</button>`
    + `<nav class="lu-nr-crumb" aria-label="지금 위치">${trail}</nav>`
    + `<button type="button" class="secondary lu-nr-edit" data-lu-nr-edit>수정</button></div>`
    + `<h2 class="lu-nr-title" data-lu-nr-title></h2><p class="lu-nr-when" data-lu-nr-when></p>`
    + `<div class="basket-read-text line-w lu-nr-text" data-lu-nr-text tabindex="-1" role="region" aria-label="노트 본문"></div>`
    + `<div class="basket-html-views" data-lu-nr-html tabindex="-1" role="region" aria-label="HTML 첨부 화면"></div>`
    + `<div class="note-photos" data-lu-nr-photos tabindex="-1" role="region" aria-label="사진" hidden></div>`
    + `<div class="note-files lu-nr-files" data-lu-nr-files tabindex="-1" role="region" aria-label="첨부 파일"></div></article>`;
}

// body: 먼저 받아 둔 본문 준비(prepareNoteText — 넣은 기록·사진 자리).
// root(noteReadShell로 만든 칸)에 note(readNoteDoc 값)를 그린다. 같은 칸에 다시 불러도 된다(저장 뒤 새로 고침).
export function paintNoteRead(root, note, {rt, esc, body = {}, isCurrent = () => root.isConnected}) {
  const q = s => root.querySelector(s);
  q('[data-lu-nr-title]').textContent = note.title || '노트';
  const when = noteRowDate(note.updated_at);
  q('[data-lu-nr-when]').textContent = when ? `수정한 날 ${when}` : '';
  const text = q('[data-lu-nr-text]'), raw = note.raw_text || '';
  const blank = !raw && !hasDoc(note);
  const extras = paintNoteExtras({html: q('[data-lu-nr-html]'), photos: q('[data-lu-nr-photos]'), files: q('[data-lu-nr-files]')}, note, {rt, esc, isCurrent});
  text.hidden = blank && extras > 0;
  text.classList.toggle('basket-read-empty', blank);
  if (blank) text.textContent = extras ? '' : '본문이 없는 노트입니다.';
  else paintNoteBody(text, note, {rt, ...body, isCurrent});
}

// 본문 아래 첨부 세 칸(HTML 보기 · 사진만 있는 노트의 사진 · 첨부 줄) — 업무 자료 읽기와 저장한 글(reading.js, 요청 5504번)이 같이 쓴다. 보일 첨부 수를 돌려준다.
// fold: 첨부 줄을 노트 화면처럼 '첨부 N개' 한 줄로 접어 둔다.
export function paintNoteExtras({html, photos, files}, note, {rt, esc, isCurrent, fold = false}) {
  const list = note.attachments || [];
  paintHtmlAttachments(html, {noteId: note.id, attachments: list, rt, isCurrent});
  const photoFiles = photoOnlyFiles(note);
  paintNotePhotos(photos, note, photoFiles, {rt});
  // 사진 ⋯(첨부 메뉴)의 실행은 노트 화면에만 있다 — 이 화면의 사진 우클릭은 눌러도 열리지 않는 ⋯ 대신 이 노트의 메뉴.
  for (const more of photos.querySelectorAll('.note-photo-more')) more.dataset.ctx = 'off';
  // 사진 누르기 = 노트 화면과 같은 크게 보기(같은 노트 사진끼리 넘김).
  photos.onclick = e => {
    const open = e.target.closest?.('[data-note-photo-open]'), file = open && photoFiles.find(f => f.drive_file_id === open.dataset.notePhotoOpen);
    if (file) openPhotoView({row: note, file, files: photoFiles, trigger: open, rt});
  };
  const rest = photoFiles.length ? [] : list, head = `첨부 ${rest.length}개`;
  const lines = rest.map(file => {
    const url = driveFileUrl(file.drive_file_id), name = attachmentName(file);
    const link = url ? `<a class="file-line-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${esc(name)} Drive에서 열기">Drive에서 열기</a>` : '<span class="file-line-state">링크를 확인할 수 없어요.</span>';
    return fileLine({name, meta: fileSize(file.size_bytes), cls: 'note-file-line', end: link, attrs: ` data-note-file="${esc(file.drive_file_id)}"`});
  }).join('');
  files.innerHTML = !rest.length ? '' : fold ? `<details><summary class="note-files-head">${head}${chevHtml()}</summary><div class="note-files-list">${lines}</div></details>`
    : `<p class="note-files-head lu-nr-files-head">${head}</p>${lines}`;
  return list.length;
}

// 머리(길·제목·고친 날)만 새 값으로(본문은 그대로). 바뀐 것만 고친다. 제목 자리가 이름 칸으로 바뀐 동안(이름 바꾸기)은 제목을 건드리지 않는다.
export function paintHead(root, {esc, crumb = [], title = '노트', when = ''}) {
  const set = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const nav = root.querySelector('.lu-nr-crumb'), now = [...root.querySelectorAll('.lu-nr-crumb-i')].map(x => x.textContent);
  if (nav && now.join('\n') !== crumb.join('\n')) nav.innerHTML = trailHtml(esc, crumb);
  set(root.querySelector('[data-lu-nr-title]'), title);
  set(root.querySelector('[data-lu-nr-when]'), when ? `수정한 날 ${when}` : '');
}

// 고른 글 항목(기준표 C3·C7): 다른 읽기 화면의 고른 글 막대와 같은 항목·같은 실행(text-select-bar.js). 이 화면은 막대를 띄우지 않아 우클릭 메뉴에서만 쓴다(bar:false).
// 메뉴를 여닫는 사이 고른 글이 풀려도 메뉴를 연 때 고른 글로 한다.
let zoned = false, held = null;
export function pickText(root) {
  if (!zoned) {
    zoned = true;
    bindSelectZone(document, {zone: '[data-lu-note-read]', bar: false, source: el => ({type: 'note', id: el.dataset.luReadNote, title: el.querySelector('[data-lu-nr-title]')?.textContent || '노트', media: '노트', date: null, url: ''})});
  }
  held = selectedInZone(root) ? window.getSelection().getRangeAt(0).cloneRange() : null;
  return held ? selectBarActs(root) : [];
}
export async function runText(kind) {
  if (!held?.startContainer.isConnected) return;
  const sel = window.getSelection();
  sel.removeAllRanges(); sel.addRange(held); held = null;
  await runSelectBarAct(kind);
}
