// STUDY-TAB 노트 폴더로 읽는 과목(설계 docs/design/study-tab.md 2-5절): 과목마다 노트 폴더 하나를 잇고, 그 폴더의 노트를 권·과 차례로 공부 칸에서 읽는다.
// 글을 복사하지 않는다. 원본은 노트(app_notes) 하나이고 여기는 읽는 자리만이다: 본문·첨부는 노트 읽기와 같은 부품(note-read-body.js · library-note-read.js),
// 형광펜·밑줄·본문 속 댓글은 marks.js(출처 종류 note 그대로), 글 아래 댓글은 memo-thread.js, 수정은 노트 화면의 기존 길(source-open.js openNote)이다.
// 목록은 제목만 받고(notes-data.js readFolderNoteTitles) 글은 연 노트만 받는다. 어느 폴더인지·읽은 과·마지막으로 읽던 과는 그 과목의 진도 줄(lib) 안이다. 기기 저장 없음.
import {el, button} from './dom.js';
import {noteShelf, noteLine, notePlace, dayNo, guessLibFolder} from '../study-model.mjs';
import {paintRead, noteMemoCounts, freshMarks, onMemoChange, revealIn} from './marks.js';
import {waitEl} from '../wait-state.js';
import * as lock from '../feature-lock.js';
import {lockedLineHtml} from '../locked-line.mjs';

const WIDE = window.matchMedia('(min-width:600px)');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const parts = () => Promise.all([import('../basket-data.js'), import('../note-read-body.js'), import('../library-note-read.js'), import('../note-doc.mjs'), import('../memo-thread.js')])
  .then(([data, body, view, doc, memo]) => ({readNoteDoc: data.readNoteDoc, prepareNoteText: body.prepareNoteText, paintNoteBody: body.paintNoteBody, paintNoteExtras: view.paintNoteExtras, hasDoc: doc.hasDoc, createMemoThread: memo.createMemoThread}));

/** show·begin·quit·home은 그 과목 화면의 것(푸는 틀과 같은 나가기·뒤로가기 한 겹). label: 과목 이름(폴더 고르기 창 제목). */
export function makeNotes(host, {topic, box, today, show, begin, quit, home, notify, label, rt = window.KPTURuntime}) {
  let folders = [], rows = [], state = 'none', query = '', hits = null, reading = null, seq = 0, thread = null, backTo = '', asked = 0, again = '';
  const lib = () => box.value.lib;
  // 잠근 노트 폴더(요청 5574번 검증): 노트 화면과 같은 공용 판정(feature-lock.js noteHidden — 잠금을 아직 모르거나 못 읽었으면 가리는 쪽)으로 줄마다 가린다.
  // 가린 노트는 제목·댓글 수·찾기·읽기 어디에도 나오지 않고, 목록 끝에 공용 '잠김' 한 줄([풀기] = 그 자리 PIN 창)만 둔다.
  const hid = r => lock.noteHidden({metadata: {folder_id: r.folder_id}});
  const seen = () => rows.filter(r => !hid(r)), row = id => seen().find(r => r.id === id) || null;
  // 하위 노트는 상위 노트의 글 속 줄로 보인다(노트 화면과 같음). 번호 없는 하위 노트는 상위 노트가 이 과목 안에 보이면 '그 밖'에 따로 내놓지 않는다.
  const kidsOf = id => seen().filter(r => r.parent_note_id === id);
  const listed = () => { const all = seen(), ids = new Set(all.map(r => r.id)); return all.filter(r => !(r.parent_note_id && ids.has(r.parent_note_id) && !notePlace(noteLine(r.title)))); };
  const groups = () => noteShelf(listed()), flat = () => groups().flatMap(g => g.rows);

  /** 이은 폴더와 그 아래 폴더의 노트 제목을 받는다. 이은 폴더가 없으면 묻지 않는다. */
  async function load() {
    let id = lib().folder; const my = ++asked;
    try {
      await lock.ready().catch(() => {}); // 잠금 설정을 받은 뒤에 그린다(못 받았으면 공용 판정이 가린다)
      const [{readNoteFolders}, {folderSubtree}, {readFolderNoteTitles}, {withoutLife}] = await Promise.all([import('../note-folders-data.js'), import('../library-tree.js'), import('./notes-data.js'), import('../life-folders.mjs')]);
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
    el('span', {class: `st-num${lib().read[r.id] ? ' is-done' : ''}`, textContent: r.no === '목차' ? '목차' : r.no}), el('span', {class: 'st-grow', textContent: r.name, title: r.name}),
    el('span', {class: 'st-dim', 'data-st-note-memos': '', textContent: counts.get(r.id) ? `댓글 ${counts.get(r.id)}` : ''}));
  /** 권마다 접히는 목록. at: 펼쳐 둘 권에 든 노트(읽는 중이거나 이어 읽을 것). */
  function shelf({cur = '', at = '', pick}) {
    const counts = noteMemoCounts(), read = lib().read;
    return groups().map(g => el('details', {class: 'st-fold', open: g.rows.some(r => r.id === at), 'data-st-vol': g.key},
      el('summary', {}, g.name, el('span', {class: 'st-dim', textContent: ` ${g.rows.filter(r => read[r.id]).length}/${g.rows.length}`})), g.rows.map(r => rowEl(r, {counts, cur, pick}))));
  }
  /** 이어 읽을 과: 마지막으로 읽던 과, 없으면 안 읽은 첫 과. */
  const nextUp = () => { const list = flat(); return list.find(r => r.id === lib().last) || list.find(r => !lib().read[r.id]) || list[0] || null; };
  /** 과목 처음 화면에 들어가는 노트 묶음. */
  function section() {
    const all = flat(), gone = rows.length - seen().length;
    const head = (...right) => el('div', {class: 'st-line st-lib-head'}, el('h4', {}, '노트', state === 'ok' && all.length > 0 && el('span', {class: 'st-dim', textContent: ` ${all.filter(r => lib().read[r.id]).length}/${all.length}`})), el('span', {class: 'st-lib-acts'}, right));
    // 잠긴 노트: 공용 '잠김' 줄(locked-line.mjs) — 누르면 그 자리 PIN 창(feature-lock.js가 data-lock-here를 듣는다). 풀리면 목록이 다시 그려진다.
    const lockedLine = () => { if (!gone) return null; const t = document.createElement('template'); t.innerHTML = lockedLineHtml({features: ['notes'], label: '노트', count: gone, cls: 'st-lib-locked', attrs: 'data-st-lib-locked'}); return t.content.firstElementChild; };
    if (state === 'fail') return [head(button('다시', 'row-act', async () => { await load(); home(); }, {'data-st-lib-retry': ''})), el('p', {class: 'st-dim', textContent: '노트 목록을 불러오지 못했어요'})];
    if (state !== 'ok') return [head(button('노트 폴더 선택', 'row-act', e => choose(e.currentTarget), {'data-st-lib-pick': ''})), state === 'gone' && el('p', {class: 'st-dim', textContent: '이어 둔 폴더가 없어졌어요'})];
    const change = button('폴더 바꾸기', 'row-act', e => choose(e.currentTarget), {'data-st-lib-pick': ''});
    if (query) {
      const counts = noteMemoCounts(), list = noteShelf(seen().filter(r => hits?.has(r.id))).flatMap(g => g.rows);
      return [head(), el('p', {class: 'st-dim', 'data-st-lib-found': '', textContent: list.length ? `찾은 노트 ${list.length}` : '찾은 노트가 없어요'}), list.map(r => rowEl({...r, no: notePlace(r)}, {counts, pick: id => open(id)}))];
    }
    if (!rows.length) return [head(change), el('p', {class: 'st-dim', textContent: '이 폴더에 노트가 없어요'})];
    const up = nextUp(); if (!up) return [head(change), lockedLine()];
    // [이어서 읽기]는 묶음 제목 줄 오른쪽에(따로 한 줄을 쓰지 않는다).
    return [head(button(`이어서 읽기 · ${notePlace(up) || up.name}`, 'row-act st-lib-resume', () => open(up.id), {'data-st-lib-resume': ''}), change), shelf({at: up.id, pick: id => open(id)}), lockedLine()];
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
    hits = new Set(seen().filter(r => match(r.title)).map(r => r.id)); home();
    try {
      const {folderSubtree} = await import('../library-tree.js'), {readFolderNoteTitles} = await import('./notes-data.js');
      const got = await readFolderNoteTitles([...folderSubtree(folders, lib().folder)], {find: q}, rt); if (my !== finding || reading) return;
      const more = got.filter(r => row(r.id) && !hits.has(r.id)); if (!more.length) return; // 잠긴 노트는 글로도 찾지 않는다
      for (const r of more) hits.add(r.id); home();
    } catch { /* 제목으로 찾은 것은 그대로 */ }
  }

  // ---------- 읽기 ----------
  const side = cur => el('div', {class: 'st-set-src st-lib-side'}, shelf({cur, at: cur, pick: id => open(id)}));
  // 두 칸의 경계는 공용 칸 폭 부품(split-resize.js)으로 끈다. 폭은 과목 진도 줄(lib.split)에 둔다 — 서버 저장, 기기 저장 없음.
  async function sizer(grid) {
    const {mountSplitResize} = await import('../split-resize.js'); if (!grid.isConnected) return;
    mountSplitResize({container: grid, name: 'study-notes', label: '노트 목록과 글 칸 폭 조절', active: () => WIDE.matches && grid.isConnected,
      store: {read: () => lib().split, write: v => box.change(b => { b.lib.split = v > 0 && v < 1 ? v : 0; })},
      // 목록 칸 접기(같은 부품의 접기 단추·끌어 접기): 표를 볼 때 글 칸을 화면 폭 전체로. 이번 접속에서만 기억한다.
      fold: {at: () => grid.querySelector('.st-lib-note .st-lib-acts'), label: '목록 칸', remember: false, drag: true},
      columns: [{el: () => grid.querySelector(':scope > .st-lib-side'), varName: '--st-lib-list', minVar: '--st-lib-list-min', minFallback: 132, share: 24}, {el: () => grid.querySelector(':scope > .st-set-q'), varName: '--st-lib-text', minVar: '--st-lib-text-min', minFallback: 300, share: 76}]});
  }
  function frame(pane, id) {
    if (!WIDE.matches) return show(pane);
    const was = pane.isConnected ? null : host.querySelector(':scope > .st-lib'); // 같은 글을 다른 모양으로 옮길 때는 틀을 새로 짠다
    if (!was) { const grid = el('div', {class: 'st-set st-lib'}, side(id), el('div', {class: 'st-set-q'}, pane)); show(grid); void sizer(grid); host.querySelector('.st-lib-side [aria-current="true"]')?.scrollIntoView({block: 'nearest'}); return; }
    // 두 칸: 왼쪽 목록은 그대로 두고(보던 자리·펼친 권) 오른쪽 글만 바꾼다.
    for (const b of was.querySelectorAll('[data-st-note-row]')) { const on = b.dataset.stNoteRow === id; b.setAttribute('aria-current', String(on)); if (on) { b.closest('details').open = true; b.scrollIntoView({block: 'nearest'}); } }
    was.querySelector(':scope > .st-set-q').replaceChildren(pane); void sizer(was); host.closest('.st')?.scrollIntoView({block: 'start'}); // 새 글 칸의 머리 줄에 접기 단추를 다시 둔다
  }
  function leave() { quit(); }
  /** 읽던 것을 접는다(나가기·뒤로가기·다른 화면). 처음 화면이 다시 그려지면 그 과의 줄로 간다. */
  // 글 칸은 남기지 않는다: 숨은 화면에 글·댓글이 남아 있으면, 그사이 다시 잠긴 노트가 돌아올 때 새 목록이 오기 전까지 보인다. 돌아오면 잠금 판정을 마친 목록부터 다시 그린다.
  function stop() { asked++; finding++; if (!reading) return; backTo = reading.at; reading = null; seq++; thread?.detach(); host.replaceChildren(); }
  /** 목록에 따로 없는 하위 노트는 목록에 있는 가장 가까운 상위 노트의 자리에서 읽는다. */
  const anchorOf = r => { const list = flat(); for (let x = r, n = 0; x && n < 8; x = row(x.parent_note_id), n++) { const at = list.findIndex(y => y.id === x.id); if (at >= 0) return {list, at}; } return {list, at: -1}; };
  async function open(id, {mark = ''} = {}) {
    const r = row(id); if (!r) return false; // 잠긴 노트·이 과목에 없는 노트는 열지 않는다
    const {list, at} = anchorOf(r), here = list[at], own = here?.id === id, line = noteLine(r.title), place = notePlace(line);
    const prev = own ? list[at - 1] : here, next = list[at + 1], my = ++seq;
    if (!reading) begin(); reading = {id, mark, at: here?.id || id}; thread?.detach();
    const body = el('div', {class: 'st-note-body'}, waitEl({rows: 8, h: 18}));
    const where = own ? `${place ? `${place} · ` : ''}${at + 1}/${list.length}` : `${here ? `${notePlace(here) || here.name} · ` : ''}하위 노트`;
    const pane = el('div', {class: 'st-lib-note', 'data-st-note-open': id},
      el('div', {class: 'st-run-head'}, el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: where}),
        el('span', {class: 'st-lib-acts'}, button('수정', 'row-act', () => edit(id), {'data-st-note-edit': ''}), button('나가기', 'row-act', leave, {'data-st-quit': ''})))),
      body, el('div', {class: 'st-foot'}, button('이전 과', 'secondary', () => open(prev.id), {disabled: !prev, 'data-st-prev': ''}), button('다음 과', 'primary', () => open(next.id), {disabled: !next, 'data-st-next': ''})));
    reading.pane = pane; frame(pane, reading.at);
    let note, p, ready, sub;
    try { [p, sub] = await Promise.all([parts(), import('../note-subnote-model.mjs')]); [note] = await Promise.all([p.readNoteDoc(id, rt), freshMarks()]); ready = note && await p.prepareNoteText(note, {rt, from: {}}); }
    catch { if (my === seq) body.replaceChildren(el('p', {class: 'st-dim', textContent: '노트를 열지 못했어요'}), button('다시', 'secondary', () => open(id, {mark}))); return true; }
    if (my !== seq) return true;
    if (!note) { notify('노트를 찾지 못했어요. 이미 삭제됐을 수 있어요.'); await load(); if (my === seq) leave(); return false; }
    if (lock.noteHidden(note)) { leave(); lock.askHere({title: '노트 잠김'}); return false; } // 목록을 받은 뒤 폴더가 바뀌었거나 다시 잠겼다
    reading.note = note;
    const text = el('div', {class: 'note-read-text line-w st-note-text', 'data-st-note': id, 'data-st-title': note.title || '노트', role: 'region', 'aria-label': '노트 본문'});
    const subs = el('div', {class: 'note-read-text st-note-subs', 'data-st-note-subs': ''});
    const html = el('div', {class: 'basket-html-views', role: 'region', 'aria-label': 'HTML 첨부 화면'}), photos = el('div', {class: 'note-photos', role: 'region', 'aria-label': '사진'}), files = el('div', {class: 'note-files', role: 'region', 'aria-label': '첨부 파일'});
    const memos = el('section', {class: 'memo-th st-note-memos', 'aria-label': '댓글'});
    // 큰 제목에는 '과목 N권 M과 ·'를 되풀이하지 않는다(위 작은 줄에 이미 있다). 번호 없는 노트는 제목 그대로.
    body.replaceChildren(el('h3', {class: 'st-title', textContent: (place ? line.name : note.title) || '노트'}), text, subs, html, photos, files, memos);
    const isCurrent = () => my === seq && text.isConnected, count = p.paintNoteExtras({html, photos, files}, note, {rt, esc, isCurrent, fold: true});
    for (const more of photos.querySelectorAll('.note-photo-more')) more.hidden = true; // 첨부 메뉴는 노트 화면에만 있다
    // 하위 노트 줄(노트 화면과 같은 블록): 본문(doc)이 있으면 글 속 그 자리에, 없으면 글 바로 아래에. 제목은 이 과목 목록에서 알고, 잠긴 것은 '잠긴 노트'.
    const subTitle = kid => { const k = rows.find(x => x.id === String(kid || '').toLowerCase()); return k ? {title: hid(k) ? '잠긴 노트' : k.title || '노트', href: `#${k.id}`} : null; };
    const allKids = sub.endOrder(rows.filter(x => x.parent_note_id === id)), hasDoc = p.hasDoc(note), withBlocks = value => sub.placeSubnotes(value, allKids).value;
    const {paintSubnoteRows} = await import('../note-body.js'); if (!isCurrent()) return true;
    const drew = hasDoc ? 0 : paintSubnoteRows(subs, allKids.map(k => k.id), subTitle); subs.hidden = !drew;
    const blank = !note.raw_text && !hasDoc;
    if (blank) { text.hidden = count > 0 || drew > 0; if (!count && !drew) text.textContent = '본문이 없는 노트입니다.'; }
    else {
      const done = () => { if (!isCurrent()) return; paintRead(body); if (reading?.mark) { revealIn(text, reading.mark); reading.mark = ''; } };
      p.paintNoteBody(text, note, {...ready, docOpts: {...ready.docOpts, shape: hasDoc && allKids.length ? withBlocks : null, subnote: subTitle}, isCurrent, onDoc: done, onText: done});
    }
    thread ||= p.createMemoThread(); thread.attach(memos, {type: 'note', id, title: note.title || '노트'});
    const today0 = dayNo(today()); box.change(v => { if (own) v.lib.last = id; v.lib.read[id] = today0; });
    for (const b of host.querySelectorAll(`.st-lib-side [data-st-note-row="${id}"] .st-num`)) b.classList.add('is-done');
    return true;
  }
  // 글 속 하위 노트 줄을 누르면 공부 칸 안에서 그 노트를 연다(잠긴 것은 그 자리 PIN 창).
  host.addEventListener('click', e => {
    const a = e.target.closest?.('.st-lib-note a.ed-subnote[data-subnote]'); if (!a || !host.contains(a)) return;
    e.preventDefault(); const k = rows.find(x => x.id === String(a.dataset.subnote || '').toLowerCase());
    if (k && hid(k)) lock.askHere({title: '노트 잠김', from: a}); else if (k) void open(k.id);
  });
  // 수정은 노트 화면의 기존 길로(그 노트를 노트 화면에서 연다). 공부로 돌아오면 읽던 과를 다시 연다(고친 글을 새로 받는다).
  async function edit(id) { const {openNote} = await import('../source-open.js'); again = id; if (await openNote(id, {rt}) === false) again = ''; }
  /** 공부 칸에 다시 들어왔을 때: 수정하러 나갔던 과가 있으면 그 과를 다시 연다. */
  async function resume() { const id = again; again = ''; if (id && !reading) { await load(); await open(id); } }
  // 댓글이 달리거나 지워지면 보이는 줄의 댓글 수만 고친다(줄을 다시 그리지 않는다).
  onMemoChange(() => { if (!host.isConnected) return; const counts = noteMemoCounts(); for (const b of host.querySelectorAll('[data-st-note-row]')) { const n = counts.get(b.dataset.stNoteRow), t = n ? `댓글 ${n}` : '', at = b.querySelector('[data-st-note-memos]'); if (at && at.textContent !== t) at.textContent = t; } });
  // 잠금이 바뀌면(다시 잠김·PIN으로 풀림): 읽던 노트가 가려져야 하면 글·댓글을 바로 걷고 목록으로, 아니면 보이는 목록을 다시 그린다.
  // 다시 잠그기 시간은 판정을 물을 때 흐르므로, 화면이 다시 보일 때 한 번 묻는다(그러면 공용 부품이 바뀜을 알린다).
  function relock() {
    if (!host.isConnected || state !== 'ok') return;
    if (reading) {
      if (!reading.note ? !row(reading.id) : lock.noteHidden(reading.note)) { reading.pane?.replaceChildren(); leave(); return; }
      const old = host.querySelector('.st-lib-side'); if (old) old.replaceWith(side(reading.at)); // 옆 목록의 다른 줄도 같은 판정으로
      return;
    }
    if (host.querySelector('.st-lib-head')) home();
  }
  window.addEventListener('kptu:feature-lock-changed', relock);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && host.isConnected) { lock.notesHidden(); relock(); } });
  // 폴드를 접거나 펴면(한 칸 ↔ 두 칸) 읽던 글 칸을 그대로 새 틀로 옮긴다(다시 받지 않는다 — 읽던 글이 비었다 차지 않게).
  WIDE.addEventListener('change', () => { if (reading?.pane && host.isConnected) frame(reading.pane, reading.at); });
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
