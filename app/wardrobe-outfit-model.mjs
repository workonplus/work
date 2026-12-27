// 옷장 코디(요청 4756번, 설계 docs/design/wardrobe.md 4-1~4-3·docs/design/wardrobe-outfit.md) — 화면·네트워크 없는 계산 한 곳.
// 코디 한 벌 = '옷장/코디' 노트 metadata.wardrobe.outfit = [{note_id, layer, order, dx, dy, hidden, tuck}]. 옷 그림은 기기에서 만들지 않고 겹쳐 놓기만 한다(AI 없음).
// 시트 '코디' 탭 글은 자료일 뿐이다(뜻을 실행하지 않고, 화면은 글자로만 그린다).
import {SEASONS, OUTFIT_FOLDER, TOPS, WEAR_ROWS, partOfPly, propNamed} from './note-wardrobe-model.mjs';
import {setValue} from './note-props-model.mjs';
import {alike, cleanText, codeKey, cutText, parseSeasons, stableNoteId} from './wardrobe-sheet-model.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LAYERS_MAX = 12, OUTFIT_ROWS_MAX = 100, OUTFIT_NAME_MAX = 60, WHY_MAX = 300, SLOT_MAX = 5;
// 자리는 입는 줄이다(설계 docs/design/wardrobe-layers.md): 겉옷·미드레이어·셔츠·티셔츠·맨투맨·하의·신발·모자·소품. 저장하는 차례이기도 하다(아래 → 위). 맨투맨이 셔츠 위에 오는 것 같은 겹의 차례는 그릴 때 wardrobe-worn-model.mjs plyOf가 정한다.
// 한 자리의 줄들은 안 → 밖 차례다(order). 티셔츠·맨투맨과 미드레이어 자리에는 갈래(note-wardrobe-model.mjs clothLayer의 part)가 다른 두 벌까지 함께 둔다.
export const LAYERS = Object.freeze(['bottom', ...TOPS, 'outer', 'shoes', 'hat', 'acc']);
// 옛 위치 자리(요청 4873번 전: 안쪽 상의·바깥 상의). 읽기만 받고, 화면이 읽을 때 kindRows로 종류 자리로 옮겨 그리며 저장할 때 새 형식이 된다.
export const OLD_TOPS = Object.freeze(['top_in', 'top_out']);
const RANK = ['bottom', 'tee', 'top_in', 'shirt', 'knit', 'top_out', 'outer', 'shoes', 'hat', 'acc'], isTop = layer => TOPS.includes(layer) || OLD_TOPS.includes(layer);

// ---------- 폴더 ----------
export const outfitFolders = (rootId, folders = []) => (folders || []).filter(f => f.parent_id === rootId && f.name === OUTFIT_FOLDER);

// ---------- 저장 모양 ----------
const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-max, Math.min(max, Math.round(v * 10) / 10)) : 0);
// 서버에 있는 값은 믿지 않고 모양을 맞춘다: 모르는 층·같은 옷 두 번·상한 넘는 줄은 뺀다. 차례는 그리는 차례로.
export function cleanOutfit(list) {
  const seen = new Set(), rows = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r !== 'object' || !UUID.test(r.note_id) || !RANK.includes(r.layer)) continue;
    const id = r.note_id.toLowerCase(); if (seen.has(id)) continue; seen.add(id);
    rows.push({note_id: id, layer: r.layer, order: Number.isInteger(r.order) ? r.order : 0, dx: num(r.dx, 90), dy: num(r.dy, 125), hidden: r.hidden === true, tuck: r.layer === 'bottom' && r.tuck === true});
  }
  return number(rows.map((r, i) => [r, i]).sort(([a, i], [b, j]) => RANK.indexOf(a.layer) - RANK.indexOf(b.layer) || a.order - b.order || i - j).map(([r]) => r).slice(0, LAYERS_MAX));
}
function number(rows) { const n = new Map(); return rows.map(r => { const at = n.get(r.layer) || 0; n.set(r.layer, at + 1); return {...r, order: at}; }); }
export const outfitOf = note => cleanOutfit(note?.metadata?.wardrobe?.outfit);
export const entry = (noteId, layer) => ({note_id: noteId, layer, order: 99, dx: 0, dy: 0, hidden: false, tuck: false});
// ---------- 옷 자리([바꿔 보기] 줄·펼친 코디·입은 모습이 같이 쓴다) ----------
// 줄마다 그 종류 옷만. 뺀 채(hidden)인 옷은 세지 않는다.
export const SLOT_NAMES = Object.freeze({outer: '겉옷', knit: '미드레이어', shirt: '셔츠', tee: '티셔츠·맨투맨', bottom: '하의', shoes: '신발', hat: '모자', acc: '소품'}), ACC_MAX = 4;
// 저장된 줄을 옷의 지금 줄로: topOf(옷 id) = 'outer'|'knit'|'shirt'|'tee'(note-wardrobe-model.mjs clothLayer의 row) 또는 null(옷을 못 찾음), partOf(옷 id) = 그 옷의 갈래(note-wardrobe-model.mjs plyPart — 유니폼은 'kit', 주면 한 자리 안을 안 → 밖으로 세운다).
// 윗옷·겉옷은 늘 지금 줄을 따른다(옛 위치 자리, 니트 자리에 저장된 맨투맨, 겉옷 자리에 저장된 플리스도 열면 제 줄로). 못 찾은 옛 줄은 바깥 = 미드레이어, 안쪽 = 셔츠로 둔다.
export const PARTS = Object.freeze(['tee', 'long', 'kit', 'sweat', 'knit', 'mid']), PAIRS = Object.freeze(['tee', 'knit']); // 안 → 밖 / 두 벌까지 겹치는 자리
const isWear = layer => isTop(layer) || layer === 'outer', partAt = (partOf, id) => Math.max(0, PARTS.indexOf(partOf?.(id)));
export function kindRows(rows, topOf, partOf = null) {
  if (!rows.some(r => isWear(r.layer))) return rows; let moved = false;
  const next = rows.map(r => {
    if (!isWear(r.layer)) return r;
    const k = topOf(r.note_id), layer = WEAR_ROWS.includes(k) ? k : r.layer === 'top_out' ? 'knit' : r.layer === 'top_in' ? 'shirt' : r.layer, order = (partOf ? partAt(partOf, r.note_id) * 100 : 0) + r.order; moved ||= layer !== r.layer;
    return {...r, layer, order};
  });
  const out = cleanOutfit(next); return !moved && out.every((r, i) => r.note_id === rows[i].note_id) ? rows : out;
}
export function shownSlots(rows) {
  const on = layer => rows.filter(r => r.layer === layer && !r.hidden).map(r => r.note_id), out = {};
  for (const slot of Object.keys(SLOT_NAMES)) out[slot] = on(slot);
  out.knit.push(...on('top_out')); out.shirt.push(...on('top_in')); // kindRows 없이 읽은 옛 줄만
  return out;
}
// 두 벌까지 겹치는 자리에 옷 하나를 더한 모양(안 → 밖). 갈래가 다르면 겹치고, 같으면 바뀐다. 티셔츠 자리에 갈래 셋이 만나면 맨투맨이 있을 때는 그 안의 옷이 바뀌고, 맨투맨을 새로 누르면 긴팔이 빠진다.
function paired(ids, id, plyOf) {
  const partOf = x => partOfPly(plyOf(x)), p = partOf(id), rest = ids.filter(x => x !== id && partOf(x) !== p), keep = rest.length < 2 ? rest : [p === 'sweat' ? rest.find(x => partOf(x) === 'tee') || rest[0] : rest.find(x => partOf(x) === 'sweat') || rest.at(-1)];
  return [...keep, id].sort((a, b) => partAt(plyOf, a) - partAt(plyOf, b));
}
// 줄에서 옷 하나를 누름: 두 벌까지 겹치는 자리에서는 고른 옷을 다시 누르면 그 옷만 빠진다.
export const tapCloth = (rows, slot, id, partOf) => (PAIRS.includes(slot) && id && shownSlots(rows)[slot].includes(id) ? dropCloth(rows, id) : setSlot(rows, slot, id, partOf));
// 한 자리의 옷 바꾸기(id = null이면 '없이' — 그 자리를 모두 비운다). 다른 자리는 그대로 — 미드레이어를 빼도 셔츠는 셔츠 줄에 남는다. 소품은 누를 때마다 넣고 뺀다. partOf가 없으면 한 자리에 하나.
export function setSlot(rows, slot, id, partOf = null) {
  const was = x => rows.find(r => r.note_id === x), put = (x, layer, extra = {}) => ({...(was(x)?.layer === layer ? was(x) : entry(x, layer)), ...extra, hidden: false});
  if (slot === 'acc' && !id) return cleanOutfit(rows.filter(r => r.layer !== 'acc')); // [없이] = 소품 모두 빼기
  if (slot === 'acc') return was(id) && !was(id).hidden ? dropCloth(rows, id) : shownSlots(rows).acc.length >= ACC_MAX ? rows : cleanOutfit([...rows.filter(r => r.note_id !== id), put(id, 'acc')]);
  if (!LAYERS.includes(slot)) return rows;
  const old = {knit: 'top_out', shirt: 'top_in'}[slot];
  if (id && partOf && PAIRS.includes(slot)) { const ids = paired(shownSlots(rows)[slot], id, partOf); return cleanOutfit([...rows.filter(r => r.layer !== slot && r.layer !== old && !ids.includes(r.note_id)), ...ids.map((x, order) => put(x, slot, {order}))]); }
  return cleanOutfit([...rows.filter(r => r.layer !== slot && r.layer !== old && r.note_id !== id), ...(id ? [put(id, slot, slot === 'bottom' ? {tuck: rows.some(r => r.tuck)} : {})] : [])]);
}
// 입은 옷이 같은 코디인가(차례·맞춘 자리·뺀 옷은 보지 않음).
export const sameLook = (a, b) => { const ids = rows => rows.filter(r => !r.hidden).map(r => r.note_id).sort().join(); return ids(a) === ids(b); };
export const dropCloth = (rows, id) => cleanOutfit(rows.filter(r => r.note_id !== id));
// 그릴 옷(뺀 것 제외, 아래 → 위). 넣어 입기면 하의를 가장 안쪽 윗옷 바로 위에.
export function drawOrder(rows) {
  const shown = rows.filter(r => !r.hidden), low = shown.filter(r => r.layer === 'bottom'), rest = shown.filter(r => r.layer !== 'bottom');
  const top = low.some(r => r.tuck) ? rest.findIndex(r => isTop(r.layer)) : -1;
  return top < 0 ? [...low, ...rest] : [...rest.slice(0, top + 1), ...low, ...rest.slice(top + 1)];
}

// ---------- 몸과 옷 자리(무대 180 × 250 단위) ----------
// 아래 겹치기 계산(placeGarment·fitInside)은 '입은 그림'(설계 wardrobe-outfit.md 5절)에서 다시 쓴다. 지금 화면은 쓰지 않는다(펼친 코디 자리는 wardrobe-lay-model.mjs).
export const STAGE = Object.freeze({w: 180, h: 250});
const CM = 1.27, MID = STAGE.w / 2;
// 종류 아이콘(note-wardrobe-model.mjs SHAPE_PATHS, 24칸)에서 옷이 차지하는 자리.
// [x, y, 폭, 높이, 그림 가로/세로] — 바지·겉옷은 몸에 맞게 조금 좁히고, 신발은 한 짝 그림 둘을 나란히 둔다(48 × 24칸).
const ICON_BOX = {top: [3, 3, 18, 18, .88], outer: [3, 3, 18, 18, .88], bottom: [5, 3, 14, 18, .6], shoes: [1.5, 9, 21, 11, 2], hat: [4, 6, 18, 12, 1], acc: [4, 3, 16, 17, 1], hanger: [3, 4, 18, 13, 1]};
export const iconBox = shape => { const [x, y, w, h, ratio] = ICON_BOX[shape] || ICON_BOX.hanger; return {x: x / 24, y: y / 24, w: w / 24, h: h / 24, ratio}; };
const FULL = {x: 0, y: 0, w: 1, h: 1, ratio: 1};
// 소품은 이름에서 자리를 안다(모자 = 머리, 목도리 = 목, 허리띠 = 허리). 모르면 몸 옆에 차례로.
const ACC = [['head', /모자|캡|비니|햇|버킷/], ['neck', /목도리|머플러|스카프|넥타이|워머/], ['waist', /벨트|허리띠/]];
export const accSpot = name => (ACC.find(([, re]) => re.test(String(name || ''))) || ['side'])[0];
/**
 * 그림 한 장을 무대에 놓을 자리(무대 단위 left·top·width·height — 그림 칸 전체의 자리).
 * box = 그림 안에서 옷이 실제로 있는 자리(0~1, ratio = 그림 가로/세로). 옷마다 그림 속 크기가 달라도 목선·허리선과 옷 길이로 맞춘다.
 * length = 총장(cm, 없으면 종류 기본), place = 사람이 맞춘 {x, y, k}, nth = 몸 옆에 놓는 소품의 차례.
 */
export function placeGarment({layer, box = FULL, length = null, name = '', place = null, dx = 0, dy = 0, nth = 0, icon = false, fit = null}) {
  const b = box && box.w > 0 && box.h > 0 ? box : FULL, long = b.h / (b.w * (b.ratio || 1)); // 옷 세로/가로
  let x = MID, y = 0, h, low = false;
  const cm = (fallback, min, max) => Math.max(min, Math.min(max, typeof length === 'number' && length > 0 ? length : fallback)) * CM;
  const fitW = (min, max) => { h = Math.max(min * long, Math.min(max * long, h)); };
  if (layer === 'bottom') { y = 107; h = cm(long >= 1.45 || icon ? 102 : 50, 25, 110); fitW(44, 84); }
  else if (layer === 'outer') { y = 39; h = cm(/코트|롱/.test(name) ? 100 : 74, 50, 130); fitW(64, 124); }
  else if (isTop(layer)) { y = layer === 'knit' || layer === 'top_out' ? 39.5 : 40; h = cm(68, 40, 100); fitW(60, 116); }
  else if (layer === 'shoes') { y = 245; low = true; h = 48 * long; h = Math.min(h, 30); }
  else {
    const spot = icon ? 'side' : accSpot(name); // 소품 아이콘은 가방 모양 하나뿐이라 늘 몸 옆에
    if (spot === 'head') { y = 24; low = true; h = Math.min(34 * long, 30); }
    else if (spot === 'neck') { y = 37; h = Math.min(38 * long, 80); }
    else if (spot === 'waist') { y = 104; h = Math.min(46 * long, 30); }
    else { x = 154; y = 120 - nth * 42; h = Math.min(34 * long, 46); }
  }
  const at = cleanPlace(place), k = (at?.k || 1) * (fit?.k || 1), height = h * k, fullH = height / b.h, fullW = fullH * (b.ratio || 1);
  return {left: x + (at?.x || 0) + dx - (b.x + b.w / 2) * fullW, top: y + (at?.y || 0) + dy + (fit?.dy || 0) - (low ? b.y + b.h : b.y) * fullH, width: fullW, height: fullH};
}
// (fit = 아래 fitInside가 정한 {k 줄이기, dy 내리기}. 목선 자리는 그대로 두고 줄이며, 사람이 맞춘 place·dx·dy는 그 위에 그대로 더해진다.)
// 옷마다 한 번 맞춘 자리: 옷 노트 metadata.wardrobe.place = {x, y, k}. 처음 자리면 null(적지 않음). 모든 코디가 같이 쓴다.
export const PLACE = Object.freeze({x: 80, y: 120, min: .5, max: 2, step: .05});
export function cleanPlace(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const k = typeof p.k === 'number' && Number.isFinite(p.k) ? Math.round(Math.max(PLACE.min, Math.min(PLACE.max, p.k)) * 100) / 100 : 1, x = num(p.x, PLACE.x), y = num(p.y, PLACE.y);
  return x || y || k !== 1 ? {x, y, k} : null;
}
// 그림의 알파 값(가로 n칸·세로 n칸)에서 옷이 있는 자리. 투명한 곳이 없거나 다 비었으면 그림 전체.
export function opaqueBox(alpha, n, ratio = 1) {
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let i = 0; i < n * n; i++) if (alpha[i] > 24) { const x = i % n, y = (i / n) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? {...FULL, ratio} : {x: x0 / n, y: y0 / n, w: (x1 - x0 + 1) / n, h: (y1 - y0 + 1) / n, ratio};
}

// ---------- 입은 날: 코디가 적은 날과 사람이 옷에 따로 적은 날 ----------
// 옷 노트 metadata.wardrobe.worn_by = {날: [그날을 적은 코디 노트 id]}. 사람이 직접 적은 날은 여기에 없다 → 코디에서 빼도 남는다.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const wornBy = (wardrobe, day) => { const got = wardrobe?.worn_by?.[day]; return Array.isArray(got) ? got.filter(id => typeof id === 'string' && UUID.test(id)) : []; };
// wardrobe(지금 값) → 바뀐 {worn, worn_by} 또는 바뀔 것이 없으면 null. by = 코디 노트 id(사람이 옷에서 직접 누르면 null).
export function putWorn(wardrobe, day, on, by = null) {
  if (!DAY.test(day)) return null;
  const old = Array.isArray(wardrobe?.worn) ? wardrobe.worn : [], had = old.includes(day), mine = wornBy(wardrobe, day), by_ = {};
  for (const d of old) { const ids = wornBy(wardrobe, d); if (ids.length && d !== day) by_[d] = ids; }
  let worn = old, left = [];
  if (on) {
    if (had && (!mine.length || !by || mine.includes(by))) return null;
    worn = had ? old : [day, ...old]; left = by ? [...mine, by] : [];
  } else {
    if (!had || (by && !mine.includes(by))) return null;
    left = by ? mine.filter(id => id !== by) : []; if (!left.length) worn = old.filter(d => d !== day);
  }
  if (left.length) by_[day] = left;
  return {worn, worn_by: by_};
}

// 저장이 안 됐을 때 그날만 이전 모양으로(그사이 바뀐 다른 날은 그대로).
export function restoreDay(wardrobe, day, before) {
  const had = (before?.worn || []).includes(day), ids = wornBy(before, day), rest = (wardrobe?.worn || []).filter(d => d !== day), {[day]: _, ...by} = wardrobe?.worn_by || {};
  return {worn: had ? [day, ...rest] : rest, worn_by: ids.length ? {...by, [day]: ids} : by};
}

// ---------- 시트 '코디' 탭 ----------
// 바깥상의·안쪽상의는 옛 칸 이름(옛 위치 자리로 읽고, 화면이 읽을 때 종류 자리로 옮긴다).
// 미드레이어·티셔츠·맨투맨은 지금 이름, 니트·티셔츠는 옛 이름(계속 읽는다). 같은 자리의 칸이 둘이면 합친다.
const SLOTS = [['겉옷', 'outer'], ['미드레이어', 'knit'], ['셔츠', 'shirt'], ['티셔츠·맨투맨', 'tee'], ['바깥상의', 'top_out'], ['안쪽상의', 'top_in'], ['하의', 'bottom'], ['신발', 'shoes'], ['모자', 'hat'], ['소품', 'acc']];
const HEADS = new Map([['이름', 'name'], ['계절', 'season'], ['이유', 'why'], ...SLOTS, ['니트', 'knit'], ['티셔츠', 'tee'], ['맨투맨', 'tee']]), LAYER_KEYS = new Set(SLOTS.map(([, layer]) => layer));
// 줄들(첫 줄 = 제목) → [{key, name, season?, why?, slots:{층: [코드]}}]. 이름이 열쇠, 같은 이름 두 줄이면 먼저 나온 줄. 이름 칸이 없으면 빈 목록.
export function readOutfits(rows) {
  const list = Array.isArray(rows) ? rows : [], cols = new Map();
  (Array.isArray(list[0]) ? list[0] : []).forEach((h, i) => { const k = HEADS.get(cleanText(h).replace(/[([（].*$/, '').replace(/\s/g, '')); if (k && !cols.has(k)) cols.set(k, [i]); else if (LAYER_KEYS.has(k)) cols.get(k).push(i); });
  if (!cols.has('name')) return [];
  const seen = new Set(), out = [];
  for (const row of list.slice(1, OUTFIT_ROWS_MAX + 1)) {
    const at = k => (cols.has(k) ? cols.get(k).map(i => cleanText(row?.[i])).filter(Boolean).join(',') : ''), name = cutText(at('name'), OUTFIT_NAME_MAX), key = outfitKey(name);
    if (!key || seen.has(key)) continue; seen.add(key);
    const slots = {}; for (const [, layer] of SLOTS) if (cols.has(layer)) slots[layer] = [...new Set(at(layer).split(/[,、，;\n]/).map(codeKey).filter(Boolean))].slice(0, SLOT_MAX);
    out.push({key, name, season: parseSeasons(at('season')), why: cutText(at('why'), WHY_MAX) || undefined, slots});
  }
  return out;
}
export const outfitKey = name => cleanText(name).toLowerCase();
export const outfitSheet = note => { const s = note?.metadata?.wardrobe?.sheet; return s && typeof s === 'object' && typeof s.outfit === 'string' && s.outfit ? s : null; };
export const outfitId = (workspaceId, rootId, key) => stableNoteId('wardrobe-outfit', workspaceId, rootId, key);
// 앱에서 삭제한 코디 표시(옷장 연결 설정 gone에 옷 코드와 함께 둔다). ':'는 옷 코드에 쓸 수 없는 글자라 섞이지 않고, 이름 대신 짧은 번호라 길이가 늘 같다.
export const outfitGone = id => codeKey(`OUTFIT:${String(id).replace(/-/g, '').slice(0, 12)}`);
// 시트 줄 하나를 코디 노트에 반영. note = 막 읽은 코디(새것이면 null), ids = 코드 → 옷 노트 id, defs = 코디 폴더의 칸.
// 규칙은 옷과 같다: 처음 잇는 칸은 비어 있을 때만 채우고, 그 뒤로는 지금 값이 마지막으로 가져온 값과 같을 때만 바꾼다(다르면 사람이 수정한 것).
// 시트의 빈 계절·이유는 건드리지 않고, 층 칸은 비우면 그 층이 빠진다. 모르는 코드는 그 자리만 비운다.
// topOf(옷 id) = 그 옷의 줄(kindRows와 같음). 주면 지금 코디와 시트의 윗옷·겉옷 칸을 옷의 지금 줄로 맞춘 뒤 견준다(요청 4873번) — 옛 칸(바깥상의·안쪽상의)이나 '니트' 칸에 적힌 맨투맨이 앱의 줄과 어긋나지 않게.
// 한 자리에 두 벌이 있을 수 있어 차례는 견주지 않는다(안팎은 화면이 옷의 갈래로 정한다).
// 돌려줌 {title, props, why(글), outfit, sheet, changed, same, empty(입을 옷이 하나도 없나)}.
export function mergeOutfit(note, item, ids, defs = [], topOf = null) {
  const old = outfitSheet(note), last = {...(old ? old.last : null)}, cells = {...(old ? old.cells : null)}, rows = note ? (topOf ? kindRows(outfitOf(note), topOf) : outfitOf(note)) : [];
  const slots = topOf ? kindSlots(item.slots, ids, topOf, last, cells) : item.slots;
  const take = (name, want, now) => { if (want === undefined) return now; const free = Object.hasOwn(last, name) ? now === last[name] : now === null; last[name] = want; return free ? want : now; };
  const flat = v => (typeof v === 'string' ? v.split(',').sort().join() : v), takeIds = (name, want, now) => { const free = Object.hasOwn(last, name) ? flat(now) === flat(last[name]) : now === null; if (!Object.hasOwn(last, name) || flat(last[name]) !== flat(want)) last[name] = want; return free ? want : now; };
  const seasonNow = SEASONS.filter(s => note?.props?.[propNamed(defs, s, 'check')?.id] === true).join('·') || null;
  const seasonWant = item.season && item.season.split('·').filter(s => propNamed(defs, s, 'check')).join('·') || undefined;
  const season = take('season', seasonWant, seasonNow);
  const props = season === seasonNow ? note?.props || null : SEASONS.reduce((out, s) => { const p = propNamed(defs, s, 'check'); return p ? setValue(out, p.id, season && season.split('·').includes(s) ? true : null) : out; }, note?.props || null);
  const whyNow = String(note?.raw_text || '').trim() || null, why = (note?.doc ? whyNow : take('why', item.why, whyNow)) || '';
  const used = new Set(); let outfit = rows;
  for (const [, layer] of SLOTS) {
    const codes = slots[layer]; if (!codes) continue;
    const cell = codes.join(','), now = rows.filter(r => r.layer === layer), nowIds = now.map(r => r.note_id).join(',');
    let want = codes.map(c => ids.get(c)).filter(id => id && !used.has(id));
    // 칸은 그대로인데 옷을 못 찾는 것은 옷이 휴지통에 있는 것이다 — 되살리면 다시 보이게 자리를 남긴다.
    if (old && flat(cells[layer]) === flat(cell) && typeof last[layer] === 'string' && want.join(',').length < last[layer].length) want = last[layer].split(',');
    if (flat(cells[layer]) !== flat(cell)) cells[layer] = cell;
    if (note && !Object.hasOwn(last, layer) && !want.length) continue;
    const next = takeIds(layer, want.join(','), nowIds || (Object.hasOwn(last, layer) ? '' : null));
    if (flat(next) === flat(want.join(','))) for (const id of want) used.add(id); // 실제로 그 층에 놓인 옷만(사람이 바꾼 층은 시트 값이 놓이지 않음)
    if (flat(next || '') !== flat(nowIds)) outfit = [...outfit.filter(r => r.layer !== layer), ...want.map((id, i) => ({...(rows.find(r => r.note_id === id) || entry(id, layer)), layer, order: i}))];
  }
  outfit = cleanOutfit(outfit);
  const sheet = {outfit: item.key, last, cells};
  const changed = !note || !alike(outfit, rows) || (why || null) !== whyNow || season !== seasonNow;
  return {title: note?.title || item.name, props, why, outfit, sheet, changed, same: !changed && alike(sheet, old), empty: !outfit.length};
}
// 시트의 옛 칸(바깥상의·안쪽상의)을 옷의 종류 줄로 나눈다. 옛 칸이 있으면 미드레이어·셔츠·티셔츠 세 줄을 그 칸들이 정한다(새 칸이 함께 있으면 그 줄은 새 칸이 정함).
// 마지막으로 가져온 값(last)·칸 글(cells)도 옛 칸 이름이면 같은 방법으로 종류 줄 이름으로 옮긴다(last·cells는 고쳐 쓴다).
function legacySlots(slots, ids, topOf, last, cells) {
  const legacy = OLD_TOPS.filter(l => slots[l]), had = OLD_TOPS.filter(l => Object.hasOwn(last, l) || Object.hasOwn(cells, l)); if (!legacy.length && !had.length) return slots;
  const own = new Set(TOPS.filter(k => slots[k])), kindOf = (id, l) => { const k = id && topOf(id); return TOPS.includes(k) ? k : l === 'top_out' ? 'knit' : 'shirt'; }, free = TOPS.filter(k => !own.has(k));
  const out = {...slots}; for (const l of OLD_TOPS) delete out[l];
  if (legacy.length) for (const k of free) out[k] = [];
  for (const l of legacy) for (const c of slots[l]) { const k = kindOf(ids.get(c), l); if (!own.has(k) && !out[k].includes(c)) out[k].push(c); }
  if (had.length) {
    const lastK = {}, cellK = {}; for (const k of free) { lastK[k] = []; cellK[k] = []; }
    for (const l of OLD_TOPS) {
      for (const id of typeof last[l] === 'string' ? last[l].split(',').filter(Boolean) : []) { const k = kindOf(id, l); lastK[k]?.push(id); }
      for (const c of typeof cells[l] === 'string' ? cells[l].split(',').filter(Boolean) : []) { const k = kindOf(ids.get(c), l); cellK[k]?.push(c); }
      delete last[l]; delete cells[l];
    }
    for (const k of free) { if (!Object.hasOwn(last, k)) last[k] = lastK[k].join(','); if (!Object.hasOwn(cells, k)) cells[k] = cellK[k].join(','); }
  }
  return out;
}
// 윗옷·겉옷 칸에 적힌 옷을 저마다 지금 줄로 옮긴다('니트' 칸의 맨투맨 → 티셔츠·맨투맨 줄, '겉옷' 칸의 플리스 → 미드레이어 줄). last·cells도 같은 방법으로 옮겨, 시트를 고치지 않아도 전처럼 견준다.
function kindSlots(slots, ids, topOf, last, cells) {
  const out = {...legacySlots(slots, ids, topOf, last, cells)}, rowAt = (id, l) => { const k = id && topOf(id); return WEAR_ROWS.includes(k) ? k : l; };
  const move = (box, idOf, split) => {
    const lines = WEAR_ROWS.filter(l => box[l] !== undefined && box[l] !== null).flatMap(l => split(box[l]).map(x => [x, l, rowAt(idOf(x), l)])); if (!lines.some(([, l, k]) => l !== k)) return null;
    const got = {}; for (const l of WEAR_ROWS) if (box[l] !== undefined && box[l] !== null) got[l] = []; for (const [x, , k] of lines) if (!(got[k] ||= []).includes(x)) got[k].push(x); return got;
  };
  const text = v => String(v).split(',').filter(Boolean), join = got => got && Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.join(',')]));
  Object.assign(out, move(out, c => ids.get(c), v => v)); Object.assign(last, join(move(last, id => id, text))); Object.assign(cells, join(move(cells, c => ids.get(c), text))); return out;
}
// 줄 → 지금 있는 코디(이어진 이름, 없으면 아직 안 이어진 같은 이름 하나) 또는 새 코디. notes = 지금 코디 노트, title = 노트 이름.
export function planOutfits(items, notes, title = n => n.title || '') {
  const byKey = new Map(), free = new Map();
  for (const n of notes) { const s = outfitSheet(n); if (s) { if (!byKey.has(s.outfit)) byKey.set(s.outfit, n.id); } else { const k = outfitKey(title(n)); free.set(k, free.has(k) ? null : n.id); } }
  return items.map(item => ({item, id: byKey.get(item.key) || free.get(item.key) || null}));
}

// ---------- 안쪽 옷이 겉옷 밖으로 안 나오게 ----------
// 실제로는 안에 입은 옷이 겉옷 윤곽 밖으로 보이지 않는다. 그림의 알파(n × n칸)에서 줄마다 옷이 있는 구간들을 구해 두고,
// 겉옷이 덮는 세로 구간의 모든 줄에서 안쪽 옷이 겉옷 안(앞이 열린 가운데 빈 곳 포함, 소매와 몸통 사이 빈틈은 밖)에 들어오도록
// 줄이기(1 → 0.7)와 조금 내리기(0~12)를 찾아 가장 덜 바꾸는 값을 쓴다.
export const SPAN_N = 96, SHRINK = Object.freeze({min: .7, step: .025}), DROP_MAX = 12, TOL = Object.freeze({outer: 0, inner: 2.5}), COLLAR = 8;
// 알파 → 줄마다 옷이 있는 칸 구간 [[왼쪽, 오른쪽], …](없는 줄은 빈 배열).
export function rowRuns(alpha, n = SPAN_N) {
  const out = [];
  for (let y = 0; y < n; y++) { const runs = []; let from = -1; for (let x = 0; x <= n; x++) { const on = x < n && alpha[y * n + x] > 24; if (on && from < 0) from = x; else if (!on && from >= 0) { runs.push([from, x - 1]); from = -1; } } out.push(runs); }
  return out;
}
// 그림이 없는 옷(아이콘)은 아이콘 상자를 그대로 한 덩어리로 본다.
export function boxRuns(box, n = SPAN_N) {
  const y0 = Math.floor(box.y * n), y1 = Math.min(n - 1, Math.ceil((box.y + box.h) * n) - 1), run = [Math.floor(box.x * n), Math.min(n - 1, Math.ceil((box.x + box.w) * n) - 1)];
  return Array.from({length: n}, (_, y) => (y >= y0 && y <= y1 ? [run] : []));
}
// 무대 줄(0~249)마다 옷이 있는 구간들(무대 단위). fill = 앞이 열려 가운데 빈 곳이 있으면 그 빈 곳도 옷으로 본다(겉옷·바깥 상의가 감싸는 자리).
export function profile(at, runs, box = FULL, n = SPAN_N, fill = false) {
  const rows = new Array(STAGE.h).fill(null), mid = Math.floor((box.x + box.w / 2) * n);
  for (let y = Math.max(0, Math.floor(at.top)); y < Math.min(STAGE.h, Math.ceil(at.top + at.height)); y++) {
    const v = Math.floor((y + .5 - at.top) / at.height * n); if (v < 0 || v >= n || !runs[v].length) continue;
    const list = [];
    for (const [a, b] of runs[v]) { const last = list.at(-1); if (fill && last && last[1] < mid && a > mid) last[1] = b; else list.push([a, b]); }
    rows[y] = list.map(([a, b]) => [at.left + a / n * at.width, at.left + (b + 1) / n * at.width]);
  }
  return rows;
}
// 구간 [a, b] 중 벽(구간들, 양쪽으로 tol만큼 넓힘) 밖에 나온 길이.
function outside(a, b, wall, tol) {
  let rest = b - a; for (const [l, r] of wall) rest -= Math.max(0, Math.min(b, r + tol) - Math.max(a, l - tol)); return Math.max(0, rest);
}
const merge = list => { const out = new Array(STAGE.h).fill(null); for (const p of list) p.forEach((r, y) => { if (r) out[y] = (out[y] || []).concat(r); }); return out; };
function overshoot(mine, wall, tol, skip = 0) {
  let sum = 0; const first = mine.findIndex(Boolean);
  for (let y = Math.max(0, first < 0 ? 0 : first + skip); y < STAGE.h; y++) { const a = mine[y], w = wall[y]; if (a && w) for (const [l, r] of a) sum += outside(l, r, w, tol); }
  return sum;
}
/**
 * list = 보이는 옷 [{id, layer, runs, box, params}] (params = placeGarment 인자, 사람이 맞춘 place·dx·dy 포함).
 * 돌려주는 것: 줄이거나 내려야 하는 상의의 id → {k, dy}. 겉옷이 없고 안쪽·바깥 상의가 함께 없으면 빈 Map(원래 크기).
 * 겉옷·바깥 상의 자리는 사람이 맞춘 값까지 넣은 실제 자리, 안쪽 옷은 맞춘 값을 뺀 처음 자리에서 찾는다(맞춘 값은 그 위에 더해짐).
 * 겉옷 아래로 나온 밑단·겉옷 깃 위로 올라온 목은 겉옷이 덮지 않는 줄이라 그대로 둔다. 안쪽 상의의 깃·소매 끝·밑단은 바깥 상의에서 조금(TOL.inner) 보여도 된다.
 */
export function fitInside(list) {
  const out = new Map(), outers = list.filter(x => x.layer === 'outer'), mids = list.filter(x => x.layer === 'knit' || x.layer === 'top_out'), ins = list.filter(x => isTop(x.layer) && !mids.includes(x));
  if (!outers.length && !(mids.length && ins.length)) return out;
  const wallOuter = outers.length ? merge(outers.map(x => profile(placeGarment(x.params), x.runs, x.box, SPAN_N, true))) : null;
  const plain = x => ({...x.params, place: null, dx: 0, dy: 0});
  const settle = (x, walls) => {
    let best = null;
    for (let s = 1; s >= SHRINK.min - 1e-9; s -= SHRINK.step) for (let d = 0; d <= DROP_MAX; d++) {
      const mine = profile(placeGarment({...plain(x), fit: {k: s, dy: d}}), x.runs, x.box);
      const bad = walls.reduce((sum, w) => sum + overshoot(mine, w.rows, w.tol, w.skip || 0), 0), score = bad * 4 + (1 - s) * 60 + d;
      if (!best || score < best.score - 1e-9) best = {score, k: Math.round(s * 1000) / 1000, dy: d};
    }
    if (best.k !== 1 || best.dy) out.set(x.id, {k: best.k, dy: best.dy});
    return profile(placeGarment({...plain(x), fit: {k: best.k, dy: best.dy}, place: x.params.place, dx: x.params.dx, dy: x.params.dy}), x.runs, x.box, SPAN_N, true);
  };
  const midRows = [];
  for (const x of mids) midRows.push(wallOuter ? settle(x, [{rows: wallOuter, tol: TOL.outer}]) : profile(placeGarment(x.params), x.runs, x.box, SPAN_N, true));
  const wallMid = midRows.length ? merge(midRows) : null;
  for (const x of ins) settle(x, [...(wallOuter ? [{rows: wallOuter, tol: TOL.outer}] : []), ...(wallMid ? [{rows: wallMid, tol: TOL.inner, skip: COLLAR}] : [])]);
  return out;
}
