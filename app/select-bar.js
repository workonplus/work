// UI-고르기막대(S69-85): 공용 고르기 막대를 한 줄에 맞추는 부품. 모양은 base-ui.css '.kptu-selbar' 한 곳, 단추 HTML·접는 차례는 select-bar-model.mjs.
// 막대를 그리는 화면(파일·자료실·노트·줄 고르기)이 그린 직후 fitSelectBar(막대)를 부른다(막대의 주인은 그 화면 하나, 이 부품은 맞추기만).
// 맞추기: ① 다 들어가면 그대로 ② 넘치면 글자를 빼고 아이콘만(아이콘이 있는 단추) ③ 그래도 넘치면 덜 쓰는 동작부터 ⋯ 하나로 접는다.
// 폭이 바뀌면(폴드 펼침·창 크기) 다시 맞춘다. 접힌 단추는 막대 안에 보이지 않게 남아 있고, ⋯ 메뉴 항목을 누르면 그 단추를 누른 것과 같다
// (화면의 누르기 처리·흐린 단추 안내·펼침 메뉴가 그대로 — 새 처리 길을 만들지 않음). 글자는 화면 읽기에는 늘 남는다.
// PCM3(2026-12-09 사용자 결정, 대안 ①): 꾹 누르기가 '고르기'인 줄(업무 자료·파일·노트·저장한 글)은 고른 뒤 막대 [메뉴]가 그 줄의 우클릭 메뉴를 연다
// (여러 개면 막대의 여러 개 동작만). 화면은 bindSelectBarMenu(막대, {rows, count})로 '고른 줄'과 '고른 개수'만 알려 주고, 단추·여는 길은 이 부품 한 곳.
// 그래서 마우스 없는 펼친 폴드에서도 줄 끝 ⋯ 없이 메뉴로 갈 수 있다(input-kind.mjs의 폴드 예외를 없앰).
import {openRowMenu} from './row-menu.js';
import {SB_ICON, sbIconHtml, foldOrder, sbAllIcon, sbMenuPlan, SB_MENU_LABEL} from './select-bar-model.mjs';

const seen = new WeakSet(), widths = new WeakMap(), menus = new WeakMap(), fits = new WeakMap();
const stateOf = bar => `${bar.clientWidth}|${getComputedStyle(bar).fontSize}|${bar.className}|${bar.innerHTML}`;
let watcher = null;
const watch = bar => {
  if (seen.has(bar)) return;
  seen.add(bar);
  bar.addEventListener('click', onMore);
  bar.addEventListener('click', onMenu);
  if (typeof ResizeObserver !== 'function') return;
  watcher ||= new ResizeObserver(entries => {
    for (const e of entries) {
      const b = e.target;
      if (!b.isConnected || b.hidden || widths.get(b) === b.clientWidth) continue;
      requestAnimationFrame(() => fitSelectBar(b));
    }
  });
  watcher.observe(bar);
};
const isAct = b => b.matches('button.kptu-sb-act') && !b.classList.contains('kptu-sb-more');
// 넘침: 막대가 오른쪽으로 넘치거나, 단추 묶음이 오른쪽 맞춤이라 왼쪽으로 삐져나간 칸이 있는지(왼쪽 넘침은 scrollWidth에 잡히지 않는다 — PCM3 [메뉴]를 더하며 드러남).
function over(bar) {
  bar.classList.add('kptu-sb-measure');
  const box = bar.getBoundingClientRect();
  const o = bar.scrollWidth > bar.clientWidth + 1 || [...bar.querySelectorAll('button.kptu-sb-act:not(.kptu-sb-folded):not([hidden])')]
    .some(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1); });
  bar.classList.remove('kptu-sb-measure');
  return o;
}
function moreButton(bar) {
  let m = bar.querySelector(':scope .kptu-sb-more');
  if (!m) {
    m = document.createElement('button');
    m.type = 'button'; m.className = 'ghost kptu-sb-act kptu-sb-more';
    m.setAttribute('aria-label', '더 보기'); m.title = '더 보기';
    m.setAttribute('aria-haspopup', 'true'); m.setAttribute('aria-expanded', 'false');
    m.innerHTML = sbIconHtml('more');
  }
  return m;
}

// PCM3 [메뉴] 단추: 화면이 bindSelectBarMenu로 알려 준 막대에만, 고른 것이 있고 다른 동작 단추가 보일 때만(끄는 중·옮기는 중처럼 동작을
// 떼어 둔 동안은 없음). 자리 = 첫 동작 단추 바로 앞(같은 칸 — 화면이 동작 묶음을 떼면 함께 떼어진다). 접는 차례는 맨 나중(휴지통 바로 앞).
const isMenuBtn = b => b.classList.contains('kptu-sb-menu');
function syncMenuButton(bar) {
  const m = menus.get(bar);
  let btn = bar.querySelector('.kptu-sb-menu');
  if (!m) { btn?.remove(); return; }
  const others = [...bar.querySelectorAll('button.kptu-sb-act')].filter(b => isAct(b) && !isMenuBtn(b) && !b.hidden && !b.classList.contains('kptu-sb-close'));
  const n = Number(m.count()) || 0;
  if (!others.length || n <= 0) { if (btn) btn.hidden = true; return; }
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ghost kptu-sb-act kptu-sb-menu';
    btn.dataset.sbIcon = 'menu'; btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
    btn.title = n === 1 ? '선택한 줄 메뉴' : '선택한 것 모두에 쓸 메뉴';
    btn.innerHTML = `<span class="kptu-act-ic" aria-hidden="true">${sbIconHtml('menu')}</span> <span class="kptu-act-tx">${SB_MENU_LABEL}</span>`;
  }
  btn.hidden = false;
  btn.disabled = false;
  btn.title = n === 1 ? '선택한 줄 메뉴' : '선택한 것 모두에 쓸 메뉴';
  const first = others.find(b => b.getAttribute('role') !== 'checkbox') || others[0];
  if (first.previousElementSibling !== btn) first.before(btn);
}

// 화면이 막대에 [메뉴]를 켠다. rows() = 지금 보이는 고른 줄(우클릭할 자리 — 그 화면의 우클릭이 받는 요소), 막대가 속한 목록의 줄을 먼저(같은 것이
// 나무에도 보이면 나무 줄은 뒤에 — 1개일 때 [메뉴]는 맨 앞 줄의 메뉴). count() = 고른 개수(0이면 단추 없음).
// 화면은 막대를 그릴 때마다 지금처럼 fitSelectBar만 부르면 된다(단추는 여기서 만들고 다시 그려진 막대에도 다시 붙인다).
export function bindSelectBarMenu(bar, {rows, count} = {}) {
  if (!bar || typeof rows !== 'function') return;
  menus.set(bar, {rows, count: typeof count === 'function' ? count : () => (rows() || []).length});
  watch(bar);
}

// 막대 맞추기. 숨긴 막대는 ⋯만 정리한다.
export function fitSelectBar(bar) {
  if (!bar) return;
  watch(bar);
  bar.classList.add('kptu-selbar');
  syncMenuButton(bar);
  // 막대 안에 초점이 있고 지난번 맞춘 그대로면 다시 재지 않는다: 재는 동안 ⋯를 잠깐 숨기는데, 그때 브라우저가 ⋯의 초점을 거둔다(이슈 5218번).
  if (!bar.hidden && bar.contains(document.activeElement) && fits.get(bar) === stateOf(bar)) return;
  fits.delete(bar);
  const acts = [...bar.querySelectorAll('button.kptu-sb-act')].filter(isAct);
  for (const b of acts) b.classList.remove('kptu-sb-folded');
  bar.classList.remove('kptu-sb-icons');
  // ⋯는 막대에 하나만. 단추가 모두 떼어져 있으면(자료실·노트 끄는 동안) ⋯도 두지 않는다.
  const olds = [...bar.querySelectorAll('.kptu-sb-more')];
  for (const m of olds.slice(1)) m.remove();
  const shown = acts.filter(b => !b.hidden);
  if (!shown.some(b => !b.classList.contains('kptu-sb-close'))) { olds[0]?.remove(); return; }
  const more = moreButton(bar);
  more.hidden = true;
  if (bar.hidden || !bar.isConnected) return;
  // ⋯ 자리: 휴지통 바로 앞(휴지통은 늘 맨 끝), 없으면 마지막 단추 뒤.
  const danger = shown.find(b => b.classList.contains('kptu-sb-danger'));
  const last = [...shown].reverse().find(b => !b.classList.contains('kptu-sb-close'));
  if (danger) { if (more.nextElementSibling !== danger) danger.before(more); }
  else if (last) { if (last.nextElementSibling !== more) last.after(more); }
  else if (more.parentElement !== bar) bar.append(more);
  widths.set(bar, bar.clientWidth);
  const fold = b => b.classList.add('kptu-sb-folded');
  const always = shown.filter(b => b.hasAttribute('data-sb-more'));
  always.forEach(fold);
  if (always.length) more.hidden = false;
  foldOver(bar, shown, more, fold);
  fits.set(bar, stateOf(bar));
}
function foldOver(bar, shown, more, fold) {
  if (!over(bar)) return;
  bar.classList.add('kptu-sb-icons');
  if (!over(bar)) return;
  more.hidden = false;
  const order = foldOrder(shown.map((b, i) => ({i, rank: Number(b.dataset.sbRank) || 0, keep: b.classList.contains('kptu-sb-close'),
    danger: b.classList.contains('kptu-sb-danger'), more: b.hasAttribute('data-sb-more')})));
  for (const i of order) { fold(shown[i]); if (!over(bar)) break; }
}

const labelOf = b => (b.querySelector('.kptu-act-tx')?.textContent || b.getAttribute('aria-label') || b.textContent || '').trim();
// ⋯ 메뉴: 접힌 단추들(막대 차례 그대로). 휴지통이 접혔으면 맨 아래 빨간 줄.
function onMore(e) {
  const m = e.target.closest?.('.kptu-sb-more'), bar = e.currentTarget;
  if (!m || !bar.contains(m)) return;
  e.preventDefault(); e.stopPropagation();
  const folded = [...bar.querySelectorAll('button.kptu-sb-act.kptu-sb-folded')].filter(b => !b.hidden);
  if (!folded.length) return;
  const items = folded.map((b, i) => ({id: String(i), label: labelOf(b), icon: SB_ICON[b.dataset.sbIcon] || '',
    last: b.classList.contains('kptu-sb-danger'), sep: b.classList.contains('kptu-sb-danger'), disabled: b.disabled,
    off: b.getAttribute('aria-disabled') === 'true', popup: b.hasAttribute('aria-haspopup')}));
  openRowMenu(m, {key: 'sb-more', label: bar.getAttribute('aria-label') || '선택한 것', items, row: m,
    run: id => {
      let b = folded[Number(id)];
      // 메뉴가 열린 사이 막대를 다시 그렸으면 같은 이름의 새 단추를 누른다.
      if (!b?.isConnected) { const name = items[Number(id)]?.label; b = [...bar.querySelectorAll('button.kptu-sb-act')].find(x => labelOf(x) === name); }
      if (b && !b.disabled) b.click();
    }});
}

// PCM3 [메뉴] 누름. 1개 → 그 줄의 우클릭 메뉴: 그 줄에 ⋯가 보이면(폰) 그 ⋯를 누르고, 없으면(넓은 화면) 그 줄에 우클릭을 보낸다 — 화면이 이미 가진
// 우클릭 처리(항목·차례·실행)가 그대로 열린다(새 메뉴 목록을 만들지 않음). 메뉴 자리는 [메뉴] 단추 위치.
// 여러 개 → 막대의 동작 단추(여러 개에 쓰는 것 — 기존 다중 막대 규칙, [전체 선택]·[메뉴]·✕ 빼고) 목록. 고르면 그 단추를 누른 것과 같다.
const ROW_DOTS = '.ft-dots,.basket-row-more,[data-ctx-more]';
const isRowDots = el => el.matches(ROW_DOTS) || /^[\u22EF\u22EE]$/.test((el.textContent || '').trim()); // ⋯·⋮ 글자 단추
const shownEl = el => !el.disabled && !el.closest('[hidden],[inert]') && el.getClientRects().length > 0;
// 막대 [메뉴]가 보낸 우클릭인지(화면의 '마우스 기기만' 검사를 이 길에는 묻지 않게 — 사람이 앱 단추로 연 메뉴다).
export const isBarMenuEvent = e => !!e?.kptuBarMenu;
function openRowOf(row, btn) {
  if (btn.classList.contains('kptu-sb-folded')) btn = btn.parentElement?.querySelector('.kptu-sb-more') || btn; // ⋯ 안에서 고른 [메뉴]는 ⋯ 자리에
  const scope = row.closest('.ft-row') || row;
  const dots = [...scope.querySelectorAll('button,summary')].find(el => isRowDots(el) && shownEl(el));
  // ⋯ 누름에도 막대 표시를 단다 — 고르기 중 줄 누름을 '고름/풀림'으로 받는 목록(row-swipe.js)이 이 누름은 ⋯ 누름으로 둔다.
  if (dots) { const click = new MouseEvent('click', {bubbles: true, cancelable: true, composed: true, view: window}); Object.defineProperty(click, 'kptuBarMenu', {value: true}); dots.dispatchEvent(click); return; }
  const r = btn.getBoundingClientRect();
  const ev = new MouseEvent('contextmenu', {bubbles: true, cancelable: true, composed: true, button: 2, buttons: 2,
    clientX: Math.round(r.left + Math.min(r.width / 2, 24)), clientY: Math.round(r.top)});
  Object.defineProperty(ev, 'kptuBarMenu', {value: true});
  row.dispatchEvent(ev);
}
// 고른 줄이 두 곳에 보이면(같은 것이 왼쪽 나무와 오른쪽 목록에 함께 — 파일·업무 자료 폴더) **고르기 막대가 속한 목록의 줄**.
// PCM4(검증 VF44 남은 문제 ①): 전에는 '마지막으로 누른 쪽'이라 나무 줄을 한 번 누른(우클릭) 뒤면 나무 줄 메뉴가 열려 목록 우클릭 메뉴와 달랐다.
// 이제 누른 자리를 기억하지 않고, 화면이 bindSelectBarMenu의 rows()에 '막대가 속한 목록의 줄을 먼저' 넣은 차례를 그대로 따른다(같은 상태 = 늘 같은 메뉴).
const pickRow = rows => rows[0];
function onMenu(e) {
  const btn = e.target.closest?.('.kptu-sb-menu'), bar = e.currentTarget;
  if (!btn || !bar.contains(btn)) return;
  e.preventDefault(); e.stopPropagation();
  const m = menus.get(bar); if (!m || btn.disabled) return;
  const rows = (m.rows() || []).filter(el => el?.isConnected && el.getClientRects().length > 0);
  const plan = sbMenuPlan({count: m.count(), rows: rows.length});
  if (plan === 'row') { openRowOf(pickRow(rows), btn); return; }
  if (plan !== 'bar') return;
  const acts = [...bar.querySelectorAll('button.kptu-sb-act')].filter(b => isAct(b) && !isMenuBtn(b) && !b.hidden
    && !b.classList.contains('kptu-sb-close') && b.getAttribute('role') !== 'checkbox');
  if (!acts.length) return;
  const items = acts.map((b, i) => ({id: String(i), label: labelOf(b), icon: SB_ICON[b.dataset.sbIcon] || '',
    last: b.classList.contains('kptu-sb-danger'), sep: b.classList.contains('kptu-sb-danger'), disabled: b.disabled,
    off: b.getAttribute('aria-disabled') === 'true', popup: b.hasAttribute('aria-haspopup')}));
  const at = btn.classList.contains('kptu-sb-folded') ? bar.querySelector('.kptu-sb-more') || btn : btn;
  openRowMenu(at, {key: 'sb-menu', label: bar.getAttribute('aria-label') || '선택한 것', items, row: at,
    run: id => {
      let b = acts[Number(id)];
      if (!b?.isConnected) { const name = items[Number(id)]?.label; b = [...bar.querySelectorAll('button.kptu-sb-act')].find(x => labelOf(x) === name); }
      if (b && !b.disabled) b.click();
    }});
}

// UI-오른쪽밀기고르기(S70-64): [전체 선택] 칸의 켜짐(체크 표시)만 바꾼다 — 화면 목록이 모두 골라졌으면 켜짐(네모 안 체크), 아니면 빈 네모.
export function paintSelectAll(btn, on) {
  if (!btn) return;
  btn.setAttribute('role', 'checkbox');
  btn.setAttribute('aria-checked', on ? 'true' : 'false');
  const icon = sbAllIcon(on);
  if (btn.dataset.sbIcon === icon) return;
  btn.dataset.sbIcon = icon;
  const ic = btn.querySelector('.kptu-act-ic');
  if (ic) ic.innerHTML = sbIconHtml(icon);
}
