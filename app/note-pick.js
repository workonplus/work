// FORGET-노트고르기(요청함 11/09 13:34, 시안 docs/design/mockups/forget-note-pick.html, 사용자 13:37·13:38 결정): 잊지 말기 [노트] 창 제목 줄 앞
// [새 노트 ▾] 단추와 그 아래 작은 고르기 창. 이 파일이 그 단추·작은 창·흐린 마지막 두 줄의 유일한 renderer다.
// - 작은 창: '＋ 새 노트로'(가족 줄은 그 위 '잊지 말기 노트에 더하기') · 노트 이름 찾기 · 최근 노트 · 폴더별 노트.
//   줄은 노트 보드 노트 고르기와 같은 부품(noteTreeRowHtml, 폴더 나무 note-tree.mjs treeRows, 모양은 [파일]·노트 나무 공용 줄 folder-tree.css .ft-*)이다.
// - 노트 목록은 노트 화면과 같은 한 벌(basket-data.js readNoteList)이다: 가진 것을 바로 보이고 뒤에서 바뀐 줄만 맞춘다. '최근 노트'는 서버의 고친 때 순(기기 저장 없음).
// - 가족 줄(family)은 AI가 읽지 않는 노트(ai_export_allowed=false)만 보인다. 저장 함수(note-append.js appendToNote)도 다시 확인한다.
// - 자리는 공용 placeAnchored·followAnchor(단추 바로 아래, 모자라면 위). 닫기: Esc·바깥 누르기·고르기·폰 뒤로가기(라우터 한 겹).
import {iconNode} from './tree-icons.js';
import {noteLineTitle, OUTSIDE, OUTSIDE_NAME} from './note-tree.mjs';
import {noteTreeRowHtml} from './note-tree-row.js';
import {placeAnchored, followAnchor, clearAnchored, bottomInset} from './anchored-popup.js';
import {emptyHtml, waitInlineHtml, failHtml} from './wait-state.js';
import {readNoteFolders} from './note-folders-data.js';
import {readNoteList, readNoteTexts} from './basket-data.js';
import {addTitleText} from './note-title-text.js';
import {pickSections, tailLines, folderNameOf} from './note-pick.mjs';
import {isTopNote, addPlaceWords, addedWords} from './family-note-send.mjs';
import {shortFolder} from './note-window.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;
export const LIST_PICK = '잊지 말기 노트에 더하기';

import * as lock from './feature-lock.js';
const PICK_MAX = 1000;
// 고르기 창에 보일 노트(고친 때 최근 순). 노트 목록 한 벌(readNoteList)의 가벼운 줄을 쓰고, 줄 제목에 글이 필요한 줄만 글을 붙인다(나가는 데이터 05).
// 가족 줄은 AI가 읽지 않는 노트만. onFresh: 가진 목록을 먼저 보인 뒤, 다른 기기에서 바뀐 것이 있을 때만 새 줄로 부른다.
export async function readPickNotes(rt, {family = false, onFresh = null} = {}) {
  if (!rt.context?.read?.()?.workspace?.id) return [];
  // SEC-기능PIN잠금 노트 폴더(S67-14): 잠겨 가려진 폴더의 노트는 고르기 창에 두지 않는다(넣을 곳으로 고르려면 노트 화면에서 PIN으로 연 뒤).
  const pick = async list => { await lock.ready(); return addTitleText((family ? list.filter(n => n.ai_export_allowed === false) : list).slice(0, PICK_MAX).filter(n => !lock.noteHidden(n)), {rt, list}); };
  return pick(await readNoteList(rt, {onFresh: onFresh && (list => { pick(list).then(onFresh).catch(() => {}); })}));
}
// 글 속까지 찾기: 글은 받지 않고 서버에 맞는 노트 번호만 묻는다(목록 줄에는 글이 없다). LIKE의 특수 글자는 글자 그대로, *는 아무 한 글자로.
export async function findPickNotes(rt, query, {family = false} = {}) {
  const ws = rt.context?.read?.()?.workspace?.id; if (!ws || !query) return new Set();
  const like = query.replace(/[\\%_]/g, '\\$&').replace(/\*/g, '_');
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&kind=eq.note${family ? '&ai_export_allowed=is.false' : ''}&raw_text=ilike.${enc(`*${like}*`)}&select=id&order=updated_at.desc,id.desc&limit=${PICK_MAX}`, {singleFlight: false});
  return new Set((Array.isArray(rows) ? rows : []).map(n => n.id));
}

// 작은 고르기 창 하나. current: 지금 고른 것 {kind:'new'|'list'|'note', note?}. onPick(next) — next는 같은 모양({kind:'note', note, folderName}).
let open = null;
export function openNotePick({anchor, rt = window.KPTURuntime, family = false, current = {kind: 'new'}, onPick, onClosed = null}) {
  open?.close();
  const panel = document.createElement('div');
  panel.className = 'nbb-pick note-pick'; panel.dataset.notePick = '';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', '넣을 노트 선택'); panel.tabIndex = -1;
  const top = (family ? `<button type="button" class="secondary note-pick-top" data-np-list aria-pressed="${current.kind === 'list'}">${esc(LIST_PICK)}</button>` : '')
    + `<button type="button" class="secondary note-pick-top" data-np-new aria-pressed="${current.kind === 'new'}">＋ 새 노트로</button>`;
  panel.innerHTML = `<div class="note-pick-tops">${top}</div><input type="search" class="nbb-pick-find" data-np-find placeholder="노트 이름 찾기" aria-label="노트 이름 찾기" autocomplete="off" enterkeyhint="search"><div class="nbb-pick-list" data-np-list-box role="group" aria-label="노트 목록">${waitInlineHtml()}</div>`;
  const popover = typeof panel.showPopover === 'function' && 'popover' in panel;
  if (popover) panel.setAttribute('popover', 'manual');
  // 큰 창(.modal) 안에 둔다: 창의 초점 가두기 안에서 움직이고, popover면 맨 위 겹(top layer)으로 그려진다.
  (anchor.closest('.modal') || document.body).append(panel);
  if (popover) { try { panel.showPopover(); } catch { panel.removeAttribute('popover'); } }
  const box = panel.querySelector('[data-np-list-box]'), find = panel.querySelector('[data-np-find]');
  const s = {notes: null, folders: [], q: '', hits: null, findFailed: false, open: new Set(), failed: false};
  let drawn = '', pressing = false, waitDraw = false, findTimer = 0, loadRun = 0;
  const place = () => placeAnchored(panel, anchor, {maxWidth: 300, maxHeight: 420, minHeight: 200, bottomInset: bottomInset()});
  // 같은 모양이면 다시 그리지 않고, 다시 그려도 내린 자리·초점은 그대로 둔다(뒤에서 맞춘 목록·글 속 찾기 답이 늦게 올 때).
  const draw = html => {
    if (html === drawn) return;
    const top = box.scrollTop, had = box.contains(document.activeElement) ? document.activeElement : null;
    const key = ['data-np-note', 'data-np-folder'].find(a => had?.hasAttribute(a)), at = key ? [...box.querySelectorAll(`[${key}]`)].filter(el => el.getAttribute(key) === had.getAttribute(key)).indexOf(had) : -1;
    box.innerHTML = drawn = html; box.scrollTop = top; place();
    if (key) { const same = [...box.querySelectorAll(`[${key}="${CSS.escape(had.getAttribute(key))}"]`)]; (same[at] || same[0] || panel).focus({preventScroll: true}); }
  };
  const paint = () => {
    if (s.failed) { draw(failHtml({text: '노트를 불러오지 못했어요', retry: 'data-np-retry'})); return; }
    if (!s.notes) { draw(waitInlineHtml()); return; }
    if (!s.folders.length) s.open.add(OUTSIDE);
    const {recent, tree} = pickSections({notes: s.notes, folders: s.folders, query: s.q, open: s.open, family, inText: s.hits});
    const now = current.kind === 'note' ? current.note?.id : '';
    const row = (r, tag = '') => noteTreeRowHtml(r, {folderAttr: 'np-folder', noteAttr: 'np-note', current: r.note?.id === now, tag});
    const parts = [];
    if (recent.length) parts.push(`<p class="note-pick-sec">최근 노트</p>${recent.map(r => row(r, r.path)).join('')}`);
    if (tree.length) parts.push(`${s.q || recent.length ? `<p class="note-pick-sec">${s.q ? '찾은 노트' : '폴더'}</p>` : ''}${tree.map(r => row(r)).join('')}`);
    draw(parts.join('') || (s.findFailed ? failHtml({text: '글 속까지 찾지 못했어요', retry: 'data-np-retry'}) : s.q && !s.hits ? waitInlineHtml() : emptyHtml(s.q ? '맞는 노트 없음' : '노트 없음')));
  };
  function askText() {
    const q = s.q;
    findPickNotes(rt, q, {family}).then(hits => { if (s.q === q) { s.hits = hits; s.findFailed = false; paintLate(); } }, () => { if (s.q === q) { s.findFailed = true; paintLate(); } });
  }
  // 누르는 중(손가락·마우스를 떼기 전)에 줄을 바꾸면 그 누름이 사라지므로 뗀 뒤에 그린다.
  const paintLate = () => { if (closed) return; if (pressing) waitDraw = true; else paint(); };
  const released = () => { pressing = false; if (waitDraw) setTimeout(() => { if (waitDraw && !pressing) { waitDraw = false; paintLate(); } }, 0); };
  const pickNote = id => {
    const note = s.notes?.find(n => n.id === id);
    if (note) finish({kind: 'note', note, folderName: folderNameOf(note, s.folders)});
  };
  let layer = null, stop = null, closed = false;
  const outside = e => { if (!panel.contains(e.target) && !anchor.contains(e.target)) close(); };
  function close({focus = false} = {}) {
    if (closed) return;
    closed = true; open = null;
    document.removeEventListener('pointerdown', outside, true);
    clearTimeout(findTimer); document.removeEventListener('pointerup', released, true); document.removeEventListener('pointercancel', released, true);
    stop?.(); clearAnchored(panel);
    const l = layer; layer = null; l?.close();
    if (popover) { try { panel.hidePopover(); } catch { /* 이미 닫힘 */ } }
    panel.remove();
    anchor.setAttribute('aria-expanded', 'false');
    if (focus && anchor.isConnected) anchor.focus({preventScroll: true});
    onClosed?.();
  }
  function finish(next) { close({focus: true}); onPick(next); }
  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !panel.contains(b)) return;
    e.stopPropagation();
    if (b.hasAttribute('data-np-new')) finish({kind: 'new'});
    else if (b.hasAttribute('data-np-list')) finish({kind: 'list'});
    else if (b.dataset.npFolder) { const id = b.dataset.npFolder; if (s.open.has(id)) s.open.delete(id); else s.open.add(id); paint(); box.querySelector(`[data-np-folder="${CSS.escape(id)}"]`)?.focus({preventScroll: true}); }
    else if (b.dataset.npNote) pickNote(b.dataset.npNote);
    else if (b.hasAttribute('data-np-retry')) void load();
  });
  // 이름이 맞는 노트는 바로, 글 속에만 있는 노트는 서버 답이 오면 더해진다.
  find.addEventListener('input', () => {
    const q = find.value.trim().toLowerCase(); if (q === s.q) return;
    s.q = q; s.hits = null; s.findFailed = false; clearTimeout(findTimer); paint();
    if (q) findTimer = setTimeout(askText, 250);
  });
  panel.addEventListener('pointerdown', () => { pressing = true; });
  document.addEventListener('pointerup', released, true); document.addEventListener('pointercancel', released, true);
  find.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') { e.preventDefault(); const first = box.querySelector('[data-np-note]'); if (first) pickNote(first.dataset.npNote); }
    if (e.key === 'ArrowDown') { e.preventDefault(); box.querySelector('button')?.focus(); }
  });
  // Esc는 이 작은 창만 닫는다(큰 창까지 가지 않게, 잡는 단계에서 먼저 막음).
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close({focus: true}); return; }
    if (e.target === find || !(e.target instanceof Element)) return;
    const all = [...panel.querySelectorAll('button')], i = all.indexOf(e.target);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : null;
    if (i < 0 || to === null) return;
    e.preventDefault();
    if (to < 0) find.focus(); else all[Math.min(all.length - 1, to)]?.focus();
  }, true);
  async function load() {
    const run = ++loadRun; let newer = null;
    s.failed = s.findFailed = false; s.notes = null; paint(); if (s.q && !s.hits) askText();
    try {
      const onFresh = notes => { if (closed || run !== loadRun) return; newer = notes; if (s.notes) { s.notes = notes; paintLate(); } };
      const [notes, folders] = await Promise.all([readPickNotes(rt, {family, onFresh}), readNoteFolders(rt).catch(() => ({ready: false, folders: []}))]);
      if (closed || run !== loadRun) return;
      s.notes = newer || notes; s.folders = folders.ready ? folders.folders : [];
    } catch { if (closed) return; s.failed = true; }
    paint();
  }
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', outside, true);
  stop = followAnchor(panel, anchor, {place, lost: () => { if (!anchor.isConnected) close(); }});
  layer = window.KPTURouter?.layer?.open('note-pick', {close: () => { layer = null; close({focus: true}); return true; }}) || null;
  paint();
  // 폰(손가락 화면)은 찾기 칸에 바로 초점을 두지 않는다(자판이 목록을 덮지 않게, library-move-picker.js와 같은 규칙).
  (matchMedia('(pointer:coarse)').matches ? panel : find).focus({preventScroll: true});
  void load();
  open = {close};
  return open;
}

// 노트 창 제목 줄 앞 [새 노트 ▾] 단추 + 옆 '📁 폴더 · 끝에 더함(줄 모으는 노트는 맨 위에 더함)' + 아래 흐린 미리보기 두 줄.
// start: 처음 고른 것({kind:'new'} 업무 줄, {kind:'list'} 가족 줄). listNote(): 가족 줄 '잊지 말기' 노트(지금 폴더의 것, 없으면 null — 보낼 때 만든다).
// save(value, {value, text, heading}) → {noteId, folderName, message?}: 고른 곳에 쓰는 일(가족 줄은 family-note-send.js가 준다).
//   없으면 기존 노트 끝에 더하기(note-append.js appendToNote — 가족 노트 경계를 저장 함수에서 다시 확인하는 같은 길).
export function createNoteTarget({rt = window.KPTURuntime, family = false, start = {kind: 'new'}, listNote = () => null, listTitle = '잊지 말기', save = null} = {}) {
  let value = start;
  const watchers = [];
  const button = document.createElement('button');
  button.type = 'button'; button.dataset.edwTarget = ''; button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-expanded', 'false');
  const info = document.createElement('span'); info.className = 'edw-target-info'; info.dataset.edwTargetInfo = '';
  const tail = document.createElement('div'); tail.className = 'edw-target-tail'; tail.dataset.edwTargetTail = '';
  function paint() {
    // S69 보드잠금가림 전수: 고른 노트가 그 뒤 잠긴 폴더에 들면(다시 잠김) 이름·마지막 두 줄 대신 '잠김'. 풀리면 다시 그린다.
    const hidden = value.kind === 'note' && lock.noteHidden(value.note);
    const kind = value.kind, note = kind === 'note' && !hidden ? value.note : kind === 'list' ? listNote() : null;
    const name = kind === 'new' ? '새 노트' : kind === 'list' ? listTitle : hidden ? '잠긴 노트' : noteLineTitle(value.note);
    button.textContent = shortFolder(name) + ' ▾';
    const top = kind === 'list' || (!!note && isTopNote(note)), place = addPlaceWords(top);
    button.title = kind === 'new' ? '넣을 곳: 새 노트' : `넣을 곳: '${name}' 노트 ${top ? '맨 위' : '끝'}`;
    button.setAttribute('aria-label', kind === 'new' ? '넣을 곳: 새 노트, 바꾸기' : `넣을 곳: ${name} 노트 ${place}, 바꾸기`);
    button.classList.toggle('is-on', kind !== 'new');
    info.hidden = kind === 'new';
    if (kind === 'note') info.replaceChildren(iconNode('folder'), ` ${value.folderName || OUTSIDE_NAME} · ${place}`);
    else info.textContent = place;
    const waiting = kind === 'note' && note && !Object.hasOwn(note, 'raw_text'), {lines, more} = waiting ? {lines: ['\u00a0', '\u00a0'], more: false} : tailLines(note); // 글을 받는 동안 두 줄 자리만
    tail.hidden = kind === 'new' || hidden || !lines.length;
    tail.replaceChildren(...lines.map((line, i) => { const d = document.createElement('div'); d.textContent = (i === 0 && more ? '… ' : '') + line; return d; }));
  }
  // 고른 노트의 마지막 두 줄: 목록 줄에는 글이 없으므로 고른 노트 글만 지금 새로 받는다(못 받으면 있던 대로, 없으면 두 줄 없이).
  async function readTail(note) {
    let row = null; try { [row] = await readNoteTexts([note.id], rt); } catch { /* 두 줄 없이 */ }
    if (value.note !== note) return;
    note.raw_text = row?.raw_text ?? note.raw_text ?? ''; paint();
  }
  button.addEventListener('click', () => {
    openNotePick({anchor: button, rt, family, current: value, onPick: next => { value = next; if (next.kind === 'note') void readTail(next.note); paint(); watchers.forEach(fn => fn(value)); }});
  });
  paint();
  let shown = false; // 화면에 붙은 뒤 떨어지면(창 닫힘) 듣기를 그만둔다
  const relock = () => { if (button.isConnected) { shown = true; paint(); } else if (shown) window.removeEventListener('kptu:feature-lock-changed', relock); };
  window.addEventListener('kptu:feature-lock-changed', relock);
  return {
    button, info, tail, family,
    get: () => value,
    isNew: () => value.kind === 'new',
    watch: fn => { watchers.push(fn); },
    paint,
    async save(input) {
      if (save) return save(value, input);
      if (value.kind !== 'note' || !value.note?.id) throw new Error('넣을 노트를 다시 선택해 주세요.');
      if (lock.noteHidden(value.note)) throw new Error('노트가 잠겼어요. 풀거나 다른 노트를 선택해 주세요.');
      const {appendToNote} = await import('./note-append.js');
      await appendToNote(rt, value.note.id, {doc: input.value, familyOnly: family});
      return {noteId: value.note.id, folderName: value.folderName || '', message: `'${[...noteLineTitle(value.note)].slice(0, 20).join('')}' 노트 ${addedWords(isTopNote(value.note))}.`};
    },
    close: () => open?.close(),
  };
}
