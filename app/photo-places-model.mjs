// 사진 장소별 보기(세계 지도, 이슈 5455번, 설계 docs/design/photo-more-features.md 4절)의 순수 규칙. DOM·네트워크 없음(단위 시험 대상).
// - 원드라이브(DB 함수)와 폰(앱 다리)이 같은 줄 모양을 준다: [번호, 이름, 찍은 때 ms, 서울 날짜, 위도, 경도, 크기, 가로, 세로, 어림, 내가 넣음(원드라이브만)].
// - 위치를 정하는 차례: 그 사진 원본 → 같은 사진의 다른 사본 원본 → 내가 넣은 위치(이슈 5619번). 여기 한 곳이 정하고 모든 화면이 같이 쓴다.
// - 같은 사진 한 장으로 세기는 있는 규칙(photo-sources-model.mjs pairUp) 하나를 쓴다. 한쪽에만 위치가 있으면 그 위치를 빌린다.
// - 장소 = 약 150m 칸(지오해시 7글자)을 사진 많은 칸부터 PLACE_M(300m) 안의 칸끼리 묶은 것. 열쇠는 가장 많은 칸(이름을 묻는 칸)이라 늘 같은 자료면 같은 답이다.
// - 이름을 안 뒤에는 같은 이름의 자리를 한 줄로 합친다(photo-place-names.mjs, 이슈 5627번). 합치는 것은 목록 줄뿐이고, 이름 묻기와 지도 점은 자리마다다.
// - 지도 점은 자리마다, 목록 줄은 그 자리들을 합친 것이라 장수 합이 늘 같다. 좌표는 화면 메모리에만 있다.
import {pairUp, twinCopies, phoneToItem} from './photo-sources-model.mjs';
import {toItem} from './photos-model.mjs';
import {PLACE_M, distanceM} from './time-photos-model.mjs';

export const PLACES_FEATURE = 'full_app';
export const CELL_RE = /^[0-9b-hjkmnp-z]{7}$/;
export const ASK_MAX = 20;
const ALPHA = '0123456789bcdefghjkmnpqrstuvwxyz';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// 좌표 → 칸(지오해시 7글자).
export function cellOf(lat, lon) {
  const la = [-90, 90], lo = [-180, 180];
  let out = '', even = true, v = 0, b = 0;
  while (out.length < 7) {
    const r = even ? lo : la, x = even ? lon : lat, mid = (r[0] + r[1]) / 2;
    if (x >= mid) { v = v * 2 + 1; r[0] = mid; } else { v *= 2; r[1] = mid; }
    even = !even;
    if (++b === 5) { out += ALPHA[v]; v = 0; b = 0; }
  }
  return out;
}
const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : null);
const count = v => (Number.isFinite(v) && v >= 0 ? v : null);
/** 한 줄 → 사진 칸(기존 격자·크게 보기가 쓰는 모양) + 위치. 모양이 틀리면 null. */
export function rowItem(row, source) {
  if (!Array.isArray(row) || typeof row[2] !== 'number' || !Number.isFinite(row[2]) || !DAY_RE.test(row[3] || '')) return null;
  const at = new Date(row[2]);
  if (Number.isNaN(at.getTime())) return null;
  const p = {id: String(row[0] ?? ''), name: String(row[1] || ''), taken_at: at.toISOString(), day: row[3], size_bytes: count(row[6]), width: count(row[7]), height: count(row[8]), approx: row[9] === true, kind: 'photo'};
  if (!p.id) return null;
  const item = source === 'phone' ? phoneToItem(p) : toItem(p);
  if (!item) return null;
  const lat = num(row[4], 90), lon = num(row[5], 180);
  return lat === null || lon === null || (lat === 0 && lon === 0) ? item : {...item, lat, lon, ...(row[10] === true ? {mine: true} : {})};
}
export const rowsItems = (rows, source) => (Array.isArray(rows) ? rows : []).map(r => rowItem(r, source)).filter(Boolean);
const placed = it => typeof it?.lat === 'number' && typeof it?.lon === 'number';

/**
 * 두 출처를 한 목록으로: 같은 사진은 원드라이브 칸 하나만 남기고(있는 합치기 규칙) 위치는 있는 쪽 것을 쓴다.
 * 답: {items(위치 있는 사진), noloc(위치 없는 원드라이브 사진 — 받은 것만), phoneNone(폰에만 있는 위치 없는 장수), none(위치 없는 장수 모두), copies(보이는 칸 id → 숨은 폰 칸)}. odNone = 원드라이브 줄에 위치 없는 것이 들어 있지 않을 때 서버가 센 장수.
 */
export function joinSources({od = [], phone = [], odNone = 0} = {}) {
  const pairs = phone.length && od.length ? pairUp(phone, od) : new Map();
  const lend = new Map();
  for (const [p, o] of pairs) if ((!placed(o) || o.mine) && placed(p) && !lend.has(o)) lend.set(o, p);
  const mineOff = ({mine, ...o}) => o;
  const ods = od.map(o => { const p = lend.get(o); return p ? {...mineOff(o), lat: p.lat, lon: p.lon} : o; }), only = phone.filter(p => !pairs.has(p));
  const items = [...ods, ...only].filter(placed), noloc = ods.filter(o => !placed(o)), phoneNone = only.length - only.filter(placed).length;
  return {items, noloc, phoneNone, none: noloc.length + phoneNone + (Number.isInteger(odNone) && odNone > 0 ? odNone : 0), copies: twinCopies(pairs)};
}

export const newer = (a, b) => (a.taken_at < b.taken_at ? 1 : a.taken_at > b.taken_at ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** 대표 사진(Q13 추천안): 별표한 것 가운데 가장 최근, 없으면 가장 최근. items는 최근 먼저. */
export const repOf = (items, isStarred = () => false) => items.find(isStarred) || items[0] || null;

/** 위치 있는 사진들 → 장소들(사진 많은 순, 같으면 최근 먼저). */
export function groupPlaces(items) {
  const cells = new Map();
  for (const it of items) { const c = cellOf(it.lat, it.lon), got = cells.get(c); if (got) got.push(it); else cells.set(c, [it]); }
  const list = [...cells].map(([cell, own]) => ({cell, own, lat: own.reduce((s, x) => s + x.lat, 0) / own.length, lon: own.reduce((s, x) => s + x.lon, 0) / own.length}))
    .sort((a, b) => b.own.length - a.own.length || (a.cell < b.cell ? -1 : 1));
  // 가까운 칸만 보려고 위도 띠(약 400m)로 나눠 둔다.
  const band = v => Math.floor(v / 0.004), bands = new Map(), used = new Set(), out = [];
  for (const c of list) { const k = band(c.lat), got = bands.get(k); if (got) got.push(c); else bands.set(k, [c]); }
  for (const seed of list) {
    if (used.has(seed.cell)) continue;
    used.add(seed.cell);
    const mine = [seed];
    for (const k of [band(seed.lat), band(seed.lat) - 1, band(seed.lat) + 1]) for (const c of bands.get(k) || []) {
      if (!used.has(c.cell) && distanceM(seed, c) <= PLACE_M) { used.add(c.cell); mine.push(c); }
    }
    const photos = mine.flatMap(c => c.own).sort(newer);
    out.push({key: seed.cell, cells: mine.map(c => c.cell), lat: seed.lat, lon: seed.lon, items: photos, n: photos.length, to: photos[0].day, from: photos.reduce((d, x) => (x.day < d ? x.day : d), photos[0].day)});
  }
  return out.sort(bigger);
}
export const bigger = (a, b) => b.n - a.n || newer(a.items[0], b.items[0]) || (a.key < b.key ? -1 : 1);

/** 서버 이름 줄 [[칸, 자동, 바꾼]] → Map(칸 → {auto, custom}). auto ''= 이름 없는 곳, null = 아직 모름. */
export function namesMap(rows) {
  const out = new Map();
  for (const r of Array.isArray(rows) ? rows : []) if (Array.isArray(r) && CELL_RE.test(r[0] || '')) out.set(r[0], {auto: typeof r[1] === 'string' ? r[1] : null, custom: typeof r[2] === 'string' && r[2] ? r[2] : null});
  return out;
}
export const NO_NAME = '이름 없는 장소';
/** 장소 이름: {text(아직 모르면 빈 글), cell(바꿀 때 쓸 칸), custom, known}. 바꾼 이름이 자동 이름보다 앞선다(묶음 안 다른 칸에 붙인 이름도). */
export function placeName(place, names) {
  const mine = place.cells.find(c => names.get(c)?.custom);
  if (mine) return {text: names.get(mine).custom, cell: mine, custom: true, known: true};
  const near = names.get(place.key)?.auto ?? place.cells.map(c => names.get(c)?.auto).find(Boolean) ?? null;
  return {text: near === null ? '' : near || NO_NAME, cell: place.key, custom: false, known: near !== null};
}
/** 아직 이름을 모르는 장소의 칸(한 번에 물을 20개씩). */
export function askCells(places, names, skip = new Set()) {
  const need = places.filter(p => !placeName(p, names).known && !skip.has(p.key)).map(p => p.key), out = [];
  for (let i = 0; i < need.length; i += ASK_MAX) out.push(need.slice(i, i + ASK_MAX));
  return out;
}

const md = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
/** 기간 글: 하루면 '11월 14일', 같은 해 여러 날 '11월 14일~15일'·'11월 14일~12월 2일', 해가 다르면 '2025년~2026년'. */
export function spanText(from, to, today = '') {
  if (!DAY_RE.test(from || '') || !DAY_RE.test(to || '')) return '';
  const y = from.slice(0, 4), head = y === String(today).slice(0, 4) ? '' : `${y}년 `;
  if (from === to) return head + md(from);
  if (y !== to.slice(0, 4)) return `${y}년~${to.slice(0, 4)}년`;
  return head + (from.slice(0, 7) === to.slice(0, 7) ? `${md(from)}~${Number(to.slice(8))}일` : `${md(from)}~${md(to)}`);
}
const many = n => Number(n || 0).toLocaleString('ko-KR');
export const countText = n => `${many(n)}장`;
/** 끝 한 줄: '장소 12곳 · 위치 없는 사진 1,204장'. */
export const sumText = (places, none) => [`장소 ${many(places)}곳`, none > 0 ? `위치 없는 사진 ${countText(none)}` : ''].filter(Boolean).join(' · ');
/** 지도 점 배지: 1,000장부터 짧게('1.2천', '1만'). */
export const badgeText = n => (n >= 10000 ? `${Math.floor(n / 10000)}만` : n >= 1000 ? `${Math.floor(n / 100) / 10}천` : String(n));

/** 폰 답(places) 읽기: {rows, loc, run, left} 모양이 아니면 null(옛 앱처럼 다룬다). */
export function phoneAnswer(v) {
  if (v?.ok !== true || !Array.isArray(v.rows)) return null;
  return {rows: v.rows, loc: v.loc === true, run: v.run === true, left: Number.isInteger(v.left) && v.left > 0 ? v.left : 0};
}
/** 폰 사진 한 줄 안내: 권한·읽는 중·안 읽은 것. 다 읽었으면 ''. */
export function phoneLine(p) {
  if (!p) return '';
  if (!p.loc) return '폰 사진 위치를 볼 수 있게 허용해 주세요';
  if (p.run) return `폰 사진 위치 읽기 · ${countText(p.left)} 남음`;
  return p.left > 0 ? `폰 사진 ${countText(p.left)}은 위치를 아직 안 읽었어요` : '';
}
/** 바꿀 이름 다듬기(60자, 줄바꿈 없음). */
export const cleanPlaceName = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
