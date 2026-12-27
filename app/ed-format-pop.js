// NOTE-노트편집기PC ②: 서식 창. PC에서 글자를 고르면(끌기·Shift+화살표) 고른 글자 바로 위에 뜨는 작은 한 줄
// [B I U S | 형광펜 글자색 | 링크 서식 삭제]. 형광펜·글자색은 그 자리에서 색 한 줄이 된다(ed-format-model.mjs 색 목록).
// 키보드: Ctrl+/ 로 들어감 → ←→ 이동 → Enter 적용 → Esc 글로 돌아옴(색 한 줄에서의 Esc는 먼저 단추 줄로). 문서는 여기서 안 바꾼다 — 고르면 편집기의 같은 명령을 부른다.
import {FORMAT_BUTTONS, QUOTE_BUTTON, highlightChoices, colorChoices, nextIndex, tipText} from './ed-format-model.mjs';
import {isWide, onViewportChange, visibleRoom} from './anchored-popup.js';
import {pickBarSpot, pinBarTop} from './select-bar-place-model.mjs';
// 손가락 기기(폰·펼친 폴드, 요청 5213번)도 같은 창·같은 단추·같은 색 목록이고, 다른 것은 셋뿐이다:
// - 자리: 고른 글 아래(손잡이 자리 띄움) → 위(폰 자체 선택 메뉴 자리 띄움) → 하단바·자판 바로 위. 읽기 막대와 같은 자리 계산(select-bar-place-model.mjs).
// - 때: 고른 글이 바뀌는 동안(손잡이 끌기)과 손가락이 글에 닿아 있는 동안은 숨고, 멈춘 뒤 한 번 뜬다.
// - 누르는 사이 폰이 고른 글을 풀어도 뜰 때 받아 둔 자리(saved)에 적용한다(읽기 막대 text-select-bar.js와 같은 방식). [인용]도 이 줄 안에 있다.

const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
const WIDE = () => (typeof matchMedia === 'function' ? matchMedia('(min-width: 761px)').matches : true);
const TOUCH = () => (typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : false);
const QUIET_MS = 300; // 손잡이가 멈췄다고 보는 시간
const PRESS_MS = 800; // 줄을 누른 뒤 폰이 고른 글을 풀어도 기다리는 시간(text-select-bar.js와 같음)
const HANDLE = 26, OWN_MENU = 56; // 고른 글 아래 손잡이 자리, 고른 글 위 폰 자체 선택 메뉴 자리(px)

// root: 편집기 바깥 상자. view·pm: 편집기. read.mark(name) → 켜짐 여부, read.named(name) → 지금 색 이름. act(name, value): 편집기 명령 하나.
// busy(): 다른 창·끌기·한글 조합 중이면 true(그동안 서식 창은 숨는다). 마우스로 쓰는 좁은 창에는 뜨지 않는다.
// changed(): 손가락 기기에서 줄이 뜨거나 닫힘(뒤로가기 겹). openLayer(close): 색 한 줄의 뒤로가기 겹 하나를 연다 → {close()} 또는 null.
export function mountFormatPop({root, view, pm, read, act, busy, only = null, changed = null, openLayer = null}) {
  // only: 편집기가 받은 단추 목록(표 칸처럼 글자만 저장하는 곳 — createDocEditor only). 그 밖의 서식은 창에 두지 않는다.
  const LIST = only ? FORMAT_BUTTONS.filter(([k]) => only.includes(k)) : FORMAT_BUTTONS;
  const box = make('div', 'ed-fmtpop'); box.hidden = true; box.setAttribute('role', 'toolbar'); box.setAttribute('aria-label', '글자 서식');
  root.append(box);
  let mode = 'main', shut = null, focusAt = 0, drawn = '';
  // 손가락 기기만: live = 줄이 떠 있음(손잡이를 다시 끄는 동안 잠깐 숨어도 떠 있는 것으로 본다), ready·next = 자리를 잡은/멈추기를 기다리는 고른 글.
  let live = false, saved = null, ready = '', next = '', timer = 0, pressAt = 0, finger = false, byFinger = false, colorLayer = null;
  const setMode = m => {
    mode = m;
    if (m !== 'main') { if (live) colorLayer ||= openLayer?.(() => { colorLayer = null; mode = 'main'; drawn = ''; place(); return true; }) || null; }
    else if (colorLayer) { const layer = colorLayer; colorLayer = null; layer.close(); }
  };
  const keyOf = st => `${st.selection.from}:${st.selection.to}`;
  const canShow = st => st.selection instanceof pm.TextSelection && !st.selection.empty && /\S/.test(st.doc.textBetween(st.selection.from, st.selection.to, '\n', ''))
    && st.selection.$from.parent.type.name !== 'code_block';
  const buttons = () => [...box.querySelectorAll('button')];

  function draw() {
    const touch = TOUCH(), scroll = box.scrollLeft;
    const sig = touch + mode + '|' + LIST.map(([k]) => (['strong', 'em', 'underline', 'strike'].includes(k) ? read.mark(k) : '')).join('') + read.named('highlight') + read.named('color');
    if (sig === drawn && !box.hidden) return;
    drawn = sig;
    const wasMode = box.dataset.mode;
    box.classList.toggle('is-touch', touch); box.dataset.mode = mode;
    const rows = [];
    if (mode === 'main') {
      let group = '';
      for (const [key, label, name, short, g] of touch ? [...LIST, QUOTE_BUTTON] : LIST) {
        if (group && g !== group) rows.push(make('span', 'ed-fmtpop-sep'));
        group = g;
        const b = make('button', `ed-fmt ed-fmt-${key}`, label);
        b.type = 'button'; b.dataset.edFmt = key; b.title = tipText(name, short); b.setAttribute('aria-label', name); b.tabIndex = -1;
        if (['strong', 'em', 'underline', 'strike'].includes(key)) b.setAttribute('aria-pressed', String(read.mark(key)));
        if (key === 'highlight' || key === 'color') { b.setAttribute('aria-haspopup', 'true'); b.dataset.edNow = read.named(key); }
        rows.push(b);
      }
    } else {
      const isHl = mode === 'highlight', now = read.named(mode), choices = isHl ? highlightChoices() : colorChoices();
      const back = make('button', 'ed-fmt ed-fmt-back', '‹'); back.type = 'button'; back.dataset.edFmtBack = '1'; back.setAttribute('aria-label', '서식으로 돌아가기'); back.title = '돌아가기 (Esc)'; back.tabIndex = -1;
      rows.push(back, make('span', 'ed-fmtpop-sep'));
      for (const [v, text] of choices) {
        const b = make('button', 'ed-fmt ed-fmt-swatch'); b.type = 'button'; b.dataset.edFmtPick = v; b.tabIndex = -1; b.title = `${isHl ? '형광펜' : '글자색'} ${text}`; b.setAttribute('aria-label', `${isHl ? '형광펜' : '글자색'} ${text}`);
        b.setAttribute('aria-pressed', String(now === v));
        b.append(make(isHl ? 'mark' : 'span', isHl ? `ed-hl ed-hl-${v}` : `ed-c ed-c-${v}`, isHl ? '가' : '가'));
        rows.push(b);
      }
      const none = make('button', 'ed-fmt ed-fmt-none', '없음'); none.type = 'button'; none.dataset.edFmtPick = ''; none.tabIndex = -1; none.setAttribute('aria-label', `${isHl ? '형광펜' : '글자색'} 없음`); none.setAttribute('aria-pressed', String(!now));
      rows.push(none);
    }
    box.replaceChildren(...rows);
    const list = buttons();
    (list[Math.min(focusAt, list.length - 1)] || list[0])?.setAttribute('tabindex', '0');
    if (!touch) return;
    // 폭이 모자라면 옆으로 민다. 새로 뜰 때는 맨 앞부터, 그래도 [형광펜]이 잘리면 다 보일 때까지 민다. 다시 그리기만 하면 밀어 둔 자리 그대로.
    box.scrollLeft = wasMode === mode ? scroll : 0;
    const hl = wasMode !== mode && box.querySelector('[data-ed-fmt="highlight"]');
    if (hl) box.scrollLeft = Math.max(0, hl.getBoundingClientRect().right + 4 - box.getBoundingClientRect().right);
  }
  // ── 손가락 기기 ──
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const settled = () => { if (finger || view.isDestroyed) return; ready = next; place(); };
  function placeTouch(st) {
    if (view.isDestroyed || busy() || !canShow(st) || !(view.hasFocus() || box.contains(document.activeElement))) {
      const left = PRESS_MS - (Date.now() - pressAt);
      if (live && left > 0 && !view.isDestroyed && !busy() && saved?.doc.eq(st.doc)) { later(place, left + 1); return; }
      if (!view.isDestroyed && !canShow(st)) shut = null;
      hide(); return;
    }
    const key = keyOf(st);
    if (shut === key) { hide(); return; }
    shut = null;
    if (key !== ready) {
      if (key === next) return;
      next = key; ready = ''; box.hidden = true; setMode('main'); drawn = ''; delete box.dataset.mode;
      later(settled, QUIET_MS); return;
    }
    clearTimeout(timer);
    let start, end;
    try { start = view.coordsAtPos(st.selection.from, 1); end = view.coordsAtPos(st.selection.to, -1); } catch { hide(); return; }
    box.hidden = false; draw();
    saved = {from: st.selection.from, to: st.selection.to, doc: st.doc};
    const vw = document.documentElement.clientWidth, room = visibleRoom(8), col = view.dom.getBoundingClientRect();
    const stick = root.querySelector('.ed-stick')?.getBoundingClientRect(), roof = Math.max(room.top, stick && stick.bottom > 0 && stick.bottom < room.bottom ? stick.bottom + 4 : 0);
    box.style.maxWidth = `${Math.floor(isWide() && col.width >= 300 ? Math.min(col.width, vw - 16) : vw - 16)}px`;
    const r = box.getBoundingClientRect(), bar = {w: r.width, h: r.height}, seen = {w: vw, h: room.bottom + 8, top: roof - 8};
    const sel = {top: start.top, bottom: end.bottom, left: start.top === end.top ? start.left : Math.min(start.left, end.left), right: Math.max(start.right, end.right)};
    const spot = pickBarSpot({sel, col, bar, view: seen, line: 4, order: 'below', handle: HANDLE, menu: OWN_MENU});
    const left = spot ? spot.left : Math.max(8, Math.min(Math.max(8, col.left), vw - 8 - r.width));
    const top = spot ? spot.top : pinBarTop({end, bar, view: seen, handle: HANDLE});
    box.dataset.side = spot ? spot.side : 'pinned';
    box.style.left = `${Math.round(left)}px`; box.style.top = `${Math.round(top)}px`;
    if (!live) { live = true; changed?.(); }
  }
  // 폰이 고른 글을 풀었으면 줄이 뜰 때 받아 둔 자리를 다시 고른다. 그사이 글이 바뀌었으면 하지 않는다.
  function restore() {
    const st = view.state;
    if (canShow(st)) return true;
    if (!saved?.doc.eq(st.doc)) return false;
    view.dispatch(st.tr.setSelection(pm.TextSelection.create(st.doc, saved.from, saved.to)));
    return true;
  }

  function place() {
    const st = view.state;
    if (TOUCH()) { placeTouch(st); return; }
    if (live) hide();
    if (view.isDestroyed || !WIDE() || !canShow(st) || busy() || shut === keyOf(st) || !(view.hasFocus() || box.contains(document.activeElement))) { hide(); return; }
    const was = box.hidden;
    box.hidden = false; draw();
    let start, end;
    try { start = view.coordsAtPos(st.selection.from, 1); end = view.coordsAtPos(st.selection.to, -1); } catch { hide(); return; }
    const vw = window.visualViewport?.width || innerWidth, r = box.getBoundingClientRect();
    const left = start.top === end.top ? (start.left + end.right) / 2 - r.width / 2 : start.left;
    let top = start.top - r.height - 6;
    if (top < 8) top = end.bottom + 6; // 위에 자리가 없으면 아래(그 아래에 [인용] 창이 있으면 그 아래)
    if (top >= end.bottom && !root.querySelector('.ed-qmenu')?.hidden) top = end.bottom + 6 + (root.querySelector('.ed-qmenu')?.getBoundingClientRect().height || 0) + 6;
    box.style.left = `${Math.round(Math.max(8, Math.min(left, vw - r.width - 8)))}px`;
    box.style.top = `${Math.round(Math.max(8, top))}px`;
    if (was) box.dataset.shown = '1';
  }
  function hide() {
    clearTimeout(timer); ready = next = '';
    if (box.hidden && !live) return;
    box.hidden = true; delete box.dataset.shown; delete box.dataset.mode; drawn = ''; setMode('main');
    if (live) { live = false; saved = null; changed?.(); }
  }
  const setFocus = i => { const list = buttons(); if (!list.length) return; focusAt = Math.max(0, Math.min(i, list.length - 1)); list.forEach((b, k) => { b.tabIndex = k === focusAt ? 0 : -1; }); list[focusAt].focus({preventScroll: true}); };
  // 색 한 줄에서 단추 줄로(초점은 그 색 단추로).
  function backToMain(keepFocus) {
    const was = mode; setMode('main'); drawn = ''; draw();
    if (keepFocus) setFocus(Math.max(0, LIST.findIndex(([k]) => k === was)));
  }
  function leave() { shut = keyOf(view.state); setMode('main'); drawn = ''; view.focus(); place(); }

  // 마우스: 창을 눌러도 글자 고른 것이 풀리지 않게 하고(mousedown 막음), 누르면 그 명령을 한다.
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('pointerdown', e => { if (!live) return; pressAt = Date.now(); byFinger = true; if (e.target.closest('button')) e.preventDefault(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (live && !restore()) { pressAt = 0; hide(); return; }
    const byKey = e.detail === 0 && !byFinger; // 키보드(Enter·Space)로 누른 것이면 초점이 창에 남는다. 손가락이 닿은 누름은 detail이 0이어도 키보드가 아니다(초점을 옮기면 폰 자판이 닫힌다)
    const index = buttons().indexOf(b);
    if (b.dataset.edFmtBack) { backToMain(byKey); return; }
    if ('edFmtPick' in b.dataset) { act(mode, b.dataset.edFmtPick); backToMain(byKey); if (!byKey) view.focus(); place(); return; }
    const key = b.dataset.edFmt;
    if (key === 'highlight' || key === 'color') { setMode(key); drawn = ''; draw(); if (byKey) setFocus(0); if (live) place(); return; }
    if (key === 'link') { act('link'); return; }
    if (key === 'quote') { pressAt = 0; act('quote'); return; }
    act(key); drawn = ''; draw(); if (byKey) setFocus(index); else view.focus();
  });
  box.addEventListener('keydown', e => {
    byFinger = false;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (mode !== 'main') backToMain(true); else leave(); return; }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { e.preventDefault(); setFocus(nextIndex(focusAt, buttons().length, e.key)); }
    if (e.key === 'Tab') { e.preventDefault(); leave(); }
  });
  box.addEventListener('focusin', e => { const i = buttons().indexOf(e.target.closest('button')); if (i >= 0) focusAt = i; });
  const follow = e => { if (!box.hidden && e?.target !== box) place(); }; // 줄을 옆으로 미는 것은 화면이 움직인 것이 아니다
  window.addEventListener('scroll', follow, true); window.addEventListener('resize', follow);
  const stopView = onViewportChange(() => { if (live) follow(); }); // 자판이 뜨고 닫힘
  const touchDown = e => { if (e.pointerType !== 'mouse' && view.dom.contains(e.target)) finger = true; };
  const touchUp = () => { if (!finger) return; finger = false; if (next && next !== ready) later(settled, QUIET_MS); };
  const composed = () => place(); // 한글 조합이 끝났는데 글이 그대로면 다른 알림이 없다
  window.addEventListener('pointerdown', touchDown, true); window.addEventListener('pointerup', touchUp, true); window.addEventListener('pointercancel', touchUp, true);
  view.dom.addEventListener('compositionend', composed);
  return {
    update: place,
    // Ctrl+/ : 고른 글이 있으면 서식 창 첫 단추로 들어간다.
    enter() { const st = view.state; if (!(WIDE() || TOUCH()) || !canShow(st)) return false; shut = null; setMode('main'); drawn = ''; if (TOUCH()) ready = keyOf(st); box.hidden = true; place(); if (box.hidden) return false; setFocus(0); return true; },
    isOpen: () => !box.hidden, hasFocus: () => box.contains(document.activeElement),
    // 손가락 기기: 떠 있는가(뒤로가기로 닫을 작은 창), [인용]이 이 줄 안에 있는가, 뒤로가기·Esc로 닫기(같은 글을 고른 동안 다시 뜨지 않음).
    holds: () => live, hasQuote: st => TOUCH() && canShow(st),
    close() { if (!live) return; shut = keyOf(view.state); pressAt = 0; hide(); },
    destroy() {
      clearTimeout(timer); stopView();
      if (colorLayer) { const layer = colorLayer; colorLayer = null; layer.close(); }
      window.removeEventListener('pointerdown', touchDown, true); window.removeEventListener('pointerup', touchUp, true); window.removeEventListener('pointercancel', touchUp, true);
      view.dom.removeEventListener('compositionend', composed);
      window.removeEventListener('scroll', follow, true); window.removeEventListener('resize', follow); box.remove();
    },
  };
}
