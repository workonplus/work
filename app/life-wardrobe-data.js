// LIFE-L2 생활 › 옷장의 서버 길(요청 4634번, 설계 docs/design/life-tab.md 4절 — 확정 5번 '지금처럼 노트에 저장, 화면만 생활 전용').
// 새 저장소 없음: 옷 = 노트(basket-data.js 소유자 RLS 길), 종류 = 하위 폴더, 칸 = 폴더 속성(옷장 틀), 옷장 표시 = 폴더 보기 설정 life(note-folders-data.js).
// 화면은 이 파일의 함수만 부른다. 기기 저장 없음.
import {readFolderNotes, readNoteDoc, readNoteVersions, createNoteDoc, setNoteFolderRef} from './basket-data.js';
import {saveWardrobeNote} from './life-wardrobe-save.js';
import {readNoteFolders, createNoteFolder, deleteNoteFolder, setNoteFolderTableView, setNoteFolderProps} from './note-folders-data.js';
import {OPTION_LIMIT, templateDef, effectiveProps, propsDef} from './note-props-model.mjs';
import {noteFolderId, noteLineTitle} from './note-tree.mjs';
import {nextSortOrder, folderSiblings} from './library-tree.js';
import {HALF_TEE, LONG_TEE, WEAR_ROWS, clothKindOf, kindNameIn, rowSet, wardrobeFolder, wardrobeOnView, wardrobeLookView, withDetailProps, withMeasureProps, wardrobeRegionView, wardrobeSourceView, wardrobeWornView, kindChoices, kindFolders, kindOf, OUTFIT_FOLDER, CLOTH_PAST_PROPS, clothPastPlaces, clothPastProps, clothProps} from './note-wardrobe-model.mjs';
import {COLOR_NOTE, KIND, clothId, colorName, sheetOf, isFileId, fileNews, kindFor, mergeItem, readItems, staleFiles, sourceValue, ROOT_PROPS} from './wardrobe-sheet-model.mjs';
import {plainStale} from './wardrobe-plain-model.mjs';
import {wornFiles} from './wardrobe-worn-model.mjs';
import {outfitFolders, outfitGone, outfitId, mergeOutfit, readOutfits} from './wardrobe-outfit-model.mjs';
import {changeColors, colorProp, splitOlive} from './wardrobe-color-model.mjs';
import {REASON, reasonProp} from './life-past-model.mjs';
import {savePastProps} from './life-past-data.js';
import {lifeOf} from './life-folders.mjs';
import {aiOn} from './ai-on.mjs';
import {dropOldThumbs, dropThumbs, thumbKey, thumbVer} from './photo-thumbs.js';

export const WARDROBE_NAME = '옷장';
const sortOrder = (folders, parentId) => nextSortOrder(folderSiblings(folders, {free: true, parentId: parentId || null}));
const replace = (folders, id, patch) => folders.map(f => f.id === id ? {...f, ...patch} : f);

function treeIds(rootId, folders) {
  const out = new Set([rootId]);
  for (let grew = true; grew;) { grew = false; for (const f of folders) if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); grew = true; } }
  return [...out];
}
// 폴더와 옷 노트를 함께 읽는다. 옷장 폴더가 아직 없으면 notes = [] 이고 만들지 않는다(첫 [저장] 때 만든다).
// 예전에 노트에서 [옷장으로 보기]로 켜 둔 폴더면 여기서 life 표시를 붙인다(화면 버튼 없이 저절로 — 설계 4-2). 못 붙여도 옷은 그대로 보인다.
export async function readWardrobe(rt = window.KPTURuntime) {
  const got = await readNoteFolders(rt);
  if (!got.ready) throw new Error('옷장을 불러오지 못했어요.');
  let folders = got.folders;
  const root = wardrobeFolder(folders);
  if (!root) return {folders, root: null, notes: []};
  const [rows] = await Promise.all([
    readFolderNotes(treeIds(root.id, folders), {names: root.parent_id ? [] : [root.name]}, rt),
    lifeOf(root) ? null : adoptFolder(root.id, folders, rt).then(next => { folders = next; }, () => {}),
  ]);
  folders = await splitKhaki(root.id, await ensureMeasures(root.id, folders, rt), rt);
  const tree = new Set(treeIds(root.id, folders));
  return {folders, root: folders.find(f => f.id === root.id), notes: rows.filter(n => !n.parent_note_id && tree.has(noteFolderId(n, folders)))};
}
// 폴더 하나를 생활의 옷장으로: life 표시 + 칸이 하나도 없으면 옷장 틀 칸. 바뀐 폴더 목록을 돌려준다.
export async function adoptFolder(id, folders, rt = window.KPTURuntime) {
  const view = await setNoteFolderTableView(id, wardrobeOnView(folders.find(f => f.id === id)), rt);
  let next = replace(folders, id, {table_view: view});
  if (!effectiveProps(id, next).length) next = replace(next, id, {props_def: await setNoteFolderProps(id, templateDef(next.find(f => f.id === id)?.props_def, 'wardrobe'), rt)});
  return next;
}

// 옷장 폴더가 없으면 만든다. 폴더를 만든 뒤 표시를 못 붙이면(다른 기기가 먼저 만들었거나 저장 실패) 방금 만든 빈 폴더는 지우고, 서버에 옷장이 있으면 그것을 쓴다.
async function ensureRoot(folders, rt) {
  const now = wardrobeFolder(folders);
  if (now) return {folders, root: now};
  const row = await createNoteFolder({name: WARDROBE_NAME, parent_id: null, sort_order: sortOrder(folders, null)}, rt);
  try {
    const next = await adoptFolder(row.id, [...folders, {props_def: null, table_view: null, ...row}], rt);
    return {folders: next, root: next.find(f => f.id === row.id)};
  } catch (error) {
    await deleteNoteFolder(row.id, rt).catch(() => {});
    const again = await readNoteFolders(rt), root = again.ready ? wardrobeFolder(again.folders) : null;
    if (!root) throw error;
    return {folders: again.folders, root};
  }
}
// 종류 폴더에 핏·실측 칸이 없으면 더한다(화면 버튼 없이 저절로, 처음 한 번). 못 더해도 옷은 그대로 보이고 다음에 열 때 다시 한다.
async function ensureMeasures(rootId, folders, rt) {
  const made = await Promise.all(kindFolders(rootId, folders).map(async f => {
    const def = withMeasureProps(f, folders); if (!def) return null;
    try { return [f.id, await setNoteFolderProps(f.id, def, rt)]; } catch { return null; }
  }));
  return made.filter(Boolean).reduce((list, [id, def]) => replace(list, id, {props_def: def}), folders);
}
// ---------- 색 목록(요청 5215번, 설계 docs/design/wardrobe-looks.md 4절) ----------
// 예전 옷장의 색 목록에서 카키와 올리브를 가른다(처음 한 번, 화면 버튼 없이 저절로). 못 해도 옷은 그대로 보이고 다음에 열 때 다시 한다.
async function splitKhaki(rootId, folders, rt) {
  const prop = colorProp(rootId, folders), at = prop && folders.find(f => f.id === prop.from), def = at && splitOlive(at.props_def, prop); if (!def) return folders;
  try { return replace(folders, at.id, {props_def: await setNoteFolderProps(at.id, def, rt)}); } catch { return folders; }
}
// 색 목록을 고친다. 칸 세트는 통째로 저장되므로 서버에서 폴더를 새로 읽고 그 위에 고친다(다른 기기가 방금 더한 색을 덮지 않게). 돌려줌 {folders, prop(고친 뒤 색 칸)}.
export async function saveColors(folders, change, rt = window.KPTURuntime) {
  const a = await ensureRoot(folders, rt), got = await readNoteFolders(rt), root = got.ready && got.folders.find(f => f.id === a.root.id); if (!root) throw new Error('폴더를 불러오지 못했어요.');
  const prop = colorProp(root.id, got.folders), at = prop && got.folders.find(f => f.id === prop.from); if (!at) throw Object.assign(new Error("'색' 칸이 삭제되어 있어 저장할 곳이 없어요."), {plain: true});
  const def = changeColors(at.props_def, prop, change), next = def === at.props_def ? got.folders : replace(got.folders, at.id, {props_def: await setNoteFolderProps(at.id, def, rt)});
  return {folders: next, prop: colorProp(root.id, next)};
}
// 이 색을 쓰는 옷 id들을 서버에서 다시 센다(다른 기기가 방금 넣은 옷까지). 휴지통에 있는 옷은 서버가 보여 주지 않는다.
export async function readColorUsers(propId, optionId, rt = window.KPTURuntime) {
  const ws = rt.context.read()?.workspace?.id, rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(ws)}&kind=eq.note&props->>${encodeURIComponent(propId)}=eq.${encodeURIComponent(optionId)}&select=id,props&limit=1000`, {singleFlight: false});
  if (!Array.isArray(rows)) throw new Error('옷을 확인하지 못했어요.');
  return rows.filter(n => n?.props?.[propId] === optionId).map(n => n.id);
}
async function ensureKind(root, folders, {id, name}, rt) {
  const has = folders.find(f => f.parent_id === root.id && (id ? f.id === id : f.name === name && f.name !== OUTFIT_FOLDER));
  if (has) return {folders, kind: has};
  const row = await createNoteFolder({name, parent_id: root.id, sort_order: sortOrder(folders, root.id)}, rt);
  const next = await ensureMeasures(root.id, [...folders, {props_def: null, table_view: null, ...row}], rt);
  return {folders: next, kind: next.find(f => f.id === row.id)};
}
// 종류 폴더까지 갖춘다(새 옷 저장·종류 바꾸기). kind = {id|null, name}.
export async function ensurePlace(folders, kind, rt = window.KPTURuntime) {
  const a = await ensureRoot(folders, rt);
  const b = await ensureKind(a.root, a.folders, kind, rt);
  return {folders: b.folders, root: b.folders.find(f => f.id === a.root.id), kind: b.kind};
}
// 새 옷 한 벌: 종류 폴더 안 노트 하나 + 칸 값. values(props) = 폴더 칸 → 값 객체.
export async function createCloth(folders, {name, kind, values}, rt = window.KPTURuntime) {
  const place = await ensurePlace(folders, kind, rt);
  const note = await createNoteDoc({title: name, raw_text: '', folder: place.kind, props: values(effectiveProps(place.kind.id, place.folders))}, rt);
  return {...place, note};
}
// 뺀 사진 되돌리기: 그 첨부 한 칸을 있던 자리에 다시 적는다(드라이브 파일은 빼도 그대로 남는다). 읽은 판일 때만 쓰고, 그사이 다시 붙었으면 그대로 둔다.
export async function putPhotoBack(id, file, at, rt = window.KPTURuntime) {
  const row = await readNoteDoc(id, rt); if (!row) throw new Error('missing');
  const files = Array.isArray(row.attachments) ? row.attachments : []; if (files.some(f => f?.drive_file_id === file.drive_file_id)) return row;
  const ws = rt.context.read()?.workspace?.id, where = `id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(ws)}&updated_at=eq.${encodeURIComponent(row.updated_at)}`;
  const saved = await rt.api(`/rest/v1/app_notes?kind=eq.note&${where}&select=id`, {method: 'PATCH', prefer: 'return=representation', body: {attachments: [...files.slice(0, at), file, ...files.slice(at)], updated_at: new Date().toISOString()}});
  if (!Array.isArray(saved) || saved.length !== 1) throw new Error('note_changed');
  return readNoteDoc(id, rt);
}
export async function moveCloth(note, folders, kind, rt = window.KPTURuntime) {
  const place = await ensurePlace(folders, kind, rt);
  const saved = await setNoteFolderRef(note, place.kind, rt);
  return {...place, saved};
}
// [그림 칸]·[자세히] 보기 모양 저장(폴더 보기 설정 한 칸). 저장된 보기 설정을 돌려준다.
export async function saveLook(root, look, rt = window.KPTURuntime) { return setNoteFolderTableView(root.id, wardrobeLookView(root, look), rt); }
// 코디 그림을 [입은 모습]으로 볼지(폴더 보기 설정 한 칸).
export async function saveWorn(root, worn, rt = window.KPTURuntime) { return setNoteFolderTableView(root.id, wardrobeWornView(root, worn), rt); }
// 예전 옷장에 [자세히] 칸이 없으면 더한다(처음 누를 때 한 번). 바뀐 폴더 목록을 돌려준다.
export async function ensureDetailProps(root, folders, rt = window.KPTURuntime) {
  const def = withDetailProps(root, folders);
  return def ? replace(folders, root.id, {props_def: await setNoteFolderProps(root.id, def, rt)}) : folders;
}

// '지난 옷' 칸 넷을 종류 폴더에 갖추고(없는 것만, 옷장에 사람이 만든 같은 이름 칸이 있으면 그것) 새 사유를 더하거나(add) 이름을 고친다(rename). 돌려줌 folders.
export const ensurePastCloth = (rootId, folders, {add = [], rename = []} = {}, rt = window.KPTURuntime) => savePastProps({folders, rootId, want: CLOTH_PAST_PROPS, propsOf: list => clothPastProps(rootId, list), placesOf: list => clothPastPlaces(rootId, list), add, rename}, rt);

// ---------- 시트에서 가져오기(요청 4756번, 설계 docs/design/wardrobe-sheet.md) ----------
// 시트·그림은 사용자 드라이브 원본을 읽기만 한다(서버 함수 wardrobe-sheet). 옷에는 파일 id만 적고(metadata.wardrobe.sheet) 첨부로 넣지 않는다 —
// 그래서 옷 삭제·사진 바꾸기·휴지통 비우기(모두 첨부만 다룸)가 원본 파일에 닿지 않는다.
const SHEET_FN = '/functions/v1/wardrobe-sheet';
const askSheet = (query, rt) => rt.api(`${SHEET_FN}?${new URLSearchParams(query)}`, {singleFlight: false, timeoutMs: 60000});
export async function pickFiles(kind, {q = '', id = ''} = {}, rt = window.KPTURuntime) {
  const got = await askSheet({action: 'pick', kind, ...(q ? {q} : {}), ...(id ? {id} : {})}, rt);
  return (Array.isArray(got?.files) ? got.files : []).filter(f => isFileId(f?.id)).map(f => ({id: f.id, name: String(f.name || '')}));
}
// notes = 지금 옷 노트들(적어 둔 지문과 견주어 바뀐 그림의 작은 사본만 지운다 — 다음에 새로 만든다). 사본을 못 지웠으면 읽기를 실패로 끝내 다음에 다시 한다(새 지문만 적히고 옛 사본이 남지 않게).
export async function readSheet(source, {force = false, notes = []} = {}, rt = window.KPTURuntime) {
  const got = await askSheet({action: 'read', sheet: source.sheet, ...(source.folder ? {folder: source.folder} : {}), ...(!force && source.stamp ? {stamp: source.stamp} : {})}, rt);
  if (got?.same === true) return {same: true};
  if (!Array.isArray(got?.rows) || typeof got.stamp !== 'string') throw new Error('시트를 읽지 못했어요.');
  const read = readItems(got.rows, got.pics), news = fileNews(got.pics, got.links, {items: read.items, notes}), stale = staleFiles(notes, news), plain = wornFiles((got.pics || []).filter(f => isFileId(f?.id))).plain;
  await Promise.all([dropThumbs([...stale.changed, ...plainStale(notes, plain).map(x => thumbKey(x.id, thumbVer(x.which === 'on' ? 'wear' : 'pic', x.v))).filter(Boolean), ...stale.was.map(x => thumbKey(x.id, thumbVer(x.which, x.ver))).filter(Boolean)], rt), dropOldThumbs(stale.ask, rt).catch(() => {})]);
  return {stamp: got.stamp, news, plain, over: got.over === true, outfits: readOutfits(got.outfits), ...read};
}
// 연결 저장. 옷장 폴더가 아직 없으면 만든다. 바뀐 폴더 목록을 돌려준다.
export async function saveSource(folders, source, rt = window.KPTURuntime) {
  const a = await ensureRoot(folders, rt), view = await setNoteFolderTableView(a.root.id, wardrobeSourceView(a.root, sourceValue(source)), rt);
  return replace(a.folders, a.root.id, {table_view: view});
}
// 시트 값이 들어갈 칸이 옷장에 없으면 더한다(예전 옷장에는 특이사항 등이 없다). 사람이 지운 칸은 되살리지 않고, 자리가 모자라면 들어가는 데까지만 — 나머지 칸은 그대로 들어간다.
async function ensureSheetProps(root, folders, rt) {
  const now = Array.isArray(root.props_def) ? root.props_def : [], have = new Set([...now, ...effectiveProps(root.id, folders)].map(p => p.name));
  let def = now;
  for (const name of ROOT_PROPS) if (!have.has(name)) { try { def = name === COLOR_NOTE ? propsDef(def, [{name, type: 'text'}]) : templateDef(def, 'wardrobe', undefined, [name]); } catch { break; } }
  if (def === now) return folders;
  try { return replace(folders, root.id, {props_def: await setNoteFolderProps(root.id, def, rt)}); } catch { return folders; }
}
// 시트의 색이 옷장 목록에 없으면 더한다. 실제로 그 값이 들어갈 옷(새 옷, 색이 비었거나 지금 색이 마지막으로 가져온 색인 옷)의 것만 — 사람이 고치거나 지운 색 이름이 시트 때문에 되살아나지 않는다. 자리가 없으면 그 색만 빈다.
async function ensureSheetColors(rootId, folders, jobs, held, rt) {
  const prop = colorProp(rootId, folders); if (!prop) return folders;
  const open = ({id}) => { const note = id && held?.(id); if (!note) return !id; const now = (prop.options || []).find(o => o.id === note.props?.[prop.id])?.name || null, last = sheetOf(note)?.last; return last && Object.hasOwn(last, '색') ? now === last['색'] : now === null; };
  const add = [...new Set(jobs.filter(open).map(j => j.item.values['색']).filter(w => w && !colorName(prop, w)))].slice(0, OPTION_LIMIT - (prop.options || []).length); if (!add.length) return folders;
  try { return (await saveColors(folders, {add}, rt)).folders; } catch { return folders; }
}
const TEE_KINDS = [HALF_TEE, LONG_TEE]; // 시트 읽기는 티셔츠 폴더를 새로 만들지 않는다(이미 '상의'에 든 옷이 옮겨지지 않게). 사람이 만든 뒤에는 시트 낱말대로 간다
const FALLBACK_KIND = '소품'; // 모르는 종류 낱말의 새 옷이 갈 곳(종류 폴더를 시트 낱말대로 늘리지 않는다)
const placeOf = (folder, rootId, folders) => folder && {id: folder.id, name: folder.name, defs: clothProps(folder.id, rootId, folders)};
// 시트 '처분' 낱말이 사유 칸에 없으면 칸·사유를 먼저 갖춘다. 자리가 없으면(칸·사유 상한) 그 칸만 빼고 나머지는 그대로 들어간다.
async function ensureSheetPast(rootId, folders, jobs, rt) {
  const words = [...new Set(jobs.map(j => j.item.values[REASON]).filter(Boolean))]; if (!words.length) return folders;
  const tight = v => v.replace(/\s/g, ''), now = reasonProp(clothPastProps(rootId, folders))?.options || CLOTH_PAST_PROPS[0].options.map(([name]) => ({name}));
  const add = words.filter((w, i) => !now.some(o => tight(o.name) === tight(w)) && words.findIndex(x => tight(x) === tight(w)) === i);
  try { return await ensurePastCloth(rootId, folders, {add}, rt); } catch (error) { if (error?.code !== 'past_full') throw error; return folders; }
}
// 화면이 든 노트로 먼저 견주어 쓸 것이 없는 옷·코디는 읽지도 쓰지도 않는다(요청 4954). held(id) = 화면이 지금 든 노트.
// 방금 읽은 목록(fresh)이 아니면 다른 기기에서 바뀌었을 수 있어 판(updated_at)을 한 번에 견주고, 다른 것만 다시 읽는 길로 보낸다(못 견주면 모두).
const HELD = ['updated_at', 'title', 'raw_text', 'doc', 'props', 'metadata'];
async function trusted(jobs, held, fresh, rt) {
  const ids = jobs.map(j => j.id).filter(Boolean); if (!held || !ids.length) return () => null;
  const versions = fresh ? null : await readNoteVersions(ids, rt).catch(() => new Map());
  return id => { const note = held(id); return note && HELD.every(k => k in note) && (!versions || versions.get(id) === note.updated_at) ? note : null; };
}
// 옷 한 벌 저장: 든 노트로 계산해 쓸 것이 없으면 요청 0번(null). 있으면 지금처럼 새로 읽고 그 판에 다시 계산해 쓴다.
const saveIfNeeded = (id, have, build, rt) => { const now = have(id); return now && !build(now) ? null : saveWardrobeNote(id, build, rt); };
// jobs = [{item, id|null}](id null = 새 옷). 폴더와 칸을 먼저 차례로 갖춘 뒤 옷은 네 벌씩 함께 저장한다. line(id, 일) = 그 옷의 다른 쓰기 뒤에 줄 세우기.
// 돌려줌 {folders, rows:[{row, changed, made}](읽지 않고 넘어간 옷은 없다), failed, gone:[휴지통에 있어 만들지 않은 코드]}. isCurrent가 거짓이 되면 남은 옷은 보내지 않는다.
export async function applySheet(folders, jobs, {line = (id, run) => run(), isCurrent = () => true, news = null, held = null, fresh = false} = {}, rt = window.KPTURuntime) {
  const out = {folders, rows: [], failed: 0, gone: []}; if (!jobs.length) return out;
  const a = await ensureRoot(folders, rt);
  out.folders = await ensureSheetProps(a.root, a.folders, rt);
  out.folders = await ensureSheetColors(a.root.id, out.folders, jobs, held, rt);
  const kinds = new Map();
  for (const {item, id} of jobs) {
    const word = item.values[KIND] || '', key = word + (id ? '' : '+'); if (kinds.has(key)) continue;
    const choices = kindChoices(a.root.id, out.folders).filter(c => c.id || !TEE_KINDS.includes(c.name)), choice = kindFor(word, choices) || (id ? null : choices.find(c => c.name === FALLBACK_KIND) || choices[0]);
    if (!choice) { kinds.set(key, null); continue; }
    const got = await ensurePlace(out.folders, choice, rt); out.folders = got.folders; kinds.set(key, got.kind.id);
  }
  out.folders = await ensureSheetPast(a.root.id, out.folders, jobs, rt);
  const at = id => out.folders.find(f => f.id === id) || null, ws = rt.context.read()?.workspace?.id, have = await trusted(jobs, held, fresh, rt);
  const one = async ({item, id}) => {
    const to = placeOf(at(kinds.get((item.values[KIND] || '') + (id ? '' : '+'))), a.root.id, out.folders);
    if (!id) {
      const next = mergeItem(null, item, null, to, news), noteId = await clothId(ws, a.root.id, item.code);
      try { out.rows.push({row: await createNoteDoc({id: noteId, title: next.title, raw_text: '', folder: at(to.id), props: next.props, wardrobe: {sheet: next.sheet}}, rt), changed: true, made: true}); }
      catch (error) {
        if (error?.status !== 409) throw error;
        const row = await readNoteDoc(noteId, rt); // 다른 기기가 먼저 만들었으면 그 옷을 쓰고, 안 보이면 휴지통에 있는 것이다
        if (row) out.rows.push({row, changed: true, made: false}); else out.gone.push(item.code);
      }
      return;
    }
    let changed = false, moved = false;
    const build = note => {
      const here = noteFolderId(note, out.folders), kind = here && kindOf(here, a.root.id, out.folders), from = {...placeOf(at(here) || a.root, a.root.id, out.folders), name: at(kind)?.name || null};
      // 종류 폴더 안 더 깊은 폴더에 있는 옷은 같은 종류면 그 자리에 둔다.
      const next = mergeItem(note, item, from, to, news);
      changed = next.changed; moved = !!next.kind;
      return next.same ? null : {title: next.title, props: next.props, wardrobe: {sheet: next.sheet}, folder: next.kind && at(next.kind.id)};
    };
    const row = await line(id, () => saveIfNeeded(id, have, build, rt));
    if (row) out.rows.push({row, changed, moved, made: false});
  };
  await inFours(jobs, one, isCurrent, out);
  return out;
}
// 넣은 무지티 그림의 파일 id를 옷 한 벌에 적는다(jobs = wardrobe-plain-model.mjs plainJobs). 돌려줌 [저장된 옷 노트].
export async function savePlain(jobs, line, rt = window.KPTURuntime) {
  const rows = []; for (const {id, plain} of jobs) { const row = await line(id, () => saveWardrobeNote(id, () => ({wardrobe: {plain}}), rt)); if (!row) throw new Error('missing'); rows.push(row); }
  return rows;
}
async function inFours(jobs, one, isCurrent, out) {
  const queue = [...jobs];
  await Promise.all(Array.from({length: 4}, async () => {
    while (queue.length && isCurrent()) { const job = queue.shift(); try { await one(job); } catch { out.failed++; } }
  }));
}

// ---------- 코디(요청 4756번, 설계 docs/design/wardrobe-outfit.md): '옷장/코디' 하위 폴더의 노트 하나 = 코디 한 벌 ----------
async function ensureOutfitFolder(root, folders, rt) {
  const has = outfitFolders(root.id, folders)[0]; if (has) return {folders, folder: has};
  const row = await createNoteFolder({name: OUTFIT_FOLDER, parent_id: root.id, sort_order: sortOrder(folders, root.id)}, rt), folder = {props_def: null, table_view: null, ...row};
  return {folders: [...folders, folder], folder};
}
// 새 코디 저장. 돌려줌 {folders, note}.
export async function createOutfit(folders, {name, outfit, lay = null}, rt = window.KPTURuntime) {
  const a = await ensureRoot(folders, rt), b = await ensureOutfitFolder(a.root, a.folders, rt);
  return {folders: b.folders, note: await createNoteDoc({title: name, raw_text: '', folder: b.folder, wardrobe: {outfit, ...(lay ? {lay} : {})}}, rt)};
}
// ---------- 입은 옷 사진 기록(요청 5186번, 설계 docs/design/wardrobe-shot.md) ----------
// '코디' 폴더까지 갖춘다. 돌려줌 {folders, folder}.
export async function outfitPlace(folders, rt = window.KPTURuntime) { const a = await ensureRoot(folders, rt); return ensureOutfitFolder(a.root, a.folders, rt); }
// 그날 기록 노트 하나. id는 화면이 정한다 — 답이 끊겨 다시 보내면 서버가 거절(409)하고, 이미 있는 그 기록을 쓴다.
export async function createShot(folder, {id, day, title}, rt = window.KPTURuntime) {
  try { return await createNoteDoc({id, title, raw_text: '', folder, wardrobe: {shot: true, worn: [day], outfit: []}}, rt); }
  catch (error) { const row = error?.status === 409 ? await readNoteDoc(id, rt) : null; if (!row) throw error; return row; }
}
// 사진 속 옷 읽기(서버 함수 ai-assist wear_photo — 운영자 생활 기능만, 하루·월 상한 안에서). images = 줄인 사진 data URL, clothes = 번호 순서의 내 옷({slot, color, text}).
export const canReadWear = (rt = window.KPTURuntime) => aiOn(rt); // AI를 끈 계정이면 부르지 않고 단추도 없다(사진·달력·손으로 고르기는 그대로)
export async function readWear(images, clothes, rt = window.KPTURuntime) {
  const got = await rt.api('/functions/v1/ai-assist', {method: 'POST', body: {kind: 'wear_photo', images, clothes}, singleFlight: false, timeoutMs: 70000});
  if (got?.kind !== 'wear_photo' || !Array.isArray(got.items)) throw new Error('옷을 읽지 못했어요.');
  return got.items;
}
// 시트 '코디' 탭 줄 반영. jobs = [{item, id|null}], ids = 코드 → 옷 노트 id, clothes = 옷 노트(윗옷 종류를 알려고 — 코디 줄과 같은 판별). 입을 옷을 하나도 못 찾은 새 줄은 만들지 않는다(skipped).
// 같은 이름은 늘 같은 노트 id라 두 번 읽어도 하나만 생기고, 휴지통에 있으면(서버가 거절하는데 안 보임) 만들지 않고 gone에 적는다.
export async function applyOutfits(folders, jobs, ids, {gone = [], line = (id, run) => run(), isCurrent = () => true, clothes = [], held = null, fresh = false} = {}, rt = window.KPTURuntime) {
  const out = {folders, rows: [], failed: 0, gone: [], skipped: 0}; if (!jobs.length) return out;
  const a = await ensureRoot(folders, rt), ws = rt.context.read()?.workspace?.id, dropped = new Set(gone); out.folders = a.folders;
  const byId = new Map(clothes.map(n => [n.id, n])), topOf = id => { const n = byId.get(id), k = n && clothKindOf(kindNameIn(noteFolderId(n, out.folders), a.root.id, out.folders), noteLineTitle(n), rowSet(n)); return WEAR_ROWS.includes(k) ? k : null; };
  const todo = [];
  for (const job of jobs) {
    if (job.id) { todo.push(job); continue; }
    const newId = await outfitId(ws, a.root.id, job.item.key); if (dropped.has(outfitGone(newId))) continue;
    if (mergeOutfit(null, job.item, ids, [], topOf).empty) out.skipped++; else todo.push({...job, newId});
  }
  if (!todo.length) return out;
  const b = await ensureOutfitFolder(a.root, a.folders, rt); out.folders = b.folders;
  const defsOf = id => effectiveProps(id, out.folders), have = await trusted(todo, held, fresh, rt);
  await inFours(todo, async ({item, id, newId}) => {
    if (!id) {
      const next = mergeOutfit(null, item, ids, defsOf(b.folder.id), topOf);
      try { out.rows.push({row: await createNoteDoc({id: newId, title: next.title, raw_text: next.why, folder: b.folder, props: next.props, wardrobe: {outfit: next.outfit, sheet: next.sheet}}, rt), changed: true, made: true}); }
      catch (error) {
        if (error?.status !== 409) throw error;
        const row = await readNoteDoc(newId, rt);
        if (row) out.rows.push({row, changed: true, made: false}); else out.gone.push(outfitGone(newId));
      }
      return;
    }
    let changed = false;
    const build = note => {
      const next = mergeOutfit(note, item, ids, defsOf(noteFolderId(note, out.folders) || b.folder.id), topOf);
      changed = next.changed;
      return next.same ? null : {props: next.props, ...(note.doc ? {} : {raw_text: next.why}), wardrobe: {outfit: next.outfit, sheet: next.sheet}};
    };
    const row = await line(id, () => saveIfNeeded(id, have, build, rt));
    if (row) out.rows.push({row, changed, made: false});
  }, isCurrent, out);
  return out;
}

// ---------- 오늘 날씨(요청 4756번, 설계 docs/design/wardrobe-weather.md) ----------
// 내 지역의 오늘 예보 {able(서버가 준비됐나), region, day}. 오늘 처음이면 서버 함수가 한 번 받아 표에 넣는다. 2.5초 안에 안 오면 받아 둔 오늘 줄로(늦게 온 것은 다음에 열 때).
export async function readWeather(today, rt = window.KPTURuntime) {
  let got;
  try { got = await rt.api('/rest/v1/rpc/app_weather_today', {method: 'POST', body: {}, singleFlight: false}); }
  catch (error) { if (error?.status === 404) return {able: false, region: null, day: null}; throw error; }
  if (!got || typeof got !== 'object' || !Array.isArray(got.days)) return {able: false, region: null, day: null};
  if (got.region && got.fresh !== true) {
    const now = got, late = new Promise(done => setTimeout(() => done(now), 2500));
    got = await Promise.race([rt.api('/functions/v1/weather-feed', {method: 'POST', body: {}, singleFlight: false, timeoutMs: 15000}).then(x => Array.isArray(x?.days) ? x : now, () => now), late]);
  }
  return {able: true, region: typeof got.region === 'string' ? got.region : null, day: got.days.find(d => d?.day === today && Number.isFinite(d.tmin) && Number.isFinite(d.tmax)) || null};
}
export async function saveRegion(root, region, rt = window.KPTURuntime) { return setNoteFolderTableView(root.id, wardrobeRegionView(root, region), rt); }
export async function goneOutfits(root, keys, rt = window.KPTURuntime) { return Promise.all(keys.map(async key => outfitGone(await outfitId(rt.context.read()?.workspace?.id, root.id, key)))); }
