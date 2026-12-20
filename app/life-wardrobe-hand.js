// 생활 › 옷장의 펼친 코디를 손으로 옮기고 돌리기(요청 4756번, 확정 예시 docs/design/approved/wardrobe-lay/index.html, 설계 docs/design/wardrobe-outfit.md 2-1절).
// - 손가락: 옷 위에서 시작한 한 손가락 = 옮기기, 두 손가락 = 비틀어 돌리기(가운데를 따라 옮겨지기도 함). 둘째 손가락은 그림 어디에 놓아도 된다.
//   옷이 잡히면 그 손짓을 통째로 맡아(preventDefault·stopPropagation) 화면 확대·벌 넘기기·탭 밀기·아래로 당기기가 함께 움직이지 않는다. 빈 곳에서 시작한 손짓은 그대로 지나간다.
// - 마우스·펜: 끌기 = 옮기기. 방향은 고른 옷 위의 작은 손잡이(turnBy).
// 안 움직이고 떼면 누름(click)이다. 그리기는 hit·set(life-wardrobe-flat.js), 저장은 done이 맡는다.
const MOVED = 5, DEG = 180 / Math.PI;
const between = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// {box(받는 칸), target(닿은 요소) → 옮길 수 있는 그림 요소 또는 null, hit(그림, x, y) → {id, row}|null, chosen(그림) → 고른 옷 줄|null, set(그림, id, {x, y, r}), start(그림), done(그림, id, 움직였나)}
export function bindHands({box, target, hit, chosen, set, start, done}) {
  let g = null, eat = false; // g = 지금 잡은 옷, eat = 끈 뒤에 따라오는 click 하나
  // 손가락 수가 바뀔 때마다 지금 자리에서 다시 잰다(튀지 않게).
  const mid = list => (list.length > 1 ? {x: (list[0].x + list[1].x) / 2, y: (list[0].y + list[1].y) / 2, a: Math.atan2(list[1].y - list[0].y, list[1].x - list[0].x)} : {...list[0], a: 0});
  const base = list => { const m = mid(list); Object.assign(g, {n: list.length, sx: m.x, sy: m.y, last: m.a, twist: 0, from: {...g.now}}); };
  function begin(el, row, list) { const r = el.querySelector('.lo-laid').getBoundingClientRect(); g = {el, id: row.id, now: {x: row.x, y: row.y, r: row.r}, unit: 100 / r.width, moved: list.length > 1}; el.loHeld = true; base(list); if (g.moved) lift(); }
  const lift = () => { g.moved = true; g.el.classList.add('is-held'); start(g.el); };
  function move(list) {
    const m = mid(list); if (!g.moved && Math.hypot(m.x - g.sx, m.y - g.sy) < MOVED) return;
    if (!g.moved) lift();
    if (g.n > 1) { g.twist += between(m.a, g.last); g.last = m.a; }
    g.now = set(g.el, g.id, {x: g.from.x + (m.x - g.sx) * g.unit, y: g.from.y + (m.y - g.sy) * g.unit, r: g.from.r + g.twist * DEG});
  }
  function finish() { const {el, id, moved} = g; g = null; el.loHeld = false; el.classList.remove('is-held'); done(el, id, moved); return moved; }

  // ---------- 손가락 ----------
  const own = e => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); };
  // 그림을 감싼 단추가 닿은 요소로 올 때도 있다.
  const points = (e, el) => [...e.touches].filter(t => el.contains(t.target) || t.target.contains(el)).slice(0, 2).map(t => ({x: t.clientX, y: t.clientY}));
  box.addEventListener('touchstart', e => {
    if (g) { own(e); if (g.hand) { const list = points(e, g.el); if (list.length > 1 && !g.moved) lift(); if (list.length) base(list); } return; }
    const el = target(e.target), list = el && points(e, el); if (!el || !e.cancelable || e.touches.length > 2 || list.length !== e.touches.length) return;
    const got = list.map(p => hit(el, p.x, p.y)).find(Boolean)?.row || (list.length > 1 && chosen(el)); if (!got) return;
    own(e); begin(el, got, list); g.hand = true; g.tap = list[0];
  }, {passive: false});
  box.addEventListener('touchmove', e => { if (!g?.hand) return; own(e); const list = points(e, g.el); if (list.length) { if (list.length !== g.n) base(list); move(list); } }, {passive: false});
  for (const type of ['touchend', 'touchcancel']) box.addEventListener(type, e => {
    if (!g?.hand) return; own(e); const {el, tap} = g, list = points(e, el); if (list.length) { base(list); return; }
    // 손짓을 맡으면 브라우저가 click을 보내지 않는다 — 안 움직이고 뗀 것은 여기서 누름으로 잇는다.
    if (!finish() && type === 'touchend') el.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, detail: 1, clientX: tap.x, clientY: tap.y}));
  }, {passive: false});

  // ---------- 마우스·펜 ----------
  box.addEventListener('pointerdown', e => {
    eat = false; if (e.pointerType === 'touch' || e.button !== 0 || g) return;
    const el = target(e.target), got = el && hit(el, e.clientX, e.clientY); if (!got) return;
    begin(el, got.row, [{x: e.clientX, y: e.clientY}]); g.pointer = e.pointerId;
  });
  window.addEventListener('pointermove', e => { if (g && !g.hand && e.pointerId === g.pointer) move([{x: e.clientX, y: e.clientY}]); });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => { if (g && !g.hand && e.pointerId === g.pointer) { eat = finish() && type === 'pointerup'; if (eat) setTimeout(() => { eat = false; }); } });
  window.addEventListener('click', e => { if (eat) { eat = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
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
