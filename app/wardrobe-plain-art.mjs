// 기본 무지티 그림(요청 12/26, 설계 docs/design/wardrobe-tee.md 3절) — 앱이 코드로 그린 티셔츠 한 벌(반팔·긴팔)에 색만 입힌다. AI·바깥 그림·상표 없음, 저장하지 않는다.
// - 펼친 그림: 정해진 모양 하나(1000 × 1000).
// - 입은 그림: 기준 몸의 알파에서 목·어깨·팔·몸통 자리를 재어(bodyMarks) 그 몸에 맞는 윤곽을 만든다(1000 × 1500, 다른 입은 그림과 같은 자리).
// - 사용자가 그림 폴더에 넣은 무지티 그림이 있으면 그것을 쓰고(life-wardrobe-flat.js), 여기서는 둥근 목 옷 안에 받칠 때 그 그림의 목선만 올린다(raiseNeck).
// 겹침·깃과 소매 가리기·넣어 입기는 등록한 티셔츠와 똑같이 wardrobe-worn-clip.mjs가 이 그림의 알파로 한다.
import {WORN} from './wardrobe-worn-model.mjs';
import {LONG} from './wardrobe-plain-model.mjs';

const n1 = v => Math.round(v * 10) / 10, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

// ---------- 색 ----------
const rgb = css => [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16)), lum = css => { const [r, g, b] = rgb(css); return (r * 3 + g * 6 + b) / 2550; };
// 밝은 천은 그늘로, 어두운 천은 빛으로 주름을 알아보게 한다.
export function shades(css) {
  const l = lum(css), dark = 1 - clamp((l - .12) / .5, 0, 1);
  return {fold: mix(.2, .5, dark), light: mix(.55, .2, dark), side: mix(.13, .34, dark), edge: mix(.3, .62, dark), seam: mix(.2, .5, dark), glow: mix(0, .2, dark)};
}

// ---------- 선 ----------
// 점들을 지나는 부드러운 선(처음 점은 이미 찍혀 있다고 본다).
function curve(points) {
  let d = '';
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] || points[i], points[i], points[i + 1], points[i + 2] || points[i + 1]];
    d += `C${n1(p1[0] + (p2[0] - p0[0]) / 6)} ${n1(p1[1] + (p2[1] - p0[1]) / 6)} ${n1(p2[0] - (p3[0] - p1[0]) / 6)} ${n1(p2[1] - (p3[1] - p1[1]) / 6)} ${n1(p2[0])} ${n1(p2[1])}`;
  }
  return d;
}
const at = p => `${n1(p[0])} ${n1(p[1])}`;

/**
 * 윤곽 → SVG. 옷 모양 S = {w, h, neck: [왼쪽 점, 가운데 아래, 오른쪽 점], rib, sides: [왼쪽, 오른쪽]}
 * 한쪽 = {top: 목 → 어깨 → 소매 바깥 점들, cuff: [바깥 끝, 안쪽 끝], inner: 소매 안쪽 → 겨드랑이 점들, pit: 겨드랑이, side: 겨드랑이 → 밑단 옆 점들}, hem: 밑단 가운데가 처진 만큼.
 */
export function teeSvg(S, css, {width = S.w, height = S.h} = {}) {
  const c = shades(css), [nl, nm, nr] = S.neck, [L, R] = S.sides, last = a => a.at(-1);
  const half = s => curve(s.top) + `L${at(s.cuff[1])}` + (s.inner.length > 1 ? curve(s.inner) : '') + `L${at(s.pit)}` + curve([s.pit, ...s.side]);
  // 오른쪽은 거꾸로 돌아 목으로 올라온다.
  const back = s => { const up = [...s.side].reverse(); return curve([...up, s.pit]) + `L${at(last(s.inner))}` + (s.inner.length > 1 ? curve([...s.inner].reverse()) : '') + `L${at(s.cuff[0])}` + curve([...s.top].reverse()); };
  const hl = last(L.side), hr = last(R.side), hem = `Q${n1((hl[0] + hr[0]) / 2)} ${n1(Math.max(hl[1], hr[1]) + S.hem * 2)} ${at(hr)}`;
  const neck = `C${n1(mix(nr[0], nm[0], .12))} ${n1(mix(nr[1], nm[1], .72))} ${n1(mix(nr[0], nm[0], .5))} ${n1(nm[1])} ${at(nm)}C${n1(mix(nl[0], nm[0], .5))} ${n1(nm[1])} ${n1(mix(nl[0], nm[0], .12))} ${n1(mix(nl[1], nm[1], .72))} ${at(nl)}`;
  const shape = `M${at(nl)}${half(L)}${hem}${back(R)}${neck}Z`, collar = `M${at(nr)}${neck}`, mid = (nl[0] + nr[0]) / 2, u = (R.pit[0] - L.pit[0]) / 260; // u = 주름의 크기(가슴 너비 260 기준)
  const stroke = (d, w, color, a, blur = 0) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n1(w)}" stroke-opacity="${n1(a * 100) / 100}" stroke-linecap="round" stroke-linejoin="round"${blur ? ` filter="url(#b${blur})"` : ''}/>`;
  const folds = [], fold = (a, q, b, w = 9, k = 1) => { const d = (x, y) => `M${n1(a[0] + x)} ${n1(a[1] + y)}Q${n1(q[0] + x)} ${n1(q[1] + y)} ${n1(b[0] + x)} ${n1(b[1] + y)}`; folds.push(stroke(d(0, 0), w * u, '#000', c.fold * k, 2), stroke(d(4 * u, 9 * u), w * .8 * u, '#fff', c.light * k, 2)); };
  // 주름은 좌우가 다르게(똑같으면 몸 근육처럼 보인다): 겨드랑이에서 어깨·옆으로 퍼지고, 허리에서 비스듬히 처지고, 밑단에서 가볍게 선다.
  const tall = last(L.side)[1] - L.pit[1], from = ([x, y], k, list) => { for (const [ax, ay, qx, qy, bx, by, w, a] of list) fold([x + ax * k * u, y + ay * u], [x + qx * k * u, y + qy * u], [x + bx * k * u, y + by * u], w, a); };
  from(L.pit, 1, [[4, 8, 30, -8, 54, -58, 8, .7], [5, 22, 26, 66, 25, 150, 9, .5]]); from(R.pit, -1, [[4, 6, 34, 0, 74, -36, 8, .6], [6, 30, 24, 78, 62, 112, 9, .5]]);
  from([L.side[1][0], L.pit[1] + tall * .56], 1, [[3, 0, 40, 34, 104, 50, 9, .55], [4, 44, 26, 74, 60, 92, 8, .4]]); from([R.side[1][0], L.pit[1] + tall * .5], -1, [[3, 0, 30, 40, 82, 74, 9, .6], [4, 76, 34, 96, 78, 98, 8, .4]]);
  from([mid, L.pit[1] + tall], 1, [[-58, -4, -50, -50, -62, -104, 9, .4], [44, 0, 54, -62, 40, -128, 10, .4]]); from([mid, L.pit[1] + 20 * u], 1, [[-26, 0, -14, 66, -30, 140, 12, .28]]);
  for (const [s, k] of [[L, 1], [R, -1]]) {
    const [px, py] = s.pit, [co, ci] = s.cuff;
    // 소매: 어깨 끝에서 겨드랑이로, 긴팔은 팔꿈치와 소매 끝
    const arm = s.top, tip = arm[Math.min(s.tip, arm.length - 1)], across = (t, w, a) => { const i = clamp(Math.round(s.tip + (arm.length - 1 - s.tip) * t), 0, arm.length - 1), o = arm[i], q = s.inner.length > 1 ? s.inner[clamp(Math.round((s.inner.length - 1) * (1 - t)), 0, s.inner.length - 1)] : s.pit; fold([mix(q[0], o[0], .1), mix(q[1], o[1], .1)], [mix(q[0], o[0], .45), mix(q[1], o[1], .45) + 12 * u], [mix(q[0], o[0], .72), mix(q[1], o[1], .72) - 4 * u], w, a); };
    if (S.long) { across(k > 0 ? .4 : .46, 8, .55); across(k > 0 ? .54 : .57, 8, .6); across(k > 0 ? .86 : .8, 6, .4); } else if (k > 0) across(.6, 8, .5);
    folds.push(stroke(`M${at([tip[0] + 10 * k * u, tip[1] + 6 * u])}Q${at([px + 26 * k * u, mix(tip[1], py, .55)])} ${at([px + 3 * k * u, py + 2 * u])}`, 2.6 * u, '#000', c.seam), stroke(`M${at([tip[0] + 14 * k * u, tip[1] + 7 * u])}Q${at([px + 30 * k * u, mix(tip[1], py, .55)])} ${at([px + 7 * k * u, py + 2 * u])}`, 2 * u, '#fff', c.light * .5)); // 어깨 이음선
    const cw = Math.hypot(co[0] - ci[0], co[1] - ci[1]) || 1, nx = (co[1] - ci[1]) / cw * k, ny = -(co[0] - ci[0]) / cw * k, up = (S.long ? 26 : 14) * u, dir = (nx * (tip[0] - co[0]) + ny * (tip[1] - co[1])) < 0 ? -1 : 1;
    folds.push(stroke(`M${at([co[0] + nx * up * dir, co[1] + ny * up * dir])}L${at([ci[0] + nx * up * dir, ci[1] + ny * up * dir])}`, 2 * u, '#000', c.seam)); // 소매 끝 박음질
  }
  const hemLine = dy => `M${n1(hl[0])} ${n1(hl[1] - dy)}Q${n1((hl[0] + hr[0]) / 2)} ${n1(Math.max(hl[1], hr[1]) + S.hem * 2 - dy)} ${n1(hr[0])} ${n1(hr[1] - dy)}`;
  const x0 = Math.min(L.pit[0], hl[0]), x1 = Math.max(R.pit[0], hr[0]), g = (x, a) => `<stop offset="${x}" stop-color="#000" stop-opacity="${n1(a * 100) / 100}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${S.w} ${S.h}"><defs><clipPath id="c"><path d="${shape}"/></clipPath>`
    + `<linearGradient id="s" gradientUnits="userSpaceOnUse" x1="${n1(x0)}" y1="0" x2="${n1(x1)}" y2="0">${g(0, c.side * .8)}${g(.14, c.side * .3)}${g(.4, 0)}${g(.64, 0)}${g(.88, c.side * .45)}${g(1, c.side * 1.1)}</linearGradient>`
    + `<radialGradient id="l" gradientUnits="userSpaceOnUse" cx="${n1(mid - 40 * u)}" cy="${n1(L.pit[1] - 10 * u)}" r="${n1(190 * u)}"><stop offset="0" stop-color="#fff" stop-opacity="${n1((c.light * .32 + c.glow * .5) * 100) / 100}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`
    + `<filter id="b2" filterUnits="userSpaceOnUse" x="0" y="0" width="${S.w}" height="${S.h}"><feGaussianBlur stdDeviation="${n1(3.8 * u)}"/></filter></defs>`
    + `<path d="${shape}" fill="${css}"/><g clip-path="url(#c)"><path d="${shape}" fill="url(#s)"/><path d="${shape}" fill="url(#l)"/>${folds.join('')}`
    + stroke(collar, S.rib * 2 + 3 * u, '#000', c.seam) + stroke(collar, S.rib * 2, css, 1) + stroke(collar, S.rib * 2, '#000', c.side * .35) + stroke(collar, 5 * u, '#000', c.edge * .6)
    + stroke(hemLine(13 * u), 2 * u, '#000', c.seam) + stroke(hemLine(10.5 * u), 1.6 * u, '#fff', c.light * .4)
    + stroke(shape, 5 * u, '#fff', c.glow) + '</g>' + stroke(shape, 1.8 * u, '#000', c.edge) + '</svg>';
}

// ---------- 펼친 그림 ----------
const flip = s => { const f = ([x, y]) => [1000 - x, y]; return {...s, top: s.top.map(f), cuff: s.cuff.map(f), inner: s.inner.map(f), pit: f(s.pit), side: s.side.map(f)}; };
const FLAT = {
  half: {top: [[392, 96], [330, 112], [246, 146], [196, 192], [138, 286], [92, 372]], tip: 3, cuff: [[92, 372], [218, 436]], inner: [[218, 436], [262, 356]], pit: [266, 350], side: [[262, 560], [258, 760], [254, 906]]},
  long: {top: [[402, 90], [350, 104], [276, 132], [232, 176], [186, 330], [142, 520], [104, 720], [92, 800]], tip: 3, cuff: [[92, 800], [170, 822]], inner: [[170, 822], [206, 690], [252, 500], [288, 340]], pit: [290, 334], side: [[286, 540], [283, 740], [280, 890]]},
};
export function flatTee(sleeve, css) {
  const long = sleeve === LONG, L = FLAT[long ? 'long' : 'half'], [x, y] = L.top[0];
  return teeSvg({w: 1000, h: 1000, neck: [[x, y], [500, y + 74], [1000 - x, y]], rib: 24, hem: 6, long, sides: [L, flip(L)]}, css, {width: 480, height: 480});
}

// ---------- 입은 그림: 몸 재기 ----------
// 기준 몸의 알파(cols × rows) → {neck: {y, l, r}, tops(x) 어깨 윗선, out(y, 쪽) 팔 바깥, arm(y, 쪽) 떨어진 팔 [안쪽 선]|null, torso(y) [왼쪽, 오른쪽], split 팔이 몸통에서 떨어지는 줄, hand 손끝 줄}. 1000 × 1500 칸. 몸을 못 가르면 보통 몸 값.
export function bodyMarks(alpha, cols, rows) {
  const kx = WORN.w / cols, ky = WORN.h / rows, mid = WORN.mid, row = y => clamp(Math.floor(y / ky), 0, rows - 1);
  const lines = Array.from({length: rows}, (_, y) => { const out = []; let from = -1; for (let x = 0; x <= cols; x++) { const on = x < cols && alpha[y * cols + x] >= 128; if (on && from < 0) from = x; else if (!on && from >= 0) { if (x - from >= 3) out.push([from * kx, x * kx]); from = -1; } } return out; });
  const core = y => { const r = lines[row(y)]; return r.find(([a, b]) => a <= mid && b >= mid) || null; };
  // 목: 230~400줄에서 가운데가 가장 좁은 줄(어깨 바로 위).
  let neck = null; for (let y = 230; y <= 400; y += ky) { const c = core(y); if (c && c[1] - c[0] <= 240 && (!neck || c[1] - c[0] <= neck.r - neck.l)) neck = {y, l: c[0], r: c[1]}; }
  neck ||= {y: 325, l: mid - 45, r: mid + 45}; if (neck.r - neck.l < 60) neck = {...neck, l: Math.min(neck.l, mid - 40), r: Math.max(neck.r, mid + 40)};
  // 어깨 윗선: 목 아래에서 그 세로줄이 처음 나오는 줄.
  const tops = x => { const i = clamp(Math.floor(x / kx), 0, cols - 1); for (let y = row(neck.y); y < rows; y++) if (alpha[y * cols + i] >= 128) return y * ky; return null; };
  // 팔이 떨어지는 줄: 가운데 몸통 양옆에 따로 팔이 있는 첫 줄(다섯 줄 이어짐).
  const armOf = (y, side) => { const r = lines[row(y)], c = core(y); if (!c) return null; const got = side < 0 ? r.filter(x => x[1] <= c[0]).at(0) : r.filter(x => x[0] >= c[1]).at(-1); return got || null; };
  const split = side => { for (let y = neck.y + 60; y < neck.y + 420; y += ky) if ([0, 1, 2, 3, 4].every(i => armOf(y + i * ky, side))) return y; return null; };
  const edge = (y, side) => { const r = lines[row(y)]; return !r.length ? null : side < 0 ? r[0][0] : r.at(-1)[1]; };
  const hand = side => { const from = split(side); if (from === null) return null; let y = from; while (y < neck.y + 760 && armOf(y, side)) y += ky; return y; };
  return {neck, tops, edge, armOf, core, split: {l: split(-1), r: split(1)}, hand: {l: hand(-1), r: hand(1)}};
}

const HALF_LONG = 176, STEP = 28; // 반팔 길이(목 뿌리에서 아래로, 세로 칸)
function sideOf(m, long, k) {
  const {neck} = m, key = k < 0 ? 'l' : 'r', nx = k < 0 ? neck.l - 13 : neck.r + 13, base = m.tops(nx) ?? neck.y + 12, far = m.edge(neck.y + 110, k) ?? 500 + 175 * k;
  // 어깨: 목에서 바깥으로 몸의 윗선보다 조금 위. 갑자기 떨어지면(팔 바깥) 멈춘다.
  const top = [[nx, base - 9]]; let was = base;
  for (let x = nx + STEP * k; (far - x) * k > 26; x += STEP * k) { const y = m.tops(x); if (y === null || y - was > STEP * 1.6 || y > neck.y + 120) break; top.push([x, y - 9]); was = y; }
  const tipY = Math.max(top.at(-1)[1] + 24, neck.y + 50), split = m.split[key], end = m.hand[key];
  const wrist = end !== null ? end - 96 : neck.y + 490, stop = long ? clamp(wrist, neck.y + 330, neck.y + 560) : neck.y + HALF_LONG, room = 74;
  // 팔 바깥선: 소매가 살짝 뜨게(반팔은 끝으로 갈수록 넓게).
  const outX = y => { const e = m.edge(y, k) ?? far, t = clamp((y - tipY) / Math.max(1, stop - tipY), 0, 1); return e + k * (long ? 8 + (t > .9 ? 1 : 0) : mix(8, 17, t)); };
  const tip = top.length; for (let y = tipY; y < stop - 14; y += long ? 46 : 34) top.push([outX(y), y]); top.push([outX(stop), stop]);
  const pitY = clamp(split ?? neck.y + 150, neck.y + 96, neck.y + 190) + 8, bodyAt = y => { const c = m.core(y); return c ? (k < 0 ? c[0] : c[1]) : 500 + 120 * k; };
  const innerX = y => { const a = m.armOf(y, k), e = a ? (k < 0 ? a[1] : a[0]) : (m.edge(y, k) ?? far) - k * room; return e - k * (long ? 6 : 10); };
  const chest = (split !== null ? bodyAt(clamp(split + 24, 0, 1499)) : (m.edge(pitY, k) ?? far) - k * room), pit = [chest + 9 * k, pitY];
  const out = top.at(-1), inY = stop + (long ? 5 : 20), low = [innerX(inY), inY]; if ((low[0] - pit[0]) * k < 2) low[0] = pit[0] + 2 * k; if ((out[0] - low[0]) * k < 40) low[0] = out[0] - 40 * k;
  const inner = [low]; for (let y = inY - 46; y > pitY + 24; y -= 46) { const x = innerX(y); inner.push([(x - pit[0]) * k > 0 ? x : pit[0] + k, y]); } inner.push([pit[0] + 2 * k, Math.min(pitY + 6, inY - 4)]);
  // 옆선: 가슴에서 엉덩이까지 곧게 내려오고 몸보다 늘 조금 바깥. 손이 붙어 폭이 갑자기 넓어지는 줄은 보지 않는다.
  const hemY = neck.y + 474, wide = [120, 200, 280, 360, 430].map(d => bodyAt(neck.y + d)).filter(x => (x - chest) * k < 30), hip = wide.length ? k * Math.max(...wide.map(x => x * k)) : chest, hx = k * Math.max((chest + 10 * k) * k, (hip + 13 * k) * k);
  const side = [.3, .62, 1].map(t => [mix(pit[0], hx, t) + (t < 1 ? 1 : 0) * k, mix(pitY, hemY, t)]);
  return {top, tip, cuff: [out, low], inner, pit, side};
}
// rim = 바로 위에 입은 둥근 목 옷(긴팔·맨투맨·니트)의 목선 줄: 받친 티셔츠의 목선이 그 안에서 가늘게 보이도록 SHOW칸 위로 올린다(목 뿌리보다 위로는 아님). 없으면 한 장으로 입은 목선.
const SHOW = 15;
export const neckRim = (alpha, cols, rows) => { const x = Math.floor(WORN.mid * cols / WORN.w); for (let y = Math.floor(230 * rows / WORN.h); y < 520 * rows / WORN.h; y++) if (alpha[y * cols + x] >= 128) return y * WORN.h / rows; return null; };
export function wornTee(sleeve, css, alpha, cols, rows, rim = null) {
  const m = bodyMarks(alpha, cols, rows), long = sleeve === LONG, L = sideOf(m, long, -1), R = sideOf(m, long, 1), nl = L.top[0], nr = R.top[0];
  return teeSvg({w: WORN.w, h: WORN.h, neck: [nl, [(nl[0] + nr[0]) / 2, Math.min(Math.max(nl[1], nr[1]) + 46, rim === null ? Infinity : Math.max(Math.max(nl[1], nr[1]) + 14, rim - SHOW))], nr], rib: 12, hem: 7, long, sides: [L, R]}, css, {width: 640, height: 960});
}

// 넣은 그림의 목선을 바로 위 둥근 목 옷의 목선(rim)보다 SHOW칸 위로: 목 파임만 얕게 하고 목 옆·어깨·가슴 아래는 그대로 둔다. 목단(RIB칸)은 모양 그대로 올라가고 그 아래 SOFT칸까지 고르게 늘어난다.
// data = 그림의 RGBA(w × h). 올릴 것이 없으면(이미 보이거나 목이 막힌 그림) null.
const RIB = 34, SOFT = 170, SIDE = [30, 130], LEAST = 14;
export function raiseNeck(data, w, h, rim) {
  const kx = w / WORN.w, ky = h / WORN.h, mid = Math.floor(WORN.mid * kx), solid = (x, y) => data[(y * w + x) * 4 + 3] >= 128, high = x => { for (let y = 0; y < h; y++) if (solid(x, y)) return y; return h; };
  // 목 옆: 가운데에서 SIDE칸 안에서 가장 높은 자리(좌우). 그 둘을 이은 선에서 가운데까지가 목 파임이다.
  const peak = side => { let best = null; for (let d = Math.ceil(SIDE[0] * kx); d <= SIDE[1] * kx; d++) { const x = mid + side * d, y = high(x); if (!best || y < best.y) best = {x, y}; } return best; }, l = peak(-1), r = peak(1), low = high(mid);
  if (rim === null || low >= h || l.y >= low || r.y >= low) return null;
  const line = x => mix(l.y, r.y, (x - l.x) / (r.x - l.x)), deep = low - line(mid), by = Math.min(low - (rim - SHOW) * ky, deep - LEAST * ky); if (!(by > 1)) return null;
  const out = new Uint8ClampedArray(data), rib = RIB * ky, soft = SOFT * ky;
  for (let x = l.x + 1; x < r.x; x++) {
    const top = high(x), up = by * clamp((top - line(x)) / deep, 0, 1.2); if (top >= h || up <= 0) continue;
    for (let y = Math.max(0, Math.floor(top - up) - 3), end = Math.min(h - 1, Math.floor(top + soft)); y <= end; y++) {
      const t = y - (top - up), from = clamp(t <= rib ? y + up : top + rib + (t - rib) * (soft - rib) / (soft - rib + up), 0, h - 1), a = Math.floor(from), b = Math.min(h - 1, a + 1), f = from - a, i = (y * w + x) * 4, p = (a * w + x) * 4, q = (b * w + x) * 4, pa = data[p + 3] * (1 - f), qa = data[q + 3] * f, sum = pa + qa;
      for (let c = 0; c < 3; c++) out[i + c] = sum ? (data[p + c] * pa + data[q + c] * qa) / sum : 0; out[i + 3] = sum;
    }
  }
  return out;
}
