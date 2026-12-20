// PLANTPICK(요청 4187): 사진 화면 [식물에 넣기]의 화면 없는 계산 한 곳. 서버 길은 photo-plant-data.js, 판은 photo-plant.js.
// 식물에 넣은 사진은 식물 화면에서 사진을 넣을 때와 같은 길로 줄인 사본이 그 식물 노트 첨부가 되고(하루 기록으로 보내기와 같은 방식),
// 원본이 어느 사진인지는 노트 행의 기존 metadata 칸에 식별값으로 적는다: metadata.plant_photos = {<첨부 drive_file_id>: '<출처>:<열쇠>'}(DB 변경 없음).
import {notePhotoFiles, seoulDay} from './note-timeline-model.mjs';

export const PLANT_PHOTOS = 'plant_photos';
// share(PLANTSHARE): 폰 갤러리에서 공유로 받은 사진 — 열쇠는 받은 파일 내용의 지문(photo-plant-share.mjs). 같은 사진을 또 공유하면 찍은 때가 없어도 알아본다.
const SOURCES = ['onedrive', 'phone', 'gdrive', 'share'], DAY = /^\d{4}-\d{2}-\d{2}$/;
const plain = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const photoKey = item => (SOURCES.includes(item?.source) && typeof item.key === 'string' && item.key && item.key.length <= 300 ? `${item.source}:${item.key}` : '');

// 노트에 지금 붙어 있는 사진의 원본 식별값만(첨부가 빠졌으면 그 표시도 없는 것으로 본다).
export function plantPhotoKeys(note) {
  const raw = plain(plain(note?.metadata)[PLANT_PHOTOS]), out = {};
  for (const f of notePhotoFiles(note)) { const v = raw[f.drive_file_id]; if (typeof v === 'string' && v) out[f.drive_file_id] = v; }
  return out;
}
export function withPlantPhotos(metadata, added = {}, gone = []) {
  const next = {...plain(metadata)}, have = {...plain(next[PLANT_PHOTOS]), ...added};
  for (const id of gone) delete have[id];
  if (Object.keys(have).length) next[PLANT_PHOTOS] = have; else delete next[PLANT_PHOTOS];
  return next;
}
const baseName = name => String(name || '').normalize('NFC').replace(/\.[^./]{1,8}$/, '').trim().toLowerCase();
const second = v => { const ms = Date.parse(v || ''); return Number.isFinite(ms) ? Math.floor(ms / 1000) : null; };
// 이 사진이 그 식물에 이미 있나: 원본 식별값(같은 사진의 다른 출처 사본 copies 포함), 또는 식물 화면에서 직접 넣어 식별값이 없는 사진은
// 파일 이름과 찍은 초가 모두 같을 때만.
export const inPlant = (note, item, copies = []) => !!plantFileId(note, item, copies);
// 그 식물에 붙어 있는 같은 사진의 첨부 id(없으면 '').
export function plantFileId(note, item, copies = []) {
  const keys = new Set([item, ...copies].map(photoKey).filter(Boolean)), marked = Object.entries(plantPhotoKeys(note)).find(([, v]) => keys.has(v));
  if (marked) return marked[0];
  const at = item?.approx ? null : second(item?.taken_at), name = baseName(item?.name);
  return (at !== null && !!name && notePhotoFiles(note).find(f => second(f.taken_at) === at && baseName(f.file_name) === name)?.drive_file_id) || '';
}
// 기록 날짜 = 찍은 날(모르거나 오늘 뒤면 오늘).
export const photoDay = (item, today = seoulDay()) => (DAY.test(item?.day || '') && item.day <= today && item.day >= '2000-01-01' ? item.day : today);
// 넣은 사진 [{item, id}] → 날짜마다 기록 한 줄에 넣을 사진들(찍은 차례).
export function dayGroups(added, today = seoulDay()) {
  const by = new Map();
  for (const a of [...added].sort((x, y) => String(x.item.taken_at || '').localeCompare(String(y.item.taken_at || '')))) { const d = photoDay(a.item, today); (by.get(d) || by.set(d, []).get(d)).push(a); }
  return [...by].sort((x, y) => x[0].localeCompare(y[0])).map(([day, list]) => ({day, list}));
}
// 최근에 사진을 넣은 식물 먼저. rows = 사진이 든 기록 줄(created_at 최신 먼저).
export function recentFirst(notes, rows) {
  const at = new Map(); for (const r of rows || []) if (!at.has(r.note_id)) at.set(r.note_id, at.size);
  return [...notes].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity) || 0);
}
export const findPlants = (notes, q, textOf) => { const w = String(q || '').normalize('NFC').trim().toLowerCase(); return w ? notes.filter(n => textOf(n).normalize('NFC').toLowerCase().includes(w)) : notes; };
// 넣은 뒤 알림 한 줄.
export function doneText(name, {added = 0, dup = 0, failed = 0} = {}) {
  if (!added && !failed) return `이미 있어요 · ${name}`;
  const more = [dup ? `${dup}장은 이미 있어요` : '', failed ? `${failed}장은 넣지 못했어요` : ''].filter(Boolean);
  return [added ? `${name}에 ${added > 1 || more.length ? `${added}장 ` : ''}넣었어요` : `${name}에 넣지 못했어요`, ...(added ? more : dup ? more.slice(0, 1) : [])].join(' · ');
}
