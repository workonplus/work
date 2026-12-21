// 생활 › 옷장의 입은 모습에서 안의 옷을 다듬어 그리는 곳(요청 4862번, 설계 docs/design/wardrobe-worn.md 3-1·3-2절). 어디를 남길지는 wardrobe-worn-clip.mjs가 정하고, 여기는 받은 그림을 작은 캔버스에 그린다.
// 그림·저장값은 바꾸지 않는다. 같은 조합의 계산은 기억해 두고(화면 메모리), 다 그린 캔버스를 한 번에 돌려주므로 안 자른 모양이 먼저 보이지 않는다.
import {WORN, wornBox, wornFit, wornOrder} from './wardrobe-worn-model.mjs';
import {UPPER, bodyMask, coverMask, frontMask, frontOver, frontRim, tuckAlpha, tuckEase, tuckOrder, tuckPlan} from './wardrobe-worn-clip.mjs';

// 안의 옷은 그 바깥 옷들 밖으로 안 나온다(층마다): 티셔츠 < 셔츠 < 니트 < 겉옷.
const COVERS = {tee: ['shirt', 'knit', 'outer'], shirt: ['knit', 'outer'], knit: ['outer']}, KEPT = 160;
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// 칸 알파 → 그림에 대고 남길 자리를 파는 본.
const stencil = (mask, cols, rows) => { const c = sheet(cols, rows), ctx = c.getContext('2d'), data = ctx.createImageData(cols, rows); for (let i = 0; i < mask.length; i++) data.data[i * 4 + 3] = mask[i]; ctx.putImageData(data, 0, 0); return c; };

const sizeOf = img => ({w: img.naturalWidth || img.width, h: img.naturalHeight || img.height});
// 몸보다 큰 그림을 줄여 겹친 사본(wornFit): 그림은 캔버스로, 알파·자리도 같은 비율로. 원본 그림·저장값은 그대로.
function fitted(pic, fit) {
  const {w, h} = sizeOf(pic.img), kx = w / WORN.w, ky = h / WORN.h, c = sheet(w, h), ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(fit.s, 0, 0, fit.s, (fit.to - fit.from * fit.s) * kx, fit.y0 * (1 - fit.s) * ky); ctx.drawImage(pic.img, 0, 0);
  const {cols, rows} = pic, gx = cols / WORN.w, gy = rows / WORN.h, alpha = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) { const sy = Math.floor(((y + .5) / gy - fit.y0) / fit.s * gy + fit.y0 * gy); if (sy < 0 || sy >= rows) continue; for (let x = 0; x < cols; x++) { const sx = Math.floor((((x + .5) / gx - fit.to) / fit.s + fit.from) * gx); if (sx >= 0 && sx < cols) alpha[y * cols + x] = pic.alpha[sy * cols + sx]; } }
  return {...pic, img: c, url: null, alpha, box: wornBox(alpha, cols, rows), fit};
}
// pic = life-wardrobe-flat.js가 잰 입은 그림 {img, alpha, cols, rows, box}.
export function createWornArt() {
  const names = new WeakMap(), masks = new WeakMap(), rims = new WeakMap(), cuts = new Map(); let n = 0;
  const nameOf = pic => { if (!names.has(pic)) names.set(pic, ++n); return names.get(pic); };
  const once = (key, job) => { if (!cuts.has(key)) { if (cuts.size >= KEPT) cuts.delete(cuts.keys().next().value); cuts.set(key, job()); } return cuts.get(key); };
  const maskOf = pic => { if (!masks.has(pic)) masks.set(pic, coverMask(pic.alpha, pic.cols, pic.rows)); return masks.get(pic); };
  // 앞 허리선: 허리 둘레만 밝기를 읽는다.
  function rimOf(pic, plan) {
    if (rims.has(pic)) return rims.get(pic);
    const {w, h} = sizeOf(pic.img), [a, b] = plan.ends, top = Math.max(0, plan.waist - 12), tall = 70, cw = Math.round(b - a), c = sheet(cw, tall), ctx = c.getContext('2d', {willReadFrequently: true}); ctx.drawImage(pic.img, a * w / WORN.w, top * h / WORN.h, cw * w / WORN.w, tall * h / WORN.h, 0, 0, cw, tall);
    const d = ctx.getImageData(0, 0, cw, tall).data, lines = [];
    for (let i = 1; i < 24; i++) { const x = Math.round(cw * i / 24), at = y => (y * cw + x) * 4; let y = 0; while (y < tall && d[at(y) + 3] < 128) y++; const lum = []; for (let j = y; j < tall; j++) lum.push((d[at(j)] * 3 + d[at(j) + 1] * 6 + d[at(j) + 2]) / 10); lines.push({x: a + x, top: top + y, lum}); }
    const got = frontRim(lines, plan.ends); rims.set(pic, got); return got;
  }
  // 이 옷에 무엇을 할지(계산만). 손댈 것이 없으면 null.
  function cutOf(row, rows, tuck) {
    const over = rows.filter(x => COVERS[row.slot]?.includes(x.slot) && maskOf(x.pic)), low = tuck && rows.find(x => x.slot === 'bottom'), slots = UPPER, into = low && slots.includes(row.slot) && slots.indexOf(row.slot) <= slots.indexOf(rows.find(x => x.id === tuck).slot), waist = low === row;
    if (!over.length && !into && !waist) return null;
    const key = [row.pic, ...over.map(x => x.pic), ...(into ? [low.pic] : [])].map(nameOf).join() + (waist ? ':waist' : into ? ':in' : '');
    return once(key, () => {
      const {alpha, cols, rows: high} = row.pic, plan = into ? tuckPlan(alpha, low.pic.alpha, cols, high) : null; let out = {}, now = plan ? tuckAlpha(alpha, plan, cols, high) : alpha;
      if (waist) { const own = tuckPlan(alpha, alpha, cols, high), rim = own && rimOf(row.pic, own); out = rim ? {rim, ends: own.ends, top: own.waist} : null; }
      else if (over.length) {
        const all = over.map(x => maskOf(x.pic)), mask = all[0].map((v, i) => Math.min(...all.map(m => m[i]))); out.mask = stencil(mask, cols, high); now = now.map((v, i) => (mask[i] ? v : 0));
      }
      return out && Object.assign(out, {plan, alpha: now});
    });
  }
  function draw({pic}, cut) {
    const {img, box} = pic, {w, h} = sizeOf(img), kx = w / WORN.w, ky = h / WORN.h, x0 = Math.max(0, Math.floor(box.x0 * kx) - 4), y0 = Math.max(0, Math.floor(box.y0 * ky) - 4), cw = Math.min(w, Math.ceil(box.x1 * kx) + 4) - x0, ch = Math.min(h, Math.ceil(box.y1 * ky) + 4) - y0;
    const c = sheet(cw, ch), ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.translate(-x0, -y0); ctx.drawImage(img, 0, 0);
    const {plan, mask, rim} = cut;
    if (plan) for (let y = Math.round(plan.from * ky); y < h; y++) {
      const [l, r] = plan.sides[Math.min(plan.sides.length - 1, Math.floor(y / h * plan.sides.length))], mid = WORN.mid * kx, t = tuckEase(plan, y / ky), a = l * kx, b = r * kx, sl = 1 - (1 - plan.l) * t, sr = 1 - (1 - plan.r) * t;
      ctx.clearRect(Math.floor(a), y, Math.ceil(b) - Math.floor(a), 1); if (y > plan.cut * ky) continue;
      ctx.drawImage(img, a, y, mid - a, 1, mid - (mid - a) * sl, y, (mid - a) * sl, 1); ctx.drawImage(img, mid, y, b - mid, 1, mid, y, (b - mid) * sr, 1);
    }
    if (mask) { ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask, 0, 0, w, h); }
    if (rim) { // 앞 허리선 위(뒤 허리단 안쪽)를 비워 넣은 셔츠가 보이게
      const [a, b] = cut.ends.map(v => v * kx), end = rim.end * ky, low = rim.mid * ky - 1; ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.moveTo(a - 4, 0); ctx.lineTo(a - 4, end - 1); ctx.lineTo(a, end - 1); ctx.quadraticCurveTo((a + b) / 2, low * 2 - end + 1, b, end - 1); ctx.lineTo(b + 4, end - 1); ctx.lineTo(b + 4, 0); ctx.fill();
    }
    c.style.cssText = `position:absolute;left:${x0 / w * 100}%;top:${y0 / h * 100}%;width:${cw / w * 100}%;height:${ch / h * 100}%`; return c;
  }
  // list = [{id, slot, pic}], body = 잰 기준 몸 → {body: 그린 캔버스 또는 null, rows: 아래부터 위로 [{id, pic(누른 자리를 아는 알파), art: 그린 캔버스 또는 null(그림 그대로)}],
  //   front: 옷 위에 다시 올릴 얼굴·손 캔버스 또는 null(덮인 곳이 없음), at: front를 놓을 rows 자리(모자·소품보다 아래)}. tuck = 넣어 입을 셔츠 id 또는 null.
  const fronts = new WeakMap(), ON_TOP = ['hat', 'acc'];
  const frontOf = body => { if (!fronts.has(body)) fronts.set(body, frontMask(body.alpha, body.cols, body.rows)); return fronts.get(body); };
  const fits = new WeakMap(); // 그림 → {body, pic}(같은 몸이면 같은 줄인 사본)
  const fitOf = (row, body) => { const fit = wornFit(row.slot, row.pic, body); if (!fit) return row; const had = fits.get(row.pic); if (had?.body !== body) fits.set(row.pic, {body, pic: fitted(row.pic, fit)}); return {...row, pic: fits.get(row.pic).pic}; };
  function dress(list, body, tuck = null) {
    const rows = wornOrder(list.map(row => fitOf(row, body))), got = (tuck ? tuckOrder(rows, tuck) : rows).map(row => ({row, cut: cutOf(row, rows, tuck)})), key = ['body', body, ...rows.map(x => x.pic)].map(x => (typeof x === 'string' ? x : nameOf(x))).join() + (tuck ? ':in' : '');
    const skin = once(key, () => { const {cols, rows: high} = body, mask = bodyMask(body.alpha, got.map(({row, cut}) => cut?.alpha || row.pic.alpha), cols, high); return mask && {mask: stencil(mask, cols, high)}; });
    const lift = once(key + ':front', () => { const worn = got.filter(({row}) => !ON_TOP.includes(row.slot)).map(({row, cut}) => cut?.alpha || row.pic.alpha), mask = frontOver(frontOf(body), worn); return mask && {mask: stencil(mask, body.cols, body.rows)}; });
    const at = got.findIndex(({row}) => ON_TOP.includes(row.slot));
    return {body: skin && draw({pic: body}, skin), front: lift && draw({pic: body}, lift), at: at < 0 ? got.length : at, rows: got.map(({row, cut}) => ({id: row.id, pic: cut ? {...row.pic, alpha: cut.alpha} : row.pic, art: cut || row.pic.fit ? draw(row, cut || {}) : null}))};
  }
  return {dress, reset: () => cuts.clear()};
}
