// PLANTFIND ②(요청 4187): 생활 › 식물 '이 식물 같은 사진' 물음의 화면 없는 계산. 화면은 life-plant-asks.js, 서버 길은 life-plant-asks-data.js.
// 물음은 운영자가 SQL로 넣은 줄(app_plant_asks)뿐이다 — 앱은 사진을 보고 판단하지 않고, 답하기 전에는 아무것도 식물에 넣지 않는다.
import {plantPhotoKeys} from './photo-plant-model.mjs';

export const PUT_MAX = 20; // 한 번에 넣는 장수(기록 하나의 사진 상한과 같음)
// 물을 사진: 확신이 큰 것부터(같으면 최근 찍은 것부터). 원드라이브 목록에 없는 사진·동영상·이미 이 식물에 든 사진은 뺀다.
export function askItems(rows, photos, note) {
  const by = new Map((photos || []).map(p => [p.key, p])), had = new Set(Object.values(plantPhotoKeys(note))), seen = new Set();
  return (rows || []).filter(r => r && by.has(r.item_key) && !by.get(r.item_key).video && !had.has(`onedrive:${r.item_key}`) && !seen.has(r.item_key) && seen.add(r.item_key))
    .map(r => ({...by.get(r.item_key), score: Number.isFinite(r.score) ? r.score : 0}))
    .sort((a, b) => b.score - a.score || String(b.taken_at).localeCompare(String(a.taken_at)) || (a.key < b.key ? -1 : 1));
}
export const chunks = (list, n) => Array.from({length: Math.ceil(list.length / n)}, (_, i) => list.slice(i * n, (i + 1) * n));
// 되돌린 사진을 원래 자리(확신 차례)에. 이미 있으면 그대로.
export function putBack(items, back) {
  const have = new Set(items.map(x => x.key));
  return [...items, ...back.filter(x => !have.has(x.key))].sort((a, b) => b.score - a.score || String(b.taken_at).localeCompare(String(a.taken_at)) || (a.key < b.key ? -1 : 1));
}
// 되돌릴 때 기록 한 줄을 어떻게 할지: 넣은 사진이 없으면 null, 빼고 남는 것이 없으면 {trash: true}, 있으면 {photos: 남는 사진}.
export function undoRecord(row, files) {
  const gone = new Set(files), left = (row.photo_files || []).filter(id => !gone.has(id));
  if (left.length === (row.photo_files || []).length) return null;
  return left.length || row.marks?.length || row.memo ? {photos: left} : {trash: true};
}
export const askTitle = n => `이 식물 같은 사진 ${n}장`;
