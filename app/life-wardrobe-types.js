// 생활 › 옷장 코디의 유형 칩(고른 안 docs/design/approved/wardrobe-types.md): 줄 머리 아래 작은 칩 한 줄로 그 줄의 옷만 거른다. 오늘 코디·저장한 코디·[입은 옷] 창의 옷 줄이 같이 쓴다.
// - 거르기는 찾는 중의 모습이라 저장하지 않는다. 줄 묶음 요소(slots)에만 두고(loTypes), 화면을 떠나면 전체로 돌아온다.
// - 옷 칸은 다시 만들지 않고 hidden만 바꾼다. 고른 옷·다른 줄은 건드리지 않는다. 유형 판별은 wardrobe-type-model.mjs.
import {esc} from './list-edit.mjs';
import {typeChips} from './wardrobe-type-model.mjs';

const ALL = '*', REST = 'etc', keyOf = kind => kind || REST;
const worn = strip => new Set([...strip.querySelectorAll('[data-lo-type][aria-pressed="true"]')].map(b => b.dataset.loPick));
const partsOf = line => ({slot: line.dataset.loSlot, chips: line.querySelector(':scope > .lo-types'), strip: line.querySelector(':scope > .lo-strip')});
const paint = (line, state) => {
  const {chips, strip} = partsOf(line); if (!chips) return;
  for (const b of strip.querySelectorAll('[data-lo-type]')) b.hidden = !!state && b.dataset.loType !== state.key && b.getAttribute('aria-pressed') !== 'true' && !state.keep.has(b.dataset.loPick);
  for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.loChip === (state?.key || ALL)));
};
// 한 줄의 칩 글. label = 줄 이름, kinds = 그 줄에 등록한 옷들의 유형. 칩이 없는 줄이면 ''.
export function chipsHtml(slot, label, kinds) {
  const list = typeChips(slot, kinds); if (!list.length) return '';
  const chip = (key, name, say = '') => `<button type="button" class="ds-chip" data-lo-chip="${key}" aria-pressed="${key === ALL}"${say ? ` aria-label="${esc(say)}"` : ''}>${esc(name)}</button>`;
  return `<div class="lo-types" role="group" aria-label="${esc(label)} 유형" data-no-tab-swipe>${chip(ALL, '전체')}${list.map(c => chip(keyOf(c.key), c.name, `${c.name} ${c.n}벌`)).join('')}</div>`;
}
export const typeMark = kind => ` data-lo-type="${keyOf(kind)}"`;
// 고른 표시를 맞춘 뒤 부른다. slots.loWho(보고 있는 코디)가 바뀌었으면 남겨 둘 옷만 그 코디가 입은 옷으로 바꾼다.
export function fitTypes(slots, line) {
  const all = slots.loTypes ||= new Map(), {slot, chips, strip} = partsOf(line); let state = all.get(slot); if (!state) { paint(line, null); return; }
  if (!chips?.querySelector(`[data-lo-chip="${state.key}"]`)) { all.delete(slot); state = null; } // 그 유형의 옷이 없어졌다
  else if (state.who !== slots.loWho) Object.assign(state, {who: slots.loWho, keep: worn(strip)});
  paint(line, state);
}
// 칩을 누름. 같은 칩을 다시 누르면 전체. 누른 순간 입고 있던 옷은 다음 칩을 누를 때까지 남는다(옷을 바꿔도 칸이 손가락 밑에서 밀리지 않게). reach(줄, 칸) = 그 칸이 보이게 굴린다.
export function tapType(b, reach) {
  const slots = b.closest('[data-lo-slots]'), line = b.closest('[data-lo-slot]'), {slot, chips, strip} = partsOf(line), all = slots.loTypes ||= new Map(), key = b.dataset.loChip;
  if (key === ALL || key === all.get(slot)?.key) all.delete(slot); else all.set(slot, {key, who: slots.loWho, keep: worn(strip)});
  paint(line, all.get(slot) || null); strip.scrollLeft = 0; if (!all.has(slot)) reach(strip, strip.querySelector('[aria-pressed="true"]')); slots.loAt?.set(slot, strip.scrollLeft);
  if (b.offsetLeft < chips.scrollLeft || b.offsetLeft + b.offsetWidth > chips.scrollLeft + chips.clientWidth) chips.scrollTo({left: b.offsetLeft - (chips.clientWidth - b.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth'});
}
// 거르는 줄로 끌어 놓은 옷도 남긴다(놓은 옷이 사라져 보이지 않게).
export const holdType = (slots, slot, id) => { slots.loTypes?.get(slot)?.keep.add(id); };
export function clearTypes(slots) { if (!slots.loTypes?.size) return; slots.loTypes.clear(); for (const line of slots.querySelectorAll('[data-lo-slot]')) paint(line, null); }
// 줄을 다시 만들 때 밀어 둔 칩 줄이 처음으로 돌아가지 않게: 부르면 지금 자리를 적고, 돌려준 함수가 되돌린다.
export function holdChips(slots) {
  const at = [...slots.querySelectorAll('.lo-types')].filter(c => c.scrollLeft).map(c => [c.closest('[data-lo-slot]').dataset.loSlot, c.scrollLeft]);
  return () => { for (const [slot, x] of at) { const c = slots.querySelector(`[data-lo-slot="${slot}"] > .lo-types`); if (c) c.scrollLeft = x; } };
}
