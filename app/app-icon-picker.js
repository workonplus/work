// BRAND-복둥닷컴 ②: 설정 › '앱 아이콘' 장(?view=settings&pane=icon) — 그림 일곱 + 바탕색 여섯. 누르면 바로 입히고 저장한다(app-icon.js).
// 이 칸 안을 그리는 곳은 여기 하나. 다시 고를 때 단추를 갈아 끼우지 않고 고름 표시와 색만 바꾼다(초점이 남게).
// 폰 앱(KPTUAndroid)이 '아이콘을 바꿀 수 있다'고 답한 때만 저장된 값을 앱에 알린다(폰 첫 화면 아이콘). 옛 앱·브라우저에서는 아무 일도 없다.
import {swatchHtml, setSwatchOn} from './color-swatch.mjs';
import {noteHtml} from './settings-list.mjs';
import {APP_ICON_EVENT, currentIcon, pickIcon} from './app-icon.js';
import {APP_BGS, APP_FACES, PHONE_ICON_ASK, bgLocked, colorOf, iconText, phoneCanIcon, phoneIconMessage} from './app-icon-model.mjs';

const faceHtml = f => `<button type="button" class="icon-btn ps-icon-face" role="radio" aria-checked="false" aria-label="${f.name}" title="${f.name}" data-app-face="${f.id}"><img src="${f.src}" width="40" height="40" alt="" loading="lazy" decoding="async"></button>`;

function phoneBridge(win, onReady) {
  if (!/KPTUAndroid/i.test(win.navigator?.userAgent || '')) return null;
  const bridge = win.KPTUAppShell;
  if (!bridge || typeof bridge.postMessage !== 'function' || typeof bridge.addEventListener !== 'function') return null;
  const send = message => { try { bridge.postMessage(message); } catch { /* 다리가 사라진 화면 */ } };
  let can = false;
  bridge.addEventListener('message', event => { if (!can && phoneCanIcon(event?.data)) { can = true; onReady(); } });
  send(PHONE_ICON_ASK);
  return {saved: icon => { if (can) send(phoneIconMessage(icon)); }};
}

// 바탕색 칸은 밝은·어두운 화면에서 같은 짙은 색이라 ✓도 늘 흰색이다(화면 색을 따르면 어두운 화면에서 안 보인다).
export function mountAppIconPicker(host, {onSummary, win = window} = {}) {
  host.innerHTML = `<div class="ps-icon-pick"><div class="ps-icon-faces" role="radiogroup" aria-label="앱 아이콘 그림">${APP_FACES.map(faceHtml).join('')}</div>`
    + `<div class="ui-swatches" role="radiogroup" aria-label="앱 아이콘 바탕색">${APP_BGS.map(b => swatchHtml({color: b.hex || APP_FACES[0].own, ink: 'var(--ds-photo-ink)', label: b.name, role: 'radio', attrs: {'data-app-bg': b.id, title: b.name}})).join('')}</div>`
    + `<div data-app-icon-phone hidden>${noteHtml('폰 첫 화면 아이콘은 잠깐 사라졌다 나올 수 있어요')}</div></div>`;
  const faces = [...host.querySelectorAll('[data-app-face]')], bgs = [...host.querySelectorAll('[data-app-bg]')];
  const render = () => {
    const icon = currentIcon(), locked = bgLocked(icon);
    for (const b of faces) {
      b.setAttribute('aria-checked', String(b.dataset.appFace === icon.face));
      b.firstElementChild.style.background = colorOf(b.dataset.appFace, icon.bg);
    }
    for (const b of bgs) {
      setSwatchOn(b, !locked && b.dataset.appBg === icon.bg);
      b.disabled = locked;
      if (b.dataset.appBg === 'own') b.querySelector('.ui-swatch-fill').style.background = colorOf(icon.face, 'own');
    }
    onSummary?.(iconText(icon));
  };
  const phone = phoneBridge(win, () => { host.querySelector('[data-app-icon-phone]').hidden = false; });
  const pick = async part => { const next = {...currentIcon(), ...part}; if (await pickIcon(next)) phone?.saved(next); };
  host.addEventListener('click', event => {
    const face = event.target.closest?.('[data-app-face]'), bg = event.target.closest?.('[data-app-bg]');
    if (face) void pick({face: face.dataset.appFace});
    else if (bg && !bg.disabled) void pick({bg: bg.dataset.appBg});
  });
  win.addEventListener(APP_ICON_EVENT, render);
  win.addEventListener('kptu:view-prefs-ready', render);
  render();
  return {load: render};
}
