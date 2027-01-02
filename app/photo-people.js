// PHOTO-사람 ③-1~③-4·③-6(요청 3652번): 사진 [사람] 보기의 화면. 고른 모양 docs/design/approved/photo-people.md, 설계 docs/design/photo-people-screen.md.
// - 목록: 맨 위 '맞는지 확인할 사진 n'(0이면 없음) → 사람(사진 많은 순) → 이름 없는 사람. 다 받은 뒤 한 번에 그린다.
// - 맞는지 확인: 사람마다 얼굴을 한꺼번에 보고 아닌 것만 눌러 뺀다(사용자 결정 2026-12-23). 단추 하나로 저장, [되돌리기].
// - 사진 칸·크게 보기·고르기·알림은 사진 화면(photos.js)의 것을 그대로 쓴다(ctx로 받음). 얼굴은 폰의 작은 그림(원드라이브 사진이면 Microsoft가 준 작은 그림)을 상자 자리로 잘라 그리고 저장하지 않는다.
import {groupAsks, faceCrop, faceSize, phoneId, dayWord, byMonth, judgeWord, judgedWord, cleanName, nameTrouble, NAME_MAX, faceTags, splitNames, onPhoneKey, scanWord} from './photo-people-model.mjs';
import {readPeople, readAsks, readFaces, judgeFaces, undoJudge, tidyAsks, nameGroup, undoName, renamePerson, hideGroup, moveFaces, undoMove, notFaces, undoNot, chooseCover, undoCover, mergePeople, unmergePeople, deletePerson, readPhotoFaces, placeFace, undoPlace, findPeoplePhotos, readWith} from './photo-people-data.js';
import {odLibrary, odPhotoUrl} from './diary-onedrive.js';
import {toItem} from './photos-model.mjs';
import {askConfirm} from './small-notice.js';
import {askChoice} from './ask-pick.js';
import {openFormModal} from './small-form-modal.js';
import {compileFind} from './find-match-model.mjs';
import {slotImg, slotLoading, slotFailed} from './img-slot.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {bindToggleGrid} from './photo-grid-drag.js';
import {createFaceLane} from './face-lane.js';
import {createGoneCheck, onPhone} from './photo-people-gone.js';
import {attachPhotoLongPress} from './photo-longpress.js';

const TWICE_MS = 400; // 같은 자리를 빠르게 두 번 누른 둘째 누름은 새로 나온 단추가 받지 않는다
const AGAIN_MS = 700; // 못 받은 얼굴을 저절로 한 번 더 받기까지
const OD_SIZE = 'face'; // 원드라이브 작은 그림 크기(긴 변 640 — 폰이 얼굴을 찾은 그림과 같다)
const FRESH_MS = 5 * 60 * 1000; // 5분 안에 받은 목록은 다시 묻지 않는다(내가 바꾼 뒤에는 다시)
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const button = (className, attrs = {}) => { const b = make('button', className); b.type = 'button'; for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v); return b; };

/**
 * ctx: {rt, phone, gone(item)(지우는 중인 칸인지), host(그릴 칸), newGrid(), cell(item, i), setItems(list), items(), shown()(지금 [사람] 보기인지), hit(글자)(찾는 글에 맞는지), notify, onStage(),
 *  크게 보기: phoneOf(item)(같은 사진의 폰 사본), viewing()(열려 있는지), redraw()(얼굴 줄 다시), openPerson(번호)}
 */
export function createPhotoPeople(ctx) {
  const {rt, phone, host} = ctx;
  let list = null, listAt = 0, scanned = null, loading = null, failed = false, run = 0, edits = 0, layer = null;
  let at = {k: 'home'}, page = null, asks = null, homeY = 0;
  const no = new Set();       // 확인 화면에서 '아니에요'로 누른 얼굴
  let sending = Promise.resolve();

  const lane = createFaceLane();
  // 얼굴 칸: 폰의 작은 그림에서 상자 자리만 보이게. 못 받으면 저절로 한 번 더 받고, 그래도 안 되면 공용 칸의 ↻(tap = 단추 안이 아닌 칸이라 눌러서 다시 받는다).
  function faceEl(face, className = 'photos-face', tap = false) {
    const box = make('span', className); box.setAttribute('aria-hidden', 'true');
    if (!face) { box.dataset.none = ''; return box; }
    const img = make('img'); img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; box.append(img);
    let tries = 0;
    const show = (src, done = () => {}) => slotImg(box, img, src, {passive: !tap, retry: tap ? load : null, onShown: () => {
      done(); const c = faceCrop(face.box, img.naturalWidth, img.naturalHeight); if (!c) return;
      for (const k of ['width', 'height', 'left', 'top']) img.style[k] = `${c[k]}%`;
    }, onFailed: () => { done(); if (tries++) return; slotLoading(box); setTimeout(() => { if (box.isConnected) load({late: true}); }, AGAIN_MS); }});
    const load = ({late = false} = {}) => {
      // 폰: 보이는 칸부터 몇 장씩만(face-lane.js). 주소는 차례가 됐을 때 만든다(그사이 앱 열쇠가 바뀔 수 있다).
      if (onPhoneKey(face.key)) { slotLoading(box); lane(box, done => {
        show(phone.thumbUrl({phoneId: phoneId(face.key)}, faceSize(face.box)), done);
        return () => { img.onload = img.onerror = null; img.removeAttribute('src'); slotLoading(box); }; // 화면에서 멀어지면 거둔다
      }, {late}); return; }
      // 원드라이브: 주소는 여러 장을 한 번에 묻는 사진 대기열(od-thumb-loader)로. 못 받으면 ↻.
      slotLoading(box); odPhotoUrl(face.key, OD_SIZE, {rt}).then(src => show(src), e => slotFailed(box, tap ? load : null, e?.code || 'error', {passive: !tap}));
    };
    if (onPhoneKey(face.key)) load(); else whenNear(box, load);
    return box;
  }
  // 원드라이브 얼굴은 보일 때가 되어야 주소를 묻는다(목록 아래쪽 얼굴까지 한꺼번에 묻지 않게).
  let nearIo = null; const nearRun = new WeakMap();
  function whenNear(el, run) {
    if (typeof IntersectionObserver !== 'function') { run(); return; }
    nearIo ||= new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { nearIo.unobserve(e.target); const go = nearRun.get(e.target); nearRun.delete(e.target); go?.(); } }, {rootMargin: '300px'});
    nearRun.set(el, run); nearIo.observe(el);
  }

  // ---- 사진 칸 찾기: 열쇠 → 사진 칸(폰은 폰 앱, 원드라이브는 서버 색인). 지워졌거나 꺼 둔 폴더의 사진은 빠진다. ----
  const keyOf = item => (item?.kind === 'phone' ? `ms:${item.phoneId}` : item?.source === 'onedrive' ? item.id : '');
  const od = new Map(); let odAt = 0; // 원드라이브 사진 번호 → 칸 | null(없음). 5분 기억(같은 얼굴을 다시 그릴 때 또 묻지 않게)
  async function odItems(ids) {
    if (Date.now() - odAt > FRESH_MS) { od.clear(); odAt = Date.now(); }
    const want = ids.filter(id => !od.has(id)), mine = run;
    for (let i = 0; i < want.length; i += 200) {
      const part = want.slice(i, i + 200), lib = await odLibrary(rt, {filter: 'star', starIds: part, limit: 200}), got = new Map(lib.items.map(p => [p.id, toItem(p)]));
      if (mine === run) for (const id of part) if (got.has(id) || !lib.indexing) od.set(id, got.get(id) || null); // 색인을 다 받기 전이면 없는 것은 아직 모르는 것이라 적지 않는다
    }
    return ids.map(id => od.get(id)).filter(x => x && !ctx.gone?.(x));
  }
  // 원드라이브 연결이 끊겨 있으면 폰 사진만(그 까닭은 [사진] 보기가 알린다).
  const cut = e => { if (/^onedrive_(not_|folder_not|auth_expired|reconnect)/.test(String(e?.message || ''))) return []; throw e; };
  async function photosOf(keys) {
    const all = [...new Set(keys)], ph = all.filter(onPhoneKey).map(phoneId), cloud = all.filter(k => !onPhoneKey(k));
    const [a, b] = await Promise.all([ph.length ? phone.byIds(ph) : [], cloud.length ? odItems(cloud).catch(cut) : []]); return [...a, ...b];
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

  // ---- 없는 사진의 얼굴 빼기: 여기 한 곳 ----
  // 지운 사진·번호가 바뀐 사진은 서버가 '없어짐'으로 표시해 모든 목록과 장수에서 뺀다(photo-people-gone.js). 화면은 얼굴을 그리기 전에 지금 열 수 있는 사진인지만 한 번 더 본다 —
  // 방금 지운 사진, 꺼 둔 폴더의 사진(없는 사진이 아니라 표시하지 않음), 아직 표시를 모르는 옛 서버. 얼굴을 그리는 칸은 모두 real()·facesOf()를 거친 얼굴만 받는다.
  const missing = createGoneCheck({rt, phone});
  // 사진 열쇠 → 'on'(열 수 있음) · 'gone'(없음) · 'shut'(일부만 허용한 폰이라 안 보임) · 'unread'(목록을 못 읽어 모름: 폰이 답하지 않음·원드라이브 연결 끊김·색인을 다 받기 전).
  async function openable(keys) {
    const all = [...new Set(keys)], ph = all.filter(onPhoneKey), cloud = all.filter(k => !onPhoneKey(k)), ids = ph.map(phoneId);
    const onIt = async () => {
      if (!ids.length) return () => 'gone';
      const sure = await onPhone(phone, ids).catch(() => null); if (sure) return id => (sure.has(id) ? 'on' : 'gone');
      const some = await phone.byIds(ids).then(l => new Set(l.map(x => x.phoneId)), () => null), off = some && phone.state().access === 'partial' ? 'shut' : 'unread';
      return id => (some?.has(id) ? 'on' : off);
    };
    const [a, b] = await Promise.all([onIt(), cloud.length ? odItems(cloud).then(l => new Set(l.map(keyOf)), () => null) : null]);
    return new Map([...ph.map(k => [k, a(phoneId(k))]), ...cloud.map(k => [k, b?.has(k) ? 'on' : b && od.has(k) ? 'gone' : 'unread'])]);
  }
  // 열 수 없는 사진의 얼굴만 뺀다. 모르면 받은 그대로 둔다. kept = 없는 것이 아니라 못 보는 얼굴이 있었다.
  async function real(faces) {
    if (!faces.length) return {faces, kept: false};
    const on = await openable(faces.map(f => f.key)); return {faces: faces.filter(f => ['on', 'unread'].includes(on.get(f.key))), kept: [...on.values()].includes('shut')};
  }
  // 한 사람(또는 묶음)의 얼굴을 want개 모일 때까지 앞쪽부터: {faces, more, kept}.
  async function facesOf(who, want) {
    const out = []; let more = true, kept = false;
    for (let at = 0; more && out.length < want;) { const got = await readFaces(rt, who, at), ok = await real(got.faces); out.push(...ok.faces); kept ||= ok.kept; at += got.read; more = got.more; }
    return {faces: out, more, kept};
  }
  // 이름을 고르거나 보이는 모든 자리가 쓰는 사람들: 볼 수 있는 사진이 한 장도 없는 사람은 빼 둔다(사람 줄은 그대로라 사진이 돌아오면 다시 나온다). 장수는 living()이 맞춘다.
  const shownPeople = () => list.people.filter(p => p.photos > 0);
  const lostAsks = new Map(); // 사람 번호 → 지금 열 수 없어 뺀 묻는 얼굴 수
  const lessLost = v => { let n = 0; const people = v.people.map(p => { const k = Math.min(p.asks, lostAsks.get(p.id) || 0); n += k; return k ? {...p, asks: p.asks - k} : p; }); return n ? {...v, people, asks: Math.max(0, v.asks - n)} : v; };
  // 묻는 얼굴은 더 엄하게: 볼 수 있다고 확인된 얼굴만 보인다(못 보는 얼굴까지 [모두 맞아요]로 저장되지 않게). 하나도 읽지 못했으면 [다시],
  // 읽기는 됐는데 선택해 준 사진에 없으면(shut) 그렇다고 알린다 — 없어진 것이 아니라 목록의 '확인할 사진' 수는 그대로다.
  async function askable(groups) {
    const all = groups.flatMap(g => g.faces); if (!all.length) return groups;
    const on = await openable(all.map(f => f.key)), is = (f, v) => on.get(f.key) === v; if ([...on.values()].every(v => v === 'unread')) throw new Error('people');
    return groups.map(g => ({...g, lost: g.faces.filter(f => is(f, 'gone')).length, shut: g.faces.filter(f => is(f, 'shut')).length, faces: g.faces.filter(f => is(f, 'on'))}));
  }
  async function living(v) {
    const on = new Set((await real([...v.people.map(p => p.cover), ...v.groups.flatMap(g => g.faces)].filter(Boolean))).faces.map(f => f.id)), lost = f => !!f && !on.has(f.id);
    const look = async (who, want, had) => { try { return await facesOf(who, want); } catch { return {faces: had.filter(f => f && !lost(f)), more: true, kept: false}; } };
    const people = await Promise.all(v.people.map(async p => {
      if (!lost(p.cover)) return p;
      const got = await look({person: p.id}, 1, []), none = !got.faces.length && !got.more && !got.kept; // 끝까지 봤는데 모두 없는 사진일 때만 0장이다(못 읽었거나 안 보이는 것은 아님)
      return {...p, cover: got.faces[0] || null, ...(none ? {photos: 0} : {})};
    }));
    const groups = await Promise.all(v.groups.map(async g => { if (!g.faces.some(lost)) return g; const got = await look({group: g.id}, 4, g.faces), photos = new Set(got.faces.map(f => f.key)).size; return {...g, faces: got.faces.slice(0, 4), photos: got.more ? g.photos : photos}; }));
    return {...v, people, groups: groups.filter(g => g.photos >= 3 && g.faces.length)};
  }
  // 목록 받기. 서버가 표시를 알면 지운·옮긴 사진을 먼저 맞추고(30분에 한 번), 바뀐 것이 있을 때만 다시 받는다 — 그린 뒤에 장수가 바뀌지 않게 다 맞춘 다음 그린다.
  async function readList() {
    let v = await readPeople(rt);
    if (v.marks && await missing.check().catch(() => false)) { lostAsks.clear(); v = await readPeople(rt); } // 방금 표시된 얼굴은 서버 수에서 이미 빠졌다
    return living(v);
  }

  // ---- 목록 ----
  async function loadList() {
    const mine = run; let again; failed = false;
    // 받는 사이 내가 바꿨으면 그 답은 옛것이라 버리고, 저장이 끝난 뒤 다시 받는다.
    try { do { await sending; again = edits; const [v, at_] = await Promise.all([readList(), phone.scan?.() ?? null]); if (mine !== run) return; scanned = at_; if (again === edits) { list = lessLost(v); listAt = Date.now(); } } while (again !== edits); }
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
    const out = [], people = shownPeople().filter(p => ctx.hit(p.name));
    if (list.asks && !ctx.finding()) {
      const b = button('photos-pp-todo', {'data-pp-asks': ''}), row = make('span', 'photos-pp-todofaces');
      shownPeople().filter(p => p.asks).slice(0, 4).forEach(p => row.append(faceEl(p.cover)));
      b.append(row, make('b', '', '맞는지 확인할 사진'), make('i', '', String(list.asks))); b.addEventListener('click', () => go({k: 'asks'})); out.push(b);
    }
    if (people.length) { const g = make('div', 'photos-pps'); g.append(...people.map(person)); out.push(head('사람', `${people.length}명`), g); }
    if (list.groups.length && !ctx.finding()) {
      const g = make('div', 'photos-pps');
      list.groups.forEach((x, i) => { const b = button('photos-pp', {'data-pp-group': x.id, 'aria-label': `이름 없는 사람 ${i + 1}, 사진 ${x.photos}장, 이름 붙이기`}); b.append(faceEl(x.faces[0]), make('small', '', `${x.photos}장`)); b.addEventListener('click', () => naming(x, b)); g.append(b); });
      out.push(head('이름 없는 사람', `${list.groups.length + list.more}명`), g);
    }
    const far = ctx.finding() ? '' : scanWord(scanned); // 어디까지 훑었는지 한 줄(다 봤으면 없음)
    if (out.length) host.replaceChildren(...out); else host.innerHTML = emptyHtml(ctx.finding() ? '맞는 사람이 없어요.' : '모인 사람이 없어요.');
    if (far) { const p = make('p', 'photos-muted', far); p.dataset.ppScan = ''; host.prepend(p); }
  }

  // ---- 이름 붙이기·바꾸기·안 모으기(③-2). 화면은 바로 바뀌고 서버는 뒤에서, 저장은 차례대로 하나씩. ----
  const refresh = () => { if (ctx.shown() && at.k !== 'asks') render(); };
  let pageOld = false; // 크게 보기에서 바꿔 뒤의 사진 목록이 옛것(닫을 때 다시 받는다 — 보는 동안 목록이 바뀌면 보던 자리가 어긋난다)
  let keepWith = null; // 둘이 나온 사진으로 좁히거나 풀 때 '함께 찍은 사람' 줄이 사라졌다 나오지 않게
  const again = () => { if (at.k !== 'person') return; if (ctx.viewing()) { pageOld = true; return; } page = null; ctx.setItems([]); }; // 그 사람 사진을 처음부터 다시 받는다
  // apply = 화면 목록만 바꾼 새 목록, save = 서버 저장(되돌릴 것을 돌려줌), back = 서버 되돌리기. 실패하면 앞 모양으로 돌리고 서버 목록을 다시 받는다.
  // o.page = 사진이 옮겨 가는 일이라 실패·되돌리기 뒤 그 사람 사진을 다시 받는다. o.last = 지금 되돌려도 되는지(아니면 알릴 한 줄).
  function change(apply, text, save, back, label, o = {}) {
    const before = list, busy = page?.busy; let got, ok = true;
    list = apply(list); edits++; listAt = 0; if (o.place) o.place(); else faceMap.clear(); if (o.viewer) again();
    const revert = () => { if (!list) return; list = before; edits++; listAt = 0; faceMap.clear(); if (o.page) again(); refresh(); ctx.redraw(); };
    sending = sending.then(async () => { await busy; got = await save(); }).catch(() => { ok = false; revert(); ctx.notify('저장하지 못했어요. 다시 눌러 주세요.', {error: true}); });
    refresh(); ctx.redraw();
    ctx.notify(text, {label, undo: back && (() => {
      const p = sending.then(async () => { if (!ok) return {silent: true}; const why = o.last?.(); if (why) return {status: 'failed', message: why}; await back(got); o.undone?.(); revert(); return true; });
      sending = p.catch(() => { edits++; listAt = 0; }); return p;
    })});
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
    i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (i.closest('.modal')?.querySelector('[data-sfm-ok]') || i.closest('.modal')?.querySelector('.photos-name-add'))?.click(); } });
    return i;
  }
  function naming(g, trigger) {
    let input, told = ''; const same = make('div', 'photos-name-same'), strip = make('div', 'photos-name-faces');
    const w = openFormModal({id: 'photosPeopleName', className: 'photos-name-modal', title: `이름 붙이기 · ${g.photos}장`, okLabel: '저장', trigger,
      fill: body => {
        strip.append(...g.faces.map(f => faceEl(f, 'photos-face', true)));
        input = nameBox('', t => { told = ''; const find = compileFind(t); same.replaceChildren(...(t ? shownPeople().filter(p => find.test(p.name)).slice(0, 4) : []).map(p => {
          const b = button('photos-name-add', {'data-pp-add': p.id}); b.append(faceEl(p.cover), make('span', '', `${p.name}에 더하기`), make('small', '', `${p.photos}장`));
          b.addEventListener('click', () => { w.close(); join(g, p); }); return b;
        })); });
        body.append(strip, input, same); return '[data-pp-name]';
      },
      onSubmit: async () => { const name = cleanName(input.value), why = nameTrouble(name, list.people, {told}); if (why) { told = name; input.focus(); return why; } join(g, null, name); return true; }});
    const hide = button('secondary photos-name-hide', {'data-pp-hide': ''}); hide.textContent = '안 모으기';
    hide.addEventListener('click', () => { w.close(); change(l => ({...l, groups: l.groups.filter(x => x.id !== g.id)}), list.snooze ? '이 사람은 당분간 안 보여요' : '이 사람은 안 모아요', () => hideGroup(rt, g.id, true), () => hideGroup(rt, g.id, false), '안 모으기'); });
    w.modal.querySelector('.sfm-foot').prepend(hide);
    // 얼굴을 더 보여 준다(목록에는 넷뿐). 못 읽으면 넷만.
    facesOf({group: g.id}, 14).then(v => { const seen = new Set(g.faces.map(f => f.id)); strip.append(...v.faces.filter(f => !seen.has(f.id)).slice(0, 10).map(f => faceEl(f, 'photos-face', true))); }).catch(() => {});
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

  // ---- 옮기기·이 사람 아님·합치기·대표 사진·삭제(③-3) ----
  // 창의 뒤로가기 칸이 빠진 다음에 이어 한다(바로 이어 고르기를 끝내면 뒤로가기가 두 번 겹쳐 목록까지 나간다).
  // 창 하나에서 한 번만 받는다: 닫히는 사이 두 번 누르면 새 사람이 둘 생기거나 합치기가 두 번 나간다.
  const closeThen = (w, run) => { if (w.done) return; w.done = true; const f = window.KPTUMobileModalHistory?.closeThen; if (f) f(w.modal, run); else { w.close(); run(); } };
  const more = (id, n) => l => ({...l, people: byPhotos(l.people.map(x => (x.id === id ? {...x, photos: Math.max(0, x.photos + n)} : x)))});
  // 사람 고르기 창. fresh = 적은 이름으로 새 사람도 만들 수 있음.
  // stay = 누른 뒤 창을 두고 이어 묻는다(합치기: 같은 창에서 남길 이름).
  function pick(title, skip, trigger, {fresh = false, stay = false}, on) {
    const box = make('div', 'photos-name-same is-all');
    const row = (face, text, n, attrs, run) => { const b = button('photos-name-add', attrs); if (face !== undefined) b.append(faceEl(face)); b.append(make('span', '', text)); if (n) b.append(make('small', '', n)); b.addEventListener('click', () => { if (stay) run(); else closeThen(w, run); }); return b; };
    // 같은 이름이 있으면 한 번 알리고, 한 번 더 누르면 새 사람으로(이름 붙이기 창과 같음).
    let told = '', toldAt = 0;
    const newRow = t => { const b = button('photos-name-add', {'data-pp-new': ''}); b.append(make('span', '', `‘${t}’ 새 사람으로`)); b.addEventListener('click', () => {
      if (nameTrouble(t, list.people, {told})) { told = t; toldAt = performance.now(); w.status.textContent = '같은 이름이 있어요. 다른 사람이면 한 번 더 누르세요.'; return; }
      if (performance.now() - toldAt > TWICE_MS) closeThen(w, () => on(null, t)); }); return b; };
    const draw = t => {
      if (t !== told) told = '';
      const find = compileFind(t), l = shownPeople().filter(p => p.id !== skip && (!t || find.test(p.name))).map(p => row(p.cover, p.name, `${p.photos}장`, {'data-pp-pick': p.id}, () => on(p)));
      if (t && fresh) l.push(newRow(t));
      box.replaceChildren(...(l.length ? l : [make('p', 'photos-muted', fresh ? '이름을 적으면 새로 만들어요.' : '맞는 사람이 없어요.')]));
    };
    const w = openFormModal({id: 'photosPeopleName', className: `photos-name-modal${ctx.viewing() ? ' is-over' : ''}`, title, ok: false, trigger, fill: body => { body.append(nameBox('', draw), box); draw(''); }});
    return w;
  }
  // 고른 사진에서 이 사람 얼굴을 빼 화면에서 걷어 낸다. 한 사진에 같은 사람 얼굴이 둘이면 둘 다.
  function takeOut(items) {
    const gone = new Set(items.map(x => x.id)), faces = items.flatMap(x => page.faces.get(keyOf(x)) || []);
    ctx.setItems(ctx.items().filter(x => !gone.has(x.id))); if (!page.keys) page.offset = Math.max(0, page.offset - faces.length); return faces;
  }
  function movePicked(items, trigger, done) {
    const p = who(); if (!p || !items.length) return;
    pick(`${items.length}장을 누구에게 옮길까요?`, p.id, trigger, {fresh: true}, (to, name = '') => {
      const n = items.length, id = to?.id || crypto.randomUUID(), faces = takeOut(items); done?.();
      change(l => { const v = more(p.id, -n)(l); return to ? more(id, n)(v) : {...v, people: byPhotos([...v.people, {id, name, photos: n, asks: 0, cover: faces[0] || null}])}; },
        `${to?.name || name} 사진으로 ${n}장을 옮겼어요`, () => moveFaces(rt, p.id, id, faces, name), got => undoMove(rt, got), '다른 사람으로 옮기기', {page: true});
    });
  }
  function notPicked(items, done) {
    const p = who(); if (!p || !items.length) return;
    const n = items.length, faces = takeOut(items); done?.();
    change(more(p.id, -n), `${p.name} 사진에서 ${n}장을 뺐어요`, () => notFaces(rt, p.id, faces), got => undoNot(rt, got), '이 사람 아님', {page: true});
  }
  const merges = []; // 되돌릴 수 있는 합치기(최근 것이 끝). 합치기는 최근 것부터만 되돌린다(CC 결정 — 앞엣것을 먼저 되돌리면 얼굴이 엉뚱한 사람에게 남는다)
  function mergeWith(trigger) {
    const p = who(); if (!p) return;
    const w = pick('누구와 합칠까요?', p.id, trigger, {stay: true}, o => {
      w.modal.querySelector('h2').textContent = '어느 이름으로 남길까요?'; const two = make('div', 'photos-name-same'), born = performance.now();
      two.append(...[[p, o], [o, p]].map(([keep, drop]) => { const b = button('photos-name-add', {'data-pp-keep': keep.id}); b.append(faceEl(keep.cover), make('span', '', keep.name), make('small', '', `${keep.photos}장`)); b.addEventListener('click', () => { if (performance.now() - born > TWICE_MS) closeThen(w, () => { if (who()?.id === p.id) merged(keep, drop, p); }); }); return b; }));
      w.body.replaceChildren(two); two.querySelector('button').focus();
    });
  }
  function merged(keep, drop, p) {
    const mine = {}, here = at; merges.push(mine);
    at.id = keep.id; again();
    change(l => ({...l, people: byPhotos(l.people.filter(x => x.id !== drop.id).map(x => (x.id === keep.id ? {...x, photos: x.photos + drop.photos, asks: x.asks + drop.asks} : x)))}),
      `${keep.name} 사진으로 합쳤어요`, () => mergePeople(rt, drop.id, keep.id).catch(e => { merges.splice(merges.indexOf(mine), 1); here.id = p.id; throw e; }), got => unmergePeople(rt, got), '사람 합치기',
      {page: true, last: () => (merges.at(-1) === mine ? '' : '나중에 합친 것부터 되돌려 주세요.'), undone: () => { merges.pop(); here.id = p.id; }});
  }
  // 대표 사진 바꾸기: 어느 길(⋯ 메뉴의 창·사진 칸을 꾹 눌러 고른 막대·우클릭 메뉴·크게 보기 얼굴)이든 여기 하나로 저장하고 되돌린다.
  const setCover = (p, face, o) => change(l => ({...l, people: l.people.map(x => (x.id === p.id ? {...x, cover: face} : x))}), '대표 사진을 바꿨어요', () => chooseCover(rt, p.id, face.id), got => undoCover(rt, got), '대표 사진 바꾸기', o);
  const size = f => (f.box[2] - f.box[0]) * (f.box[3] - f.box[1]);
  // 그 사진에서 이 사람의 얼굴(둘이면 큰 쪽). 다른 사람 얼굴은 page.faces에 없다.
  const mineIn = item => (who() && page && item ? [...(page.faces.get(keyOf(item)) || [])].sort((a, b) => size(b) - size(a))[0] : null) || null;
  function coverFrom(item, done) { const p = who(), f = mineIn(item); if (!p || !f) return; done?.(); setCover(p, f); }
  const COVERS = 40;
  function coverPick(trigger) {
    const p = who(); if (!p) return; const grid = make('div', 'photos-name-covers');
    grid.innerHTML = waitHtml({rows: 1, h: 72});
    const w = openFormModal({id: 'photosPeopleName', className: 'photos-name-modal', title: '대표 사진 바꾸기', ok: false, trigger, fill: body => { body.append(grid); }});
    const byId = new Map(), choose = f => { w.close(); setCover(p, f); };
    sending.then(() => facesOf({person: p.id}, COVERS)).then(v => { const l = v.faces.slice(0, COVERS); if (!l.length) { grid.innerHTML = emptyHtml('사진이 없어요.'); return; } grid.replaceChildren(...l.map(f => {
      const b = button('photos-name-cover', {'data-pp-cover': f.id, 'aria-label': `${dayWord(f.day)} 얼굴`}); byId.set(f.id, f); b.append(faceEl(f)); b.addEventListener('click', () => choose(f)); return b;
    })); }, () => { grid.innerHTML = emptyHtml('얼굴을 읽지 못했어요.'); });
    // 꾹 누르기(PC 우클릭) = 메뉴 [대표 사진으로]. 여기는 여러 장을 고르는 격자가 아니라 고르기와 부딪히지 않는다.
    let held = null;
    attachPhotoLongPress(grid, {photoAt: t => !!(held = t.closest?.('[data-pp-cover]')), open: async () => {
      const b = held, act = b && await askChoice(b, {choices: [{value: 'cover', label: '대표 사진으로'}]}); if (act && w.modal.isConnected) choose(byId.get(b.dataset.ppCover));
    }});
  }
  async function remove(trigger) {
    const p = who(); if (!p) return;
    if (!await askConfirm(trigger, {text: `이 사람(${p.name})을 삭제할까요?`, note: '사진은 그대로예요. 이름과 얼굴 정보만 삭제되고 되돌릴 수 없어요.', ok: '삭제', danger: true}) || who()?.id !== p.id) return;
    leave();
    change(l => ({...l, asks: Math.max(0, l.asks - p.asks), people: l.people.filter(x => x.id !== p.id)}), '삭제했어요', () => deletePerson(rt, p.id), null, '이 사람 삭제');
  }

  // ---- 크게 보기 얼굴 줄(③-4): 얼굴과 이름, 누르면 할 일. ----
  const faceMap = new Map(); let faceAt = 0; // 사진 열쇠 → 얼굴들 | 'wait'. 5분이 지나면 다시 받는다
  function faces(item, near = []) {
    // 폰과 원드라이브에 다 있는 사진은 폰 쪽 얼굴부터(폰이 먼저 훑는다), 없으면 원드라이브 쪽.
    const keysOf = x => [keyOf(ctx.phoneOf(x)), keyOf(x)].filter((k, i, l) => k && l.indexOf(k) === i), own = keysOf(item); if (!own.length) return [];
    if (Date.now() - faceAt > FRESH_MS && ![...faceMap.values()].includes('wait')) { faceMap.clear(); faceAt = Date.now(); if (!list) failed = false; }
    if (!list && !loading && !failed) loading = loadList().then(() => ctx.redraw());
    // 사진마다 하나씩 묻지 않는다: 이 사진이나 바로 옆 장(앞뒤 2장)을 모를 때만 둘레를 한 번에 받는다 — 넘기는 동안 약 20장에 요청 하나.
    const unknown = x => keysOf(x).some(k => !faceMap.has(k));
    if (unknown(item) || near.slice(0, 4).some(unknown)) {
      const keys = [...new Set([...own, ...near.flatMap(keysOf)])].filter(k => !faceMap.has(k)), mine = run; keys.forEach(k => faceMap.set(k, 'wait'));
      const put = got => { if (mine !== run) return; for (const k of keys) if (faceMap.get(k) === 'wait') faceMap.set(k, got?.get(k) || []); ctx.redraw(); };
      sending.then(() => readPhotoFaces(rt, keys)).then(put, () => put(null)); // 못 읽으면 줄 없이(5분 뒤 다시)
    }
    const all = own.map(k => faceMap.get(k)); if (!list || !all.every(Array.isArray)) return [];
    const got = all.find(l => l.length) || [];
    return faceTags(got, list.people).map(tag => {
      const b = button('photos-vface', {'data-pp-vface': tag.face.id, 'aria-haspopup': 'true', 'aria-label': tag.kind === 'ask' ? `${tag.person.name} 맞나요?` : tag.name});
      if (tag.kind === 'ask') b.dataset.asks = ''; b.append(faceEl(tag.face), make('span', '', tag.name)); b.addEventListener('click', () => faceMenu(tag, b)); return b;
    });
  }
  const FACE_ACTS = {person: [['all', '사진 모두 보기'], ['move', '다른 사람으로'], ['cover', '대표 사진으로'], ['not', '이 사람 아님']], ask: [['yes', '맞아요'], ['no', '아니에요'], ['move', '다른 사람으로']], none: [['move', '이름 붙이기']]};
  async function faceMenu({face, name, kind, person: p}, anchor) {
    const act = await askChoice(anchor, {text: kind === 'ask' ? `${p.name} 맞나요?` : name, choices: FACE_ACTS[kind].map(([value, label]) => ({value, label}))});
    if (!act || !ctx.viewing()) return;
    if (act === 'all') { ctx.openPerson(p.id); return; }
    if (act === 'cover') { setCover(p, face, {place: () => {}}); return; }
    if (act === 'move') { pick(kind === 'none' ? '이름 붙이기' : '누구에게 옮길까요?', p?.id || '', anchor, {fresh: true}, (to, fresh = '') => place(face, to?.id || crypto.randomUUID(), to?.name || fresh, fresh)); return; }
    const o = {viewer: true, page: true, place: () => swap(face, act === 'yes' ? {state: 'me', person: p.id, cand: '', ask: ''} : {state: 'pending', person: '', cand: '', ask: ''})};
    if (act === 'not') change(gone(face), `${p.name} 사진에서 1장을 뺐어요`, () => notFaces(rt, p.id, [face]), got => undoNot(rt, got), '이 사람 아님', o);
    else { const yes = act === 'yes' ? [face.id] : [], no = act === 'no' ? [face.id] : []; change(l => { const v = gone(face)(l); return yes.length ? more(p.id, 1)(v) : v; }, judgedWord(p.name, yes.length, no.length), () => judgeFaces(rt, p.id, yes, no), () => undoJudge(rt, p.id, yes, no), '사람 확인', o); }
  }
  const swap = (face, now) => { const l = faceMap.get(face.key); if (Array.isArray(l)) faceMap.set(face.key, l.map(f => (f.id === face.id ? {...f, ...now} : f))); };
  // 이 얼굴이 있던 자리(사람·묻는 사람·이름 없는 묶음)에서 한 장 뺀 목록. 정확한 장수는 저장 뒤 서버 목록이 다시 준다.
  const gone = f => l => ({...l, asks: Math.max(0, l.asks - (f.ask ? 1 : 0)), groups: l.groups.map(g => (g.id === f.group ? {...g, photos: g.photos - 1} : g)).filter(g => g.photos >= 3),
    people: byPhotos(l.people.map(x => (x.id === f.person ? {...x, photos: Math.max(0, x.photos - 1)} : x.id === f.ask ? {...x, asks: Math.max(0, x.asks - 1)} : x)))});
  function place(face, id, name, fresh) {
    change(l => { const v = gone(face)(l); return fresh ? {...v, people: byPhotos([...v.people, {id, name, photos: 1, asks: 0, cover: face}])} : more(id, 1)(v); },
      face.person ? `${name} 사진으로 1장을 옮겼어요` : `${name} 사진에 1장을 넣었어요`, () => placeFace(rt, face, id, fresh), got => undoPlace(rt, got), '사진 속 사람 바꾸기',
      {viewer: true, page: true, place: () => swap(face, {state: 'me', person: id, group: '', cand: '', ask: ''})});
  }
  const viewerClosed = () => { if (!pageOld) return; pageOld = false; again(); if (ctx.shown() && at.k === 'person') render(); };
  function open(id) { if (at.k !== 'person') { go({k: 'person', id}); return; } if (at.id !== id) { at.id = id; at.w = ''; again(); render(); window.scrollTo?.(0, 0); } }

  // ---- 이름으로 찾기(③-6): 친 글을 이름과 나머지로 나눈다. 이름은 서버로 보내지 않고 번호만 보낸다(photos.js askWords). ----
  const split = text => (list ? splitNames(text, list.people) : null);
  const loadNames = () => (list ? Promise.resolve() : (loading ||= loadList()));
  // 찾은 사람 칸(사진 결과 위). sig가 같으면 다시 그리지 않는다.
  function found(text) {
    const s = split(text), who = s ? shownPeople().filter(p => s.ids.includes(p.id)) : [];
    return {sig: who.map(p => `${p.id}:${p.name}:${p.photos}:${p.cover?.id || ''}`).join('|'), nodes: () => {
      const g = make('div', 'photos-pps'); g.append(...who.map(p => { const b = button('photos-pp', {'data-pp-found': p.id, 'aria-label': `${p.name}, 사진 ${p.photos}장`}); b.append(faceEl(p.cover), make('b', '', p.name), make('small', '', `${p.photos}장`)); b.addEventListener('click', () => ctx.openPerson(p.id)); return b; }));
      return [head('사람', `${who.length}명`), g];
    }};
  }

  // ---- 한 사람의 사진 ----
  async function loadPage() {
    const p = page; if (!p || p.loading || p.done) return;
    p.loading = true; p.failed = false; let free; p.busy = new Promise(r => { free = r; }); // 옮기기 저장은 지금 받고 있는 쪽이 끝난 뒤에(건너뛰는 사진이 없게)
    try {
      await sending; if (page !== p) return;
      const first = !p.with, [got, near] = await Promise.all([at.w ? readPair(p) : readFaces(rt, {person: at.id}, p.offset), first ? readWith(rt, at.id).catch(() => []) : p.with]);
      const days = new Map(); for (const f of got.faces) { const k = f.key; if (!p.faces.has(k)) { p.faces.set(k, []); days.set(k, f.day); } p.faces.get(k).push(f); }
      const photos = days.size ? await photosOf([...days.keys()]) : [], here = new Set(photos.map(keyOf));
      if (page !== p) return;
      p.with = near; p.offset += got.read; p.done = !got.more; p.missing += [...days.keys()].filter(k => onPhoneKey(k) && !here.has(k)).length;
      const at_ = it => days.get(keyOf(it)) || it.day || '';
      photos.sort((a, b) => at_(b).localeCompare(at_(a)) || String(b.taken_at || '').localeCompare(String(a.taken_at || '')));
      ctx.setItems([...ctx.items(), ...photos]);
    } catch { if (page === p) p.failed = true; }
    finally { free(); if (page === p) { p.loading = false; if (ctx.shown()) paintPhotos(); } }
  }
  // 둘이 함께 나온 사진: 열쇠를 한 번에 받고, 옮기기에 쓸 이 사람 얼굴은 보이는 만큼 읽는다.
  async function readPair(p) {
    p.keys ||= ((await findPeoplePhotos(rt, {p_people: [[at.id], [at.w]], p_words: [], p_from: null, p_to: null, p_limit: 2000}))?.items || []).filter(x => x.s === 'phone' || x.s === 'onedrive').map(x => ({k: x.k, d: x.d || ''}));
    const part = p.keys.slice(p.at || 0, (p.at || 0) + 120), days = new Map(part.map(x => [x.k, x.d])); p.at = (p.at || 0) + part.length;
    const maps = await Promise.all([part.slice(0, 60), part.slice(60)].filter(l => l.length).map(l => readPhotoFaces(rt, l.map(x => x.k))));
    return {faces: maps.flatMap(m => [...m.values()].flat()).filter(f => f.person === at.id).map(f => ({...f, day: days.get(f.key)})), more: p.at < p.keys.length, read: part.length};
  }
  function mates() {
    const l = (page.with || []).map(x => ({...x, p: list && shownPeople().find(p => p.id === x.id)})).filter(x => x.p); if (!l.length) return [];
    const row = make('div', 'photos-pp-with');
    row.append(...l.map(({p, photos}) => { const b = button('photos-pp-mate', {'data-pp-with': p.id, 'aria-pressed': String(at.w === p.id), 'aria-label': `${p.name}, 함께 찍은 사진 ${photos}장`}); b.append(faceEl(p.cover), make('span', '', p.name), make('small', '', String(photos))); b.addEventListener('click', () => { at.w = at.w === p.id ? '' : p.id; keepWith = {id: at.id, l: page.with}; ctx.onStage?.(); again(); render(); keepWith = null; }); return b; }));
    return [head('함께 찍은 사람'), row];
  }
  const part = () => phone.state().access === 'partial'; // 일부만 허용한 폰: 안 보이는 것을 없는 사진이라고 하지 않는다
  function paintPhotos() {
    const me = who(), items = ctx.items(), p = page;
    const out = [backRow(me?.name || '사람', me ? `${me.photos}장` : ''), ...mates()];
    let i = 0;
    for (const m of byMonth(items)) { const grid = ctx.newGrid(); for (const it of m.items) grid.append(ctx.cell(it, i++)); out.push(head(m.title), grid); }
    host.replaceChildren(...out);
    const tail = html => host.insertAdjacentHTML('beforeend', html);
    if (p.failed) tail(failHtml({text: '사진을 읽지 못했어요.', retry: 'data-pp-more'}));
    else if (!p.done) { tail(waitHtml({rows: items.length ? 1 : 3, h: 72})); watch(host.lastElementChild); }
    else if (!items.length) tail(emptyHtml(!p.missing ? '사진이 없어요.' : part() ? '폰에서 선택한 사진에 없어요.' : '이 폰에 남아 있는 사진이 없어요.'));
    else if (p.missing) host.append(make('p', 'photos-muted', `${part() ? '선택하지 않은' : '이 폰에 없는'} 사진 ${p.missing}장은 빼고 보여요.`));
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
    try { await sending; if (!list) list = lessLost(await readList()); const got = await readAsks(rt), all = await askable(groupAsks(got, list.people));
      if (asks === mine) { takeLost(all); mine.lost = all.reduce((n, g) => n + (g.lost || 0), 0); mine.shut = all.reduce((n, g) => n + (g.shut || 0), 0); } mine.groups = all.filter(g => g.faces.length); sending = sending.then(() => tidyAsks(rt, got)).catch(() => {}); } catch { mine.failed = true; }
    mine.loading = false; if (asks === mine && ctx.shown()) paintAsks();
  }
  // 뺀 수가 바뀐 만큼만 목록의 '확인할 사진' 수를 고친다(이미 뺀 것을 또 빼지 않게).
  function takeLost(groups) {
    for (const g of groups) {
      const now = g.lost || 0, more = now - (lostAsks.get(g.person.id) || 0); lostAsks.set(g.person.id, now);
      const p = list.people.find(x => x.id === g.person.id); if (!more || !p) continue;
      p.asks = Math.max(0, p.asks - more); list.asks = Math.max(0, list.asks - more);
    }
  }
  function askSection(g) {
    const sec = make('section', 'photos-ask'), top = make('div', 'photos-ask-top'), words = make('div'), faces = make('div', 'photos-ask-faces'), save = button('primary photos-ask-save', {'data-pp-judge': g.person.id});
    sec.setAttribute('aria-label', `${g.person.name} 맞는지 확인`);
    words.append(make('b', '', `${g.person.name} 맞나요?`), make('small', '', `${g.faces.length}장 · 아닌 얼굴만 눌러 빼기`)); top.append(...(g.person.cover ? [faceEl(g.person.cover)] : []), words);
    const word = () => { save.textContent = judgeWord(g.faces.length, g.faces.filter(f => no.has(f.id)).length); };
    const marks = new Map();
    for (const f of g.faces) {
      const b = button('photos-ask-face', {'data-pp-face': f.id}), tag = make('span');
      const mark = () => { const out = no.has(f.id); b.setAttribute('aria-pressed', String(out)); b.setAttribute('aria-label', `${dayWord(f.day)} 얼굴 빼기`); tag.textContent = out ? '아니에요' : dayWord(f.day); };
      b.append(faceEl(f, 'photos-face is-square'), tag); mark();
      b.addEventListener('click', () => { if (no.has(f.id)) no.delete(f.id); else no.add(f.id); mark(); word(); }); marks.set(f.id, mark); faces.append(b);
    }
    // 꾹 눌러 끌기(PC는 마우스 끌기·Shift+누르기) = 지나간 칸을 한꺼번에. 손짓은 사진 격자와 같은 부품.
    bindToggleGrid(faces, {keyOf: t => t.closest('[data-pp-face]')?.dataset.ppFace ?? null, order: () => g.faces.map(f => f.id), items: () => no, apply: next => {
      for (const [id, mark] of marks) { const on = next.has(id); if (on === no.has(id)) continue; if (on) no.add(id); else no.delete(id); mark(); } word();
    }});
    word(); save.addEventListener('click', () => judge(g)); sec.append(top, faces, save); return sec;
  }
  function paintAsks() {
    const out = [backRow('맞는지 확인', '')];
    if (!asks.loading && !asks.failed) out.push(...asks.groups.map(g => (g.el ||= askSection(g)))); // 한 사람을 저장해도 남은 사람의 칸은 그대로 둔다(그림을 다시 받지 않게)
    // 이미 그려 둔 사람 칸은 떼었다 붙이지 않는다(끄는 중인 손짓과 받는 중인 그림이 끊기지 않게). 달라진 것만 빼고 끼운다.
    for (const el of [...host.children]) if (!asks.groups.some(g => g.el === el) || !out.includes(el)) el.remove();
    out.forEach((el, i) => { if (host.children[i] !== el) host.insertBefore(el, host.children[i] || null); });
    if (asks.loading) host.insertAdjacentHTML('beforeend', waitHtml({rows: 3, h: 72}));
    else if (asks.failed) host.insertAdjacentHTML('beforeend', failHtml({text: '확인할 사진을 읽지 못했어요.', retry: 'data-pp-asks-retry'}));
    else if (!asks.groups.length) host.insertAdjacentHTML('beforeend', emptyHtml(asks.shut ? '확인할 사진이 폰에서 선택한 사진에 없어요.' : '확인할 사진이 없어요.'));
    if (asks.shut) { const p = make('p', 'photos-muted', `선택하지 않은 사진 ${asks.shut}장은 빼고 보여요. `), b = button('mini', {'data-photos-phone-ask': ''}); b.textContent = '더 선택'; p.append(b); host.append(p); }
    if (asks.lost) host.append(make('p', 'photos-muted', `이 폰에 없는 사진 ${asks.lost}장은 빼고 보여요.`));
  }
  // 화면에 바로 반영하고 서버는 뒤에서. 저장은 차례대로 하나씩(되돌리기가 앞 저장을 앞지르지 않게). 실패하면 그 묶음을 제자리에 돌려놓는다.
  function count(g, yes, all) { edits++; list.asks = Math.max(0, list.asks + all); const p = list.people.find(x => x.id === g.person.id); if (p) { p.asks = Math.max(0, p.asks + all); p.photos = Math.max(0, p.photos + yes); } listAt = 0; }
  // 서버에서 다시 읽는다: 저장이 중간에 끊겼으면 화면이 아는 모양과 서버가 다를 수 있다(누른 '아니에요'는 기억해 둔다).
  const askAgain = () => { listAt = 0; edits++; asks = null; if (ctx.shown()) render(); };
  function judge(g) {
    const mine = asks, spot = mine.groups.indexOf(g); if (spot < 0) return;
    const out = g.faces.filter(f => no.has(f.id)).map(f => f.id), yes = g.faces.filter(f => !no.has(f.id)).map(f => f.id);
    const put = () => { count(g, -yes.length, g.faces.length); mine.groups.splice(Math.min(spot, mine.groups.length), 0, g); if (ctx.shown()) paintAsks(); };
    mine.groups.splice(spot, 1); count(g, yes.length, -g.faces.length); paintAsks();
    let ok = true;
    sending = sending.then(() => judgeFaces(rt, g.person.id, yes, out)).catch(() => { ok = false; count(g, -yes.length, g.faces.length); askAgain(); ctx.notify('저장하지 못했어요. 다시 눌러 주세요.', {error: true}); });
    ctx.notify(judgedWord(g.person.name, yes.length, out.length), {label: '사람 확인', undo: () => {
      const back = sending.then(async () => { if (!ok) return {silent: true}; await undoJudge(rt, g.person.id, yes, out); if (asks === mine) put(); else { count(g, -yes.length, g.faces.length); askAgain(); } return true; });
      sending = back.catch(askAgain); return back;
    }});
  }

  function render() {
    io?.disconnect(); ctx.onStage?.();
    if (at.k === 'home') { paintHome(); if (stale() && !loading) loading = loadList(); return; }
    if (at.k === 'asks') { if (!asks) void loadAsks(); paintAsks(); return; }
    if (!list && !loading) loading = loadList().then(() => { if (ctx.shown() && page) paintPhotos(); });
    if (!page) { page = {offset: 0, with: keepWith?.id === at.id ? keepWith.l : null, faces: new Map(), missing: 0, loading: false, done: false, failed: false}; void loadPage(); }
    paintPhotos();
  }
  host.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b || !ctx.shown()) return;
    if (b.matches('[data-pp-retry]')) { failed = false; paintHome(); loading = loadList(); }
    else if (b.matches('[data-pp-more]')) { page.failed = false; paintPhotos(); void loadPage(); }
    else if (b.matches('[data-pp-asks-retry]')) { void loadAsks(); paintAsks(); }
  });
  return {
    render, coverFrom, canCover: item => at.k === 'person' && !!mineIn(item), recheck() { missing.again(); listAt = 0; edits++; asks = null; od.clear(); }, repaint: () => (at.k === 'person' ? paintPhotos() : render()), who, movePicked, notPicked, faces, viewerClosed, open, split, found, loadNames, findPhotos: q => findPeoplePhotos(rt, q), hasNames: () => !!list, namesKnown: () => !!list || failed,
    menu: [['rename', '이름 바꾸기'], ['cover', '대표 사진 바꾸기'], ['merge', '다른 사람과 합치기'], ['delete', '이 사람 삭제']],
    run: (id, trigger) => ({rename, cover: coverPick, merge: mergeWith, delete: remove})[id]?.(trigger),
    inside: () => at.k !== 'home', photos: () => at.k === 'person',
    // 다른 보기로 가거나 화면을 떠남: 겹을 닫고 목록 자리로(다시 그리지 않음).
    drop({fromBack = false} = {}) { io?.disconnect(); const l = layer; layer = null; at = {k: 'home'}; page = null; asks = null; no.clear(); ctx.setItems([]); if (l && !fromBack) l.close(); },
    reset() { run++; missing.again(); lostAsks.clear(); faceMap.clear(); od.clear(); scanned = null; pageOld = false; list = null; listAt = 0; loading = null; failed = false; homeY = 0; this.drop({fromBack: true}); },
  };
}
