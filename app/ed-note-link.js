// S69-98 NOTE-에버노트 ⑧ 노트 연결 [[ ]]: 노트 편집기에서 '[[' 를 치면 그 자리 아래에 노트 고르기 목록이 뜬다('[[' 뒤 글자로 제목을 거름).
// ↑↓로 고르고 Enter·Tab(또는 누르기) = '[[찾는말'이 그 노트 제목 링크로 바뀐다(주소는 note-link-model.mjs noteLinkHref — 보통 링크 하나, 새 칸 없음).
// Esc = 목록만 닫고 친 글자는 그대로. 여는 곳이 noteLinks를 줄 때만(노트) 붙는다. 목록 모양은 '/' 목록(ed-blocks.js)과 같은 .ed-menu.ed-pop.ed-slash.
// 요청 4981 기호 없이: [넣기 ▾] › [노트 연결](pick) = 같은 목록이 맨 위 찾기 칸과 함께 커서 자리에 뜬다. 고르면 커서 자리에 같은 링크가 들어간다.
import {linkTyping, pickNotes, noteLinkHref} from './note-link-model.mjs';
import {pickTarget, embedPlace, recLinkHref, PICK_CHIPS, dayText} from './embed-model.mjs';
import {kindTagHtml} from './link-kinds.mjs';
import {placeAtCaret, followView} from './caret-pop.js';
import {waitInlineHtml, failHtml} from './wait-state.js';

const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };

// 기록 넣기 07(요청 요청 4980, docs/design/note-record-embed.md 5절): 여는 곳이 noteLinks.embeds.pick을 주면 같은 목록이 '기록 넣기' 목록이 된다 —
// 종류 칩(전체·노트·조직 기록·사업 보고·저장한 글), 줄마다 꼬리표·이름·날짜, 찾는 말이 있으면 맨 아래 [새 노트 ‘찾는 말’ 만들어 넣기].
// 노트는 화면이 가진 목록, 기록은 embeds.pick(찾는 말, 종류)(서버 app_embed_pick — 입력 250ms 뒤 한 번). 고르면 빈 줄·도구 줄에서는 칸(record_embed),
// 글 중간 '[['와 표 칸·목록·인용 안에서는 이름 링크(embed-model.mjs embedPlace). 사업 보고의 거울 노트·직접 쓴 글 줄은 같은 기록으로 맞춘다(pickTarget).
/** noteLinks: {notes() → 노트 목록, self() → 지금 노트 id, hidden(note), titleOf(note), base() → 앱 주소, ready?() → 아직 읽는 중이면 약속(아니면 null),
 *   embeds?: {pick(q, kind) → 기록 줄 약속, create?(title) → 새 노트 {id, title} | null, inserted?({kind, id})}} */
export function mountNoteLink({pm, view, schema, bar, noteLinks, insertBlock, changed = () => {}}) {
  const N = schema.nodes, M = schema.marks;
  const E = noteLinks.embeds?.pick ? noteLinks.embeds : null;
  const box = make('div', 'ed-menu ed-pop ed-slash ed-notelink'); box.hidden = true; box.setAttribute('role', 'group'); box.setAttribute('aria-label', E ? '기록 넣기' : '노트 연결');
  const find = make('input', 'ed-notelink-find'); find.type = 'search'; find.placeholder = E ? '넣을 기록 찾기' : '노트 이름 찾기'; find.autocomplete = 'off';
  find.setAttribute('aria-label', E ? '넣을 기록 찾기' : '노트 이름 찾기'); find.setAttribute('enterkeyhint', 'done'); find.dataset.enterField = 'off';
  const rows = make('div', 'ed-notelink-rows'); rows.setAttribute('role', 'listbox'); rows.setAttribute('aria-label', E ? '넣을 기록' : '연결할 노트');
  // 종류 칩과 PC 도움말(기록 넣기일 때만). 칩은 누르는 것(글자 초점은 그대로) — ↑↓·Enter·Esc는 줄에만 먹는다.
  const chips = make('div', 'ed-notelink-chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', '종류');
  const help = make('p', 'ed-notelink-help', '↑↓ 이동 · Enter 넣기 · Esc 닫기');
  if (E) box.append(chips);
  box.append(rows);
  if (E) box.append(help);
  // 기록 줄(서버): 물음(찾는 말·종류)마다 한 번. rec = {key, rows|null, failed}. 입력이 이어지면 250ms 뒤에 한 번만 묻는다.
  let chip = '', rec = {key: null, rows: null, failed: false}, recTimer = null, recRun = 0;
  const recKey = q => `${chip}|${String(q || '').replace(/\s+/g, '').toLowerCase()}`;
  function askRecords(q, soon) {
    const key = recKey(q);
    if (!E || chip === 'note' || rec.key === key) return;
    rec = {key, rows: null, failed: false};
    clearTimeout(recTimer);
    const mine = ++recRun;
    const go = () => E.pick(q, chip).then(got => { if (!gone && mine === recRun) { rec = {key, rows: Array.isArray(got) ? got : [], failed: false}; if (!box.hidden) paint(); } },
      () => { if (!gone && mine === recRun) { rec = {key, rows: null, failed: true}; if (!box.hidden) paint(); } });
    if (soon) void go(); else recTimer = setTimeout(go, 250);
  }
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
    const q = picking ? find.value : now.query;
    // 기록 넣기: 사업 보고의 거울 노트는 사업 보고 쪽에만 나온다(같은 기록이 두 번 보이지 않게).
    const noteHidden = E ? n => noteLinks.hidden(n) || (n.record_kind === 'report' && !!n.record_ref) : noteLinks.hidden;
    const have = ready(), held = have ? noteLinks.notes() : [];
    const noteRows = have && (!E || chip === '' || chip === 'note') ? pickNotes(held, q, {self: noteLinks.self(), hidden: noteHidden, titleOf: noteLinks.titleOf})
      .map(it => ({...it, kind: 'note', key: `note.${it.id}`, at: E ? held.find(n => n.id === it.id)?.updated_at || '' : ''})) : [];
    let list = noteRows, recWait = false, recFail = false;
    if (E && have && chip !== 'note') {
      const first = rec.key === null; askRecords(q, first || !picking && !String(q).length);
      if (rec.key === recKey(q) && rec.rows) {
        const heldIds = new Set(held.map(n => String(n.id).toLowerCase()));
        // 직접 쓴 글 줄: 화면이 가진 노트와 같은 기록이면 노트 쪽 줄만 보인다.
        list = [...noteRows, ...rec.rows.filter(r => r?.type && r.ref && !(r.note_id && heldIds.has(String(r.note_id).toLowerCase())))
          .map(r => ({kind: r.type, id: r.ref, key: `${r.type}.${r.ref}`, title: String(r.title || '제목 없음'), at: r.at || '', note_id: r.note_id || null}))];
      } else if (rec.failed) recFail = true; else recWait = true;
    }
    if (E?.create && have && String(q).trim()) list = [...list, {key: 'new', kind: 'new', id: 'new', title: String(q).trim()}];
    const same = items.length === list.length && items.every((it, i) => it.key === list[i].key);
    items = list; if (!same) active = 0;
    if (E) chips.replaceChildren(...PICK_CHIPS.map(([v, label]) => { const b = make('button', 'ds-chip ed-notelink-chip', label); b.type = 'button'; b.dataset.edEmbedChip = v; b.setAttribute('aria-pressed', String(chip === v)); return b; }));
    if (E) help.hidden = !picking || !window.matchMedia?.('(pointer:fine)').matches;
    if (!have) rows.innerHTML = failed ? failHtml({text: '노트를 불러오지 못했어요', retry: 'data-ed-notelink-retry'}) : waitInlineHtml();
    else {
      const real = list.filter(it => it.kind !== 'new');
      const out = list.map((it, i) => {
        const b = make('button', i === active ? 'ed-slash-opt is-active' : 'ed-slash-opt', E ? null : it.title);
        b.type = 'button'; b.dataset.edNoteLink = E ? it.key : it.id; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === active));
        if (E && it.kind === 'new') { b.classList.add('ed-notelink-new'); b.textContent = `새 노트 ‘${it.title}’ 만들어 넣기`; }
        else if (E) {
          b.classList.add('ed-notelink-row'); b.insertAdjacentHTML('beforeend', kindTagHtml(it.kind));
          b.append(make('span', 'ed-notelink-name', it.title));
          const day = dayText(it.at); if (day) b.append(make('small', 'ed-notelink-day', day));
        }
        return b;
      });
      const tail = [];
      if (recWait) { const w = make('div', 'ed-notelink-wait'); w.innerHTML = waitInlineHtml(); tail.push(w); }
      if (recFail) { const f = make('div', 'ed-notelink-wait'); f.innerHTML = failHtml({text: '기록을 불러오지 못했어요', retry: 'data-ed-notelink-retry'}); tail.push(f); }
      if (!real.length && !recWait && !recFail) out.unshift(make('p', 'ed-notelink-none', E ? '맞는 기록이 없어요' : '맞는 노트가 없어요'));
      rows.replaceChildren(...out.slice(0, real.length ? out.length : 1), ...tail, ...(real.length ? [] : out.slice(1)));
    }
    const was = box.hidden; box.hidden = false;
    place();
    rows.querySelector('.is-active')?.scrollIntoView?.({block: 'nearest'});
    if (was) changed();
  }
  function close(remember) {
    if (remember && at) dismissed = {from: at.from};
    if (box.hidden) return false;
    box.hidden = true; picking = false; find.remove(); at = null; items = []; active = 0; failed = false;
    chip = ''; rec = {key: null, rows: null, failed: false}; clearTimeout(recTimer); recRun++;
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
  // 기록 넣기: 고른 기록을 칸이나 이름으로 넣는다. now = '[[찾는말' 자리(도구 줄·'/'로 열었으면 null).
  function putEmbed(target, title, now, asPick) {
    const st = view.state, $f = st.selection.$from, parents = [];
    for (let d = 1; d < $f.depth; d++) parents.push($f.node(d).type.name);
    const lineOnly = !!now && now.from === $f.start() && now.end === $f.end();
    const place = N.record_embed ? embedPlace({via: asPick ? 'tool' : 'typing', parents, textblock: $f.parent.isTextblock, code: $f.parent.type === N.code_block, lineOnly}) : 'name';
    if (place === 'block') {
      // 칸은 지금 줄 아래에(빈 줄이면 그 줄이 칸). 글 줄을 가르지 않게 커서를 줄 끝으로 옮긴 뒤 넣는다.
      const tr = st.tr;
      if (now) tr.delete(now.from, now.end);
      const $at = tr.doc.resolve(tr.mapping.map($f.pos));
      if ($at.parent.isTextblock) tr.setSelection(pm.TextSelection.create(tr.doc, $at.end()));
      view.dispatch(tr);
      insertBlock(N.record_embed.create({kind: target.kind, id: target.id}));
    } else {
      const href = target.kind === 'note' ? noteLinkHref(target.id, noteLinks.base()) : recLinkHref(target.kind, target.id, noteLinks.base());
      if (!href) return;
      const link = schema.text(title || '제목 없음', [M.link.create({href})]), $to = st.selection.$to;
      if (asPick && (!$to.parent.inlineContent || $to.parent.type === N.code_block)) insertBlock(N.paragraph.create(null, link));
      else {
        const from = asPick ? $to.pos : now.from, tr = st.tr.replaceWith(from, asPick ? $to.pos : now.end, [link, schema.text(' ')]);
        tr.setSelection(pm.TextSelection.create(tr.doc, from + link.nodeSize + 1)).removeStoredMark(M.link);
        view.dispatch(tr.scrollIntoView());
      }
    }
    E.inserted?.(target); // 08: 이번 편집기에서 넣기 명령으로 넣은 것(저장 뒤 연결 줄에 올린다)
    view.focus();
  }
  // 한글·폰 자판의 조합 중에 고르면 조합을 끝낸 뒤(글자는 남는다) 바꾼다 — 조합 중에 글을 바꾸면 자판이 친 글자를 되살린다.
  function choose(id) {
    const it = items.find(x => (E ? x.key : x.id) === id), asPick = picking, q = picking ? find.value : at?.query || '';
    if (!it) { close(false); return; }
    if (view.composing) view.dom.blur();
    let tries = 0;
    const go = () => {
      if (gone) return;
      if (view.composing && ++tries <= 20) { setTimeout(go, 25); return; }
      const now = asPick ? null : typing(view.state);
      close(false);
      if (!(asPick || now)) return;
      if (!E) { put(it, now, asPick); return; }
      if (it.kind === 'new') { // 새 노트를 만들어(같은 폴더, 제목 = 찾는 말) 그 노트를 넣는다. 못 만들면 아무것도 넣지 않는다(여는 곳이 알린다).
        void E.create(String(q).trim()).then(made => { if (gone || !made?.id) return; const typed = asPick ? null : typing(view.state); putEmbed({kind: 'note', id: String(made.id).toLowerCase()}, made.title || String(q).trim(), typed, asPick || !typed); }, () => {});
        return;
      }
      const target = pickTarget(it);
      if (target) putEmbed(target, it.title, now, asPick);
    };
    go();
  }
  const step = d => { if (items.length) { active = (active + d + items.length) % items.length; paint(); } };
  box.addEventListener('mousedown', e => { if (e.target !== find) e.preventDefault(); });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-ed-notelink-retry]')) { failed = false; rec = {key: null, rows: null, failed: false}; paint(); return; }
    const c = e.target.closest('[data-ed-embed-chip]'); if (c) { chip = c.dataset.edEmbedChip || ''; active = 0; paint(); if (picking) find.focus({preventScroll: true}); return; }
    const b = e.target.closest('[data-ed-note-link]'); if (b) choose(b.dataset.edNoteLink);
  });
  find.addEventListener('input', () => { active = 0; paint(); });
  find.addEventListener('keydown', e => {
    if (e.isComposing && e.key !== 'Escape') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (items[active]) choose(E ? items[active].key : items[active].id); }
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
    else choose(E ? items[active].key : items[active].id);
  };
  view.dom.addEventListener('keydown', composeKey, true);
  function handleKey(v, e) {
    if (box.hidden || picking || v.composing) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { step(e.key === 'ArrowDown' ? 1 : -1); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { const it = items[active]; if (it) { choose(E ? it.key : it.id); return true; } close(true); return false; }
    if (e.key === 'Escape') { close(true); return true; }
    return false;
  }
  return {update: () => { if (!picking) paint(); }, handleKey, pick, close: () => close(!picking), isOpen: () => !box.hidden,
    destroy() { gone = true; clearTimeout(recTimer); unfollow(); view.dom.removeEventListener('keydown', composeKey, true); document.removeEventListener('pointerdown', outside, true); box.remove(); }};
}
