// 생활 › 옷장의 옷 이름표(요청 4756번, 설계 docs/design/wardrobe-outfit.md 1-1절): 그림만 보이는 옷의 이름·정보를 그 옷 옆에 잠깐 보이는 부품 하나.
// - 코디 그림의 옷을 누르면(pin) 그 옷 위에 뜨고, 이름표를 누르면 그 옷이 열린다. 다시 누르거나 다른 곳을 누르면 사라진다.
// - 옷 칸·카드에 마우스를 올리거나 키보드로 가거나 꾹 누르는 동안은 보기만(누르기를 받지 않음).
// 자리는 감싸는 칸(host) 안이라 화면·옆으로 넘기기와 함께 움직이고, 다른 것의 자리를 바꾸지 않는다.
// changed(e) = 이름표가 뜨거나 사라진 뒤(고른 옷에 딸린 단추를 맞추는 곳). e = 다른 곳을 눌러 사라졌으면 그 누름. [data-lo-keep] 단추는 눌러도 이름표가 남는다.
import {DOUBLE_TAP_MS} from './photo-viewer-model.mjs';

export function createNameTip({open, changed = () => {}}) {
  const el = document.createElement('div');
  let now = null, gone = '', wait = 0; // now = {key, pin}, gone = 방금 누름으로 사라진 이름표(같은 옷을 다시 누르면 다시 띄우지 않게)
  const hide = (e = null) => { const had = now?.pin; now = null; el.remove(); if (had) changed(e); };
  // at = 옷이 보이는 자리(화면 기준 {left, top, right, bottom}). where = 'in'(그 옷 아래쪽 위에)·'up'(위)·'down'(아래).
  function show({host, key, id, name, info, at, where = 'in', pin = false, force = false, shut = false}) {
    if (pin && key === gone && !force) return;
    now = {key, pin}; el.className = `lo-tip${pin ? '' : ' is-still'}`; el.dataset.loTip = id;
    const full = [name, ...info].join(' · '), says = [name]; if (info.length) { const i = document.createElement('i'); i.textContent = ` · ${info.join(' · ')}`; says.push(i); }
    if (pin && shut) { el.replaceChildren(...says); el.removeAttribute('aria-hidden'); } // 열 것이 없는 옷(기본 무지티)
    else if (pin) { const b = document.createElement('button'); b.type = 'button'; b.className = 'row-act'; b.setAttribute('aria-label', `${full} 열기`); b.append(...says, ' ›'); el.replaceChildren(b); el.removeAttribute('aria-hidden'); }
    else { el.replaceChildren(...says); el.setAttribute('aria-hidden', 'true'); } // 보기만 하는 글은 칸의 aria-label이 이미 읽는다
    el.style.cssText = 'left:0;top:0'; host.append(el);
    const r = host.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, gap = 4, most = host.clientWidth - w;
    const x = Math.max(0, Math.min(most, (at.left + at.right) / 2 - r.left - w / 2)), y = where === 'up' ? at.top - r.top - h - gap : where === 'down' ? at.bottom - r.top + gap : Math.max(0, at.bottom - r.top - h - gap);
    el.style.cssText = `left:${Math.round(x)}px;top:${Math.round(y)}px`;
    // 이름표는 누른 옷 바로 위에 뜬다 — 두 번 톡(그림 크게 보기)의 둘째 톡이 이름표를 눌러 옷이 열리지 않게 그동안은 비켜 준다.
    clearTimeout(wait); if (pin && !force) { el.style.pointerEvents = 'none'; wait = setTimeout(() => { el.style.pointerEvents = ''; }, DOUBLE_TAP_MS); }
    if (pin) changed();
  }
  el.addEventListener('click', e => { e.stopPropagation(); const id = el.dataset.loTip, go = !!el.querySelector('button'); hide(); if (go) open(id); });
  window.addEventListener('click', e => { gone = ''; if (!now || el.contains(e.target) || e.target.closest?.('[data-lo-keep]')) return; if (now.pin) { gone = now.key; hide(e); } else el.remove(); }, true); // 보기만 하던 것은 같은 칸에 머무는 동안 다시 뜨지 않게 key를 남긴다
  window.addEventListener('keydown', e => { if (e.key !== 'Escape' || !now?.pin || !el.isConnected) return; e.preventDefault(); e.stopImmediatePropagation(); hide(); }, true);
  // 고른 채로 글만 잠깐 안 보이게(옷을 옮기는 동안). 다시 보이기는 show.
  const mute = () => { el.style.visibility = 'hidden'; };
  return {show, hide, mute, at: () => now?.key || '', pinned: () => !!now?.pin && el.isConnected};
}
