// S69-98 NOTE-에버노트 ⑧ 노트 연결 [[ ]]: 노트 편집기에서 '[[' 를 치면 그 자리 아래에 노트 고르기 목록이 뜬다('[[' 뒤 글자로 제목을 거름).
// ↑↓로 고르고 Enter·Tab(또는 누르기) = '[[찾는말'이 그 노트 제목 링크로 바뀐다(주소는 note-link-model.mjs noteLinkHref — 보통 링크 하나, 새 칸 없음).
// Esc = 목록만 닫고 친 글자는 그대로. 여는 곳이 noteLinks를 줄 때만(노트) 붙는다. 목록 모양은 '/' 목록(ed-blocks.js)과 같은 .ed-menu.ed-pop.ed-slash.
// 요청 4981 기호 없이: [넣기 ▾] › [노트 연결](pick) = 같은 목록이 맨 위 찾기 칸과 함께 커서 자리에 뜬다. 고르면 커서 자리에 같은 링크가 들어간다.
import {linkTyping, pickNotes, noteLinkHref} from './note-link-model.mjs';
import {placeAtCaret, followView} from './caret-pop.js';
import {waitInlineHtml, failHtml} from './wait-state.js';

const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };

/** noteLinks: {notes() → 노트 목록, self() → 지금 노트 id, hidden(note), titleOf(note), base() → 앱 주소, ready?() → 아직 읽는 중이면 약속(아니면 null)} */
export function mountNoteLink({pm, view, schema, bar, noteLinks, insertBlock, changed = () => {}}) {
  const N = schema.nodes, M = schema.marks;
  const box = make('div', 'ed-menu ed-pop ed-slash ed-notelink'); box.hidden = true; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '노트 연결');
  const find = make('input', 'ed-notelink-find'); find.type = 'search'; find.placeholder = '노트 이름 찾기'; find.autocomplete = 'off';
  find.setAttribute('aria-label', '노트 이름 찾기'); find.setAttribute('enterkeyhint', 'done'); find.dataset.enterField = 'off';
  const rows = make('div', 'ed-notelink-rows'); rows.setAttribute('role', 'listbox'); rows.setAttribute('aria-label', '연결할 노트');
  box.append(rows);
  bar.append(box);
  // picking: [넣기 ▾]로 연 목록(찾기 칸이 글자를 받는다). 아니면 글 속 '[[찾는말'이 목록을 연다.
  let picking = false, items = [], active = 0, dismissed = null, at = null, gone = false, waiting = null, failed = false;
  // 커서 앞 '[[찾는말' → {from, to, query} (코드 블록·고른 범위에서는 없음). 자판이 닫는 괄호를 미리 넣어 '[[|]]'이면 그 ']]' 둘까지 바꿀 자리다(하나뿐인 ']'는 원래 있던 글자).
  const typing = st => {
    const sel = st.selection;
    if (!sel.empty) return null;
    const $f = sel.$from, p = $f.parent;
    if (!p.isTextblock || p.type === N.code_block) return null;
    const hit = linkTyping(p.textBetween(0, $f.parentOffset, null, '￼'));
    if (!hit) return null;
    const after = /^[\]］]{2}/.exec(p.textBetween($f.parentOffset, p.content.size, null, '￼'));
    return {from: $f.pos - hit.length, to: $f.pos, end: $f.pos + (after ? after[0].length : 0), query: hit.query};
  };
  // 읽는 중이면 기다렸다가 다시 그린다. true = 목록이 있다.
  function ready() {
    if (failed) return false;
    const p = noteLinks.ready?.();
    if (!p) return true;
    if (p !== waiting) {
      waiting = p;
      p.then(() => {}, () => { failed = true; }).then(() => { waiting = null; if (!gone && !box.hidden) paint(); });
    }
    return false;
  }
  const place = () => { if (!box.hidden) placeAtCaret(box, view.coordsAtPos(at ? at.to : view.state.selection.to)); };
  function paint() {
    if (gone) return;
    const now = picking ? null : typing(view.state);
    if (!picking && (!now || (dismissed && dismissed.from === now.from))) { if (!now) dismissed = null; close(false); return; }
    at = now;
    const have = ready(), list = have ? pickNotes(noteLinks.notes(), picking ? find.value : now.query, {self: noteLinks.self(), hidden: noteLinks.hidden, titleOf: noteLinks.titleOf}) : [];
    const same = items.length === list.length && items.every((it, i) => it.id === list[i].id);
    items = list; if (!same) active = 0;
    if (!have) rows.innerHTML = failed ? failHtml({text: '노트를 불러오지 못했어요', retry: 'data-ed-notelink-retry'}) : waitInlineHtml();
    else rows.replaceChildren(...(list.length ? list.map((it, i) => {
      const b = make('button', i === active ? 'ed-slash-opt is-active' : 'ed-slash-opt', it.title);
      b.type = 'button'; b.dataset.edNoteLink = it.id; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === active));
      return b;
    }) : [make('p', 'ed-notelink-none', '맞는 노트가 없어요')]));
    const was = box.hidden; box.hidden = false;
    place();
    rows.querySelector('.is-active')?.scrollIntoView?.({block: 'nearest'});
    if (was) changed();
  }
  function close(remember) {
    if (remember && at) dismissed = {from: at.from};
    if (box.hidden) return false;
    box.hidden = true; picking = false; find.remove(); at = null; items = []; active = 0; failed = false;
    changed();
    return true;
  }
  function pick() {
    close(true);
    picking = true; find.value = ''; box.prepend(find);
    paint();
    find.focus({preventScroll: true});
  }
  function put(it, now, asPick) {
    const href = noteLinkHref(it.id, noteLinks.base());
    if (!href) return;
    const st = view.state, link = schema.text(it.title, [M.link.create({href})]), $to = st.selection.$to;
    if (asPick && (!$to.parent.inlineContent || $to.parent.type === N.code_block)) { insertBlock(N.paragraph.create(null, link)); view.focus(); return; }
    const from = asPick ? $to.pos : now.from, tr = st.tr.replaceWith(from, asPick ? $to.pos : now.end, [link, schema.text(' ')]);
    tr.setSelection(pm.TextSelection.create(tr.doc, from + it.title.length + 1)).removeStoredMark(M.link);
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }
  // 한글·폰 자판의 조합 중에 고르면 조합을 끝낸 뒤(글자는 남는다) 바꾼다 — 조합 중에 글을 바꾸면 자판이 친 글자를 되살린다.
  function choose(id) {
    const it = items.find(x => x.id === id), asPick = picking;
    if (!it) { close(false); return; }
    if (view.composing) view.dom.blur();
    let tries = 0;
    const go = () => {
      if (gone) return;
      if (view.composing && ++tries <= 20) { setTimeout(go, 25); return; }
      const now = asPick ? null : typing(view.state);
      close(false);
      if (asPick || now) put(it, now, asPick);
    };
    go();
  }
  const step = d => { if (items.length) { active = (active + d + items.length) % items.length; paint(); } };
  box.addEventListener('mousedown', e => { if (e.target !== find) e.preventDefault(); });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-ed-notelink-retry]')) { failed = false; paint(); return; }
    const b = e.target.closest('[data-ed-note-link]'); if (b) choose(b.dataset.edNoteLink);
  });
  find.addEventListener('input', () => { active = 0; paint(); });
  find.addEventListener('keydown', e => {
    if (e.isComposing && e.key !== 'Escape') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (items[active]) choose(items[active].id); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); view.focus(); }
  });
  const outside = e => { if (picking && !box.contains(e.target)) close(false); };
  document.addEventListener('pointerdown', outside, true);
  const unfollow = followView(e => { if (!box.hidden && !(e?.target instanceof Node && box.contains(e.target))) place(); });
  // 조합 중(한글 '[[임금'·폰 자판)에는 편집기가 키를 넘기지 않아 Enter가 줄바꿈이 된다: 목록이 열려 있으면 여기서 먼저 받는다('/' 목록과 같음).
  const composeKey = e => {
    if (box.hidden || picking || !(view.composing || e.isComposing)) return;
    const name = ['ArrowDown', 'ArrowUp', 'Enter', 'NumpadEnter', 'Escape', 'Tab'].find(n => e.key === n || e.code === n);
    if (!name || (!items.length && name !== 'Escape')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (name === 'ArrowDown' || name === 'ArrowUp') step(name === 'ArrowDown' ? 1 : -1);
    else if (name === 'Escape') close(true);
    else choose(items[active].id);
  };
  view.dom.addEventListener('keydown', composeKey, true);
  function handleKey(v, e) {
    if (box.hidden || picking || v.composing) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { step(e.key === 'ArrowDown' ? 1 : -1); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { const it = items[active]; if (it) { choose(it.id); return true; } close(true); return false; }
    if (e.key === 'Escape') { close(true); return true; }
    return false;
  }
  return {update: () => { if (!picking) paint(); }, handleKey, pick, close: () => close(!picking), isOpen: () => !box.hidden,
    destroy() { gone = true; unfollow(); view.dom.removeEventListener('keydown', composeKey, true); document.removeEventListener('pointerdown', outside, true); box.remove(); }};
}
