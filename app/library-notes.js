// WORKNOTE PR-3(요청 4393, 설계 docs/design/work-notes-library.md 4절 (가)): 업무 자료 목록의 '업무 메모' 노트.
// 읽기: 노트 폴더 표의 서버 표시(work_root·work, migration 20261214090000)와 그 거울 폴더 안 노트(본문 제외, 휴지통 밖 — 휴지통은 RLS가 가림)를
//   업무 자료 폴더 읽기와 함께 한 번에 읽는다(library-upload.js luLoadFolders가 기다린 뒤 한 번에 그림). 표시가 없거나 칸이 없으면(적용 전) 노트 없음.
// 잠금: 잠근 노트 폴더 안 노트는 노트 화면과 같은 판정 하나(feature-lock.js noteHidden)로 가린다. 잠금 설정을 다 읽기 전에는 그리지 않는다(ready).
// 그리기 주인은 library-upload.js 하나 — 이 파일은 노트 줄 HTML·메뉴 HTML·노트 줄 동작(열기·이름 바꾸기·옮기기·노트에서 보기·삭제)만 맡는다.
// 저장은 모두 기존 노트 길: 제목 PATCH(판 확인), 폴더 = basket-data.js setNoteFolderRef, 삭제 = 노트 휴지통(basket-record-delete.js deleteNoteOriginal trash).
import * as lock from './feature-lock.js';
import {workMirror, workNoteRows, noteRowDate, noteMenuItems, folderNoteAsk} from './library-notes-model.mjs';
import {GOTO_FOLDER_LABEL} from './goto-folder.mjs';
import {MENU_WORDS} from './menu-words.mjs';
import {rowDotsShown} from './input-kind.mjs';
import {iconSvg} from './tree-icons.js';
import {notify, askActions} from './small-notice.js';
import {readPages, eachLane} from './page-reads.mjs';

const enc = encodeURIComponent;
const PAGE = 1000, CHUNK = 80;
export const NOTE_TAG = '노트';
export const NEW_NOTE_LABEL = '새 노트';
export const NOTE_VIEW_LABEL = '노트에서 보기';
export const FOLDER_NOTES_WORDS = Object.freeze({ask: n => `이 폴더 안 노트 ${n}개도 함께 삭제할까요?`, note: '폴더를 되살리면 노트도 함께 돌아와요.', trash: '함께 삭제', keep: '노트는 남기기', cancel: '취소'});

// 업무 메모 거울 폴더와 그 안 노트 읽기. 어느 단계든 실패하면(칸·표시가 아직 없음 등) 노트 없음 — 지금 화면 그대로.
export async function readWorkNotes(api, workspace) {
  const ws = enc(workspace);
  let rows;
  try { rows = await api(`/rest/v1/app_note_folders?workspace_id=eq.${ws}&record_role=in.(work_root,work)&select=id,parent_id,name,record_role,record_ref`); }
  catch { return {mirror: workMirror([]), folders: [], notes: []}; }
  const mirror = workMirror(rows);
  if (!mirror.on) return {mirror, folders: [], notes: []};
  const ids = [...mirror.place.keys()], groups = [];
  for (let i = 0; i < ids.length; i += CHUNK) groups.push(ids.slice(i, i + CHUNK).map(enc).join(','));
  const notes = (await eachLane(groups, part => readPages(off => api(`/rest/v1/app_notes?workspace_id=eq.${ws}&kind=eq.note&parent_note_id=is.null&record_kind=is.null&metadata->>folder_id=in.(${part})&select=id,title,created_at,updated_at,tags,metadata&order=updated_at.desc,id.desc&limit=${PAGE}&offset=${off}`), {size: PAGE}))).flat();
  return {mirror, folders: Array.isArray(rows) ? rows : [], notes};
}

// 업무 자료 폴더 [삭제] 앞 질문(사용자 결정 2026-12-14 질문 1). 서버 함수가 없거나(적용 전 404) 읽기에 실패하면 묻지 않고 지금 길(폴더 DELETE).
// 돌려줌: {mode:null}(지금 길) | {cancel:true} | {mode:'trash'|'keep', notes:N}.
export async function askFolderNotes(api, folderId, anchor) {
  let reply;
  try { reply = await api('/rest/v1/rpc/app_library_folder_note_count', {method: 'POST', body: {p_id: folderId}}); }
  catch { return {mode: null}; }
  const plan = folderNoteAsk(reply);
  if (!plan.ask) return {mode: null};
  const w = FOLDER_NOTES_WORDS;
  const pick = await askActions(anchor?.isConnected ? anchor : globalThis.document?.activeElement, {text: w.ask(plan.notes), note: w.note,
    actions: [{label: w.trash, value: 'trash', kind: 'primary'}, {label: w.keep, value: 'keep', kind: 'secondary'}, {label: w.cancel, value: '', kind: 'row-act'}]});
  return pick === 'trash' || pick === 'keep' ? {mode: pick, notes: plan.notes} : {cancel: true};
}
export const folderTrashRpc = (api, folderId, mode) => api('/rest/v1/rpc/app_library_folder_trash', {method: 'POST', body: {p_id: folderId, p_notes: mode}});

// api·esc·workspace(): 자료실 것. render(): 목록 다시 그리기. folders(): 지금 보이는 업무 자료 폴더. moveSheet: 폴더 고르기 창 열기(opts).
export function createLibraryNotes({api, esc, workspace, render, folders, rt = globalThis.window?.KPTURuntime}) {
  let state = {mirror: workMirror([]), folders: [], notes: []}, ready = false, loading = null;
  const gone = new Set();
  const byNote = id => state.notes.find(n => n.id === id) || null;
  async function load() {
    const ws = workspace(); if (!ws) return;
    const run = (async () => {
      const [got] = await Promise.all([readWorkNotes(api, ws).catch(() => ({mirror: workMirror([]), folders: [], notes: []})), lock.ready().catch(() => null)]);
      if (workspace() !== ws) return;
      state = got; ready = true; gone.clear();
    })();
    loading = run;
    try { await run; } finally { if (loading === run) loading = null; }
  }
  // 목록에 섞을 줄(폴더 묶기에서만). match(note 줄 모양) = 찾기.
  function rows(libFolders, match = () => true) {
    if (!ready || !state.mirror.on) return {docs: [], items: []};
    return workNoteRows(state.notes, state.mirror, libFolders, {hidden: n => lock.noteHidden(n), gone, match: n => match({title: n.title || '', tags: n.tags || []})});
  }
  const row = id => { const n = byNote(id); return n ? rows(folders()).docs.find(d => d.id === id) || null : null; };
  const libFolderOf = id => row(id)?.libFolderId ?? null;
  // drag: 끌 수 있는 화면이면 파일 줄과 같은 draggable 표시(마우스 HTML 끌기, library-folders.js dragFrom이 본다). LIBDRAG112.
  function rowHtml(d, {picking = false, drag = false} = {}) {
    const raw = esc(d.title), date = esc(noteRowDate(d.updated_at));
    return `<article ${drag ? 'draggable="true" ' : ''}class="lu-row lu-row-note${picking ? ' lu-row-picking' : ''}" role="button" tabindex="0" data-lu-note="${esc(d.id)}"><span class="lu-file-kind" data-lu-kind="note" aria-hidden="true">${iconSvg('doc', {size: 14})}</span><span class="lu-row-tag"><span class="doc-category-tag lu-note-tag">${NOTE_TAG}</span></span><h3 class="lu-row-title">${raw}</h3>${date ? `<span class="lu-row-date">${date}</span>` : ''}${rowDotsShown({touchPath: true}) ? `<button class="icon-btn lu-more-trigger" type="button" aria-label="노트 관리: ${raw}" aria-expanded="false" aria-controls="luMorePanel" data-lu-menu="${esc(d.id)}"><span class="more-dots" aria-hidden="true">⋯</span></button>` : ''}</article>`;
  }
  const LABEL = {goto: GOTO_FOLDER_LABEL, open: MENU_WORDS.open, rename: MENU_WORDS.rename, move: MENU_WORDS.moveToFolder, view: NOTE_VIEW_LABEL, delete: MENU_WORDS.delete};
  function menuHtml(id, {goFolder = false} = {}) {
    const e = esc(id);
    // 메뉴 줄은 공용 ③ 글자 버튼(row-act) — 자료 메뉴 칸(.lu-more-panel)이 다른 줄과 같은 모양으로 맞춘다(library-upload.css).
    return noteMenuItems({goFolder}).map(k => k === 'goto' ? `<button type="button" class="row-act" data-lu-goto-folder="${e}">${LABEL.goto}</button>`
      : k === 'delete' ? `<hr class="lu-menu-sep" role="separator"><button type="button" class="row-act lu-menu-danger" data-lu-note-act="delete" data-lu-note-id="${e}">${LABEL.delete}</button>`
      : k === 'rename' ? `<button type="button" class="row-act" data-lu-note-act="rename" data-lu-note-id="${e}" aria-keyshortcuts="F2">${LABEL.rename}<span class="lu-menu-key" aria-hidden="true">F2</span></button>`
      : `<button type="button" class="row-act" data-lu-note-act="${k}" data-lu-note-id="${e}"${k === 'move' ? ' aria-haspopup="dialog"' : ''}>${LABEL[k]}</button>`).join('');
  }
  const rowEl = id => [...document.querySelectorAll('#documentList [data-lu-note]')].find(x => x.dataset.luNote === id) || null;

  // 수정: 업무 자료 화면 위 노트 큰 창(공용 openWorkNote, note-window.js) — 읽기 화면의 [수정]이 연다(요청 4420: 칸 안에 편집기를 따로 만들지 않고 지금 쓰는 편집 창 그대로).
  // 닫으면 그 자리(저장했으면 줄과 읽기 화면을 다시 그림).
  async function openEditor(id) {
    if (!byNote(id)) return;
    const back = rowEl(id), again = () => { render(); if (reading?.id === id) void paintReading(); };
    await openWorkNote(id, {rt, onMissing: async () => { await load(); render(); },
      onSaved: saved => { const n = byNote(id); if (n) Object.assign(n, {title: saved.title, updated_at: saved.updated_at}); },
      onSavedLate: again,
      onClose: ({saved} = {}) => { if (saved) again(); const el = reading?.id === id ? readEl : rowEl(id) || back; if (el?.isConnected) el.focus({preventScroll: true}); }});
  }

  // 새 노트(2026-12-27 사용자 요청): 폴더 줄·빈 자리 메뉴 [새 노트] → 노트 화면과 같은 새 노트 큰 창(note-window.js)이 그 업무 자료 폴더의 거울 노트 폴더가 골라진 채로 열린다.
  // folder = 업무 자료 폴더 id(없으면 '폴더 밖' = 업무 메모 맨 위). 저장하면 화면은 그대로 두고 그 폴더 목록에 노트 줄이 생긴다.
  const canCreate = () => ready && state.mirror.on;
  const mirrorId = folder => (folder ? state.mirror.mirrorOf.get(folder) : state.mirror.rootId) || null;
  let creating = false;
  async function create(folder, anchor = null) {
    if (creating || !canCreate()) return;
    creating = true;
    const owner = rt?.session?.read?.()?.user?.id;
    try {
      if (!mirrorId(folder)) await load(); // 막 만든 폴더: 서버가 거울 폴더를 만든 뒤 다시 읽는다
      const at = mirrorId(folder);
      if (!at) { notify('이 폴더에는 아직 노트를 만들 수 없어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false}); return; }
      if (lock.noteHidden({metadata: {folder_id: at}})) { lock.askHere?.({title: '잠김'}); return; }
      const [win, pickOf] = await Promise.all([import('./note-window.js'), import('./note-folder-pick.js')]);
      if (rt?.session?.read?.()?.user?.id !== owner || document.querySelector('#edWindow:not(.hidden)')) return;
      const pick = pickOf.createNoteFolderPick({rt, initialId: at, title: '새 노트를 넣을 폴더'}); void pick.load();
      win.openNoteWindow({title: '새 노트', blocks: true, rt, noteFolder: {label: pick.label, open: pick.open, get: pick.get, set: pick.set, put: pick.put, watch: pick.watch, close: pick.close, write: true},
        onClose: async ({saved} = {}) => {
          if (saved?.kind === 'note') { await load(); render(); }
          const el = (saved && rowEl(saved.id)) || anchor; if (el?.isConnected) el.focus({preventScroll: true});
        }});
    } catch { notify('새 노트를 열지 못했어요. 다시 시도해 주세요.', {error: true, record: false}); }
    finally { creating = false; }
  }

  // 읽기(요청 4420 LIBNOTE, 승인 시안 docs/design/approved/libnote-open-in-pane.md): 노트를 누르면 오른쪽 내용 칸(두 칸이면 누른 칸, 폰은 그 자리 전체)이 그 노트 읽기 화면으로 바뀐다.
  // 칸을 바꾸는 일은 library-upload.js 그리기 끝에서 placeRead(box)를 부르는 한 곳 — 목록을 다시 그려도 이 읽기 칸(readEl)은 그대로 다시 얹는다(스크롤·읽던 자리 유지).
  // 길 '업무 자료 › 폴더 › 노트 제목', [‹]·Esc·브라우저 뒤로가기(라우터 한 겹) = 그 폴더 내용으로. 잠긴 노트·삭제된 노트는 바로 닫는다.
  let reading = null, readEl = null, readLayer = null, readSeq = 0;
  const crumbOf = id => {
    const n = byNote(id), names = [];
    let f = (folders() || []).find(x => x.id === libFolderOf(id)), guard = 0;
    while (f && guard++ < 120) { names.unshift(String(f.name || '')); f = f.parent_id ? (folders() || []).find(x => x.id === f.parent_id) : null; }
    return ['업무 자료', ...names, String(n?.title || '노트')];
  };
  async function paintReading() {
    if (!reading || !readEl) return;
    const id = reading.id, seq = ++readSeq;
    try {
      const [data, view] = await Promise.all([import('./basket-data.js'), import('./library-note-read.js')]);
      const cur = await data.readNoteDoc(id, rt);
      if (!reading || reading.id !== id || seq !== readSeq) return;
      if (!cur) { notify('노트를 찾지 못했어요. 이미 삭제됐을 수 있어요.', {error: true, record: false}); closeRead(); await load(); render(); return; }
      if (lock.noteHidden(cur)) { closeRead(); lock.askHere?.({title: '잠김'}); return; }
      reading.note = cur;
      view.paintNoteRead(readEl, cur, {rt, esc, isCurrent: () => !!reading && reading.id === id && readEl.isConnected});
      const title = readEl.querySelector('.lu-nr-crumb-i:last-child'); if (title) title.textContent = String(cur.title || '노트');
    } catch { if (reading?.id === id) { notify('노트를 열지 못했어요. 다시 시도해 주세요.', {error: true, record: false}); closeRead(); } }
  }
  // 열기(RC5-01): 제목·본문까지 받은 뒤에야 읽기 틀을 세운다 — 빈 틀이 먼저 서고 나중에 채워지는 일이 없다(늦은 덮어쓰기·setTimeout 없음).
  // 받는 동안에는 목록이 그대로 있고, 받은 뒤 틀을 채워 칸에 한 번에 얹는다. 받는 중에 같은 노트를 또 누르면 무시한다.
  let readPending = null;
  async function openRead(id, anchor = null) {
    if (!byNote(id)) return;
    if (reading?.id === id) { readEl?.focus({preventScroll: true}); return; }
    if (readPending === id) return;
    readPending = id;
    const seq = ++readSeq, back = anchor?.isConnected ? anchor : rowEl(id), scroll = globalThis.window?.scrollY || 0;
    try {
      const [data, view] = await Promise.all([import('./basket-data.js'), import('./library-note-read.js')]);
      if (!byNote(id)) return;
      if (lock.noteHidden(byNote(id))) { lock.askHere?.({title: '잠김'}); return; }
      const cur = await data.readNoteDoc(id, rt);
      if (seq !== readSeq) return; // 받는 사이 다른 노트를 열었거나 닫았다
      if (!cur) { notify('노트를 찾지 못했어요. 이미 삭제됐을 수 있어요.', {error: true, record: false}); await load(); render(); return; }
      if (lock.noteHidden(cur)) { lock.askHere?.({title: '잠김'}); return; }
      if (reading) closeRead({keepLayer: true});
      reading = {id, note: cur, focusNow: true, scroll, back, pane: Number(back?.closest?.('[data-lu-pane-i]')?.dataset.luPaneI ?? -1), folder: libFolderOf(id)};
      const host = document.createElement('div');
      host.innerHTML = view.noteReadShell({esc, crumb: crumbOf(id)});
      const inner = host.firstElementChild;
      readEl = inner; // 칸에 얹는 것은 읽기 틀 하나
      view.paintNoteRead(inner, cur, {rt, esc, isCurrent: () => !!reading && reading.id === id && readEl === inner});
      const title = inner.querySelector('.lu-nr-crumb-i:last-child'); if (title) title.textContent = String(cur.title || '노트');
      inner.addEventListener('click', e => {
        if (e.target.closest('[data-lu-nr-back]')) { e.preventDefault(); closeRead({focus: true}); return; }
        if (e.target.closest('[data-lu-nr-edit]')) { e.preventDefault(); void openEditor(reading?.id); }
      });
      inner.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.defaultPrevented || e.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
        e.preventDefault(); e.stopPropagation(); closeRead({focus: true});
      });
      if (globalThis.window?.KPTURouter?.current === 'library') readLayer = window.KPTURouter?.layer?.open('library-note-read', {reopen: () => void openRead(id), close: () => { readLayer = null; closeRead({fromBack: true}); return true; }}) || null;
      render(); // 다 채운 틀을 칸에 한 번에 얹는다
    } catch { notify('노트를 열지 못했어요. 다시 시도해 주세요.', {error: true, record: false}); if (reading?.id === id) closeRead(); }
    finally { if (readPending === id) readPending = null; }
  }
  function closeRead({fromBack = false, focus = false, keepLayer = false} = {}) {
    if (!reading) return;
    const was = reading, layer = readLayer; reading = null; readEl = null; ++readSeq;
    if (!keepLayer) { readLayer = null; if (!fromBack) layer?.close(); }
    render();
    const y = was.scroll;
    requestAnimationFrame(() => {
      if (Number.isFinite(y)) window.scrollTo?.({top: y, behavior: 'instant'});
      const el = rowEl(was.id) || (was.back?.isConnected ? was.back : null);
      if (focus || fromBack) el?.focus({preventScroll: true});
    });
  }
  // library-upload.js 그리기 끝: 지금 읽는 노트가 있으면 내용 칸(box, 두 칸이면 그 폴더 칸)을 읽기 칸으로 바꾼다. 못 얹으면(잠김·삭제·다른 폴더로 이동) 닫는다.
  // ctx: {two: 두 칸 보기인가, folder: 한 칸 보기에서 지금 들어간 업무 자료 폴더(없으면 null), loose: 칸 구조가 없는 화면(찾는 중 등) — 폴더 대조 없이 목록 자리에 얹음}
  function placeRead(box, {two = false, folder = null, loose = false} = {}) {
    if (!reading || !readEl) return false;
    const n = byNote(reading.id);
    if (!ready || !n || gone.has(reading.id) || lock.noteHidden(n)) { closeRead(); return false; }
    const at = libFolderOf(reading.id) ?? null;
    let host = box;
    if (two) {
      const panes = [...box.querySelectorAll('[data-lu-pane-i]')], mine = panes.filter(p => (p.dataset.luPaneFolder || null) === at);
      host = mine.find(p => Number(p.dataset.luPaneI) === reading.pane) || mine[0] || null;
    } else if (!loose && (folder ?? null) !== at) host = null;
    if (!host) { closeRead(); return false; }
    host.replaceChildren(readEl);
    if (reading.focusNow) { reading.focusNow = false; readEl.focus({preventScroll: true}); }
    return true;
  }

  // 이름 바꾸기(F2): 그 줄 제목 자리가 입력칸(파일 줄과 같은 모양). Enter·바깥 = 저장, Esc = 취소. 저장은 노트 제목만(판 확인).
  let renaming = null;
  async function patchTitle(id, title) {
    const {validateNoteTitle} = await import('./basket-data.js');
    const clean = validateNoteTitle(title), ws = enc(workspace()), base = `/rest/v1/app_notes?id=eq.${enc(id)}&workspace_id=eq.${ws}&kind=eq.note`;
    const now = await api(`${base}&select=id,updated_at,title`);
    if (!Array.isArray(now) || now.length !== 1) throw new Error('노트를 찾지 못했어요.');
    const saved = await api(`${base}&updated_at=eq.${enc(now[0].updated_at)}&select=id,title,updated_at`, {method: 'PATCH', prefer: 'return=representation', body: {title: clean, updated_at: new Date().toISOString()}});
    if (!Array.isArray(saved) || saved.length !== 1) throw new Error('노트가 그사이 바뀌었어요. 다시 해 주세요.');
    const n = byNote(id); if (n) Object.assign(n, {title: saved[0].title, updated_at: saved[0].updated_at});
    return now[0].title;
  }
  function rename(id) {
    const el = rowEl(id), title = el?.querySelector('.lu-row-title'), n = byNote(id);
    if (!el || !title || !n || renaming) return;
    const before = String(n.title || ''), input = document.createElement('input');
    input.type = 'text'; input.className = 'lu-rename-input'; input.value = before || title.textContent; input.setAttribute('aria-label', '노트 제목'); input.autocomplete = 'off';
    let done = false;
    const finish = (save, refocus = false) => {
      if (done) return; done = true; renaming = null;
      const value = input.value.trim();
      if (input.isConnected) input.replaceWith(title);
      if (refocus && el.isConnected) el.focus({preventScroll: true});
      if (!save || !value || value === before) return;
      title.textContent = value;
      patchTitle(id, value).then(old => {
        render();
        notify('이름을 바꿨어요', {undo: async () => { try { await patchTitle(id, old); render(); } catch { notify('되돌리지 못했어요.', {error: true, record: false}); } }});
      }).catch(error => { title.textContent = before; render(); notify(error?.message || '이름을 바꾸지 못했어요.', {error: true, record: false}); });
    };
    for (const type of ['click', 'dblclick', 'pointerdown', 'mousedown']) input.addEventListener(type, e => e.stopPropagation());
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); finish(true, true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false, true); }
    });
    input.addEventListener('blur', () => finish(input.isConnected));
    title.replaceWith(input); renaming = {id};
    input.focus({preventScroll: true}); input.select();
  }

  // 폴더로 옮기기…: 업무 자료 폴더 고르기 창 그대로. 고른 폴더의 거울 노트 폴더 id로 노트 metadata.folder_id를 바꾼다(맨 위 = '업무 메모').
  async function moveTo(id, libFolderId) {
    const n = byNote(id), m = state.mirror;
    const target = libFolderId ? m.mirrorOf.get(libFolderId) : m.rootId;
    if (!n || !target) { notify('그 폴더에는 아직 노트를 넣을 수 없어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false}); return false; }
    const name = String(state.folders.find(f => f.id === target)?.name || '');
    const fromId = n.metadata?.folder_id || null, fromName = String(state.folders.find(f => f.id === fromId)?.name || '');
    if (fromId === target) return true;
    const {setNoteFolderRef} = await import('./basket-data.js');
    const keep = n.metadata;
    n.metadata = {...(keep || {}), folder_id: target, folder: name}; render();
    try { await setNoteFolderRef({id}, {id: target, name}, rt); }
    catch (error) { n.metadata = keep; render(); notify(error?.message || '노트를 옮기지 못했어요.', {error: true, record: false}); return false; }
    notify('노트를 옮겼어요', {undo: async () => {
      const now = byNote(id); if (!now) return;
      const was = now.metadata; now.metadata = {...(was || {}), folder_id: fromId, folder: fromName}; render();
      try { await setNoteFolderRef({id}, fromId ? {id: fromId, name: fromName} : null, rt, {fromId: target}); }
      catch { now.metadata = was; render(); notify('되돌리지 못했어요.', {error: true, record: false}); }
    }});
    return true;
  }
  // 끌어 놓기(LIBDRAG112): 업무 자료 폴더 libFolderId(null = 맨 위 '업무 메모')에 놓을 수 있나 — 짝 노트 폴더가 있고 지금 자리와 다를 때만.
  function canMoveTo(id, libFolderId) {
    const n = byNote(id), m = state.mirror;
    if (!n || gone.has(id) || !m.on) return false;
    const target = libFolderId ? m.mirrorOf.get(libFolderId) : m.rootId;
    return !!target && (n.metadata?.folder_id || null) !== target;
  }
  async function move(id, anchor) {
    const d = row(id); if (!d) return;
    const {openFolderSheet} = await import('./folder-dest-sheet.js');
    const mirrored = new Set(state.mirror.mirrorOf.keys());
    openFolderSheet({anchor: anchor?.isConnected ? anchor : rowEl(id), title: `'${d.title}' 옮길 곳`, rootName: '업무 자료', folders: () => folders(), current: d.libFolderId || null, start: d.libFolderId || null,
      allowRoot: true, blocked: fid => fid === null || mirrored.has(fid) ? '' : '이 폴더는 노트 쪽이 아직 맞춰지지 않았어요',
      onGo: fid => moveTo(id, fid || null)});
  }

  // 삭제: 노트 휴지통(묻지 않고 바로 빠짐 + '휴지통으로 옮겼어요 · 되돌리기' — 노트 화면과 같은 길, 아래 trashWorkNote).
  async function remove(id) {
    if (!byNote(id) || gone.has(id)) return;
    gone.add(id); render();
    const ok = await trashWorkNote(id, rt);
    if (ok) state.notes = state.notes.filter(n => n.id !== id);
    gone.delete(id); render();
  }

  // FOLDSORT2 [이름 순으로 정리]: 업무 자료 폴더 libFolderId 바로 안 노트 줄(보이는 것만 — 잠긴 폴더 노트는 손대지 않음) [{id, title, order}].
  const inFolder = libFolderId => rows(folders()).docs.filter(d => d.libFolderId === libFolderId).map(d => ({id: d.id, title: d.title, order: d.order ?? null}));
  // 노트 순서 값 쓰기: 노트 화면 '내가 정한 순서'와 같은 칸·같은 길(basket-data.js setNoteOrder — 읽고-지키며-쓰기, 고친 날은 그대로). null = 값 비움(되돌리기).
  async function setOrder(id, order) {
    const n = byNote(id); if (!n) throw new Error('노트를 찾지 못했어요.');
    const {setNoteOrder} = await import('./basket-data.js');
    const saved = await setNoteOrder(n, order, rt);
    if (saved && typeof saved === 'object') Object.assign(n, {metadata: saved.metadata ?? n.metadata, updated_at: saved.updated_at ?? n.updated_at});
    return true;
  }

  function act(kind, id, anchor) {
    if (kind === 'open') void openRead(id, anchor);
    else if (kind === 'rename') rename(id);
    else if (kind === 'move') void move(id, anchor);
    else if (kind === 'view') void viewWorkNote(id, rt);
    else if (kind === 'delete') void remove(id);
  }
  return {canCreate, create, newLabel: NEW_NOTE_LABEL, load, rows, rowHtml, menuHtml, act, open: openRead, edit: openEditor, placeRead, closeRead, reading: () => reading?.id || null, rename, remove, moveTo, canMoveTo, inFolder, setOrder, title: id => String(byNote(id)?.title || ''), has: id => !!byNote(id) && !gone.has(id), libFolderOf, ready: () => ready, waiting: () => loading,
    renaming: () => !!renaming};
}

// ---- 노트 줄 동작(업무 자료 목록·조직·사업영역 상세가 같이 쓴다, WORKNOTE PR-3·PR-4) ----
// 열기: 지금 화면 위 노트 창(note-window.js openNoteEditWindow). 저장은 기존 노트 길(saveNoteDoc 판 확인), 사진·파일 넣기는 노트 첨부 길(basket-upload.js).
let opening = false;
// onSaved(saved) = 저장할 때마다. onClose({saved}) = 닫힐 때 한 번, saved는 '이 창에서 한 번이라도 저장됐나'(저장 뒤 더 쓴 글을 버리고 닫아도 참 — 화면은 다시 읽어야 한다).
// onSavedLate() = 저장 답이 오기 전에 창을 닫았고 그 뒤 저장이 된 때(이슈 4795: 이때 아무도 화면을 다시 그리지 않아 옛 글이 남았다). 그 저장이 실패하면 여기서 알린다(창이 없어 달리 볼 곳이 없음).
export async function openWorkNote(id, {rt = globalThis.window?.KPTURuntime, onSaved = () => {}, onSavedLate = () => {}, onClose = () => {}, onMissing = () => {}} = {}) {
  if (opening || !id) return;
  opening = true;
  try {
    const [data, body, win, upl, links] = await Promise.all([import('./basket-data.js'), import('./note-body.js'), import('./note-window.js'), import('./basket-upload.js'), import('./note-links.js')]);
    let cur = await data.readNoteDoc(id, rt), everSaved = false, closed = false;
    if (!cur) { notify('노트를 찾지 못했어요. 이미 삭제됐을 수 있어요.', {error: true, record: false}); await onMissing(); return; }
    if (lock.noteHidden(cur)) { lock.askHere?.({title: '잠김'}); return; }
    const value = await body.startValue(cur);
    const upload = async (files, {more = false} = {}) => {
      const batch = upl.createUploadBatch(id, cur.attachments || []);
      batch.entries = [...files].map(file => ({file, kind: 'pending', label: '대기'}));
      const sent = await upl.uploadNoteFiles(id, batch, {rt, photoText: more ? 'hold' : 'later'});
      cur = (await data.readNoteDoc(id, rt)) || cur;
      const added = Array.isArray(sent?.added) ? sent.added : null;
      return added ? {attachments: cur.attachments || [], added} : (cur.attachments || []);
    };
    win.openNoteEditWindow({value, title: String(cur.title || ''), photos: body.notePhotos({rt, getNote: () => cur, upload}), files: body.noteFiles({getNote: () => cur, upload}),
      noteLinks: links.withSubnotes(links.windowNoteLinks({rt, self: () => id}), {rt, parent: () => cur, say: text => notify(text, {record: false})}),
      save: async (next, text, extra) => {
        try {
          const saved = await data.saveNoteDoc(id, {title: String(extra?.title || '').trim() || data.noteTitleFromText(text) || '노트', raw_text: text, doc: next, version: cur.updated_at}, rt);
          cur = {...cur, ...saved}; everSaved = true; onSaved(saved);
          if (closed) onSavedLate();
          return {ok: true, message: '저장했어요'};
        } catch (error) {
          if (closed) notify('노트를 저장하지 못했어요. 다시 열어 수정해 주세요.', {error: true, record: false});
          return {ok: false, message: error?.message || '저장하지 못했어요.'};
        }
      },
      onClose: result => { closed = true; onClose({...result, saved: everSaved}); }});
  } catch { notify('노트를 열지 못했어요. 다시 시도해 주세요.', {error: true, record: false}); }
  finally { opening = false; }
}
// 노트에서 보기: 노트 화면 그 노트로.
export async function viewWorkNote(id, rt = globalThis.window?.KPTURuntime) {
  const {openNote} = await import('./source-open.js');
  await openNote(id, {rt});
}
// 삭제: 노트 휴지통 + 되돌리기(노트 화면과 같은 길). 휴지통에 들어갔으면 true.
export async function trashWorkNote(id, rt = globalThis.window?.KPTURuntime) {
  let result;
  try { const {deleteNoteOriginal} = await import('./basket-record-delete.js'); result = await deleteNoteOriginal(id, {rt, trash: true, confirmed: true}); }
  catch { result = {status: 'failed'}; }
  if (result?.status === 'deleted') return true;
  notify(result?.message || '노트를 삭제하지 못했어요. 다시 시도해 주세요.', {error: true, record: false});
  return false;
}
