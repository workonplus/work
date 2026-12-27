// 옷장 입은 모습에서 안의 옷을 보일 자리만 남기는 계산(요청 4862번, 설계 docs/design/wardrobe-worn.md 3-1·3-2절) — 화면·네트워크 없는 계산 한 곳. 저장하지 않는다.
// 입은 그림은 저마다 몸에 맞춰 그린 것이라 겉옷이 안의 옷을 다 덮지 못한다 → 겉옷의 알파만 보고 '안의 옷이 보여도 되는 자리'를 정한다:
// 앞이 열린 자리(좌우 앞판 사이), 목 위, 밑단 아래(몸통 폭만). 소매와 몸통 사이 틈·어깨선 위·소매 끝·옆선 바깥은 아니다.
// 길이는 모두 1000 × 1500 칸 기준으로 적고, 잰 칸 수(cols × rows)로 바꿔 쓴다.
import {UPPER, WORN} from './wardrobe-worn-model.mjs';

const SOLID = 128, UNDER = 10, NECK = 20, NECK_MAX = 75, JUMP = 60, THIN = 18, SEED = 95, WIDE = 300, TORSO = 155, DROP = 45, CURVE = 35;
export const EDGE = 5;
// 한 줄의 불투명 구간 [왼쪽, 오른쪽 다음].
function runsOf(alpha, cols, y, solid = SOLID) {
  const out = []; let from = -1;
  for (let x = 0, i = y * cols; x <= cols; x++, i++) { const on = x < cols && alpha[i] >= solid; if (on && from < 0) from = x; else if (!on && from >= 0) { out.push([from, x]); from = -1; } }
  return out;
}
// value인 칸을 상하좌우(네모)로 n칸 넓힌다.
function spread(cells, value, n, cols, rows) {
  const side = new Uint8Array(cells.length), out = new Uint8Array(cells.length);
  for (let y = 0; y < rows; y++) for (let x = 0, at = y * cols, last = -1e9; x < cols + n; x++) { if (x < cols && cells[at + x] === value) last = x; if (x >= n && x - last <= n * 2) side[at + x - n] = 1; }
  for (let x = 0; x < cols; x++) for (let y = 0, last = -1e9; y < rows + n; y++) { if (y < rows && side[y * cols + x]) last = y; if (y >= n && y - last <= n * 2) out[(y - n) * cols + x] = 1; }
  return out;
}
/**
 * 덮는 옷(겉옷 또는 니트)의 생김새. 앞이 닫혔으면 open이 모두 null.
 * → {open: 줄마다 앞이 열린 자리 [왼쪽, 오른쪽 다음]|null, neck: {y, l, r}(목 자리 — 이 줄 위로는 l~r만), hem(몸통 밑단 줄), torso: [왼쪽, 오른쪽 다음](밑단의 몸통 폭)}. 몸통이 없는 그림이면 null.
 */
export function coverShape(alpha, cols, rows) {
  const k = cols / WORN.w, mid = WORN.mid * k, lines = Array.from({length: rows}, (_, y) => runsOf(alpha, cols, y));
  // 밑단: 가운데 둘레에 앞판이 있는 마지막 줄(지퍼 손잡이·끈처럼 가는 것은 세지 않는다)
  const body = y => lines[y].filter(([a, b]) => b - a > THIN * k && b > mid - 100 * k && a < mid + 100 * k); let hem = rows - 1; while (hem >= 0 && !body(hem).length) hem--; if (hem < 0) return null;
  let first = 0; while (!body(first).length && !lines[first].some(([a, b]) => b > mid - 100 * k && a < mid + 100 * k)) first++;
  // 열린 앞자리: 목에서 시작해 앞 줄의 틈과 이어지는 틈을 따라 내려간다. 팔 사이 틈은 가운데와 이어지지 않아 들지 않는다.
  const open = Array(rows).fill(null); let was = null, seed = null;
  for (let y = first; y <= hem; y++) {
    const r = lines[y], gaps = r.slice(1).map(([a], i) => [r[i][1], a]), meets = ([a, b]) => was ? a < was[1] && b > was[0] : Math.abs((a + b) / 2 - mid) <= SEED * k || (a < mid && b > mid && b - a < WIDE * k), got = gaps.filter(meets);
    // 틈이 없는 줄: 앞판이 한쪽만 남았으면 앞 줄 그대로, 단추로 여민 줄이면 닫힘(아래에서 다시 열릴 수 있다)
    if (!got.length) { if (was && !r.some(([a, b]) => a <= was[0] + 1 && b >= was[1] - 1)) open[y] = was; else was = null; continue; }
    let l = Math.min(...got.map(g => g[0])), e = Math.max(...got.map(g => g[1]));
    if (was) { if (was[0] - l > JUMP * k) l = was[0]; if (e - was[1] > JUMP * k) e = was[1]; } // 한쪽 앞판이 먼저 끝나면 그쪽은 앞 줄 그대로
    open[y] = was = [l, e]; seed ||= {y, l, r: e};
  }
  // 목 자리: 맨 위 틈의 양 끝에서 조금 바깥까지(깃 위로 나온 셔츠 깃·터틀넥). 앞이 닫힌 옷은 목 너비만.
  const top = seed && seed.y - first < 200 * k ? seed : {y: first, l: mid - NECK_MAX * k, r: mid + NECK_MAX * k};
  const neck = {y: top.y, l: Math.max(mid - NECK_MAX * k, top.l - NECK * k), r: Math.min(mid + NECK_MAX * k, top.r + NECK * k)};
  // 몸통 폭: 밑단 조금 위에서. 소매와 붙어 있는 줄이면 몸통이 가질 수 있는 폭까지만.
  const at = body(Math.max(first, Math.round(hem - 50 * k))), torso = at.length ? [Math.max(mid - TORSO * k, at[0][0]), Math.min(mid + TORSO * k, at.at(-1)[1])] : [mid - 100 * k, mid + 100 * k];
  return {open, neck, hem, torso, first, arms: armsOf(lines, first, hem, torso, k, mid)};
}
// 겉옷이 팔을 실제로 덮나(한쪽씩): '겉옷이 있음'이 아니라 '덮는 자리'로 가린다(조끼 + 긴팔 상의, 요청 4885번).
// 팔 자리(가운데에서 SLEEVE칸 바깥)에 닿는 줄이 없으면 소매 없음 → 위부터 열림, 소매가 SHORT칸 안에서 끝나면 반소매 → 소매 끝 아래부터 열림, 그 밖(긴 소매)은 null(지금처럼 가림).
// → {l, r}: {from(이 줄부터), edge: 줄마다 겉옷 바깥 끝(이보다 바깥이 열림)} 또는 null.
const SLEEVE = 180, SHORT = 300, STRAP = 30;
// 가는 선(THIN칸까지 — 소매를 지운 그림에 남은 테두리·잔선)은 소매로 세지 않는다.
function armsOf(all, first, hem, torso, k, mid) {
  const out = {}, lines = all.map(r => r.filter(([a, b]) => b - a > THIN * k));
  for (const side of ['l', 'r']) {
    const left = side === 'l', far = (a, b) => (left ? a < mid - SLEEVE * k : b > mid + SLEEVE * k), outer = y => { const r = lines[y].filter(([a, b]) => (left ? a < mid : b > mid)); return r.length ? (left ? r[0][0] : r.at(-1)[1]) : null; };
    let last = -1; for (let y = first; y < lines.length; y++) if (lines[y].some(([a, b]) => far(a, b))) last = y;
    if (last >= 0 && last - first >= SHORT * k) { out[side] = null; continue; }
    const from = last < 0 ? 0 : last + 1, near = left ? torso[0] : torso[1], edge = new Float32Array(lines.length), tops = [];
    for (let y = first; y < Math.min(hem, first + STRAP * k); y++) { const e = outer(y); if (e !== null) tops.push(e); }
    const strap = tops.length ? (left ? Math.min(...tops) : Math.max(...tops)) : near;
    for (let y = 0; y < lines.length; y++) edge[y] = y < first ? strap : y > hem ? near : outer(y) ?? near;
    out[side] = {from, edge};
  }
  return out;
}
// 덮는 옷의 목이 안의 깃을 어디까지 내보이나(그림 모양으로만, 요청 4885번): {wrap: 목 앞의 윗줄} 목을 감쌈(터틀넥·끝까지 올린 집업 — 안의 옷은 목 위에 안 보임) |
// {l, r, ly, ry} 깃이 있음(겉옷·셔츠·깃 선 집업 — 안의 깃은 좌우 깃의 윗끝보다 아래, 그 사이에서만) | null 라운드·브이넥처럼 깃이 없음(셔츠 깃이 목선 위로 그대로 섬).
// ROOT = 기준 몸에서 목이 어깨로 넓어지는 줄. 깃 윗끝은 목 옆(가운데에서 COLLAR칸 안)의 가장 높은 줄. 깃이 있는 종류(collared: 겉옷·셔츠)는 깃이 얼마나 낮든 그 윗끝이 경계다. 그 밖(니트·티셔츠·깃 없는 겉옷)은 윗끝이 ROOT 위이고 양쪽 모두 그 옷의 어깨(가운데에서 SHOULDERS칸)보다 STAND칸 넘게 서 있어야 깃으로 본다. 감쌈 = 목 앞(WRAP칸 안)의 여덟 할이 ROOT에서 LOW칸 안까지 올라와 덮임.
const ROOT = 335, COLLAR = [35, 85], WRAP = 40, LOW = 18, STAND = 15, SHOULDERS = 120;
export function neckOf(alpha, cols, rows, collared = false) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, high = x => { for (let y = 0; y < rows; y++) if (alpha[y * cols + x] >= SOLID) return y; return rows; };
  const peak = side => { let best = null; for (let d = COLLAR[0] * k; d <= COLLAR[1] * k; d++) { const x = Math.floor(mid + side * d), y = high(x); if (!best || y < best.y) best = {x, y}; } return best; }, l = peak(-1), r = peak(1), top = Math.min(l.y, r.y);
  if (top >= rows || (!collared && (top > ROOT * ky || high(Math.floor(mid - SHOULDERS * k)) - l.y < STAND * ky || high(Math.floor(mid + SHOULDERS * k)) - r.y < STAND * ky))) return null;
  const front = []; for (let x = Math.ceil(mid - WRAP * k); x < mid + WRAP * k; x++) front.push(high(x)); if (front.filter(y => y <= (ROOT + LOW) * ky).length >= front.length * .8) return {wrap: front.sort((a, b) => a - b)[front.length >> 1]};
  return {l: l.x, r: r.x + 1, ly: l.y, ry: r.y};
}
// 어깨가 몸보다 지나치게 높은 윗옷(깃 없이 목 옆부터 부푼 겉옷 — 앱은 옷 위 끝을 목 자리로 믿고 놓으므로 어깨가 턱 옆까지 솟는다)을 몸의 어깨선에 맞춰 내리는 법.
// 견주는 자리: 가운데에서 SPAN칸(머리·깃보다 바깥, 어깨 끝보다 안)의 세로줄마다 '몸 어깨선 − 옷 윗선'. 그중 낮은 쪽(열에 하나)이 좌우 모두 HIGH칸을 넘을 때만 — 깃·모자는 목 가까이만 높아 들지 않는다.
// 한 칸은 몸 키로 보아 0.12cm쯤: 남기는 여유 EASE = 2.5cm(두꺼운 옷과 안에 받친 옷의 두께), HIGH = 3.7cm(이 아래는 그 옷의 두께로 보고 그대로).
// 어깨 윗선(from)보다 위(깃·모자)는 모양 그대로 by칸 내리고, 거기서 SOFT칸 동안(가슴까지) 덜 내려 아래(소매 끝·밑단·주머니)는 그대로다. MOST = 가장 눌리는 줄도 원래 높이의 0.65배보다 납작해지지 않는 끝.
// → {by, from, to} 또는 null(그대로).
const SPAN = [95, 165], EASE = 20, HIGH = 30, SOFT = 240, MOST = 55, FULL = .6;
export function shoulderDrop(alpha, body, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, over = []; let from = rows;
  // 몸 어깨선: 목이 어깨로 넓어지는 줄(ROOT) 둘레에서 시작하는 덩이의 윗줄. 머리는 그보다 위에서 시작해 들지 않는다.
  const shoulder = x => { for (let y = Math.floor((ROOT - 35) * ky); y < (ROOT + 125) * ky; y++) if (body[y * cols + x] >= SOLID && body[(y - 1) * cols + x] < SOLID) return y; return -1; };
  for (const side of [-1, 1]) {
    const rise = []; let n = 0;
    for (let d = Math.ceil(SPAN[0] * k); d < SPAN[1] * k; d++, n++) { const x = Math.floor(mid + side * d), b = shoulder(x); if (b < 0) continue; let y = 0; while (y < rows && alpha[y * cols + x] < SOLID) y++; if (y >= rows) continue; rise.push((b - y) / ky); from = Math.min(from, y); }
    if (!n || rise.length < n * FULL) return null; over.push(rise.sort((a, b) => a - b)[Math.floor(rise.length / 10)]);
  }
  const high = Math.min(...over); return high > HIGH ? {by: Math.min(MOST, high - EASE), from: from / ky, to: from / ky + SOFT} : null;
}
// 내린 그림의 줄 y(1000 × 1500 칸)에 올 원래 줄. 위에서 아래로 늘 늘어나므로(접히지 않음) 반씩 좁혀 찾는다.
export function dropFrom(drop, y) {
  if (y >= drop.to) return y; if (y <= drop.from + drop.by) return y - drop.by;
  let a = y - drop.by, b = y; for (let i = 0; i < 16; i++) { const m = (a + b) / 2, u = Math.max(0, (m - drop.from) / (drop.to - drop.from)); if (m + drop.by * (1 - u * u * (3 - 2 * u)) < y) a = m; else b = m; } return (a + b) / 2;
}
// 겉옷에 깃이 있나: ① 그림에 양쪽 깃이 서 있으면 있음 ② 아니면 이름(neck = note-wardrobe-model.mjs outerNeckOf의 'collar'·'bare'. 'hood'는 모자가 목 뿌리 ROOT 위까지 올라왔을 때 깃처럼 — 모자가 목을 둘러 셔츠 깃 뒤쪽을 가린다) ③ 이름도 모르면 소매로 — 소매 없는 겉옷(조끼)은 없음, 소매 있는 겉옷은 있음(자켓·코트·점퍼는 거의 모두 깃이 있다).
export function outerCollar(alpha, cols, rows, neck = '') {
  if (neckOf(alpha, cols, rows)) return true; if (neck === 'collar' || neck === 'bare') return neck === 'collar';
  if (neck === 'hood') { const n = neckOf(alpha, cols, rows, true); if (n && (n.wrap ?? Math.min(n.ly, n.ry)) <= ROOT * rows / WORN.h) return true; }
  const arms = coverShape(alpha, cols, rows)?.arms; return !(arms?.l?.from === 0 && arms?.r?.from === 0);
}
/** 덮는 옷의 알파 → 안의 옷이 보여도 되는 자리(0~255, cols × rows). 가려 주는 옷 밑으로는 조금 파고들어 가장자리가 덮는 옷의 선 그대로 보인다. 몸통이 없는 그림이면 null(자르지 않음). collared = 깃이 있는 종류(겉옷·셔츠), inner = 안의 옷이 목을 감싸면 그 목 앞의 윗줄(겉옷 깃보다 높은 터틀넥은 자르지 않게). */
export function coverMask(alpha, cols, rows, {collared = false, inner = null} = {}) {
  const s = coverShape(alpha, cols, rows); if (!s) return null;
  const k = cols / WORN.w, ky = rows / WORN.h, out = new Uint8Array(cols * rows), low = new Int32Array(cols).fill(-1), high = new Int32Array(cols).fill(rows), solid = i => alpha[i] >= SOLID, [tl, tr] = [s.torso[0] - EDGE * k, s.torso[1] + EDGE * k];
  for (let y = 0; y <= s.hem; y++) for (let x = 0; x < cols; x++) if (solid(y * cols + x)) { low[x] = y; if (y < high[x]) high[x] = y; }
  const collar = neckOf(alpha, cols, rows, collared), mid = WORN.mid * k, aboveNeck = (c, x, y) => collar?.wrap !== undefined ? false : collar ? c > collar.l && c < collar.r && y >= Math.min(inner ?? rows, c < mid ? collar.ly : collar.ry) && y < high[x] : c > s.neck.l && c < s.neck.r && (y < s.neck.y || (y < high[x] && y < s.neck.y + DROP * k));
  // 1 = 보여도 되는 빈 곳, 2 = 안 되는 빈 곳, 0 = 덮는 옷
  const kind = new Uint8Array(cols * rows);
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
    if (solid(i)) continue; const c = x + .5, o = s.open[y];
    const front = o && c > o[0] && c < o[1] && !(collar?.wrap !== undefined && y <= (ROOT + LOW) * ky), above = aboveNeck(c, x, y), below = c > tl && c < tr && y > (low[x] < s.hem - CURVE * k ? s.hem : low[x]);
    const arm = (s.arms.l && y >= s.arms.l.from && c < s.arms.l.edge[y]) || (s.arms.r && y >= s.arms.r.from && c > s.arms.r.edge[y]);
    kind[i] = front || above || below || arm ? 1 : 2;
  }
  const deep = spread(kind, 2, Math.max(1, Math.round(UNDER * k)), cols, rows), keep = spread(kind, 1, Math.max(1, Math.round(EDGE * k)), cols, rows);
  for (let i = 0; i < out.length; i++) out[i] = kind[i] === 1 || (kind[i] === 0 && (keep[i] || !deep[i])) ? 255 : 0;
  return out;
}

// ---------- 몸 ----------
// 안의 옷을 자르면 그 자리로 맨팔·런닝이 가늘게 드러난다. 옷이 거의 다 덮은 팔·몸통·다리에서 옷 밖으로 남은 가장자리만 감춘다(0 = 감춤).
// 반팔 아래 팔·손·발처럼 정말 드러난 곳, 목과 열린 앞자리는 그대로. worn = 입은 옷들의 (자른 뒤) 알파. 감출 것이 없으면 null.
// 어깨: 옷 어깨선이 몸보다 조금 낮으면 몸의 윤곽선이 옷 위로 비어져 나온다 → 바로 아래가 옷이고 바로 위가 빈 몸의 윗면이 SLIVER칸까지면 감춘다(옷 맨 위에서 SHOULDER칸 안만 — 허리 맨살·발은 아님).
// SLIVER = 10: 몸 그림의 윤곽선 굵기가 4~5칸, 실제 윗옷에서 남은 두께가 가장 커도 6칸이고(200칸으로 재면 두 칸까지 걸친다), 목이 시작되는 자리는 11칸부터다. 목·민소매 어깨는 이보다 두꺼워 그대로 남는다.
const MOSTLY = .6, AHEAD = 40, MIDDLE = 90, THUMB = {wide: 8, long: 90}, SLIVER = 10, SHOULDER = 150;
export function bodyMask(body, worn, cols, rows, tops = worn) {
  const k = cols / WORN.w, mid = WORN.mid * k, dress = new Uint8Array(cols * rows), hide = new Uint8Array(cols * rows), step = Math.round(AHEAD * rows / WORN.h); let any = false; const thumbs = [];
  for (const a of worn) for (let i = 0; i < a.length; i++) if (a[i] >= SOLID) dress[i] = 1;
  const lines = Array.from({length: rows}, (_, y) => runsOf(body, cols, y, 24).map(([a, b]) => { let n = 0; for (let x = a; x < b; x++) n += dress[y * cols + x]; return {a, b, full: n >= (b - a) * MOSTLY}; }));
  for (let y = 0; y < rows - step; y++) for (const {a, b, full} of lines[y]) {
    if (!full || !lines[y + step].some(r => r.full && r.a < b && r.b > a)) continue;
    for (let x = a; x < b; x++) { if (dress[y * cols + x]) continue; let e = x; while (e < b && !dress[y * cols + e]) e++; if (x > mid + MIDDLE * k || e < mid - MIDDLE * k) { hide.fill(1, y * cols + x, y * cols + e); any = true; } x = e; }
  }
  const slivers = shoulderSlivers(body, tops, cols, rows); if (!any && !slivers.length) return null;
  // 소매가 손까지 덮은 옷: 소매 옆으로 나온 손과 이어진 엄지는 잘리지 않게 위로 좁아질 때까지 그대로 둔다. 엄지보다 길게 이어지면 손이 아니라 팔이므로 감춘다.
  const bare = i => body[i] >= SOLID && !dress[i] && !hide[i], most = THUMB.long * rows / WORN.h; let below = [];
  for (let y = rows - step - 1; y >= 0; y--) {
    const now = [];
    for (let x = 0, at = y * cols; x < cols; x++) {
      if (!hide[at + x]) continue; let e = x, shown = false; while (e < cols && hide[at + e]) { shown ||= bare(at + cols + e); e++; }
      const chain = below.find(c => c.a < e && c.b > x && !c.cut) || (shown ? {cells: [], rows: 0} : null);
      if (chain && e - x >= THUMB.wide * k) { chain.cells.push([at + x, at + e]); if (++chain.rows > most) chain.cut = true; now.push(Object.assign(chain, {a: x, b: e})); if (!chain.kept) { chain.kept = true; thumbs.push(chain); } }
      x = e;
    }
    below = now;
  }
  for (const c of thumbs) if (!c.cut) for (const [a, b] of c.cells) hide.fill(0, a, b);
  for (const i of slivers) hide[i] = 1;
  const wide = spread(hide, 1, Math.max(1, Math.round(EDGE * k)), cols, rows); return hide.map((v, i) => (v || (wide[i] && (dress[i] || body[i] < 24)) ? 0 : 255));
}

// tops = 윗옷(티셔츠·셔츠·니트·겉옷)만 — 모자·가방·바지로 어깨 높이를 재지 않는다.
function shoulderSlivers(body, tops, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, out = [], first = x => { for (let y = 0; y < rows; y++) if (tops.some(a => a[y * cols + x] >= SOLID)) return y; return rows; };
  let top = rows; for (let x = Math.ceil(mid - SLEEVE * k); x < mid + SLEEVE * k; x++) top = Math.min(top, first(x));
  if (top >= rows) return out;
  const bare = Array.from({length: cols}, (_, x) => { const at = first(x); let y = at; while (y > 0 && body[(y - 1) * cols + x] >= 24) y--; return {y, at, thick: at - y > SLIVER * ky}; }), beside = Math.round(SLIVER * k);
  // 목·민소매 팔처럼 두껍게 드러난 줄의 바로 옆은 그 살의 끝이라 남긴다
  bare.forEach(({y, at, thick}, x) => { if (thick || at >= top + SHOULDER * ky || bare.slice(Math.max(0, x - beside), x + beside + 1).some(b => b.thick)) return; for (let i = y; i < at; i++) out.push(i * cols + x); });
  return out;
}

// ---------- 맨 위로 다시 올리는 몸(얼굴·손) ----------
// 입은 그림은 따로 그려져 깃·모자·소매 끝이 얼굴이나 손가락을 덮기도 한다 → 기준 몸에서 얼굴(턱 위)과 손(손목 아래)만 골라 옷 위에 한 번 더 그린다(요청 4885번 이음새 ①·③).
// 턱: chinOf. 손: handsIn — 다리에 붙은 손은 찾지 않는다(못 찾으면 그쪽 손은 그대로).
// body = 기준 몸 알파 → 0/255(cols × rows) 또는 null(못 찾음).
const HEAD = 320, TIP = 40, CHIN = .15, SKULL = 150, NARROW = .8, BROAD = 1.15, SLOPE = .25, NAPE = 60, ARM = 120, ARM_FREE = 40, HAND = 110;
// 턱 줄(이 줄 위까지가 얼굴): 머리 맨 위 top에서 HEAD칸 안의 폭만 본다. 머리·어깨를 가를 수 없으면 top(얼굴을 두지 않음).
// 목은 '위(머리)도 아래(어깨)도 자기보다 넓은' 가장 깊은 골이다 — 어깨가 한 줄에 넓어지든 조금씩 넓어지든 같고, 어깨 윗줄을 머리로 세지 않는다.
function chinOf(wide, top, rows, ky) {
  const end = Math.min(rows, Math.round(top + HEAD * ky)), tip = Math.round(top + TIP * ky), below = new Float32Array(end + 1); for (let y = end - 1; y >= top; y--) below[y] = Math.max(below[y + 1], wide(y));
  let neck = -1, deep = 0; for (let y = top, above = 0; y < end; y++) { const w = wide(y); above = Math.max(above, w); const d = Math.min(above, below[y]) - w; if (y > tip && w > 0 && w <= above * NARROW && d > deep) { deep = d; neck = y; } }
  if (neck >= 0) { // 머리가 가장 넓은 줄 아래로 목 폭 가까이 좁아진 첫 줄
    let crown = top; for (let y = top; y < neck; y++) if (wide(y) > wide(crown)) crown = y;
    let chin = crown; while (chin < neck && wide(chin) > wide(neck) + (wide(crown) - wide(neck)) * CHIN) chin++; return chin;
  }
  // 머리카락이 목을 가린 몸(골이 없음): 머리 폭(위 SKULL칸)에서 어깨 폭 쪽으로 넓어지기 시작한 줄이 어깨, 턱은 거기서 목 길이(NAPE)만큼 위.
  const skull = Math.min(end, Math.round(top + SKULL * ky)); let head = 0; for (let y = top; y < skull; y++) head = Math.max(head, wide(y));
  if (below[top] < head * BROAD) return top;
  let shoulder = skull; while (shoulder < end && wide(shoulder) <= head + (below[top] - head) * SLOPE) shoulder++;
  return Math.max(top, Math.round(shoulder - NAPE * ky));
}
// 머리의 자리(기본 소품을 그릴 때 쓴다, wardrobe-prop-art.mjs). 1000 × 1500 칸: {top 머리카락 맨 위, jaw 턱이 목으로 좁아진 줄, eye 눈 줄, mid 얼굴 가운데, half(y) 그 줄에서 가운데부터 더 먼 끝까지}.
// 눈은 그림을 읽지 않고 머리 길이의 비율로 정한다. 머리를 못 가르거나 길이가 사람 머리로 보기 어려우면 보통 몸의 값.
const HEADS = [120, 330], EYE = .6, USUAL = {top: 105, jaw: 297, mid: 500, wide: 82};
// 턱: 머리에서 내려오며 처음 만나는 잘록한 곳(다시 넓어지기 직전)을 목으로 본다. 더 아래의 좁은 줄(목둘레가 투명하게 뚫린 몸 그림 등)에 끌려가지 않는다. 잘록한 곳이 없으면(머리카락이 목을 가림) null → chinOf.
function jawOf(wide, top, rows, ky) {
  let crown = top; for (let y = top; y < Math.min(rows, top + SKULL * ky); y++) if (wide(y) > wide(crown)) crown = y;
  let neck = crown, y = crown; const end = Math.min(rows, top + HEAD * ky); for (; y < end && wide(y) <= wide(neck) * 1.1; y++) if (wide(y) < wide(neck)) neck = y;
  if (y >= end || !wide(neck) || wide(neck) > wide(crown) * NARROW) return null;
  let jaw = crown; while (jaw < neck && wide(jaw) > wide(neck) + (wide(crown) - wide(neck)) * CHIN) jaw++; return jaw;
}
export function headMarks(body, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, lines = linesOf(body, cols, rows), center = y => lines[y]?.find(([a, b]) => a <= mid + 30 * k && b >= mid - 30 * k), wide = y => { const r = center(y); return r ? r[1] - r[0] : 0; };
  let top = 0; while (top < rows && !center(top)) top++; const jaw = top < rows ? jawOf(wide, top, rows, ky) ?? chinOf(wide, top, rows, ky) : top, tall = (jaw - top) / ky;
  if (tall < HEADS[0] || tall > HEADS[1]) { const {top: t, jaw: j, mid: m, wide: w} = USUAL; return {top: t, jaw: j, mid: m, eye: t + (j - t) * EYE, half: y => w * Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (y - t) / 70) ** 2.4))}; }
  const eye = top + (jaw - top) * EYE, near = []; for (let y = Math.round(eye - 10 * ky); y <= eye + 10 * ky; y++) { const r = center(y); if (r) near.push((r[0] + r[1]) / 2 / k); }
  const at = near.sort((a, b) => a - b)[near.length >> 1] ?? WORN.mid;
  return {top: top / ky, jaw: jaw / ky, eye: eye / ky, mid: at, half: y => { const r = center(Math.max(0, Math.min(rows - 1, Math.floor(y * ky)))); return r ? Math.max(at - r[0] / k, r[1] / k - at) : 0; }};
}
// 손: 팔 줄기(가운데에서 ARM칸 넘게 바깥이고 몸통 쪽으로 ARM_FREE칸 넘게 떨어진 맨 바깥 덩이)의 끝에서 위로 HAND칸. 바로 아래 줄에 그 자리가 비어야 손끝이다. → {l, r}: {tip(손끝 줄), lines: [[줄, 왼쪽, 오른쪽 다음], …] 아래부터 위로} 또는 null(못 찾음).
const linesOf = (body, cols, rows) => Array.from({length: rows}, (_, y) => runsOf(body, cols, y, 24));
function handsIn(lines, cols, rows, from) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, out = {l: null, r: null};
  for (const side of ['l', 'r']) {
    const left = side === 'l', arm = y => { const r = lines[y], x = left ? r[0] : r.at(-1); if (!x || r.length < 2) return null; return (left ? x[1] < mid - ARM_FREE * k && (x[0] + x[1]) / 2 < mid - ARM * k : x[0] > mid + ARM_FREE * k && (x[0] + x[1]) / 2 > mid + ARM * k) ? x : null; };
    let tip = -1; for (let y = rows - 1; y > from; y--) if (arm(y)) { tip = y; break; }
    if (tip < 0) continue;
    const [a, b] = arm(tip), got = []; if (tip + 1 < rows && lines[tip + 1].some(([p, q]) => p < b && q > a)) continue;
    let run = [a, b]; for (let y = tip; y > tip - HAND * ky && y >= 0; y--) { const r = lines[y].find(([p, q]) => p < run[1] && q > run[0]); if (!r || (left ? r[1] >= mid - ARM_FREE * k : r[0] <= mid + ARM_FREE * k)) break; /* 몸통에 붙은 줄부터는 손이 아니다 */ run = r; got.push([y, r[0], r[1]]); }
    if (got.length) out[side] = {tip, lines: got};
  }
  return out;
}
// 소매 끝선(한쪽): 손목 조금 위(손끝에서 HAND + WRIST칸)부터 맨 바깥 세로줄에서 안쪽으로 가며 옷이 처음 끊기는 줄을 잰다. 소매 폭(SLEEVED칸)을 지나 끝이 STEP칸 넘게 뚝 내려가고 그 자리가 가운데까지 이어지면 거기부터는 몸판이고, 옷이 없거나 뚝 올라가면 소매 안쪽 끝이다.
// → {at: 손 자리 끝선의 가운데값(이 줄부터 소매 아님), ends: 세로줄 → 끝줄, last: 맨 아래 끝줄, body: 몸판이 시작하는 세로줄 또는 null, rim: 끝에서 몸판과 떨어져 있는 가장 안쪽 세로줄 또는 null} | null(소매가 손까지 안 옴, 또는 긴 코트처럼 소매와 몸판의 끝을 가를 수 없음).
const WRIST = 40, SLEEVED = 40, STEP = 20, PAST = 150;
function sleeveEnd(alpha, hand, left, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, top = Math.max(0, Math.round(hand.tip - (HAND + WRIST) * ky)), dir = left ? 1 : -1, solid = (x, y) => alpha[y * cols + x] >= SOLID;
  const low = x => { let y = top; while (y <= hand.tip && !solid(x, y)) y++; if (y > hand.tip) return -1; while (y < rows && solid(x, y)) y++; return y; };
  const joined = (x, y) => { while (left ? x < mid - ARM_FREE * k : x > mid + ARM_FREE * k) { if (!solid(x, y)) return false; x += dir; } return true; };
  const ends = new Map(); let was = -1, body = null, rim = null;
  for (let x = left ? 0 : cols - 1; left ? x < mid - ARM_FREE * k : x > mid + ARM_FREE * k; x += dir) {
    const y = low(x), wide = ends.size >= SLEEVED * k; if (y < 0) { if (ends.size) break; continue; }
    if (wide && y - was > STEP * ky && joined(x, y - 1)) { body = x; break; } if (wide && was - y > STEP * ky) break;
    ends.set(x, was = y); if (!joined(x, y - 1)) rim = x;
  }
  const a = Math.min(...hand.lines.map(l => l[1])), b = Math.max(...hand.lines.map(l => l[2])), under = [...ends].filter(([x]) => x >= a && x < b).map(([, y]) => y).sort((p, q) => p - q); if (!under.length) return null;
  const at = under[under.length >> 1]; if (at <= hand.tip - HAND * ky || at > hand.tip + PAST * ky) return null;
  return {at, ends, last: Math.max(...ends.values()), body, rim};
}
const joinedOf = (list, size) => { if (list.length === 1) return list[0]; const out = new Uint8Array(size); for (const a of list) for (let i = 0; i < size; i++) if (a[i] > out[i]) out[i] = a[i]; return out; };
// 손은 소매 끝선(sleeveEnd) 아래만 올린다 — 소매 끝단이 온전히 보이고 손이 그 밑에서 나온다(2026-12-23 사용자 요청). tops = 윗옷들의 (자른 뒤) 알파, rest = 그 밖의 옷(바지 등). 끝선에 닿은 칸은 다른 옷이 손을 덮은 자리만 올린다(소매 선을 덧칠하지 않게).
export function frontMask(body, cols, rows, tops = [], rest = []) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, out = new Uint8Array(cols * rows), lines = linesOf(body, cols, rows), center = y => lines[y].find(([a, b]) => a <= mid + 30 * k && b >= mid - 30 * k), wide = y => { const r = center(y); return r ? r[1] - r[0] : 0; };
  let top = 0; while (top < rows && !center(top)) top++; if (top >= rows) return null;
  const chin = chinOf(wide, top, rows, ky);
  for (let y = top; y < chin; y++) { const r = center(y); if (r) out.fill(255, y * cols + r[0], y * cols + r[1]); }
  let any = chin > top; const hands = handsIn(lines, cols, rows, chin), dress = tops.length ? joinedOf(tops, cols * rows) : null;
  for (const side of ['l', 'r']) {
    const hand = hands[side]; if (!hand) continue;
    const end = dress && sleeveEnd(dress, hand, side === 'l', cols, rows), from = x => Math.min(end.at + STEP * ky, Math.max(end.at - STEP * ky, end.ends.get(x) ?? end.at));
    for (const [y, a, b] of hand.lines) for (let x = a; x < b; x++) { const i = y * cols + x; if (end && (y < from(x) || (y < from(x) + 1 && !rest.some(r => r[i] >= SOLID)))) continue; out[i] = 255; any = true; }
  }
  return any ? out : null;
}
// 소매가 손가락까지 덮는 윗옷의 소매만 줄이는 법(한쪽씩): 손이 SHOWN칸(7cm쯤 — 손가락이 보이는 만큼)은 나오게 끝을 올린다. 그만큼 나와 있으면 그대로.
// 끝단(끝에서 CUFF칸)은 모양 그대로 by칸 올라가고, 그 위 SLACK칸 동안 덜 올라가 어깨·윗팔은 그대로다. UP = 가장 눌리는 줄도 원래 높이의 0.57배보다 납작해지지 않는 끝.
// inner = 줄마다 소매와 몸판의 경계 세로줄: 사이가 뜬 줄은 그 틈의 가운데, 붙은 줄은 가까운 틈(소매 안쪽 선은 몸판의 옆선으로 남긴다), 틈이 없으면 손 안쪽 끝(소매는 손을 덮고 있으므로).
// body = 소매 끝보다 아래까지 내려간 몸판이 시작하는 세로줄(긴 코트) 또는 null: 여기부터 inner까지는 소매가 몸판 위에 겹쳐 있던 자리라, 올라간 끝단 밑을 비우지 않고 몸판을 이어 그린다(trimUnder).
// → {l, r}: {by, from, to, last(원래 소매의 맨 아래 줄), inner, body} 또는 null. by·from·to는 1000 × 1500 칸.
export const SLACK = 300;
const SHOWN = 60, CUFF = 60, UP = 150, OVERLAP = 20;
export function sleeveTrim(alpha, body, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, hands = handsIn(linesOf(body, cols, rows), cols, rows, Math.round(ROOT * ky)), out = {l: null, r: null};
  for (const side of ['l', 'r']) {
    const hand = hands[side], left = side === 'l', end = hand && sleeveEnd(alpha, hand, left, cols, rows); if (!end) continue;
    const by = Math.min(UP, SHOWN - (hand.tip + 1 - end.at) / ky); if (by <= 0) continue;
    const to = end.at / ky - by - CUFF, from = to - SLACK, first = Math.max(0, Math.floor(from * ky)), inner = new Float32Array(rows).fill(-1);
    for (let y = first; y < Math.min(rows, end.last); y++) {
      const r = runsOf(alpha, cols, y), i = left ? 0 : r.length - 1, run = r[i], next = r[left ? 1 : i - 1]; /* 맞은편 소매는 이웃이 아니다 */ const near = next && (left ? next[0] < mid : next[1] > mid); if (!run || (left ? run[1] >= mid - ARM_FREE * k : run[0] <= mid + ARM_FREE * k)) continue;
      inner[y] = near ? (left ? run[1] + next[0] : run[0] + next[1]) / 2 : left ? run[1] + 1 : run[0] - 1;
    }
    const known = [...inner.keys()].filter(y => inner[y] >= 0), over = end.body === null ? 0 : OVERLAP * k, rim = left ? Math.max(end.body ?? 0, ...hand.lines.map(l => l[2])) + over : Math.min((end.body ?? cols) + 1, ...hand.lines.map(l => l[1])) - over;
    const fill = new Float32Array(rows); let n = 0; for (let y = 0; y < rows; y++) { if (inner[y] >= 0) continue; while (n + 1 < known.length && Math.abs(known[n + 1] - y) <= Math.abs(known[n] - y)) n++; fill[y] = known.length ? inner[known[n]] + (left ? -2 : 2) : rim; }
    for (let y = 0; y < rows; y++) if (inner[y] < 0) inner[y] = fill[y];
    out[side] = {by, from, to, last: end.last / ky, inner, body: end.body === null ? null : end.body + (left ? 0 : 1)};
  }
  return out.l || out.r ? out : null;
}
// 줄인 그림의 줄 y(1000 × 1500 칸)에 올 원래 줄.
export function trimFrom(trim, y) { const u = Math.min(1, Math.max(0, (y - trim.from) / (trim.to - trim.from))); return y + trim.by * u * u * (3 - 2 * u); }
// 올라간 끝단 밑의 몸판: 그 아래 몸판을 끌어올려 채우고 SLACK칸 동안 제자리로 돌아간다.
export function trimUnder(trim, y) { const u = Math.min(1, Math.max(0, (y - trim.last + trim.by) / SLACK)); return y + trim.by * (1 - u * u * (3 - 2 * u)); }
// 덮는 옷의 소매 끝선 아래로 나온 안쪽 소매를 자를 자리(손 자리 세로줄만): mask(coverMask)에 바로 0을 적는다.
export function sleeveUnder(mask, cover, body, cols, rows) {
  const k = cols / WORN.w, hands = handsIn(linesOf(body, cols, rows), cols, rows, Math.round(ROOT * rows / WORN.h));
  for (const side of ['l', 'r']) {
    const hand = hands[side], left = side === 'l', end = hand && sleeveEnd(cover, hand, left, cols, rows); if (!end) continue;
    const a = left ? 0 : Math.min((end.rim ?? cols) - OVERLAP * k, ...hand.lines.map(l => l[1])), b = left ? Math.max((end.rim ?? 0) + OVERLAP * k, ...hand.lines.map(l => l[2])) : cols, low = Math.min(rows, hand.tip + PAST * rows / WORN.h);
    for (let x = Math.max(0, Math.floor(a)); x < b; x++) for (let y = end.ends.get(x) ?? end.at; y < low; y++) mask[y * cols + x] = 0;
  }
  return mask;
}
// 그중 옷이 실제로 덮은 자리가 있을 때만 다시 올린다(덮은 게 없으면 null — 그릴 것 없음). worn = 입은 옷들의 (자른 뒤) 알파.
export function frontOver(front, worn) { if (!front) return null; for (const a of worn) for (let i = 0; i < a.length; i++) if (front[i] && a[i] >= SOLID) return front; return null; }

// ---------- 바지 밑단 ----------
// 바지는 신발 위에 그리고 밑단은 그림 그대로 둔다 — 신발이 얼마나 보이는지는 바지 그림의 밑단이 정한다(2026-12-27 사용자 결정).
// 전에는 세로줄마다 신발 위 끝에서 조금 아래로 바지를 잘랐는데, 신발의 윗선(평평하게 잘린 목·둥근 앞코)이 그대로 바지에 파여 신발이 네모·반원으로 바지 위에 올라온 것처럼 보였다.
// 자르는 것은 몸의 발바닥(맨 아래 줄)보다 내려간 밑단뿐. pants·body = 알파 → 바지를 남길 자리 0/255 또는 null(자를 것 없음).
const SOLE = 4;
export function hemMask(pants, body, cols, rows) {
  let sole = -1; for (let i = body.length - 1; i >= 0; i--) if (body[i] >= SOLID) { sole = Math.floor(i / cols); break; } if (sole < 0) return null;
  const from = Math.ceil(sole + SOLE * rows / WORN.h) * cols; let any = false; for (let i = from; i < pants.length && !any; i++) any = pants[i] > 0;
  return any ? new Uint8Array(cols * rows).fill(255, 0, from) : null;
}

// ---------- 밑단과 신발이 만나는 자리 ----------
// 밑단이 신발을 덮는 코디만(2026-12-27 사용자 요청, 설계 3-3 '밑단과 신발'): 앞 밑단은 신발 등 위에서 가운데가 조금 들리고, 그 틈으로 바짓단 안쪽(뒤판)이 보이고, 신발 위에 그늘이 지고, 비스듬히 그려진 신발의 안쪽 뒤축 조각은 뺀다.
// 길이는 1000 × 1500 칸. UP·DOWN = 앞 밑단 가운데가 들리고 양 끝이 내려오는 만큼, ZONE = 밑단 위로 이만큼에 걸쳐 늘임, HIDE = 신발 윗선이 앞 밑단 밑으로 이만큼은 숨어야 함, FLAT = 신발 맨 위에서 이만큼 안의 윗선은 '잘린 윗선'으로 봄.
export const HEM = Object.freeze({up: 13, down: 3, zone: 130, drop: 7, dark: .42, shade: 20, strength: .6, round: 30, lift: 34, side: .45});
const HIDE = 5, FLAT = 12, CALF = 25, RISE = 12, LEAST = 17, SHAFT = 30, BESIDE = 12;
// 세로줄 x에서 알파의 맨 아래(way 1)·맨 위(way -1) 끝(칸, 소수까지 — 가장자리의 옅은 칸으로 잰다). 없으면 -1.
function brink(alpha, x, cols, rows, way) {
  let y = way > 0 ? rows - 1 : 0; while (y >= 0 && y < rows && alpha[y * cols + x] < SOLID) y -= way; if (y < 0 || y >= rows) return -1;
  const a = alpha[y * cols + x], n = y + way, b = n >= 0 && n < rows ? alpha[n * cols + x] : 0; return y + .5 + way * (a - SOLID) / Math.max(1, a - b);
}
// 비스듬히 그려진 신발의 안쪽 뒤축 조각(한 짝씩): 신발 가운데에서 안쪽으로 가며 바닥선이 RISE칸 넘게 뜨는 곳부터 끝까지 LEAST칸 이상이면 그 앞에서 자른다. 정면 신발은 null.
// → {l, r}: {at(이 세로줄보다 안쪽을 지움), sole(바닥 줄)} 또는 null.
export function heelCut(shoes, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = Math.round(WORN.mid * k), out = {l: null, r: null};
  for (const side of ['l', 'r']) {
    const left = side === 'l', line = []; for (let x = left ? 0 : cols - 1; left ? x < mid : x >= mid; x += left ? 1 : -1) { const y = brink(shoes, x, cols, rows, 1); if (y >= 0) line.push({x, y: y / ky}); }
    if (!line.length) continue; const sole = Math.max(...line.map(p => p.y)), cut = line.findIndex((p, i) => i >= line.length >> 1 && sole - p.y > RISE);
    if (cut < 1 || (line.length - cut) / k < LEAST) continue;
    out[side] = {at: (left ? line[cut].x : line[cut].x + 1) / k + (left ? -2 : 2), sole};
  }
  return out;
}
// 바닥선은 평평해도 뒤축이 바짓단 안쪽 옆으로 밑단보다 높이 나온 신발(한 짝): 바짓단 끝에서 앞 밑창의 안쪽 끝까지 둥근 선을 긋고 그 위를 지운다.
// → {dir(안쪽 방향), x0·y0(바짓단 끝), x1·y1(앞 밑창 끝)} 또는 null(밑단 위로 나온 것이 없음). besideTop = 그 세로줄에서 신발이 시작할 수 있는 줄.
const WELT = 24, TUCKED = 30;
function besideOf(shoes, {left, edge, hem}, cols, rows, a, b) {
  const k = cols / WORN.w, ky = rows / WORN.h, solid = (x, y) => shoes[y * cols + x] >= SOLID, out = x => (left ? (x + .5) / k > edge : (x + .5) / k < edge); let sole = -1, pokes = false, x1 = edge;
  for (let y = 0; y < rows; y++) for (let x = a; x < b; x++) if (solid(x, y)) { sole = (y + 1) / ky; if (out(x) && (y + .5) / ky < hem - 2) pokes = true; }
  if (!pokes) return null; const y1 = Math.max(hem, sole - WELT);
  for (let y = Math.floor(y1 * ky); y < rows; y++) for (let x = a; x < b; x++) if (solid(x, y)) x1 = left ? Math.max(x1, (x + 1) / k) : Math.min(x1, x / k);
  return {dir: left ? 1 : -1, x0: edge, y0: hem, x1, y1};
}
export function besideTop({dir, x0, y0, x1, y1}, x) { const d = (x - x0) * dir, wide = (x1 - x0) * dir; if (d <= 0) return d > -TUCKED ? y0 - 4 + d / 2 : 0; if (d >= wide) return 1e9; const u = d / wide, from = Math.min(y1, y0 + 8); return from + (y1 - from) * (u + 1 - Math.sqrt(1 - u * u)) / 2; }
// 신발을 그 다리 밑단의 가운데로(2026-12-28 사용자 요청): 입은 신발 그림은 발 간격이 저마다라 통 넓은 바지에서는 바깥 끝에 붙어 보인다 → 한 짝씩 좌우로만 옮긴다.
// 신발의 가운데 = 밑단 아래로 보이는 줄마다의 가운데를 고르게 더한 값(신발 목과 앞코를 함께 봄). APART = 두 신발이 가운데 선에서 이만큼은 떨어진다.
const APART = 3;
// 한 줄의 불투명 구간 [p, q]의 가운데를 옅은 가장자리 칸까지 읽어 소수로(한 칸 = 5칸이라 끝 칸만으로는 좌우가 어긋난다).
const middleOf = (alpha, y, p, q, cols) => { const at = x => (x >= 0 && x < cols ? alpha[y * cols + x] / 255 : 0); return (p + 1 - at(p) - at(p - 1) + q - 1 + at(q - 1) + at(q)) / 2; };
export function shoeMiddle(shoes, hem, cols, rows, a, b) {
  let sum = 0, n = 0, l = cols, r = -1; for (let y = Math.floor(hem * rows / WORN.h); y < rows; y++) { let p = -1, q = -1; for (let x = a; x < b; x++) if (shoes[y * cols + x] >= SOLID) { if (p < 0) p = x; q = x + 1; } if (p < 0) continue; sum += middleOf(shoes, y, p, q, cols); n++; l = Math.min(l, p); r = Math.max(r, q); }
  const k = cols / WORN.w; return n ? {at: sum / n / k, l: l / k, r: r / k} : null;
}
// 알파의 세로줄 a~b를 by칸(1000 × 1500 기준, 소수까지) 옆으로 옮긴다. 그 밖으로 나간 것은 버린다.
function slide(from, by, cols, rows, a, b) {
  const out = Uint8Array.from(from), d = by * cols / WORN.w, n = Math.floor(d), f = d - n, at = (y, x) => (x >= a && x < b ? from[y * cols + x] : 0);
  for (let y = 0; y < rows; y++) for (let x = a; x < b; x++) out[y * cols + x] = Math.round(at(y, x - n) * (1 - f) + at(y, x - n - 1) * f); return out;
}
export const hemShift = (up, t) => -up + (up + HEM.down) * Math.min(1, Math.abs(t)) ** 2;
// pants(자른 뒤)·shoes 알파 → {up(들림), legs: [{l, r, hem, edge: [[x, 밑단 줄], …], side(besideOf), by(신발을 옆으로 옮긴 만큼)}], heel, shoes(옮기고 뒤축을 뺀 알파)} — 모두 옮긴 자리 또는 null(그림 그대로).
// null인 때: 신발이나 두 가랑이가 없음(맨발·치마), 밑단이 신발 윗선을 못 덮음(짧은 바지), 신발 목이 바지통 바깥쪽 옆으로 나와 있음(바지보다 넓은 부츠). 두 다리가 모두 맞을 때만 하고 들림은 두 다리가 같다.
export function hemPlan(pants, shoes, cols, rows) {
  if (!pants || !shoes) return null;
  const k = cols / WORN.w, ky = rows / WORN.h, mid = Math.round(WORN.mid * k), heel = heelCut(shoes, cols, rows), legs = [], ends = (alpha, y, a, b) => { let l = -1, r = -1; for (let x = a; x < b; x++) if (alpha[y * cols + x] >= SOLID) { if (l < 0) l = x; r = x + 1; } return l < 0 ? null : [l, r]; };
  let kept = Uint8Array.from(shoes); for (const [cut, inside] of [[heel.l, x => x + .5 >= heel.l.at * k && x < mid], [heel.r, x => x + .5 < heel.r.at * k && x >= mid]]) if (cut) for (let x = 0; x < cols; x++) if (inside(x)) for (let y = 0; y < rows; y++) kept[y * cols + x] = 0;
  let up = HEM.up;
  for (const [a, b] of [[0, mid], [mid, cols]]) {
    let low = -1; const all = []; for (let x = a; x < b; x++) { const y = brink(pants, x, cols, rows, 1); all.push(y); if (y > low) low = y; } if (low < 0) return null;
    const calf = ends(pants, Math.max(0, Math.floor(low - CALF * ky)), a, b); if (!calf) return null; const [l, r] = calf, hem = low / ky;
    const edge = []; for (let x = l; x < r; x++) edge.push([(x + .5) / k, all[x - a] / ky]);
    const left = a === 0, tall = Math.max(0, Math.floor((hem - SHAFT) * ky)), c = (l + r) / 2, half = (r - l) / 2, middle = middleOf(pants, Math.max(0, Math.floor(low - CALF * ky)), l, r, cols);
    // 뒤축을 다듬으면 보이는 가운데가 조금 달라지므로 두 번 잰다
    let by = 0, side = null; const still = kept, foot = shoeMiddle(still, hem, cols, rows, a, b); if (!foot) return null;
    const trim = () => { side = besideOf(kept, {left, edge: (left ? r : l) / k, hem}, cols, rows, a, b); if (side) for (let y = 0; y < rows; y++) for (let x = a; x < b; x++) if ((y + .5) / ky < besideTop(side, (x + .5) / k)) kept[y * cols + x] = 0; };
    for (let i = 0; i < 2; i++) { by += middle / k - shoeMiddle(kept, hem, cols, rows, a, b).at; by = left ? Math.min(by, WORN.mid - APART - foot.r) : Math.max(by, WORN.mid + APART - foot.l); kept = slide(still, by, cols, rows, a, b); if (!i) trim(); }
    const over = ends(kept, tall, a, b); if (over && (left ? over[0] < l - BESIDE * k : over[1] > r + BESIDE * k)) return null;
    trim();
    const tops = []; for (let x = a; x < b; x++) { const y = brink(kept, x, cols, rows, -1); if (y >= 0) tops.push([x, y / ky]); } if (!tops.length) return null;
    const top = Math.min(...tops.map(p => p[1]));
    // 잘린 윗선이 있는 세로줄마다: 밑단 + 밀림 ≥ 윗선 + HIDE → 들림의 끝
    for (const [x, y] of tops) { if (y > top + FLAT) continue; if (x < l || x >= r) return null; const u = Math.min(1, Math.abs((x + .5 - c) / half)) ** 2, room = all[x - a] / ky - y - HIDE + HEM.down * u; if (room < -1) return null; if (u < 1) up = Math.min(up, Math.max(0, room) / (1 - u)); }
    const cut = heel[left ? 'l' : 'r']; if (cut) cut.at += by; legs.push({l: l / k, r: r / k, hem, edge, side, by});
  }
  if (legs[1].l <= legs[0].r) return null; // 두 가랑이가 붙은 그림(치마)
  return {up, legs, heel, shoes: kept};
}

// ---------- 신발 속 발 ----------
// 신발을 신으면 몸의 맨발은 신발 속이다. 신발 그림이 발보다 좁거나 위가 평평하게 잘려 있으면 발이 옆으로 삐져나온다 → 한쪽씩 몸의 발을 가린다.
// 발목 = 발에서 가장 넓은 줄(발바닥에서 FOOT칸 안) 위로 ANKLE칸 안의 가장 좁은 줄(발가락 끝의 좁은 줄은 발목이 아니다). 입구 = 신발이 발목 폭을 다 덮은 첫 줄(그 위로 솟은 혀·뒤축은 입구가 아니다).
// 입구부터 아래: 그 줄 신발의 왼쪽 끝~오른쪽 끝 안만 남긴다(발등이 파인 신발은 파인 자리로 발이 보인다). 발목과 입구 사이: 벌어지기 시작한 발등을 입구 폭까지만, 바짓단이 발목을 덮은 줄은 바지 폭까지만. 발목 위 다리는 그대로.
// body·shoes(없으면 null)·pants(자른 뒤, 없으면 null) = 알파 → 몸을 남길 자리 0/255 또는 null(신발 밖으로 나온 발이 없음). 손까지 닿지 않게 발바닥에서 LEG칸 안만 본다.
const FOOT = 60, ANKLE = 160, FIT = 10, LEG = 450;
// hems = 밑단이 신발을 덮는 코디의 좌우 밑단 줄(hemPlan): 뒤축을 빼거나 옆으로 옮긴 신발이 발목을 다 감싸지 못해 입구를 못 찾아도 밑단부터 아래는 신발 안에서만 발을 그린다.
export function footMask(body, shoes, cols, rows, pants = null, hems = null) {
  if (!shoes) return null; const k = cols / WORN.w, ky = rows / WORN.h, mid = Math.round(WORN.mid * k), out = new Uint8Array(cols * rows).fill(255); let any = false;
  const ends = (alpha, solid, y, a, b) => { let l = -1, r = -1; for (let x = a; x < b; x++) if (alpha[y * cols + x] >= solid) { if (l < 0) l = x; r = x + 1; } return l < 0 ? null : [l, r]; };
  for (const [a, b] of [[0, mid], [mid, cols]]) {
    let sole = rows - 1; while (sole >= 0 && !ends(body, SOLID, sole, a, b)) sole--; if (sole < 0) continue;
    const size = e => e[1] - e[0]; let ankle = sole, leg = ends(body, SOLID, sole, a, b);
    for (let y = sole; y > sole - FOOT * ky && y >= 0; y--) { const e = ends(body, SOLID, y, a, b); if (e && size(e) > size(leg)) { ankle = y; leg = e; } }
    for (let y = ankle; y > sole - ANKLE * ky && y >= 0; y--) { const e = ends(body, SOLID, y, a, b); if (e && size(e) < size(leg)) { ankle = y; leg = e; } }
    const from = Math.max(0, Math.round(sole - LEG * ky)); const wraps = e => e && e[0] <= leg[0] + FIT * k && e[1] >= leg[1] - FIT * k; let open = from, mouth = null; for (; open < rows; open++) { const e = ends(shoes, SOLID, open, a, b); if (wraps(e)) { mouth = e; break; } }
    const low = hems && Math.min(rows - 1, Math.floor(hems[a ? 1 : 0] * ky)); if (hems && (!mouth || open > low)) { open = ankle = low; mouth = ends(shoes, SOLID, open, a, b); }
    if (!mouth) continue;
    for (let y = Math.min(open, ankle); y < rows; y++) {
      const hem = y < open && pants && ends(pants, SOLID, y, a, b), under = wraps(hem), e = y >= open ? ends(shoes, SOLID, y, a, b) : under ? [Math.max(mouth[0], hem[0]), Math.min(mouth[1], hem[1])] : mouth, edge = y < open && !under ? 0 : EDGE * k; // 신발 선 안쪽으로 조금 더 가려, 신발의 옅은 가장자리로 살색이 비치지 않게
      for (let x = a; x < b; x++) { if (e && x >= e[0] + edge && x < e[1] - edge) continue; const i = y * cols + x; out[i] = 0; if (body[i] >= 24 && shoes[i] < SOLID) any = true; }
    }
  }
  return any ? out : null;
}

// ---------- 목 빈틈 ----------
// 깃이 몸의 목보다 넓게 파이면 목과 깃 사이로 배경이 보인다 → 옷 안쪽 색으로 메울 자리. 목 둘레(가운데 GAP_SIDE칸, 옷 위 끝에서 GAP_DOWN칸)의 빈칸 가운데
// 같은 줄 양옆과 바로 아래가 옷인 칸만(어깨 위 하늘은 들지 않음). body·worn = 기준 몸·입은 옷들의 (자른 뒤) 알파 → 0/255 또는 null.
const GAP_SIDE = 130, GAP_DOWN = 120;
export function neckGap(body, worn, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, a = Math.max(0, Math.floor(mid - GAP_SIDE * k)), b = Math.min(cols, Math.ceil(mid + GAP_SIDE * k)), dress = new Uint8Array(cols * rows);
  for (const w of worn) for (let i = 0; i < w.length; i++) if (w[i] >= SOLID) dress[i] = 1;
  let top = rows; for (let x = a; x < b; x++) for (let y = 0; y < top; y++) if (dress[y * cols + x]) { top = y; break; } if (top >= rows) return null;
  const out = new Uint8Array(cols * rows), empty = i => !dress[i] && body[i] < 24; let any = false;
  for (let y = top; y < Math.min(rows, top + GAP_DOWN * ky); y++) for (let x = a; x < b; x++) {
    const i = y * cols + x; if (!empty(i)) continue;
    let l = x; while (l >= a && !dress[y * cols + l]) l--; let r = x; while (r < b && !dress[y * cols + r]) r++; let d = y; while (d < rows && d < top + GAP_DOWN * ky && !dress[d * cols + x]) d++;
    if (l >= a && r < b && d < rows && dress[d * cols + x]) { out[i] = 255; any = true; }
  }
  return any ? out : null;
}

// ---------- 넣어 입기 ----------
// 이 코디에서 넣어 입을 셔츠: 하의와 셔츠 줄의 옷이 있을 때 그 옷 id(셔츠인지는 옷 종류 한 곳 — note-wardrobe-model.mjs topKindOf, 요청 4873번). 티셔츠는 넣어 입기 대상이 아니다.
// 셔츠보다 안쪽 옷(티셔츠)도 함께 들어간다. list = [{id, slot}]
export function tuckable(list) { return list.some(x => x.slot === 'bottom') && list.find(x => x.slot === 'shirt')?.id || null; }
// 넣은 옷은 하의보다 먼저(아래에) 그린다. rows = wornOrder 결과.
export {UPPER}; // 안 → 밖
export function tuckOrder(rows, id) { const n = rows.findIndex(x => x.id === id); if (n < 0) return rows; const slots = UPPER, most = slots.indexOf(rows[n].slot), inside = rows.filter(x => slots.includes(x.slot) && slots.indexOf(x.slot) <= most); return [...inside, ...rows.filter(x => !inside.includes(x))]; }
// 하의와 셔츠의 알파 → 넣은 모양. 허리 위 70칸(소매와 떨어진 줄부터) 동안 셔츠 몸통을 바지 허리 폭까지 부드럽게 줄이고, 허리 아래 몸통은 지운다. 소매는 그대로.
// → {from, waist, cut(이 아래 몸통 지움), sides: 줄마다 [몸통 왼쪽 끝, 오른쪽 끝] (소매와의 틈 가운데), l, r(허리에서 왼쪽·오른쪽 반폭을 줄일 비율)} — 모두 1000 × 1500 칸 값, sides만 잰 줄마다. 못 재면 null.
const PUFF = 70;
export function tuckPlan(shirt, bottom, cols, rows) {
  const k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k, hold = (a, b) => a < mid && b > mid, pants = y => runsOf(bottom, cols, y).find(([a, b]) => hold(a, b));
  let y0 = 0; while (y0 < rows && !pants(y0)) y0++; if (y0 >= rows) return null;
  const waistRow = Math.min(rows - 1, y0 + Math.round(8 * ky)), w = pants(waistRow) || pants(y0), torso = y => { const r = runsOf(shirt, cols, y), i = r.findIndex(([a, b]) => hold(a, b)); return i < 0 ? null : {run: r[i], left: r[i - 1]?.[1] ?? null, right: r[i + 1]?.[0] ?? null}; };
  const at = torso(waistRow) || torso(y0), most = [(w[0] - 25 * k), (w[1] + 25 * k)], apart = t => t && t.run[0] > most[0] - 15 * k && t.run[1] < most[1] + 15 * k, sides = Array(rows).fill(null);
  for (let y = 0; y < rows; y++) { const t = torso(y); if (y < y0 - PUFF * ky - 1) continue; sides[y] = (apart(t) ? [t.left === null ? t.run[0] - 12 * k : (t.left + t.run[0]) / 2, t.right === null ? t.run[1] + 12 * k : (t.right + t.run[1]) / 2] : most).map(v => v / k); }
  let start = y0; while (start > 0 && start > y0 - PUFF * ky && apart(torso(start - 1))) start--;
  const fit = apart(at), ratio = (edge, mine) => fit ? Math.min(1, Math.max(.75, (Math.abs(edge - mid) + k) / Math.max(1, Math.abs(mine - mid)))) : 1;
  return {from: start / ky, waist: y0 / ky, cut: y0 / ky + 35, sides, l: ratio(w[0], at?.run[0]), r: ratio(w[1], at?.run[1]), ends: [w[0] / k, w[1] / k]};
}
// 허리로 갈수록 줄어드는 정도(0~1). 그리기와 아래 칸 계산이 같이 쓴다.
export const tuckEase = (plan, y) => { const u = Math.min(1, Math.max(0, (y - plan.from) / Math.max(1, plan.waist - plan.from))); return u * u * (3 - 2 * u); };
// 넣은 셔츠의 칸(누른 자리·몸을 가린 자리를 알 때 쓴다): 허리로 갈수록 좁아지고, 허리 아래 몸통은 없다.
export function tuckAlpha(alpha, plan, cols, rows) {
  const out = Uint8Array.from(alpha), k = cols / WORN.w, ky = rows / WORN.h, mid = WORN.mid * k;
  for (let y = Math.max(0, Math.round(plan.from * ky)); y < rows; y++) {
    const [l, r] = plan.sides[y], t = tuckEase(plan, y / ky), gone = y / ky > plan.cut;
    for (let x = Math.max(0, Math.floor(l * k)); x < Math.min(cols, r * k); x++) { const c = x + .5 - mid, from = Math.floor(mid + c / (1 - (1 - (c < 0 ? plan.l : plan.r)) * t)); out[y * cols + x] = gone || from < l * k || from >= r * k ? 0 : alpha[y * cols + from]; }
  }
  return out;
}
// 바지 허리 안쪽(뒤 허리단)이 그려진 그림에서 앞 허리선 찾기: 세로로 훑은 밝기 열들 lines = [{x(칸), top(칸), lum: [맨 위부터 1칸마다 밝기 0~255]}].
// 뒤 허리단이 보이는 그림의 앞 허리선은 가운데가 처지고(DIP칸까지) 옆 끝에서 바지 윗선과 만난다(MEET칸까지). 허리단 아래 선은 옆 끝까지 허리단 폭만큼 떨어져 있어 여기 들지 않는다 → 앞 허리단이 맨 위인 바지는 null.
// 그런 곡선 가운데 어두운 선과 가장 잘 겹치는 것을 고르고, 열의 HOLD 넘게 선 위에 있어야 한다. 선은 둘레보다 어두운 정도로 재므로 짙은 바지·작은 사본도 같다.
// → {mid(가운데 칸), end(옆 끝 칸), points: [{x, y}](실제 선을 따라간 점, 윗선에 붙은 옆 끝은 곡선 그대로)} 또는 null(안쪽이 그려져 있지 않음 — 그림 그대로).
const DIP = [5, 24], MEET = 6, BEND = 4, HOLD = .45, INK = .09, SNAP = 4;
export function frontRim(lines, ends) {
  if (!lines.length) return null;
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length, half = (ends[1] - ends[0]) / 2, mid = (ends[0] + ends[1]) / 2, middle = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
  const cols = lines.map(({x, top, lum}) => ({x, top, u: Math.abs(x - mid) / half, ink: lum.map((v, i) => { const up = lum.slice(Math.max(0, i - 6), Math.max(1, i - 2)), down = lum.slice(i + 3, i + 7); if (i < 4 || down.length < 3) return 0; const around = Math.min(mean(up), mean(down)); return Math.max(0, Math.min(.5, (around - v) / (around + 12))); })}));
  const topAt = (a, b) => { const got = cols.filter(c => c.u >= a && c.u <= b).map(c => c.top); return got.length ? middle(got) : null; }, top = topAt(0, .2), side = topAt(.8, 1); if (top === null || side === null) return null;
  const near = (c, y, n) => { let best = null; for (let i = Math.round(y - c.top) - n; i <= Math.round(y - c.top) + n; i++) if (c.ink[i] > (best?.ink || 0)) best = {ink: c.ink[i], y: c.top + i}; return best; };
  let got = null;
  for (let dip = DIP[0]; dip <= DIP[1]; dip++) for (let meet = 0; meet <= Math.min(MEET, dip - BEND); meet++) {
    const low = top + dip, end = side + meet, hits = cols.map(c => near(c, low - (low - end) * c.u ** 2, 1)?.ink || 0), ink = mean(hits), hold = hits.filter(v => v > .1).length / cols.length;
    const fit = ink - meet * .004; if (hold >= HOLD && ink >= INK && fit > (got?.fit ?? -1)) got = {fit, low, end}; // 비슷하면 옆 끝에서 더 붙는 선
  }
  if (!got) return null;
  const curve = u => got.low - (got.low - got.end) * u ** 2, off = cols.map(c => { if (curve(c.u) - c.top <= SNAP * 2) return 0; const at = near(c, curve(c.u), SNAP); return at && at.ink > .1 ? at.y - curve(c.u) : null; });
  const points = cols.map((c, i) => { const by = off.slice(Math.max(0, i - 2), i + 3).filter(v => v !== null); return {x: c.x, y: curve(c.u) + (by.length ? middle(by) : 0)}; });
  return {mid: got.low, end: got.end, points};
}
