// 뒤에서 온 드라이브 쪽 일로 업무 자료 목록을 다시 그릴 때, 보고 있던 줄이 화면의 같은 높이에 남게 한다(5481번 PR 뒤 고침).
// 까닭: 목록은 통째로 새로 그려져(innerHTML) 브라우저가 스스로 자리를 맞출 줄이 없어진다 → 위에 줄이 하나 늘면 보던 줄이 그만큼 내려갔다.
// 사진(photos.js keepPlace)과 같은 방법: 그리기 앞뒤로 줄의 화면 위치를 재서 다른 만큼만 굴린다. 브라우저가 맞춘 만큼은 잰 값에 이미 들어 있다. 지연·되풀이 없음(그리기 바로 뒤 한 번).
// 기준 줄 = 초점이 있는 자료·노트 줄, 없으면 화면 가운데에 가장 가까운 줄(없어졌으면 그다음 가까운 줄). 맨 위를 보고 있으면(굴리지 않음) 새 줄이 그대로 보이게 둔다.
const ROWS = '[data-lu-document],[data-lu-note],[data-lu-node]>summary,[data-lu-nav]';
const keyOf = el => { const d = el.matches('summary') ? el.parentElement.dataset : el.dataset; return d.luDocument ? 'd' + d.luDocument : d.luNote ? 'n' + d.luNote : 'f' + (d.luNode ?? d.luNav); };
// 두 칸 보기(PC·펼친 폴드)는 칸마다 따로 굴러가고(.lu-pane-list) 그릴 때 그 칸째 새로 생긴다 → 칸마다 따로 재고, 그린 뒤에는 같은 번호의 새 칸을 굴린다.
const PANE = '.lu-pane-list';
const regionsOf = list => { const panes = [...list.querySelectorAll(PANE)]; return panes.length ? panes.map(el => ({el, id: el.closest('[data-lu-pane-i]')?.dataset.luPaneI ?? ''})) : [{el: list, id: null}]; };

/** 목록을 굴리는 칸 가운데 지금 내려가 있는 가장 안쪽 것(두 칸의 한 칸·높이를 정한 목록 칸·앱 틀) 또는 null(모두 맨 위). */
export function scrolledBoxOf(el) {
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    if (p.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  const page = document.scrollingElement;
  return page?.scrollTop > 0 ? page : null;
}
// 그 칸에서 지금 보이는 줄: 열쇠 → {화면 높이, 가운데에서 먼 정도}. 칸 밖으로 굴러 나간 줄은 보이는 줄이 아니다.
function seenRows(region, box) {
  const clip = box === document.scrollingElement ? null : box.getBoundingClientRect();
  const top = Math.max(0, clip?.top ?? 0), bottom = Math.min(innerHeight, clip?.bottom ?? innerHeight), middle = (top + bottom) / 2, seen = new Map();
  for (const el of region.querySelectorAll(ROWS)) {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > top && r.top < bottom && !seen.has(keyOf(el))) seen.set(keyOf(el), {top: r.top, far: el === document.activeElement && !el.matches('summary,[data-lu-nav]') ? -1 : Math.abs((r.top + r.bottom) / 2 - middle)});
  }
  return seen;
}
/** draw()를 부르고, 그 앞뒤로 보던 줄의 높이를 맞춘다(두 칸이면 칸마다). 화면에 목록이 안 보이거나 맨 위면 그냥 그린다. */
export function keepRow(draw, list = document.querySelector('#documentList')) {
  const was = [], all = list ? regionsOf(list) : [];
  // 두 칸은 스스로 굴러가는 칸이 하나라도 있으면 그 칸만 굴린다. 맨 위인 칸 때문에 바깥 화면까지 굴리면 다른 칸에서 보던 줄이 밀린다.
  const inner = all.some(({el, id}) => id !== null && el.scrollHeight > el.clientHeight + 1);
  for (const {el, id} of all) { const box = inner ? (el.scrollTop > 0 ? el : null) : scrolledBoxOf(el); if (box) was.push({id, own: box === el, box, seen: seenRows(el, box)}); }
  const done = draw();
  if (!was.length) return done;
  const regions = new Map(regionsOf(list).map(r => [r.id, r.el])), moved = new Set();
  for (const {id, own, box, seen} of was) {
    const region = regions.get(id);
    if (!region) continue; // 그 사이 한 칸 ↔ 두 칸으로 바뀜
    const now = new Map();
    for (const el of region.querySelectorAll(ROWS)) if (el.getBoundingClientRect().height && !now.has(keyOf(el))) now.set(keyOf(el), el);
    const spot = [...seen].sort((a, b) => a[1].far - b[1].far).find(([key]) => now.has(key)), at = own ? region : box;
    if (!spot || moved.has(at)) continue; // 두 칸이 바깥 틀 하나로 함께 굴러가면 한 번만
    moved.add(at);
    const dy = now.get(spot[0]).getBoundingClientRect().top - spot[1].top;
    if (Math.abs(dy) >= 1) at.scrollTop += dy;
  }
  return done;
}
