// STUDY-TAB 노트 폴더로 읽는 과목(설계 docs/design/study-tab.md 2-5절): 과목마다 노트 폴더 하나를 잇고, 그 폴더의 노트를 권·과 차례로 공부 칸에서 읽는다.
// 글을 복사하지 않는다. 원본은 노트(app_notes) 하나이고 여기는 읽는 자리만이다: 본문·첨부는 노트 읽기와 같은 부품(note-read-body.js · library-note-read.js),
// 형광펜·밑줄·본문 속 댓글은 marks.js(출처 종류 note 그대로), 글 아래 댓글은 memo-thread.js, 수정은 노트 화면의 기존 길(source-open.js openNote)이다.
// 목록은 제목만 받고(basket-data.js readFolderNoteTitles) 글은 연 노트만 받는다. 어느 폴더인지·읽은 과·마지막으로 읽던 과는 그 과목의 진도 줄(lib) 안이다. 기기 저장 없음.
import {el, button} from './dom.js';
import {noteShelf, notePlace, dayNo, guessLibFolder} from '../study-model.mjs';
import {paintRead, noteMemoCounts, freshMarks, onMemoChange, revealIn} from './marks.js';
import {waitEl} from '../wait-state.js';

const WIDE = window.matchMedia('(min-width:600px)');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const parts = () => Promise.all([import('../basket-data.js'), import('../note-read-body.js'), import('../library-note-read.js'), import('../note-doc.mjs'), import('../memo-thread.js')])
  .then(([data, body, view, doc, memo]) => ({readNoteDoc: data.readNoteDoc, prepareNoteText: body.prepareNoteText, paintNoteBody: body.paintNoteBody, paintNoteExtras: view.paintNoteExtras, hasDoc: doc.hasDoc, createMemoThread: memo.createMemoThread}));

/** show·begin·quit·home은 그 과목 화면의 것(푸는 틀과 같은 나가기·뒤로가기 한 겹). label: 과목 이름(폴더 고르기 창 제목). */
export function makeNotes(host, {topic, box, today, show, begin, quit, home, notify, label, rt = window.KPTURuntime}) {
  let folders = [], rows = [], state = 'none', query = '', hits = null, reading = null, seq = 0, thread = null, backTo = '', asked = 0, again = '';
  const lib = () => box.value.lib, flat = () => noteShelf(rows).flatMap(g => g.rows);

  /** 이은 폴더와 그 아래 폴더의 노트 제목을 받는다. 이은 폴더가 없으면 묻지 않는다. */
  async function load() {
    let id = lib().folder; const my = ++asked;
    try {
      const [{readNoteFolders}, {folderSubtree}, {readFolderNoteTitles}, {withoutLife}] = await Promise.all([import('../note-folders-data.js'), import('../library-tree.js'), import('../basket-data.js'), import('../life-folders.mjs')]);
      const got = await readNoteFolders(rt); if (my !== asked) return; if (!got.ready) throw new Error('STUDY_FOLDERS');
      folders = got.folders;
      // 아직 잇지 않았으면: 과목 폴더가 모여 있는 곳에서 이 과목 폴더가 하나뿐일 때 저절로 잇는다(study-model guessLibFolder). 애매하면 [노트 폴더 선택] 한 줄.
      if (!id) { id = guessLibFolder(withoutLife(folders), topic); if (!id) { rows = []; state = 'none'; return; } box.change(v => { if (!v.lib.folder) v.lib.folder = id; }, {now: true}); }
      if (!folders.some(f => f.id === id)) { rows = []; state = 'gone'; return; }
      const list = await readFolderNoteTitles([...folderSubtree(folders, id)], {}, rt); if (my !== asked) return;
      rows = list; state = 'ok';
    } catch { if (my === asked) { rows = []; state = 'fail'; } }
  }
  // 폴더 고르기: 공용 폴더 고르기 창. 고르면 진도 줄에 폴더 번호만 남긴다.
  async function choose(anchor) {
    try {
      const {openNoteFolderPicker, loadNoteFolders} = await import('../note-folder-pick.js'), got = await loadNoteFolders(rt);
      if (!got.ready) throw new Error('STUDY_FOLDERS');
      openNoteFolderPicker({anchor, folders: got.folders, choose: true, newFolder: false, rt, title: `${label} 노트 폴더`, current: lib().folder || undefined,
        onPick: async f => { if (!f) return; box.change(v => { v.lib.folder = f.id; }, {now: true}); await load(); home(); }});
    } catch { notify('폴더를 불러오지 못했어요 · 다시 눌러 주세요'); }
  }

  // ---------- 목록 ----------
  const rowEl = (r, {counts, cur = '', pick}) => el('button', {type: 'button', class: 'st-lesson st-note-row', 'data-st-note-row': r.id, 'aria-current': r.id === cur ? 'true' : 'false', onclick: () => pick(r.id)},
    el('span', {class: `st-num${lib().read[r.id] ? ' is-done' : ''}`, textContent: r.no === '목차' ? '목차' : r.no}), el('span', {class: 'st-grow', textContent: r.name}),
    el('span', {class: 'st-dim', 'data-st-note-memos': '', textContent: counts.get(r.id) ? `댓글 ${counts.get(r.id)}` : ''}));
  /** 권마다 접히는 목록. at: 펼쳐 둘 권에 든 노트(읽는 중이거나 이어 읽을 것). */
  function shelf({cur = '', at = '', pick}) {
    const counts = noteMemoCounts(), read = lib().read;
    return noteShelf(rows).map(g => el('details', {class: 'st-fold', open: g.rows.some(r => r.id === at), 'data-st-vol': g.key},
      el('summary', {}, g.name, el('span', {class: 'st-dim', textContent: ` ${g.rows.filter(r => read[r.id]).length}/${g.rows.length}`})), g.rows.map(r => rowEl(r, {counts, cur, pick}))));
  }
  /** 이어 읽을 과: 마지막으로 읽던 과, 없으면 안 읽은 첫 과. */
  const nextUp = () => { const list = flat(); return list.find(r => r.id === lib().last) || list.find(r => !lib().read[r.id]) || list[0] || null; };
  /** 과목 처음 화면에 들어가는 노트 묶음. */
  function section() {
    const head = (...right) => el('div', {class: 'st-line st-lib-head'}, el('h4', {}, '노트', state === 'ok' && rows.length > 0 && el('span', {class: 'st-dim', textContent: ` ${rows.filter(r => lib().read[r.id]).length}/${rows.length}`})), right);
    if (state === 'fail') return [head(button('다시', 'row-act', async () => { await load(); home(); }, {'data-st-lib-retry': ''})), el('p', {class: 'st-dim', textContent: '노트 목록을 불러오지 못했어요'})];
    if (state !== 'ok') return [head(button('노트 폴더 선택', 'row-act', e => choose(e.currentTarget), {'data-st-lib-pick': ''})), state === 'gone' && el('p', {class: 'st-dim', textContent: '이어 둔 폴더가 없어졌어요'})];
    const change = button('폴더 바꾸기', 'row-act', e => choose(e.currentTarget), {'data-st-lib-pick': ''});
    if (query) {
      const counts = noteMemoCounts(), list = flat().filter(r => hits?.has(r.id));
      return [head(), el('p', {class: 'st-dim', 'data-st-lib-found': '', textContent: list.length ? `찾은 노트 ${list.length}` : '찾은 노트가 없어요'}), list.map(r => rowEl({...r, no: notePlace(r)}, {counts, pick: id => open(id)}))];
    }
    if (!rows.length) return [head(change), el('p', {class: 'st-dim', textContent: '이 폴더에 노트가 없어요'})];
    const up = nextUp();
    return [head(change), el('div', {class: 'st-row'}, button(`이어서 읽기 · ${notePlace(up) || up.name}`, 'secondary st-lib-resume', () => open(up.id), {'data-st-lib-resume': ''})), shelf({at: up.id, pick: id => open(id)})];
  }
  /** 처음 화면을 그린 뒤: 읽다 나온 과의 줄이 보이게(뒤로가기 = 목록의 보던 자리). */
  function settle() {
    const row = backTo && host.querySelector(`[data-st-note-row="${backTo}"]`); backTo = ''; if (!row) return;
    const fold = row.closest('details'); if (fold) fold.open = true;
    row.scrollIntoView({block: 'center'}); row.focus({preventScroll: true});
  }

  // ---------- 찾기(맨 위 찾기 칸 '공부에서 찾기'): 제목은 가진 목록에서, 글은 서버가 찾아 제목만 돌려준다 ----------
  let finding = 0;
  async function find(raw, match) {
    const q = String(raw || '').trim(), my = ++finding; query = q; if (state !== 'ok') return;
    if (!q) { hits = null; home(); return; }
    hits = new Set(rows.filter(r => match(r.title)).map(r => r.id)); home();
    try {
      const {folderSubtree} = await import('../library-tree.js'), {readFolderNoteTitles} = await import('../basket-data.js');
      const got = await readFolderNoteTitles([...folderSubtree(folders, lib().folder)], {find: q}, rt); if (my !== finding || reading) return;
      const more = got.filter(r => rows.some(x => x.id === r.id) && !hits.has(r.id)); if (!more.length) return;
      for (const r of more) hits.add(r.id); home();
    } catch { /* 제목으로 찾은 것은 그대로 */ }
  }

  // ---------- 읽기 ----------
  const side = cur => el('div', {class: 'st-set-src st-lib-side'}, shelf({cur, at: cur, pick: id => open(id)}));
  function frame(pane, id) {
    if (!WIDE.matches) return show(pane);
    const was = pane.isConnected ? null : host.querySelector(':scope > .st-lib'); // 같은 글을 다른 모양으로 옮길 때는 틀을 새로 짠다
    if (!was) { show(el('div', {class: 'st-set st-lib'}, side(id), el('div', {class: 'st-set-q'}, pane))); host.querySelector('.st-lib-side [aria-current="true"]')?.scrollIntoView({block: 'nearest'}); return; }
    // 두 칸: 왼쪽 목록은 그대로 두고(보던 자리·펼친 권) 오른쪽 글만 바꾼다.
    for (const b of was.querySelectorAll('[data-st-note-row]')) { const on = b.dataset.stNoteRow === id; b.setAttribute('aria-current', String(on)); if (on) { b.closest('details').open = true; b.scrollIntoView({block: 'nearest'}); } }
    was.lastChild.replaceChildren(pane); host.closest('.st')?.scrollIntoView({block: 'start'});
  }
  function leave() { quit(); }
  /** 읽던 것을 접는다(나가기·뒤로가기·다른 화면). 처음 화면이 다시 그려지면 그 과의 줄로 간다. */
  function stop() { asked++; finding++; if (!reading) return; backTo = reading.id; reading = null; seq++; thread?.detach(); }
  async function open(id, {mark = ''} = {}) {
    const list = flat(), at = list.findIndex(r => r.id === id); if (at < 0) return false;
    const r = list[at], prev = list[at - 1], next = list[at + 1], my = ++seq;
    if (!reading) begin(); reading = {id, mark}; thread?.detach();
    const body = el('div', {class: 'st-note-body'}, waitEl({rows: 8, h: 18}));
    const pane = el('div', {class: 'st-lib-note', 'data-st-note-open': id},
      el('div', {class: 'st-run-head'}, el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: `${notePlace(r) ? `${notePlace(r)} · ` : ''}${at + 1}/${list.length}`}),
        el('span', {class: 'st-lib-acts'}, button('수정', 'row-act', () => edit(id), {'data-st-note-edit': ''}), button('나가기', 'row-act', leave, {'data-st-quit': ''})))),
      body, el('div', {class: 'st-foot'}, button('이전 과', 'secondary', () => open(prev.id), {disabled: !prev, 'data-st-prev': ''}), button('다음 과', 'primary', () => open(next.id), {disabled: !next, 'data-st-next': ''})));
    reading.pane = pane; frame(pane, id);
    let note, p, ready;
    try { p = await parts(); [note] = await Promise.all([p.readNoteDoc(id, rt), freshMarks()]); ready = note && await p.prepareNoteText(note, {rt, from: {}}); }
    catch { if (my === seq) body.replaceChildren(el('p', {class: 'st-dim', textContent: '노트를 열지 못했어요'}), button('다시', 'secondary', () => open(id, {mark}))); return true; }
    if (my !== seq) return true;
    if (!note) { notify('노트를 찾지 못했어요. 이미 삭제됐을 수 있어요.'); await load(); if (my === seq) leave(); return false; }
    if (window.KPTUFeatureLock?.noteHidden?.(note)) { leave(); window.KPTUFeatureLock?.askHere?.({title: '노트 잠김'}); return false; }
    const text = el('div', {class: 'note-read-text line-w st-note-text', 'data-st-note': id, 'data-st-title': note.title || '노트', role: 'region', 'aria-label': '노트 본문'});
    const html = el('div', {class: 'basket-html-views', role: 'region', 'aria-label': 'HTML 첨부 화면'}), photos = el('div', {class: 'note-photos', role: 'region', 'aria-label': '사진'}), files = el('div', {class: 'note-files', role: 'region', 'aria-label': '첨부 파일'});
    const memos = el('section', {class: 'memo-th st-note-memos', 'aria-label': '댓글'});
    body.replaceChildren(el('h3', {class: 'st-title', textContent: note.title || '노트'}), text, html, photos, files, memos);
    const isCurrent = () => my === seq && text.isConnected, count = p.paintNoteExtras({html, photos, files}, note, {rt, esc, isCurrent, fold: true});
    for (const more of photos.querySelectorAll('.note-photo-more')) more.hidden = true; // 첨부 메뉴는 노트 화면에만 있다
    const blank = !note.raw_text && !p.hasDoc(note);
    if (blank) { text.hidden = count > 0; if (!count) text.textContent = '본문이 없는 노트입니다.'; }
    else { const done = () => { if (!isCurrent()) return; paintRead(body); if (reading?.mark) { revealIn(text, reading.mark); reading.mark = ''; } }; p.paintNoteBody(text, note, {...ready, isCurrent, onDoc: done, onText: done}); }
    thread ||= p.createMemoThread(); thread.attach(memos, {type: 'note', id, title: note.title || '노트'});
    const today0 = dayNo(today()); box.change(v => { v.lib.last = id; v.lib.read[id] = today0; });
    for (const b of host.querySelectorAll(`.st-lib-side [data-st-note-row="${id}"] .st-num`)) b.classList.add('is-done');
    return true;
  }
  // 수정은 노트 화면의 기존 길로(그 노트를 노트 화면에서 연다). 공부로 돌아오면 읽던 과를 다시 연다(고친 글을 새로 받는다).
  async function edit(id) { const {openNote} = await import('../source-open.js'); again = id; if (await openNote(id, {rt}) === false) again = ''; }
  /** 공부 칸에 다시 들어왔을 때: 수정하러 나갔던 과가 있으면 그 과를 다시 연다. */
  async function resume() { const id = again; again = ''; if (id && !reading) { await load(); await open(id); } }
  // 댓글이 달리거나 지워지면 보이는 줄의 댓글 수만 고친다(줄을 다시 그리지 않는다).
  onMemoChange(() => { if (!host.isConnected) return; const counts = noteMemoCounts(); for (const b of host.querySelectorAll('[data-st-note-row]')) { const n = counts.get(b.dataset.stNoteRow), t = n ? `댓글 ${n}` : '', at = b.querySelector('[data-st-note-memos]'); if (at && at.textContent !== t) at.textContent = t; } });
  // 폴드를 접거나 펴면(한 칸 ↔ 두 칸) 읽던 글 칸을 그대로 새 틀로 옮긴다(다시 받지 않는다 — 읽던 글이 비었다 차지 않게).
  WIDE.addEventListener('change', () => { if (reading?.pane && host.isConnected) frame(reading.pane, reading.id); });
  return {load, section, settle, open, stop, find, resume, get linked() { return state === 'ok'; }, get query() { return query; }, get reading() { return !!reading; }};
}

/** 노트만 있는 과목(텔레마케팅)의 화면. 다른 과목과 같은 모양의 screen을 돌려준다. */
export function mountNotesOnly(host, {box, today, onRun, notify, label}) {
  const show = (...kids) => { host.replaceChildren(...kids.flat(3).filter(Boolean)); host.closest('.st')?.scrollIntoView({block: 'start'}); };
  const quit = () => { lib.stop(); onRun(false); home(); };
  const lib = makeNotes(host, {topic: 'tele', box, today, show, begin: () => onRun(true), quit, home: () => home(), notify, label});
  function home() { show(lib.section()); lib.settle(); }
  return {home, stop: () => { lib.stop(); void box.flush(); }, ready: lib.load(), refresh: lib.load, resume: lib.resume, notes: lib, leaveText: () => ''};
}
