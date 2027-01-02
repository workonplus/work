// 노트 [공유…] → 보내기 PDF·HTML(basket-notes.js에서 뗀 한 덩어리, 누를 때 받음): 노트를 읽기 화면과 같은 그리기로 화면 밖 칸에 그린 뒤
// 보드 내보내기 부품(note-board-export.js)으로 파일 하나로 만든다. 본인이 자기 파일로 받는 길만이다 — 링크·블로그로 나가는 글은 서버가 따로 만든다.
// 하위 노트 줄·넣은 기록도 읽기 화면에 보이는 만큼 담는다(잠긴 노트는 '잠긴 노트', 넣은 기록은 고른 모양 그대로). 목록·잠금 판정·제목은 노트 화면이 넘긴다.
import {paintDoc, paintMarkdownPhotos, paintSubnoteRows} from './note-body.js';
import {hasDoc} from './note-doc.mjs';
import {noteMarkdown} from './note-markdown.mjs';
import {renderMarkdownInto, showPlainText} from './markdown-view.js';
import {paintNoteMarks} from './note-share-marks.js';
import {placeSubnotes, endOrder} from './note-subnote-model.mjs';
import {readerEmbeds} from './embed-read.js';
import {elementSnapshot, snapshotFile} from './note-board-export.js';

const PAGE_W = 760, WAIT_MS = 10000;
const WAITING = '.ed-embed[data-embed-state="wait"]', MISSED = '.ed-embed[data-embed-state="fail"]';
const photosLeft = box => box.querySelector('[data-img-state="loading"]') || [...box.querySelectorAll('img')].some(img => !img.complete);

// 글 칸(box)에 그린다. 차례는 읽기 화면과 같다: 본문(하위 노트 줄 포함) → 고른 형광펜·댓글 → 넣은 기록(넣은 기록의 글에 형광펜이 잘못 앉지 않게 마지막).
async function drawBody(box, note, {rt, pick, kids, subTitle, embedCtx}) {
  const raw = note.raw_text || '', blockOnly = !hasDoc(note) && !raw && kids.length > 0;
  const embed = await readerEmbeds(note, {rt}) ? embedCtx({selfId: () => note.id, open: null}) : null;
  const drawn = paintDoc(box, blockOnly ? {...note, doc: placeSubnotes(null, kids).value} : note,
    {rt, shape: value => placeSubnotes(value, kids).value, subnote: subTitle, embed: embed && {...embed, hold: true}});
  if (!drawn) {
    if (raw && noteMarkdown(note)) { if (!(await paintMarkdownPhotos(box, note, {rt}))) await renderMarkdownInto(box, raw, {}); }
    else showPlainText(box, raw);
  }
  await paintNoteMarks(box, note.id, pick); // 요청 5543번: 고른 형광펜·댓글을 보낼 글 사본 위에(링크를 받은 화면과 같은 그리기)
  if (!drawn && kids.length) { // 본문(doc)이 없는 노트: 하위 노트 줄은 글 바로 아래
    const subs = document.createElement('div'); subs.className = 'basket-read-text';
    if (paintSubnoteRows(subs, endOrder(kids).map(k => String(k.id).toLowerCase()), subTitle)) box.after(subs);
  }
  if (embed && box.querySelector('.ed-embed[data-embed-kind]')) (await import('./embed-view.js')).fillEmbeds(box, embed, {all: true});
}

// kind 'pdf' | 'html' → File. host: 노트 화면 칸(모양 규칙이 닿는 자리). kids: 이 노트의 하위 노트. subTitle(id) → {title, href} | null. embedCtx(extra): 넣은 기록 칸에 줄 것.
export async function noteFile(kind, note, {host, rt, fileName, pick = null, kids = [], subTitle, embedCtx}) {
  const wrap = document.createElement('div');
  wrap.className = 'basket-read note-read note-share-print';
  wrap.setAttribute('aria-hidden', 'true'); wrap.inert = true;
  wrap.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAGE_W}px;pointer-events:none`;
  const page = document.createElement('div');
  page.style.cssText = 'padding:24px;background:var(--kptu-surface);color:var(--kptu-ink)';
  const head = document.createElement('h1');
  head.style.cssText = 'margin:0 0 12px;font-size:20px;line-height:1.35';
  head.textContent = note.title || '노트';
  const box = document.createElement('div'); box.className = 'basket-read-text';
  page.append(head, box); wrap.append(page); host.append(wrap);
  try {
    await drawBody(box, note, {rt, pick, kids, subTitle, embedCtx});
    // 넣은 기록과 글 속 사진이 다 뜰 때까지(못 뜬 사진은 빈 자리) — 10초 안.
    for (const end = Date.now() + WAIT_MS; Date.now() < end && (box.querySelector(WAITING) || photosLeft(box));) await new Promise(r => setTimeout(r, 150));
    if (box.querySelector(`${WAITING},${MISSED}`)) throw new Error('넣은 기록을 다 읽지 못했어요.'); // 빠진 채로 보내지 않는다
    // 이슈 5549번: 화면에서 가로로 밀어 보는 넓은 표는 파일에서 밀 수 없으니(PDF) 그만큼 종이를 넓혀 오른쪽 칸까지 담는다.
    const over = Math.max(0, ...[...box.querySelectorAll('.ed-table-wrap,.ed-photo-row')].map(el => el.scrollWidth - el.clientWidth));
    if (over > 1) wrap.style.width = `${PAGE_W + over}px`;
    return await snapshotFile(kind, elementSnapshot(page), fileName);
  } finally { wrap.remove(); }
}
