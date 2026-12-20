// NRS1(2026-12-20 사용자 요청, 이슈 4824): 읽던 자리 — 같은 글을 두 모양(읽기 화면·편집기)으로 바꿔 그릴 때 보던 문장을 화면의 같은 높이에 두는 부품.
// 두 모양은 높이·줄바꿈·요소가 달라 스크롤 숫자로는 자리가 맞지 않는다. 그래서 자리를 '그 높이에 있던 글자'로 기억하고, 새로 그린 글에서 그 글자를 찾는다.
//  - 빈칸·줄바꿈은 빼고 센다(원문 그대로 보기·마크다운 보기·편집기가 서로 다르게 넣는 글자라서).
//  - 자리 = {before, after, index, total, y}: 그 글자 앞뒤 몇 자, 몇 번째 글자인지, 화면에서의 높이(px). 같은 문장이 여럿이면 순서가 가장 가까운 것.
// 화면을 움직이는 일은 부르는 쪽이 새로 그린 바로 그때 한 번만 한다(늦춰 다시 굴리기 없음).
const KEY = 32;
const BLANK = /\s|\u200b|\ufeff/;

// 글 칸의 글자들: text = 빈칸을 뺀 글, at(i) = 그 글자의 {node, offset}.
function lettersOf(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const start = text.length; let bare = '';
    for (const c of node.data) if (!BLANK.test(c)) bare += c;
    if (bare) { text += bare; nodes.push({node, start, size: bare.length}); }
  }
  const partAt = i => { let lo = 0, hi = nodes.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (nodes[mid].start <= i) lo = mid; else hi = mid - 1; } return nodes[lo]; };
  const at = i => {
    const part = partAt(i); if (!part) return null;
    let left = i - part.start, offset = 0;
    for (const c of part.node.data) { if (!BLANK.test(c) && (left -= c.length) < 0) break; offset += c.length; }
    return {node: part.node, offset: Math.min(offset, part.node.length - 1)};
  };
  return {text, nodes, at};
}
function rectAt(spot) {
  if (!spot) return null;
  const range = document.createRange(); range.setStart(spot.node, spot.offset); range.setEnd(spot.node, spot.offset + 1);
  return [...range.getClientRects()].find(r => r.height) || null;
}
const spotOf = (letters, index, y) => ({before: letters.text.slice(Math.max(0, index - KEY), index), after: letters.text.slice(index, index + KEY), index, total: letters.text.length, y});

// 화면 높이 line(px)에 걸린 글줄. 그 아래 below(px) 안에서 새 문단이 시작하면 그 첫 글자 — 읽기 화면과 편집기는 줄바꿈이 달라, 문단 가운데
// 줄로 맞추면 바로 아래 문단들이 남은 줄 수만큼 밀린다. 그 아래에 글이 없으면 마지막 글줄. 글이 없으면 null.
export function spotAtLine(root, line, below = line) {
  const letters = lettersOf(root), range = document.createRange();
  let last = null;
  for (const part of letters.nodes) {
    range.selectNodeContents(part.node);
    const box = range.getBoundingClientRect();
    if (!box.height) continue; // 접힌 글
    last = part;
    if (box.bottom > line) break;
  }
  if (!last) return null;
  // 한 덩어리 글(원문 그대로 보기는 글 전체가 한 덩어리) 안에서는 아래로만 내려가므로 반씩 나눠 그 줄의 첫 글자를 찾는다.
  let lo = last.start, hi = last.start + last.size - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1, r = rectAt(letters.at(mid)); if (r && r.bottom > line) hi = mid; else lo = mid + 1; }
  const r = rectAt(letters.at(lo)); if (!r) return null;
  const {node, offset} = letters.at(lo), turn = node.data.indexOf('\n', offset), bare = turn < 0 ? '' : [...node.data.slice(0, turn)].filter(c => !BLANK.test(c)).join('');
  const own = letters.nodes.findIndex(part => part.node === node), next = turn >= 0 && bare.length < letters.nodes[own].size ? letters.nodes[own].start + bare.length : letters.nodes[own + 1]?.start;
  const start = next === undefined ? null : rectAt(letters.at(next));
  return start && start.top > line && start.top <= below ? spotOf(letters, next, start.top) : spotOf(letters, lo, r.top);
}
// 커서(node·offset) 자리. 글줄 끝에 있는 커서는 바로 앞 글자가 그 줄이다.
export function spotAtCaret(root, node, offset, y) {
  const letters = lettersOf(root); if (!letters.text) return null;
  const range = document.createRange(); range.setStart(root, 0); range.setEnd(node, offset);
  const passed = [...range.toString()].filter(c => !BLANK.test(c)).join('').length;
  const index = Math.max(0, Math.min(passed, letters.text.length) - 1);
  return spotOf(letters, index, y ?? rectAt(letters.at(index))?.top ?? 0);
}
// 새로 그린 글에서 그 자리: {node, offset}. 앞뒤 글이 함께 맞는 곳 → 뒤 글만 → 앞 글만 → 그사이 글이 바뀌었으면 같은 비율 자리.
export function findSpot(root, spot) {
  const letters = lettersOf(root), {text} = letters; if (!spot || !text) return null;
  const want = spot.index;
  const nearest = (key, shift) => {
    if (!key) return -1;
    let best = -1;
    for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + 1)) { const now = i + shift; if (best < 0 || Math.abs(now - want) < Math.abs(best - want)) best = now; else break; }
    return best;
  };
  let hit = nearest(spot.before + spot.after, spot.before.length);
  if (hit < 0 && spot.after.length >= KEY / 2) hit = nearest(spot.after, 0);
  if (hit < 0 && spot.before.length >= KEY / 2) hit = nearest(spot.before, spot.before.length);
  if (hit < 0) hit = Math.round(want / Math.max(1, spot.total) * text.length);
  return letters.at(Math.max(0, Math.min(hit, text.length - 1)));
}
// 위에 붙는 줄(노트 머리·편집기 제목+서식 줄)이 글을 가리는 아래 끝. 붙지 않는 줄이면 0.
export function stickyBottom(el) {
  if (!el || !el.offsetHeight) return 0;
  const css = getComputedStyle(el);
  return css.position === 'sticky' ? (parseFloat(css.top) || 0) + el.offsetHeight : 0;
}
// 지금 보이는 화면 높이(자판이 올라와 있으면 그 위까지).
export const viewHeight = () => Math.min(window.innerHeight, window.visualViewport?.height || window.innerHeight);
// 그 자리를 화면 높이 y에 둔다(top~bottom 사이로 맞춤). scroller = 글이 굴러가는 칸(없으면 화면).
export function showSpot(found, y, {top = -Infinity, bottom = Infinity, scroller = null} = {}) {
  let r = rectAt(found);
  if (!r) r = found?.node.parentElement?.closest('details:not([open])')?.getBoundingClientRect() || null; // 접힌 글 안이면 접힌 줄
  if (!r) return false;
  const by = r.top - Math.max(top, Math.min(y, bottom));
  if (scroller) scroller.scrollTop += by; else window.scrollBy({top: by, behavior: 'instant'});
  return true;
}
