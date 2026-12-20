// LIFE-L3 생활 › 식물의 서버 길(요청 4634·4187번, 설계 docs/design/life-tab.md 3-2·4절 — 확정 5번 '지금처럼 노트·기록 표에 저장, 화면만 생활 전용').
// 새 저장소 없음: 식물 = 노트(basket-data.js 소유자 RLS 길), 칸 = 폴더 속성(식물 틀), 식물 표시 = 폴더 보기 설정 life(note-folders-data.js),
// 기록 = app_note_timeline(note-timeline-data.js, PR 4576). 화면은 이 파일의 함수만 부른다. 기기 저장 없음.
import {readFolderNotes, createNoteDoc, readNoteDoc} from './basket-data.js';
import {readNoteFolders, createNoteFolder, deleteNoteFolder, setNoteFolderTableView, setNoteFolderProps} from './note-folders-data.js';
import {templateDef, propsDef, effectiveProps, addOption, renameOption, setValue} from './note-props-model.mjs';
import {noteFolderId} from './note-tree.mjs';
import {nextSortOrder, folderSiblings} from './library-tree.js';
import {plantFolder, plantCandidates, plantsOnView, treeIds, plantProp, seenValue, PLACE, STARTED, GROUP, GROUP_PROP, SEEN, PLANT_FOLDER_NAME, PLANT_DEF, PAST_PROPS, REASON, REASON_MAX} from './life-plants-model.mjs';
import {lifeOf} from './life-folders.mjs';
import {listNoteTimeline, addNoteTimeline, editNoteTimeline} from './note-timeline-data.js';
import {entryBody, photoDays, placeEntry} from './note-timeline-model.mjs';
import {photoTaken, samePhoto} from './photo-taken-model.mjs';
import {uploadDiaryPhoto, shrinkPhoto} from './diary-data.js';
import {videoLook, keepLook} from './note-video.js';

const sortOrder = (folders, parentId) => nextSortOrder(folderSiblings(folders, {free: true, parentId: parentId || null}));
const replace = (folders, id, patch) => folders.map(f => f.id === id ? {...f, ...patch} : f);
const missing = error => /404|PGRST205|42P01|app_note_timeline/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);

const notesOf = async (root, folders, rt) => {
  const ids = [...treeIds(root.id, folders)];
  const rows = await readFolderNotes(ids, {names: root.parent_id ? [] : [root.name]}, rt);
  const tree = new Set(ids);
  return rows.filter(n => !n.parent_note_id && tree.has(noteFolderId(n, folders)));
};
// 폴더와 식물 노트를 함께 읽는다. 식물 폴더가 아직 없으면 notes = [] 이고 만들지 않는다(첫 [저장] 때 만든다).
// 예전에 식물 틀을 깐 폴더면 여기서 life 표시를 붙인다(화면 버튼 없이 저절로 — 설계 4-2). 둘 이상이면 노트가 많은 쪽을 고르고 picked로 알린다. 못 붙여도 식물은 그대로 보인다.
export async function readPlants(rt = window.KPTURuntime) {
  const got = await readNoteFolders(rt);
  if (!got.ready) throw new Error('식물을 불러오지 못했어요.');
  let folders = got.folders, root = plantFolder(folders), picked = null;
  if (!root) return {folders, root: null, notes: [], picked};
  const cands = lifeOf(root) ? [] : plantCandidates(folders);
  if (cands.length > 1) {
    const counts = await Promise.all(cands.map(async f => [f, (await notesOf(f, folders, rt).catch(() => [])).length]));
    root = counts.sort((a, b) => b[1] - a[1] || (a[0].sort_order ?? 0) - (b[0].sort_order ?? 0))[0][0];
    picked = {name: root.name, total: cands.length};
  }
  const [notes] = await Promise.all([notesOf(root, folders, rt), lifeOf(root) ? null : adoptFolder(root.id, folders, rt).then(next => { folders = next; }, () => {})]);
  return {folders, root: folders.find(f => f.id === root.id), notes, picked};
}
// 폴더 하나를 생활의 식물로: life 표시 + 칸이 하나도 없으면 식물 틀 칸. 바뀐 폴더 목록을 돌려준다.
export async function adoptFolder(id, folders, rt = window.KPTURuntime) {
  const view = await setNoteFolderTableView(id, plantsOnView(folders.find(f => f.id === id)), rt);
  let next = replace(folders, id, {table_view: view});
  if (!effectiveProps(id, next).length) next = replace(next, id, {props_def: await setNoteFolderProps(id, templateDef(next.find(f => f.id === id)?.props_def, 'plant'), rt)});
  return next;
}
// 식물은 '노트 폴더로 되돌리기'가 없다: 식물 틀 칸이 깔린 옛 폴더는 life 표시가 없어도 열 때 다시 붙는 길(readPlants)이라, 표시만 떼어서는 되돌려지지 않는다(옷장과 달리 되돌림을 남길 DB 칸이 없음 — PR 본문 '남은 위험').

// 식물 폴더가 없으면 만든다. 표시를 못 붙이면(다른 기기가 먼저 만들었거나 저장 실패) 방금 만든 빈 폴더는 지우고, 서버에 식물 폴더가 있으면 그것을 쓴다.
async function ensureRoot(folders, rt) {
  const now = plantFolder(folders);
  if (now) return {folders, root: now};
  const row = await createNoteFolder({name: PLANT_FOLDER_NAME, parent_id: null, sort_order: sortOrder(folders, null)}, rt);
  try {
    const next = await adoptFolder(row.id, [...folders, {props_def: null, table_view: null, ...row}], rt);
    return {folders: next, root: next.find(f => f.id === row.id)};
  } catch (error) {
    await deleteNoteFolder(row.id, rt).catch(() => {});
    const again = await readNoteFolders(rt), root = again.ready ? plantFolder(again.folders) : null;
    if (!root) throw error;
    return {folders: again.folders, root};
  }
}
// 장소 이름이 고르기 칸에 없으면 칸 목록에 더한다(전에 쓴 장소는 그대로 씀). 돌려줌 {folders, id}.
async function ensurePlace(root, folders, name, rt) {
  if (!name) return {folders, id: null};
  const prop = plantProp(effectiveProps(root.id, folders), PLACE, 'select');
  if (!prop) return {folders, id: null};
  const has = (prop.options || []).find(o => o.name === name);
  if (has) return {folders, id: has.id};
  const owner = folders.find(f => (f.props_def || []).some(p => p.id === prop.id)) || root;
  const def = await setNoteFolderProps(owner.id, addOption(owner.props_def, prop.id, name), rt);
  const next = replace(folders, owner.id, {props_def: def}), made = plantProp(effectiveProps(root.id, next), PLACE, 'select')?.options?.find(o => o.name === name);
  return {folders: next, id: made?.id || null};
}
// '구분' 칸(내 식물·길에서 본 식물)이 없으면 식물 폴더에 만든다(처음 옮길 때 한 번). 돌려줌 {folders, prop, value}.
export async function ensureSeen(root, folders, rt = window.KPTURuntime) {
  const has = seenValue(effectiveProps(root.id, folders)); if (has) return {folders, ...has};
  const prop = plantProp(effectiveProps(root.id, folders), GROUP, 'select'), owner = prop ? folders.find(f => (f.props_def || []).some(p => p.id === prop.id)) || root : root;
  const def = await setNoteFolderProps(owner.id, prop ? addOption(owner.props_def, prop.id, SEEN) : propsDef(owner.props_def, [GROUP_PROP]), rt), next = replace(folders, owner.id, {props_def: def});
  return {folders: next, ...seenValue(effectiveProps(root.id, next))};
}
// '지난 식물' 칸 셋을 갖추고(없는 것만), 새 사유를 더하거나(add) 이름을 고친다(rename: [[옛 이름, 새 이름]]). 칸 목록은 통째로 저장되므로
// 쓸 일이 있을 때만 서버에서 폴더를 새로 읽고 그 위에 고친다(다른 기기가 방금 더한 칸·사유를 덮지 않게). 돌려줌 {folders, props}.
export async function ensurePast(root, folders, {add = '', rename = []} = {}, rt = window.KPTURuntime) {
  const plan = list => {
    const props = effectiveProps(root.id, list), lack = PAST_PROPS.filter(p => !plantProp(props, p.name, p.type)), reason = plantProp(props, REASON, 'select');
    return {props, lack, reason, need: lack.length > 0 || rename.length > 0 || !!add && !reason?.options?.some(o => o.name === add)};
  };
  let now = plan(folders); if (!now.need) return {folders, props: now.props};
  const got = await readNoteFolders(rt); if (!got.ready || !got.folders.some(f => f.id === root.id)) throw new Error('식물을 불러오지 못했어요.');
  let next = got.folders; now = plan(next);
  const save = async (id, def) => { next = replace(next, id, {props_def: await setNoteFolderProps(id, def, rt)}); now = plan(next); };
  const ownerOf = prop => next.find(f => (f.props_def || []).some(p => p.id === prop.id)) || next.find(f => f.id === root.id);
  if (now.lack.length) await save(root.id, propsDef(next.find(f => f.id === root.id).props_def, now.lack));
  if (add || rename.length) {
    const owner = ownerOf(now.reason), id = now.reason.id, first = now.reason.options || []; let def = owner.props_def;
    for (const [old, name] of rename) { const o = first.find(x => x.name === old); if (o) def = renameOption(def, id, o.id, name); }
    const names = () => def.find(p => p.id === id).options.map(o => o.name);
    if (new Set(names()).size !== names().length) throw Object.assign(new Error('같은 이름의 사유가 있어요.'), {code: 'reason_same'});
    if (add && !names().includes(add)) def = addOption(def, id, [...add].slice(0, REASON_MAX).join(''));
    if (def !== owner.props_def) await save(owner.id, def);
  }
  return {folders: next, props: now.props};
}
// 새 식물 한 그루: 폴더(없으면)·장소(새 이름이면) 갖춤 → 노트 하나. 번호는 서버가 붙인다(P-00n).
export async function createPlant(folders, {title, place, day, seen = false}, rt = window.KPTURuntime) {
  const a = await ensureRoot(folders, rt), g = seen ? await ensureSeen(a.root, a.folders, rt) : null, b = g || await ensurePlace(a.root, a.folders, place, rt);
  const defs = effectiveProps(a.root.id, b.folders), where = plantProp(defs, PLACE, 'select'), when = plantProp(defs, STARTED, 'date');
  let props = null;
  if (where && b.id) props = setValue(props, where.id, b.id);
  if (g) props = setValue(props, g.prop, g.value);
  else if (when && day) props = setValue(props, when.id, day);
  const note = await createNoteDoc({title, raw_text: '', folder: a.root, props}, rt);
  return {folders: b.folders, root: b.folders.find(f => f.id === a.root.id) || a.root, note};
}
// 칸 값 하나(장소를 새 이름으로 고를 때 쓰는 새 고르기 항목 만들기).
export async function placeId(root, folders, name, rt = window.KPTURuntime) { return ensurePlace(root, folders, name, rt); }

// ---- 기록(app_note_timeline) ----
// 한 번에 여러 그루의 기록 줄(물 준 날 계산용 — 날짜·표시만). 표가 아직 없으면 null(DB 적용 전).
export async function readLogSummary(noteIds, rt = window.KPTURuntime) {
  if (!noteIds.length) return [];
  try {
    const rows = await rt.api(`/rest/v1/app_note_timeline?note_id=in.(${noteIds.map(encodeURIComponent).join(',')})&deleted_at=is.null&select=note_id,day,marks,nums,created_at&order=day.desc&limit=5000`);
    return Array.isArray(rows) ? rows : [];
  } catch (error) { if (missing(error)) return null; throw error; }
}
// 새 사진을 식물 노트에 붙이고(기록 사진은 그 노트 첨부만 가리킴) 대표 사진으로 맨 앞에 둔다 — 옛 사진은 기록이 쓰므로 빼지 않는다.
export async function moveFirst(id, fileId, rt = window.KPTURuntime) {
  const row = await readNoteDoc(id, rt), files = Array.isArray(row?.attachments) ? row.attachments : [];
  if (!row || !files.some(f => f?.drive_file_id === fileId)) throw new Error('사진을 찾지 못했어요.');
  const next = [...files].sort((a, b) => (b?.drive_file_id === fileId) - (a?.drive_file_id === fileId));
  if (next.every((f, i) => f === files[i])) return row;
  const saved = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(row.updated_at)}&select=id,updated_at,attachments`,
    {method: 'PATCH', prefer: 'return=representation', body: {attachments: next, updated_at: new Date().toISOString()}, singleFlight: false});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('노트가 그사이 바뀌었어요.'), {code: 'note_changed'});
  return saved[0];
}

// ---- 사진 → 찍은 날 기록(요청 4187 '사진 기록은 사진 날짜로') ----
// 식물에 사진을 넣는 모든 길이 이 둘을 차례로 부른다: attachPlantPhoto(노트에 붙임) → recordPlantPhotos(찍은 날 기록에 넣음).
// 찍은 날 판단은 photo-taken-model.mjs photoTaken 한 곳. known = 사진 목록에서 고른 사진이면 그 목록 칸({taken_at, approx, name}).
// 같은 사진이 이미 붙어 있으면 다시 올리지 않는다. 돌려줌 {fileId, taken: {iso, day, from}, row: {updated_at, attachments}}.
export async function attachPlantPhoto(id, file, {known = null, taken = null, isCurrent = () => true, rt = window.KPTURuntime} = {}) {
  const at = taken || await photoTaken(file, {known}), [row, small] = await Promise.all([readNoteDoc(id, rt), shrinkPhoto(file)]);
  if (!row) throw new Error('missing');
  const has = samePhoto(row.attachments, {name: known?.name || file.name, iso: at.iso, size: small.size});
  if (has) return {fileId: has.drive_file_id, taken: at, row};
  const sent = await uploadDiaryPhoto(row, small, {rt, source: file, ownEnd: true, isCurrent, taken: at.iso});
  if (!sent.added) throw new Error('missing');
  return {fileId: sent.added.drive_file_id, taken: at, row: {updated_at: row.updated_at, attachments: sent.attachments}};
}
// 영상도 같은 길로 붙인다(줄이지 않은 원본, 같은 올리기 함수·같은 100MB 한도). 첫 장면은 이번 접속 동안만 들고 있고, 그 뒤에는 Drive가 만든 썸네일을 쓴다. 돌려줌 + ms(길이, 모르면 0).
export async function attachPlantVideo(id, file, {isCurrent = () => true, rt = window.KPTURuntime} = {}) {
  const [taken, look, row] = await Promise.all([photoTaken(file), videoLook(file), readNoteDoc(id, rt)]);
  if (!row) throw new Error('missing');
  const has = samePhoto(row.attachments, {name: file.name, iso: taken.iso, size: file.size});
  if (has) { keepLook(has.drive_file_id, look.poster, rt); return {fileId: has.drive_file_id, taken, ms: look.ms, row}; }
  const sent = await uploadDiaryPhoto(row, file, {rt, source: file, ownEnd: true, isCurrent, taken: taken.iso});
  if (!sent.added) throw new Error('missing');
  keepLook(sent.added.drive_file_id, look.poster, rt);
  return {fileId: sent.added.drive_file_id, taken, ms: look.ms, row: {updated_at: row.updated_at, attachments: sent.attachments}};
}
// 기록 몸통들(entryBody 결과, 날짜마다 하나)을 쓴다. 그 날짜에 기록이 있으면 거기에 더하고, 그사이 바뀌었으면 한 번 다시 읽어 더한다.
// 돌려줌 {rows: 그 식물의 새 기록 목록(표가 아직 없으면 null), saved: 쓴 줄 수}. 중간에 실패해도 다시 누르면 이미 든 사진은 빠진다.
export async function saveDayEntries(id, bodies, rt = window.KPTURuntime) {
  let rows = await listNoteTimeline(id, rt), saved = 0; if (!rows) return {rows, saved};
  for (const body of bodies) {
    for (let again = true; ; again = false) {
      const plan = placeEntry(rows, body, PLANT_DEF); if (!plan) break;
      try {
        const done = plan.row ? await editNoteTimeline(plan.row, plan.body, rt) : await addNoteTimeline(id, plan.body, rt);
        rows = plan.row ? rows.map(r => r.id === done.id ? done : r) : [done, ...rows]; saved++; break;
      } catch (error) { if (!again || error?.code !== 'timeline_changed') throw error; rows = await listNoteTimeline(id, rt) || []; }
    }
  }
  return {rows, saved};
}
// 노트에 붙은 사진들 → 찍은 날 기록. photos: [{id: drive_file_id, day: 찍은 날 또는 null}].
export function recordPlantPhotos(id, photos, {today, rt = window.KPTURuntime} = {}) {
  const ids = photos.map(p => p.id);
  return saveDayEntries(id, photoDays(photos, {today}).groups.map(g => entryBody({day: g.day, photos: g.photos}, {today, def: PLANT_DEF, photoIds: ids})), rt);
}
