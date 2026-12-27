// 옷장 펼친 코디의 자리(요청 4756번, 확정 예시 docs/design/approved/wardrobe-lay/index.html, 설계 docs/design/wardrobe-outfit.md 2절) — 화면·네트워크 없는 계산 한 곳.
// 옷끼리 조금씩 겹치되 어떤 옷인지 늘 보이게, 정해 둔 자리 없이 무작위로 놓고 조금씩 옮겨 맞춘다.
// 두 단계다. ① 자리 종류(겉옷·상의…)의 본 모양과 씨앗 값만으로 후보를 만든다 → 기기·그림이 달라도 같은 자리, 같은 자리의 옷만 바꾸면 자리가 그대로.
// ② 실제 그림의 투명하지 않은 곳으로 가림 규칙을 확인해, 지키는 첫 후보를 쓴다.
// 칸은 가로 100 × 세로 118. 자리 = {x, y(옷 가운데), r(도)}. 사람이 옮긴 자리는 코디에 저장한다(cleanLay).
export const LAY = Object.freeze({w: 100, h: 118}), RULE = Object.freeze({hide: .24, key: .08, small: .08, over: .3, edge: 12});
const SMALL = new Set(['shoes', 'hat', 'acc']), SLOT_ORDER = ['outer', 'knit', 'shirt', 'tee', 'bottom', 'shoes', 'hat', 'acc'];
export const isSmall = slot => SMALL.has(slot);
// 자리마다 옷이 들어가는 크기(칸 단위). 옷은 비율 그대로 이 안에 맞춘다 — 소매가 짧아도 몸통이 커지지 않는다.
const SIZE = {outer: [46, 49], knit: [44, 40], shirt: [43, 39], tee: [42, 38], bottom: [29, 56], shoes: [23, 15], hat: [21, 14], acc: [19, 19]};
// 본 모양(0~1 칸의 다각형).
const BODY = [[.34, 0], [.5, .06], [.66, 0], [.82, .06], [.93, .24], [1, .76], [.87, .8], [.78, .42], [.78, 1], [.22, 1], [.22, .42], [.13, .8], [0, .76], [.07, .24], [.18, .06]];
const ROUND = Array.from({length: 16}, (_, i) => [.5 + Math.cos(i * Math.PI / 8) / 2, .5 + Math.sin(i * Math.PI / 8) / 2]);
const SHAPE = {outer: BODY, knit: BODY, shirt: BODY, tee: BODY, bottom: [[.1, 0], [.9, 0], [1, 1], [.6, 1], [.5, .35], [.4, 1], [0, 1]], shoes: [[0, 0], [1, 0], [1, 1], [0, 1]], hat: ROUND, acc: ROUND};
const inside = (poly, x, y) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) on = !on; } return on; };
const CELLS = 32, whole = {cols: 1, rows: 1, bits: new Uint8Array([1])}, shapes = new Map();
const shapeFor = slot => { if (!shapes.has(slot)) { const bits = new Uint8Array(CELLS * CELLS); for (let i = 0; i < bits.length; i++) bits[i] = inside(SHAPE[slot], (i % CELLS + .5) / CELLS, ((i / CELLS | 0) + .5) / CELLS) ? 1 : 0; shapes.set(slot, {cols: CELLS, rows: CELLS, bits}); } return shapes.get(slot); };
// 그림의 알파(n × n칸)와 옷이 있는 자리(box) → 그 자리만의 모양.
export function shapeOfAlpha(alpha, n, box) {
  const x0 = Math.round(box.x * n), y0 = Math.round(box.y * n), cols = Math.max(1, Math.round(box.w * n)), rows = Math.max(1, Math.round(box.h * n)), bits = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) bits[y * cols + x] = alpha[(y + y0) * n + x + x0] > 24 ? 1 : 0;
  return {cols, rows, bits};
}

const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const SEED_MAX = 2147483647;
export const seedOf = text => { let n = 2166136261; for (const c of String(text)) n = Math.imul(n ^ c.codePointAt(0), 16777619); return (n >>> 0) % SEED_MAX; };
export const nextSeed = seed => (Math.imul(seed | 0, 48271) + 11 >>> 0) % SEED_MAX;

// ---------- 가림 재기 ----------
// 옷 하나가 덮는 칸들(번호 × 2 + 옷깃·가슴 자리면 1). 옷깃·가슴 = 가운데 절반 폭, 위에서 여섯 할.
function cover(g, q, W, H) {
  const a = g.r * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), hw = (Math.abs(g.w * ca) + Math.abs(g.h * sa)) / 2, hh = (Math.abs(g.h * ca) + Math.abs(g.w * sa)) / 2, {cols, rows, bits} = g.shape, out = [];
  for (let y = Math.max(0, Math.floor((g.y - hh) * q)); y < Math.min(H, Math.ceil((g.y + hh) * q)); y++) for (let x = Math.max(0, Math.floor((g.x - hw) * q)); x < Math.min(W, Math.ceil((g.x + hw) * q)); x++) {
    const px = (x + .5) / q - g.x, py = (y + .5) / q - g.y, u = (px * ca + py * sa) / g.w + .5, v = (py * ca - px * sa) / g.h + .5;
    if (u >= 0 && v >= 0 && u < 1 && v < 1 && bits[(v * rows | 0) * cols + (u * cols | 0)]) out.push((y * W + x) * 2 + (v < .6 && Math.abs(u - .5) < .27 ? 1 : 0));
  }
  return out;
}
// list = 아래 → 위 차례. hide = 위 옷에 가려진 넓이, key = 가려진 옷깃·가슴, over = 다른 옷 위에 얹힌 넓이(모두 0~1).
function tally(list, W, H) {
  const top = new Int8Array(W * H).fill(-1), on = list.map(() => 0), out = list.map(() => null);
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i].m; let hid = 0, keys = 0, kh = 0;
    for (const c of m) { const p = c >> 1, up = top[p]; if (c & 1) keys++; if (up >= 0) { hid++; on[up]++; if (c & 1) kh++; } else top[p] = i; }
    out[i] = {hide: hid / Math.max(1, m.length), key: kh / Math.max(1, keys)};
  }
  out.forEach((o, i) => { o.over = on[i] / Math.max(1, list[i].m.length); });
  return out;
}
const edgeGap = g => { const a = Math.abs(g.r) * Math.PI / 180, hw = (g.w * Math.abs(Math.cos(a)) + g.h * Math.abs(Math.sin(a))) / 2, hh = (g.h * Math.abs(Math.cos(a)) + g.w * Math.abs(Math.sin(a))) / 2; return {hw, hh, near: Math.min(g.x - hw, LAY.w - g.x - hw, g.y - hh, LAY.h - g.y - hh)}; };
// 놓인 그대로의 가림(옷 [{slot, w, h, shape, x, y, r}], 아래 → 위).
export function measureLay(list, q = .6) {
  const W = Math.round(LAY.w * q), H = Math.round(LAY.h * q), got = tally(list.map(g => ({...g, m: cover(g, q, W, H)})), W, H);
  return list.map((g, i) => ({id: g.id, slot: g.slot, ...got[i], edge: edgeGap(g).near}));
}
// 규칙을 넘긴 만큼(0 = 모두 지킴).
export const excess = marks => marks.reduce((n, m) => n + (isSmall(m.slot) ? Math.max(0, m.hide - RULE.small) + Math.max(0, m.over - RULE.over) + Math.max(0, m.edge - RULE.edge) / 100 : Math.max(0, m.hide - RULE.hide) + Math.max(0, m.key - RULE.key)) + Math.max(0, -m.edge - .75) / 10, 0);

// ---------- 놓기 ----------
const Q = .36, QW = Math.round(LAY.w * Q), QH = Math.round(LAY.h * Q), STEPS = 420, TRIES = 40;
const coverQ = g => cover(g, Q, QW, QH);
function cost(c) {
  const marks = tally(c, QW, QH); let n = 0, X = 0, Y = 0, M = 0;
  c.forEach((g, i) => {
    const {hide, key, over} = marks[i], e = edgeGap(g), small = isSmall(g.slot), a = g.w * g.h; X += g.x * a; Y += g.y * a; M += a;
    n += small ? hide * 30 + Math.max(0, over - .2) * 16 + Math.max(0, e.near - 8) * .35 : Math.max(0, hide - .2) * 44 + Math.max(0, key - .045) * 44 + (i < c.length - 3 ? Math.max(0, .07 - hide) * 3 : 0);
    n += (Math.max(0, e.hw + 1 - g.x) + Math.max(0, g.x + e.hw - LAY.w + 1) + Math.max(0, e.hh + 1 - g.y) + Math.max(0, g.y + e.hh - LAY.h + 1)) * .7;
    if (c.length > 1) { let near = 1e9; for (const o of c) if (o !== g) near = Math.min(near, Math.hypot(o.x - g.x, o.y - g.y) - (o.w + g.w) / 2); n += Math.max(0, near - 1) * .25; } // 혼자 떨어지지 않게
  });
  return n + (Math.abs(X / M - LAY.w / 2) + Math.abs(Y / M - LAY.h / 2)) * .06; // 한쪽에 쏠리지 않게
}
export const sizeOf = (slot, count) => { const k = count <= 4 ? 1.13 : count <= 6 ? 1 : Math.sqrt(6 / count) * .97; return SIZE[slot].map(v => v * k); };
const made = new Map();
// 후보 하나: slots = 자리 종류 차례, 같은 (종류들, 씨앗, 번째)면 늘 같은 결과.
function candidate(slots, seed, nth) {
  const key = `${slots}|${seed}|${nth}`; if (made.has(key)) return made.get(key);
  const R = rng(seedOf(`${seed}:${nth}`)), z = slots.map(s => (isSmall(s) ? 2 : 0) + R()), order = slots.map((_, i) => i).sort((a, b) => z[a] - z[b]);
  const c = order.map(i => { const slot = slots[i], small = isSmall(slot), [w, h] = sizeOf(slot, slots.length), g = {i, slot, w, h, shape: shapeFor(slot), x: 22 + R() * 56, y: 26 + R() * 66, r: (R() - .5) * (small ? 50 : 24)}; g.m = coverQ(g); return g; });
  let now = cost(c);
  for (let n = 0; n < STEPS; n++) {
    const T = 1 - n / STEPS, i = R() * c.length | 0, old = c[i], far = 3 + 30 * T * T, small = isSmall(old.slot);
    if (R() < .12) { // 두 옷의 자리를 서로 바꿔 본다
      const j = R() * c.length | 0, o = c[j]; if (j === i || isSmall(o.slot) !== small) continue;
      const a = {...old, x: o.x, y: o.y}, b = {...o, x: old.x, y: old.y}; a.m = coverQ(a); b.m = coverQ(b); c[i] = a; c[j] = b;
      const v = cost(c); if (v < now + T * .5 * R()) now = v; else { c[i] = old; c[j] = o; } continue;
    }
    const most = small ? 30 : 14, g = {...old, x: old.x + (R() - .5) * 2 * far, y: old.y + (R() - .5) * 2 * far, r: Math.max(-most, Math.min(most, old.r + (R() - .5) * 16 * T))};
    g.m = coverQ(g); c[i] = g; const v = cost(c); if (v < now + T * .4 * R()) now = v; else c[i] = old;
  }
  const out = c.map(({i, x, y, r}) => ({i, x: round(x), y: round(y), r: round(r)}));
  if (made.size >= 400) made.delete(made.keys().next().value); made.set(key, out); return out;
}
const round = v => Math.round(v * 10) / 10;
// 자리 크기 안에 비율 그대로 맞춘 옷의 크기. ratio = 옷이 있는 자리의 가로/세로.
export function fitSize(slot, ratio, count) { const [w, h] = sizeOf(slot, count), r = ratio > 0 ? ratio : 1, wide = Math.min(w, h * r); return {w: wide, h: wide / r}; }
/**
 * items = [{id, slot, ratio(옷이 있는 자리의 가로/세로), shape?(shapeOfAlpha, 없으면 꽉 찬 네모)}], lay = cleanLay 값(씨앗·사람이 옮긴 자리·차례).
 * → 아래부터 위로 그릴 차례대로 [{id, slot, x, y, r, w, h}]. 사람이 옮긴 옷은 그 자리, 나머지는 계산한 자리.
 */
export function layPlaces(items, {seed = 0, at = null, z = null} = {}) {
  const list = items.filter(x => SLOT_ORDER.includes(x.slot)).map((x, n) => [x, n]).sort(([a, n], [b, m]) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || n - m).map(([x]) => x); if (!list.length) return [];
  const full = list.map(x => ({id: x.id, slot: x.slot, shape: x.shape || whole, ...fitSize(x.slot, x.ratio, list.length)})), put = c => c.map(({i, ...p}) => ({...full[i], ...p}));
  let best = null, least = Infinity;
  if (!at || list.some(x => !at[x.id])) { const slots = list.map(x => x.slot); for (let t = 0; t < TRIES && least > 1e-9; t++) { const got = put(candidate(slots, seed, t)), over = excess(measureLay(got)); if (over < least) { least = over; best = got; } } }
  best ||= full.map(g => ({...g, x: 50, y: 59, r: 0}));
  const rows = best.map(({shape, ...g}) => { const p = at?.[g.id]; if (!p) return g; const [x, y] = keepIn(p[0], p[1], {...g, r: p[2]}); return {...g, x, y, r: p[2]}; });
  if (!z) return rows;
  const rank = id => { const n = z.indexOf(id); return n < 0 ? 99 : n; }; return rows.map((g, n) => [g, n]).sort(([a, n], [b, m]) => rank(a.id) - rank(b.id) || n - m).map(([g]) => g);
}

// ---------- 저장 모양 ----------
// {seed, at?: {옷 id: [x, y, r]}, z?: [옷 id, 아래 → 위], tuck?: true(셔츠 넣어 입기)}. 서버 값은 믿지 않고 모양을 맞춘다. 쓸 것이 없으면 null.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, MOST = 12, num = v => typeof v === 'number' && Number.isFinite(v);
export const turn = r => round(((r + 180) % 360 + 360) % 360 - 180);
// 사람이 옮긴 옷 가운데의 한계. 크기를 알면(g = {w, h, r}) 옷의 대부분이 칸 안에 남게: 기울어진 폭·높이의 SPILL만큼만 칸 밖으로(모서리에서도 70% 넘게 보임).
const SPILL = .12, hold = (v, half, most) => { const a = half * (1 - SPILL * 2); return round(a * 2 >= most ? most / 2 : Math.max(a, Math.min(most - a, v))); };
export function keepIn(x, y, g = null) { const {hw, hh} = g ? edgeGap({x, y, ...g}) : {hw: 4 / (1 - SPILL * 2), hh: 4 / (1 - SPILL * 2)}; return [hold(x, hw, LAY.w), hold(y, hh, LAY.h)]; }
// 같은 놓기인가(서버를 다녀오면 칸 차례가 달라진다).
export const sameLay = (a, b) => { const flat = v => v && JSON.stringify([v.seed, v.tuck === true, Object.entries(v.at || {}).sort(([p], [q]) => (p < q ? -1 : 1)), v.z || []]); return flat(cleanLay(a)) === flat(cleanLay(b)); };
export function cleanLay(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {seed: Number.isInteger(v.seed) && v.seed >= 0 && v.seed < SEED_MAX ? v.seed : 0};
  if (v.at && typeof v.at === 'object' && !Array.isArray(v.at)) { const rows = Object.entries(v.at).filter(([id, p]) => UUID.test(id) && Array.isArray(p) && p.length === 3 && p.every(num)).slice(0, MOST); if (rows.length) out.at = Object.fromEntries(rows.map(([id, [x, y, r]]) => [id, [...keepIn(x, y), turn(r)]])); }
  if (Array.isArray(v.z)) { const z = [...new Set(v.z.filter(id => typeof id === 'string' && UUID.test(id)))].slice(0, MOST); if (z.length) out.z = z; }
  if (v.tuck === true) out.tuck = true; // 셔츠 넣어 입기(입은 모습에서만 쓴다, 요청 4862번). 없으면 빼 입기
  return out;
}
// 두 놓기에서 달라진 것(요청 4842번): {seed, tuck, z, ids: 자리가 달라진 옷}. 한쪽에 자리표가 없으면 다른 쪽의 옷이 모두 달라진 것이다.
export function layDiff(a, b) {
  const p = cleanLay(a) || {seed: 0}, q = cleanLay(b) || {seed: 0}, text = JSON.stringify;
  return {seed: p.seed !== q.seed, tuck: (p.tuck === true) !== (q.tuck === true), z: text(p.z || []) !== text(q.z || []), ids: [...new Set([...Object.keys(p.at || {}), ...Object.keys(q.at || {})])].filter(id => text(p.at?.[id]) !== text(q.at?.[id]))};
}
// 저장할 때 서버의 지금 놓기(theirs)에 내가 바꾼 것(dirt = layDiff 모양)만 합친다(요청 4842번): 다른 기기에서 옮긴 다른 옷이 제자리로 돌아가지 않게.
// [다시 놓기](씨앗을 바꿈)는 통째로 내 것. 서버 씨앗이 내 것과 다르면(그쪽에서 다시 놓음) 내가 옮기지 않은 옷은 서버 자리 그대로.
export function mergeLay(mine, theirs, dirt) {
  const m = cleanLay(mine), t = cleanLay(theirs); if (!m || !t || !dirt || dirt.seed) return m;
  const moved = new Set(dirt.ids || []), at = {...(t.at || {})};
  if (t.seed === m.seed) for (const [id, p] of Object.entries(m.at || {})) if (!at[id]) at[id] = p;
  for (const id of moved) { if (m.at?.[id]) at[id] = m.at[id]; else delete at[id]; }
  const z = dirt.z ? m.z : t.z || m.z, tuck = dirt.tuck ? m.tuck : t.tuck;
  return cleanLay({seed: t.seed, at, ...(z ? {z} : {}), ...(tuck ? {tuck: true} : {})});
}
// 지금 놓인 모양을 통째로 적는다(뒤에 계산이 바뀌어도 사람이 놓은 모양은 그대로).
export const layFrom = (seed, rows) => cleanLay({seed, at: Object.fromEntries(rows.map(g => [g.id, [g.x, g.y, g.r]])), z: rows.map(g => g.id)});
// 옷을 바꾼 뒤의 자리: 같은 자리(slot)의 옷끼리 바뀌었으면 새 옷이 그 자리를 잇고, 벌 수가 달라지면 새로 놓는다(씨앗은 그대로). before·after = {slot: [옷 id]}.
export function carryLay(lay, before, after) {
  if (!lay?.at) return lay; const tuck = lay.tuck ? {tuck: true} : {};
  const pairs = new Map(); for (const slot of SLOT_ORDER) { const a = before[slot] || [], b = after[slot] || []; if (a.length !== b.length) return {seed: lay.seed, ...tuck}; const gone = a.filter(id => !b.includes(id)), came = b.filter(id => !a.includes(id)); gone.forEach((id, i) => pairs.set(id, came[i])); }
  // 자리를 맞바꾼 옷은 새로 놓지 않고 제 자리를 지킨다
  const to = id => pairs.get(id) || id, at = {}; for (const [id, p] of Object.entries(lay.at)) at[to(id)] = p; for (const id of Object.values(after).flat()) if (lay.at[id]) at[id] = lay.at[id];
  return cleanLay({seed: lay.seed, ...tuck, at, ...(lay.z ? {z: lay.z.map(to)} : {})});
}

// ---------- 아직 저장하지 않은 코디(오늘 코디)의 자리 ----------
// 코디 노트가 없으므로 옷 한 벌(그 코디에서 id가 가장 앞인 옷) 노트에 적는다: metadata.wardrobe.lays = [{k: 옷 묶음 열쇠, seed, at, z, tuck}], 새것 먼저 6개까지.
export const LAYS_MAX = 6;
export const setKey = ids => seedOf([...ids].sort().join()).toString(36), anchorOf = ids => [...ids].sort()[0] || null;
const laysOf = wardrobe => (Array.isArray(wardrobe?.lays) ? wardrobe.lays : []).filter(x => x && typeof x.k === 'string').slice(0, LAYS_MAX);
export const layIn = (wardrobe, ids) => cleanLay(laysOf(wardrobe).find(x => x.k === setKey(ids)));
export const putLay = (wardrobe, ids, lay) => { const k = setKey(ids), rest = laysOf(wardrobe).filter(x => x.k !== k); return lay ? [{k, ...lay}, ...rest].slice(0, LAYS_MAX) : rest; };
