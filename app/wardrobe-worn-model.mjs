// 옷장 코디의 입은 모습(요청 4756번, 설계 docs/design/wardrobe-worn.md) — 화면·네트워크 없는 계산 한 곳.
// 그림 약속: 기준 몸 한 장과 옷마다 입은 그림 한 장이 모두 1000 × 1500 투명 PNG이고 같은 자리에 그려져 있다 → 자리 조정 없이 그대로 겹친다.
// 그림은 다른 AI가 그려 옷 그림과 같은 드라이브 폴더에 넣는다. 앱은 만들거나 고치지 않고, 몸과 안 맞는 그림은 쓰지 않는다(펼친 코디로).
export const WORN = Object.freeze({w: 1000, h: 1500, mid: 500}), BODY_NAME = 'BODY-01';
// 겹치는 차례(아래 → 위). 몸은 이보다 먼저.
// 윗옷은 겹(설계 wardrobe-layers.md 3절): 티셔츠(맨 안) → 긴팔 → 유니폼(kit) → 셔츠 → 맨투맨 → 니트류 → 미드레이어 겉옷 → 겉옷. 바지 밑단은 신발 위(요청 4885번 이음새 ⑤ — 신발 → 하의).
// 입은 모습의 slot은 코디의 자리가 아니라 겹이다(plyOf): 맨투맨은 티셔츠와 한 줄에 있어도 셔츠 위에 입는다.
export const UPPER = Object.freeze(['tee', 'long', 'kit', 'shirt', 'sweat', 'knit', 'mid']);
export const WORN_ORDER = Object.freeze(['shoes', 'bottom', ...UPPER, 'outer', 'hat', 'acc']);
// 코디의 자리와 옷의 갈래(note-wardrobe-model.mjs plyPart) → 겹.
export const plyOf = (slot, part) => (['tee', 'knit'].includes(slot) && UPPER.includes(part) ? part : slot);

// ---------- 파일 이름 ----------
// 옛 그림: 이름 끝이 _OLD('K-01_OLD', 'K-01-w_OLD_V2').
export const OLD = /_OLD(?:_[A-Z0-9]+)*$/;
// 'K-05-w.png' → {wear:'K-05'}, 'BODY-01.png' → {body:true}, 기본 무지티 'PLAIN-S01-w.png' → {plain:'S01', on:true}(입은 그림)·'PLAIN-S01.png' → {plain:'S01', on:false}(펼친 그림, S = 반팔·L = 긴팔, 기본 소품은 C 볼캡·B 비니·R 둥근 안경·Q 네모 안경·N 목도리 + 두 자리 색 번호), 이름 끝이 _OLD(뒤에 _V2 등이 붙은 것도)이거나 다른 몸 그림 → {}(쓰지 않음), 보통 옷 그림 → null.
export function wornName(name) {
  const base = String(name ?? '').replace(/\s+/g, ' ').trim().replace(/\.[a-z0-9]{2,5}$/i, '').trim().toUpperCase(), png = /\.png$/i.test(String(name ?? '').trim());
  if (OLD.test(base)) return {};
  if (/^BODY-\d+$/.test(base)) return base === BODY_NAME && png ? {body: true} : {};
  const tee = base.match(/^PLAIN-([SLCBRQN]\d{2})(-W)?$/); if (tee) return png ? {plain: tee[1], on: !!tee[2]} : {};
  const code = base.match(/^(.+)-W$/)?.[1].trim();
  return code ? (png ? {wear: code} : {}) : null;
}
// 그림 폴더 파일들 [{id, name, time?, at?(만든 때와 고친 때 가운데 늦은 것), w?, h?}] → {body, wear: Map(옷 코드 → id), plain: {on, flat}(무지티 'S01' → {id, v(내용 지문)}), not: Set(옷의 대표 그림으로 쓰지 않을 id)}.
// 같은 이름이 둘이면 새것. 새것의 크기가 약속과 다르면(드라이브가 알려 줄 때) 그 그림은 없는 것으로 본다.
export const newerOf = f => Date.parse(f.at || f.time) || 0;
export function wornFiles(files) {
  const at = newerOf, out = {body: null, wear: new Map(), plain: {on: {}, flat: {}}, not: new Set()}, seen = new Set();
  for (const f of [...files || []].sort((a, b) => at(b) - at(a))) {
    const got = wornName(f.name); if (!got) continue;
    out.not.add(f.id);
    const key = got.body ? 'BODY' : got.plain ? `${got.on ? 'TW' : 'T'}:${got.plain}` : got.wear && `W:${got.wear}`; if (!key || seen.has(key)) continue;
    seen.add(key);
    if (f.w && f.h && (got.on === false ? f.w !== f.h : f.w !== WORN.w || f.h !== WORN.h)) continue; // 펼친 무지티는 정사각형
    if (got.plain) out.plain[got.on ? 'on' : 'flat'][got.plain] = {id: f.id, v: typeof f.v === 'string' ? f.v.slice(0, 40) : ''}; else if (got.body) out.body = f.id; else out.wear.set(got.wear, f.id);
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
// 상의·겉옷은 목 자리(옷 위 끝)와 좌우 가운데가 크게 어긋나지 않아야 하고, 몸(어깨·팔) 너비의 1.15배를 넘으면 앱이 줄여서 겹친다(wornFit, 요청 4885번 — 2026-12-21 사용자 결정).
// 줄여도 원래의 FIT_MIN배보다 작아져야 맞는 그림은 'big'(다시 그릴 그림).
// 안 맞는 까닭: 'big'(몸보다 너무 넓음) | 'off'(자리·크기·배경이 다름) | 맞으면 ''.
export const FIT_MIN = .6;
export function wornFault(slot, pic, body) {
  if (!sound(pic)) return 'off';
  if (![...UPPER, 'outer'].includes(slot)) return '';
  const b = pic.box;
  if (!(b.y0 >= NECK[0] && b.y0 <= NECK[1] && Math.abs((b.x0 + b.x1 - body.box.x0 - body.box.x1) / 2) <= MID_OFF)) return 'off';
  return (wornFit(slot, pic, body)?.s ?? 1) < FIT_MIN ? 'big' : '';
}
// 몸보다 넓은 상의·겉옷을 줄이는 법: 목 자리(옷 위 끝 y0)는 그대로, 좌우 가운데는 몸 가운데로, 가로세로 같은 비율 s로.
// 점 (x, y) → (to + (x − from) × s, y0 + (y − y0) × s). 줄일 것이 없으면 null.
export function wornFit(slot, pic, body) {
  if (![...UPPER, 'outer'].includes(slot) || !pic?.box || !body?.box) return null;
  const b = pic.box, most = wide(body.box) * WIDE_MAX; if (wide(b) <= most + .5) return null;
  return {s: most / wide(b), from: (b.x0 + b.x1) / 2, to: (body.box.x0 + body.box.x1) / 2, y0: b.y0};
}
export const wornFits = (slot, pic, body) => !wornFault(slot, pic, body);

// ---------- 코디 ----------
// 입은 모습으로 볼 수 없는 까닭 하나. 없으면 null(아직 안 온 그림은 까닭이 아니다).
// list = [{id, slot, wear(입은 그림이 있나), body(기준 몸이 있나), pic(잰 입은 그림, 아직이면 없음)}], body = 잰 기준 몸(아직이면 없음).
// 윗옷(니트·셔츠·티셔츠 중 하나 이상)·하의가 있고 모든 옷에 몸과 맞는 입은 그림이 있어야 한다. 모자라면 lack의 자리 'top' = 윗옷, 'bottom' = 하의. 윗옷이 기본 무지티뿐이면(bare) 하의가 없어도 된다 — 그런 코디에서 못 그리는 옷은 부르는 쪽(life-wardrobe-flat.js)이 미리 뺀다. 신발이 없으면 기준 몸의 발 그대로(2026-12-20 사용자 요청), 신발이 있으면 신발의 입은 그림도 있어야 한다.
export function wornBlock(list, body = null, bare = false) {
  const of = (why, rows) => rows.length ? {why, ids: rows.map(x => x.id)} : null, lack = [!list.some(x => UPPER.includes(x.slot)) && 'top', !bare && !list.some(x => x.slot === 'bottom') && 'bottom'].filter(Boolean), bad = why => body ? list.filter(x => x.pic && wornFault(x.slot, x.pic, body) === why) : [];
  return of('none', list.filter(x => !x.wear)) || (lack.length ? {why: 'lack', slots: lack} : null) || (list.some(x => !x.body) ? {why: 'nobody'} : null) || (body && !bodyFits(body) ? {why: 'body'} : null) || of('big', bad('big')) || of('off', bad('off'));
}
// 그 까닭을 한 줄로. nameOf(옷 id) = 옷 이름, slotName = 자리 이름표(윗옷 'top'은 '상의').
export function wornSay(block, nameOf, slotName) {
  const names = (block?.ids || []).map(nameOf).filter(Boolean).join(', ');
  return {none: `입은 그림 없음: ${names}`, big: `그림이 몸보다 큼: ${names}`, off: `그림이 몸과 안 맞음: ${names}`, lack: `${(block?.slots || []).map(s => slotName[s] || (s === 'top' ? '상의' : s)).join('·')} 없음`, nobody: '기준 몸 그림 없음', body: '기준 몸 그림이 안 맞음', fail: '입은 그림을 불러오지 못했어요'}[block?.why] || '';
}
export const wornOrder = list => WORN_ORDER.flatMap(slot => list.filter(x => x.slot === slot));
// 보일 자리(그림 칸): 사람 자리(가로 250~750)만. 긴 겉옷·신발이 나가면 그만큼 넓힌다(가운데는 그대로).
export function wornView(body, boxes) {
  const all = [body, ...boxes], half = Math.min(WORN.mid, Math.max(250, ...all.map(b => Math.max(b.x1 - WORN.mid, WORN.mid - b.x0) + 10)));
  const y = Math.max(0, Math.min(...all.map(b => b.y0)) - 25), bottom = Math.min(WORN.h, Math.max(...all.map(b => b.y1)) + 25);
  return {x: WORN.mid - half, y, w: half * 2, h: bottom - y};
}
