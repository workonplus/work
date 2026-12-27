// NRC1 노트 읽기 화면 체크: 읽는 화면에서 체크 줄의 네모를 바로 눌러 체크·해제한다(계산은 note-check-model.mjs, 기준표 standard-interactions.md NRC1).
// 노트 화면(basket-notes.js)의 주인 읽기 화면만 이 부품을 붙인다 — 업무 자료 오른쪽 칸·공유 페이지·내보내기·업데이트 등 다른 읽기 화면은 붙이지 않아 지금처럼 보기만 한다.
//   서식 노트·그림이 있는 마크다운 노트: 체크 줄(li)마다 네모 자리에 role=checkbox 칸(.ed-check-btn, 자리만 차지하는 겹침 — 글 모양은 그대로)을 둔다.
//   마크다운 노트: 그려진 체크 칸(input.md-task)을 누를 수 있게 켠다.
//   누르는 자리: 네모(폰·좁은 화면은 네모에서 왼쪽으로 44px, 위아래 44px — 글이 시작하는 곳은 넘지 않는다). 글·링크를 눌러서는 체크되지 않는다. 키보드 Space·Enter.
//   저장: 누르면 화면이 먼저 바뀌고, 줄을 세워 한 번에 하나씩 저장한다(같은 줄을 여러 번 누르면 마지막 값). 저장 길은 노트의 기존 길 —
//     서식 노트는 saveNoteDoc(읽은 판일 때만), 마크다운 노트는 saveNoteCheckLetters(그 줄의 `[ ]`↔`[x]` 한 글자만 바꾼 글, 읽은 판일 때만, 서식 노트로 바꾸지 않음).
//     실패하면 네모를 되돌리고 알린다. 그사이 다른 곳에서 바뀐 노트는 덮지 않고 최신을 다시 읽는다.
//   구글 할 일에 이은 체크 줄: 편집기와 같은 길(provider.toggle) — 구글에 먼저 보내고, 되면 노트에도 저장한다. 안 되면 네모를 되돌린다.
import {cleanDoc} from './ed-schema.mjs';
import {prepareSave} from './ed-window-model.mjs';
import {hasBody} from './note-bodies.mjs';
import {docChecks, setDocChecks, setMdChecks, pickBox, createCheckQueue} from './note-check-model.mjs';

const BTN = 'ed-check-btn', DOC_LI = 'ul.ed-ul-check > li', MD_BOX = 'input.md-task';
const REACH = 44, LETTERS_LIMIT = 100000;
const isMd = mode => mode === 'md-view';
// 넣은 기록 칸(.ed-embed) 안의 체크 줄은 다른 기록의 것이다: 이 노트의 줄로 세지도, 누르게 하지도 않는다(칸은 노트를 그린 뒤 늦게 채워져, 세면 줄 차례가 밀린다).
const EMBED = '.ed-embed';
const itemsOf = (text, mode) => [...text.querySelectorAll(isMd(mode) ? MD_BOX : DOC_LI)].filter(el => !el.closest(EMBED));
const boxesOf = (text, mode) => isMd(mode) ? itemsOf(text, mode) : itemsOf(text, mode).map(li => li.querySelector(`:scope > .${BTN}`));
const stateOf = (el, mode) => isMd(mode) ? !!el.checked : el.parentElement?.getAttribute('data-checked') === 'true';
function paintBox(el, mode, on) {
  if (!el) return;
  if (isMd(mode)) { el.checked = !!on; return; }
  const li = el.parentElement;
  li.classList.toggle('ed-done', !!on);
  if (on) li.setAttribute('data-checked', 'true'); else li.removeAttribute('data-checked');
  el.setAttribute('aria-checked', String(!!on));
}
const lineName = text => `체크: ${[...String(text || '').replace(/\s+/g, ' ').trim()].slice(0, 60).join('') || '빈 줄'}`;
function mdLineText(input) {
  let out = '';
  for (let n = input.nextSibling; n; n = n.nextSibling) { if (n.nodeType === 1 && /^(UL|OL)$/.test(n.nodeName)) break; out += n.textContent || ''; }
  return out;
}
// 누른 점이 그 칸의 글자 위인가(칸 바로 아래 글자 조각만 본다 — 안쪽 블록은 그 블록이 target이 된다).
function overOwnText(target, x, y) {
  const range = document.createRange();
  for (const n of target.childNodes) {
    if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return false;
}
const wideReach = () => (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 760 ? REACH : 0);

// getNote(id) → 지금 화면이 가진 그 노트 줄, apply(id, saved) → 저장한 답을 화면 자료에 넣기, usable(id) → 지금 이 노트 읽기 화면에서 눌러도 되는가,
// say(글) · toast(글) → 알림, reload() → 노트 최신화, saveDoc · saveLetters → 저장 길(basket-data.js).
export function createReadChecks({rt, getNote, apply, usable, say, toast, reload, saveDoc, saveLetters}) {
  const mounts = new WeakMap(), lines = new Map(), gtaskChain = new Map();
  let live = null; // 지금 붙어 있는 읽기 칸 {text, id, mode, read, tasks}

  const bodyKey = note => `${note?.raw_text ?? ''}\u0000${JSON.stringify(note?.doc ?? null)}`;
  const changed = () => Object.assign(new Error('노트가 그사이 바뀌었어요. 최신 내용을 다시 불러왔어요.'), {code: 'note_changed'});
  // 저장된 글의 체크 상태(구글 할 일에 이은 줄은 구글 쪽이 기준이라 null).
  function truth(note, mode, read) {
    if (isMd(mode) || mode === 'md-ed') return (read(note.raw_text) || []).map(x => x.checked);
    return docChecks(cleanDoc(note.doc)).map(x => (x.gtask ? null : x.checked));
  }
  function syncBoxes(id, skip = new Set()) {
    if (!live || live.id !== id || !live.text.isConnected) return;
    const note = getNote(id); if (!note || !hasBody(note)) return;
    const want = truth(note, live.mode, live.read), boxes = boxesOf(live.text, live.mode);
    if (want.length !== boxes.length) return;
    boxes.forEach((el, n) => { if (el && want[n] !== null && !skip.has(n) && stateOf(el, live.mode) !== want[n]) paintBox(el, live.mode, want[n]); });
  }
  function lineFor(id, mode, read) {
    let line = lines.get(id);
    if (line) return line;
    line = {seen: null, pending: new Set(), queue: null};
    line.queue = createCheckQueue({
      async save(wants) {
        const note = getNote(id);
        if (!note || !hasBody(note) || bodyKey(note) !== line.seen) throw changed();
        let saved;
        if (mode === 'doc') {
          const next = setDocChecks(cleanDoc(note.doc), wants), prep = next ? prepareSave({value: next, limit: LETTERS_LIMIT}) : null;
          if (!prep) throw changed();
          if (!prep.ok) throw new Error(prep.message);
          saved = await saveDoc(id, {title: note.title, raw_text: prep.text, doc: prep.value, version: note.updated_at}, rt);
        } else {
          const next = setMdChecks(note.raw_text, read(note.raw_text) || [], wants, read);
          if (next === null) throw changed();
          saved = await saveLetters(id, {raw_text: next, version: note.updated_at}, rt);
        }
        line.seen = bodyKey(saved);
        if (live && live.id === id) live.seen = line.seen;
        for (const n of wants.keys()) line.pending.delete(n);
        apply(id, saved);
        syncBoxes(id, line.pending);
      },
      onFail(error) {
        line.pending.clear(); lines.delete(id);
        const here = !!live && live.id === id && usable(id);
        if (error?.code === 'note_changed') { toast('노트가 그사이 바뀌었어요. 최신 내용을 다시 불러왔어요.'); if (here) reload(); return; }
        syncBoxes(id);
        const message = '체크를 저장하지 못해 되돌렸어요. 다시 눌러 주세요.';
        if (here) say(message); toast(message);
      },
    });
    lines.set(id, line);
    return line;
  }
  function push(m, n, want) {
    const line = lineFor(m.id, m.mode, m.read);
    if (!line.queue.going()) line.seen = m.seen;
    line.pending.add(n);
    void line.queue.push(n, want).then(() => { if (!line.queue.going() && lines.get(m.id) === line) lines.delete(m.id); });
  }
  function press(m, n, el, want) {
    if (!usable(m.id)) { paintBox(el, m.mode, !want); say('지금은 체크를 바꿀 수 없어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    paintBox(el, m.mode, want); say('');
    const gid = m.mode === 'doc' ? m.gtasks[n] : null;
    if (!gid || !m.tasks) { push(m, n, want); return; }
    // 구글 할 일에 이은 줄: 편집기(ed-gtasks.js changed)와 같은 길 — 구글에 보내고, 실패하면 체크를 되돌린다.
    const before = gtaskChain.get(gid) || Promise.resolve();
    const now = before.then(() => m.tasks.toggle(gid, want)).then(() => { if (usable(m.id)) push(m, n, want); }, () => { // 그사이 수정 화면이 열렸으면 노트 저장은 하지 않는다(구글 쪽이 기준 — 편집기가 구글 상태를 받아들인다)
      const box = live === m ? boxesOf(m.text, m.mode)[n] : null;
      if (box && stateOf(box, m.mode) === want) paintBox(box, m.mode, !want);
      const message = '구글 할 일에 반영하지 못해 체크를 되돌렸어요. 연결을 확인해 주세요.';
      say(message); toast(message);
    }).finally(() => { if (gtaskChain.get(gid) === now) gtaskChain.delete(gid); });
    gtaskChain.set(gid, now);
  }
  function onClick(e) {
    const m = mounts.get(e.currentTarget); if (!m || live !== m) return;
    // 손가락 누름은 브라우저가 가까운 누를 수 있는 칸(네모)으로 끌어다 주기도 한다(글 첫 글자를 눌러도 네모가 눌린 것으로 온다).
    // 그래서 손가락은 처음 닿은 점(pointerdown의 좌표 — 대상은 이미 끌려가 있어 그 점의 칸을 다시 찾는다)으로 판단한다 — 닿은 곳이 글이면 체크하지 않고, 브라우저가 이미 바꾼 체크 칸도 되돌린다.
    const down = m.down && m.down.touch && e.detail > 0 && e.timeStamp - m.down.at < 1500 ? m.down : null;
    const t = down ? document.elementFromPoint(down.x, down.y) : e.target instanceof Element ? e.target : null; if (!t || !m.text.contains(t)) { if (down && e.target instanceof Element && e.target.closest(MD_BOX)) e.preventDefault(); return; }
    const x = down ? down.x : e.clientX, y = down ? down.y : e.clientY;
    const boxes = boxesOf(m.text, m.mode), hit = e.target instanceof Element ? e.target.closest(`.${BTN},${MD_BOX}`) : null;
    const flipped = !!hit && isMd(m.mode) && boxes.includes(hit); // 켜 둔 체크 칸은 브라우저가 이미 바꿨다
    const own = t.closest(`.${BTN},${MD_BOX}`);
    let n = own ? boxes.indexOf(own) : -1;
    if (n < 0) n = pickNear(m, t, x, y, boxes, !!own);
    if (n < 0 || (flipped && boxes[n] !== hit)) { if (flipped) e.preventDefault(); if (n < 0) return; } // 닿은 곳이 그 칸이 아니면 브라우저가 바꾼 것을 무른다
    const el = boxes[n]; if (!el) return;
    e.stopPropagation();
    const native = flipped && el === hit;
    const want = native ? stateOf(el, m.mode) : !stateOf(el, m.mode);
    if (!native) e.preventDefault();
    press(m, n, el, want);
  }
  // 네모 둘레(폰 44px): 글·링크·단추·사진 위가 아니고, 글자를 고르던 중이 아닐 때만. 못 찾으면 -1.
  function pickNear(m, t, x, y, boxes, own) {
    if (own || t.closest(EMBED) || t.closest('a,button,input,textarea,select,summary,label,figure,table,pre,[role="button"]')) return -1;
    if (t !== m.text && !t.matches('li,ul,ol,.ed-doc')) return -1;
    const sel = window.getSelection?.(); if (sel && !sel.isCollapsed) return -1;
    if (overOwnText(t, x, y)) return -1;
    return pickBox({x, y}, boxes.map(el => el?.getBoundingClientRect() || null), wideReach());
  }
  const onDown = e => { const m = mounts.get(e.currentTarget); if (m && e.target instanceof Element) m.down = {touch: e.pointerType === 'touch', x: e.clientX, y: e.clientY, at: e.timeStamp}; };
  function onKey(e) {
    const m = mounts.get(e.currentTarget); if (!m || live !== m || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target instanceof Element ? e.target.closest(`.${BTN},${MD_BOX}`) : null; if (!el) return;
    const md = isMd(m.mode);
    if (!(e.key === 'Enter' || (!md && (e.key === ' ' || e.key === 'Spacebar')))) return; // 체크 칸의 Space는 브라우저가 바꾸고 click이 온다
    const n = boxesOf(m.text, m.mode).indexOf(el); if (n < 0) return;
    e.preventDefault(); e.stopPropagation();
    press(m, n, el, !stateOf(el, m.mode));
  }
  // 두 번 누르기가 다른 동작(글자 고르기 등)으로 번지지 않게 네모 위에서만 막는다.
  const onDouble = e => { if (e.target instanceof Element && e.target.closest(`.${BTN},${MD_BOX}`)) { e.preventDefault(); e.stopPropagation(); } };

  return {
    // 읽기 칸을 다시 그리기 전에 부른다: 앞 노트의 연결을 끊는다(칸의 듣기는 그대로 두고 상태만 비운다).
    clear(text) { if (live && live.text === text) live = null; mounts.delete(text); },
    // mode: 'doc'(서식 노트) · 'md-view'(마크다운 노트) · 'md-ed'(그림이 있는 마크다운 노트 — 서식 모양으로 그린 것). read(글) → 체크 줄(마크다운만).
    // 그려진 네모 수와 글의 체크 줄 수가 다르면 붙이지 않는다(지금처럼 보기만). 붙였으면 true.
    mount(text, note, mode, {read = null, tasks = null} = {}) {
      this.clear(text);
      if (!note || !hasBody(note)) return false;
      const md = isMd(mode);
      let checks;
      if (mode === 'doc') checks = docChecks(cleanDoc(note.doc));
      else { if (typeof read !== 'function') return false; const got = read(note.raw_text); if (!Array.isArray(got)) return false; checks = got.map(x => ({checked: x.checked, gtask: null})); }
      const items = itemsOf(text, mode);
      if (!checks.length || items.length !== checks.length) return false;
      if (md) {
        // 다시 읽어 그 줄만 바뀌는지까지 미리 확인되는 글만 켠다(줄을 못 찾는 모양이면 그대로 보기만).
        for (const input of items) { input.removeAttribute('disabled'); input.disabled = false; input.setAttribute('aria-label', lineName(mdLineText(input))); }
      } else {
        for (const li of items) {
          if (li.querySelector(`:scope > .${BTN}`)) continue;
          const b = document.createElement('span');
          b.className = BTN; b.tabIndex = 0; b.setAttribute('role', 'checkbox');
          b.setAttribute('aria-checked', String(li.getAttribute('data-checked') === 'true'));
          b.setAttribute('aria-label', lineName(li.firstElementChild?.textContent));
          // 그 줄 글 바로 뒤(안쪽 목록 앞)에 둔다 — Tab·화면 읽기 차례가 글 차례와 같고, 첫 칸에 붙는 '구글' 표시·줄 모양 규칙은 그대로. 자리는 CSS가 네모 위에 겹친다.
          if (li.firstElementChild) li.firstElementChild.after(b); else li.append(b);
        }
      }
      text.classList.add('note-read-checks');
      if (!text.dataset.readChecks) {
        text.dataset.readChecks = '1';
        text.addEventListener('pointerdown', onDown); text.addEventListener('click', onClick); text.addEventListener('keydown', onKey); text.addEventListener('dblclick', onDouble);
      }
      const m = {text, id: note.id, mode, read, tasks, seen: bodyKey(note), gtasks: checks.map(x => x.gtask)};
      mounts.set(text, m); live = m;
      const line = lines.get(note.id);
      if (line?.queue.going()) void line.queue.settled().then(() => { if (live === m) syncBoxes(m.id); }); // 저장 중에 다시 그려졌으면 저장이 끝난 뒤 네모를 저장된 값으로 맞춘다
      return true;
    },
    going: id => !!lines.get(id)?.queue.going() || false,
    settled: id => lines.get(id)?.queue.settled() || Promise.resolve(),
  };
}
