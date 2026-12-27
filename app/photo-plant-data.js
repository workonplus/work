// PLANTPICK(요청 4187): 사진 → 식물의 서버 길. 새 저장소·새 권한 없음 — 식물 화면이 사진을 넣는 길 그대로:
// 줄인 사본을 식물 노트에 붙이고(diary-data.js uploadDiaryPhoto = basket-files) 그 사진을 가리키는 기록 한 줄(app_note_timeline)을 찍은 날짜로 더한다.
// 되돌리기 = 기록은 휴지통, 붙인 사본은 노트에서 빼고 Drive 휴지통. 사진 원본은 건드리지 않는다. 기기 저장 없음.
import {readNoteDoc} from './basket-data.js';
import {uploadDiaryPhoto, shrinkPhoto, pruneDiaryPhotos, ownerScope} from './diary-data.js';
import {addNoteTimeline, listNoteTimeline, trashNoteTimeline} from './note-timeline-data.js';
import {entryBody, notePhotoFiles, seoulDay} from './note-timeline-model.mjs';
import {noteDeletePath} from './basket-record-delete.js';
import {PLANT_PHOTOS, dayGroups, plantFileId, photoKey, withPlantPhotos} from './photo-plant-model.mjs';

const LANES = 3;
const workspace = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('업무 공간을 확인할 수 없어요.'); return encodeURIComponent(id); };
// 사진을 넣은 기록 줄(최근 먼저) — '최근에 넣은 식물 먼저' 차례. 못 읽으면 차례만 없이.
export async function readPhotoPuts(rt = window.KPTURuntime) {
  try { const rows = await rt.api('/rest/v1/app_note_timeline?deleted_at=is.null&photo_files=neq.%5B%5D&select=note_id,created_at&order=created_at.desc&limit=500'); return Array.isArray(rows) ? rows : []; } catch { return []; }
}
// 사진 화면에서 사진을 넣은 식물 노트만(정보 칸 '식물' 줄). 사진마다가 아니라 한 번에 읽는다.
export async function readPlantNotes(rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${workspace(rt)}&kind=eq.note&metadata->${PLANT_PHOTOS}=not.is.null&select=id,title,attachments,metadata&limit=1000`);
  if (!Array.isArray(rows)) throw new Error('식물을 확인하지 못했어요.');
  return rows;
}
// 노트를 다시 읽어 첨부·표시만 고친다. 읽은 판이 그대로일 때만 쓰고, 그사이 바뀌었으면 다시 읽는다.
async function editNote(id, change, rt) {
  for (let i = 0; i < 4; i++) {
    const row = await readNoteDoc(id, rt); if (!row) return null;
    const body = change(row); if (!body) return row;
    const saved = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(row.updated_at)}&select=id,title,updated_at,attachments,metadata`,
      {method: 'PATCH', prefer: 'return=representation', body: {...body, updated_at: new Date().toISOString()}, singleFlight: false});
    if (Array.isArray(saved) && saved.length === 1) return saved[0];
  }
  throw Object.assign(new Error('노트가 그사이 바뀌었어요.'), {code: 'note_changed'});
}
async function takeOut(id, files, rt) {
  const gone = new Set(files); if (!gone.size) return null;
  const row = await editNote(id, n => ({attachments: (n.attachments || []).filter(f => !gone.has(f?.drive_file_id)), metadata: withPlantPhotos(n.metadata, {}, files)}), rt);
  for (let i = 0; i < files.length; i += 20) void pruneDiaryPhotos(files.slice(i, i + 20), {rt});
  return row;
}
// 받은 그림에는 찍은 때가 없을 수 있어 사진 목록이 아는 찍은 때를 파일 시각으로 넘긴다(uploadDiaryPhoto가 첨부 taken_at으로 보냄).
const stamped = (file, item) => { const ms = item.approx ? NaN : Date.parse(item.taken_at || ''); return Number.isFinite(ms) ? new File([file], file.name, {type: file.type, lastModified: ms}) : file; };

// 한 식물에 사진들을 넣는다. fileOf(item) → File | null, copiesOf(item) → 같은 사진의 다른 출처 칸.
// 돌려줌 {note, added: [{item, id}], joined: [{item, id}], dup: [item], failed: [item], records: [기록 줄]}.
// joined(PLANTSHARE, 폰 공유로 받은 사진만) = 사진은 이미 붙어 있는데 어느 기록에도 없던 것(올리다 앱이 꺼진 자리 등): 다시 올리지 않고 기록만 채운다.
export async function putPhotos(noteId, items, {rt = window.KPTURuntime, fileOf, copiesOf = () => []} = {}) {
  const scope = ownerScope(rt), alive = () => scope === ownerScope(rt), first = await readNoteDoc(noteId, rt);
  if (!first) throw new Error('식물을 찾지 못했어요. 휴지통에 있을 수 있어요.');
  const had = new Map(items.map(x => [x, plantFileId(first, x, copiesOf(x))]).filter(([, id]) => id)), queue = items.filter(x => !had.has(x)), order = [...queue];
  const rows = [...had.keys()].some(x => x.source === 'share') ? await listNoteTimeline(noteId, rt) : null, used = new Set((rows || []).flatMap(r => r.photo_files || []));
  const dup = [...had.keys()].filter(x => x.source !== 'share' || !rows || used.has(had.get(x)));
  let joined = [...had].filter(([x]) => !dup.includes(x)).map(([item, id]) => ({item, id}));
  let added = [], failed = [];
  await Promise.all(Array.from({length: Math.min(LANES, queue.length)}, async () => {
    while (queue.length && alive()) {
      const item = queue.shift();
      try {
        const file = await fileOf(item); if (!file) throw new Error('photo');
        const source = stamped(file, item), sent = await uploadDiaryPhoto(first, shrinkPhoto(source), {rt, source, ownEnd: true, isCurrent: alive});
        if (!sent.added) throw new Error('photo');
        added.push({item, id: sent.added.drive_file_id});
      } catch { failed.push(item); }
    }
  }));
  if (!alive()) throw new Error('로그인이 바뀌어 멈췄어요.');
  added.sort((a, b) => order.indexOf(a.item) - order.indexOf(b.item));
  if (!added.length && !joined.length) return {note: first, added, joined, dup, failed, records: []};
  const records = [], lost = [], today = seoulDay();
  for (const g of dayGroups([...added, ...joined], today)) {
    const ids = g.list.map(a => a.id);
    try { records.push(await addNoteTimeline(noteId, entryBody({day: g.day, photos: ids}, {today, photoIds: ids}), rt)); }
    catch { lost.push(...g.list); }
  }
  // 기록을 남기지 못한 사진은 붙인 사본도 뺀다(기록 없는 사진이 남아 다음에 '이미 있어요'로 막히지 않게).
  if (lost.length) {
    const mine = lost.filter(a => added.includes(a)); failed = [...failed, ...lost.map(a => a.item)];
    added = added.filter(a => !lost.includes(a)); joined = joined.filter(a => !lost.includes(a)); await takeOut(noteId, mine.map(a => a.id), rt).catch(() => {});
  }
  const marks = Object.fromEntries(added.map(a => [a.id, photoKey(a.item)]).filter(([, v]) => v));
  let note = null;
  try { note = await editNote(noteId, n => (Object.keys(marks).length ? {metadata: withPlantPhotos(n.metadata, marks)} : null), rt); } catch { /* 표시만 빠진다 — 사진과 기록은 들어갔다 */ }
  return {note: note || first, added, joined, dup, failed, records};
}
// 방금 넣은 것을 되돌린다. made = 이번에 새로 만든 식물이면 그 노트도 휴지통으로.
export async function undoPut(noteId, {added, records}, {rt = window.KPTURuntime, made = false} = {}) {
  for (const r of records) await trashNoteTimeline(r.id, rt);
  const ids = added.map(a => a.id), note = await takeOut(noteId, ids, rt);
  if (made && note && !notePhotoFiles(note).length) await rt.api(noteDeletePath(noteId, rt.context.read()?.workspace?.id), {method: 'DELETE', prefer: 'return=representation'});
  return note;
}
// PLANTFIND ②('이 식물 같은 사진' [맞아요]): 이미 붙인 사진에 원본 식별값만 적기 · 붙인 사본 빼기. marks = {<첨부 drive_file_id>: '<출처>:<열쇠>'}. unmark = 사본은 두고 표시만 지울 것까지.
export const markPlantPhotos = (noteId, marks, rt = window.KPTURuntime) => editNote(noteId, n => ({metadata: withPlantPhotos(n.metadata, marks)}), rt);
export async function takeOutPhotos(noteId, files, rt = window.KPTURuntime, unmark = files) {
  await takeOut(noteId, files, rt);
  const rest = unmark.filter(id => !files.includes(id));
  if (rest.length) await editNote(noteId, n => ({metadata: withPlantPhotos(n.metadata, {}, rest)}), rt);
}
