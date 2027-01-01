// 새로 쓰는 아래 판의 '쓰던 것이 있나'(요청 5553번) — bottom-sheet.js의 dirty로 준다. 글 칸·고른 칩·고른 사진을 견주고 찾기 칸과 저절로 들어온 그림(data-auto)은 뺀다. 화면 메모리만.
// 닫는 길 네 가지(뒤로가기·바깥 누르기·밀기·Esc)와 판의 ✕(leave)가 먼저 [머물기]·[닫기]를 묻는다. 저장한 뒤·[취소]는 close(묻지 않음).
import {askDrop} from './bottom-sheet.js';
export const writtenKey = box => JSON.stringify([...box.querySelectorAll('input:not([type=search],[type=file]),textarea,select,[aria-pressed],img[src^="blob:"]:not([data-auto])')].map(el => el.getAttribute('aria-pressed') ?? (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value ?? el.src)));
/** 처음 부른 때(판이 첫 모양을 다 채운 바로 뒤)와 달라졌나. */
export function written() {
  let start = null;
  return panel => { const now = writtenKey(panel); start ??= now; return now !== start; };
}
/** 아래 판이 아닌 <dialog> 창(사진 설명·사진 정보 수정·폰 공유)도 같은 물음으로 닫는다. dirty() = 쓰던 것이 있나, busy() = 저장 중(닫지 않음), close() = 묻지 않고 닫기.
 *  leave = ✕·바깥·Esc, byLayer = 뒤로가기(KPTURouter.layer의 close가 부른다 — 물음은 라우터가 띄운다). 바깥 누르기는 onBackdrop. */
export function dialogLeave(dialog, {dirty, busy = () => false, close}) {
  let asking = false, skip = false;
  const spot = () => { const at = document.activeElement; return at !== dialog && dialog.contains(at) ? at : dialog.querySelector('button'); };
  async function leave() {
    if (asking || busy()) return;
    if (dirty()) {
      asking = true; let yes = false;
      try { yes = await askDrop(spot()); } finally { asking = false; }
      if (!yes || busy()) return;
    }
    close();
  }
  // 물음을 닫은 바깥 누름이 이어서 창까지 닫거나 또 묻지 않게. 물음은 document에서 먼저 닫히므로 그 앞(window)에서 본다(라우터가 띄운 물음도 같다).
  window.addEventListener('pointerdown', () => { if (dialog.open) skip = !!dialog.querySelector('.kptu-ask'); }, true);
  // 브라우저가 바로 닫은 때(안드로이드 뒤로가기 거듭): 쓰던 것이 있거나 저장 중이면 다시 편다.
  dialog.addEventListener('close', () => { if (dialog.open) return; if (busy() || dirty()) dialog.showModal(); void leave(); });
  return {
    leave: () => void leave(),
    onBackdrop: () => { if (!skip) void leave(); },
    byLayer: ({ask} = {}, gone = () => {}) => {
      if (busy()) return false;
      if (dirty()) { spot()?.focus({preventScroll: true}); if (!ask?.('쓰던 내용을 저장하지 않고 닫을까요?')) return false; } // 물음이 이 창 안에 뜨게 초점을 창 안에
      gone(); close(); return true; // gone = 뒤로가기가 이미 떠난 겹을 잊는다
    },
  };
}
