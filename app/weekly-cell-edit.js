// WEEKLY-표칸직접고치기(2026-12-05 사용자 요청 "여기 표도 여기 세부내용 표처럼 눌러서 수정하는 걸로 고쳐줘 나머지도"):
// 주간 보고 표(1. 요청사항 1)~3)·2. 1) 요약 표)의 칸을 줄 끝 ⋯ [수정] 창 없이, 2. 2) 세부 내용 표(weekly-detail-tables.js)처럼 눌러서 그 자리에서 고친다.
// 이 모듈은 그 칸 하나의 동작을 한 곳에서 맡는다(표마다 따로 만들지 않음).
// - 칸 = 글만큼 늘어나는 글상자(auto-grow.js). 눌러서 바로 쓴다(빈 칸은 흐린 칸 이름).
// - 저장: 칸을 떠날 때(바깥 누름·Tab) 또는 Enter(Shift+Enter = 줄바꿈, 한 줄 칸은 줄바꿈 없음). 한글 조합 중 Enter는 저장하지 않는다. Esc = 쓰던 글을 버리고 원래 글로.
// - 저장은 서버 저장(각 표의 기존 길 changeWeekDocs 등) — 이 모듈은 브라우저 저장소에 아무것도 두지 않는다. 글은 로그에 쓰지 않는다.
// - 저장은 한 번에 하나씩 차례로(serial). 앞 저장이 도는 동안 떠난 칸의 글은 버리지 않고 이어서 저장한다.
// - 저장 뒤 표를 다시 그려도 쓰던 칸의 초점·글·커서는 그대로(holdCell).
// - 칸 A 를 고치다 칸 B 를 누르면(마우스·터치·Tab): 저장은 A 를 떠나는 순간(focusout)에 시작하고, 그때 초점이 가는 칸 B 의 이름을 적어 둔다(carry).
//   표를 다시 그려 B 가 새 칸으로 바뀌어도 holdCell 이 그 이름으로 새 B 에 초점을 준다 — 한 번 누름으로 B 가 열린다(원인: 전에는 change 에서 바로 저장·다시 그려
//   초점이 가기 전에 B 가 표에서 사라졌고, 초점이 화면 바탕으로 갔다).
// - 다시 그리기가 쓰던 칸을 문서에서 떼어 내도(저장 답·다른 읽기가 도착해 표를 다시 그림) 그것은 '칸을 떠남'이 아니다(STAB-흔들림 3654).
//   크롬은 초점 있는 칸을 떼어 낼 때 change·focusout 을 보내는데, 전에는 이것을 떠남으로 받아 쓰던 글을 저장하고 새 줄을 닫아 버렸다
//   (쓰는 중에 줄이 저절로 저장되고 커서가 빠짐). 다시 그리는 쪽이 holdCell 로 잡아 둔 자리 안의 칸은 그동안 저장하지 않고,
//   holdCell 이 쓰던 글·초점·커서를 새 칸으로 옮긴다. 저장할 글인지는 칸을 떠날 때 원래 글(data-wce-orig)과 지금 글을 비교해 정한다
//   (옮겨 받은 새 칸도 떠날 때 그대로 저장된다).
// - 앞 저장이 도는 동안 고친 칸(STAB-주간표저장): 저장은 '줄 id + 바뀐 칸'만 들고 차례를 기다리고, 차례가 오면 그때의 줄에 그 칸만 얹는다(누를 때의
//   옛 줄로 다른 칸을 덮지 않음). 기다리는 글은 pendingEdits 가 들고 있어 그동안 다시 그려도 옛 글로 돌아가 보이지 않는다. 새 줄은 열 때 받은 id 그대로
//   저장해, 저장하는 중에 다시 고친 글이 둘째 줄이 되거나 사라지지 않고 그 줄에 이어진다.
import {oneLine} from './auto-grow.js';

// 칸을 떠나며 초점이 옮겨 가는 칸 이름(저장 때문에 표를 다시 그리는 동안만). 누름·키·초점이 새로 생기면 지운다.
let carry = null;
const watched = new WeakSet();
function watch(doc) {
  if (!doc || watched.has(doc)) return;
  watched.add(doc);
  for (const type of ['focusin', 'pointerdown', 'keydown']) doc.addEventListener(type, () => { carry = null; }, true);
}
export const carriedCellKey = () => carry;
export const cellIdOf = key => `wce-${key}`.replace(/[^A-Za-z0-9_-]/g, '-');

export const CELL = Object.freeze({
  saving:'저장하는 중…',
  saveFailed:'저장하지 못했어요. 잠시 뒤 다시 해 주세요.',
  missed:'앞 칸은 저장하지 못했어요. 다시 써 주세요.',
});

// 저장을 한 줄로 세운다: run(fn) → 앞 것이 끝난 뒤 fn 을 돌리고 그 결과를 돌려준다(앞 것이 실패해도 이어서).
export function serial() {
  let tail = Promise.resolve();
  return fn => { const next = tail.then(fn, fn); tail = next.catch(() => {}); return next; };
}

// 저장을 기다리는 칸 글(줄 id → 바뀐 칸들). 화면 메모리뿐. add(id, patch) → 끝났을 때 부를 함수, over(id, row) → 기다리는 글을 얹은 보이는 줄.
// 끝났을 때 부르는 함수에 true를 주면 '못 저장한 칸'으로 적는다. missed() = 줄 선 저장 가운데 못 저장한 칸이 남았나 — 뒤 칸이 저장돼도 실패 안내를 지우지 않게.
// 그 칸이 다시 저장되거나, 기다리는 저장이 없을 때(안내를 본 뒤) 새로 고치면 비운다.
export function pendingEdits() {
  const waiting = new Map(), missed = new Set();
  return {
    add(id, patch) {
      if (!waiting.size) missed.clear();
      const cells = Object.keys(patch).map(k => `${id}|${k}`), list = waiting.get(id) ?? []; list.push(patch); waiting.set(id, list);
      return (failed = false) => {
        const at = list.indexOf(patch); if (at >= 0) list.splice(at, 1); if (!list.length && waiting.get(id) === list) waiting.delete(id);
        for (const cell of cells) if (failed === true) missed.add(cell); else missed.delete(cell);
      };
    },
    any:() => waiting.size > 0,
    missed:() => missed.size > 0,
    over:(id, row) => (waiting.has(id) ? Object.assign({}, row, ...waiting.get(id)) : row),
  };
}

// 칸 하나. key = 칸 이름(다시 그린 뒤 같은 칸을 찾는 열쇠, 줄 id + 칸), onCommit(value, el) = 바뀐 글을 넘긴다(같은 글이면 부르지 않음).
// single = 한 줄 칸(줄바꿈 없음). cls = 표 쪽 모양 이름.
export function cellField(doc, {value = '', key, label = '', max = 0, placeholder = '', single = true, cls = '', onCommit}) {
  const t = doc.createElement('textarea');
  t.className = `wce-input${cls ? ` ${cls}` : ''}`; t.rows = 1; t.dataset.autogrow = ''; t.autocomplete = 'off';
  t.dataset.wceCell = ''; if (key) { t.dataset.wceKey = key; t.id = cellIdOf(key); }
  watch(doc);
  if (max) t.maxLength = max;
  t.placeholder = placeholder || label; if (label) t.setAttribute('aria-label', label);
  t.value = value ?? ''; t.dataset.wceOrig = t.value;
  t.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); t.value = t.dataset.wceOrig; t.blur(); }
    else if (event.key === 'Enter') {
      if (event.shiftKey && !single) return; // 줄바꿈
      event.preventDefault(); t.blur();
    }
  });
  // 칸을 떠나는 순간(focusout)에 원래 글과 다르면 저장을 시작한다 — 그때 어느 칸으로 가는지(relatedTarget)를 알아 다시 그린 뒤에도 그 칸을 연다.
  // 다시 그리기가 떼어 내는 칸(holdCell 로 잡은 자리 안)은 떠남이 아니다 — 저장하지 않고 holdCell 이 글을 새 칸으로 옮긴다.
  t.addEventListener('focusout', event => {
    if (redrawing(t)) return;
    const next = single ? oneLine(t.value) : t.value;
    if (next === t.dataset.wceOrig) return;
    carry = event.relatedTarget?.dataset?.wceKey || null;
    onCommit?.(next, t);
    t.dispatchEvent(new CustomEvent('wce-commit', {bubbles:true, detail:{value:next}}));
  });
  return t;
}

// 지금 다시 그리는 자리들(holdCell 부터 되살리기까지 — 같은 작업 안). 그 안의 칸이 떼어지며 오는 focusout 은 떠남이 아니다.
const holding = new Set();
const redrawing = t => { for (const r of holding) if (r.contains(t)) return true; return false; };
// MF2(요청 3943): 공용 칸 부품이 아닌 칸(2. 1) 요약표 [수정] 글상자처럼 부품이 통째로 옮겨 붙는 칸)도 같은 규칙을 쓰게 연다 —
// 다시 그리기가 떼었다 다시 붙이는 동안 오는 focusout 은 '칸을 떠남'이 아니다.
export const cellRedrawing = redrawing;

// 쓰던 칸(초점·아직 저장 안 한 글·커서)을 잡아 두었다가 다시 그린 뒤 되살린다. root = 다시 그릴 자리.
// 돌려준 함수(되살리기)를 부를 때까지 root 안의 칸은 떼어져도 저장하지 않는다. 되살리기를 못 불러도 이번 작업이 끝나면 풀린다.
export function holdCell(root) {
  if (root) { holding.add(root); queueMicrotask(() => holding.delete(root)); }
  const done = restore => () => { if (root) holding.delete(root); restore(); };
  return done(holdRestore(root));
}
function holdRestore(root) {
  const doc = root?.ownerDocument, at = doc?.activeElement;
  // 다른 칸으로 옮겨 가는 중이면(carry) 그 칸 이름으로, 아니면 지금 쓰던 칸으로.
  const going = carry;
  if (going) {
    return () => {
      const back = root.querySelector(`[data-wce-key="${CSS.escape(going)}"]`);
      if (!back || back === doc.activeElement) return;
      back.focus({preventScroll:true});
      try { const end = back.value?.length ?? 0; back.setSelectionRange(end, end); } catch { /* 글 칸이 아님(날짜 칸) */ }
    };
  }
  // data-wce-cell 은 값이 빈 표시라('') 있는지로 본다 — 전에는 빈 값을 '없음'으로 읽어 쓰던 칸을 한 번도 잡지 못했다.
  if (!at || !root.contains(at)) return () => {};
  if (at.dataset?.wceCell === undefined || !at.dataset.wceKey) {
    // 날짜·고르기 칸(글 칸이 아닌 표 칸)은 새로 그린 같은 이름 칸으로 초점만 돌려준다.
    const moved = keepMoved(doc, root, at), key = at.dataset?.wceKey;
    return !key ? moved : () => { if (at.isConnected) return moved(); if (!doc.activeElement || doc.activeElement === doc.body) root.querySelector(`[data-wce-key="${CSS.escape(key)}"]`)?.focus({preventScroll:true}); };
  }
  // 고치지 않은 칸(눌러만 둔 칸)은 초점만 돌려준다 — 옛 글을 옮기면 방금 저장된 새 글을 옛 글로 덮고, 떠날 때 그 옛 글이 저장된다.
  const key = at.dataset.wceKey, value = at.value, typed = value !== at.dataset.wceOrig, pos = [at.selectionStart, at.selectionEnd];
  return () => {
    const back = root.querySelector(`[data-wce-key="${CSS.escape(key)}"]`);
    if (!back) return;
    // 그리는 쪽이 새 칸에 먼저 초점을 주었어도(새 줄 첫 칸 등) 쓰던 글은 옮긴다.
    if (typed && back.value !== value) back.value = value;
    if (back !== doc.activeElement) back.focus({preventScroll:true});
    try { back.setSelectionRange(pos[0], pos[1]); } catch { /* 글 칸이 아님 */ }
  };
}

// MF2(요청 3943): 다시 그리기가 새로 만들지 않고 그대로 옮겨 붙이는 칸(2. 1) 요약표 부품 안 [수정] 글상자 등)은 떼어질 때 초점·커서만 잃는다.
// 같은 칸이 다시 붙어 있고 초점이 화면 바탕으로 빠졌으면 그 칸으로 초점·커서를 돌려준다(새로 그려 사라진 칸은 건드리지 않음).
function keepMoved(doc, root, at) {
  const sel = doc.getSelection?.(), range = sel && sel.rangeCount && at.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  const pos = typeof at.selectionStart === 'number' ? [at.selectionStart, at.selectionEnd] : null;
  return () => {
    if (!at.isConnected || !root.contains(at) || (doc.activeElement && doc.activeElement !== doc.body)) return;
    at.focus({preventScroll:true});
    try {
      if (pos) at.setSelectionRange(pos[0], pos[1]);
      else if (range && at.contains(range.startContainer)) { const s = doc.getSelection(); s.removeAllRanges(); s.addRange(range); }
    } catch { /* 커서를 둘 수 없는 칸 */ }
  };
}

// 되돌리기 기록(PC Ctrl+Z, 작은 알림 없이 기록만 — small-notice.js recordUndo). undo 는 앞 글로 다시 저장하는 함수.
export function offerCellUndo(label, undo) {
  // 화면 모듈(small-notice.js)은 필요할 때 불러온다(이 모듈은 node 시험에서도 읽힌다).
  void import('./small-notice.js').then(m => m.recordUndo({label, undo:async () => { await undo(); return {silent:true}; }})).catch(() => { /* 기록만 못 남김 */ });
}
