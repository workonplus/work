// ED③ 노트 화면: the note's big window in the new editor (ed-window.js), for a new note ([크게] on the note input, PC top line [+ 추가] →
// [노트]) and for [큰 창에서 수정]. The window saves nothing itself: the save goes to the existing owner-RLS note paths
// (createNoteDoc, or the note screen's own save for an edit).
//   New note: a title row (title box + optional [폴더 ▾]) above the text, [📎 첨부] under it (the note input's own file batch or this
//   window's), [넣기] → [사진]·[파일] (NOTE-파일그림넣기: they wait in this window until the save, then go up as the new note's own
//   attachments and stay in the text: note-pending-media.mjs), and the markdown line shortcuts.
//   There is no [업데이트 | 노트] switch here: an update is written from the update input (차이 — PR 본문).
//   NOTE-주소로 가져오기: under the title row, an address row [주소 | 가져오기] (importRow). It makes an address-only note at once and reads the
//   page in the background (note-import.js); it is not this window's save.
import {holdToast as kptuHoldToast} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {openEdWindow} from './ed-window.js';
import {createNoteDoc, noteDayValue, noteTitleFromText, readNoteDoc, saveNoteDay, saveNoteDoc, setNoteFolderRef} from './basket-data.js';
import {seoulDateKey} from './meeting-time.js';
import {createUploadBatch, mountBasketPicker, fileTitle, sendNoteBehind} from './basket-upload.js';
import {NOTE_TEXT_MAX, NOTE_PHOTOS_MAX} from './note-doc.mjs';
import {requestNoteAiTitle} from './note-ai-title.js';
import {oneLine} from './input-draft-model.mjs';
import {takeKept} from './input-draft.js';
import {paintNoteProps} from './note-props.js'; // 새 노트 창 속성 줄: 노트 열기와 같은 부품 하나(요청 4327번)
import {WAIT_PREFIX, waitingSrcs, swapWaiting} from './note-pending-media.mjs';
import {toPlain} from './ed-text.mjs';
import {mountUploadRows} from './upload-progress.js'; // UI-올리기진행표시: 저장 뒤 올라가는 글 안 사진·파일의 막대 + %
import {iconNode} from './tree-icons.js';
import {readImportUrl} from './note-import-model.mjs'; // NOTE-주소로 가져오기: 주소 칸 앞 확인(읽기·저장은 note-import.js가 뒤에서)
import {plainErrorText, placeSubnotes, subnoteIdsIn} from './note-subnote-model.mjs';
import {windowNoteLinks, withSubnotes} from './note-links.js'; // 요청 4981: '[['·[넣기 ▾] › 노트 연결·하위 노트의 재료 한 곳
import {viewPrefs} from './view-prefs.js'; // NOTE-블록모드찾기: 새 노트 [블록 모드]의 내 기본값(view_prefs.note_blocks, 서버 저장)

export function toast(message) {
  const box = document.querySelector('#toast'); if (!box) return;
  box.textContent = message; kptuHoldToast(box);
}
// [📎 첨부] row under the text: the basket picker part on a file batch. Returns {node, picker, pending(), sent}.
// going(job): UX-먼저묻고뒤에처리 — files already saved and now going up behind the screen for this row's note or update
// (the shared upload rows: bar · % · ✕, a failure with [다시]); the chosen-file list above shows only what is not saved yet.
// existing: 같은 자료 안내의 [있는 자료 붙이기](DUP1, 요청 3969) — 노트 창만 켠다(글을 먼저 저장하고 그 노트 id로 붙임).
export function attachRow({id, getBatch, isBusy, say, going = null, existing = false}) {
  const node = document.createElement('div'), pickerHost = document.createElement('div'), files = document.createElement('div');
  node.dataset.edwAttach = ''; files.dataset.edwAttachFiles = '';
  node.append(pickerHost, files);
  let sent = null;
  if (going) { const host = document.createElement('div'); host.dataset.edwAttachSent = ''; node.append(host); sent = mountUploadRows(host, {has: going}); }
  const picker = mountBasketPicker(pickerHost, {id, filesHost: files, dropTarget: node, getBatch, isBusy, onChange: () => say(''), onError: say, existing});
  return {node, picker, sent, pending: () => getBatch().entries.filter(entry => entry.kind !== 'success').length};
}
// S48-30 잘림: 폴더 이름은 8글자까지 다 보이고 그보다 길면 뒤를 '…'로 줄인다(▾는 늘 보임). 버튼은 줄어들지 않고 제목 칸이 양보한다(ed-window.css).
export const shortFolder = name => { const chars = [...String(name || '')]; return chars.length > 8 ? chars.slice(0, 8).join('') + '…' : chars.join(''); };
// FORGET-노트고르기: target(note-pick.js createNoteTarget)이 있으면 줄 맨 앞에 [새 노트 ▾], 그다음 [폴더 ▾]·제목 칸·'📁 폴더 · 끝에 더함',
// 줄 아래 고른 노트의 흐린 마지막 두 줄(target.tail). 제목 칸은 새 노트일 때만, [폴더 ▾]는 새 노트와 가족 '잊지 말기' 노트일 때만 보인다.
// S71-65: the title row is the title box and [폴더 ▾] only (노트 서식 is [넣기 ▾] › [서식] on the editor's row, openNoteWindow forms).
// NOTE-새노트날짜: 새 노트의 '노트 날짜' 칸(정보 줄과 같은 공용 날짜 칸 '12.27 (일) ▾', 누르면 달력). 처음은 창을 연 날.
// picked() = 직접 고른 날('' = 고르지 않음, 쓰던 글에 남는 값), day() = 지금 보이는 날. 비우면 보이던 날로 되돌린다.
function dayField(first = '') {
  const opened = seoulDateKey(new Date());
  let picked = noteDayValue(first) ? first : '';
  const node = document.createElement('span'), input = document.createElement('input');
  const day = () => picked || opened, paint = () => { input.value = day(); };
  node.className = 'edw-day'; // 보이는 글자·폭은 공용 날짜 칸(date-field.js의 관찰자)이 화면이 그려지기 전에 붙인다
  input.type = 'date'; input.dataset.edwDay = ''; input.dataset.enterField = 'off'; input.setAttribute('aria-label', '노트 날짜'); input.title = '노트 날짜';
  paint(); node.append(input);
  input.addEventListener('change', () => { if (noteDayValue(input.value)) { if (input.value !== day()) picked = input.value; } else paint(); });
  return {node, day, picked: () => picked};
}
function titleRow({value = '', folder = null, target = null, day = null, placeholder = '제목(비우면 첫 줄)'}) {
  const row = document.createElement('div'); row.className = 'edw-title-row';
  const label = document.createElement('label'); label.className = 'a11y-only'; label.htmlFor = 'edwNoteTitle'; label.textContent = '노트 제목';
  const input = document.createElement('input');
  input.id = 'edwNoteTitle'; input.type = 'text'; input.autocomplete = 'off'; input.dataset.edwTitle = ''; input.value = value;
  input.placeholder = placeholder; input.setAttribute('enterkeyhint', 'next'); input.dataset.enterField = 'off';
  let button = null;
  if (folder) {
    button = document.createElement('button'); button.type = 'button'; button.dataset.edwFolder = ''; button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => folder.open(button));
  }
  if (target) row.append(label, target.button, ...(button ? [button] : []), input, target.info);
  else row.append(label, input, ...(button ? [button] : []), ...(day ? [day.node] : []));
  if (day) row.classList.add('has-day'); // 폰은 제목 한 줄 + 폴더·날짜 한 줄(ed-window.css)
  const paint = () => { if (button) { const name = folder.label?.() || '폴더 없음'; button.textContent = shortFolder(name) + ' ▾'; button.title = '노트 폴더: ' + name; } };
  folder?.watch?.(paint);
  paint();
  let node = row;
  if (target) {
    node = document.createElement('div'); node.className = 'edw-head-wrap';
    node.append(row, target.tail);
    const sync = () => {
      const kind = target.get().kind;
      input.hidden = kind !== 'new'; label.hidden = kind !== 'new';
      if (button) button.hidden = kind === 'note';
    };
    target.watch(sync); sync();
  }
  return {row: node, input, paint};
}

// NOTE-주소로 가져오기 2단계(안 A, 시안 docs/design/mockups/note-import-by-url.html): 새 노트 창 제목 줄 아래 주소 칸 [주소 | 가져오기].
// 이 줄은 모양만 만든다: 누르면 run(주소 글자)를 부른다. 주소 칸의 Enter도 [가져오기]다(저장이 아님).
// NOTE-파일로노트(사용자 결정 2026-12-10 가 D): 같은 줄 끝 [파일] — PDF·한글(HWP·HWPX)을 골라 원문 그대로 노트 나무로 만든다(doc-note-import.js, 뒤에서).
function importRow({run, runFile}) {
  const node = document.createElement('div'); node.className = 'edw-import-row'; node.dataset.edwImport = '';
  const label = document.createElement('label'); label.className = 'a11y-only'; label.htmlFor = 'edwNoteUrl'; label.textContent = '가져올 글의 주소';
  const input = document.createElement('input');
  input.id = 'edwNoteUrl'; input.type = 'url'; input.inputMode = 'url'; input.autocomplete = 'off'; input.autocapitalize = 'off'; input.spellcheck = false;
  input.dataset.edwUrl = ''; input.dataset.enterField = 'off'; input.placeholder = '주소를 넣으면 글을 가져와요 (https://…)'; input.setAttribute('enterkeyhint', 'go');
  const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary'; button.dataset.edwImportRun = ''; button.textContent = '가져오기';
  const file = document.createElement('button'); file.type = 'button'; file.className = 'secondary'; file.dataset.edwImportFile = ''; file.textContent = '파일';
  file.title = 'PDF·한글(HWP·HWPX) 파일로 노트 만들기'; file.setAttribute('aria-label', 'PDF·한글 파일로 노트 만들기');
  node.append(iconNode('link', {size: 16}), label, input, button, file);
  button.addEventListener('click', () => run());
  file.addEventListener('click', () => runFile());
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
  return {node, input, button};
}

// NOTE-파일그림넣기: [사진]·[파일] in a new note (no id yet). A chosen file waits in this window's memory under a waiting id; a picture
// shows from the device's own copy (a blob address of this page, never sent anywhere). Nothing goes up until the note is saved.
const WAIT_MAX_BYTES = 100 * 1024 * 1024;
export function waitingMedia() {
  const kept = new Map();
  let n = 0;
  const keep = (file, picture) => {
    if (!file?.size) throw new Error('빈 파일은 넣을 수 없어요.');
    if (file.size > WAIT_MAX_BYTES) throw new Error('파일은 100MiB까지 넣을 수 있어요.');
    const src = `${WAIT_PREFIX}${++n}_${Math.random().toString(36).slice(2, 8)}`;
    kept.set(src, {file, url: picture ? URL.createObjectURL(file) : null});
    return src;
  };
  return {
    // scan: [넣기] → [문서 스캔] (S69-98 NOTE-에버노트 ⑥) — the straightened picture waits here like any other picture.
    photos: {max: NOTE_PHOTOS_MAX, scan: true, async add(file) { return {src: keep(file, true)}; }, async url(src) { return kept.get(src)?.url || null; }},
    files: {
      async add(file) { return {src: keep(file, false), name: file.name || '파일', size: file.size || null}; },
      open(src) {
        const file = kept.get(src)?.file; if (!file) return;
        const url = URL.createObjectURL(file);
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
    },
    file: src => kept.get(src)?.file || null,
    has: file => [...kept.values()].some(entry => entry.file === file),
    preview: file => [...kept.values()].find(entry => entry.file === file)?.url || null,
    clear() { for (const entry of kept.values()) if (entry.url) URL.revokeObjectURL(entry.url); kept.clear(); },
  };
}
// BIZ-저장먼저닫기 2차(S59-8): after the new note is made, its waiting pictures·files (in the text's order) and the [📎 첨부] files go up behind
// the screen as one batch on the note's line (basket-upload.js sendNoteBehind) — the window is already closed. Each waiting file that went up has
// its id swapped into the text, and the text is written once more after the uploads — only while the note's letters are still the ones this save
// wrote (an edit made meanwhile is never overwritten; the files then stay under the note). A file that did not go up leaves the text without it
// and the bottom line offers [다시 올리기]; a later success puts it back in its place the same way. Returns true when something was sent.
export function sendNewNoteFiles(note, {value, letters, media, waits, files = [], rt = window.KPTURuntime, aiTitle = false}) {
  const batch = createUploadBatch(note.id, note.attachments || []), placed = new Map(), swap = {};
  let lost = 0;
  for (const src of waits) {
    const file = media.file(src);
    if (!file) { lost++; continue; }
    const entry = {file, kind: 'pending', label: '대기'};
    placed.set(entry, src); batch.entries.push(entry);
  }
  batch.entries.push(...files);
  if (!batch.entries.length) { if (aiTitle) void requestNoteAiTitle(note.id, {rt}); return false; }
  // Which attachment each waiting file became: the upload adds one attachment per file, in order.
  const known = new Set(batch.attachments.map(f => f?.drive_file_id)), seen = new Set();
  const onChange = () => {
    const fresh = (batch.attachments || []).filter(f => f?.drive_file_id && !known.has(f.drive_file_id));
    for (const entry of batch.entries) {
      if (entry.kind !== 'success' || seen.has(entry)) continue;
      seen.add(entry);
      const made = fresh.shift(); if (!made) continue;
      known.add(made.drive_file_id);
      if (placed.has(entry)) swap[placed.get(entry)] = 'drive:' + made.drive_file_id;
    }
  };
  let written = letters, titled = !aiTitle;
  const finish = placed.size ? async () => {
    if (!Object.keys(swap).length) return '';
    const doc = swapWaiting(value, swap);
    try {
      const row = await readNoteDoc(note.id, rt);
      if (!row || row.raw_text !== written) throw new Error('note_changed');
      await saveNoteDoc(note.id, {title: row.title, raw_text: toPlain(doc), doc, version: row.updated_at}, rt);
      written = toPlain(doc);
      return lost ? `글 안 사진·파일 ${lost}개는 넣지 못했어요.` : '';
    } catch {
      return '글 안 자리를 맞추지 못했어요. 사진·파일은 노트 아래에 있어요.';
    }
  } : null;
  void sendNoteBehind(note.id, batch, {rt, onChange, finish, textChanged: () => written !== letters,
    done: () => { if (!titled) { titled = true; void requestNoteAiTitle(note.id, {rt}); } }});
  return true;
}

// 새 노트를 만든 뒤 할 일 하나(큰 창 run과 FORGET-노트작은창 작은 창이 같은 길): AI 요약 제목(서버가 정함, 기다리지 않음) + 고른 폴더에 넣기.
// NOTE-탐색기 후속 ⑤: 폴더에 넣는 일은 noteFolder.put(note-folder-pick.js, setNoteFolderRef 한 길)이 한다. 반환: '' 또는 알림 글.
// aiTitle: false면 AI 요약 제목은 부른 곳이 나중에 부른다(BIZ-저장먼저닫기 2차 — 글 속 사진·파일이 뒤에서 올라가 자리를 맞춘 뒤).
export async function finishNewNote(note, {rt = window.KPTURuntime, noteFolder = null, aiTitle = true} = {}) {
  if (aiTitle) void requestNoteAiTitle(note.id, {rt}); // NOTE-탐색기 ③: 사진·파일 글 쓰기 뒤에 불러(같은 노트를 두 번 고치지 않게).
  if (noteFolder?.write && noteFolder.get?.() && noteFolder.put) {
    try { await noteFolder.put({id: note.id}); }
    catch { return `노트는 저장했지만 '${noteFolder.label()}' 폴더에 넣지 못했어요. 노트 ⋯의 [폴더로 옮기기]로 옮겨 주세요.`; }
  }
  return '';
}
// A new note. text: the note input's letters (kept as written). upload: the note input's own batch {getBatch, isBusy, onChange, reset}
// (optional). noteFolder: {label(), open(trigger)} (optional; note-folder-pick.js, or the note screen's own). With write:true and get() the window
// puts the new note into the chosen folder itself after the save (noteFolder.put: the same setNoteFolderRef write as the note screen); without it the opener does.
// onClose({saved, text}) — saved = {kind:'note', id} after a save (FORGET-노트고르기: + folderName, added = 기존 노트 끝에 더함).
// NOTE-주소로 가져오기: saved.imported = true — [가져오기]로 만든 노트(폴더는 만들 때 이미 넣었다. 글은 뒤에서 채워진다).
// FORGET-노트고르기 target (note-pick.js createNoteTarget, optional): [새 노트 ▾] in front of the title row. When an existing note (or the family
// '잊지 말기' note) is chosen, [저장] does not make a new note: it hands the written text to target.save({value, text, heading}) → {noteId, folderName,
// message?} (the existing append path that adds it as paragraphs at the end of that note, guarded by the version it read). A family target
// (target.family) always saves through target.save (a new family note too: kept out of AI material), and has no [📎 첨부]·사진·파일.
// NOTE-목록에파일놓기: dropped = files dropped on the note list (they go into this window's own batch through the same picker add as [📎 첨부]:
// the same size limit and the same-file question), heading = the title box's first value; the cursor then starts in the text.
// S69-97 노트 서식(S71-65 → V91-NM1: [넣기 ▾] › [서식 불러오기], only a window for a new note, not one adding to an existing note).
// A picked form goes into the text (an empty text: the form as it is; else after what is written) and its name into an empty title box.
// NOTE-블록모드찾기 blocks: true = the editor's [블록 모드] for a new note (no target). Before the save it starts from, and changes, my default
// (view_prefs.note_blocks, as the note screen's own switch does); the save keeps the state then on the new note (metadata.block_edit).
// noteLinks(요청 4981): 여는 곳이 이미 읽어 둔 노트 목록 재료(노트 화면). 없으면 이 창이 처음 쓸 때 읽는다(note-links.js) — 어디서 열든 '[['가 된다.
// 하위 노트는 새 노트로만 저장하는 창(target 없음)에 있다: 상위 노트가 서버에 있어야 하므로 쓰던 글을 먼저 저장하고 하위 노트를 만든 뒤 이 창에서 이어 쓴다.
// 이 창의 노트는 하나(made)다: 서버 쓰기는 모두 한 줄(inLine)로 서서, 처음 한 번만 만들고 그 뒤([저장]·두 번째 하위 노트·닫기)는 그 노트를 고친다.
// 닫을 때 하위 노트나 저장이 끝나지 않았으면 끝난 뒤에 onClose를 부른다(late:true — 사용자는 이미 떠났으니 여는 곳은 화면을 옮기지 않는다. folder = 닫을 때의 폴더 id).
// 뒤로가기·저장 중 닫기는 그 뒤에 쓴 글까지 저장하고, ✕ › 저장하지 않고 닫기는 이미 저장된 노트가 남는다고 알린다.
// 닫힌 뒤 저장이 실패하면 글·노트·폴더를 이 탭 메모리(unsaved)에 두었다가 같은 창(title)을 다시 열 때 이어 쓴다(같은 노트를 고치므로 둘이 되지 않고, 폴더도 그때 것: noteFolder.set).
// day: 처음 노트 날짜('YYYY-MM-DD', 여는 곳이 받아 둔 쓰던 글의 날). onClose의 day = 직접 고른 날('' = 고르지 않음).
// onClose의 saved.subs = 이 창에서 만든 하위 노트 줄들. ok = [저장]이 끝났음, warning = 저장은 됐지만 알릴 글(폴더에 못 넣음 등).
// quiet: 저장 알림을 여는 곳이 띄운다(맨 위 [+ 추가] '저장됨 · [열기]').
// 속성 줄(NPSHEET, 요청 4327번, 설계 docs/design/note-props-sheet.md 7절): props = {initial, entries(folderId, values) → [{prop, value}], next(prop) → 다음 번호 글,
// taken(prop, value) → 이미 있는 번호면 참}을 주면 [폴더 ▾] 줄 아래에 그 폴더(물려받은 칸 포함)의 속성 줄을 노트 열기와 같은 부품(paintNoteProps)으로 그린다.
// 노트가 아직 없으니 값은 이 창 안 초안에만 담고(서버·기기 저장 없음), '번호' 칸은 처음 보일 때 다음 번호를 미리 채운다(고칠 수 있고 같은 번호는 칸에서 막는다).
// [폴더 ▾]를 바꾸면 그 폴더 칸 세트로 다시 그리고 같은 칸 id 값은 남는다. 값은 onClose의 props(저장했으면 saved.props도)로 여는 곳에 넘기고, 서버 저장은 여는 곳이 한다.
const unsaved = [];
const SAVE_FAIL = '저장하지 못했어요. 다시 눌러 주세요.';
export function openNoteWindow({text = '', title = '새 노트', rt = window.KPTURuntime, upload = null, noteFolder = null, target = null, dropped = null, heading: firstHeading = '', blocks = false, noteLinks = null, resume = null, day: firstDay = '', props: propsOf = null, quiet = false, onClose = () => {}} = {}) {
  const owner = rt.session.read()?.user?.id;
  const place = `${owner}/${rt.context?.read?.()?.workspace?.id || ''}/${title}`, plain = !upload && !target;
  const heldAt = plain && !dropped && !text && !resume ? unsaved.findIndex(u => u.place === place) : -1;
  let held = heldAt < 0 ? null : unsaved.splice(heldAt, 1)[0];
  // INPUT-쓰던글임시저장: 이 탭 메모리에 둔 글(여는 곳이 준 text, 또는 위 held)이 '쓰던 글'로도 남아 있으면 같은 글로 이어 쓴다. 그 줄에서 이미 이어 썼거나 버린 글은 다시 꺼내지 않는다.
  const kept = !plain || resume ? null : takeKept('note', held ? toPlain(held.value) : text);
  if (kept?.gone) { text = ''; firstDay = ''; if (!held?.made) held = null; }
  resume ||= kept?.resume || null;
  if (held && 'folder' in held) noteFolder?.set?.(held.folder?.id || null); // 이슈 4988번의 4번: 이어 쓰는 노트는 그때의 폴더 그대로(지금 보는 폴더로 옮기지 않는다)
  let own = upload ? null : held?.own || createUploadBatch(), saved = null, busy = false, handle = null, made = held?.made || null, line = null, last = null;
  const subs = held?.subs || [];
  if (made) saved = {kind: 'note', id: made.id, subs};
  const media = held?.media || waitingMedia();
  const inLine = fn => { const mine = line = (line || Promise.resolve()).then(fn, fn); const off = () => { if (line === mine) line = null; }; mine.then(off, off); return mine; };
  const batch = () => upload ? upload.getBatch() : own;
  const say = message => handle?.say(message);
  const form = target ? null : {pick: async button => {
    const [{pickTemplate}, {joinTemplate}] = await Promise.all([import('./note-templates.js'), import('./note-templates-model.mjs')]);
    const got = await pickTemplate(button, {rt});
    const ed = handle?.editor;
    if (!got || !ed || handle?.closed) return;
    ed.setValue(joinTemplate(ed.getValue(), {doc: got.doc}));
    if (!head.input.value.trim()) head.input.value = got.name;
    ed.focus();
  }};
  // 노트 날짜는 새 노트로만 저장하는 창에만 둔다(기존 노트에 더하는 창·가족 노트 창에는 없음).
  const day = target ? null : dayField(held ? held.day || (made?.occurred_at ? seoulDateKey(new Date(made.occurred_at)) : '') : resume ? resume.body?.day : firstDay);
  const head = titleRow({value: held ? held.heading : resume?.body?.title || firstHeading, folder: noteFolder, target, day});
  const family = !!target?.family, custom = () => !!target && (family || !target.isNew());
  let blockOn = viewPrefs.get('note_blocks') === true;
  const blockSwitch = blocks && !target ? {on: blockOn, onToggle: on => { blockOn = !!on; viewPrefs.set('note_blocks', blockOn, {rejectable: true}); }} : null;
  // The title box's Enter goes on to the text (it is not a save).
  head.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); handle?.editor?.focus(); } });
  // DUP1: 이 창의 첨부 묶음일 때만 [있는 자료 붙이기](빠른 입력칸 묶음은 그 칸의 다른 저장 길로도 나가므로 끄고 둔다).
  const files = attachRow({id: 'edwNoteAttach', getBatch: batch, isBusy: () => busy || !!upload?.isBusy?.(), say: message => { upload?.onChange?.(); say(message); }, existing: !upload});
  // 저장을 누른 뒤 글 안 사진·파일이 새 노트의 첨부로 올라가는 동안: 첨부 줄 위에 같은 올리는 줄(사진은 흐린 미리보기 위 막대).
  const waitingHost = document.createElement('div');
  files.node.prepend(waitingHost);
  const waitingRows = mountUploadRows(waitingHost, {has: job => media.has(job.file), preview: job => media.preview(job.file)});
  // 기존 노트 끝에 더할 때는 [📎 첨부] 줄을 숨긴다(첨부는 새 노트일 때만).
  const syncFoot = () => { files.node.hidden = custom(); };
  target?.watch(syncFoot); syncFoot();
  // NOTE-주소로 가져오기: 주소 칸은 '새 노트만 쓰는 창'에만 둔다([새 노트 ▾]로 기존 노트·가족 노트를 고르는 창에는 없다).
  // [가져오기] = '주소만' 든 노트를 바로 만들고 글은 뒤에서 읽는다(note-import.js). 이 창에 쓰던 글이 없으면 창을 닫아 목록의 새 줄을 보이고,
  // 쓰던 글·제목·첨부가 있으면 창은 그대로 둔다(가져온 글은 따로 노트 하나 — 쓰던 글은 건드리지 않는다). 처리 중에 또 눌러도 줄 세운다.
  async function runImport() {
    if (rt.session.read()?.user?.id !== owner) { say('로그인 정보가 바뀌었어요. 다시 열어 주세요.'); return; }
    const typed = urlRow.input.value, checked = readImportUrl(typed);
    if (!checked.ok) { say(checked.message); urlRow.input.focus(); return; }
    urlRow.input.value = ''; say('');
    try {
      const {startNoteImport} = await import('./note-import.js');
      const folderId = noteFolder?.get?.() || null;
      const note = await startNoteImport({url: checked.url, folder: folderId ? {id: folderId, name: noteFolder.label()} : null, rt});
      if (!handle || handle.closed) return;
      if (handle.changed) { say('가져오는 중이에요. 끝나면 알려 드릴게요. 쓰던 글은 그대로예요.'); return; }
      saved = {kind: 'note', id: note.id, imported: true};
      handle.close();
    } catch (error) {
      if (handle?.closed) return;
      if (!urlRow.input.value) urlRow.input.value = typed;
      say(error?.message && /[가-힣]/.test(error.message) ? error.message : '가져오기를 시작하지 못했어요. 다시 눌러 주세요.');
    }
  }
  // NOTE-파일로노트: [파일] = 파일을 고르면 맨 위 노트를 바로 만들고 읽기·나누기·사진 올리기는 뒤에서 한다(창 닫기·쓰던 글 처리는 [가져오기]와 같다).
  async function runFile() {
    if (rt.session.read()?.user?.id !== owner) { say('로그인 정보가 바뀌었어요. 다시 열어 주세요.'); return; }
    const {pickDocFile, startDocNote} = await import('./doc-note-import.js');
    pickDocFile(async file => {
      say('');
      try {
        const folderId = noteFolder?.get?.() || null;
        const note = await startDocNote({file, folder: folderId ? {id: folderId, name: noteFolder.label()} : null, rt});
        if (!handle || handle.closed) return;
        if (handle.changed) { say('노트로 만드는 중이에요. 끝나면 알려 드릴게요. 쓰던 글은 그대로예요.'); return; }
        saved = {kind: 'note', id: note.id, imported: true};
        handle.close();
      } catch (error) {
        if (handle?.closed) return;
        say(error?.message && /[가-힣]/.test(error.message) ? error.message : '파일로 노트를 만들지 못했어요. 다시 해 주세요.');
      }
    });
  }
  const urlRow = target ? null : importRow({run: () => void runImport(), runFile: () => void runFile()});
  // 속성 줄: 초안(draftProps)은 이 창 안 변수. 번호 칸은 처음 보일 때 한 번만 미리 채운다(seen — 사용자가 비운 번호를 다시 채우지 않게).
  const propsBox = propsOf && !target && noteFolder?.get ? document.createElement('div') : null;
  let draftProps = propsOf?.initial && typeof propsOf.initial === 'object' ? {...propsOf.initial} : {};
  const seenAuto = new Set(Object.keys(draftProps));
  let propsMore = false; // 6개를 넘으면 노트 열기처럼 처음 4개 + [속성 n개 더](이 창을 연 동안만)
  function paintProps() {
    if (!propsBox) return;
    const folderId = noteFolder.get() || null;
    let entries = folderId ? propsOf.entries(folderId, draftProps) : [];
    let filled = false;
    for (const {prop} of entries) {
      if (prop.type !== 'autonum' || seenAuto.has(prop.id)) continue;
      seenAuto.add(prop.id);
      if (draftProps[prop.id] == null) { const next = propsOf.next?.(prop); if (next) { draftProps[prop.id] = next; filled = true; } }
    }
    if (filled) entries = propsOf.entries(folderId, draftProps);
    paintNoteProps(propsBox, {entries, note: {props: draftProps}, more: propsMore, onMore: () => { propsMore = true; paintProps(); }, taken: propsOf.taken || (() => false),
      save: async next => { draftProps = next && typeof next === 'object' ? next : {}; paintProps(); }});
  }
  // 고치던 속성 칸에 친 글이 있으면 그 값부터 초안에 담는다(칸을 떠나며 담김 — [저장]·닫기 직전에 부른다).
  const flushProps = () => { const el = document.activeElement; if (propsBox && el && propsBox.contains(el)) el.blur(); };
  if (propsBox) { propsBox.className = 'note-props edw-props'; propsBox.dataset.edwProps = ''; propsBox.setAttribute('role', 'group'); propsBox.setAttribute('aria-label', '속성'); paintProps(); }
  const headNode = urlRow || propsBox ? document.createElement('div') : head.row;
  if (headNode !== head.row) { headNode.className = 'edw-head-wrap'; headNode.append(head.row, ...(urlRow ? [urlRow.node] : []), ...(propsBox ? [propsBox] : [])); }
  async function addTo({value, typed, heading}) {
    if (waitingSrcs(value).length) return {ok: false, message: '기존 노트에 더할 때는 사진·파일을 넣을 수 없어요. 새 노트로 저장해 주세요.'};
    if (!String(typed || '').trim() && !(family && target.isNew() && heading.trim())) return {ok: false, message: '더할 내용을 써 주세요.'};
    busy = true;
    try {
      const result = await target.save({value, text: typed, heading});
      saved = {kind: 'note', id: result?.noteId || '', folderName: result?.folderName || '', added: !target.isNew()};
      toast(result?.message || (target.isNew() ? '노트로 저장했어요.' : '노트에 더했어요.'));
      return {ok: true};
    } catch (error) {
      return {ok: false, message: error?.message && /[가-힣]/.test(error.message) ? error.message : '저장하지 못했어요. 다시 눌러 주세요.'};
    } finally { busy = false; }
  }
  // 만들 때 보낼 날: 보이는 날이 오늘이면 보내지 않는다(만든 때가 그대로 노트 날짜). 창을 열어 둔 채 자정이 지났으면 보이던 날을 보낸다.
  const newDay = () => day && day.day() !== seoulDateKey(new Date()) ? day.day() : '';
  // 하위 노트를 만들며 먼저 저장한 뒤 날짜를 바꿨으면 정보 줄과 같은 길(saveNoteDay)로 맞춘다. 반환: '' 또는 알림 글.
  // 견주는 것은 노트를 만들 때 이 칸에 보이던 날(madeDay)이다: 서버 시각과 기기 날짜가 달라도 사용자가 만지지 않은 날짜는 고쳐 쓰지 않는다.
  let madeDay = made ? day?.day() : '';
  const dayMoved = note => !!day && !!note && day.day() !== madeDay;
  async function moveToDay(note) {
    if (!dayMoved(note)) return '';
    try { made = {...note, ...await saveNoteDay(note.id, {day: day.day(), version: note.updated_at}, rt)}; madeDay = day.day(); return ''; }
    catch { return '노트는 저장했지만 노트 날짜를 바꾸지 못했어요. 노트를 열어 노트 날짜에서 바꿔 주세요.'; }
  }
  // 노트 줄 한 번 쓰기: 처음이면 새 노트(made), 그 뒤로는 그 노트를 고친다. folder = 하위 노트의 상위로 먼저 저장할 때의 폴더({id, name}).
  async function writeNote({title: heading, raw_text, doc}, folder = null) {
    if (made) made = {...made, ...await saveNoteDoc(made.id, {title: heading, raw_text, doc: doc || null, version: made.updated_at}, rt)};
    else { const shown = day?.day(); made = await createNoteDoc({title: heading, raw_text, markdown: false, doc: doc || null, ...(folder ? {folder} : {}), ...(newDay() ? {day: newDay()} : {}), ...(blockSwitch ? {block_edit: blockOn} : {})}, rt); madeDay = shown; }
    saved = {kind: 'note', id: made.id, ...(subs.length ? {subs} : {})};
    return made;
  }
  let folderAt; // 닫힌 때의 폴더(그 뒤 사용자가 다른 폴더를 보아도 바뀌지 않게)
  const folderNow = () => { if (folderAt !== undefined) return folderAt; const id = noteFolder?.get?.() || null; return id ? {id, name: noteFolder.label()} : null; };
  // 먼저 저장한 뒤 [폴더 ▾]를 바꿨으면 이 노트와 하위 노트를 그 폴더(폴더 밖 포함)로 옮긴다. 반환: '' 또는 알림 글.
  async function moveToFolder(note) {
    if (!noteFolder?.get) return '';
    const folder = folderNow(), at = note.metadata?.folder_id || null;
    if (at === (folder?.id || null) || (folder && !/^[0-9a-f-]{36}$/i.test(folder.id))) return ''; // 폴더 표에 없는 옛 이름 폴더는 여는 곳이 맡는다
    try {
      for (const n of [note, ...subs]) { const got = await setNoteFolderRef(n, folder, rt); Object.assign(n, {metadata: got.metadata}); }
      return '';
    } catch { return '노트는 저장했지만 폴더를 바꾸지 못했어요. 노트 ⋯의 [폴더로 옮기기]로 옮겨 주세요.'; }
  }
  const bareOf = value => { const waits = waitingSrcs(value); return {waits, bare: waits.length ? swapWaiting(value, {}) : value}; };
  // 하위 노트의 상위가 될 이 노트: 아직 서버에 없으면 지금까지 쓴 글로 저장한다(글 안 사진·파일은 [저장] 때 올린다).
  const parentNote = () => inLine(async () => {
    if (made) return made;
    if (!handle?.editor || rt.session.read()?.user?.id !== owner) return null; // 그 사이 저장하고 닫혔으면 만들지 않는다
    const {bare} = bareOf(handle.editor.getValue()), letters = toPlain(bare), heading = head.input.value;
    return writeNote({title: heading.trim() ? heading : noteTitleFromText(letters) || '새 노트', raw_text: letters, doc: letters.trim() ? bare : null}, folderNow());
  });
  const supply = noteLinks || windowNoteLinks({rt}), linked = {...supply, self: () => made?.id || ''};
  const links = target ? linked : withSubnotes(linked, {rt, parent: parentNote, say: toast, made: subs});
  const run = sent => inLine(async () => (last = await runNow(sent)));
  async function runNow({value, text: typed}) {
    if (rt.session.read()?.user?.id !== owner) return {ok: false, message: '로그인 정보가 바뀌었어요. 다시 열어 주세요.'};
    flushProps();
    if (custom()) return addTo({value, typed, heading: head.input.value});
    const list = batch(), count = files.pending(), heading = head.input.value;
    if (count && (list.blocked || list.note_id)) return {ok: false, message: '앞선 글의 첨부 저장 결과를 먼저 확인해 주세요.'};
    // NOTE-파일그림넣기: waiting pictures·files are made first without their cards (they go in after the upload, sendNewNoteFiles).
    const {waits, bare} = bareOf(value), letters = waits.length ? toPlain(bare) : typed;
    if (!made && !letters.trim() && !heading.trim() && !count && !waits.length) return {ok: false, message: '제목이나 본문을 써 주세요.'};
    busy = true; files.picker.render();
    let warning = '';
    const early = !!made;
    try {
      const first = media.file(waits[0])?.name || list.entries.find(entry => entry.kind !== 'success')?.file?.name;
      let note = await writeNote({title: heading.trim() ? heading : noteTitleFromText(letters) || (made ? made.title : fileTitle(first)), raw_text: letters, doc: made || letters.trim() || waits.length ? bare : null});
      if (early) { const late = await moveToDay(note); note = made; warning = await moveToFolder(note) || late; }
      // BIZ-저장먼저닫기 2차(S59-8): 글이 저장되면 폴더에 넣고 창을 닫는다. 글 속 사진·파일과 [📎 첨부]는 그 노트의 뒤 줄에서 끝까지 올라간다(화면을 옮겨도).
      // 글 저장이 실패하면(위 createNoteDoc) 창은 닫히지 않고 아무것도 보내지 않는다.
      warning = await finishNewNote(note, {rt, noteFolder: warning ? null : noteFolder, aiTitle: !waits.length}) || warning;
      sendNewNoteFiles(note, {value, letters, media, waits, files: list.entries.filter(entry => entry.kind !== 'success'), rt, aiTitle: !!waits.length});
      if (count) { if (upload) upload.reset?.(); else own = createUploadBatch(); }
    } catch (error) { return {ok: false, message: plainErrorText(error, SAVE_FAIL)}; }
    finally { busy = false; files.picker.render(); }
    // UX-알림하나로(S59-21): 사진·파일을 올리는 진행·끝은 하단바 위 한 줄 하나가 말한다(저장 알림에 '올리는 중'을 또 쓰지 않는다).
    if (!quiet) toast(warning || '노트로 저장했어요.');
    return {ok: true, warning};
  }
  // INPUT-쓰던글임시저장(요청 5020번): 새 노트로만 저장하는 창의 제목·글·폴더를 맡긴다. 아직 안 올린 사진·파일은 맡기지 못해 장수만 적는다.
  // 하위 노트를 만들며 이미 저장된 노트(made)는 노트 목록에 있으므로 따로 맡기지 않는다(이어 쓰면 노트가 둘이 된다).
  const keep = plain ? value => {
    if (made) return null;
    const {waits, bare} = bareOf(value), heading = head.input.value;
    return {kind: 'note', body: {label: oneLine(heading.trim() || toPlain(bare)), title: heading, doc: bare, folder: noteFolder?.get?.() || null, ...(day?.picked() ? {day: day.picked()} : {}), files: waits.length + files.pending()}};
  } : null;
  handle = openEdWindow({title, text, doc: held?.value || resume?.body?.doc || null, keep, resume, draft: true, limit: NOTE_TEXT_MAX, head: headNode, foot: family ? null : files.node, shortcuts: true,
    dirty: () => (!head.input.hidden && !!head.input.value.trim()) || (!custom() && files.pending() > 0),
    photos: family ? null : media.photos, files: family ? null : media.files,
    blocks: blockSwitch, forms: form, noteLinks: links, calendar: !target,
    placeholder: '노트 본문을 쓰세요', save: {aria: target ? '노트에 저장' : '새 노트로 저장', run},
    onClose: closed => {
      const done = closed.saved || last?.ok;
      if (!done && (links.pending?.() || line || closed.saving || (made && closed.back))) void closeLate(closed);
      else { if (!done) tellKept(); end({text: closed.text}); }
    }});
  // 저장하지 않고 닫았는데 하위 노트를 만들며 이미 저장한 노트가 있다: 지우지 않고 남아 있다고 알린다.
  function tellKept() { if (made) toast('앞서 저장된 노트는 남아 있어요.'); }
  function end({text: letters, late = false, hold = null}) {
    waitingRows.destroy(); noteFolder?.close?.(); target?.close?.();
    if (hold) unsaved.push({place, own, media, subs, made, heading: head.input.value, day: day?.picked() || '', ...hold}); else media.clear();
    flushProps();
    onClose({saved: saved && propsBox ? {...saved, props: draftProps} : saved, ok: !!last?.ok, warning: last?.warning || '', text: hold ? '' : letters, day: hold ? '' : day?.picked() || '', ...(propsBox ? {props: draftProps} : {}), ...(late ? {late, folder: folderAt?.id || ''} : {})});
  }
  async function closeLate({value, text: letters, changed, back, saving, left}) {
    left?.own(); // 닫힌 뒤의 저장까지 여기서 끝낸다: 그때까지 '쓰던 글' 줄을 띄우지 않는다
    const before = new Set(subs.map(n => n.id)); last = null; folderAt = folderNow();
    await links.pending?.();
    while (line) await line.catch(() => {});
    if (last?.ok) { left?.drop(); end({text: letters, late: true}); return; }
    // 닫힌 뒤에 만들어진 하위 노트는 글 끝에 자리를 둔다(편집기가 이미 없다).
    const added = subs.filter(n => !before.has(n.id)), inText = new Set(subnoteIdsIn(value));
    const full = added.length ? placeSubnotes(value, subs.filter(n => inText.has(String(n.id).toLowerCase()) || added.includes(n))).value : value;
    let result = last;
    if (!result && (saving || (made && back && (changed || added.length || dayMoved(made))))) result = await run({value: full, text: added.length ? toPlain(full) : letters});
    if (made) left?.drop(); else left?.keep(); // 노트로 저장됐으면 쓰던 글로 남긴 것은 지운다
    if (!result) { if (!back) tellKept(); }
    else if (!result.ok) {
      toast(plain ? '저장하지 못했어요. 새 노트를 열면 쓰던 글이 그대로 있어요.' : result.message);
      if (plain) { end({late: true, hold: {value: full, folder: folderAt}}); return; }
    }
    end({text: letters, late: true});
  }
  if (!handle && held) unsaved.push(held);
  if (handle) {
    handle.paintFolder = () => { head.paint(); paintProps(); };
    if (held) void handle.ready?.then(h => { if (h && !h.closed) h.say('저장하지 못한 글을 이어서 써요.'); });
    if (dropped?.length) { files.picker.add(dropped); void handle.ready?.then(h => { if (h && !h.closed) h.editor?.focus(); }); }
    else queueMicrotask(() => head.input.focus());
  }
  return handle;
}

// [큰 창에서 수정]: the note being edited, in the big window. value: the edit field's saved form now. upload: the edit's own photo/file path.
// title: the note's title (the title box sits above the text, as in the new-note window). folder: {label(), open(trigger), get(), watch(fn), close()}
// (note-folder-pick.js) with the note's folder now, shown as [폴더 ▾] right of the title box.
// save(value, text, {title, folder}) → Promise<{ok, message}> is the note screen's own save (it keeps the window open: keepOpen); it writes the title
// with the text and the folder when it changed. server: {value, title, more()} — 작은 칸에서 고치던 안 저장된 글을 들고 열릴 때 서버에 있는 글·제목과, 창에 안 보이는
// 안 저장된 것(꼬리표). [저장] 켜짐(SAVE1)만 여기에 견준다. attach: {getBatch, isBusy} for [📎 첨부] (files saved with the text). onClose({value, saved, changed}).
export function openNoteEditWindow({value, photos, files: edFiles = null, save, title = '', folder = null, attach = null, blocks = null, noteLinks = null, calendar = true, tasks = null, spot = null, backKeeps = false, server = null, onClose = () => {}} = {}) {
  let handle = null, savedTitle = title, serverTitle = server?.title ?? title, savedFolder = folder?.get?.() || null;
  const head = titleRow({value: title, folder, placeholder: '제목'});
  head.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); handle?.editor?.focus(); } });
  const files = attach ? attachRow({id: 'edwNoteEditAttach', getBatch: attach.getBatch, isBusy: attach.isBusy, going: attach.going || null, say: message => { handle?.say(message); handle?.touched(); }, existing: true}) : null;
  head.input.addEventListener('input', () => handle?.touched()); folder?.watch?.(() => handle?.touched());
  const moved = () => (files?.pending() || 0) > 0 || (!!folder && (folder.get() || null) !== savedFolder);
  const links = noteLinks || windowNoteLinks({});
  const extra = () => ({title: head.input.value, folder: folder ? (folder.get() || null) : undefined});
  handle = openEdWindow({title: '큰 창에서 수정', doc: value, keepOpen: true, backKeeps, limit: NOTE_TEXT_MAX, head: head.row, foot: files?.node || null, shortcuts: true, photos, files: edFiles, blocks, noteLinks: links, calendar, tasks, spot,
    dirty: () => moved() || head.input.value !== savedTitle, server: {value: server?.value || null, unsaved: () => moved() || head.input.value !== serverTitle || !!server?.more?.()}, placeholder: '노트 본문을 쓰세요',
    save: {aria: '노트 저장', run: async ({value: next, text}) => {
      const sent = extra(), result = await save(next, text, sent);
      if (result?.ok) { savedTitle = serverTitle = sent.title; if (folder) savedFolder = sent.folder || null; }
      return result;
    }},
    onClose: result => { folder?.close?.(); files?.sent?.destroy(); onClose(result); }});
  if (handle && files) handle.renderFiles = () => files.picker.render();
  if (handle) { handle.paintFolder = head.paint; handle.title = () => head.input.value; }
  return handle;
}
