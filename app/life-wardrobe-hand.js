// 생활 › 옷장의 펼친 코디를 손으로 옮기고 돌리기(요청 4756번, 확정 예시 docs/design/approved/wardrobe-lay/index.html, 설계 docs/design/wardrobe-outfit.md 2-1절).
// - 손가락·펜: 한 번 눌러 고른 옷만 움직인다. 고른 옷 위에서 시작한 한 손가락 = 옮기기, 고른 옷 위나 바로 옆에서 시작한 두 손가락 = 비틀어 돌리기(가운데를 따라 옮겨지기도 함).
//   옷이 잡히면 그 손짓을 통째로 맡아(preventDefault·stopPropagation) 화면 확대·벌 넘기기·탭 밀기·아래로 당기기가 함께 움직이지 않는다. 고르지 않은 옷·빈 곳에서 시작한 손짓은 그대로 지나간다(화면 내리기·벌 넘기기).
// - 마우스: 고르지 않아도 끌기 = 옮기기(화면 내리기와 부딪히지 않는다). 그림을 크게 보는 동안(.is-zoomed, life-wardrobe-zoom.js)에는 손가락처럼 고른 옷만 — 나머지 끌기는 큰 그림 안 옮기기다. 방향은 고른 옷 위의 작은 손잡이(createTurn).
// 안 움직이고 떼면 누름(click)이다. 그리기는 hit·set(life-wardrobe-flat.js), 저장은 done이 맡는다.
const MOVED = 5, BESIDE = 14, DEG = 180 / Math.PI;
const between = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// {box(받는 칸), target(닿은 요소, 손가락인가) → 옮길 수 있는 그림 요소 또는 null, hit(그림, x, y) → {id, row}|null, near(그림, 옷 줄, x, y, 넉넉히) → 그 옷 위(옆)인가, chosen(그림) → 고른 옷 줄|null, set(그림, id, {x, y, r}), start(그림, id), done(그림, id, 움직였나)}
// 돌려주는 것: takes(event) = 이 손가락·마우스를 여기서 맡나(맡기 전에 물어봐도 된다).
export function bindHands({box, target, hit, near, chosen, set, start, done}) {
  let g = null, eat = false; // g = 지금 잡은 옷, eat = 끈 뒤에 따라오는 click 하나
  // 손가락 수가 바뀔 때마다 지금 자리에서 다시 잰다(튀지 않게).
  const mid = list => (list.length > 1 ? {x: (list[0].x + list[1].x) / 2, y: (list[0].y + list[1].y) / 2, a: Math.atan2(list[1].y - list[0].y, list[1].x - list[0].x)} : {...list[0], a: 0});
  const base = list => { const m = mid(list); Object.assign(g, {n: list.length, sx: m.x, sy: m.y, last: m.a, twist: 0, from: {...g.now}}); };
  function begin(el, row, list) { const r = el.querySelector('.lo-laid').getBoundingClientRect(); g = {el, id: row.id, now: {x: row.x, y: row.y, r: row.r}, unit: 100 / r.width, moved: list.length > 1}; el.loHeld = true; base(list); if (g.moved) lift(); }
  const lift = () => { g.moved = true; g.el.classList.add('is-held'); start(g.el, g.id); };
  function move(list) {
    const m = mid(list); if (!g.moved && Math.hypot(m.x - g.sx, m.y - g.sy) < MOVED) return;
    if (!g.moved) lift();
    if (g.n > 1) { g.twist += between(m.a, g.last); g.last = m.a; }
    g.now = set(g.el, g.id, {x: g.from.x + (m.x - g.sx) * g.unit, y: g.from.y + (m.y - g.sy) * g.unit, r: g.from.r + g.twist * DEG});
  }
  function finish() { const {el, id, moved} = g; g = null; el.loHeld = false; el.classList.remove('is-held'); done(el, id, moved); return moved; }

  // ---------- 손가락 ----------
  const own = e => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); };
  const points = (e, el) => [...e.touches].filter(t => target(t.target, true) === el).slice(0, 2).map(t => ({x: t.clientX, y: t.clientY, on: t.target}));
  // 손가락이 고른 옷을 잡았나: 하나면 그 옷이 보이는 곳(투명한 곳은 다른 옷이 없을 때)이나 그 옷의 이름표, 둘이면 하나라도 그 옷 위·바로 옆.
  const holds = (el, row, list) => list.some(p => { if (!el.contains(p.on) && !p.on.contains(el)) return true; if (list.length > 1) return near(el, row, p.x, p.y, BESIDE); const top = hit(el, p.x, p.y); return top ? top.row === row : near(el, row, p.x, p.y, 0); });
  const grab = e => { const el = target(e.target, true), row = el && chosen(el), list = row && points(e, el); return row && e.cancelable && e.touches.length <= 2 && list.length === e.touches.length && holds(el, row, list) ? {el, row, list} : null; };
  box.addEventListener('touchstart', e => {
    if (g) { own(e); if (g.hand) { const list = points(e, g.el); if (list.length > 1 && !g.moved) lift(); if (list.length) base(list); } return; }
    const got = grab(e); if (!got) return; const {el, row, list} = got;
    own(e); begin(el, row, list); g.hand = true; g.tap = list[0];
  }, {passive: false});
  box.addEventListener('touchmove', e => { if (!g?.hand) return; own(e); const list = points(e, g.el); if (list.length) { if (list.length !== g.n) base(list); move(list); } }, {passive: false});
  for (const type of ['touchend', 'touchcancel']) box.addEventListener(type, e => {
    if (!g?.hand) return; const twice = e.defaultPrevented; own(e); const {el, tap} = g, list = points(e, el); // twice = 두 번 톡으로 이미 쓴 손가락(그림 크게 보기) if (list.length) { base(list); return; }
    // 손짓을 맡으면 브라우저가 click을 보내지 않는다 — 안 움직이고 뗀 것은 여기서 누름으로 잇는다.
    if (!finish() && type === 'touchend' && !twice) (el.contains(tap.on) || tap.on.contains(el) ? el : tap.on).dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, detail: 1, clientX: tap.x, clientY: tap.y}));
  }, {passive: false});

  // ---------- 마우스(펜은 손가락처럼 고른 옷만) ----------
  const press = e => { const el = target(e.target, false), got = el && hit(el, e.clientX, e.clientY); return got && ((e.pointerType === 'mouse' && !el.closest('.is-zoomed')) || got.row === chosen(el)) ? {el, row: got.row} : null; };
  box.addEventListener('pointerdown', e => {
    eat = false; if (e.pointerType === 'touch' || e.button !== 0 || g) return;
    const got = press(e); if (!got) return;
    begin(got.el, got.row, [{x: e.clientX, y: e.clientY}]); g.pointer = e.pointerId;
  });
  window.addEventListener('pointermove', e => { if (g && !g.hand && e.pointerId === g.pointer) move([{x: e.clientX, y: e.clientY}]); });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => { if (g && !g.hand && e.pointerId === g.pointer) { eat = finish() && type === 'pointerup'; if (eat) setTimeout(() => { eat = false; }); } });
  window.addEventListener('click', e => { if (eat) { eat = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  return {takes: e => !!g || !!(e.touches ? grab(e) : press(e))};
}

// 고른 옷 위의 돌리기 손잡이(마우스로 고를 때만). center() = 옷 가운데(화면 기준), angle() = 지금 방향, set(방향), start(), done().
export function createTurn({center, angle, set, start, done}) {
  const el = document.createElement('button'); el.type = 'button'; el.className = 'lo-turn'; el.dataset.loKeep = ''; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', '방향'); el.setAttribute('aria-valuemin', '-180'); el.setAttribute('aria-valuemax', '180'); el.textContent = '↻';
  let t = null; const at = e => { const c = center(); return Math.atan2(e.clientY - c.y, e.clientX - c.x); };
  el.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); t = {last: at(e), r: angle()}; start(); });
  el.addEventListener('pointermove', e => { if (!t) return; const a = at(e); t.r += between(a, t.last) * DEG; t.last = a; set(t.r); });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => { if (t) { t = null; done(); } });
  el.addEventListener('click', e => e.stopPropagation());
  el.addEventListener('keydown', e => { const step = {ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5}[e.key]; if (!step) return; e.preventDefault(); e.stopPropagation(); start(); set(angle() + step); done(); });
  return el;
}
