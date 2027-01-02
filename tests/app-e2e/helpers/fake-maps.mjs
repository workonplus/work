// 가짜 지도 부품: 사진 장소별 보기 시험이 구글 지도 대신 쓴다(바깥을 부르지 않음). 앱과 묶음 부품(markerclusterer)이 쓰는 것만 — 지도·점·묶음 계산에 필요한 좌표 셈·끌기·휠.
// routeFakeMaps(page, {fail: 못 받음, wait: 이 약속이 풀린 뒤에 준다}) → {loads: 지도 스크립트를 부른 횟수, urls, other: 그 밖에 구글로 나간 요청}.
const BODY = `(() => {
  const TILE = 256, clampLat = v => Math.max(-85, Math.min(85, v));
  class LatLng { constructor(a, b) { if (a instanceof LatLng) { b = a.lng(); a = a.lat(); } else if (typeof a === 'object') { b = a.lng; a = a.lat; } this.a = a; this.b = b; } lat() { return this.a; } lng() { return this.b; } toJSON() { return {lat: this.a, lng: this.b}; } equals(o) { return !!o && o.a === this.a && o.b === this.b; } }
  const ll = v => (v instanceof LatLng ? v : new LatLng(v));
  const world = p => { const s = Math.sin(clampLat(p.lat()) * Math.PI / 180); return {x: TILE * (0.5 + p.lng() / 360), y: TILE * (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI))}; };
  const unworld = w => new LatLng((2 * Math.atan(Math.exp((0.5 - w.y / TILE) * 2 * Math.PI)) - Math.PI / 2) * 180 / Math.PI, (w.x / TILE - 0.5) * 360);
  class LatLngBounds { constructor(a, b) { this.s = 90; this.n = -90; this.w = 180; this.e = -180; if (a) this.extend(a); if (b) this.extend(b); } extend(p) { p = ll(p); this.s = Math.min(this.s, p.lat()); this.n = Math.max(this.n, p.lat()); this.w = Math.min(this.w, p.lng()); this.e = Math.max(this.e, p.lng()); return this; } getSouthWest() { return new LatLng(this.s, this.w); } getNorthEast() { return new LatLng(this.n, this.e); } getCenter() { return new LatLng((this.s + this.n) / 2, (this.w + this.e) / 2); } contains(p) { p = ll(p); return p.lat() >= this.s && p.lat() <= this.n && p.lng() >= this.w && p.lng() <= this.e; } }
  const regs = new WeakMap(), of = o => regs.get(o) || regs.set(o, new Map()).get(o);
  const event = {
    addListener(o, n, f) { const m = of(o), l = m.get(n) || m.set(n, new Set()).get(n); l.add(f); return {remove: () => l.delete(f)}; },
    addListenerOnce(o, n, f) { const h = event.addListener(o, n, (...a) => { h.remove(); f(...a); }); return h; },
    removeListener(h) { h?.remove?.(); }, clearInstanceListeners(o) { regs.delete(o); }, clearListeners(o, n) { regs.get(o)?.delete(n); },
    trigger(o, n, ...a) { for (const f of [...(regs.get(o)?.get(n) || [])]) f(...a); },
  };
  class MVC { addListener(n, f) { return event.addListener(this, n, f); } }
  class GMap extends MVC {
    constructor(el, o) {
      super(); this.el = el; this.o = o; this.c = ll(o.center); this.z = o.zoom; this.marks = new Set(); this.overlays = new Set();
      window.__fakeMaps = [...(window.__fakeMaps || []), this];
      el.style.background = o.colorScheme === 'DARK' ? '#24303a' : '#dfe8ee'; el.style.touchAction = 'none'; el.style.overflow = 'hidden'; el.dataset.fakeMap = '';
      const mark = document.createElement('span'); mark.textContent = 'Google'; mark.style.cssText = 'position:absolute;left:4px;bottom:2px;font-size:12px;color:#667'; el.append(mark);
      let from = null, moved = false;
      el.addEventListener('pointerdown', e => { from = {x: e.clientX, y: e.clientY, w: world(this.c)}; moved = false; });
      window.addEventListener('pointermove', e => { if (!from) return; const k = 2 ** this.z, dx = e.clientX - from.x, dy = e.clientY - from.y; if (Math.abs(dx) + Math.abs(dy) > 6) moved = true; if (!moved) return; this.c = unworld({x: from.w.x - dx / k, y: from.w.y - dy / k}); this.lay(); });
      window.addEventListener('pointerup', () => { if (from && moved) this.idle(); from = null; });
      el.addEventListener('click', e => { if (!moved && !e.target.closest('[data-fake-mark]')) { const r = el.getBoundingClientRect(), k = 2 ** this.z, c = world(this.c), s = this.size(); event.trigger(this, 'click', {latLng: unworld({x: c.x + (e.clientX - r.left - s.w / 2) / k, y: c.y + (e.clientY - r.top - s.h / 2) / k})}); } });
      el.addEventListener('wheel', e => { e.preventDefault(); this.setZoom(this.z + (e.deltaY < 0 ? 1 : -1)); }, {passive: false});
      new ResizeObserver(() => this.lay()).observe(el);
      this.idle();
    }
    size() { return {w: this.el.clientWidth || 300, h: this.el.clientHeight || 300}; }
    px(p) { const k = 2 ** this.z, a = world(ll(p)), c = world(this.c), s = this.size(); return {x: (a.x - c.x) * k + s.w / 2, y: (a.y - c.y) * k + s.h / 2}; }
    lay() { for (const m of this.marks) m.lay(); }
    idle() { this.lay(); clearTimeout(this.t); this.t = setTimeout(() => { for (const o of this.overlays) o.draw?.(); event.trigger(this, 'idle'); }, 20); }
    getZoom() { return this.z; } setZoom(z) { this.z = Math.max(this.o.minZoom || 0, Math.min(this.o.maxZoom || 20, z)); this.idle(); }
    getCenter() { return this.c; } setCenter(c) { this.c = ll(c); this.idle(); }
    getDiv() { return this.el; } getProjection() { return {fromLatLngToPoint: world, fromPointToLatLng: unworld}; }
    getBounds() { const s = this.size(), k = 2 ** this.z, c = world(this.c); return new LatLngBounds(unworld({x: c.x - s.w / 2 / k, y: c.y + s.h / 2 / k}), unworld({x: c.x + s.w / 2 / k, y: c.y - s.h / 2 / k})); }
    fitBounds(b, pad = 0) { const p = typeof pad === 'number' ? {top: pad, bottom: pad, left: pad, right: pad} : pad, s = this.size(), a = world(b.getSouthWest()), d = world(b.getNorthEast()), w = Math.max(1e-9, Math.abs(d.x - a.x)), h = Math.max(1e-9, Math.abs(d.y - a.y)); this.c = unworld({x: (a.x + d.x) / 2, y: (a.y + d.y) / 2}); this.setZoom(Math.floor(Math.min(Math.log2(Math.max(40, s.w - p.left - p.right) / w), Math.log2(Math.max(40, s.h - p.top - p.bottom) / h)))); const k = 2 ** this.z, c = world(this.c); this.c = unworld({x: c.x + (p.right - p.left) / 2 / k, y: c.y + (p.bottom - p.top) / 2 / k}); this.idle(); }
  }
  class OverlayView extends MVC { setMap(m) { if (this.m) { this.m.overlays.delete(this); this.onRemove?.(); } this.m = m; if (m) { m.overlays.add(this); setTimeout(() => { if (this.m === m) { this.onAdd?.(); this.draw?.(); } }, 0); } } getMap() { return this.m || null; } getProjection() { const m = this.m; return {fromLatLngToDivPixel: p => m.px(p), fromDivPixelToLatLng: p => p}; } getPanes() { return {}; } }
  // 묶음 부품은 OverlayView의 것을 for…in으로 베껴 쓴다(진짜 지도처럼 셀 수 있는 칸이어야 한다).
  for (const [from, names] of [[OverlayView.prototype, ['setMap', 'getMap', 'getProjection', 'getPanes']], [MVC.prototype, ['addListener']]]) for (const n of names) Object.defineProperty(OverlayView.prototype, n, {value: from[n], enumerable: true, writable: true, configurable: true});
  class AdvancedMarkerElement extends MVC {
    constructor(o = {}) { super(); this.position = o.position; this.content = o.content; this.zIndex = o.zIndex; this.box = document.createElement('div'); this.box.dataset.fakeMark = ''; this.box.style.cssText = 'position:absolute;transform:translate(-50%,-100%);z-index:' + (o.zIndex || 1); this.box.append(o.content);
      if (o.gmpClickable) { this.box.setAttribute('role', 'button'); this.box.tabIndex = 0; this.box.addEventListener('click', () => event.trigger(this, 'gmp-click', {stop() {}})); this.box.addEventListener('keydown', e => { if (e.key === 'Enter') event.trigger(this, 'gmp-click', {stop() {}}); }); }
      this.title = o.title || ''; if (o.map) this.map = o.map; }
    set title(v) { this.t = v; this.box.setAttribute('aria-label', v); } get title() { return this.t; }
    set map(m) { if (this.m === m) return; this.m?.marks.delete(this); this.box.remove(); this.m = m || null; if (m) { m.marks.add(this); m.el.append(this.box); this.lay(); } } get map() { return this.m; }
    lay() { if (!this.m) return; const p = this.m.px(this.position); this.box.style.left = p.x + 'px'; this.box.style.top = p.y + 'px'; }
  }
  window.google = {maps: {Map: GMap, LatLng, LatLngBounds, OverlayView, event, MVCObject: MVC, Marker: class {}, ColorScheme: {DARK: 'DARK', LIGHT: 'LIGHT'}, marker: {AdvancedMarkerElement}}};
  const cb = new URL(document.currentScript.src).searchParams.get('callback'); setTimeout(() => window[cb]?.(), 0);
})();`;
export async function routeFakeMaps(page, {fail = false, wait = null} = {}) {
  const seen = {loads: 0, urls: [], other: []};
  await page.route(u => /(^|\.)(googleapis|gstatic|google)\.com$/.test(u.hostname), async r => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'maps.googleapis.com' || u.pathname !== '/maps/api/js') { seen.other.push(u.href); return r.abort(); }
    seen.loads++; seen.urls.push(u.href);
    if (wait) await wait;
    return fail ? r.abort() : r.fulfill({contentType: 'text/javascript', body: BODY});
  });
  return seen;
}
/** 지금 보이는 점들: [{label, n(배지 글)}]. */
export const fakeDots = page => page.locator('[data-fake-mark]').evaluateAll(els => els.map(e => ({label: e.getAttribute('aria-label'), n: e.querySelector('.photos-pl-dot-n')?.textContent})));
export const fakeView = page => page.evaluate(() => { const m = window.__fakeMaps?.at(-1); return m ? {lat: +m.getCenter().lat().toFixed(4), lng: +m.getCenter().lng().toFixed(4), z: m.getZoom(), maps: window.__fakeMaps.length} : null; });
