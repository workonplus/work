// PLANTFIND ②(요청 4187): '이 식물 같은 사진' 물음의 서버 길. 표 app_plant_asks(migration 20261220100000)는 주인만 읽고 답(state)만 고친다 — 화면이 물음을 만들거나 지우지 못한다.
// [맞아요] = 식물 화면이 사진을 넣는 길 그대로(life-plants-data.js attachPlantPhoto → recordPlantPhotos: 같은 사진이 이미 붙어 있으면 다시 올리지 않고, 찍은 날 기록에 넣음).
// 원드라이브 원본은 건드리지 않는다. 기기 저장 없음.
import {odLibrary, odPhotoBlob} from './diary-onedrive.js';
import {toItem} from './photos-model.mjs';
import {shareFileName} from './photo-viewer-model.mjs';
import {readNoteDoc} from './basket-data.js';
import {ownerScope} from './diary-data.js';
import {attachPlantPhoto, recordPlantPhotos} from './life-plants-data.js';
import {listNoteTimeline, editNoteTimeline, trashNoteTimeline} from './note-timeline-data.js';
import {seoulDay} from './note-timeline-model.mjs';
import {markPlantPhotos, takeOutPhotos} from './photo-plant-data.js';
import {askItems, chunks, undoRecord} from './life-plant-asks-model.mjs';

const TABLE = '/rest/v1/app_plant_asks', enc = encodeURIComponent, LANES = 3;
const missing = error => /404|PGRST205|42P01|app_plant_asks/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);

// 이 식물의 물음 → 물을 사진 [칸(원드라이브 사진 + score)]. 물음이 없거나 표가 아직 없으면(DB 적용 전) 원드라이브에 묻지 않고 [].
export async function readAsks(note, rt = window.KPTURuntime) {
  let rows;
  try { rows = await rt.api(`${TABLE}?note_id=eq.${enc(note.id)}&state=eq.ask&select=item_key,score&order=score.desc.nullslast,item_key.asc&limit=1000`); }
  catch (error) { if (missing(error)) return []; throw error; }
  if (!Array.isArray(rows) || !rows.length) return [];
  const photos = [];
  for (const part of chunks(rows.map(r => r.item_key), 200)) {
    for (let cursor = null; ;) { const page = await odLibrary(rt, {filter: 'star', starIds: part, limit: 200, cursor}); photos.push(...page.items.map(toItem)); cursor = page.next; if (!cursor) break; }
  }
  return askItems(rows, photos, note);
}
// 답 적기. 돌려줌 없음(한 줄도 안 바뀌면 throw — 다른 작업공간·지워진 식물).
export async function answerAsks(noteId, keys, state, rt = window.KPTURuntime) {
  for (const part of chunks(keys, 50)) {
    const rows = await rt.api(`${TABLE}?note_id=eq.${enc(noteId)}&item_key=in.${enc(`(${part.map(k => `"${k.replace(/["\\]/g, c => `\\${c}`)}"`).join(',')})`)}&select=item_key`,
      {method: 'PATCH', prefer: 'return=representation', body: {state}, singleFlight: false});
    if (!Array.isArray(rows) || rows.length !== part.length) throw new Error('답을 저장하지 못했어요.');
  }
}

// 사진들(20장까지)을 이 식물에 넣고 '맞음'으로 적는다. 돌려줌 {added: [{item, id, fresh(이번에 올린 사본)}], recorded: [이번에 기록에 든 사진 id], failed: [칸]}.
// 기록을 못 남기면 이번에 올린 사본을 빼고 물음은 그대로 둔다. 중간에 앱이 꺼지면 물음이 남아 다음에 다시 답할 수 있다(이미 올린 사본은 다시 올리지 않음).
export async function putAsks(noteId, items, rt = window.KPTURuntime) {
  const scope = ownerScope(rt), alive = () => scope === ownerScope(rt), [note, before] = await Promise.all([readNoteDoc(noteId, rt), listNoteTimeline(noteId, rt)]);
  if (!note) throw new Error('식물을 찾지 못했어요. 휴지통에 있을 수 있어요.');
  const had = new Set((note.attachments || []).map(f => f?.drive_file_id)), old = new Set((before || []).flatMap(r => r.photo_files || [])), queue = [...items], added = [], failed = [];
  await Promise.all(Array.from({length: Math.min(LANES, queue.length)}, async () => {
    while (queue.length && alive()) {
      const item = queue.shift();
      try {
        const blob = await odPhotoBlob(rt, item.id, 'large'); if (!blob) throw new Error('photo');
        const got = await attachPlantPhoto(noteId, new File([blob], shareFileName(item, blob.type), {type: blob.type}), {known: item, rt, isCurrent: alive});
        added.push({item, id: got.fileId, day: got.taken.day, fresh: !had.has(got.fileId)});
      } catch { failed.push(item); }
    }
  }));
  if (!alive()) throw new Error('로그인이 바뀌어 멈췄어요.');
  if (!added.length) return {added, recorded: [], failed};
  const got = {added, failed, recorded: [...new Set(added.map(a => a.id))].filter(id => !old.has(id))};
  try {
    await recordPlantPhotos(noteId, added.map(a => ({id: a.id, day: a.day})), {today: seoulDay(), rt});
    await markPlantPhotos(noteId, Object.fromEntries(added.map(a => [a.id, `onedrive:${a.item.key}`])), rt);
    await answerAsks(noteId, added.map(a => a.item.key), 'yes', rt);
  } catch {
    await pull(noteId, got, rt).catch(() => {});
    return {added: [], recorded: [], failed: [...failed, ...added.map(a => a.item)]};
  }
  return got;
}
// 이번에 넣은 사진만 기록에서 빼고(그 기록에 남는 것이 없으면 기록은 휴지통), 이번에 올린 사본도 뺀다. 전부터 있던 사진·기록은 그대로.
async function pull(noteId, got, rt) {
  for (const row of await listNoteTimeline(noteId, rt) || []) {
    const plan = undoRecord(row, got.recorded);
    if (plan) await (plan.trash ? trashNoteTimeline(row.id, rt) : editNoteTimeline(row, {photo_files: plan.photos}, rt));
  }
  await takeOutPhotos(noteId, [...new Set(got.added.filter(a => a.fresh).map(a => a.id))], rt, [...new Set(got.added.map(a => a.id))]);
}
// [맞아요] 되돌리기: 넣은 것을 빼고 다시 물음으로.
export async function undoPutAsks(noteId, got, rt = window.KPTURuntime) {
  await pull(noteId, got, rt);
  await answerAsks(noteId, got.added.map(a => a.item.key), 'ask', rt);
}
