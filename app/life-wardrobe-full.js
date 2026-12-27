// 생활 › 옷장의 코디 그림 전체 화면(설계 docs/design/wardrobe-outfit.md 2-2절): 오늘 코디·저장한 코디·[스타일] 크게 보기의 그림을 누르면(또는 두 손가락으로 벌리면) 그림만 화면 가득, 아래에 입은 옷 이름.
// - 뒤로가기·✕·Esc 한 번 = 보던 화면 그 자리(고른 옷이 있으면 그것부터 풀림). 새로 저장하는 것은 없다.
// - 여기서만: 두 손가락·두 번 톡 확대(life-wardrobe-zoom.js), 옷을 눌러 이름 보기, 펼친 코디를 손으로 놓기(life-wardrobe-hand.js). 그 둘의 규칙은 life-wardrobe-outfit.js가 주인이다.
// - 맨 위 겹의 <dialog>라 하단바·머리 줄까지 덮고, 알림([되돌리기])은 이 창 안에 뜬다(small-notice.js). 그림이 그려진 뒤에 받는다(첫 화면 용량에 들지 않음).
import {createBackLayer} from './select-mode.js';
import {createPicZoom} from './life-wardrobe-zoom.js';
import {DOUBLE_TAP_MS} from './photo-viewer-model.mjs';

const SPREAD = 1.15; // 보던 화면의 그림에서 두 손가락을 이만큼 벌리면 전체 화면
// {layer(뒤로가기 겹 이름), barHtml(고른 옷에 딸린 단추), sharp(그림 칸, 켬), taken(event), rest() = 고른 옷·이름표 풀기, tap(event) = 그림을 누름, act(단추)}
export function createPicFull({layer, barHtml, sharp, taken, rest, tap, act}) {
  const box = document.createElement('dialog'); box.className = 'lw lo-full'; box.setAttribute('aria-label', '코디 크게 보기'); box.dataset.loFull = ''; box.dataset.noTabSwipe = '';
  box.innerHTML = `<div class="lo-board" data-lo-full-pic></div><div class="lo-full-bar">${barHtml}<span><button type="button" class="icon-btn" data-lo-full-close aria-label="닫기">✕</button></span></div><div class="lo-look-name" role="group" aria-label="입은 옷" data-lo-full-names></div>`;
  const [pic, bar, names] = box.children; let now = null, since = 0; // now = {place, trigger, draw() → {el, names} 또는 null, el}
  const zoom = createPicZoom({taken, started: rest, ended: rest, sharp: (el, on) => { if (on) sharp(el, true); }}); zoom.attach(pic);
  pic.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, {passive: false}); // 굴릴 것이 없는 자리: 막지 않으면 브라우저가 튕김으로 여겨 바로 다음 톡을 버린다
  const back = createBackLayer(layer, {onBack: () => shut()});

  function paint() {
    if (!now) return; const got = now.draw(); if (!got) { void close(); return; } // 보던 코디가 없어졌다
    if (got.el.parentNode !== pic) { pic.replaceChildren(got.el); now.el = got.el; } if (names.loHtml !== got.names) names.innerHTML = names.loHtml = got.names;
  }
  function open(view) {
    if (now) return; now = view; since = performance.now(); (document.querySelector('#appView') || document.body).append(box); paint(); if (!now) return;
    box.showModal(); names.scrollTop = 0; back.open(); sharp(now.el, true); bar.querySelector('[data-lo-full-close]').focus({preventScroll: true}); // 화면 가득이라 처음부터 원본 그림
  }
  function shut() {
    if (!now) return; const {trigger, el} = now; rest(); zoom.reset(); now = null; sharp(el, false); box.close(); box.remove(); pic.replaceChildren(); if (trigger?.isConnected) trigger.focus({preventScroll: true});
  }
  // 돌려주는 약속은 뒤로가기 한 겹이 실제로 빠진 뒤 풀린다(그 뒤에 다른 화면을 연다).
  function close() { if (!now) return Promise.resolve(); shut(); return back.close(); }

  box.addEventListener('cancel', e => { e.preventDefault(); void close(); });
  box.addEventListener('keydown', e => { if (e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); e.stopPropagation(); void close(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (b && 'loFullClose' in b.dataset) void close(); else if (b) act(b);
    else if (pic.contains(e.target) && performance.now() - since > DOUBLE_TAP_MS) tap(e); // 여는 누름이 두 번 톡이었으면 둘째 톡은 버린다
  });
  window.addEventListener('kptu:view-changed', () => void close());
  window.addEventListener('kptu:session-changed', () => void close());
  return {box, pic, bar, open, close, paint, flat: () => now?.el || null, place: () => now?.place || ''};
}

// 보던 화면의 그림(area)에서 두 손가락을 벌리면 run(그림 틀).
export function bindSpread(box, area, run) {
  let from = 0; const wide = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  box.addEventListener('touchstart', e => { from = e.touches.length === 2 && e.target.closest?.(area) ? wide(e.touches) : 0; }, {passive: true});
  box.addEventListener('touchmove', e => { if (!from || e.touches.length !== 2 || wide(e.touches) < from * SPREAD) return; from = 0; run(e.target.closest(area)); }, {passive: true});
}
