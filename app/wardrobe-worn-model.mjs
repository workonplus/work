// 옷장 코디의 입은 모습(요청 4756번, 설계 docs/design/wardrobe-worn.md) — 화면·네트워크 없는 계산 한 곳.
// 그림 약속: 기준 몸 한 장과 옷마다 입은 그림 한 장이 모두 1000 × 1500 투명 PNG이고 같은 자리에 그려져 있다 → 자리 조정 없이 그대로 겹친다.
// 그림은 다른 AI가 그려 옷 그림과 같은 드라이브 폴더에 넣는다. 앱은 만들거나 고치지 않고, 몸과 안 맞는 그림은 쓰지 않는다(펼친 코디로).
export const WORN = Object.freeze({w: 1000, h: 1500, mid: 500}), BODY_NAME = 'BODY-01';
// 겹치는 차례(아래 → 위). 몸은 이보다 먼저.
export const WORN_ORDER = Object.freeze(['bottom', 'shoes', 'inner', 'top', 'outer', 'hat', 'acc']);

// ---------- 파일 이름 ----------
// 'K-05-w.png' → {wear:'K-05'}, 'BODY-01.png' → {body:true}, 이름 끝이 _OLD이거나 다른 몸 그림 → {}(쓰지 않음), 보통 옷 그림 → null.
export function wornName(name) {
  const base = String(name ?? '').replace(/\s+/g, ' ').trim().replace(/\.[a-z0-9]{2,5}$/i, '').trim().toUpperCase(), png = /\.png$/i.test(String(name ?? '').trim());
  if (/_OLD$/.test(base)) return {};
  if (/^BODY-\d+$/.test(base)) return base === BODY_NAME && png ? {body: true} : {};
  const code = base.match(/^(.+)-W$/)?.[1].trim();
  return code ? (png ? {wear: code} : {}) : null;
}
// 그림 폴더 파일들 [{id, name, time?, w?, h?}] → {body, wear: Map(옷 코드 → id), not: Set(옷의 대표 그림으로 쓰지 않을 id)}.
// 같은 이름이 둘이면 새것. 새것의 크기가 약속과 다르면(드라이브가 알려 줄 때) 그 그림은 없는 것으로 본다.
export function wornFiles(files) {
  const at = f => Date.parse(f.time) || 0, out = {body: null, wear: new Map(), not: new Set()}, seen = new Set();
  for (const f of [...files || []].sort((a, b) => at(b) - at(a))) {
    const got = wornName(f.name); if (!got) continue;
    out.not.add(f.id);
    const key = got.body ? 'BODY' : got.wear && `W:${got.wear}`; if (!key || seen.has(key)) continue;
    seen.add(key);
    if (f.w && f.h && (f.w !== WORN.w || f.h !== WORN.h)) continue;
    if (got.body) out.body = f.id; else out.wear.set(got.wear, f.id);
  }
  return out;
}

// ---------- 맞음 판정 ----------
export const WIDE_MAX = 1.15, NECK = Object.freeze([230, 400]), MID_OFF = 60, RATIO_OFF = .01;
// 알파(cols × rows칸)에서 옷이 있는 자리(1000 × 1500 칸). 옅은 그림자·번짐은 세지 않는다. 비었으면 null.
export function wornBox(alpha, cols, rows) {
  let x0 = cols, y0 = rows, x1 = -1, y1 = -1, clear = 0;
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
    if (alpha[i] <= 64) { clear++; continue; }
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const sx = WORN.w / cols, sy = WORN.h / rows;
  return x1 < 0 ? null : {x0: x0 * sx, x1: (x1 + 1) * sx, y0: y0 * sy, y1: (y1 + 1) * sy, clear: clear / (cols * rows)};
}
const wide = b => b.x1 - b.x0;
// pic = {ratio(가로/세로), box}. 크기가 2:3이 아니거나, 비었거나, 배경이 안 뚫린 그림은 못 쓴다.
const sound = pic => !!pic?.box && Math.abs(pic.ratio - WORN.w / WORN.h) <= RATIO_OFF && pic.box.clear > .2;
export const bodyFits = pic => sound(pic) && wide(pic.box) >= 200 && wide(pic.box) <= 700 && pic.box.y1 - pic.box.y0 >= 1000;
// 상의·겉옷은 몸(어깨·팔) 너비의 1.15배까지, 목 자리(옷 위 끝)와 좌우 가운데가 크게 어긋나지 않아야 한다.
export function wornFits(slot, pic, body) {
  if (!sound(pic)) return false;
  if (!['inner', 'top', 'outer'].includes(slot)) return true;
  const b = pic.box;
  return wide(b) <= wide(body.box) * WIDE_MAX + .5 && b.y0 >= NECK[0] && b.y0 <= NECK[1] && Math.abs((b.x0 + b.x1 - body.box.x0 - body.box.x1) / 2) <= MID_OFF;
}

// ---------- 코디 ----------
// list = [{slot, wear(입은 그림이 있나)}]. 상의·하의·신발이 다 있고 모든 옷에 입은 그림이 있을 때만 입은 모습으로 볼 수 있다(맨발·맨몸은 만들지 않음).
export const canWear = list => ['top', 'bottom', 'shoes'].every(s => list.some(x => x.slot === s)) && list.every(x => x.wear);
export const wornOrder = list => WORN_ORDER.flatMap(slot => list.filter(x => x.slot === slot));
// 보일 자리(그림 칸): 사람 자리(가로 250~750)만. 긴 겉옷·신발이 나가면 그만큼 넓힌다(가운데는 그대로).
export function wornView(body, boxes) {
  const all = [body, ...boxes], half = Math.min(WORN.mid, Math.max(250, ...all.map(b => Math.max(b.x1 - WORN.mid, WORN.mid - b.x0) + 10)));
  const y = Math.max(0, Math.min(...all.map(b => b.y0)) - 25), bottom = Math.min(WORN.h, Math.max(...all.map(b => b.y1)) + 25);
  return {x: WORN.mid - half, y, w: half * 2, h: bottom - y};
}
