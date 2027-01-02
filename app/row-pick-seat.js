// 줄 밀기·꾹 누르기로 연 고르기 막대(row-swipe.js)의 자리를 잡는다. 값은 row-swipe.css가 여백으로 쓴다.
// 막대는 흐름에서 자리를 차지하지 않는다(요청 5553번: 맨 위에서 고르면 줄이 막대만큼 내려갔다): 첫 줄 위의 머리 자리(거르기·묶음 이름)에 겹쳐 서고,
// 그 자리가 막대보다 낮으면 모자란 만큼만 목록 위로 올라선다. 따로 구르는 칸 안은 위로 나갈 수 없으므로 자리가 모자라면 전처럼 흐름 안에 선다.
const BAR_MIN = 180; // [전체 선택]과 단추 하나가 글자까지 한 줄에 서는 폭
const COVER_OK = '[role="radiogroup"],[role="tablist"],.ds-seg,.ds-chip,button[aria-expanded]:not(.icon-btn)';
const covered = (b, row) => {
  const modal = b.closest('.modal'), r = b.getBoundingClientRect();
  return [...(modal || document.querySelector('#appView') || document).querySelectorAll('input:not([type="checkbox"],[type="file"]),textarea,select,button,[contenteditable="true"]')].filter(el => {
    const e = el.getBoundingClientRect();
    return e.width > 0 && e.height > 0 && e.top < r.bottom - 1 && e.bottom > r.top + 1 && e.left < r.right - 1 && e.right > r.left + 1
      && !b.contains(el) && !el.closest(COVER_OK) && !el.closest(row) && el.closest('.modal') === modal && el.checkVisibility?.({visibilityProperty: true}) !== false;
  });
};
// y = 막대를 앉히기 전의 굴린 자리, root = 목록, row = 줄 선택자
export function overlay(b, box, pane, y, {root, row}) {
  const first = [...root.querySelectorAll(row)].find(el => el.getClientRects().length), high = b.offsetHeight, at = el => el.getBoundingClientRect().top;
  const side = (start, end) => { b.style.setProperty('--row-pick-start', `${start}px`); b.style.setProperty('--row-pick-end', `${end}px`); };
  const put = (up, down) => { b.style.setProperty('--row-pick-up', `${up}px`); b.style.setProperty('--row-pick-down', `${down}px`); };
  const room = first ? at(first) - at(box) + (pane ? box.scrollTop : 0) : 0;
  if (!first || (pane && room < high)) { put(0, 0); side(0, 0); return; }
  const scroller = pane || document.scrollingElement; scroller.style.overflowAnchor = 'none'; // 재는 사이 브라우저가 굴린 자리를 맞추려 들지 않게
  b.style.position = 'absolute'; const bare = at(first); // 막대가 없을 때의 줄 자리
  b.style.position = 'relative'; // 붙어 있는(sticky) 동안에도 제자리를 잰다
  let up = 0, down = -high; put(up, down); side(0, 0);
  // 이웃 여백과 겹치거나(collapse) 틈(gap)이 있는 칸은 값대로 움직이지 않아 잰 만큼 고친다(보통 한두 번이면 맞는다). want = 막대 위 끝(null = 목록 맨 위 그대로).
  const settle = want => {
    for (let n = 0; n < 4; n++) {
      const off = at(first) - bare, lift = want === null ? 0 : Math.round(want - at(b));
      if (Math.abs(off) < .5 && !lift) break;
      up += lift; down -= off + lift; put(up, down);
    }
    const off = at(first) - bare; if (off) put(up, down -= off);
  };
  // 머리 한 줄(묶음 이름)뿐이거나 그보다 좁으면 첫 줄 바로 위에 맞춘다 — 목록 맨 위에 맞추면 막대 아래로 머리 글자가 조금 비어져 나온다.
  settle(room < high * 1.5 ? bare - high : null);
  // 적는 칸·[+] 같은 단추는 덮지 않는다(거르기 단추와 접는 묶음 이름은 덮어도 된다 — 고르는 동안 쓰지 않는다).
  const hits = covered(b, row);
  if (hits.length) {
    const all = b.getBoundingClientRect(), on = hits.map(el => el.getBoundingClientRect());
    const left = Math.min(...on.map(r => r.left)) - 4 - all.left, right = all.right - Math.max(...on.map(r => r.right)) - 4;
    const head = pane || b.closest('.modal') ? null : [...document.querySelectorAll('.mobile-shell-header')].find(el => el.getClientRects().length);
    if (Math.max(left, right) >= BAR_MIN) { if (right > left) side(Math.ceil(all.width - right), 0); else side(0, Math.ceil(all.width - left)); } // 이름 옆 [+]만 걸리면 그 옆의 넓은 쪽에만
    else if (head) { const r = head.getBoundingClientRect(); settle(Math.round(r.top + (r.height - high) / 2)); } // 적는 칸이 목록 바로 위면 화면 맨 위 머리 줄과 자리를 바꿔 선다(내리면 전처럼 화면 위에 붙는다)
    else put(0, 0); // 비켜 설 곳이 없으면 흐름 안에 선다
  }
  b.style.position = ''; if (scroller.scrollTop !== y) scroller.scrollTop = y;
  scroller.style.overflowAnchor = '';
}
