// PLANTFIND ②(요청 4187, 사용자 2026-12-20 "이것도 조팝나무 아니에요?"): 식물 상세 맨 아래 '이 식물 같은 사진 n장' 한 줄과 묻는 판.
// - 물음이 없으면 줄을 띄우지 않는다. 알림도 보내지 않는다. 저절로 넣지 않는다 — [맞아요]를 누른 사진만 찍은 날 기록에 들어간다.
// - 판: 격자(사진마다 [맞아요]·[아니에요]) / 여러 장 선택(머리 [선택]·꾹 누르기·Ctrl·Shift) / 크게 보기(대표 사진과 나란히). 뒤로가기는 크게 보기 → 선택 → 판 차례로 한 겹씩.
// - 답하면 그 칸만 바로 빠지고 서버는 뒤에서(넣기는 한 줄로 차례차례 20장씩). 못 넣은 사진은 물음으로 돌아온다. 답마다 [되돌리기]. 기기 저장 없음.
// life-plants.js가 상세를 그린 뒤 sync(detail, note)만 부른다. 계산은 life-plant-asks-model.mjs, 서버 길은 life-plant-asks-data.js.
import {openBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {createBackLayer, createSelectMode} from './select-mode.js';
import {sbActHtml, sbAllHtml, sbCloseHtml} from './select-bar-model.mjs';
import {fitSelectBar} from './select-bar.js';
import {LONG_PRESS_MS, LONG_PRESS_MOVE, CLICK_SWALLOW_MS} from './photo-longpress.js';
import {odPhotoElement} from './diary-onedrive.js';
import {photoElement, ownerScope} from './diary-data.js';
import {dayHead, plantCover} from './note-timeline-model.mjs';
import {noteLineTitle} from './note-tree.mjs';
import {doneText} from './photo-plant-model.mjs';
import {askTitle, chunks, putBack, PUT_MAX} from './life-plant-asks-model.mjs';
import {answerAsks, putAsks, readAsks, undoPutAsks} from './life-plant-asks-data.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const acts = key => `<span class="lp-ask-acts"><button type="button" class="row-act" data-pa-yes="${esc(key)}">맞아요</button><button type="button" class="row-act" data-pa-no="${esc(key)}">아니에요</button></span>`;

export function createPlantAsks({rt = window.KPTURuntime, noteOf}) {
  let A = null, line = Promise.resolve(); // A = 지금 열린 식물의 물음 {id, scope, items, slot, view(열린 판)}
  const scope = () => ownerScope(rt), live = a => a && a.scope === scope();

  // ---------- 상세 맨 아래 한 줄 ----------
  function sync(detail, note) {
    const had = detail.querySelector('[data-lp-ask]');
    if (had && had === A?.slot && A.id === note.id) return;
    had?.remove();
    const slot = document.createElement('div'); slot.dataset.lpAsk = ''; slot.hidden = true; detail.append(slot);
    const a = A = {id: note.id, scope: scope(), items: [], slot, view: null};
    readAsks(note, rt).then(items => { if (A === a && live(a)) { a.items = items; paint(a); } }, () => { /* 못 읽으면 줄 없이 — 다음에 이 식물을 열 때 다시 읽는다 */ });
  }
  function paint(a) {
    a.slot.hidden = !a.items.length;
    if (!a.items.length) a.slot.replaceChildren();
    else if (a.slot.firstElementChild) a.slot.querySelector('[data-pa-count]').textContent = askTitle(a.items.length);
    else {
      a.slot.innerHTML = `<button type="button" class="row-act lp-ask-open" data-pa-open aria-haspopup="dialog" aria-expanded="false"><span data-pa-count>${askTitle(a.items.length)}</span><span aria-hidden="true">›</span></button>`;
      a.slot.firstElementChild.addEventListener('click', e => openSheet(a, e.currentTarget));
    }
    a.view?.paint();
  }
  const drop = (a, list) => { const gone = new Set(list.map(x => x.key)); a.items = a.items.filter(x => !gone.has(x.key)); paint(a); };
  const back = (a, list) => { if (!live(a)) return; a.items = putBack(a.items, list); paint(a); };
  const tell = id => window.dispatchEvent(new CustomEvent('kptu:plant-photos', {detail: {id, reread: true}})); // 식물 화면·사진 정보 칸이 다시 읽는다

  // ---------- 답 ----------
  function no(a, list) {
    const keys = list.map(x => x.key); drop(a, list);
    const sent = answerAsks(a.id, keys, 'no', rt);
    sent.then(() => notify(`${list.length}장은 이 식물로 다시 묻지 않아요`, {label: '아니에요', undo: async () => { await answerAsks(a.id, keys, 'ask', rt); back(a, list); }}),
      () => { back(a, list); if (live(a)) notify('답을 저장하지 못했어요', {error: true, record: false}); });
  }
  function yes(a, list) {
    const name = noteLineTitle(noteOf(a.id)); drop(a, list);
    const run = line.then(async () => {
      const done = [], failed = [];
      for (const part of chunks(list, PUT_MAX)) {
        if (!live(a)) return;
        if (list.length > 1) notify(`${name}에 넣는 중… ${done.reduce((n, g) => n + g.added.length, 0) + failed.length}/${list.length}`, {ms: 60000, record: false});
        try { const got = await putAsks(a.id, part, rt); if (got.added.length) done.push(got); failed.push(...got.failed); } catch { failed.push(...part); }
      }
      if (!live(a)) return;
      const added = done.flatMap(g => g.added.map(x => x.item));
      if (failed.length) back(a, failed);
      if (added.length) tell(a.id);
      notify(doneText(name, {added: added.length, failed: failed.length}), {error: !!failed.length, label: '식물에 넣기',
        actions: failed.length ? [{label: '다시', run: ({close}) => { close(); yes(a, failed); }}] : [],
        undo: added.length ? async () => { for (const g of [...done].reverse()) await undoPutAsks(a.id, g, rt); back(a, added); tell(a.id); } : null});
    });
    line = run.catch(() => {});
  }
  const answer = (a, list, good) => { if (list.length) (good ? yes : no)(a, list); };

  // ---------- 묻는 판 ----------
  function openSheet(a, trigger) {
    const cells = new Map(); let big = null; // big = 크게 보는 사진 열쇠
    const pick = createSelectMode(), inner = createBackLayer('plant-asks-in', {onBack: () => leave()}); // 판 안의 한 겹(크게 보기 또는 선택 — 둘은 함께 켜지지 않는다)
    const sheet = openBottomSheet({id: 'plantAskSheet', className: 'lw-sheet', label: '이 식물 같은 사진', trigger, host: document.querySelector('#appView') || document.body,
      html: '<div data-pa-head></div><div class="lp-ask-grid" data-pa-grid role="group" aria-label="이 식물 같은 사진"></div><div class="lp-ask-big" data-pa-big hidden></div>',
      onClick: click, onClose: async () => { a.view = null; await inner.close(); if (history.state?.kptuBottomSheet) history.back(); }}); // 바탕·아래로 밀기로 한 번에 닫으면 판의 뒤로가기 칸도 함께 치운다
    trigger?.setAttribute('aria-expanded', 'true');
    const p = sheet.panel, head = p.querySelector('[data-pa-head]'), grid = p.querySelector('[data-pa-grid]'), one = p.querySelector('[data-pa-big]');
    const itemOf = key => a.items.find(x => x.key === key), picked = () => a.items.filter(x => pick.has(x.key));
    const closeAll = async () => { await inner.close(); void sheet.close(); };

    function cellOf(item) {
      let el = cells.get(item.key); if (el) return el;
      const when = dayHead(item.day);
      el = document.createElement('div'); el.className = 'lp-ask-cell'; el.dataset.paCell = item.key;
      el.innerHTML = `<button type="button" class="row-act lp-ask-pic" data-pa-pic="${esc(item.key)}" aria-label="${esc(when)} 사진 크게 보기"><span class="lp-ask-shot"></span></button><span class="lp-ask-day">${esc(when)}</span>${acts(item.key)}`;
      el.querySelector('.lp-ask-shot').append(odPhotoElement(item, 'small', {label: '', rt, retry: false}));
      cells.set(item.key, el); return el;
    }
    function paintHead() {
      const n = a.items.length;
      if (pick.active) {
        const all = n > 0 && pick.size === n, off = pick.size ? '' : ' disabled';
        head.className = 'bottom-sheet-head';
        head.innerHTML = `<div class="kptu-selbar" role="toolbar" aria-label="선택한 사진">${sbCloseHtml('data-pa-pick-close')}<span class="kptu-sb-count" role="status">${pick.size}개 선택</span><span class="kptu-sb-acts">${sbAllHtml({attrs: 'data-pa-all', on: all})}${sbActHtml({attrs: `data-pa-many="yes"${off}`, icon: 'all', label: '맞아요'})}${sbActHtml({attrs: `data-pa-many="no"${off}`, icon: 'close', label: '아니에요'})}</span></div>`;
        fitSelectBar(head.firstElementChild); return;
      }
      head.className = 'bottom-sheet-head lw-form-head';
      head.innerHTML = big
        ? `<button type="button" class="icon-btn" data-pa-back aria-label="목록으로">‹</button><b>${a.items.findIndex(x => x.key === big) + 1} / ${n}</b>`
        : `<b>${askTitle(n)}</b><button type="button" class="row-act" data-pa-pick>선택</button><button type="button" class="icon-btn" data-pa-close aria-label="닫기">✕</button>`;
    }
    function paintGrid() {
      grid.hidden = !!big; grid.classList.toggle('is-picking', pick.active);
      const want = a.items.map(cellOf);
      // 답한 칸만 빼고 되돌린 칸만 끼운다 — 나머지 칸은 건드리지 않아 보던 자리가 그대로다.
      for (const el of [...grid.children]) if (!want.includes(el)) el.remove();
      want.forEach((el, i) => { if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null); });
      for (const el of want) { const b = el.firstElementChild; if (pick.active) b.setAttribute('aria-pressed', String(pick.has(el.dataset.paCell))); else b.removeAttribute('aria-pressed'); el.lastElementChild.inert = pick.active; }
    }
    function paintBig() {
      one.hidden = !big; if (!big) { one.replaceChildren(); delete one.dataset.key; return; }
      if (one.dataset.key === big) return;
      const item = itemOf(big), at = a.items.indexOf(item), note = noteOf(a.id), cover = note && plantCover(note), held = one.contains(document.activeElement) ? Object.keys(document.activeElement.dataset)[0] : '';
      one.dataset.key = big;
      const step = (d, name, sign) => `<button type="button" class="icon-btn" data-pa-step="${d}" aria-label="${name}"${a.items[at + d] ? '' : ' disabled'}>${sign}</button>`;
      const fig = (name, mark) => `<figure><button type="button" class="row-act lp-ask-pic" data-pa-zoom aria-pressed="false" aria-label="${esc(name)} 더 크게"><span class="lp-ask-shot"></span></button><figcaption>${esc(name)}</figcaption></figure>`.replace('<figure>', `<figure ${mark}>`);
      one.innerHTML = `<div class="lp-ask-pair">${cover ? fig('대표 사진', 'data-pa-cover') : ''}${fig(dayHead(item.day), 'data-pa-this')}</div><div class="lp-ask-bar">${step(-1, '앞 사진', '‹')}${acts(item.key)}${step(1, '다음 사진', '›')}</div>`;
      if (cover) one.querySelector('[data-pa-cover] .lp-ask-shot').append(photoElement(note, cover, 'large', {label: '대표 사진', rt, link: false}));
      one.querySelector('[data-pa-this] .lp-ask-shot').append(odPhotoElement(item, 'large', {label: dayHead(item.day), rt, eager: true}));
      if (held) (one.querySelector(`[data-${held.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]:not(:disabled)`) || head.querySelector('button'))?.focus({preventScroll: true});
    }
    const view = a.view = {paint() {
      if (!p.isConnected) return;
      if (!a.items.length) { void closeAll(); return; }
      pick.prune(a.items.map(x => x.key));
      if (big && !itemOf(big)) big = a.items[Math.min(view.at, a.items.length - 1)].key; // 답한 사진 다음 장
      view.at = big ? a.items.findIndex(x => x.key === big) : 0;
      inner.sync(!!big || pick.active); paintHead(); paintGrid(); paintBig();
    }, at: 0};
    const show = key => { if (!big) view.top = p.scrollTop; big = key; view.at = a.items.findIndex(x => x.key === key); view.paint(); p.scrollTop = 0; if (!one.contains(document.activeElement)) head.querySelector('button').focus({preventScroll: true}); }; // 초점이 숨은 격자에 남지 않게(←→·Esc가 판에 닿는다)
    const hide = () => { const key = big; big = null; view.paint(); p.scrollTop = view.top || 0; (cells.get(key)?.firstElementChild || grid.querySelector('button'))?.focus({preventScroll: true}); };
    const leave = () => { if (!p.isConnected) return; if (big) hide(); else if (pick.active) { pick.stop(); view.paint(); } };
    let held = 0; // 꾹 눌러 고르기를 켠 손가락의 뒤따르는 누름은 삼킨다
    function click(b, e) {
      const d = b.dataset;
      if (d.paPic) {
        if (held && Date.now() - held < CLICK_SWALLOW_MS) { held = 0; return; }
        if (e?.shiftKey) { if (!pick.active) pick.start([d.paPic], d.paPic); else pick.range(a.items.map(x => x.key), d.paPic); view.paint(); }
        else if (pick.active) { pick.toggle([d.paPic]); view.paint(); }
        else if (e?.ctrlKey || e?.metaKey) { pick.start([d.paPic], d.paPic); view.paint(); }
        else show(d.paPic);
      } else if (d.paYes) answer(a, [itemOf(d.paYes)].filter(Boolean), true);
      else if (d.paNo) answer(a, [itemOf(d.paNo)].filter(Boolean), false);
      else if (d.paMany) { const list = picked(); pick.stop(); answer(a, list, d.paMany === 'yes'); view.paint(); }
      else if (d.paStep) { const next = a.items[a.items.findIndex(x => x.key === big) + Number(d.paStep)]; if (next) show(next.key); }
      else if (b.matches('[data-pa-zoom]')) { const on = b.getAttribute('aria-pressed') !== 'true'; for (const x of one.querySelectorAll('[data-pa-zoom]')) { const mine = on && x === b; x.setAttribute('aria-pressed', String(mine)); x.closest('figure').hidden = on && x !== b; } }
      else if (b.matches('[data-pa-pick]')) { pick.start(); view.paint(); }
      else if (b.matches('[data-pa-pick-close]')) leave();
      else if (b.matches('[data-pa-all]')) { if (pick.size === a.items.length) pick.items.clear(); else for (const x of a.items) pick.items.add(x.key); view.paint(); }
      else if (b.matches('[data-pa-back]')) leave();
      else if (b.matches('[data-pa-close]')) void closeAll();
    }
    // 꾹 누르기(손가락) = 그 사진부터 고르기.
    let press = null; const lift = () => { clearTimeout(press?.timer); press = null; };
    grid.addEventListener('pointerdown', e => {
      lift(); held = 0; const b = e.target.closest?.('[data-pa-pic]'); if (!b || pick.active || e.pointerType === 'mouse') return;
      const fire = () => { lift(); held = Date.now(); pick.start([b.dataset.paPic], b.dataset.paPic); view.paint(); };
      press = {x: e.clientX, y: e.clientY, t: e.timeStamp, fire, timer: setTimeout(fire, LONG_PRESS_MS)};
    });
    // 화면이 바쁘면 손 떼기가 밀린 타이머보다 먼저 온다: 그때도 누른 시간이 LONG_PRESS_MS를 넘었으면 꾹 누르기다(event-open.js·feed-hold.js와 같은 규칙).
    grid.addEventListener('pointerup', e => { if (press && e.timeStamp - press.t >= LONG_PRESS_MS) press.fire(); });
    grid.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > LONG_PRESS_MOVE) lift(); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) grid.addEventListener(t, lift);
    grid.addEventListener('contextmenu', e => { if (e.target.closest?.('[data-pa-pic]')) e.preventDefault(); });
    p.addEventListener('keydown', e => {
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === 'Escape' && (big || pick.active)) { stop(); leave(); }
      else if (big && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { stop(); one.querySelector(`[data-pa-step="${e.key === 'ArrowLeft' ? -1 : 1}"]`)?.click(); }
      else if (!big && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { stop(); if (!pick.active) pick.start(); for (const x of a.items) pick.items.add(x.key); view.paint(); }
    }, true);
    view.paint();
  }
  return {sync};
}
