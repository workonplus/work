// 노트 읽기 본문 그리기 한 곳(요청 4420 LIBNOTE): 노트 화면(basket-notes.js paintRead)과 업무 자료 오른쪽 칸 읽기(library-note-read.js)가 같이 쓴다.
// 순서는 노트 화면 그대로 — 새 편집기로 저장한 본문(doc) → 있는 그대로(마크다운 끔) → 마크다운(사진 있는 글 → 마크다운 그림).
// 화면마다 다른 일(밑줄 칠하기·사진 기다림 표시 등)은 onDoc·onText 콜백으로 받는다.
import {renderMarkdownInto, showPlainText} from './markdown-view.js';
import {addVideoBoxes, autoLink} from './video-embed.mjs';
import {docStyles, paintDoc, paintMarkdownPhotos} from './note-body.js';
import {noteMarkdown} from './note-markdown.mjs';
import {bindQuoteJump, decorateQuotes} from './quote-jump.js';
import {readerEmbeds} from './embed-read.js';

// docNote: 본문(doc)으로 그릴 때 쓸 노트 값(하위 노트 블록 묶음이 다르면 노트 화면이 바꿔 준다). docOpts: paintDoc 추가 옵션(tasks·shape·subnote). room: 처음 보는 사진 자리도 먼저 잡기.
export function paintNoteBody(text, note, {rt, docNote = note, docOpts = {}, room = false, isCurrent = () => true, onDoc = () => {}, onText = () => {}} = {}) {
  const raw = note.raw_text || '';
  // QUOTEJUMP: 원래 글을 기억하는 인용 칸은 누르면 원래 글로(quote-jump.js). 같은 그리기 안에서 표시를 두고, 누르기는 칸마다 한 번만 붙인다.
  if (paintDoc(text, docNote, {rt, room, ...docOpts})) { decorateQuotes(text); bindQuoteJump(text); onDoc(); return; }
  showPlainText(text, raw);
  text.dataset.noteView = noteMarkdown(note) ? 'markdown' : 'plain';
  // NOTE-유튜브보기: 있는 그대로 보기에서도 글 속 유튜브 주소마다 영상 칸(글 끝에). 글자는 그대로.
  if (!noteMarkdown(note)) { autoLink(text); addVideoBoxes(text, {whole: true}); onText(); return; } // 요청 4944: 있는 그대로 노트의 주소도 누르면 열린다(원문 그대로 보기 단추는 글자만).
  // IMG1: 글 줄에 사진(`![설명](drive:<id>)`)이 있는 마크다운 노트는 변환한 모양으로 사진을 그 자리에.
  void paintMarkdownPhotos(text, note, {rt, isCurrent, room}).then(drew => drew ? onText() : renderMarkdownInto(text, raw, {isCurrent, videos: true}).then(onText));
}

// 다른 화면 안에서 노트 글을 읽기만 하는 칸(업무 자료의 노트 읽기·기록 창·연결 칸의 원문): 모양 파일과 넣은 기록 준비를 마친 뒤 위와 같은 그리기로 한 번에. 사진 자리는 먼저 잡는다.
// from: 넣은 기록의 [원본 열기]를 누른 자리(embed-read.js readerEmbeds). prepareNoteText는 준비만 — 준비를 마치고 스스로 그리는 화면(library-note-read.js)이 쓴다.
export async function prepareNoteText(note, {rt, from = null} = {}) {
  const [embed] = await Promise.all([readerEmbeds(note, {from, rt}), docStyles()]);
  return {rt, room: true, docOpts: {embed}};
}
export async function drawNoteText(box, note, {rt = window.KPTURuntime, from = null, isCurrent = () => true} = {}) {
  const opts = await prepareNoteText(note, {rt, from});
  if (isCurrent()) paintNoteBody(box, note, {...opts, isCurrent});
}

// source: 글이 온 곳 — {kind:'note'|'basket',id} = 그 노트(열 때 한 번 읽는다), {doc} = 이미 읽은 서식 본문(조직 기록). 기록 창(record-sheet.js)과 편 기록 줄(text-clamp.js)이 함께 쓴다.
export async function drawNoteSource(box, source, raw, {from = null, isCurrent = () => true} = {}) {
  const data = source.id ? await import('./basket-data.js') : null;
  const note = !source.id ? {id: '', raw_text: raw, doc: source.doc, attachments: []} : await (source.kind === 'note' ? data.readNoteDoc : data.readBasketNote)(source.id);
  if (!note) throw new Error('gone');
  if (!isCurrent()) return;
  if (source.kind === 'note') {
    const {recordLocked, LOCKED_RECORD_TEXT} = await import('./basket-link-records.js');
    if (recordLocked({note_kind: 'note', note_folder: note.metadata})) { box.textContent = LOCKED_RECORD_TEXT; return; }
  }
  await drawNoteText(box, note, {from, isCurrent});
  return note;
}
