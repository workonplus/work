// 뒤에서 온 드라이브 쪽 일로 업무 자료 목록을 다시 그릴 때, 보고 있던 줄이 화면의 같은 높이에 남게 한다(5481번 PR 뒤 고침).
// 까닭: 목록은 통째로 새로 그려져(innerHTML) 브라우저가 스스로 자리를 맞출 줄이 없어진다 → 위에 줄이 하나 늘면 보던 줄이 그만큼 내려갔다.
// 사진(photos.js keepPlace)과 같은 방법: 그리기 앞뒤로 줄의 화면 위치를 재서 다른 만큼만 굴린다. 브라우저가 맞춘 만큼은 잰 값에 이미 들어 있다. 지연·되풀이 없음(그리기 바로 뒤 한 번).
// 기준 줄 = 초점이 있는 자료·노트 줄, 없으면 화면 가운데에 가장 가까운 줄(없어졌으면 그다음 가까운 줄). 맨 위를 보고 있으면(굴리지 않음) 새 줄이 그대로 보이게 둔다.
const ROWS = '[data-lu-document],[data-lu-note],[data-lu-node]>summary,[data-lu-nav]';
const keyOf = el => { const d = el.matches('summary') ? el.parentElement.dataset : el.dataset; return d.luDocument ? 'd' + d.luDocument : d.luNote ? 'n' + d.luNote : 'f' + (d.luNode ?? d.luNav); };

/** 목록을 굴리는 칸(높이를 정한 목록 칸·앱 틀) 또는 null. */
export function scrollBoxOf(el) {
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return document.scrollingElement;
}
/** draw()를 부르고, 그 앞뒤로 보던 줄의 높이를 맞춘다. 화면에 목록이 안 보이거나 맨 위면 그냥 그린다. */
export function keepRow(draw, list = document.querySelector('#documentList')) {
  const box = list && scrollBoxOf(list);
  if (!box || box.scrollTop <= 0) return draw();
  const middle = innerHeight / 2, seen = new Map();
  for (const el of list.querySelectorAll(ROWS)) {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > 0 && r.top < innerHeight && !seen.has(keyOf(el))) seen.set(keyOf(el), {top: r.top, far: el === document.activeElement && !el.matches('summary,[data-lu-nav]') ? -1 : Math.abs((r.top + r.bottom) / 2 - middle)});
  }
  const done = draw();
  const now = new Map();
  for (const el of list.querySelectorAll(ROWS)) if (el.getBoundingClientRect().height && !now.has(keyOf(el))) now.set(keyOf(el), el);
  const spot = [...seen].sort((a, b) => a[1].far - b[1].far).find(([key]) => now.has(key));
  if (spot) {
    const dy = now.get(spot[0]).getBoundingClientRect().top - spot[1].top;
    if (Math.abs(dy) >= 1) box.scrollTop += dy;
  }
  return done;
}
