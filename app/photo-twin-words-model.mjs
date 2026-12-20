// PLANTFIND ①(요청 4187): 폰 사진의 '식물' 낱말을 같은 원드라이브 사진에도 — 화면 없는 계산 한 곳. 돌리기·서버 길은 photo-twin-words.js.
// 같은 사진 = docs/design/photo-search-index.md 5-3절 그대로: 파일 이름이 같고(대소문자 무시) 찍은 때가 2초 안, 크기를 둘 다 알면 크기도 같음.
// (목록에서 한 장으로 합치는 sameMedia는 '크기+때'만 같아도 같은 사진으로 보므로 여기서는 쓰지 않는다 — 이름까지 맞아야 낱말을 옮긴다.)
import {SAME_MS, phoneIdOfKey} from './photo-sources-model.mjs';

export const TWIN_WORDS = Object.freeze(['식물', '꽃', '나무', '화분']); // 다른 낱말로 넓히지 않는다(DB 크기)
export const RECHECK_MS = 7 * 24 * 60 * 60 * 1000; // 원드라이브에 늦게 올라온 새 사진을 다시 보는 기간
const name = it => String(it?.name || '').normalize('NFC').trim().toLowerCase();
const size = it => (Number.isFinite(it?.size_bytes) && it.size_bytes > 0 ? it.size_bytes : 0);
const time = it => (it && it.approx !== true ? Date.parse(it.taken_at || '') : NaN);

export function strictTwin(phone, od) {
  if (!name(phone) || name(phone) !== name(od) || !!phone.video !== !!od.video) return false;
  const gap = Math.abs(time(phone) - time(od));
  return gap <= SAME_MS && (!size(phone) || !size(od) || size(phone) === size(od));
}
// 폰 사진들 ↔ 원드라이브 사진들 → [{phone, od}]. 애매하면 잇지 않는다: 한 장에 짝이 여럿인데(어느 쪽이든) 크기로 모두 같은 파일임이 확인되지 않으면 그 장은 뺀다.
export function strictPairs(phones, ods) {
  const byName = new Map(), hits = [], claims = new Map();
  for (const o of ods || []) { const k = name(o); if (k) (byName.get(k) || byName.set(k, []).get(k)).push(o); }
  const sure = (p, o) => size(p) > 0 && size(p) === size(o);
  for (const p of phones || []) {
    const list = (byName.get(name(p)) || []).filter(o => strictTwin(p, o));
    for (const o of list) { hits.push({phone: p, od: o, many: list.length > 1}); claims.set(o, (claims.get(o) || 0) + 1); }
  }
  const unsure = new Set(hits.filter(h => (h.many || claims.get(h.od) > 1) && !sure(h.phone, h.od)).map(h => h.phone));
  return hits.filter(h => !unsure.has(h.phone)).map(({phone, od}) => ({phone, od}));
}
// 서버 낱말 줄(넣은 차례) → 폰 사진마다 하나 [{id, at, words: [{word, score}]}].
export function phoneGroups(rows) {
  const by = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = phoneIdOfKey(r?.item_key);
    if (!id || r.hidden_at || !TWIN_WORDS.includes(r.word)) continue;
    const g = by.get(id) || by.set(id, {id, at: r.created_at, words: []}).get(id);
    if (!g.words.some(w => w.word === r.word)) g.words.push({word: r.word, score: Number.isFinite(r.score) ? r.score : null});
  }
  return [...by.values()];
}
// 이어서 볼 자리: 마지막으로 이은 사진 자리와 '최근 7일' 중 앞선 것. 이은 적이 없으면 처음부터(null).
export function resumeFrom(lastLinkedAt, now) {
  const t = Date.parse(lastLinkedAt || '');
  return Number.isFinite(t) ? new Date(Math.min(t, now - RECHECK_MS)).toISOString() : null;
}
// 짝 → 넣을 줄. label = 어느 폰 사진에서 왔는지(5-3절 'gd:<파일 id>'와 같은 뜻). 찍은 날은 원드라이브 사진 것.
export function twinRows(workspaceId, pairs, groups) {
  const words = new Map(groups.map(g => [g.id, g.words])), out = new Map();
  for (const {phone, od} of pairs) for (const w of words.get(phone.phoneId) || []) {
    const k = JSON.stringify([od.key, w.word]);
    if (!out.has(k)) out.set(k, {workspace_id: workspaceId, source: 'onedrive', item_key: od.key, word: w.word, origin: 'auto', label: phone.key, score: w.score, taken_day: od.day || null});
  }
  return [...out.values()];
}
