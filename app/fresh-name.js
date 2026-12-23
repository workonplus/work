// 기본 이름 칸(NPSHEET, 요청 4327번, 설계 docs/design/note-props-sheet.md 6절): 새로 생긴 줄에 기본 이름('항목 2'·'글' 등)을 미리 넣는 칸은
// 그 이름이 통째로 골라진 채 열려, 치는 글이 기본 이름을 대신한다(뒤에 이어 붙지 않는다). 화면마다 코드를 쓰지 않고 칸에 표시만 붙인다:
//   <input data-fresh-name value="항목 2">
// 문서 한 곳에서 듣는다(time-input.js의 시간 칸과 같은 길).
//   · 초점이 오면 글 전체를 고른다.
//   · 손가락·마우스를 뗄 때 브라우저가 누른 자리에 커서를 찍어 고름을 푸는 기본 동작을 막고 다시 고른다(이미 초점을 가진 칸을 다시 눌러도 같다).
//   · 첫 입력이 오면 표시를 지운다(그 뒤로는 보통 칸 — 다시 눌러도 커서만 찍힌다).
//   · 비우고 떠나면 기본 이름으로 돌아가고, 그 change는 화면 쪽으로 가지 않는다(저장 없음).
// 기기에 아무것도 저장하지 않는다.
const ATTR = 'data-fresh-name';
const isFresh = el => !!el && typeof el.hasAttribute === 'function' && el.hasAttribute(ATTR);
const selectAll = el => { try { el.select(); } catch { /* 고를 수 없는 칸 */ } };

export function installFreshNames(doc = globalThis.document, timer = globalThis.setTimeout) {
  if (!doc || doc.__kptuFreshNames) return;
  doc.__kptuFreshNames = true;
  const defaults = new WeakMap(); // 표시가 지워진 뒤에도 '비우고 떠나면 기본 이름'을 지키려고 칸마다 기본 이름을 기억한다(칸이 사라지면 함께 사라짐)
  doc.addEventListener('focusin', event => {
    const el = event.target; if (!isFresh(el)) return;
    if (!defaults.has(el)) defaults.set(el, el.value);
    selectAll(el);
    timer(() => { if (isFresh(el) && doc.activeElement === el) selectAll(el); }, 0);
  });
  for (const type of ['mouseup', 'touchend']) doc.addEventListener(type, event => {
    const el = event.target; if (!isFresh(el)) return;
    if (event.cancelable) event.preventDefault();
    if (doc.activeElement !== el) el.focus?.(); // 손가락 떼기의 기본 동작을 막았으니 초점은 직접 준다
    selectAll(el);
  });
  doc.addEventListener('input', event => {
    const el = event.target; if (!isFresh(el)) return;
    if (!defaults.has(el)) defaults.set(el, el.defaultValue ?? '');
    el.removeAttribute(ATTR);
  });
  // 비우고 떠남: 기본 이름으로 되돌리고 change를 여기서 멈춘다(잡는 단계 — 화면의 저장 듣기보다 먼저).
  doc.addEventListener('change', event => {
    const el = event.target; if (!el || !defaults.has(el) || String(el.value ?? '').trim()) return;
    el.value = defaults.get(el);
    el.setAttribute(ATTR, '');
    event.stopImmediatePropagation(); event.stopPropagation();
  }, true);
}
// 새로 그린 칸에 표시를 붙인다(화면 쪽이 부르는 한 줄).
export function markFreshName(input) { if (input) { input.setAttribute(ATTR, ''); installFreshNames(input.ownerDocument); } return input; }
installFreshNames();
