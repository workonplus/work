// NMR1(2026-12-20 사용자 요청 "노트에 저장한 글처럼 댓글 달 수 있게"): 노트 머리(수정 중에는 아래 저장 줄)의 [메모] 아이콘과 그것이 여는 작은 칸.
// 노트 메모 칸은 노트 맨 끝이라 긴 노트에서는 화면 열몇 개 아래에 있었다. 새 메모 칸을 만들지 않고 그 칸(<section data-note-comments>) 하나를
// 여는 동안만 공용 아래 판(bottom-sheet.js) 안으로 옮겨 놓는다 — 메모 부품(memo-thread.js)도 목록·쓰던 글도 하나라 두 자리가 어긋날 수 없다.
//  - 폰·폴드(1100px 미만) = 아래에서 올라오는 판, PC = 같은 판을 아이콘 바로 아래 작은 칸으로(모양은 basket.css .note-memo-sheet).
//  - 닫기(바깥·Esc·뒤로가기·아래로 밀기)는 공용 판 규칙 그대로. 닫으면 칸은 맨 아래 제자리로 돌아간다. 쓰다 만 글은 메모 부품이 원문마다 들고 있다.
//  - 옮긴 동안 원래 자리는 같은 높이로 비워 둔다(페이지 길이·읽던 자리가 그대로).
import {docIconBtn} from './icons.js';
import {openBottomSheet, sheetWide} from './bottom-sheet.js';
import {placeAnchored, clearAnchored, onViewportChange} from './anchored-popup.js';
import {memosOf} from './memo-model.mjs';
import {memosNow, onMemos} from './memo-store.js';

export const noteMemoBtn = () => docIconBtn({icon: 'memo', label: '메모', cls: 'note-memo-btn', attrs: 'data-note-memo aria-haspopup="dialog" aria-expanded="false"'});

// detail = 노트 상세 칸, thread = 그 메모 부품(createMemoThread), noteId() = 지금 연 노트.
export function createNoteMemoPanel({detail, thread, noteId}) {
  let now = null; // {sheet, box, spot, stop}
  // 아이콘의 개수: 칸 크기를 바꾸지 않는 작은 숫자(0이면 아이콘만) — 늦게 온 목록이 옆 단추를 밀지 않는다.
  function paintCount() {
    const id = noteId(), n = id ? memosOf(memosNow(), 'note', id).length : 0;
    for (const b of detail.querySelectorAll('[data-note-memo]')) {
      let num = b.querySelector('.note-memo-n');
      if (!n) { num?.remove(); } else {
        if (!num) { num = document.createElement('span'); num.className = 'note-memo-n'; num.setAttribute('aria-hidden', 'true'); b.append(num); }
        num.textContent = n > 99 ? '99+' : String(n);
      }
      const name = n ? `메모 ${n}` : '메모'; b.setAttribute('aria-label', name); b.title = name;
    }
  }
  // 칸을 제자리로. 판은 닫히는 순간 문서에서 떨어지고 onClose는 뒤로가기가 온 뒤에 불린다 — 그 사이 노트가 다시 그려졌으면(자리 없음) 옛 칸은 버린다.
  function putBack(state) {
    if (state.done) return;
    state.done = true; if (now === state) now = null;
    state.stop(); thread.write(false);
    if (!state.spot.isConnected) return;
    state.spot.replaceWith(state.box); thread.paint();
  }
  function open(trigger) {
    const box = detail.querySelector('[data-note-comments]');
    if (now || !box || !trigger) return;
    const spot = document.createElement('div');
    spot.style.height = `${box.getBoundingClientRect().height}px`; spot.style.marginTop = getComputedStyle(box).marginTop;
    const state = {box, spot, sheet: null, stop: () => {}, done: false}, wide = sheetWide();
    now = state;
    const sheet = state.sheet = openBottomSheet({id: 'noteMemoSheet', className: `note-memo-sheet${wide ? ' is-anchored' : ''}`, label: '메모', trigger, onClose: () => putBack(state)});
    const panel = sheet.panel, body = panel.querySelector('.bottom-sheet-body');
    panel.setAttribute('role', 'dialog'); // 메모 줄 메뉴(row-menu.js)가 이 판 안에 뜨게
    // 글 칸에서 끄는 손짓은 글 고르기다(판 밀어 닫기 아님). PC 작은 칸은 밀어 닫기가 없다.
    body.addEventListener('pointerdown', e => { if (wide || e.target.closest?.('textarea')) e.stopPropagation(); });
    box.replaceWith(spot); body.append(box);
    if (wide) {
      panel.querySelector('.bottom-sheet-handle')?.remove();
      const place = () => placeAnchored(panel, trigger, {maxWidth: 380, maxHeight: Math.round(window.innerHeight * 0.7)});
      const watch = new ResizeObserver(place), off = onViewportChange(place);
      watch.observe(body); place();
      state.stop = () => { watch.disconnect(); off(); clearAnchored(panel); };
    }
    thread.write();
  }
  // leaving = 노트를 닫는 중(노트의 뒤로가기 겹이 이 판의 기록 칸까지 함께 지운다).
  function close({leaving = false} = {}) {
    const state = now; if (!state) return;
    void state.sheet.close({focus: false, fromBack: leaving}); putBack(state);
  }
  onMemos(paintCount);
  window.addEventListener('kptu:view-changed', e => { if (e.detail?.view !== 'basket') close({leaving: true}); });
  return {open, close, paintCount};
}
