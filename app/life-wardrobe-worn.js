// 생활 › 옷장의 입은 모습에서 안의 옷을 다듬어 그리는 곳(요청 4862번, 설계 docs/design/wardrobe-worn.md 3-1·3-2절). 어디를 남길지는 wardrobe-worn-clip.mjs가 정하고, 여기는 받은 그림을 작은 캔버스에 그린다.
// 그림·저장값은 바꾸지 않는다. 같은 조합의 계산은 기억해 두고(화면 메모리), 다 그린 캔버스를 한 번에 돌려주므로 안 자른 모양이 먼저 보이지 않는다.
import {WORN, wornBox, wornFit, wornOrder} from './wardrobe-worn-model.mjs';
import {EDGE, HEM, UPPER, besideTop, bodyMask, coverMask, dropFrom, footMask, frontMask, frontOver, frontRim, hemMask, hemPlan, hemShift, neckGap, neckOf, outerCollar, shoulderDrop, sleeveTrim, SLACK, sleeveUnder, trimFrom, trimUnder, tuckAlpha, tuckEase, tuckOrder, tuckPlan} from './wardrobe-worn-clip.mjs';

// 안의 옷은 그 바깥 옷들 밖으로 안 나온다(겹마다): 티셔츠 < 긴팔 < 셔츠 < 맨투맨 < 니트류 < 미드레이어 겉옷 < 겉옷. 여기서 slot은 겹이다(wardrobe-worn-model.mjs plyOf).
const COVERS = Object.fromEntries(UPPER.map((ply, i) => [ply, [...UPPER.slice(i + 1), 'outer']])), KEPT = 160, JACKET = ['outer', 'mid']; // 미드레이어의 재킷·조끼는 겉옷처럼 그려진 그림이라 깃도 겉옷처럼 본다
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// 칸 알파 → 그림에 대고 남길 자리를 파는 본. ink = 칸을 채울 색 [빨강, 초록, 파랑](그림에서 읽은 색으로 메울 때, 없으면 검정).
const stencil = (mask, cols, rows, ink = [0, 0, 0]) => { const c = sheet(cols, rows), ctx = c.getContext('2d'), data = ctx.createImageData(cols, rows); for (let i = 0; i < mask.length; i++) { const j = i * 4; [data.data[j], data.data[j + 1], data.data[j + 2]] = ink; data.data[j + 3] = mask[i]; } ctx.putImageData(data, 0, 0); return c; };

const sizeOf = img => ({w: img.naturalWidth || img.width, h: img.naturalHeight || img.height});
// 몸보다 큰 그림을 줄여 겹친 사본(wornFit): 그림은 캔버스로, 알파·자리도 같은 비율로. 원본 그림·저장값은 그대로.
function fitted(pic, fit) {
  const {w, h} = sizeOf(pic.img), kx = w / WORN.w, ky = h / WORN.h, c = sheet(w, h), ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(fit.s, 0, 0, fit.s, (fit.to - fit.from * fit.s) * kx, fit.y0 * (1 - fit.s) * ky); ctx.drawImage(pic.img, 0, 0);
  const {cols, rows} = pic, gx = cols / WORN.w, gy = rows / WORN.h, alpha = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) { const sy = Math.floor(((y + .5) / gy - fit.y0) / fit.s * gy + fit.y0 * gy); if (sy < 0 || sy >= rows) continue; for (let x = 0; x < cols; x++) { const sx = Math.floor((((x + .5) / gx - fit.to) / fit.s + fit.from) * gx); if (sx >= 0 && sx < cols) alpha[y * cols + x] = pic.alpha[sy * cols + sx]; } }
  return {...pic, img: c, url: null, alpha, box: wornBox(alpha, cols, rows), fit};
}
// 어깨가 몸보다 지나치게 높은 그림을 어깨만 내린 사본(wardrobe-worn-clip.mjs shoulderDrop). 줄마다 원래 줄을 찾아 옮기므로 좌우·아래쪽은 그대로다.
function lowered(pic, drop) {
  const {w, h} = sizeOf(pic.img), {cols, rows} = pic, c = sheet(w, h), ctx = c.getContext('2d'), end = Math.min(h, Math.ceil(drop.to * h / WORN.h)), row = (y, n) => dropFrom(drop, y * WORN.h / n) * n / WORN.h, alpha = Uint8Array.from(pic.alpha); ctx.imageSmoothingQuality = 'high';
  for (let y = 0; y < end; y++) { const a = Math.max(0, row(y, h)), b = row(y + 1, h); if (b > a) ctx.drawImage(pic.img, 0, a, w, b - a, 0, y, w, 1); } ctx.drawImage(pic.img, 0, end, w, h - end, 0, end, w, h - end);
  for (let y = 0; y < rows; y++) { const from = Math.floor(row(y + .5, rows)); if (from !== y) for (let x = 0; x < cols; x++) alpha[y * cols + x] = from < 0 ? 0 : pic.alpha[from * cols + x]; }
  return {...pic, img: c, url: null, alpha, box: wornBox(alpha, cols, rows), fit: pic.fit || drop};
}
// 소매가 손가락까지 덮는 그림을 소매만 줄인 사본(wardrobe-worn-clip.mjs sleeveTrim). 끝단은 모양 그대로 올라가고 몸판은 그대로다.
function trimmed(pic, trim) {
  const {w, h} = sizeOf(pic.img), {cols, rows} = pic, c = sheet(w, h), ctx = c.getContext('2d'), alpha = Uint8Array.from(pic.alpha); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(pic.img, 0, 0, w, h);
  for (const side of ['l', 'r']) {
    const t = trim[side], left = side === 'l'; if (!t) continue;
    // 한 줄: [원래 줄, 바깥쪽부터 이 세로줄까지 옮김]. 끝단 밑에 몸판이 이어지는 자리(body~inner)는 몸판으로 채운다.
    const at = (y, n, how) => how(t, y * WORN.h / n) * n / WORN.h, inner = (y, n) => t.inner[Math.min(rows - 1, Math.max(0, Math.floor(y / n * rows)))], under = t.body !== null && t.inner.some(x => (left ? x > t.body : x < t.body)), end = Math.min(WORN.h, t.last + (under ? SLACK : 0)), up = under ? t.last - t.by : WORN.h, past = (t.last + EDGE) / WORN.h;
    const span = (a, b, size) => (left ? [a, b] : [b, a]).map(x => Math.min(size, Math.max(0, Math.round(x))));
    for (let y = Math.max(0, Math.floor(t.from * h / WORN.h)), stop = Math.min(h, Math.ceil((end + EDGE) * h / WORN.h)); y < stop; y++) {
      const low = y * WORN.h / h >= up, how = low ? trimUnder : trimFrom, a = at(y, h, how), b = Math.min(h, at(y + 1, h, how)), k = w / cols, [cl, cr] = span(low && y * WORN.h / h > t.last + EDGE ? t.body * k : left ? 0 : w, inner(y, h) * k, w), [l, r] = low ? span(under ? t.body * k : 0, under ? inner(y, h) * k : 0, w) : span(left ? 0 : w, inner(a, h) * k, w);
      if (cr > cl) ctx.clearRect(cl, y, cr - cl, 1); if (b > a && r > l && (low || a < past * h)) ctx.drawImage(pic.img, l, a, r - l, b - a, l, y, r - l, 1);
      const s = at(y, h, trimFrom), [p, q] = span(left ? 0 : w, t.body * k, w); if (low && s < past * h && q > p) ctx.drawImage(pic.img, p, s, q - p, 1, p, y, q - p, 1); // 끝단의 마지막 선
    }
    for (let y = Math.max(0, Math.floor(t.from * rows / WORN.h)), stop = Math.min(rows, Math.ceil((end + EDGE) * rows / WORN.h)); y < stop; y++) {
      const low = y * WORN.h / rows >= up, from = Math.min(rows - 1, Math.floor(at(y + .5, rows, low ? trimUnder : trimFrom))), [cl, cr] = span(low && y * WORN.h / rows > t.last + EDGE ? t.body : left ? 0 : cols, inner(y, rows), cols), [l, r] = low ? span(under ? t.body : 0, under ? inner(y, rows) : 0, cols) : span(left ? 0 : cols, inner(from, rows), cols);
      for (let x = cl; x < cr; x++) alpha[y * cols + x] = 0; if (low || from < past * rows) for (let x = l; x < r; x++) alpha[y * cols + x] = Math.max(alpha[y * cols + x], pic.alpha[from * cols + x]);
    }
  }
  return {...pic, img: c, url: null, alpha, box: wornBox(alpha, cols, rows), fit: pic.fit || trim};
}
// ---------- 밑단과 신발이 만나는 자리(wardrobe-worn-clip.mjs hemPlan) ----------
// 길이는 모두 1000 × 1500 칸이고 그림 크기(kx·ky)로 바꿔 그려, 작은 사본과 원본의 모양이 같다. hemAt = 그 세로줄의 밑단 줄, across = 다리 가운데에서의 자리(-1~1).
const hemAt = (leg, x) => { const e = leg.edge, i = Math.min(e.length - 1, Math.max(0, (x - e[0][0]) / ((e.at(-1)[0] - e[0][0]) || 1) * (e.length - 1))), a = Math.floor(i), b = Math.min(e.length - 1, a + 1); return e[a][1] + (e[b][1] - e[a][1]) * (i - a); };
const across = (leg, x) => (x - (leg.l + leg.r) / 2) / ((leg.r - leg.l) / 2);
const RIM = 5;
// 앞 밑단: 밑단 위 ZONE칸을 세로줄마다 늘이거나 줄여 가운데는 들리고 양 끝은 내려온다.
function bendHem(c, ctx, plan, x0, y0, kx, ky) {
  const from = sheet(c.width, c.height); from.getContext('2d').drawImage(c, 0, 0); const gap = (plan.legs[0].r + plan.legs[1].l) / 2;
  plan.legs.forEach((leg, n) => {
    const a = Math.max(0, Math.floor(Math.max(leg.l - 20, n ? gap : 0) * kx) - x0), b = Math.min(c.width, Math.floor(Math.min(leg.r + 20, n ? WORN.w : gap) * kx) - x0), top = Math.max(0, Math.round((leg.hem - HEM.zone) * ky) - y0), tall = c.height - top;
    ctx.clearRect(a, top, b - a, tall);
    for (let x = a; x < b; x++) {
      const at = (x + x0 + .5) / kx, k = 1 + hemShift(plan.up, across(leg, at)) / HEM.zone, hem = hemAt(leg, at) * ky - y0; ctx.drawImage(from, x, top, 1, tall, x, top, 1, tall * k);
      // 맨 끝 RIM칸은 그림에 남은 밝은 테두리라, 바로 위 천의 색으로 덮는다(모양 = 알파는 그대로)
      if (at > leg.l && at < leg.r) { ctx.globalCompositeOperation = 'source-atop'; ctx.drawImage(from, x, hem - (RIM + 4) * ky, 1, 4 * ky, x, top + (hem - top) * k - RIM * ky, 1, (RIM + 6) * ky); ctx.globalCompositeOperation = 'source-over'; }
    }
  });
}
// 신발: 안쪽 뒤축 조각을 빼고 잘린 자리의 밑창 모서리를 둥글게·옆면을 어둡게, 그리고 밑단 바로 아래의 그늘. 어둡게 하는 것은 모두 캔버스 기본색(검정)의 진하기로 한다.
function groundShoes(ctx, plan, w, h, kx, ky) {
  for (const side of ['l', 'r']) {
    const cut = plan.heel[side]; if (!cut) continue; const dir = side === 'l' ? 1 : -1, at = q => (cut.at - dir * q) * kx, far = WORN.mid * kx, R = HEM.round;
    ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.moveTo(far, 0); ctx.lineTo(at(0), 0);
    for (let q = 0; q <= R; q++) ctx.lineTo(at(q), (cut.sole - (1 - Math.sqrt(1 - (1 - q / R) ** 2.6)) * HEM.lift) * ky); ctx.lineTo(at(R), h); ctx.lineTo(far, h); ctx.fill();
    ctx.globalCompositeOperation = 'source-atop'; for (let x = Math.floor(Math.min(at(0), at(R))), end = Math.ceil(Math.max(at(0), at(R))); x < end; x++) { ctx.globalAlpha = HEM.side * Math.min(1, Math.max(0, 1 - Math.abs((x + .5) / kx - cut.at) / R)) ** 3; ctx.fillRect(x, 0, 1, h); } ctx.globalAlpha = 1;
  }
  // 바짓단 안쪽 옆으로 밑단보다 높이 나온 뒤축: 바짓단 끝에서 앞 밑창까지 둥근 선 위를 지운다.
  for (const {side: s} of plan.legs) if (s) {
    const from = s.x0 - s.dir * 29; ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.moveTo(from * kx, 0);
    for (let x = from, end = s.x1 - s.dir * .01; ; x += s.dir) { const last = (end - x) * s.dir <= 0; ctx.lineTo((last ? end : x) * kx, besideTop(s, last ? end : x) * ky); if (last) break; }
    ctx.lineTo(s.x1 * kx, h); ctx.lineTo(WORN.mid * kx, h); ctx.lineTo(WORN.mid * kx, 0); ctx.fill();
  }
  // 그늘: 밑단 선을 조금씩 내린 겹을 포개, 밑단 바로 아래가 가장 어둡고 SHADE칸에서 사라진다.
  const N = 10, left = i => (i > N ? 1 : 1 - HEM.strength * (1 - HEM.shade * (i - .5) / N / (HEM.shade + 1)) ** 1.3); ctx.globalCompositeOperation = 'source-atop';
  for (const leg of plan.legs) for (let i = 1; i <= N; i++) {
    const soft = 14 * i / N - 2, a = leg.l + soft, b = leg.r - soft; ctx.globalAlpha = 1 - left(i) / left(i + 1); ctx.beginPath(); ctx.moveTo(a * kx, (leg.hem - HEM.zone) * ky);
    for (let j = 0; j <= 40; j++) { const x = a + (b - a) * j / 40; ctx.lineTo(x * kx, (hemAt(leg, x) + hemShift(plan.up, across(leg, x)) + HEM.shade * i / N) * ky); } ctx.lineTo(b * kx, (leg.hem - HEM.zone) * ky); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
// 바짓단 안쪽(뒤판): 같은 천을 어둡게, 앞 밑단보다 DROP칸 아래까지(양 끝은 둥글게). 신발 뒤에 놓는다.
function innerHem(pic, plan) {
  const {w, h} = sizeOf(pic.img), kx = w / WORN.w, ky = h / WORN.h, x0 = Math.floor(plan.legs[0].l * kx), cw = Math.ceil(plan.legs[1].r * kx) - x0, y0 = Math.max(0, Math.floor((Math.min(...plan.legs.map(l => l.hem)) - 80) * ky)), ch = Math.min(h, Math.ceil((Math.max(...plan.legs.map(l => l.hem)) + HEM.drop + 2) * ky)) - y0, c = sheet(cw, ch), ctx = c.getContext('2d');
  for (const leg of plan.legs) for (let x = Math.floor(leg.l * kx); x < leg.r * kx; x++) { const at = (x + .5) / kx, hem = hemAt(leg, at), end = hem + HEM.drop - 150 * Math.max(0, Math.min(1, Math.abs(across(leg, at))) - .8) ** 2; ctx.drawImage(pic.img, x, (hem - 36) * ky, 1, 30 * ky, x - x0, (hem - 30) * ky - y0, 1, (end - hem + 30) * ky); }
  ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = 1 - HEM.dark; ctx.fillRect(0, 0, cw, ch);
  c.style.cssText = `position:absolute;left:${x0 / w * 100}%;top:${y0 / h * 100}%;width:${cw / w * 100}%;height:${ch / h * 100}%`; return c;
}
// pic = life-wardrobe-flat.js가 잰 입은 그림 {img, alpha, cols, rows, box}.
export function createWornArt() {
  const names = new WeakMap(), masks = new WeakMap(), rims = new WeakMap(), cuts = new Map(); let n = 0;
  const nameOf = pic => { if (!names.has(pic)) names.set(pic, ++n); return names.get(pic); };
  const once = (key, job) => { if (!cuts.has(key)) { if (cuts.size >= KEPT) cuts.delete(cuts.keys().next().value); cuts.set(key, job()); } return cuts.get(key); };
  const necks = new WeakMap(), collars = new WeakMap();
  // 깃이 있는 옷인가: 셔츠는 이름이 깃 없다고 할 때만 없음, 겉옷은 그림 → 이름 → 소매 차례(wardrobe-worn-clip.mjs outerCollar), 니트·티셔츠는 그림에 깃이 섰을 때만(neckOf). 이름은 옷마다 달라 그림과 함께 기억한다.
  const collared = ({pic, slot, neck = ''}) => { if (!JACKET.includes(slot)) return slot === 'shirt' && neck !== 'bare'; if (!collars.has(pic)) collars.set(pic, new Map()); const had = collars.get(pic); if (!had.has(neck)) had.set(neck, outerCollar(pic.alpha, pic.cols, pic.rows, neck)); return had.get(neck); }
  const wrapOf = ({pic, slot}) => { if (slot === 'shirt' || slot === 'outer') return null; if (!necks.has(pic)) necks.set(pic, neckOf(pic.alpha, pic.cols, pic.rows)?.wrap ?? null); return necks.get(pic); };
  // 덮는 옷이 안의 옷(row)에게 내주는 자리. 안의 옷이 목을 감싸면(터틀넥·집업 — 단추를 다 채운 셔츠는 아님) 그 높이까지 다르므로 따로 기억한다.
  const maskOf = (x, row) => { const inner = wrapOf(row), {pic} = x, high = collared(x), way = `${high}:${inner}`; if (!masks.has(pic)) masks.set(pic, new Map()); const had = masks.get(pic); if (!had.has(way)) had.set(way, coverMask(pic.alpha, pic.cols, pic.rows, {collared: high, inner})); return had.get(way); };
  // 앞 허리선: 허리 둘레만 밝기를 읽는다.
  function rimOf(pic, plan) {
    if (rims.has(pic)) return rims.get(pic);
    const {w, h} = sizeOf(pic.img), [a, b] = plan.ends, top = Math.max(0, plan.waist - 12), tall = 70, cw = Math.round(b - a), c = sheet(cw, tall), ctx = c.getContext('2d', {willReadFrequently: true}); ctx.drawImage(pic.img, a * w / WORN.w, top * h / WORN.h, cw * w / WORN.w, tall * h / WORN.h, 0, 0, cw, tall);
    const d = ctx.getImageData(0, 0, cw, tall).data, lines = [];
    for (let i = 2; i < 47; i++) { const x = Math.round(cw * i / 48), at = y => (y * cw + x) * 4; let y = 0; while (y < tall && d[at(y) + 3] < 128) y++; const lum = []; for (let j = y; j < tall; j++) lum.push((d[at(j)] * 3 + d[at(j) + 1] * 6 + d[at(j) + 2]) / 10); lines.push({x: a + x, top: top + y, lum}); }
    const got = frontRim(lines, plan.ends); rims.set(pic, got); return got;
  }
  // 이 옷에 무엇을 할지(계산만). 손댈 것이 없으면 null.
  // 하의는 발바닥 아래로 내려간 밑단만 자른다(wardrobe-worn-clip.mjs hemMask). 신발에 맞춰 자르지 않는다.
  function cutOf(row, rows, tuck, body) {
    const at = rows.indexOf(row), over = rows.filter((x, i) => (COVERS[row.slot]?.includes(x.slot) || (i > at && x.slot === row.slot && UPPER.includes(x.slot))) && maskOf(x, row)), /* 옛 코디에 같은 겹이 둘이면 뒤의 것이 바깥이다 */ low = tuck && rows.find(x => x.slot === 'bottom'), slots = UPPER, into = low && slots.includes(row.slot) && slots.indexOf(row.slot) <= slots.indexOf(rows.find(x => x.id === tuck).slot), waist = low === row, pants = row.slot === 'bottom';
    if (!over.length && !into && !waist && !pants) return null;
    const key = [row.pic, body, ...over.map(x => x.pic), ...(into ? [low.pic] : [])].map(nameOf).join() + (waist ? ':waist' : into ? ':in' : '') + (pants ? ':hem' : '') + over.map(x => `:${x.neck || ''}`).join('');
    return once(key, () => {
      const {alpha, cols, rows: high} = row.pic, plan = into ? tuckPlan(alpha, low.pic.alpha, cols, high) : null, out = {}; let now = plan ? tuckAlpha(alpha, plan, cols, high) : alpha;
      if (waist) { const own = tuckPlan(alpha, alpha, cols, high), rim = own && rimOf(row.pic, own); if (rim) Object.assign(out, {rim, ends: own.ends, top: own.waist}); }
      if (pants) { const hem = hemMask(alpha, body.alpha, cols, high); if (hem) { out.mask = stencil(hem, cols, high); now = now.map((v, i) => (hem[i] ? v : 0)); } }
      else if (over.length) {
        const all = over.map(x => maskOf(x, row)), mask = all[0].map((v, i) => Math.min(...all.map(m => m[i]))); for (const x of over) sleeveUnder(mask, x.pic.alpha, body.alpha, cols, high); out.mask = stencil(mask, cols, high); now = now.map((v, i) => (mask[i] ? v : 0));
      }
      return plan || out.mask || out.rim ? Object.assign(out, {plan, alpha: now}) : null;
    });
  }
  // 목 빈틈을 메울 옷 안쪽 색: 빈틈 바로 아래 맨 위 옷의 색을 어둡게(그림에서 읽음, 화면 메모리).
  const tints = new WeakMap();
  const pixelsOf = pic => { if (!tints.has(pic)) { const c = sheet(pic.cols, pic.rows), ctx = c.getContext('2d', {willReadFrequently: true}); ctx.drawImage(pic.img, 0, 0, pic.cols, pic.rows); tints.set(pic, ctx.getImageData(0, 0, pic.cols, pic.rows).data); } return tints.get(pic); };
  function gapOf(gap, layers, cols, high) {
    const sum = [0, 0, 0]; let n = 0;
    for (let x = 0; x < cols; x++) { let y = 0; while (y < high && !gap[y * cols + x]) y++; if (y >= high) continue; while (y < high && gap[y * cols + x]) y++; const top = [...layers].reverse().find(l => l.alpha[y * cols + x] >= 128); if (!top) continue; const d = pixelsOf(top.pic), i = (y * cols + x) * 4; for (let j = 0; j < 3; j++) sum[j] += d[i + j]; n++; }
    if (!n) return null;
    const c = stencil(gap, cols, high, sum.map(v => Math.round(v / n * .6)));
    c.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%'; return c;
  }
  function draw({pic}, cut) {
    const {img, box} = pic, {w, h} = sizeOf(img), kx = w / WORN.w, ky = h / WORN.h, [inL, inR] = cut.shoes ? cut.shoes.legs.map(l => Math.round(l.by * kx)) : [0, 0], x0 = Math.max(0, Math.floor(box.x0 * kx) - 4 + Math.min(0, inL)), y0 = Math.max(0, Math.floor(box.y0 * ky) - 4), cw = Math.min(w, Math.ceil(box.x1 * kx) + 4 + Math.max(0, inR)) - x0, ch = Math.min(h, Math.ceil(box.y1 * ky) + 4 + (cut.bend ? Math.ceil(HEM.down * ky) : 0)) - y0;
    const c = sheet(cw, ch), ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.translate(-x0, -y0);
    // 신발은 한 짝씩 그 다리 밑단의 가운데로 옮겨 그린다(hemPlan의 by). 저마다 자기 쪽 반을 넘지 않는다.
    if (cut.shoes) { const mid = Math.round(WORN.mid * kx), half = (a, b, by) => { const from = Math.max(a, a - by), to = Math.min(b, b - by); ctx.drawImage(img, from, 0, to - from, h, from + by, 0, to - from, h); }; half(0, mid, inL); half(mid, w, inR); } else ctx.drawImage(img, 0, 0);
    const {plan, mask, rim} = cut;
    if (plan) for (let y = Math.round(plan.from * ky); y < h; y++) {
      const [l, r] = plan.sides[Math.min(plan.sides.length - 1, Math.floor(y / h * plan.sides.length))], mid = WORN.mid * kx, t = tuckEase(plan, y / ky), a = l * kx, b = r * kx, sl = 1 - (1 - plan.l) * t, sr = 1 - (1 - plan.r) * t;
      ctx.clearRect(Math.floor(a), y, Math.ceil(b) - Math.floor(a), 1); if (y > plan.cut * ky) continue;
      ctx.drawImage(img, a, y, mid - a, 1, mid - (mid - a) * sl, y, (mid - a) * sl, 1); ctx.drawImage(img, mid, y, b - mid, 1, mid, y, (b - mid) * sr, 1);
    }
    if (mask) { ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask, 0, 0, w, h); }
    if (rim) { // 앞 허리선 위(뒤 허리단 안쪽)를 비워 넣은 셔츠가 보이게
      const [a, b] = cut.ends.map(v => v * kx), end = rim.end * ky; ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.moveTo(a - 4, 0); ctx.lineTo(a - 4, end - 1); ctx.lineTo(a, end - 1); for (const p of rim.points) ctx.lineTo(p.x * kx, p.y * ky - 1); ctx.lineTo(b, end - 1); ctx.lineTo(b + 4, end - 1); ctx.lineTo(b + 4, 0); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over'; if (cut.shoes) groundShoes(ctx, cut.shoes, w, h, kx, ky); if (cut.bend) { ctx.setTransform(1, 0, 0, 1, 0, 0); bendHem(c, ctx, cut.bend, x0, y0, kx, ky); }
    c.style.cssText = `position:absolute;left:${x0 / w * 100}%;top:${y0 / h * 100}%;width:${cw / w * 100}%;height:${ch / h * 100}%`; return c;
  }
  // dress가 기억해 두고 쓰는 무거운 계산(몸에 맞추기·덮는 옷마다 내주는 자리·옷마다 자를 자리)을 한 조각씩, 조각 사이에 쉬어(pause) 가며 미리 해 둔다.
  // 한 벌을 한 번에 그리면 화면이 1초 가까이 멈췄다. 답은 dress가 같은 열쇠로 꺼내 쓰므로 그림은 같다. go()가 false면(그새 옷이 바뀜) 그만둔다.
  async function prepare(list, body, tuck, pause, go) {
    const fit = []; for (const row of list) { fit.push(fitOf(row, body)); await pause(); if (!go()) return; }
    const rows = wornOrder(fit);
    for (const row of rows) {
      for (const x of rows) if (x !== row && (COVERS[row.slot]?.includes(x.slot) || (x.slot === row.slot && UPPER.includes(x.slot) && rows.indexOf(x) > rows.indexOf(row)))) { maskOf(x, row); await pause(); if (!go()) return; }
      cutOf(row, rows, tuck, body); await pause(); if (!go()) return;
    }
  }
  // list = [{id, slot, pic, neck(이름으로 아는 깃 'collar'·'hood'·'bare'·'')}], body = 잰 기준 몸 → {body: 그린 캔버스 또는 null, rows: 아래부터 위로 [{id, pic(누른 자리를 아는 알파), art: 그린 캔버스 또는 null(그림 그대로)}],
  //   front: 옷 위에 다시 올릴 얼굴·손 캔버스 또는 null(덮인 곳이 없음), at: front를 놓을 rows 자리(모자·소품보다 아래), under: 바짓단 안쪽 {art, at(신발 바로 아래 자리)} 또는 null}. tuck = 넣어 입을 셔츠 id 또는 null.
  const ON_TOP = ['hat', 'acc'];
  const fits = new WeakMap(); // 그림 → {body, pic}(같은 몸이면 같은 맞춘 사본, 맞출 것이 없으면 그림 그대로)
  const fitOf = (row, body) => {
    if (!isTop(row)) return row;
    if (fits.get(row.pic)?.body !== body) { const fit = wornFit(row.slot, row.pic, body), pic = fit ? fitted(row.pic, fit) : row.pic, drop = shoulderDrop(pic.alpha, body.alpha, pic.cols, pic.rows); const low = drop ? lowered(pic, drop) : pic, trim = sleeveTrim(low.alpha, body.alpha, low.cols, low.rows); fits.set(row.pic, {body, pic: trim ? trimmed(low, trim) : low}); }
    return {...row, pic: fits.get(row.pic).pic};
  };
  // 몸에 걸친 옷(모자·소품 아님)과 윗옷만. 얼굴·어깨·목·팔을 재는 계산은 이것만 본다 — 모자나 가방이 있어도 없을 때와 같다.
  const isTop = row => UPPER.includes(row.slot) || row.slot === 'outer', onBody = row => !ON_TOP.includes(row.slot), alphaOf = ({row, cut}) => cut?.alpha || row.pic.alpha;
  function dress(list, body, tuck = null) {
    const rows = wornOrder(list.map(row => fitOf(row, body))), got = (tuck ? tuckOrder(rows, tuck) : rows).map(row => ({row, cut: cutOf(row, rows, tuck, body)})), key = ['body', body, ...rows.map(x => x.pic)].map(x => (typeof x === 'string' ? x : nameOf(x))).join() + rows.map(x => `:${x.neck || ''}`).join('') + (tuck ? ':in' : '');
    // 밑단과 신발(hemPlan): 두 그림만 보고 한 번 재어 기억한다. 신발은 옮겨 그리므로 누른 자리를 아는 알파·자리(rows의 pic)와 몸을 가리는 계산도 옮긴 것으로 바꾼다.
    const low = got.find(x => x.row.slot === 'bottom'), shoe = rows.find(x => x.slot === 'shoes'), hem = low && shoe ? once(`hem:${nameOf(low.row.pic)},${nameOf(shoe.pic)},${nameOf(body)}`, () => hemPlan(alphaOf(low), shoe.pic.alpha, body.cols, body.rows)) : null;
    if (hem) { hem.box ||= wornBox(hem.shoes, body.cols, body.rows); got.find(x => x.row === shoe).cut = {alpha: hem.shoes, box: hem.box}; }
    const skin = once(key, () => { const {cols, rows: high} = body, covered = bodyMask(body.alpha, got.filter(x => onBody(x.row)).map(alphaOf), cols, high, got.filter(x => isTop(x.row)).map(alphaOf)), feet = footMask(body.alpha, hem?.shoes || shoe?.pic.alpha || null, cols, high, low && alphaOf(low), hem && hem.legs.map(l => l.hem)), mask = covered && feet ? covered.map((v, i) => Math.min(v, feet[i])) : covered || feet; return mask && {mask: stencil(mask, cols, high)}; });
    const lift = once(key + ':front', () => { const on = got.filter(x => onBody(x.row)), pick = way => on.filter(x => isTop(x.row) === way).map(alphaOf), tops = pick(true), rest = pick(false), mask = frontOver(frontMask(body.alpha, body.cols, body.rows, tops, rest), [...tops, ...rest]); return mask && {mask: stencil(mask, body.cols, body.rows)}; });
    const at = got.findIndex(({row}) => ON_TOP.includes(row.slot)), layers = got.filter(x => isTop(x.row)).map(x => ({pic: x.row.pic, alpha: alphaOf(x)}));
    const fill = once(key + ':gap', () => { const gap = neckGap(body.alpha, layers.map(l => l.alpha), body.cols, body.rows); return gap && {gap}; });
    return {body: skin && draw({pic: body}, skin), gap: fill && gapOf(fill.gap, layers, body.cols, body.rows), front: lift && draw({pic: body}, lift), at: at < 0 ? got.length : at, rows: got.map(({row, cut}) => ({id: row.id, pic: cut ? {...row.pic, alpha: cut.alpha, box: cut.box || row.pic.box} : row.pic, art: cut || row.pic.fit || (hem && (row === low.row || row === shoe)) ? draw(row, {...cut, bend: hem && row === low.row ? hem : null, shoes: hem && row === shoe ? hem : null}) : null})),
      under: hem && {art: innerHem(low.row.pic, hem), at: got.findIndex(x => x.row === shoe)}};
  }
  return {dress, prepare, reset: () => cuts.clear()};
}
