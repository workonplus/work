// 하루 기록 해시태그(2026-12-25 사용자 결정): 글을 쓰다 '#'을 치면 커서 아래에 전에 쓴 태그를 작은 목록으로 보인다('#' 뒤 글자로 거름).
// 누르거나 ↑↓로 골라 Enter(Tab은 맨 위 것) = '#별'이 '#별빛 '으로 채워진다. 고르지 않고 계속 쓰면 그대로다 — 처음엔 아무 줄도 고른 상태가 아니라 Enter는 줄바꿈이다.
// Esc = 목록만 닫음. 맞는 태그가 없으면 뜨지 않는다. 편집기는 '[[' 목록과 같은 자리(ed-editor.js typed)로 이 부품을 부른다. 목록 모양·자리도 그것과 같다(caret-pop.js).
import {tagTyping, suggestTags} from './diary-tags.mjs';
import {placeAtCaret, followView} from './caret-pop.js';

/** groups() → 지금까지 쓴 태그 [{tag, key, count}] (많이 쓴 순). 아직 못 받았으면 빈 목록. */
export const tagSuggest = groups => ({view, bar, changed = () => {}}) => {
  const box = document.createElement('div');
  box.className = 'ed-menu ed-pop ed-slash ed-tagsug'; box.hidden = true; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', '전에 쓴 태그');
  bar.append(box);
  let items = [], active = -1, at = null, dismissed = null, gone = false;
  const typing = st => {
    const sel = st.selection, $f = sel.$from, p = $f.parent;
    if (!sel.empty || !p.isTextblock || p.type.name === 'code_block') return null;
    // 낱말 가운데(뒤에 글자가 이어짐)를 고칠 때는 열지 않는다.
    if (/^[\p{L}\p{N}_]/u.test(p.textBetween($f.parentOffset, p.content.size, null, '￼'))) return null;
    const hit = tagTyping(p.textBetween(0, $f.parentOffset, '\n', '\n'));
    return hit && {from: $f.pos - hit.length, to: $f.pos, query: hit.query};
  };
  const place = () => { if (!box.hidden) placeAtCaret(box, view.coordsAtPos(at ? at.to : view.state.selection.to)); };
  function paint() {
    if (gone) return;
    const now = typing(view.state);
    if (!now || dismissed === now.from || !view.hasFocus()) { if (!now) dismissed = null; close(false); return; }
    const list = suggestTags(groups(), now.query);
    if (!list.length) { close(false); return; }
    if (list.length !== items.length || list.some((g, i) => g.key !== items[i].key)) active = -1;
    at = now; items = list;
    box.replaceChildren(...list.map((g, i) => {
      const b = document.createElement('div');
      b.className = i === active ? 'ed-slash-opt is-active' : 'ed-slash-opt'; b.dataset.edTag = g.key; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === active));
      const name = document.createElement('span'); name.className = 'ed-slash-name'; name.textContent = '#' + g.tag; b.append(name);
      return b;
    }));
    const was = box.hidden; box.hidden = false; place();
    if (was) changed();
  }
  function close(remember) {
    if (remember && at) dismissed = at.from;
    if (box.hidden) return false;
    box.hidden = true; at = null; items = []; active = -1; changed();
    return true;
  }
  // 한글·폰 자판의 조합 중에 고르면 조합을 끝낸 뒤(글자는 남는다) 채운다 — 조합 중에 글을 바꾸면 자판이 친 글자를 되살린다('[[' 목록과 같은 방법).
  function choose(item) {
    if (!item) return;
    if (view.composing) view.dom.blur();
    let tries = 0;
    const go = () => {
      if (gone) return;
      if (view.composing && ++tries <= 20) { setTimeout(go, 25); return; }
      const now = typing(view.state);
      close(false);
      if (!now) return;
      view.focus();
      view.dispatch(view.state.tr.insertText(`#${item.tag} `, now.from, now.to).scrollIntoView());
    };
    go();
  }
  const step = d => { active = active < 0 ? (d > 0 ? 0 : items.length - 1) : (active + d + items.length) % items.length; paint(); };
  // 목록이 열려 있을 때 먹은 글쇠면 true. 고른 줄이 없으면 Enter는 넘긴다(줄바꿈).
  function key(name) {
    if (name === 'ArrowDown' || name === 'ArrowUp') { step(name === 'ArrowDown' ? 1 : -1); return true; }
    if (name === 'Escape') { close(true); return true; }
    if (name === 'Tab') { choose(items[Math.max(0, active)]); return true; }
    if ((name === 'Enter' || name === 'NumpadEnter') && active >= 0) { choose(items[active]); return true; }
    return false;
  }
  box.addEventListener('mousedown', e => e.preventDefault()); // 글 칸 초점·자판 그대로
  box.addEventListener('click', e => { const b = e.target.closest('[data-ed-tag]'); if (b) choose(items.find(g => g.key === b.dataset.edTag)); });
  const onBlur = () => setTimeout(() => { if (!gone && !box.hidden && !view.hasFocus() && !view.composing) close(false); }, 150);
  view.dom.addEventListener('blur', onBlur);
  const unfollow = followView(e => { if (!box.hidden && !(e?.target instanceof Node && box.contains(e.target))) place(); });
  // 조합 중에는 편집기가 글쇠를 넘기지 않으므로 목록이 열려 있으면 여기서 먼저 받는다.
  const composeKey = e => {
    if (box.hidden || !(view.composing || e.isComposing)) return;
    const name = ['ArrowDown', 'ArrowUp', 'Enter', 'NumpadEnter', 'Escape', 'Tab'].find(n => e.key === n || e.code === n);
    if (name && key(name)) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  view.dom.addEventListener('keydown', composeKey, true);
  return {
    update: paint, handleKey: (v, e) => !box.hidden && !v.composing && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && key(e.key),
    pick() {}, close: () => close(true), isOpen: () => !box.hidden,
    destroy() { gone = true; unfollow(); view.dom.removeEventListener('blur', onBlur); view.dom.removeEventListener('keydown', composeKey, true); box.remove(); },
  };
};
