// [위치 없는 사진]의 창 둘(이슈 5619번 4단계, 고른 모양 docs/design/approved/photo-location.md): [한꺼번에 넣기]와 [시계 맞추기].
// 창 틀·뒤로가기·Esc는 공용 작은 창(small-form-modal.js). 무엇을 권하는지는 photo-noloc-suggest.mjs, 넣는 일은 부르는 쪽(photo-noloc.js)이 한다.
import {openFormModal} from './small-form-modal.js';
import {sbAllHtml, sbIconHtml, sbAllIcon} from './select-bar-model.mjs';
import {WHY, SHIFT_MAX, shiftText, topSuggest} from './photo-noloc-suggest.mjs';
import {headText, runWhen} from './photo-noloc-model.mjs';
import {closeThen} from './photo-place-pick.js';
import {partStyles} from './part-styles.js';
await partStyles('photo-noloc');

const STEP = 40, HOUR = 3600000;
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const many = n => Number(n).toLocaleString('ko-KR');
const say = (modal, text = '') => { const el = make('span', 'photos-pk-say', text); el.setAttribute('role', 'status'); modal.querySelector('.sfm-foot').prepend(el); return el; };

/**
 * 제안 목록에 체크하고 한 번에 넣는다. 3시간 넘게 차이 나는 것('같은 날 찍음')은 보이되 처음에 체크가 꺼져 있다(사용자 결정).
 * o: {groups: [{day(글), at, why, items}], photo(item) → 작은 그림, name(el, at)(이름 채우기), trigger, done([{items, at}])}
 */
export function openBulk(o) {
  const on = new Set(o.groups.filter(g => g.why < 2)), rows = new Map(), list = make('div', 'photos-bulk-list'), foot = make('span'); let io = null, shown = 0;
  const row = g => {
    const b = make('button', 'photos-bulk-row'), ck = make('span', 'photos-bulk-ck'), two = make('span', 'photos-bulk-two'), nm = make('span'); b.type = 'button'; b.setAttribute('role', 'checkbox'); ck.setAttribute('aria-hidden', 'true');
    b.append(ck, ...[g.items[0], g.items[1]].map(it => { const im = make('span', 'photos-pk-im'); if (it) im.append(o.photo(it)); else im.classList.add('is-none'); return im; }));
    o.name(nm, g.at); two.append(nm, make('span', 'photos-bulk-why', `${g.day} · ${WHY[g.why]}`)); b.append(two, make('span', 'photos-pk-n', `${many(g.items.length)}장`));
    b.addEventListener('click', () => { if (on.has(g)) on.delete(g); else on.add(g); paint(); }); rows.set(g, b); return b;
  };
  const grow = () => { const next = o.groups.slice(shown, shown + STEP); shown += next.length; foot.before(...next.map(row)); };
  const mark = (b, yes) => { b.setAttribute('aria-checked', String(yes)); b.querySelector('.photos-bulk-ck').innerHTML = sbIconHtml(sbAllIcon(yes)); };
  function paint() {
    for (const [g, b] of rows) mark(b, on.has(g));
    const every = on.size === o.groups.length, n = o.groups.reduce((s, g) => s + (on.has(g) ? g.items.length : 0), 0);
    all.setAttribute('aria-checked', every ? 'true' : on.size ? 'mixed' : 'false'); all.querySelector('.kptu-act-ic').innerHTML = sbIconHtml(sbAllIcon(every));
    text.textContent = `${many(on.size)}건 · ${many(n)}장`; modal.querySelector('[data-sfm-ok]').disabled = !on.size;
  }
  const {modal, close} = openFormModal({id: 'photosPlaceBulk', className: 'photos-pk photos-bulk', title: `제안 ${many(o.groups.length)}건`, okLabel: '넣기', cancel: false, trigger: o.trigger, onClose: () => io?.disconnect(),
    fill: body => { list.append(foot); body.append(list); grow(); return '.photos-bulk-row'; },
    onSubmit: async () => { const sets = o.groups.filter(g => on.has(g)).map(g => ({items: g.items, at: g.at})); return sets.length ? closeThen(modal, close, () => o.done(sets)) : '넣을 제안을 선택해 주세요'; }});
  const text = say(modal), x = modal.querySelector('[data-sfm-close]'); x.insertAdjacentHTML('beforebegin', `<div class="head-btns">${sbAllHtml({attrs: 'data-bulk-all'})}</div>`); // 공용 머리 줄 단추(상자 없음)
  const all = modal.querySelector('[data-bulk-all]');
  all.addEventListener('click', () => { if (on.size === o.groups.length) on.clear(); else o.groups.forEach(g => on.add(g)); paint(); });
  paint();
  if (globalThis.IntersectionObserver) { io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && shown < o.groups.length) { grow(); paint(); io.unobserve(foot); io.observe(foot); } }, {root: list, rootMargin: '400px'}); io.observe(foot); } else while (shown < o.groups.length) grow();
  return {close};
}

/**
 * 카메라 시계 차이를 권할 때만 쓸 값으로 맞춘다. 찍은 시각은 바꾸지 않는다.
 * o: {run, items(남은 사진, 최근 먼저), ev(근거), shift(처음 값), photo, name(el, at), trigger, done(시간)}
 */
export function openClock(o) {
  let h = o.shift; const strip = make('div', 'photos-clock-strip'), rows = make('dl', 'photos-clock'), off = make('span', 'photos-clock-off'), to = make('dd'), sg = make('dd'), old = o.items.slice().reverse();
  for (const k of [0, .2, .4, .6, .8, .999]) { const im = make('span', 'photos-pk-im'); im.append(o.photo(old[Math.floor(k * old.length)])); strip.append(im); }
  off.setAttribute('role', 'status');
  const step = (d, text, label) => { const b = make('button', 'secondary', text); b.type = 'button'; b.dataset.clockStep = String(d); b.setAttribute('aria-label', label); b.addEventListener('click', () => { h = Math.max(-SHIFT_MAX, Math.min(SHIFT_MAX, h + d)); paint(); }); return b; };
  const less = step(-1, '−', '1시간 앞으로'), more = step(1, '＋', '1시간 뒤로'), gap = make('dd'); gap.append(less, off, more);
  for (const [k, dd] of [['적힌 시각', make('dd', '', runWhen(o.items))], ['차이', gap], ['맞춘 시각', to], ['제안', sg]]) rows.append(make('dt', '', k), dd);
  function paint() {
    off.textContent = shiftText(h); less.disabled = h <= -SHIFT_MAX; more.disabled = h >= SHIFT_MAX; to.textContent = runWhen(o.items, false, h * HOUR);
    const top = topSuggest(o.items, o.ev, h); if (!top) { sg.textContent = '없음'; return; }
    const nm = make('span', 'photos-clock-name'); o.name(nm, top.at); sg.replaceChildren(nm, make('span', '', ` · ${many(top.n)}장`));
  }
  const {modal, close} = openFormModal({id: 'photosClock', className: 'photos-clock-win', title: '시계 맞추기', okLabel: '맞추기', cancel: false, trigger: o.trigger,
    fill: body => { body.append(strip, rows); return '[data-clock-step="1"]'; }, onSubmit: async () => closeThen(modal, close, () => o.done(h))});
  modal.querySelector('.modal-head h2').append(make('span', 'photos-clock-of', `${headText(o.run.head)} ${many(o.items.length)}장`));
  paint(); return {close};
}
