// 요청 5543번(설계 docs/design/note-publish.md 6절): 공유한 노트 글 위에 형광펜과 댓글을 그리는 한 곳.
// 쓰는 곳: 링크를 받은 화면(share/share.js — 서버가 켠 것만 준다)과 노트 [공유] 보내기의 PDF·HTML(note-share-marks.js가 고른 것만 넘긴다).
// 자리 찾기는 앱 글 칸과 같은 순수 모델(text-highlights-model.mjs markRanges·memoSpots), 감싸기는 같은 손질(mark-wrap.mjs)이다.
// 앱 글 칸(text-highlights.js)과 다른 점: 누르는 것이 없고(메뉴·고치기 없음), 댓글은 한 줄로 줄이지 않고 전체를 글자로 둔다(파일로 나가도 읽히게).
// 안전: 받은 글자는 모두 textContent로만 넣는다(HTML로 풀지 않는다). 색은 정해진 여덟 이름만 class로 쓴다.
// marks = {highlights: [{q, p, s, c}], comments: [{body, q?}]} — 둘 다 없어도 된다. 형광펜은 받은 차례(새 것 먼저), 댓글은 받은 차례(쓴 차례).
<<<<<<< HEAD
import {markRanges, memoSpots, locate, markColor, markToken} from './text-highlights-model.mjs';
import {wrapRanges, textAt} from './mark-wrap.mjs';

export const SHARE_COMMENTS_TITLE = '댓글';
const QUOTE_MAX = 60; // 맨 아래 댓글에 붙이는 고른 글 길이(한 줄로 짧게)
=======
import {markRanges, memoSpots, markColor, markToken} from './text-highlights-model.mjs';
import {wrapRanges, textAt} from './mark-wrap.mjs';

export const SHARE_COMMENTS_TITLE = '댓글';
>>>>>>> origin/main
const BLOCK = 'p,li,blockquote,h1,h2,h3,h4,h5,h6,pre,figcaption,dd,dt,td';
const list = v => (Array.isArray(v) ? v : []);
const text = v => (typeof v === 'string' ? v : '');

function memoEl(doc, tag, body, colorClass) {
  const line = doc.createElement(tag);
  line.className = 'sm-memo' + (colorClass ? ' ' + colorClass : '');
  line.textContent = body;
  return line;
}
// zoneEl(노트 글 칸) 안에 형광펜을 칠하고 댓글을 그 글 바로 아래에 넣는다. zoneEl이 없으면 댓글은 모두 맨 아래 묶음으로 간다.
<<<<<<< HEAD
// 맨 아래로 간 댓글 가운데 고른 글이 이 글 칸에 실제로 있는 것은 그 글을 댓글 위에 짧게 보인다(이슈 5549번 — 줄글 노트는 줄 아래에 넣을 문단이 없다).
// 이 칸(나가는 글)에서 다시 찾은 글자만 쓴다: 찾지 못한 고른 글은 공개에서 빠졌거나 지운 글이므로 내보내지 않는다.
=======
>>>>>>> origin/main
// 돌려줌: 글 자리에 못 맞춘 댓글과 글 전체 댓글을 모은 맨 아래 묶음 요소(없으면 null) — 부른 쪽이 글 칸 아래에 붙인다.
export function paintShareMarks(zoneEl, marks, {doc = zoneEl ? zoneEl.ownerDocument : document} = {}) {
  const pens = list(marks && marks.highlights).filter(h => h && text(h.q)).map((h, i) => ({id: 'h' + i, quote: h.q, quote_prefix: text(h.p), quote_suffix: text(h.s), color: markColor(h.c)}));
  // 댓글 차례(쓴 차례)를 자리 계산이 그대로 따르게 차례 번호를 시각 자리에 넣는다(같은 문단의 댓글은 쓴 차례로).
  const memos = list(marks && marks.comments).filter(m => m && text(m.body).trim()).map((m, i) => ({id: 'c' + i, body: m.body, quote: text(m.q), created_at: new Date(i * 1000).toISOString()}));
<<<<<<< HEAD
  const placed = new Set(), quotes = new Map();
=======
  const placed = new Set();
>>>>>>> origin/main
  if (zoneEl) {
    const full = zoneEl.textContent;
    const penOf = new Map(pens.map(p => [p.id, p]));
    wrapRanges(zoneEl, markRanges(full, pens), seg => {
      const mark = doc.createElement('mark');
      mark.className = 'hl-mark hl-pen sm-pen hl-c-' + markToken(penOf.get(seg.id).color);
      return mark;
    });
    // 자리(글자 마디)는 댓글을 넣기 전에 모두 잡는다 — 넣은 댓글 글자가 뒤 댓글의 자리를 밀지 않게.
<<<<<<< HEAD
    for (const m of memos) {
      const at = m.quote ? locate(full, m) : null, q = at ? full.slice(at.start, at.end).replace(/\s+/g, ' ').trim() : '', letters = [...q];
      if (q) quotes.set(m.id, letters.length > QUOTE_MAX ? letters.slice(0, QUOTE_MAX).join('').trimEnd() + '…' : q);
    }
=======
>>>>>>> origin/main
    const spots = memoSpots(full, memos.filter(m => m.quote)).map(spot => {
      const end = textAt(zoneEl, Math.max(spot.start, spot.end - 1) + 1), host = end && end.n.parentElement;
      const block = host && host.closest(BLOCK), pen = host && host.closest('mark.sm-pen');
      return block && block !== zoneEl && zoneEl.contains(block) ? {spot, block, color: pen ? [...pen.classList].find(c => c.startsWith('hl-c-')) : ''} : null;
    });
    for (const s of spots) {
      if (!s) continue;
      s.block.appendChild(memoEl(doc, 'span', s.spot.body, s.color));
      placed.add(s.spot.id);
    }
  }
  const rest = memos.filter(m => !placed.has(m.id));
  if (!rest.length) return null;
  const box = doc.createElement('section');
  box.className = 'sm-rest';
  const head = doc.createElement('h2');
  head.className = 'sm-rest-title';
  head.textContent = SHARE_COMMENTS_TITLE;
  box.appendChild(head);
<<<<<<< HEAD
  for (const m of rest) {
    const line = memoEl(doc, 'p', m.body, ''), quote = quotes.get(m.id);
    if (quote) { const q = doc.createElement('span'); q.className = 'sm-quote'; q.textContent = `“${quote}”`; line.insertBefore(q, line.firstChild); }
    box.appendChild(line);
  }
=======
  for (const m of rest) box.appendChild(memoEl(doc, 'p', m.body, ''));
>>>>>>> origin/main
  return box;
}
