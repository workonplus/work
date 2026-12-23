// PHOTO-사람 ③-1·③-2(요청 3652번): 사진 [사람] 보기의 화면. 고른 모양 docs/design/approved/photo-people.md, 설계 docs/design/photo-people-screen.md.
// - 목록: 맨 위 '맞는지 확인할 사진 n'(0이면 없음) → 사람(사진 많은 순) → 이름 없는 사람. 다 받은 뒤 한 번에 그린다.
// - 맞는지 확인: 사람마다 얼굴을 한꺼번에 보고 아닌 것만 눌러 뺀다(사용자 결정 2026-12-23). 단추 하나로 저장, [되돌리기].
// - 사진 칸·크게 보기·고르기·알림은 사진 화면(photos.js)의 것을 그대로 쓴다(ctx로 받음). 얼굴은 폰의 작은 그림을 상자 자리로 잘라 그리고 저장하지 않는다.
import {groupAsks, faceCrop, faceSize, phoneId, dayWord, byMonth, judgeWord, judgedWord, cleanName, nameTrouble, NAME_MAX} from './photo-people-model.mjs';
import {readPeople, readAsks, readFaces, judgeFaces, undoJudge, nameGroup, undoName, renamePerson, hideGroup} from './photo-people-data.js';
import {openFormModal} from './small-form-modal.js';
import {compileFind} from './find-match-model.mjs';
import {slotImg} from './img-slot.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';

const FRESH_MS = 5 * 60 * 1000; // 5분 안에 받은 목록은 다시 묻지 않는다(내가 바꾼 뒤에는 다시)
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const button = (className, attrs = {}) => { const b = make('button', className); b.type = 'button'; for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v); return b; };

/**
 * ctx: {rt, phone, host(그릴 칸), newGrid(), cell(item, i), setItems(list), items(), shown()(지금 [사람] 보기인지), hit(글자)(찾는 글에 맞는지), notify, onStage()}
 */
export function createPhotoPeople(ctx) {
  const {rt, phone, host} = ctx;
  let list = null, listAt = 0, loading = null, failed = false, run = 0, edits = 0, layer = null;
  let at = {k: 'home'}, page = null, asks = null, homeY = 0;
  const no = new Set();       // 확인 화면에서 '아니에요'로 누른 얼굴
  let sending = Promise.resolve();

  // 얼굴 칸: 폰의 작은 그림에서 상자 자리만 보이게. 못 받으면 공용 칸의 ↻.
  function faceEl(face, className = 'photos-face') {
    const box = make('span', className); box.setAttribute('aria-hidden', 'true');
    if (!face) { box.dataset.none = ''; return box; }
    const img = make('img'); img.alt = ''; img.decoding = 'async'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; box.append(img);
    const load = () => slotImg(box, img, phone.thumbUrl({phoneId: phoneId(face.key)}, faceSize(face.box)), {passive: true, onShown: () => {
      const c = faceCrop(face.box, img.naturalWidth, img.naturalHeight); if (!c) return;
      for (const k of ['width', 'height', 'left', 'top']) img.style[k] = `${c[k]}%`;
    }});
    load(); return box;
  }
  const head = (title, n = '') => { const h = make('h2', 'photos-pp-head', title); if (n) h.append(make('small', '', n)); return h; };
  function backRow(title, n) {
    const p = make('p', 'photos-fx-here photos-pp-here'), back = button('mini', {'data-pp-back': '', 'aria-label': '사람 목록으로'});
    back.textContent = '‹ 사람'; back.addEventListener('click', leave);
    p.append(back, make('b', '', title)); if (n) p.append(` · ${n}`); return p;
  }

  // ---- 들어가고 나오기: 뒤로가기 = 이 겹만 닫고 목록의 보던 자리로 ----
  function go(next) {
    if (at.k === 'home') homeY = window.scrollY || 0;
    at = next; page = null; asks = null; no.clear(); ctx.setItems([]);
    layer = window.KPTURouter?.layer?.open('photos-people', {reopen: () => go(next), close: () => { layer = null; if (at.k !== 'home') home(); return true; }}) || null;
    render(); window.scrollTo?.(0, 0);
  }
  function home() {
    at = {k: 'home'}; page = null; asks = null; no.clear(); ctx.setItems([]); ctx.onStage?.();
    if (ctx.shown()) { render(); requestAnimationFrame(() => window.scrollTo?.(0, homeY)); }
  }
  function leave() { const l = layer; layer = null; home(); l?.close(); } // 스스로 닫을 때는 라우터가 close를 부르지 않는다

  // ---- 목록 ----
  async function loadList() {
    const mine = run; let again; failed = false;
    // 받는 사이 내가 바꿨으면 그 답은 옛것이라 버리고, 저장이 끝난 뒤 다시 받는다.
    try { do { await sending; again = edits; const v = await readPeople(rt); if (mine !== run) return; if (again === edits) { list = v; listAt = Date.now(); } } while (again !== edits); }
    catch { if (mine === run) failed = !list; }
    finally { if (mine === run) { loading = null; if (ctx.shown() && at.k === 'home') paintHome(); } }
  }
  const stale = () => !list || Date.now() - listAt > FRESH_MS;
  function person(p) {
    const b = button('photos-pp', {'data-pp-person': p.id, 'aria-label': `${p.name}, 사진 ${p.photos}장`});
    b.append(faceEl(p.cover), make('b', '', p.name), make('small', '', `${p.photos}장`)); b.addEventListener('click', () => go({k: 'person', id: p.id})); return b;
  }
  function paintHome() {
    if (!list) { host.innerHTML = failed ? failHtml({text: '사람 목록을 읽지 못했어요.', retry: 'data-pp-retry'}) : waitHtml({rows: 4, h: 72}); return; }
    const out = [], people = list.people.filter(p => ctx.hit(p.name));
    if (list.asks && !ctx.finding()) {
      const b = button('photos-pp-todo', {'data-pp-asks': ''}), row = make('span', 'photos-pp-todofaces');
      list.people.filter(p => p.asks).slice(0, 4).forEach(p => row.append(faceEl(p.cover)));
      b.append(row, make('b', '', '맞는지 확인할 사진'), make('i', '', String(list.asks))); b.addEventListener('click', () => go({k: 'asks'})); out.push(b);
    }
    if (people.length) { const g = make('div', 'photos-pps'); g.append(...people.map(person)); out.push(head('사람', `${people.length}명`), g); }
    if (list.groups.length && !ctx.finding()) {
      const g = make('div', 'photos-pps');
      list.groups.forEach((x, i) => { const b = button('photos-pp', {'data-pp-group': x.id, 'aria-label': `이름 없는 사람 ${i + 1}, 사진 ${x.photos}장, 이름 붙이기`}); b.append(faceEl(x.faces[0]), make('small', '', `${x.photos}장`)); b.addEventListener('click', () => naming(x, b)); g.append(b); });
      out.push(head('이름 없는 사람', `${list.groups.length + list.more}명`), g);
    }
    if (out.length) host.replaceChildren(...out); else host.innerHTML = emptyHtml(ctx.finding() ? '맞는 사람이 없어요.' : '모인 사람이 없어요.');
  }

  // ---- 이름 붙이기·바꾸기·안 모으기(③-2). 화면은 바로 바뀌고 서버는 뒤에서, 저장은 차례대로 하나씩. ----
  const refresh = () => { if (!ctx.shown()) return; if (at.k === 'home') render(); else if (at.k === 'person') paintPhotos(); };
  // apply = 화면 목록만 바꾼 새 목록, save = 서버 저장(되돌릴 것을 돌려줌), back = 서버 되돌리기. 실패하면 앞 모양으로 돌리고 서버 목록을 다시 받는다.
  function change(apply, text, save, back, label) {
    const before = list; let got, ok = true;
    list = apply(list); edits++; listAt = 0;
    const revert = () => { if (list) { list = before; edits++; listAt = 0; refresh(); } };
    sending = sending.then(async () => { got = await save(); }).catch(() => { ok = false; revert(); ctx.notify('저장하지 못했어요. 다시 눌러 주세요.', {error: true}); });
    refresh();
    ctx.notify(text, {label, undo: () => {
      const p = sending.then(async () => { if (!ok) return {silent: true}; await back(got); revert(); return true; });
      sending = p.catch(() => { edits++; listAt = 0; }); return p;
    }});
  }
  const byPhotos = l => [...l].sort((a, b) => b.photos - a.photos);
  function join(g, p, name = '') {
    const id = p?.id || crypto.randomUUID();
    change(l => ({...l, groups: l.groups.filter(x => x.id !== g.id), people: byPhotos(p ? l.people.map(x => (x.id === id ? {...x, photos: x.photos + g.photos} : x)) : [...l.people, {id, name, photos: g.photos, asks: 0, cover: g.faces[0] || null}])}),
      p ? judgedWord(p.name, g.photos, 0) : `${name} 사진 ${g.photos}장을 모았어요`, () => nameGroup(rt, g.id, id, name), got => undoName(rt, got), '이름 붙이기');
  }
  function nameBox(value, onType) {
    const i = make('input', 'photos-name-in'); i.type = 'text'; i.value = value; i.maxLength = NAME_MAX; i.placeholder = '이름'; i.autocomplete = 'off'; i.setAttribute('aria-label', '이름'); i.dataset.ppName = '';
    i.addEventListener('input', () => onType?.(cleanName(i.value)));
    i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); i.closest('.modal')?.querySelector('[data-sfm-ok]')?.click(); } });
    return i;
  }
  function naming(g, trigger) {
    let input, told = ''; const same = make('div', 'photos-name-same'), strip = make('div', 'photos-name-faces');
    const w = openFormModal({id: 'photosPeopleName', className: 'photos-name-modal', title: `이름 붙이기 · ${g.photos}장`, okLabel: '저장', trigger,
      fill: body => {
        strip.append(...g.faces.map(f => faceEl(f)));
        input = nameBox('', t => { told = ''; const find = compileFind(t); same.replaceChildren(...(t ? list.people.filter(p => find.test(p.name)).slice(0, 4) : []).map(p => {
          const b = button('photos-name-add', {'data-pp-add': p.id}); b.append(faceEl(p.cover), make('span', '', `${p.name}에 더하기`), make('small', '', `${p.photos}장`));
          b.addEventListener('click', () => { w.close(); join(g, p); }); return b;
        })); });
        body.append(strip, input, same); return '[data-pp-name]';
      },
      onSubmit: async () => { const name = cleanName(input.value), why = nameTrouble(name, list.people, {told}); if (why) { told = name; input.focus(); return why; } join(g, null, name); return true; }});
    const hide = button('secondary photos-name-hide', {'data-pp-hide': ''}); hide.textContent = '안 모으기';
    hide.addEventListener('click', () => { w.close(); change(l => ({...l, groups: l.groups.filter(x => x.id !== g.id)}), '이 사람은 안 모아요', () => hideGroup(rt, g.id, true), () => hideGroup(rt, g.id, false), '안 모으기'); });
    w.modal.querySelector('.sfm-foot').prepend(hide);
    // 얼굴을 더 보여 준다(목록에는 넷뿐). 못 읽으면 넷만.
    readFaces(rt, {group: g.id}).then(v => { const seen = new Set(g.faces.map(f => f.id)); strip.append(...v.faces.filter(f => !seen.has(f.id)).slice(0, 10).map(f => faceEl(f))); }, () => {});
  }
  const who = () => (at.k === 'person' && list?.people.find(p => p.id === at.id)) || null;
  function rename(trigger) {
    const p = who(); if (!p) return; let input, told = '';
    openFormModal({id: 'photosPeopleName', className: 'photos-name-modal', title: '이름 바꾸기', okLabel: '저장', trigger,
      fill: body => { input = nameBox(p.name, () => { told = ''; }); body.append(input); requestAnimationFrame(() => input.select()); return '[data-pp-name]'; },
      onSubmit: async () => {
        const name = cleanName(input.value), why = name === p.name ? '' : nameTrouble(name, list.people, {self: p.id, told}); if (why) { told = name; input.focus(); return why; }
        if (name !== p.name) change(l => ({...l, people: l.people.map(x => (x.id === p.id ? {...x, name} : x))}), '이름을 바꿨어요', () => renamePerson(rt, p.id, name), () => renamePerson(rt, p.id, p.name), '이름 바꾸기');
        return true;
      }});
  }

  // ---- 한 사람의 사진 ----
  async function loadPage() {
    const p = page; if (!p || p.loading || p.done) return;
    p.loading = true; p.failed = false;
    try {
      const got = await readFaces(rt, {person: at.id}, p.offset);
      const days = new Map(); for (const f of got.faces) if (!p.seen.has(f.key)) { p.seen.add(f.key); days.set(phoneId(f.key), f.day); }
      const photos = days.size ? await phone.byIds([...days.keys()]) : [];
      if (page !== p) return;
      p.offset += got.faces.length; p.done = !got.more; p.missing += days.size - photos.length;
      const at_ = it => days.get(String(it.phoneId)) || it.day || '';
      photos.sort((a, b) => at_(b).localeCompare(at_(a)) || String(b.taken_at || '').localeCompare(String(a.taken_at || '')));
      ctx.setItems([...ctx.items(), ...photos]);
    } catch { if (page === p) p.failed = true; }
    finally { if (page === p) { p.loading = false; if (ctx.shown()) paintPhotos(); } }
  }
  function paintPhotos() {
    const me = who(), items = ctx.items(), p = page;
    const out = [backRow(me?.name || '사람', me ? `${me.photos}장` : '')];
    let i = 0;
    for (const m of byMonth(items)) { const grid = ctx.newGrid(); for (const it of m.items) grid.append(ctx.cell(it, i++)); out.push(head(m.title), grid); }
    host.replaceChildren(...out);
    const tail = html => host.insertAdjacentHTML('beforeend', html);
    if (p.failed) tail(failHtml({text: '사진을 읽지 못했어요.', retry: 'data-pp-more'}));
    else if (!p.done) { tail(waitHtml({rows: items.length ? 1 : 3, h: 72})); watch(host.lastElementChild); }
    else if (!items.length) tail(emptyHtml(p.missing ? '이 폰에 남아 있는 사진이 없어요.' : '사진이 없어요.'));
    else if (p.missing) host.append(make('p', 'photos-muted', `이 폰에 없는 사진 ${p.missing}장은 빼고 보여요.`));
  }
  let io = null;
  function watch(foot) { // 아래쪽이 가까워지면 다음 쪽
    io?.disconnect(); if (page.loading) return;
    if (typeof IntersectionObserver !== 'function') { void loadPage(); return; }
    io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); void loadPage(); } }, {rootMargin: '600px 0px'}); io.observe(foot);
  }

  // ---- 맞는지 확인(한꺼번에 보고 아닌 것만 빼기) ----
  async function loadAsks() {
    const mine = asks = {loading: true, groups: []};
    try { await sending; if (!list) list = await readPeople(rt); mine.groups = groupAsks(await readAsks(rt), list.people); } catch { mine.failed = true; }
    mine.loading = false; if (asks === mine && ctx.shown()) paintAsks();
  }
  function askSection(g) {
    const sec = make('section', 'photos-ask'), top = make('div', 'photos-ask-top'), words = make('div'), faces = make('div', 'photos-ask-faces'), save = button('primary photos-ask-save', {'data-pp-judge': g.person.id});
    sec.setAttribute('aria-label', `${g.person.name} 맞는지 확인`);
    words.append(make('b', '', `${g.person.name} 맞나요?`), make('small', '', `${g.faces.length}장 · 아닌 얼굴만 눌러 빼기`)); top.append(faceEl(g.person.cover), words);
    const word = () => { save.textContent = judgeWord(g.faces.length, g.faces.filter(f => no.has(f.id)).length); };
    for (const f of g.faces) {
      const b = button('photos-ask-face', {'data-pp-face': f.id}), tag = make('span');
      const mark = () => { const out = no.has(f.id); b.setAttribute('aria-pressed', String(out)); b.setAttribute('aria-label', `${dayWord(f.day)} 얼굴 빼기`); tag.textContent = out ? '아니에요' : dayWord(f.day); };
      b.append(faceEl(f, 'photos-face is-square'), tag); mark();
      b.addEventListener('click', () => { if (no.has(f.id)) no.delete(f.id); else no.add(f.id); mark(); word(); }); faces.append(b);
    }
    word(); save.addEventListener('click', () => judge(g)); sec.append(top, faces, save); return sec;
  }
  function paintAsks() {
    const out = [backRow('맞는지 확인', '')];
    if (!asks.loading && !asks.failed) out.push(...asks.groups.map(askSection));
    host.replaceChildren(...out);
    if (asks.loading) host.insertAdjacentHTML('beforeend', waitHtml({rows: 3, h: 72}));
    else if (asks.failed) host.insertAdjacentHTML('beforeend', failHtml({text: '확인할 사진을 읽지 못했어요.', retry: 'data-pp-asks-retry'}));
    else if (!asks.groups.length) host.insertAdjacentHTML('beforeend', emptyHtml('확인할 사진이 없어요.'));
  }
  // 화면에 바로 반영하고 서버는 뒤에서. 저장은 차례대로 하나씩(되돌리기가 앞 저장을 앞지르지 않게). 실패하면 그 묶음을 제자리에 돌려놓는다.
  function count(g, yes, all) { edits++; list.asks = Math.max(0, list.asks + all); const p = list.people.find(x => x.id === g.person.id); if (p) { p.asks = Math.max(0, p.asks + all); p.photos = Math.max(0, p.photos + yes); } listAt = 0; }
  function judge(g) {
    const mine = asks, spot = mine.groups.indexOf(g); if (spot < 0) return;
    const out = g.faces.filter(f => no.has(f.id)).map(f => f.id), yes = g.faces.filter(f => !no.has(f.id)).map(f => f.id);
    const put = () => { count(g, -yes.length, g.faces.length); mine.groups.splice(Math.min(spot, mine.groups.length), 0, g); if (asks === mine && ctx.shown()) paintAsks(); else if (ctx.shown() && at.k === 'home') paintHome(); };
    mine.groups.splice(spot, 1); count(g, yes.length, -g.faces.length); paintAsks();
    let ok = true;
    sending = sending.then(() => judgeFaces(rt, g.person.id, yes, out)).catch(() => { ok = false; put(); ctx.notify('저장하지 못했어요. 다시 눌러 주세요.', {error: true}); });
    ctx.notify(judgedWord(g.person.name, yes.length, out.length), {label: '사람 확인', undo: () => {
      const back = sending.then(async () => { if (!ok) return {silent: true}; await undoJudge(rt, g.person.id, yes, out); put(); return true; });
      sending = back.catch(() => { listAt = 0; }); return back;
    }});
  }

  function render() {
    io?.disconnect(); ctx.onStage?.();
    if (at.k === 'home') { paintHome(); if (stale() && !loading) loading = loadList(); return; }
    if (at.k === 'asks') { if (!asks) void loadAsks(); paintAsks(); return; }
    if (!list && !loading) loading = loadList().then(() => { if (ctx.shown() && page) paintPhotos(); });
    if (!page) { page = {offset: 0, seen: new Set(), missing: 0, loading: false, done: false, failed: false}; void loadPage(); }
    paintPhotos();
  }
  host.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b || !ctx.shown()) return;
    if (b.matches('[data-pp-retry]')) { failed = false; paintHome(); loading = loadList(); }
    else if (b.matches('[data-pp-more]')) { page.failed = false; paintPhotos(); void loadPage(); }
    else if (b.matches('[data-pp-asks-retry]')) { void loadAsks(); paintAsks(); }
  });
  return {
    render, repaint: () => (at.k === 'person' ? paintPhotos() : render()), who, rename,
    inside: () => at.k !== 'home', photos: () => at.k === 'person',
    // 다른 보기로 가거나 화면을 떠남: 겹을 닫고 목록 자리로(다시 그리지 않음).
    drop({fromBack = false} = {}) { io?.disconnect(); const l = layer; layer = null; at = {k: 'home'}; page = null; asks = null; no.clear(); ctx.setItems([]); if (l && !fromBack) l.close(); },
    reset() { run++; list = null; listAt = 0; loading = null; failed = false; homeY = 0; this.drop({fromBack: true}); },
  };
}
