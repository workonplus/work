// 생활 › 식물의 장소 그림(요청 4187, 설계 docs/design/plants.md 5절, 확정 docs/design/approved/plants.md B① 점). life-plants.js가 [그림]일 때 목록 자리에 그리는 판과 그 손짓의 유일한 주인.
// - 판(1000 × 700 비율): 바탕(네모·동그라미·글자) 위에 식물 점(상태 색 테두리 + 종류 첫 글자 + 번호). 아직 놓지 않은 식물은 아래 '놓을 식물 n' 줄.
// - 점: 누르기 = 열기, 마우스 끌기·손가락 꾹 눌러 끌기·화살표(Shift = 크게) = 자리 옮기기, 우클릭·꾹 누르고 떼기·Shift+F10 = 식물 메뉴. 놓을 식물은 누르면 빈자리에 놓인다. Esc = 끌기 취소.
// - [그림 수정]: 바탕 칸을 눌러 고른 뒤에만 끌어 옮기고 모서리로 크기를 바꾼다(고르지 않은 것 위의 밀기는 화면 내리기 그대로). 화살표 = 옮기기, Shift+화살표 = 크기, Delete = 삭제.
// - 계산은 life-plants-map-model.mjs, 서버 길은 life-plants-map-data.js(노트 보드 표 그대로). 화면부터 바꾸고 서버는 뒤에서(quick-act). 기기 저장 없음.
import {NAME_MAX, TONES, placeBoardId, mapBox, pinAt, pinOf, freeSpot, mapShapes, shapeLook, shapeName, newShape, moveShape, sizeShape, backZ, shapeText} from './life-plants-map-model.mjs';
import {readPlaceMaps, ensurePlaceBoard, addMapShape, updateMapShape, deleteMapShape} from './life-plants-map-data.js';
import {createBackLayer} from './select-mode.js';
import {quickAct} from './quick-act.js';
import {createEdgeScroll} from './drag-edge-scroll.js';
import {LONG_MS, SLOP} from './reorder-drag.js';
import {waitHtml, failHtml} from './wait-state.js';
import {swatchHtml} from './color-swatch.mjs';
import {colorVar} from './note-board-decor-model.mjs';
import {boardErrorText} from './note-boards-tree-model.mjs';
import {notify} from './small-notice.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MOUSE_SLOP = 6, KEY_WAIT = 500;
const pct = (v, whole) => `${+(v / whole * 100).toFixed(3)}%`;

// 부르는 쪽(life-plants.js)이 주는 것: list(그리는 칸) · places() = 그림이 있는 장소들[{id,name}] · rows(장소 id) = 그 장소의 식물 노트 · look(note) = {title,no,letter,color,state,locked,on}
// · putPin(노트 id, 보드 id, 자리|null) = 화면과 서버에 자리 저장 → 약속({ok}) · open(id) · menu(요소, id, 자리) · redraw().
export function createPlantMap({list, rt, places, rows, look, putPin, open, menu, redraw}) {
  const S = {at: null, maps: new Map(), phase: 'idle', edit: false, sel: null, seq: 0};
  const names = new Map(); // 임시 번호 → 서버가 준 번호(저장 중에 이어 고친 것도 그 칸으로 간다)
  let drag = null, later = false, line = Promise.resolve(), writing = 0, nudge = null, swallow = false, onPlace = () => {};
  const idNow = id => names.get(id) || id;
  const here = () => places().find(p => p.id === S.at) || places()[0] || null;
  const boardId = () => placeBoardId(here()?.id);
  const shapes = () => mapShapes(S.maps.get(boardId()) || []);
  const shapeOf = id => shapes().find(s => s.id === id) || null;
  const box = () => mapBox(shapes());
  const pins = () => rows(here()?.id).map(note => ({note, at: pinOf(note, boardId())}));
  const editLayer = createBackLayer('plants-map-edit', {onBack: () => stopEdit({fromBack: true})});

  // ---------- 읽기 ----------
  async function load({quiet = false} = {}) {
    const seq = ++S.seq, ids = places().map(p => placeBoardId(p.id)).filter(Boolean);
    if (S.phase !== 'ready' && !quiet) S.phase = 'loading';
    try { const maps = await readPlaceMaps(ids, rt); if (seq !== S.seq || writing) return; S.maps = maps; S.phase = 'ready'; }
    catch { if (seq === S.seq && S.phase !== 'ready') S.phase = 'fail'; }
  }
  const KEY = 'plantmap';

  // ---------- 그리기 ----------
  const spot = (r, b) => `left:${pct(r.x - b.x, b.w)};top:${pct(r.y - b.y, b.h)};width:${pct(r.w, b.w)};height:${pct(r.h, b.h)}`;
  function shapeHtml(s, b) {
    const l = shapeLook(s), on = S.edit && S.sel === s.id, body = s.body ? `<span class="lpm-tx">${esc(s.body)}</span>` : '';
    const art = l.points ? `<svg class="lpm-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="${l.points}" fill="${l.fill || 'none'}" stroke="${l.line || 'none'}" vector-effect="non-scaling-stroke"/></svg>`
      : `<span class="lpm-art" aria-hidden="true" style="background:${l.fill || 'transparent'};border-color:${l.line || 'transparent'}"></span>`;
    const look = `data-look="${l.points ? 'art' : l.round}" data-kind="${esc(s.kind)}"`, style = spot(s, b);
    if (!S.edit) return `<span class="lpm-shape" ${look} style="${style}">${art}${body}</span>`;
    return `<button type="button" class="row-act lpm-shape" ${look} data-lpm-shape="${esc(s.id)}" aria-pressed="${on}" aria-label="${esc(shapeName(s))}" style="${style}">${art}${body}${on ? '<span class="lpm-grip" data-lpm-grip aria-hidden="true"></span>' : ''}</button>`;
  }
  const dotHtml = v => `<span class="lpm-dot"${v.color ? ` style="border-color:var(--ds-folder-${v.color}-ico)"` : ''}>${esc(v.letter)}</span>`;
  const sayOf = v => [v.title, v.no, v.state].filter(Boolean).join(' ');
  const pinHtml = (note, at, b) => { const v = look(note); return `<button type="button" class="row-act lpm-pin${v.on ? ' is-on' : ''}" data-lpm-id="${esc(note.id)}" data-lpm-pin data-no-tab-swipe${v.locked ? ' data-lw-locked' : ''}${S.edit ? ' disabled' : ''} title="${esc(v.title)}" aria-label="${esc(sayOf(v))}" style="left:${pct(at.x - b.x, b.w)};top:${pct(at.y - b.y, b.h)}">${dotHtml(v)}<span class="lpm-no">${esc(v.no)}</span></button>`; };
  const restHtml = note => { const v = look(note); return `<button type="button" class="row-act lpm-rest" data-lpm-id="${esc(note.id)}" data-no-tab-swipe${v.locked ? ' data-lw-locked' : ''} aria-label="${esc(sayOf(v))} 놓기">${dotHtml(v)}<span class="lw-t">${esc(v.title)}</span></button>`; };
  // 장소 줄 오른쪽 단추들. 수정 중에는 장소 줄 대신 넣을 것 셋과 [완료].
  function headHtml() {
    if (S.edit) return `<div class="lw-head lpm-add" role="toolbar" aria-label="그림에 넣기">${[['rect', '네모'], ['ellipse', '동그라미'], ['label', '글자']].map(([k, t]) => `<button type="button" class="row-act" data-lpm-add="${k}">＋ ${t}</button>`).join('')}<button type="button" class="row-act lpm-right" data-lpm-done>완료</button></div>`;
    const now = here()?.id;
    return `<div class="lw-head"><div class="lw-chips" role="group" aria-label="장소">${places().map(p => `<button type="button" class="ds-chip" data-lpm-place="${esc(p.id)}" aria-pressed="${p.id === now}">${esc(p.name)} ${p.count}</button>`).join('')}</div>${S.phase === 'ready' ? '<button type="button" class="row-act lpm-right" data-lpm-edit>그림 수정</button>' : ''}<button type="button" class="row-act lpm-right" data-lp-map="off">목록</button></div>`;
  }
  // 고른 칸의 줄(글·색·맨 뒤로·삭제). 고른 것이 없어도 자리를 남겨 판이 흔들리지 않는다.
  function toolHtml() {
    const s = shapeOf(S.sel); if (!s) return '<div class="lw-head lpm-tools" data-lpm-tools></div>';
    return `<div class="lw-head lpm-tools" data-lpm-tools role="toolbar" aria-label="선택한 그림"><input type="text" data-lpm-text value="${esc(s.body)}" maxlength="${NAME_MAX}" placeholder="이름" aria-label="그림에 적을 이름" autocomplete="off" enterkeyhint="done">`
      + (s.kind === 'label' ? '' : TONES.map(([n, label]) => swatchHtml({color: colorVar(n), label, on: s.color === n, shape: 'round', attrs: {'data-lpm-tone': n}})).join(''))
      + '<button type="button" class="row-act" data-lpm-back>맨 뒤로</button><button type="button" class="row-act lpm-del" data-lpm-delete>삭제</button></div>';
  }
  function bodyHtml() {
    if (S.phase === 'fail') return failHtml({retry: 'data-lpm-retry'});
    if (S.phase !== 'ready') return waitHtml({rows: 1, h: 240});
    const b = box(), all = pins(), rest = all.filter(p => !p.at);
    return `<div class="lpm" style="--lpm-w:${b.w};--lpm-h:${b.h}"><div class="lpm-stage" data-lpm-stage role="group" aria-label="${esc(here()?.name || '')} 그림"${S.edit ? ' data-lpm-editing data-no-tab-swipe' : ''}>${shapes().map(s => shapeHtml(s, b)).join('')}${all.filter(p => p.at).map(p => pinHtml(p.note, p.at, b)).join('')}</div>`
      + (S.edit ? toolHtml() : rest.length ? `<p class="lw-sec lpm-sec">놓을 식물 ${rest.length}</p><div class="lpm-tray" data-lpm-tray role="group" aria-label="놓을 식물">${rest.map(p => restHtml(p.note)).join('')}</div>` : '') + '</div>';
  }
  // 목록 칸을 통째로 다시 그린 뒤에도 누르던 것·쓰던 글에 초점이 남는다. 끄는 중이면 놓은 뒤에 그린다.
  function paint(top = '') {
    if (drag?.on) { later = true; return; }
    if (S.sel && !shapeOf(S.sel)) S.sel = null;
    const a = list.contains(document.activeElement) ? document.activeElement : null, chipsAt = list.querySelector('.lw-chips')?.scrollLeft || 0;
    const back = !a ? '' : a.dataset.lpmId ? `[data-lpm-id="${CSS.escape(a.dataset.lpmId)}"]` : a.dataset.lpmShape ? `[data-lpm-shape="${CSS.escape(idNow(a.dataset.lpmShape))}"]` : a.dataset.lpmPlace ? `[data-lpm-place="${CSS.escape(a.dataset.lpmPlace)}"]`
      : ['data-lpm-text', 'data-lpm-back', 'data-lpm-edit', 'data-lpm-done', 'data-lp-map', 'data-lpm-add', 'data-lpm-tone', 'data-lp-group', 'data-lw-new'].filter(k => a.hasAttribute(k)).map(k => `[${k}${a.getAttribute(k) ? `="${CSS.escape(a.getAttribute(k))}"` : ''}]`)[0] || '';
    const typed = a?.hasAttribute('data-lpm-text') ? {value: a.value, from: a.selectionStart, to: a.selectionEnd, of: idNow(a.dataset.of || '')} : null;
    list.innerHTML = top + headHtml() + bodyHtml();
    const chips = list.querySelector('.lw-chips'); if (chips) chips.scrollLeft = chipsAt;
    const input = list.querySelector('[data-lpm-text]'); if (input) input.dataset.of = S.sel;
    if (typed && input && typed.of === S.sel) { input.value = typed.value; input.focus({preventScroll: true}); input.setSelectionRange(typed.from, typed.to); }
    else if (back) list.querySelector(back)?.focus({preventScroll: true});
    settleNames();
  }
  // 바탕 이름이 식물 점(동그라미·번호)에 가려지면 그 칸 안의 빈 쪽(아래 → 가운데 → 위)으로 옮긴다. 그린 직후 같은 박자에 정하므로 옮겨 가는 것이 보이지 않는다.
  // 자리는 판에 대한 비율이라 폭이 바뀌면 겹침도 달라진다 — 폭이 바뀔 때 다시 본다(아래 ResizeObserver).
  function settleNames() {
    const stage = list.querySelector('[data-lpm-stage]'); if (!stage) return;
    const dots = [...stage.querySelectorAll('[data-lpm-pin]')].map(p => p.getBoundingClientRect());
    for (const el of stage.querySelectorAll('.lpm-shape')) {
      const tx = el.querySelector('.lpm-tx'); if (!tx) continue;
      el.removeAttribute('data-name-at');
      const hidden = () => { const r = tx.getBoundingClientRect(); return dots.some(d => r.left < d.right && d.left < r.right && r.top < d.bottom && d.top < r.bottom); };
      if (!dots.length || !hidden()) continue;
      if (!['bottom', 'center', 'top'].some(at => { el.dataset.nameAt = at; return !hidden(); })) el.removeAttribute('data-name-at'); // 어디에 둬도 가려지면 원래 자리
    }
  }
  let sized = 0;
  new ResizeObserver(() => { const w = list.clientWidth; if (w && w !== sized) { sized = w; if (!drag?.on) settleNames(); } }).observe(list);

  // ---------- 점 자리 ----------
  async function setPin(id, at, {text = '자리를 옮겼어요', quiet = false} = {}) {
    const note = rows(here()?.id).find(n => n.id === id), bid = boardId(); if (!note || !bid) return false;
    const before = pinOf(note, bid); if (JSON.stringify(before) === JSON.stringify(at)) { redraw(); return true; }
    const done = putPin(id, bid, at);
    if (!quiet) notify(text, {label: '식물 자리', undo: async () => ((await done)?.ok ? (await putPin(id, bid, before))?.ok === true : false)});
    return (await done)?.ok === true;
  }
  const placeRest = id => setPin(id, freeSpot(pins().filter(p => p.at).map(p => p.at)), {text: '그림에 놓았어요'});
  const pinned = id => !!pins().find(p => p.note.id === id)?.at;
  const unpin = id => setPin(id, null, {text: '그림에서 뺐어요'});
  // 화살표: 누를 때마다 화면에서 바로 움직이고, 손을 멈추면 한 번 저장한다.
  function flushNudge() { if (!nudge) return; const n = nudge; nudge = null; clearTimeout(n.timer); n.run(); }
  function keyPin(el, dx, dy) {
    const id = el.dataset.lpmId, b = box(), old = nudge?.id === id ? nudge.at : pins().find(p => p.note.id === id)?.at; if (!old) return;
    if (nudge && nudge.id !== id) flushNudge(); else clearTimeout(nudge?.timer);
    const at = pinAt(old.x + dx, old.y + dy, b);
    el.style.left = pct(at.x - b.x, b.w); el.style.top = pct(at.y - b.y, b.h);
    nudge = {id, at, run: () => void setPin(id, at), timer: setTimeout(flushNudge, KEY_WAIT)};
  }

  // ---------- 바탕 칸 ----------
  const putRows = (bid, fn) => { S.maps.set(bid, fn(S.maps.get(bid) || [])); redraw(); };
  // 바탕 저장은 누른 차례대로 하나씩. 저장하는 동안·저장 앞에 시작한 읽기는 화면을 덮지 않는다.
  const onLine = job => { writing++; S.seq++; const run = line.then(job).finally(() => { writing--; }); line = run.catch(() => {}); return run; };
  async function addRow(bid, place, spec, {select = true} = {}) {
    const tmp = `tmp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, row = {...spec, id: tmp};
    const got = await quickAct({key: `${KEY}:${tmp}`, fail: '그림을 저장하지 못했어요', apply: () => { if (select) S.sel = tmp; putRows(bid, list => [...list, row]); }, revert: () => putRows(bid, list => list.filter(r => r.id !== idNow(tmp))),
      send: () => onLine(async () => {
        await ensurePlaceBoard(bid, place, rt); const saved = await addMapShape(spec, rt); names.set(tmp, saved.id);
        if (S.sel === tmp) S.sel = saved.id;
        putRows(bid, list => list.map(r => r.id === tmp ? {...r, id: saved.id} : r)); return saved;
      }).catch(error => { if (/BOARD_LIMIT/.test(String(error?.message))) notify(boardErrorText(error), {error: true, record: false}); throw error; })});
    return got?.ok ? idNow(tmp) : null;
  }
  function patchRow(id, patch, {undo = ''} = {}) {
    const bid = boardId(), row = (S.maps.get(bid) || []).find(r => idNow(r.id) === idNow(id)); if (!row) return Promise.resolve({ok: false});
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, row[k]])); if (Object.keys(patch).every(k => before[k] === patch[k])) return Promise.resolve({ok: true});
    const change = values => list => list.map(r => idNow(r.id) === idNow(id) ? {...r, ...values} : r);
    // 글은 그 칸의 글자만 바꾼다: 입력 칸을 떠나며 저장할 때 판을 다시 그리면, 그때 누르던 다른 칸이 사라져 누름이 빗나간다.
    const put = values => { if (Object.keys(values).join() !== 'body') { putRows(bid, change(values)); return; } S.maps.set(bid, change(values)(S.maps.get(bid) || [])); paintText(id, values.body); };
    const send = values => quickAct({key: `${KEY}:${idNow(id)}:${Object.keys(values).sort().join()}`, fail: '그림을 저장하지 못했어요', apply: () => put(values), revert: () => put(values === patch ? before : patch), send: () => onLine(() => updateMapShape(idNow(id), values, rt))});
    const done = send(patch);
    if (undo) notify(undo, {label: '그림', undo: async () => ((await done)?.ok ? (await send(before))?.ok === true : false)});
    return done;
  }
  function paintText(id, body) {
    const el = list.querySelector(`[data-lpm-shape="${CSS.escape(idNow(id))}"]`), s = shapeOf(idNow(id)); if (!el || !s) return;
    let tx = el.querySelector('.lpm-tx'); if (!tx) { tx = document.createElement('span'); tx.className = 'lpm-tx'; el.append(tx); }
    tx.textContent = body; if (!body) tx.remove(); el.setAttribute('aria-label', shapeName(s));
    const input = list.querySelector('[data-lpm-text]'); if (input && input !== document.activeElement && idNow(input.dataset.of || '') === s.id) input.value = body;
  }
  function removeRow(id) {
    const bid = boardId(), place = here()?.name, row = shapeOf(id); if (!row) return;
    S.sel = null;
    const done = quickAct({key: `${KEY}:${idNow(id)}:gone`, fail: '그림을 삭제하지 못했어요', apply: () => putRows(bid, list => list.filter(r => r.id !== id)), revert: () => putRows(bid, list => [...list, row]), send: () => onLine(() => deleteMapShape(idNow(id), rt).then(() => true))});
    notify('그림에서 삭제했어요', {deleted: true, label: '그림 삭제', undo: async () => {
      if (!(await done)?.ok) return false;
      const {id: _, ...spec} = row; return !!(await addRow(bid, place, spec, {select: false}));
    }});
  }
  function select(id) { if (S.sel === id) return; flushText(); flushNudge(); S.sel = id; redraw(); }
  function flushText() {
    const input = list.querySelector('[data-lpm-text]'), s = input && shapeOf(idNow(input.dataset.of || '')); if (!s) return;
    const text = shapeText(input.value, s.kind); if (text === null) { input.value = s.body; return; }
    if (text !== s.body) void patchRow(s.id, {body: text});
  }
  function startEdit() { if (S.edit || S.phase !== 'ready') return; flushNudge(); S.edit = true; S.sel = null; editLayer.sync(true); redraw(); list.querySelector('[data-lpm-add]')?.focus({preventScroll: true}); }
  function stopEdit({fromBack = false} = {}) { if (!S.edit) return; flushText(); flushNudge(); S.edit = false; S.sel = null; editLayer.close({fromBack}); redraw(); list.querySelector('[data-lpm-edit]')?.focus({preventScroll: true}); }

  // ---------- 끌기(마우스·손가락 한 길) ----------
  const edge = createEdgeScroll({onScroll: (x, y) => { if (drag?.on) follow(x, y); }});
  const put = (el, r, b) => Object.assign(el.style, {left: pct(r.x - b.x, b.w), top: pct(r.y - b.y, b.h), width: pct(r.w, b.w), height: pct(r.h, b.h)});
  const point = (x, y) => { const r = list.querySelector('[data-lpm-stage]').getBoundingClientRect(), b = box(); return {x: b.x + (x - r.left) / r.width * b.w, y: b.y + (y - r.top) / r.height * b.h, scale: b.w / r.width, inside: x >= r.left && x <= r.right && y >= r.top && y <= r.bottom}; };
  function dropDrag() { if (!drag) return; clearTimeout(drag.timer); edge.stop(); drag.el.classList.remove('is-held'); drag.ghost?.remove(); drag = null; }
  function begin(d) {
    d.on = true;
    if (d.kind === 'rest') {
      d.ghost = document.createElement('span'); d.ghost.className = 'lpm-pin is-drag'; d.ghost.innerHTML = d.el.querySelector('.lpm-dot').outerHTML; list.querySelector('[data-lpm-stage]').append(d.ghost);
    } else d.el.classList.add('is-drag');
  }
  function follow(x, y) {
    const d = drag, p = point(x, y), b = box();
    if (d.kind === 'shape' || d.kind === 'size') {
      const dx = p.x - d.from.x, dy = p.y - d.from.y;
      d.next = d.kind === 'size' ? sizeShape(d.row, dx, dy) : moveShape(d.row, dx, dy);
      put(d.el, {...d.row, ...d.next}, b); return;
    }
    const el = d.ghost || d.el, at = pinAt(p.x - d.gx * p.scale, p.y - d.gy * p.scale, b);
    d.next = p.inside ? at : null; d.away = !p.inside && !!document.elementFromPoint(x, y)?.closest?.('[data-lpm-tray]');
    el.style.left = pct(at.x - b.x, b.w); el.style.top = pct(at.y - b.y, b.h);
    if (d.ghost) d.ghost.hidden = !p.inside;
  }
  list.addEventListener('pointerdown', e => {
    swallow = false; if (!e.isPrimary || e.button > 0 || drag) return;
    const grip = e.target.closest?.('[data-lpm-grip]'), shape = e.target.closest?.('[data-lpm-shape]'), pin = S.edit ? null : e.target.closest?.('[data-lpm-id]');
    if (shape) { if (shape.dataset.lpmShape !== S.sel) return; flushNudge(); drag = {kind: grip ? 'size' : 'shape', id: S.sel, el: shape, row: shapeOf(S.sel), from: point(e.clientX, e.clientY), x: e.clientX, y: e.clientY, ready: true, touch: e.pointerType === 'touch'}; return; }
    if (!pin || pin.hasAttribute('data-lw-locked')) return;
    flushNudge();
    const dot = pin.querySelector('.lpm-dot').getBoundingClientRect(), rest = !pin.hasAttribute('data-lpm-pin');
    const d = drag = {kind: rest ? 'rest' : 'pin', id: pin.dataset.lpmId, el: pin, x: e.clientX, y: e.clientY, gx: rest ? 0 : e.clientX - (dot.left + dot.width / 2), gy: rest ? 0 : e.clientY - (dot.top + dot.height / 2), touch: e.pointerType === 'touch', ready: e.pointerType !== 'touch'};
    if (d.touch) d.timer = setTimeout(() => { if (drag !== d) return; d.ready = true; d.el.classList.add('is-held'); try { navigator.vibrate?.(10); } catch { /* 진동 없음 */ } }, LONG_MS);
  });
  window.addEventListener('pointermove', e => {
    const d = drag; if (!d || !e.isPrimary) return;
    if (!d.on) {
      const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (!d.ready) { if (far > SLOP) dropDrag(); return; }
      if (far < (d.touch ? SLOP : MOUSE_SLOP)) return;
      begin(d);
    }
    e.preventDefault(); follow(e.clientX, e.clientY); edge.update(e.clientX, e.clientY);
  }, {passive: false});
  // 잡은 뒤에는 화면이 함께 굴러가지 않게(잡기 전 밀기는 그대로 화면 내리기).
  list.addEventListener('touchmove', e => { if (drag?.ready && e.cancelable) e.preventDefault(); }, {passive: false});
  window.addEventListener('pointerup', e => {
    const d = drag; if (!d || !e.isPrimary) return;
    const held = d.touch && d.ready && !d.on && (d.kind === 'pin' || d.kind === 'rest');
    dropDrag();
    if (!d.on && !held) return;
    swallow = true; setTimeout(() => { swallow = false; }, 400); // 끌기·꾹 누르기 뒤에 따라오는 누름은 열기가 아니다
    if (held) { menu(d.el, d.id, {x: e.clientX, y: e.clientY}); return; }
    const missed = later; later = false;
    if (d.kind === 'shape' || d.kind === 'size') { if (d.next) void patchRow(d.id, d.next, {undo: d.kind === 'size' ? '크기를 바꿨어요' : '그림을 옮겼어요'}); else redraw(); }
    else if (d.next) void setPin(d.id, d.next, {text: d.kind === 'rest' ? '그림에 놓았어요' : '자리를 옮겼어요'});
    else if (d.away && d.kind === 'pin') void unpin(d.id);
    else redraw();
    if (missed) redraw();
  });
  const cancel = () => { const was = drag?.on; dropDrag(); later = false; if (was) redraw(); return !!was; };
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && cancel()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('click', e => { if (!swallow) return; swallow = false; if (list.contains(e.target) || !e.target.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---------- 누르기·키보드 ----------
  list.addEventListener('click', e => {
    const t = e.target, b = t.closest?.('button');
    if (S.edit && t.closest?.('[data-lpm-stage]') && !t.closest('[data-lpm-shape]')) { select(null); return; }
    if (!b || !list.contains(b)) return;
    if (b.dataset.lpmPlace) { flushNudge(); S.at = b.dataset.lpmPlace; redraw(); onPlace(); return; }
    if (b.matches('[data-lpm-retry]')) { S.phase = 'idle'; void show(); return; }
    if (b.matches('[data-lpm-edit]')) { startEdit(); return; }
    if (b.matches('[data-lpm-done]')) { stopEdit(); return; }
    if (b.dataset.lpmAdd) { flushText(); const bid = boardId(); if (bid) void addRow(bid, here().name, newShape(bid, b.dataset.lpmAdd, S.maps.get(bid) || [])); return; }
    if (b.dataset.lpmShape) { select(b.dataset.lpmShape); return; }
    if (b.dataset.lpmTone) { flushText(); void patchRow(S.sel, {color: +b.dataset.lpmTone}); return; }
    if (b.matches('[data-lpm-back]')) { flushText(); const z = backZ(S.maps.get(boardId()) || [], S.sel); if (z !== null) void patchRow(S.sel, {z}); return; }
    if (b.matches('[data-lpm-delete]')) { removeRow(S.sel); return; }
    if (b.dataset.lpmId) { flushNudge(); if (b.hasAttribute('data-lpm-pin') || b.hasAttribute('data-lw-locked')) open(b.dataset.lpmId, b); else void placeRest(b.dataset.lpmId); }
  });
  list.addEventListener('focusout', e => { if (e.target.matches?.('[data-lpm-text]') && e.target.isConnected) flushText(); });
  list.addEventListener('keydown', e => {
    const t = e.target;
    if (t.matches?.('[data-lpm-text]')) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); flushText(); t.blur(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key], pin = t.closest?.('[data-lpm-pin]'), shape = t.closest?.('[data-lpm-shape]');
    if (pin && step && !pin.hasAttribute('data-lw-locked')) { e.preventDefault(); const n = e.shiftKey ? 50 : 10; keyPin(pin, step[0] * n, step[1] * n); return; }
    if (!shape || shape.dataset.lpmShape !== S.sel) return;
    if (step) { e.preventDefault(); keyShape(shape, step, e.shiftKey); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); clearTimeout(nudge?.timer); nudge = null; removeRow(S.sel); }
  });
  function keyShape(el, [dx, dy], size) {
    const id = S.sel, kind = size ? 'size' : 'move', row = {...shapeOf(id), ...(nudge?.id === id && nudge.kind === kind ? nudge.next : {})};
    if (nudge && (nudge.id !== id || nudge.kind !== kind)) { flushNudge(); el = list.querySelector(`[data-lpm-shape="${CSS.escape(idNow(id))}"]`); if (!el) return; } else clearTimeout(nudge?.timer);
    const next = (size ? sizeShape : moveShape)(row, dx * 10, dy * 10);
    put(el, {...row, ...next}, box());
    nudge = {id, kind, next, run: () => void patchRow(id, next, {undo: size ? '크기를 바꿨어요' : '그림을 옮겼어요'}), timer: setTimeout(flushNudge, KEY_WAIT)};
  }
  window.addEventListener('pagehide', flushNudge);

  // CC149: 받아 둔 그림이 있으면 바로 그리고, 뒤에서 다시 읽어 달라졌을 때만 한 번 더 그린다(전에는 답이 와야 눌린 표시도 바뀌었다).
  async function show() { if (S.phase !== 'ready') { redraw(); await load(); redraw(); return; } const sign = () => JSON.stringify([...S.maps]), was = sign(); redraw(); await load({quiet: true}); if (sign() !== was) redraw(); }
  return {
    paint, load, show, pinned, unpin,
    get at() { return here()?.id || null; }, set at(id) { S.at = id; },
    get editing() { return S.edit; },
    onPlace(fn) { onPlace = fn; },
    // Esc 한 번: 고른 바탕 칸 놓기 → 수정 끝내기. 할 것이 없으면 false.
    escape() { if (!S.edit) return false; if (S.sel) select(null); else stopEdit(); return true; },
    leave() { flushText(); flushNudge(); dropDrag(); later = false; S.edit = false; S.sel = null; editLayer.close(); },
    reset() { this.leave(); S.at = null; S.maps = new Map(); S.phase = 'idle'; S.seq++; names.clear(); },
    pinEl: id => list.querySelector(`[data-lpm-id="${CSS.escape(id)}"]`),
  };
}
