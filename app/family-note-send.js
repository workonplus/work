// S51-26 FAMILY-노트로(요청함 11/06 08:08, 사용자 결정 08:26 '2', 시안 docs/design/mockups/family-forget-to-note.html) →
// FORGET-노트고르기(요청함 11/09 13:34, 시안 docs/design/mockups/forget-note-pick.html, 사용자 13:37·13:38 결정): 잊지 말기 가족 줄 [노트]도
// 업무 줄과 같은 노트 창(note-window.js openNoteWindow + note-pick.js [새 노트 ▾])으로 연다. 옛 작은 '노트로 보내기' 창은 없앴다.
// - 처음 고른 곳: '잊지 말기' 노트 끝에 더하기. 폴더는 마지막으로 줄을 더한 '잊지 말기' 노트의 폴더(없으면 '가족' — 없으면 보낼 때 만든다).
//   [폴더 ▾]는 노트 화면과 같은 폴더 고르기 창. [저장] 한 번이면 지금과 같다(그 폴더의 '잊지 말기' 노트 — 없으면 그 폴더에 새로 만든다).
// - [잊지 말기 ▾]로 다른 가족 노트(AI가 읽지 않는 노트, ai_export_allowed=false)나 새 노트를 고를 수 있다. 고를 수 있는 노트는 가족 노트뿐이고,
//   저장 함수(note-append.js appendToNote familyOnly — 옛 appendTo를 옮긴 같은 길)도 읽은 노트가 가족 노트인지 다시 보고, PATCH도 ai_export_allowed=false인 행에만 쓴다(saveNoteDoc aiExcluded).
// - 노트 줄은 체크 목록 한 줄('☐ 내용 (통화 11/5)', 줄 글자는 부른 쪽이 만들어 넘김, 창에서 고칠 수 있음). 했음은 노트에서 ☐ → ☑.
// - 노트는 기존 노트 저장 길(basket-data.js createNoteDoc·saveNoteDoc, app_notes 소유자 RLS)만 쓴다. AI 재료에서 뺀다(ai_export_allowed=false).
//   더하기는 읽은 판(updated_at)이 그대로일 때만 저장한다(다른 곳에서 고친 노트를 덮지 않음, 한 번 다시 읽어 다시 시도).
// - S51-30 [이미 함](markDone): 창 없이 처음 고르는 폴더(위와 같음)의 '잊지 말기' 노트에 체크된 줄('☑ 내용 (통화 11/5)') 하나를 더한다.
//   되돌리기(undoDone)는 그 노트에서 그 줄 하나만 뺀다(읽은 판일 때만). 할 일·일정은 만들지 않는다.
// - 저장이 끝나야 onSent가 불린다(부른 쪽이 그 제안의 상태를 바꿈). 닫으면 아무것도 쓰지 않는다. 기기 저장 없음.
// - FORGET-업무노트(2026-11-28 사용자 결정): 같은 길을 업무 노트(family-note-send.mjs LISTS.work, 일반 노트)에도 쓴다. kind = 'family' | 'work'.
//   [가족 노트에]·[업무 노트에](addLineHere): 고르기 창 없이 그 노트 맨 위 한 줄. 업무 노트가 아직 없을 때만 폴더를 한 번 고른다.
//   가족 쪽 확인(AI 제외 노트에만 쓰기)은 family일 때만이고, 업무 노트는 AI 설정을 바꾸지 않는다.
// 이 파일은 잊지 말기 표를 부르지 않는다(tests/security/family-notes-isolation.test.mjs).
import {readNoteFolders, createNoteFolder} from './note-folders-data.js';
import {openNoteFolderPicker} from './note-folder-pick.js';
import {createNoteDoc, saveNoteDoc} from './basket-data.js';
import {appendToNote} from './note-append.js';
export {appendToNote};
import {toPlain} from './ed-text.mjs';
import {pastLine, putLine, takeLine} from './family-remind-model.mjs';
import {FAMILY_FOLDER, LIST_TITLE, listDocOf, REMIND_CHANGED, addTopDoc, addTopLines, defaultFolder, dropLine, folderIdOf, listLine, listNoteIn, listSpec, newNoteTitle, nextTopOrder} from './family-note-send.mjs';
export {listLine};

const enc = encodeURIComponent;

const wsOf = rt => rt.context?.read?.()?.workspace?.id || '';
// '잊지 말기' 노트들(고친 때 최근 순, kind 'work'면 업무 노트들). 휴지통 노트는 서버 정책이 빼고 준다.
export async function readListNotes(rt, kind = 'family') {
  const ws = wsOf(rt);
  if (!ws) return [];
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&kind=eq.note&metadata->>${listSpec(kind).listKey}=eq.true&select=id,title,raw_text,updated_at,ai_export_allowed,metadata&order=updated_at.desc&limit=20`, {singleFlight: false});
  return Array.isArray(rows) ? rows : [];
}
// 홈 머리 줄 [노트 열기 ›]: 가장 최근 '잊지 말기' 노트, 없으면 노트 목록.
export async function openListNote(rt) {
  let id = '';
  try { id = (await readListNotes(rt))[0]?.id || ''; } catch { id = ''; }
  if (id) { await (await import('./source-open.js')).openNote(id, {rt}); return; }
  (await import('./basket-note-tasks.js')).requestBasketKind('note', rt);
  window.KPTURouter?.go?.('basket', {source: 'delegated'});
}

// 줄 하나를 노트로. 반환 {noteId, folderName}. 실패하면 던진다(부른 쪽은 상태를 바꾸지 않음).
// doc(FORGET-노트고르기): 노트 창에서 고친 글(저장된 모양) — 있으면 line 대신 그 글을 더한다. title: 새 노트 제목(비우면 줄 내용 앞 40자).
export async function sendLine(rt, {line, doc = null, title = '', body, where, folder, create, lists, folders = [], kind = 'family'}) {
  const spec = listSpec(kind), family = spec.kind === 'family';
  let target = folder || null;
  if (!target && create && family) {
    const folders = await readNoteFolders(rt);
    target = folders.ready ? (folders.folders.find(f => !f.parent_id && f.name === FAMILY_FOLDER)
      || await createNoteFolder({name: FAMILY_FOLDER, parent_id: null, sort_order: nextTopOrder(folders.folders)}, rt)) : null;
  }
  const folderRef = target ? {id: target.id, name: target.name} : undefined;
  if (where === 'list') {
    const list = listNoteIn(lists, target?.id || null, target && !folders.some(f => f.id === target.id) ? [...folders, target] : folders, spec.kind);
    if (list) { await appendToNote(rt, list.id, {...(doc ? {doc} : {lines: [line]}), familyOnly: family}); return {noteId: list.id, folderName: target?.name || ''}; }
  }
  const made = doc ? addTopDoc(null, doc) : addTopLines(null, [line]);
  if (!made) throw new Error('더할 내용을 써 주세요.');
  const saved = await createNoteDoc({title: where === 'list' ? spec.title : String(title || '').trim() || newNoteTitle(body), raw_text: toPlain(made), doc: made, ...(family ? {ai_export_allowed: false} : {}),
    folder: folderRef, ...(family ? {family_list: where === 'list'} : {work_list: where === 'list'})}, rt);
  return {noteId: saved?.id || '', folderName: target?.name || ''};
}

// 창 없이 줄 모으는 노트(kind) 맨 위에 줄 하나(LISTTOP). 반환 {noteId, folderName, line}, 폴더 고르기를 닫으면 null(아무것도 안 씀).
// 실패하면 던진다(부른 쪽은 상태를 바꾸지 않음). pick(folders) → 폴더 | null(폴더 밖) | undefined(닫음): 업무 노트가 아직 없을 때 한 번만 부른다.
export async function addLine(rt, {kind = 'family', line, body = '', pick = null}) {
  if (!line) throw new Error('더할 내용을 써 주세요.');
  const [folders, lists] = await Promise.all([readNoteFolders(rt).catch(() => ({ready: false, folders: []})), readListNotes(rt, kind).catch(() => [])]);
  const all = folders.ready ? folders.folders : [];
  const start = defaultFolder(lists, all, folders.ready, kind);
  let {folder, create} = start;
  if (start.pick) {
    const chosen = pick ? await pick(all) : null;
    if (chosen === undefined) return null;
    folder = chosen || null; create = false;
  }
  const sent = await sendLine(rt, {line, body, where: 'list', folder, create, lists, folders: all, kind});
  window.dispatchEvent(new CustomEvent(REMIND_CHANGED));
  return {...sent, line};
}
// FORGET-업무노트 [업무 노트에]·[가족 노트에]: addLine + 업무 노트가 아직 없으면 누른 버튼 옆 폴더 고르기 창 한 번('업무 노트를 둘 폴더').
export function addLineHere(rt, {kind, line, body = '', anchor = null}) {
  return addLine(rt, {kind, line, body, pick: folders => new Promise(resolve => {
    openNoteFolderPicker({anchor, folders, choose: true, current: null, title: `${listSpec(kind).title}를 둘 폴더`,
      onPick: f => resolve(f || null), onClosed: () => queueMicrotask(() => resolve(undefined))});
  })});
}
// S51-30 [이미 함]: 창 없이 '잊지 말기' 노트에 체크된 줄 하나. 반환 {noteId, folderName}. 실패하면 던진다(부른 쪽은 상태를 바꾸지 않음).
export const markDone = (rt, {line, body}) => addLine(rt, {kind: 'family', line, body});
// [이미 함]·[가족 노트에]·[업무 노트에] 되돌리기: 더한 줄 하나만 뺀다. 줄이 이미 없으면 아무것도 쓰지 않는다.
export async function undoDone(rt, {noteId, line}) {
  const ws = wsOf(rt);
  if (!noteId || !ws) return;
  try { await dropOne(rt, ws, noteId, line); } finally { window.dispatchEvent(new CustomEvent(REMIND_CHANGED)); }
}
async function dropOne(rt, ws, noteId, line) {
  for (let tries = 0; tries < 2; tries++) {
    const rows = await rt.api(`/rest/v1/app_notes?id=eq.${enc(noteId)}&workspace_id=eq.${enc(ws)}&kind=eq.note&select=id,title,doc,raw_text,updated_at`, {singleFlight: false});
    const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
    if (!row?.updated_at) return;
    const doc = dropLine(listDocOf(row), line);
    if (!doc) return;
    try {
      await saveNoteDoc(noteId, {title: String(row.title || '').trim() || LIST_TITLE, raw_text: toPlain(doc), doc, version: row.updated_at}, rt);
      return;
    } catch (error) {
      if (error?.code !== 'note_changed' || tries) throw error;
    }
  }
}

// ── FAMILY-기억알림(시안 docs/design/mockups/family-note-remind.html): 홈 '가족 · 기억할 것' 칸과 [과거 기록으로] ──
// 기준 노트 읽기(readRemindNote)는 그 칸을 그리는 family-remind.js에 있다 — 잊지 말기 첫 그림이 이 파일 사슬(노트 폴더·나무 등)을 기다리지 않게(STAB113c).
// 줄 모으는 노트 하나를 읽고 change(doc) → {doc, ...} | null 로 고쳐 저장한다. 읽은 판(updated_at)일 때만.
// family: AI 제외 노트에만(saveNoteDoc aiExcluded). work: 일반 노트 그대로(AI 설정을 건드리지 않음).
// 그사이 바뀌었으면 한 번 다시 읽어 다시 한다. 반환은 change의 결과(null이면 아무것도 안 씀).
async function rewriteListNote(rt, noteId, change, kind = 'family') {
  const family = listSpec(kind).kind === 'family';
  const ws = wsOf(rt);
  if (!noteId || !ws) return null;
  for (let tries = 0; tries < 2; tries++) {
    const rows = await rt.api(`/rest/v1/app_notes?id=eq.${enc(noteId)}&workspace_id=eq.${enc(ws)}&kind=eq.note&select=id,title,doc,raw_text,updated_at,ai_export_allowed`, {singleFlight: false});
    const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
    if (!row?.updated_at) throw new Error('노트를 찾지 못했어요.');
    if (family && row.ai_export_allowed !== false) throw Object.assign(new Error('가족 노트가 아니에요.'), {code: 'not_family_note'});
    const out = change(listDocOf(row));
    if (!out?.doc) return null;
    try {
      await saveNoteDoc(noteId, {title: String(row.title || '').trim() || listSpec(kind).title, raw_text: toPlain(out.doc), doc: out.doc, version: row.updated_at, aiExcluded: family}, rt);
      return out;
    } catch (error) {
      if (error?.code !== 'note_changed' || tries) throw error;
    }
  }
  return null;
}
// [과거 기록으로]: 그 줄을 '잊지 말기' 노트에서 빼고, 같은 폴더의 '과거 기록' 노트(metadata.family_past, AI 제외 — 업무 노트면 metadata.work_past, 일반 노트) 끝에 옮긴 날짜를 앞에 붙여 더한다.
// '과거 기록' 노트가 없으면 처음 한 번 그 폴더에 만든다. 지우지 않는다. 더하기가 실패하면 뺀 줄을 제자리에 돌려놓고 던진다.
// 반환(되돌리기 재료) {noteId, pastId, index, node, line, folderName, kind}.
export async function moveToPast(rt, {noteId, text, today, kind = 'family'}) {
  const ws = wsOf(rt), spec = listSpec(kind), family = spec.kind === 'family';
  const [folders, lists, pasts] = await Promise.all([
    readNoteFolders(rt).catch(() => ({ready: false, folders: []})),
    rt.api(`/rest/v1/app_notes?id=eq.${enc(noteId)}&workspace_id=eq.${enc(ws)}&kind=eq.note&select=id,metadata`, {singleFlight: false}),
    rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&kind=eq.note&metadata->>${spec.pastKey}=eq.true${family ? '&ai_export_allowed=is.false' : ''}&select=id,title,updated_at,metadata&order=updated_at.desc&limit=20`, {singleFlight: false})]);
  const list = Array.isArray(lists) && lists.length === 1 ? lists[0] : null;
  if (!list) throw new Error('노트를 찾지 못했어요.');
  const all = folders.ready ? folders.folders : [];
  const folderId = folderIdOf(list, all);
  const folder = all.find(f => f.id === folderId) || null;
  const past = (Array.isArray(pasts) ? pasts : []).find(p => folderIdOf(p, all) === (folder?.id || null)) || null;
  const took = await rewriteListNote(rt, noteId, doc => takeLine(doc, text), spec.kind);
  if (!took) throw Object.assign(new Error('그 줄을 노트에서 찾지 못했어요.'), {code: 'line_missing'});
  const line = pastLine(String(text).trim(), today);
  let pastId = past?.id || '';
  try {
    if (past) await appendToNote(rt, past.id, {lines: [line], familyOnly: family});
    else {
      const made = addTopLines(null, [line]);
      const saved = await createNoteDoc({title: spec.pastTitle, raw_text: toPlain(made), doc: made, ...(family ? {ai_export_allowed: false, family_past: true} : {work_past: true}),
        folder: folder ? {id: folder.id, name: folder.name} : undefined}, rt);
      pastId = saved?.id || '';
    }
  } catch (error) {
    await rewriteListNote(rt, noteId, doc => { const back = putLine(doc, took.index, took.node); return back ? {doc: back} : null; }, spec.kind).catch(() => {});
    throw error;
  }
  return {noteId, pastId, index: took.index, node: took.node, line, folderName: folder?.name || '', kind: spec.kind};
}
// [과거 기록으로] 되돌리기: 줄을 '잊지 말기' 노트 제자리에 돌려놓고 '과거 기록' 노트에서 그 줄 하나를 뺀다(이미 있거나 없으면 그 쪽은 쓰지 않음).
export async function undoPast(rt, moved) {
  const kind = moved.kind || 'family';
  await rewriteListNote(rt, moved.noteId, doc => { const back = putLine(doc, moved.index, moved.node); return back ? {doc: back} : null; }, kind);
  if (moved.pastId) await rewriteListNote(rt, moved.pastId, doc => { const next = dropLine(doc, moved.line); return next ? {doc: next} : null; }, kind);
}

// 가족 줄 [노트]: 업무 줄과 같은 노트 창. 처음 고른 곳은 '잊지 말기' 노트 끝(지금 가족 창과 같은 기본값·폴더 기억).
// line: 노트에 넣을 한 줄, body: 그 줄 내용(새 노트 제목). onSent({noteId, folderName}) → 부른 쪽이 상태를 바꾼다.
export async function openFamilyNoteWindow({rt = window.KPTURuntime, line, body, onSent, anchor = null}) {
  const [{openNoteWindow}, {createNoteTarget}] = await Promise.all([import('./note-window.js'), import('./note-pick.js')]);
  const s = {folder: null, create: false, folders: [], lists: []};
  try {
    const [folders, lists] = await Promise.all([readNoteFolders(rt), readListNotes(rt).catch(() => [])]);
    const list = folders.ready ? folders.folders : [];
    const pick = defaultFolder(lists, list, folders.ready);
    Object.assign(s, {folders: list, lists, folder: pick.folder, create: pick.create});
  } catch { /* 폴더를 읽지 못하면 폴더 밖(옛 창과 같음) */ }
  const watchers = [];
  const tell = () => watchers.forEach(fn => fn());
  const folder = {
    get: () => s.folder?.id || null,
    label: () => s.folder?.name || (s.create ? FAMILY_FOLDER : '폴더 없음'),
    watch: fn => { watchers.push(fn); },
    open: trigger => openNoteFolderPicker({anchor: trigger, folders: s.folders, choose: true, current: s.folder?.id ?? null, onPick: f => { s.folder = f; s.create = false; tell(); }}),
    close: () => {},
  };
  const listNote = () => listNoteIn(s.lists, s.folder?.id || null, s.folders);
  const target = createNoteTarget({rt, family: true, start: {kind: 'list'}, listNote, listTitle: LIST_TITLE,
    save: async (pick, {value, heading}) => {
      if (pick.kind === 'note') {
        await appendToNote(rt, pick.note.id, {doc: value});
        const id = folderIdOf(pick.note, s.folders);
        return {noteId: pick.note.id, folderName: s.folders.find(f => f.id === id)?.name || ''};
      }
      return sendLine(rt, {doc: value, title: heading, body, where: pick.kind === 'list' ? 'list' : 'new', folder: s.folder, create: s.create, lists: s.lists, folders: s.folders});
    }});
  folder.watch(() => target.paint());
  const args = {rt, text: line, title: '노트로 보내기', noteFolder: folder, target, // ui-words-ok 보낼 노트를 고르는 창 제목(메뉴 항목 아님)
    onClose: ({saved}) => { if (saved) onSent?.({noteId: saved.id, folderName: saved.folderName}); }};
  // FORGET-노트작은창: 누른 줄 아래 작은 창이 먼저(note-quick.js), [크게 수정 ↗]로 큰 창. 누른 버튼이 없으면 큰 창.
  const rowKey = anchor?.closest('[data-nbx-row]')?.dataset.nbxRow || '';
  // UI-잊지말기줄단추: 폰은 [노트로]가 줄 ⋯ 안에 있으므로, 다시 그린 뒤에는 보이는 [노트로], 없으면 그 줄의 [보낼 곳] 단추나 ⋯ 옆에 둔다.
  const shown = el => el && el.getClientRects().length ? el : null;
  const reanchor = () => {
    const row = rowKey ? [...document.querySelectorAll('[data-nbx-row]')].find(r => r.dataset.nbxRow === rowKey) : null;
    return shown(row?.querySelector('[data-nbx-act="note"]')) || shown(row?.querySelector('[data-nbx-act="send"]')) || shown(row?.querySelector('.nbx-more')) || null;
  };
  // 폴더를 읽는 사이 목록이 다시 그려져 누른 버튼이 바뀌었으면 새로 그린 그 줄에 붙인다(예전에는 버튼이 없어진 것으로 보고 큰 창을 열었다).
  const at = anchor?.isConnected ? anchor : reanchor();
  if (!at) return openNoteWindow(args);
  const {openNoteQuick} = await import('./note-quick.js');
  return openNoteQuick({...args, anchor: at, reanchor});
}
