// 위치 고르기 창(이슈 5619번, 고른 모양 docs/design/approved/photo-location.md): 최근 · 자주 → 지도 누르기. 셋 중 어디서 골라도 아래에 'n장에 ○○' 한 줄이 나오고 [넣기]를 눌러야 들어간다.
// 폰은 아래 판(칩 두 줄 + 지도), 600px부터 두 칸(목록 | 지도). 모양은 CSS가 폭에 맞추므로 접었다 펴도 고른 것이 그대로다. 창 틀·뒤로가기·Esc는 공용 작은 창(small-form-modal.js).
// 지도는 [지도] 화면의 것을 잠깐 빌린다(새로 만들지 않는다). 주소 찾기(6단계) 칸은 목록 위에 온다.
import {openFormModal} from './small-form-modal.js';
import {waitInlineHtml} from './wait-state.js';
import {near} from './photo-noloc-model.mjs';
import {partStyles} from './part-styles.js';
await partStyles('photo-place-pick');

const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const many = n => Number(n).toLocaleString('ko-KR');
export const PICK_ID = 'photosPlacePick';
// 창의 뒤로가기 칸이 먼저 빠진 뒤에 넣는다: 넣기는 고르기 겹도 닫으므로, 두 겹이 한꺼번에 닫히면 뒤로가기가 한 칸 더 가 격자까지 닫혔다.
export function closeThen(modal, close, go) { const h = window.KPTUMobileModalHistory; if (h?.closeThen) h.closeThen(modal, go); else { close(); go(); } return true; }

/**
 * o: {title, scopes:[{id, text, items}](하나면 고르기 줄 없음), recent:[{lat, lon}], often:[{lat, lon, n, rep, when}], known(at) → 이름|null, alike(a, b) → 같은 동네인가, ask(at) → Promise<이름|''>,
 *  photo(item) → 작은 그림, map(into, hooks) → Promise<빌린 지도 | null>, trigger, pick(items, at, name)}
 */
export function openPlacePick(o) {
  let scope = o.scopes[0], at = null, text = '', waiting = false, map = null, closed = false, turn = 0;
  const say = make('span', 'photos-pk-say'); say.setAttribute('role', 'status');
  const spots = [...o.recent.map(x => ({...x, kind: 'recent'})), ...o.often.map(x => ({...x, kind: 'often'}))], buttons = [];
  const mapBox = make('div', 'photos-pk-map'); mapBox.setAttribute('role', 'region'); mapBox.setAttribute('aria-label', '지도에서 선택'); mapBox.dataset.pkMap = '';
  const paint = () => {
    const ok = modal.querySelector('[data-sfm-ok]'); ok.disabled = !at;
    if (!at) say.textContent = ''; else if (waiting) { say.innerHTML = waitInlineHtml(); say.prepend(`${many(scope.items.length)}장에 `); } else say.textContent = `${many(scope.items.length)}장에 ${text || '선택한 곳'}`;
    for (const b of scopeBox?.querySelectorAll('[data-pk-scope]') || []) b.setAttribute('aria-pressed', String(b.dataset.pkScope === scope.id));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(!!at && near(spots[i], at))));
    map?.pin(at);
  };
  function choose(p, {go = false} = {}) {
    const mine = ++turn; at = {lat: p.lat, lon: p.lon};
    const known = o.known(at); text = known ?? ''; waiting = known === null; paint(); if (go) map?.go(at);
    if (waiting) void o.ask(at).then(n => { if (closed || mine !== turn) return; text = n; waiting = false; paint(); });
  }
  // 이름을 늦게 받은 '최근' 칩이 앞 칩과 같은 동네면 하나만 남긴다(먼저 = 더 최근). 고른 칩은 그대로.
  function once() {
    const own = spots.flatMap((s, i) => (s.kind === 'recent' && buttons[i].isConnected ? [[s, buttons[i]]] : []));
    own.forEach(([s, b], i) => { const first = own.slice(0, i).find(([x, y]) => y.isConnected && o.alike(x, s)); if (!first || (at && near(s, at))) return; if (document.activeElement === b) first[1].focus(); b.remove(); });
  }
  let scopeBox = null;
  function fill(body) {
    if (o.scopes.length > 1) {
      scopeBox = make('div', 'photos-pk-scope'); const seg = make('span', 'ds-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '넣을 사진');
      for (const s of o.scopes) { const b = make('button', 'ds-seg-btn'); b.append(make('span', '', s.text), ' ', make('span', '', many(s.items.length))); b.type = 'button'; b.dataset.pkScope = s.id; b.addEventListener('click', () => { scope = s; paint(); }); seg.append(b); }
      scopeBox.append(seg); body.append(scopeBox);
    }
    const main = make('div', 'photos-pk-main'), list = make('div', 'photos-pk-list');
    for (const [kind, name] of [['recent', '최근'], ['often', '자주']]) {
      if (!spots.some(s => s.kind === kind)) continue;
      const row = make('div', 'photos-pk-row'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', name); row.append(make('span', 'photos-pk-cap', name));
      spots.forEach((s, i) => {
        if (s.kind !== kind) return;
        const b = buttons[i] = make('button', 'photos-pk-spot'); b.type = 'button'; b.dataset.pkSpot = kind;
        if (s.rep) { const im = make('span', 'photos-pk-im'); im.append(o.photo(s.rep)); b.append(im); }
        const nm = make('span', 'photos-pk-name'), known = o.known(s); b.append(nm);
        if (known === null) { nm.innerHTML = waitInlineHtml(); void o.ask(s).then(n => { nm.textContent = n || '이름 없는 장소'; once(); }); } else nm.textContent = known;
        if (s.n) b.append(make('span', 'photos-pk-n', `${many(s.n)}장`));
        b.addEventListener('click', () => choose(s, {go: true})); row.append(b);
      });
      list.append(row);
    }
    main.append(list, mapBox); main.classList.toggle('no-list', !spots.length); body.append(main);
    return spots.length ? '[data-pk-spot]' : '[data-sfm-close]';
  }
  const {modal, close} = openFormModal({id: PICK_ID, className: 'photos-pk', title: o.title, okLabel: '넣기', cancel: false, trigger: o.trigger, fill,
    onClose: () => { closed = true; map?.end(); map = null; },
    onSubmit: async () => {
      if (!at) return '위치를 선택해 주세요';
      return closeThen(modal, close, () => o.pick(scope.items, at, text));
    }});
  modal.querySelector('.sfm-foot').prepend(say); paint();
  void o.map(mapBox, {tap: p => choose(p), place: p => choose(p)}).then(got => {
    if (closed) { got?.end(); return; }
    map = got; if (!got) { mapBox.replaceChildren(make('p', 'photos-pk-off', '지금은 지도를 열 수 없어요 · 목록에서 선택해 주세요')); return; }
    if (at) map.pin(at);
  });
  return {close};
}
