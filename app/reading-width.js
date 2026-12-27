// READ-본문폭(사용자 12/04 "저장한 글 본문 폭 조절 가능하게 지금은 고정돼있음"): 글 보기 본문 폭 [↔] 공용 부품. 단계의 뜻은 reading-width-model.mjs.
// - 값은 서버 화면 기억 view_prefs.col_widths.reading.body(글 줄 폭 line-width.js와 같은 칸 폭 저장 길, 화면 종류별, 기기 저장 없음). 모든 기기 같음.
// - 단추 모양은 글자 크기 [−][+](text-size.js)와 같은 공용 아이콘 단추(.ds-doc-icon, 선 없음). 누를 때마다 좁게→보통→넓게→가득. 폭만 바뀌고 글·밑줄은 그대로(밑줄은 글자 안 표시).
// - 보통은 값을 두지 않아 각 화면 CSS의 원래 폭(저장한 글 44em·News 42em)이 그대로다.
// - 폭은 대상([data-read-width-target])의 CSS 값 --rd-w로만 바꾼다. 폰(600px 미만)은 단추도 폭 바꿈도 없다.
import {viewPrefs} from './view-prefs.js';
import {colDevice, colsFor, withCol} from './col-widths-model.mjs';
import {READ_WIDTH_SCREEN, READ_WIDTH_KEY, READ_WIDTH_LABEL, keepReadWidth, readWidthFrom, readWidthStored, nextReadWidth, readWidthCss, readWidthDetailShare} from './reading-width-model.mjs';
import {splitOf} from './split-resize.js';
import {docIconBtn} from './icons.js';

export const READ_WIDTH_EVENT = 'kptu:read-width';
const device = () => colDevice(globalThis.innerWidth || 0);
export const readWidthAvailable = () => device() !== 'p';
export function readWidth() {
  return readWidthFrom(colsFor(viewPrefs.getCols(READ_WIDTH_SCREEN), [READ_WIDTH_KEY], device())[READ_WIDTH_KEY]);
}
// 문서(또는 root) 안의 단추와 대상에 지금 값을 칠한다. 화면이 새로 그린 뒤에도 부른다.
export function paintReadWidth(root = document) {
  if (!root) return;
  const v = readWidth(), css = readWidthCss(v), on = readWidthAvailable();
  const all = sel => [...(root.matches?.(sel) ? [root] : []), ...(root.querySelectorAll?.(sel) || [])];
  // 두 칸 틀(목록 | 글)은 단계를 속성으로 받는다 — 칸 최소 폭 같은 화면 CSS 값이 이 속성으로 바뀐다(가득·넓게는 목록 칸을 더 줄일 수 있음).
  for (const el of all('[data-read-width-pane]')) { el.dataset.readWidth = on ? v : 'normal'; splitOf(el)?.update(); }
  for (const el of all('[data-read-width-target]')) { if (on && v !== 'normal') el.style.setProperty('--rd-w', css); else el.style.removeProperty('--rd-w'); el.dataset.readWidth = v; }
  for (const b of all('[data-read-width-step]')) {
    const label = `본문 폭: ${READ_WIDTH_LABEL[v]} (누르면 ${READ_WIDTH_LABEL[nextReadWidth(v)]})`;
    b.setAttribute('aria-label', label); b.title = label; b.dataset.readWidthNow = v; b.hidden = !on;
  }
}
export function setReadWidth(value) {
  const v = keepReadWidth(value);
  if (v === readWidth()) return v;
  viewPrefs.setCols(READ_WIDTH_SCREEN, withCol(viewPrefs.getCols(READ_WIDTH_SCREEN), READ_WIDTH_KEY, device(), readWidthStored(v)));
  fitPanes(v);
  void viewPrefs.flush?.();
  tell();
  return v;
}
// 단계 → 글 칸 몫. 기본 몫(d)과 끝(dmax)을 칸 나누기 부품에서 직접 재서(칸 최소 폭이 정한 값) 단계마다 폭이 달라지게 한다. 끌어서 바꾼 값과 같은 서버 칸(split_ratio.<화면>)에 쓴다.
function fitPanes(v) {
  paintReadWidth();
  for (const c of document.querySelectorAll('[data-read-width-pane]')) {
    const api = splitOf(c);
    if (!api) continue;
    api.reset();
    const d = api.shares.at(-1);
    api.set(0, {save: false});
    const dmax = api.shares.at(-1);
    const target = readWidthDetailShare(v, d, dmax);
    if (target == null) api.reset();
    else api.set(1 - Math.min(dmax, target));
  }
}
function tell() {
  paintReadWidth();
  try { globalThis.dispatchEvent?.(new CustomEvent(READ_WIDTH_EVENT, {detail: {width: readWidth()}})); } catch { /* 알림만 */ }
}
// [↔] 단추 HTML(화면이 머리 줄에 넣는다). 지금 값을 미리 칠해 둔다. 모양은 글자 크기 [−][+]와 같은 공용 아이콘 단추(.ds-doc-icon, icons.js) — 선·틀 없음.
export function readWidthHtml() {
  const v = readWidth(), on = readWidthAvailable(), label = `본문 폭: ${READ_WIDTH_LABEL[v]} (누르면 ${READ_WIDTH_LABEL[nextReadWidth(v)]})`;
  return docIconBtn({icon: 'width', label, cls: 'rdw', attrs: `data-read-width-step="1" data-read-width-now="${v}"${on ? '' : ' hidden'}`});
}
if (typeof document !== 'undefined' && !globalThis.__kptuReadWidthBound) {
  globalThis.__kptuReadWidthBound = true;
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-read-width-step]');
    if (!b) return;
    setReadWidth(nextReadWidth(readWidth()));
  });
  globalThis.addEventListener?.('kptu:view-prefs-ready', tell);
  let raf = 0;
  globalThis.addEventListener?.('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => paintReadWidth()); });
}
