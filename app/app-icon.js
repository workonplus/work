// BRAND-복둥닷컴 ②: 사람마다 고른 앱 아이콘(그림·바탕색)을 이 탭에 입히는 하나뿐인 주인 — 탭 파비콘 두 줄과 앱 안 머리 표시(윗줄·왼쪽 메뉴·홈).
// - 값: 서버 화면 기억 view_prefs.app_icon(사람별·모든 기기 같음, 기기 저장 없음). 뜻·모양은 app-icon-model.mjs.
// - 켤 때: view-prefs.js showSavedIcon()이 화면 공개 전에 기다린다. 기본 아이콘인 사람은 이 파일을 받지도 않는다(index.html의 app-icon.svg 그대로).
// - 앱 안 표시와 파비콘은 같은 그림 하나(여기서 바탕색 위에 얹어 만든 것)를 쓴다. 나중에 그리는 머리 표시(홈)는 head-mark.mjs가 같은 주소를 넣는다.
// - viewPrefs는 view-prefs.js가 창에 걸어 둔 같은 것(window.KPTUViewPrefs)을 쓴다 — 그 파일이 켤 때 이 파일을 부르므로 서로 import하지 않는다.
// - 저장이 안 되면(거절·끊김) 앞서 고른 것으로 되돌리고 한 줄 알린다.
import {FACE} from './brand/brand.mjs';
import {setHeadMarkSrc} from './head-mark.mjs';
import {colorOf, faceOfIcon, iconOf, isDefaultIcon, sameIcon, storedIcon} from './app-icon-model.mjs';

export const APP_ICON_EVENT = 'kptu:app-icon';
const SIZE = 96;           // 34px 표시의 3배 화면까지 또렷
const CORNER = 14 / 64;    // app-icon.svg와 같은 모서리 비율
const SMALL_GROW = {'00': 0.96 / 0.86}; // 작은 표시에서는 그림 00의 얼굴을 조금 키운다(app-icon.svg 32px 이하와 같음)
const MARKS = '.brand-icon, .sidebar-brand > img, .head-mark > img';
const DEFAULT_MARK = './app-icon.svg';
const FAVICONS = 'link[rel="icon"]';

const prefs = () => globalThis.KPTUViewPrefs;
export const currentIcon = () => iconOf(prefs()?.get('app_icon'));

const made = new Map();
function compose(icon) {
  const key = `${icon.face}/${colorOf(icon.face, icon.bg)}`;
  if (!made.has(key)) {
    const work = draw(icon);
    made.set(key, work);
    work.catch(() => made.delete(key));
  }
  return made.get(key);
}
async function draw(icon) {
  const img = new Image();
  img.src = faceOfIcon(icon).src;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d'), r = SIZE * CORNER;
  c.beginPath();
  c.moveTo(r, 0); c.arcTo(SIZE, 0, SIZE, SIZE, r); c.arcTo(SIZE, SIZE, 0, SIZE, r); c.arcTo(0, SIZE, 0, 0, r); c.arcTo(0, 0, SIZE, 0, r);
  c.clip();
  c.fillStyle = colorOf(icon.face, icon.bg);
  c.fillRect(0, 0, SIZE, SIZE);
  const side = SIZE * (SMALL_GROW[icon.face] || 1), at = (SIZE - side) / 2;
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, at, at, side, side);
  return canvas.toDataURL('image/png');
}

// 파비콘 줄의 처음 모양(index.html에 적힌 주소·종류·크기)은 처음 바꿀 때 한 번 적어 두었다가 기본으로 돌아갈 때 그대로 쓴다.
const first = new WeakMap();
const keep = el => { if (!first.has(el)) first.set(el, Object.fromEntries(['href', 'type', 'sizes'].map(n => [n, el.getAttribute(n)]))); return first.get(el); };
const put = (el, attrs) => { for (const [name, value] of Object.entries(attrs)) if (value === null) el.removeAttribute(name); else if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
function paint(src) {
  setHeadMarkSrc(src);
  for (const el of document.querySelectorAll(MARKS)) put(el, {src: src || DEFAULT_MARK});
  for (const el of document.querySelectorAll(FAVICONS)) {
    const was = keep(el);
    put(el, src ? {href: src, type: 'image/png', sizes: null} : was);
  }
}

let turn = 0;
/** 지금 고른 아이콘을 입힌다. 뒤에 고른 것이 있으면 앞 것은 버린다(그림 받는 차례가 뒤바뀌어도 마지막 고른 것). */
export async function showIcon(value = currentIcon()) {
  if (FACE.workon) return; // workonplus.com은 늘 WORK ON+ 아이콘이다(이슈 5561)
  const mine = ++turn, icon = iconOf(value);
  try {
    const src = isDefaultIcon(icon) ? null : await compose(icon);
    if (mine === turn) paint(src);
  } catch (error) { console.warn('app icon', error?.name || 'Error'); } // 그림을 못 받으면 지금 모양 그대로
}

const tell = () => { try { globalThis.dispatchEvent(new CustomEvent(APP_ICON_EVENT, {detail: currentIcon()})); } catch { /* 알림만 */ } };
/** 고른 아이콘을 바로 입히고 서버에 저장한다. 서버에 남았으면(그 사이 다른 것을 또 고르지 않았으면) true. */
export async function pickIcon(value) {
  const next = iconOf(value);
  if (sameIcon(next, currentIcon())) return false;
  if (!prefs().set('app_icon', storedIcon(next), {rejectable: true, undoOnFail: true})) return false;
  tell();
  void showIcon(next);
  await prefs().flush();
  return sameIcon(currentIcon(), next);
}
globalThis.addEventListener('kptu:view-prefs-rejected', event => {
  if (!(event.detail?.paths || []).includes('app_icon')) return;
  tell();
  void showIcon();
  void import('./small-notice.js').then(m => m.notify('아이콘을 저장하지 못해 앞서 선택한 것으로 되돌렸어요.', {error: true, record: false})).catch(() => {});
});
