// S73-129 PHOTO-찾는말 ③: 사진 '찾는 말' 칩 계산(DOM 없이 읽히는 순수 모듈 — 시험이 그대로 읽는다).
// 설계 docs/design/photo-search-index.md 2-3절·6절, 결정 원문 docs/design/approved/photo-search-index.md(시안 A).
// 서버 표 app_photo_words(20261130150000): (작업공간, 출처, 열쇠, 낱말) 한 줄, origin auto/me, hidden_at = 사람이 지운 자동 말(줄은 남음).
// 저장·읽기는 photo-words.js 한 곳, 그리기는 photo-info-edit.js. 여기는 '무엇을 할지'만 정한다.
import {tidyDesc} from './photo-desc-model.mjs';

export const WORD_MAX = 30;      // 서버 검사(1~30자)와 같은 값
export const ME_MAX = 20;        // 한 사진에 내가 넣는 말(설계 2-1, 화면이 지킴)
export const WORDS_SOURCES = Object.freeze(['phone', 'onedrive', 'gdrive']);

// 낱말 하나 다듬기: 설명과 같은 다듬기(줄바꿈·탭·겹친 빈칸) 뒤 앞뒤 빈칸 없음. 30자 넘거나 비면 ''.
export function tidyWord(s) {
  const w = tidyDesc(s).replace(/[\u0000-\u001f\u007f]/g, '');
  return w && [...w].length <= WORD_MAX ? w : '';
}
// 입력 칸 글 → 낱말 목록(쉼표·빈칸으로 여러 개, 겹침 하나로, 30자 넘는 것은 빠짐).
export function splitWords(text) {
  const out = [];
  for (const part of String(text ?? '').split(/[,，、\s]+/)) {
    const w = tidyWord(part);
    if (w && !out.some(x => same(x, w))) out.push(w);
  }
  return out;
}
export const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// 사진 하나 → 서버 (출처, 열쇠). 화면 항목의 source·key를 그대로(앨범·별표와 같은 쌍). 모르는 출처는 null.
export function wordTarget(item) {
  const source = item?.source;
  const key = String(item?.key ?? '');
  if (!WORDS_SOURCES.includes(source) || !key || key.length > 300) return null;
  return {source, key, day: /^\d{4}-\d{2}-\d{2}$/.test(item?.day || '') ? item.day : null};
}

// 지금 쓰지 않는 줄: 사람이 지운 자동 말(hidden_at) 또는 서버 규칙(app_photo_word_shown — 옛 인식기·낮은 점수·빼는 낱말)이 쓰지 않는 자동 말(shown=false).
// 지운 말은 어디서도 다시 권하지 않지만, 규칙이 쓰지 않는 말은 없는 말과 같다(다시 넣으면 그 줄이 내 말이 된다).
const unused = r => r?.origin === 'auto' && r.shown === false && !r.hidden_at;
const gone = r => !!r?.hidden_at || unused(r);

// 서버 줄 → 보이는 칩(숨긴 자동 말·쓰지 않는 자동 말은 빠짐). 자동 말 먼저(점선 칩), 그 뒤 내 말(색 칩), 각자 넣은 순서.
export function chipsOf(rows) {
  const live = (Array.isArray(rows) ? rows : []).filter(r => r && typeof r.word === 'string' && !gone(r));
  const at = r => String(r.created_at || '');
  return [...live.filter(r => r.origin === 'auto').sort((a, b) => at(a).localeCompare(at(b))),
    ...live.filter(r => r.origin !== 'auto').sort((a, b) => at(a).localeCompare(at(b)))];
}

// 말 더하기: 이미 보이는 같은 말이면 아무것도 안 함, 숨긴(또는 쓰지 않는) 자동 줄이면 그 줄을 내 말로 되살림, 없으면 새 줄.
export function planAdd(rows, word) {
  const w = tidyWord(word);
  if (!w) return {op: 'none', why: 'empty'};
  const list = Array.isArray(rows) ? rows : [];
  const hits = list.filter(r => same(r.word, w)), hit = hits[0];
  if (hits.some(r => !gone(r))) return {op: 'none', why: 'have'};
  if (hit) return {op: 'revive', id: hit.id, word: hit.word};
  if (list.filter(r => r.origin !== 'auto').length >= ME_MAX) return {op: 'none', why: 'full'};
  return {op: 'insert', word: w};
}
// 말 지우기: 자동 말은 숨김(다시 안 붙게 줄은 남김), 내 말은 줄 삭제.
export const planRemove = row => (row?.origin === 'auto' ? {op: 'hide', id: row.id} : {op: 'delete', id: row?.id});
// 지운 것 되돌리기(알림 [되돌리기]).
export const planRestore = (row, removed) => (removed.op === 'hide' ? {op: 'unhide', id: row.id} : {op: 'insert', word: row.word});

// 말 고치기: 자동 말 = 그 줄 숨김 + 새 말 더하기, 내 말 = 낱말 바꾸기(새 말이 이미 있으면 이 줄은 지우고 있는 말을 살림).
export function planEdit(rows, row, word) {
  const w = tidyWord(word);
  if (!w || !row) return [];
  if (row.word === w) return [];
  const others = (Array.isArray(rows) ? rows : []).filter(r => r.id !== row.id);
  const add = planAdd(others, w);
  if (row.origin === 'auto') {
    // PHO3 ②(요청 4092번): 자동 말을 고치면 (자동 말 → 고친 말) 짝도 서버에 기록 — 다음 자동 달기에서 서버가 바꿔 단다(learn은 실패해도 고치기는 그대로).
    const learn = same(row.word, w) ? [] : [{op: 'learn', from: row.word, to: w}];
    return [{op: 'hide', id: row.id}, ...(add.op === 'none' ? [] : [add]), ...learn];
  }
  if (same(row.word, w)) return [{op: 'rename', id: row.id, word: w}]; // 대소문자만 바뀜
  if (others.some(r => same(r.word, w))) return [{op: 'delete', id: row.id}, ...(add.op === 'none' ? [] : [add])];
  return [{op: 'rename', id: row.id, word: w}];
}

// 칩 글(화면 읽기 이름): '자동 찾는 말 개' / '찾는 말 바다'.
export const chipName = row => `${row?.origin === 'auto' ? '자동 찾는 말' : '찾는 말'} ${row?.word ?? ''}`;

// PHO1(요청 3652번 ②): 같은 사진이 두 곳에 있어 한 장으로 합쳐 보일 때, 정보 칸 '찾는 말'은 숨은 사본(다른 출처 칸)에 붙은 말도 함께 보인다.
// own = 보이는 칸의 줄(숨김 포함), copyRows = 사본들의 줄(숨김 포함). 같은 말(큰·작은 글자 같게)은 한 번 — 보이는 칸 줄이 먼저다.
// 보이는 칸에서 숨긴 말, 또는 어느 사본에서든 숨긴 말은 사본 쪽에서 다시 나오지 않는다(지운 자동 말은 다시 안 붙음 규칙 그대로).
export function withCopyWords(own, copyRows) {
  const key = r => String(r?.word ?? '').toLowerCase();
  const mine = (Array.isArray(own) ? own : []).filter(r => r && typeof r.word === 'string');
  const rest = (Array.isArray(copyRows) ? copyRows : []).filter(r => r && typeof r.word === 'string');
  const block = new Set([...mine.filter(r => !unused(r)).map(key), ...rest.filter(r => r.hidden_at).map(key)]);
  const out = [...mine];
  for (const r of rest) { if (gone(r) || block.has(key(r))) continue; block.add(key(r)); out.push(r); }
  return out;
}

// ---- PHO3 ③(요청 4092번): 같은 자리·같은 때 번짐 — 가까운 사진에 내가 단 말을 '추천'(점선 칩)으로 ----
// 가까운 사진 = 같은 찍은 날, 찍은 때 NEAR_MIN분 안, 둘 다 위치(lat·lon)가 있으면 NEAR_METERS 안. 찍은 때가 어림(approx)이거나 없으면 대지 않는다.
// 추천 = 가까운 사진들의 내 말(숨김 아님) 중 이 사진에 없는 것(숨긴 자동 말 포함 — 지운 말은 추천 안 함)·거절(✕)하지 않은 것. 많이 붙은 순 SUGGEST_MAX개.
export const NEAR_MIN = 30;
export const NEAR_METERS = 200;
export const NEAR_MAX = 40;
export const SUGGEST_MAX = 5;
const timeOf = it => (it && !it.approx && typeof it.taken_at === 'string' ? Date.parse(it.taken_at) : NaN);
const hasPlace = it => Number.isFinite(it?.lat) && Number.isFinite(it?.lon);
function meters(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function nearbyOf(item, list, {minutes = NEAR_MIN, distance = NEAR_METERS, max = NEAR_MAX} = {}) {
  const t = timeOf(item), me = wordTarget(item);
  if (!Number.isFinite(t) || !me || !Array.isArray(list)) return [];
  const span = minutes * 60000, out = [];
  for (const it of list) {
    if (!it || it === item || (it.id != null && it.id === item.id)) continue;
    const tt = timeOf(it), tg = wordTarget(it);
    if (!Number.isFinite(tt) || !tg || Math.abs(tt - t) > span) continue;
    if ((it.day || '') !== (item.day || '')) continue;
    if (tg.source === me.source && tg.key === me.key) continue;
    if (hasPlace(item) && hasPlace(it) && meters(item, it) > distance) continue;
    out.push({it, d: Math.abs(tt - t)});
  }
  return out.sort((a, b) => a.d - b.d).slice(0, max).map(x => x.it);
}
export function suggestWords(ownRows, nearRows, skips = [], {max = SUGGEST_MAX} = {}) {
  const key = w => String(w ?? '').toLowerCase();
  const block = new Set([...(Array.isArray(ownRows) ? ownRows : []).filter(r => !unused(r)).map(r => key(r?.word)), ...(Array.isArray(skips) ? skips : []).map(key)]);
  const hits = new Map();
  for (const r of Array.isArray(nearRows) ? nearRows : []) {
    if (!r || typeof r.word !== 'string' || r.origin === 'auto' || r.hidden_at || !tidyWord(r.word)) continue;
    const k = key(r.word);
    if (block.has(k)) continue;
    if (!hits.has(k)) hits.set(k, {word: r.word, on: new Set(), at: hits.size});
    hits.get(k).on.add(`${r.source}|${r.item_key}`);
  }
  return [...hits.values()].sort((a, b) => b.on.size - a.on.size || a.at - b.at).slice(0, max).map(h => h.word);
}
// ---- PHO5 ⑤(요청 4092번 ④): 생김새가 닮은 사진(폰 앱이 계산해 서버 app_photo_alikes에 적음)도 추천 재료로 ----
// 서버 줄(이 사진이 어느 쪽에 있든) → 닮은 사진 열쇠 {source, key}(이 사진 빼고, 같은 사진 한 번, 점수 높은 순 ALIKE_MAX장).
// 추천 칩·거절·저장 길은 ③과 같다(suggestWords). 사진이나 숫자 묶음은 화면에 오지 않는다.
export const ALIKE_MAX = 10;
export function alikeTargets(rows, item, {max = ALIKE_MAX} = {}) {
  const me = wordTarget(item);
  if (!me || !Array.isArray(rows)) return [];
  const best = new Map();
  for (const r of rows) {
    if (!r || !Number.isFinite(r.score)) continue;
    const mine = r.source === me.source && r.item_key === me.key, theirs = r.other_source === me.source && r.other_key === me.key;
    if (mine === theirs) continue;
    const t = mine ? {source: r.other_source, key: r.other_key} : {source: r.source, key: r.item_key};
    if (!wordTarget(t)) continue;
    const k = `${t.source}|${t.key}`;
    if (!best.has(k) || best.get(k).score < r.score) best.set(k, {...t, score: r.score});
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, max).map(({source, key}) => ({source, key}));
}
// 가까운 사진 + 닮은 사진(같은 사진 한 번, 가까운 사진 먼저).
export function mergeTargets(...lists) {
  const seen = new Set(), out = [];
  for (const list of lists) for (const it of Array.isArray(list) ? list : []) {
    const t = wordTarget(it);
    if (!t || seen.has(`${t.source}|${t.key}`)) continue;
    seen.add(`${t.source}|${t.key}`);
    out.push(it);
  }
  return out;
}
// 추천 칩 글(화면 읽기 이름).
export const suggestName = word => `추천 찾는 말 ${word}`;
