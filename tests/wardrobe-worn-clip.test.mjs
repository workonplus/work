// 옷장 입은 모습에서 안의 옷 자르기·넣어 입기 계산(app/wardrobe-worn-clip.mjs, 요청 4862번) — 화면 없는 시험. 모두 코드로 그린 가짜 도형(한 칸 = 10, 100 × 150칸).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/wardrobe-worn-clip.mjs';
import {cutoutRgba} from '../app/wardrobe-cutout.mjs';
import {carryLay, cleanLay, layIn, putLay, sameLay} from '../app/wardrobe-lay-model.mjs';

const C = 100, R = 150, draw = (...boxes) => { const a = new Uint8Array(C * R); for (const [x, y, w, h, v = 255] of boxes) for (let j = y; j < y + h; j++) a.fill(v, j * C + x, j * C + x + w); return a; };
const ARMS = [[28, 34, 6, 45], [66, 34, 6, 45]], COAT = [...ARMS, [28, 34, 18, 18], [54, 34, 18, 18], [43, 29, 4, 8], [53, 29, 4, 8], [36, 34, 10, 52], [54, 34, 10, 52]];
const shows = (mask, x, y) => mask[y * C + x] === 255, all = (mask, want, points) => { for (const [x, y, why] of points) assert.equal(shows(mask, x, y), want, `${why} (${x}, ${y})`); };
const OUT = [[30, 32, '어깨선 위'], [35, 65, '왼팔과 몸통 사이'], [65, 65, '오른팔과 몸통 사이'], [31, 80, '소매 끝'], [26, 50, '옆선 바깥'], [33, 90, '밑단 아래 왼쪽 바깥'], [67, 90, '밑단 아래 오른쪽 바깥']];

test('열린 겉옷: 앞자리·목 위·밑단 아래 가운데만 남고 어깨·소매 틈·소매 끝·옆은 잘린다', () => {
  const mask = m.coverMask(draw(...COAT), C, R); all(mask, false, OUT); all(mask, true, [[50, 40, '앞자리'], [47, 60, '앞자리 왼쪽 끝'], [52, 80, '앞자리 오른쪽 끝'], [50, 30, '깃 사이'], [50, 90, '밑단 아래 가운데'], [40, 88, '밑단 아래 앞판 밑'], [45, 60, '앞판 안쪽으로 파고든 한 칸']]);
});
test('앞이 닫힌 겉옷: 밑단 아래만. 팔과 몸통 사이 틈을 열린 앞으로 보지 않는다', () => {
  const mask = m.coverMask(draw(...ARMS, [28, 34, 44, 18], [43, 29, 14, 5], [36, 34, 28, 52]), C, R); all(mask, false, OUT); all(mask, true, [[50, 88, '밑단 아래']]); assert.equal(shows(mask, 50, 27), false, '목까지 닫힌 겉옷은 깃 위로도 안 보임'); assert.ok(m.coverShape(draw([36, 34, 28, 52]), C, R).open.every(x => !x));
});
test('견디는 그림: 좁게 열림·한쪽으로 치우침·뒷깃이 가로지름(모자·선 깃)·가운데 단추 하나·늘어진 끈·한쪽 앞판이 짧음·짧은 겉옷에 긴 소매', () => {
  const body = (l, r, h = 52) => [...ARMS, [28, 34, 44 - 28 + 2, 14], [54, 34, 18, 14], [36, 34, l - 36, h], [r, 34, 64 - r, h]];
  all(m.coverMask(draw(...body(49, 50)), C, R), true, [[49, 60, '한 칸만 열림']]);
  const side = m.coverMask(draw(...body(40, 45), [45, 34, 10, 14]), C, R); all(side, true, [[42, 60, '왼쪽으로 치우침']]); all(side, false, [OUT[1], OUT[2]]);
  const hood = m.coverMask(draw(...COAT, [40, 25, 20, 6]), C, R); all(hood, true, [[50, 45, '뒷깃 아래 앞자리']]); all(hood, false, OUT);
  const button = m.coverMask(draw(...COAT, [46, 55, 8, 2]), C, R); all(button, true, [[50, 45, '단추 위'], [50, 70, '단추 아래']]); all(button, false, OUT);
  const string = m.coverMask(draw(...COAT, [49, 36, 1, 20]), C, R); all(string, true, [[47, 45, '끈 왼쪽'], [52, 45, '끈 오른쪽']]);
  const short = m.coverMask(draw(...ARMS, [28, 34, 18, 18], [54, 34, 18, 18], [36, 34, 10, 49], [54, 34, 10, 52]), C, R); all(short, true, [[50, 84, '한쪽이 끝난 뒤의 앞자리'], [40, 85, '짧은 앞판 밑']]); all(short, false, [[35, 70, '왼쪽 틈'], [33, 84, '왼쪽 바깥']]);
  const crop = m.coverMask(draw(...ARMS, [28, 34, 18, 18], [54, 34, 18, 18], [36, 34, 10, 30], [54, 34, 10, 30]), C, R); all(crop, true, [[50, 70, '짧은 겉옷 밑'], [40, 70, '앞판 밑']]); all(crop, false, [[35, 70, '소매 옆'], [65, 60, '틈']]);
  assert.equal(m.coverMask(new Uint8Array(C * R), C, R), null, '빈 그림은 자르지 않음');
});
test('몸: 옷이 덮은 팔·몸통에서 가늘게 남은 살만 감추고, 반팔 아래 팔·손·목은 그대로', () => {
  const body = draw([40, 8, 20, 20], [45, 26, 10, 8], [29, 33, 42, 12], [29, 34, 7, 55], [64, 34, 7, 55], [37, 34, 26, 50], [38, 84, 10, 60], [52, 84, 10, 60]), pants = draw([37, 68, 26, 70]);
  const long = m.bodyMask(body, [draw([28, 34, 6, 45], [66, 34, 6, 45], [28, 34, 44, 12], [37, 34, 26, 48]), pants], C, R); all(long, false, [[34, 60, '소매 안쪽 맨팔'], [65, 60, '오른쪽 맨팔']]); all(long, true, [[50, 15, '얼굴'], [50, 33, '목'], [31, 85, '손'], [67, 85, '오른손']]);
  const tee = draw([28, 32, 44, 14], [28, 34, 9, 20], [63, 34, 9, 20], [36, 34, 28, 48]); assert.equal(m.bodyMask(body, [tee, pants], C, R), null, '반팔은 감출 것이 없음');
});
test('넣은 셔츠: 허리에서 바지 폭까지 좁아지고 허리 아래 몸통은 없으며 소매는 그대로', () => {
  const shirt = draw([28, 34, 5, 45], [67, 34, 5, 45], [28, 32, 44, 18], [35, 34, 30, 47]), pants = draw([38, 68, 24, 10], [37, 75, 26, 60]), plan = m.tuckPlan(shirt, pants, C, R), got = m.tuckAlpha(shirt, plan, C, R), on = (x, y) => got[y * C + x] > 0;
  assert.equal(plan.waist, 680); assert.ok(plan.l < .85 && plan.l > .75 && Math.abs(plan.l - plan.r) < .01);
  assert.ok(on(50, 60) && on(50, 69) && on(39, 67) && on(30, 75) && on(69, 75)); for (const [x, y] of [[36, 68], [63, 68], [50, 76], [36, 79], [63, 79]]) assert.equal(on(x, y), false, `${x}, ${y}`); assert.ok(on(35, 58), '허리 위쪽은 그대로');
  assert.equal(m.tuckPlan(shirt, new Uint8Array(C * R), C, R), null);
});
test('바지 앞 허리선: 안쪽이 그려진 그림에서만 찾고, 민무늬 바지는 건드리지 않는다', () => {
  const lines = low => Array.from({length: 23}, (_, i) => { const x = 380 + 240 * (i + 1) / 24, u = Math.abs(x - 500) / 120, rim = Math.round(22 - 16 * u * u); return {x, top: 686, lum: Array.from({length: 60}, (_, y) => (y < 2 || (low && (y === rim || y === rim + 1)) ? 30 : 150))}; });
  const got = m.frontRim(lines(true), [380, 620]); assert.ok(Math.abs(got.mid - 708) < 3, String(got.mid)); assert.ok(got.end < got.mid - 8); assert.equal(m.frontRim(lines(false), [380, 620]), null); assert.equal(m.frontRim([], [380, 620]), null);
});
test('어느 옷을 넣나(셔츠 줄의 옷만, 티셔츠는 아님), 그리는 차례(셔츠 안쪽 티셔츠도 함께)', () => {
  const row = slot => ({id: slot, slot}), P = row('bottom');
  assert.equal(m.tuckable([row('shirt'), P]), 'shirt'); assert.equal(m.tuckable([row('knit'), row('shirt'), row('tee'), P]), 'shirt'); assert.equal(m.tuckable([row('knit'), row('tee'), P]), null, '셔츠 없음 — 티셔츠는 넣입 대상 아님');
  assert.equal(m.tuckable([row('shirt')]), null, '하의 없음'); assert.equal(m.tuckable([row('knit'), P]), null); assert.equal('isShirt' in m, false);
  const rows = ['shoes', 'bottom', 'tee', 'shirt', 'knit', 'outer'].map(row), order = id => m.tuckOrder(rows, id).map(x => x.slot);
  assert.deepEqual(order('shirt'), ['tee', 'shirt', 'shoes', 'bottom', 'knit', 'outer']); assert.deepEqual(order(null), rows.map(x => x.slot));
});
test('저장: 놓은 자리와 함께 적히고, 옷을 바꿔도 이어지며, 옛 값은 빼 입기', () => {
  const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, lay = {seed: 4, at: {[U(1)]: [40, 50, 5]}, z: [U(1)]};
  assert.equal('tuck' in cleanLay(lay), false); assert.equal(cleanLay({...lay, tuck: true}).tuck, true); for (const v of [false, 1, 'true', null]) assert.equal('tuck' in cleanLay({...lay, tuck: v}), false);
  assert.equal(sameLay(lay, {...lay, tuck: true}), false); assert.equal(sameLay(lay, {...lay, tuck: false}), true);
  for (const after of [{shirt: [U(2)]}, {shirt: [U(1)], bottom: [U(3)]}]) assert.equal(carryLay({...lay, tuck: true}, {shirt: [U(1)]}, after).tuck, true); assert.equal(carryLay({seed: 1, tuck: true}, {}, {shirt: [U(1)]}).tuck, true); assert.equal('tuck' in carryLay(lay, {shirt: [U(1)]}, {shirt: [U(2)]}), false);
  assert.deepEqual(layIn({lays: putLay({}, [U(1)], {seed: 2, tuck: true})}, [U(1)]), {seed: 2, tuck: true});
});
test('조끼(소매 없는 겉옷): 암홀 밖 이너 소매는 손목까지 보이고, 몸판 뒤·밑단 바깥 몸통 옆은 그대로 가린다', () => {
  const VEST = [[43, 29, 4, 8], [53, 29, 4, 8], [36, 34, 10, 52], [54, 34, 10, 52]], mask = m.coverMask(draw(...VEST), C, R);
  all(mask, true, [[31, 40, '왼쪽 이너 어깨 끝'], [31, 60, '왼팔 이너 소매'], [31, 78, '왼쪽 손목 소매'], [68, 60, '오른팔 이너 소매'], [35, 65, '팔과 몸판 사이'], [50, 40, '앞자리']]);
  all(m.coverMask(draw(...COAT), C, R), false, [[31, 78, '같은 자리라도 긴 소매 겉옷이면 가림'], [35, 65, '긴 소매 겉옷의 팔과 몸통 사이']]);
  const shape = m.coverShape(draw(...VEST), C, R); assert.ok(shape.arms.l && shape.arms.r, '양쪽 다 소매 없음'); assert.equal(m.coverShape(draw(...COAT), C, R).arms.l, null, '긴 소매 겉옷은 지금처럼 가림');
});
test('조끼 그림에 지운 소매의 가는 테두리가 남아도 소매로 보지 않아 이너 소매가 보이고, 진짜 긴 소매는 그대로 가린다', () => {
  const VEST = [[43, 29, 4, 8], [53, 29, 4, 8], [36, 34, 10, 52], [54, 34, 10, 52]], LINES = [[27, 36, 1, 48], [72, 36, 1, 48]];
  all(m.coverMask(draw(...VEST, ...LINES), C, R), true, [[31, 60, '왼팔 이너 소매'], [31, 78, '왼쪽 손목 소매'], [68, 60, '오른팔 이너 소매'], [68, 78, '오른쪽 손목 소매']]);
  all(m.coverMask(draw(...COAT, ...LINES), C, R), false, OUT);
});
test('반소매 겉옷: 소매 끝 아래로만 이너 소매가 보이고, 소매 안은 가린다', () => {
  const mask = m.coverMask(draw([28, 34, 6, 12], [66, 34, 6, 12], [28, 34, 18, 12], [54, 34, 18, 12], [43, 29, 4, 8], [53, 29, 4, 8], [36, 34, 10, 52], [54, 34, 10, 52]), C, R);
  all(mask, false, [[26, 40, '반소매 바깥(옆선 밖)'], [74, 40, '오른쪽 반소매 바깥']]); all(mask, true, [[31, 60, '반소매 아래 이너 소매'], [69, 70, '오른쪽 아래']]);
});
test('얼굴·손 맨 위: 턱 위 얼굴과 몸에서 떨어진 손끝만 고르고, 옷이 덮었을 때만 다시 올린다', () => {
  // 머리(넓은 얼굴 → 좁은 턱) · 목 · 어깨와 몸통 · 떨어져 내려온 두 팔(손끝 y 89) · 다리
  const body = draw([40, 8, 20, 14], [43, 22, 14, 3], [46, 25, 8, 6], [30, 31, 40, 10], [37, 41, 26, 45], [28, 34, 6, 56], [66, 34, 6, 56], [38, 86, 10, 58], [52, 86, 10, 58]);
  const front = m.frontMask(body, C, R), on = (x, y) => front[y * C + x] === 255;
  assert.ok(on(50, 10) && on(41, 15), '얼굴'); assert.equal(on(50, 27), false, '목은 옷(깃·터틀넥) 아래'); assert.equal(on(50, 60), false, '몸통');
  assert.ok(on(30, 85) && on(69, 89), '손끝'); assert.equal(on(30, 50), false, '팔 위쪽은 소매 아래'); assert.equal(on(40, 120), false, '다리');
  const collar = draw([40, 20, 20, 12]), pants = draw([37, 70, 26, 70]); assert.equal(m.frontOver(front, [collar]), front, '깃이 턱을 덮으면 올림'); assert.equal(m.frontOver(front, [pants]), null, '덮은 데 없으면 그리지 않음');
  const stuck = draw([40, 8, 20, 14], [46, 25, 8, 6], [30, 31, 40, 10], [37, 41, 26, 45], [28, 34, 9, 56], [63, 34, 9, 56], [37, 86, 10, 58], [53, 86, 10, 58]); const s = m.frontMask(stuck, C, R); assert.equal(s[85 * C + 30], 0, '몸에 붙은 손은 찾지 않음');
  assert.equal(m.frontMask(new Uint8Array(C * R), C, R), null);
});
// 소매 끝(설계 3-3 '손목·손'): 손끝은 y 87(빈 줄 88). 소매는 [왼쪽, 폭, 끝줄].
const HANDS = draw([41, 6, 18, 20], [45, 26, 10, 6], [30, 32, 40, 13], [30, 45, 6, 43], [64, 45, 6, 43], [38, 45, 24, 41], [38, 86, 10, 58], [52, 86, 10, 58]);
const sleeved = (l, r = l, torso = 80, half = 13) => draw([28, 34, 44, 10], [28, 34, 8, l - 34], [64, 34, 8, r - 34], [50 - half, 34, half * 2, torso - 34]);
const liftOf = (top, rest = []) => { const f = m.frontMask(HANDS, C, R, [top], rest); return [31, 67].map(x => { let y = 60; while (y < R && !f[y * C + x]) y++; return y; }); };
test('손 맨 위: 소매가 손등까지 오면 손은 소매 끝선 아래만 올린다(끝단을 덮지 않음). 좌우 길이가 달라도 저마다', () => {
  assert.deepEqual(liftOf(sleeved(81)), [82, 82]); assert.deepEqual(liftOf(sleeved(79, 82)), [80, 83]); assert.deepEqual(liftOf(sleeved(74)), [77, 77], '손목에서 끝난 소매는 손 전체'); assert.deepEqual(liftOf(sleeved(50)), [77, 77], '반팔');
  assert.deepEqual(liftOf(sleeved(81), [draw([28, 70, 44, 60])]), [81, 81], '바지가 손을 덮으면 소매 끝에 바로 이어 올린다');
});
test('소매 끝선: 몸판이 소매에 붙어 더 아래로 내려가도(긴 코트) 소매 끝을 몸판 밑단으로 보지 않고, 골지 끝단이 좁아도 끝단까지 소매다', () => {
  assert.deepEqual(liftOf(sleeved(81, 81, 120, 16)), [82, 82], '긴 코트'); assert.deepEqual(liftOf(sleeved(81, 81, 81, 16)), [82, 82], '밑단이 같은 겉옷');
  assert.deepEqual(liftOf(draw([28, 34, 44, 10], [26, 34, 11, 44], [63, 34, 11, 44], [29, 78, 6, 4], [65, 78, 6, 4], [37, 34, 26, 46])), [83, 83], '골지 끝단');
});
test('소매 줄이기: 손이 60칸 나와 있으면 그대로, 손가락까지 덮으면 그만큼만 올리고(한쪽씩) 끝단은 모양 그대로·어깨는 제자리', () => {
  const by = top => { const t = m.sleeveTrim(top, HANDS, C, R); return t && [t.l, t.r].map(x => x && Math.round(x.by)); };
  assert.equal(by(sleeved(76)), null); assert.equal(by(sleeved(82)), null); assert.deepEqual(by(sleeved(85)), [30, 30]); assert.deepEqual(by(sleeved(80, 92)), [null, 100]); assert.equal(by(sleeved(50)), null, '반팔'); assert.deepEqual(by(sleeved(86, 86, 120, 16)), [40, 40], '긴 코트');
  assert.equal(m.sleeveTrim(sleeved(86), draw([40, 8, 20, 14], [46, 25, 8, 6], [28, 31, 44, 59], [38, 86, 24, 58]), C, R), null, '손을 못 찾는 몸');
  const t = m.sleeveTrim(sleeved(85), HANDS, C, R).l; assert.equal(m.trimFrom(t, 400), 400); for (const y of [765, 790, 820]) assert.equal(m.trimFrom(t, y), y + 30); let was = -1; for (let y = 0; y < 1500; y += 5) { const at = m.trimFrom(t, y); assert.ok(at > was); was = at; }
  assert.ok(t.inner.every(x => x >= 34 && x <= 37), '소매와 몸판의 경계'); const coat = m.sleeveTrim(sleeved(86, 86, 120, 16), HANDS, C, R).l; assert.equal(coat.body, 34); assert.equal(m.trimUnder(coat, 1300), 1300);
});
test('겹쳐 입기: 안쪽 소매가 더 길어도 겉옷 소매 끝선 밖으로 안 나오고, 밑단 아래 몸통은 그대로 보인다', () => {
  const mask = m.sleeveUnder(new Uint8Array(C * R).fill(255), sleeved(79), HANDS, C, R); all(mask, false, [[31, 80, '왼손 자리'], [36, 84, '소매 안쪽 옆'], [67, 80, '오른손 자리']]); all(mask, true, [[31, 78, '소매 속'], [45, 85, '밑단 아래 몸통']]);
});
// 폭이 줄마다 바뀌는 몸: [줄, 폭] 사이를 고르게 잇는다(가운데 50, 줄은 다음 점 앞까지). 팔·다리는 네모로 더한다.
const outline = points => points.slice(1).flatMap(([y1, w1], i) => { const [y0, w0] = points[i]; return Array.from({length: y1 - y0}, (_, j) => { const w = Math.round((w0 + (w1 - w0) * j / (y1 - y0)) / 2) * 2; return [50 - w / 2, y0 + j, w, 1]; }); });
const LIMBS = [[30, 45, 6, 45], [64, 45, 6, 45], [37, 45, 26, 41], [38, 86, 10, 58], [52, 86, 10, 58]];
// 저마다 턱(이 줄 위까지 얼굴)과 어깨(이 줄부터 몸)가 정해진 가짜 몸. 머리와 어깨 사이는 목(깃이 놓일 자리)이다.
const PEOPLE = [
  ['각진 어깨', draw([41, 6, 18, 20], [45, 26, 10, 6], [38, 32, 24, 2], [30, 34, 40, 11], ...LIMBS), [8, 25], [27, 31]],
  ['완만한 어깨', draw(...outline([[10, 6], [13, 14], [17, 16], [24, 16], [29, 10], [33, 10], [38, 32], [42, 36], [45, 38]]), ...LIMBS), [12, 27], [30, 34]],
  ['넓은 단발(목이 보임)', draw(...outline([[9, 14], [13, 24], [27, 26], [28, 26]]), [45, 28, 10, 5], ...outline([[33, 14], [38, 32], [42, 36], [45, 38]]), ...LIMBS), [10, 27], [29, 33]],
  ['어깨를 덮은 긴 머리(목이 안 보임)', draw(...outline([[8, 12], [12, 22], [33, 24]]), ...outline([[33, 26], [38, 34], [42, 38], [45, 40]]), ...LIMBS), [10, 25], [30, 36]],
  ['어깨 앞에서 조금 좁아지는 긴 머리', draw(...outline([[8, 12], [12, 24], [26, 24], [32, 21], [33, 21]]), ...outline([[33, 26], [38, 34], [42, 38], [45, 40]]), ...LIMBS), [10, 25], [30, 36]]
];
for (const [name, body, face, neck] of PEOPLE) test(`얼굴 맨 위(${name}): 얼굴은 옷 위로 올리고 깃이 놓이는 목·어깨는 올리지 않는다`, () => {
  const front = m.frontMask(body, C, R); assert.ok(front); for (let y = face[0]; y <= face[1]; y++) assert.equal(front[y * C + 50], 255, `얼굴 ${y}`);
  for (let y = neck[0]; y < 60; y++) assert.equal(front[y * C + 50], 0, `목·몸통 ${y}`); assert.equal(front[88 * C + 32], 255, '손');
});
test('얼굴 맨 위: 머리와 어깨를 가를 수 없는 그림은 얼굴을 올리지 않고 손만 올린다', () => {
  const front = m.frontMask(draw([40, 8, 20, 37], ...LIMBS), C, R); assert.equal(front[15 * C + 50], 0); assert.equal(front[88 * C + 32], 255);
});
test('몸 그림에 떨어진 무늬·점·선: 받을 때 거르는 길(wardrobe-cutout.mjs)을 지나면 양손을 찾고, 가장자리 옅은 칸은 그대로', () => {
  const person = [[41, 6, 18, 20], [45, 26, 10, 6], [30, 32, 40, 13], ...LIMBS, [40, 6, 1, 20, 90], [39, 6, 1, 20, 12]], clean = draw(...person), dirty = draw(...person, [83, 130, 5, 6, 131], [10, 120, 1, 1], [5, 20, 1, 60], [72, 60, 2, 2]);
  const hands = a => { const f = m.frontMask(a, C, R); return [32, 67].map(x => f[88 * C + x] === 255); }; assert.deepEqual(hands(dirty), [false, false], '거르지 않으면 무늬를 손끝으로 잡는다');
  const rgba = new Uint8ClampedArray(C * R * 4); dirty.forEach((v, i) => { rgba[i * 4 + 3] = v; }); assert.ok(cutoutRgba(rgba, C, R) > 0);
  const got = Uint8Array.from(dirty, (_, i) => rgba[i * 4 + 3]); assert.deepEqual(got, clean); assert.deepEqual(hands(got), [true, true]);
});
test('손 맨 위: 손 바로 위에서 팔이 몸통에 붙은 몸은 떨어진 손만 올리고 허리·몸통은 옷 아래에 둔다', () => {
  const front = m.frontMask(draw([41, 6, 18, 20], [45, 26, 10, 6], [30, 32, 40, 52], [30, 84, 6, 6], [64, 84, 6, 6], [38, 84, 24, 60]), C, R), on = (x, y) => front[y * C + x] === 255;
  assert.ok(on(32, 88) && on(67, 88), '손'); for (const y of [81, 83, 88]) assert.equal(on(50, y), false, `허리 ${y}`); assert.equal(on(32, 82), false, '몸통에 붙은 팔');
});
test('바지 밑단: 신발이 어떻게 생겼든 바지는 그림 그대로이고, 발바닥보다 내려간 밑단만 자른다', () => {
  const body = draw([40, 8, 20, 20], [37, 30, 26, 110], [38, 140, 10, 6], [52, 140, 10, 6]);
  assert.equal(m.hemMask.length, 4, '신발은 보지 않는다(바지·몸·칸 수만)'); assert.equal(m.hemMask(draw([37, 70, 26, 74]), body, C, R), null, '신발 등을 덮는 밑단은 자를 것 없음');
  const hem = m.hemMask(draw([37, 70, 26, 80]), body, C, R), on = (x, y) => hem[y * C + x] === 255; for (const x of [38, 44, 50, 60]) { assert.ok(on(x, 120) && on(x, 145), `발바닥까지는 그대로 ${x}`); assert.equal(on(x, 147), false, `발바닥 아래 ${x}`); }
});
test('목 빈틈: 목보다 넓게 파인 깃과 목 사이 빈칸만 고르고, 어깨 위 하늘·목·옷은 고르지 않는다', () => {
  const body = draw([42, 8, 16, 18], [46, 26, 8, 8], [33, 32, 34, 60]), knit = draw([30, 30, 12, 50], [58, 30, 12, 50], [30, 36, 40, 44]);
  const gap = m.neckGap(body, [knit], C, R), on = (x, y) => gap?.[y * C + x] === 255;
  assert.ok(on(43, 30) && on(56, 31), '목 양옆 빈틈'); assert.equal(on(50, 32), false, '목'); assert.equal(on(43, 28), false, '깃 위(어깨 위 하늘)'); assert.equal(on(35, 40), false, '옷');
  assert.equal(m.neckGap(body, [draw([30, 32, 40, 48])], C, R), null, '깃이 목에 붙으면 메울 것 없음');
});

// 신발 속 발(3-3 '발목'): 발목 폭 6, 발은 바깥으로 벌어진다(왼발 34~46, 오른발 54~66), 발가락 끝은 발목보다 좁다. 신발이 있으면 신발 밖으로 맨발이 안 나온다.
const LEGS = [[38, 60, 8, 62], [40, 122, 6, 12], [38, 134, 8, 2], [36, 136, 10, 2], [34, 138, 10, 5], [37, 143, 4, 1], [54, 60, 8, 62], [54, 122, 6, 12], [54, 134, 8, 2], [54, 136, 10, 2], [56, 138, 10, 5], [59, 143, 4, 1]], both = boxes => boxes.flatMap(([x, y, w, h]) => [[x, y, w, h], [100 - x - w, y, w, h]]);
const FOOTWEAR = [
  ['목이 짧고 위가 평평한 워커', both([[37, 138, 11, 2], [36, 140, 12, 2], [33, 142, 14, 5]]), 138],
  ['낮은 운동화(가운데 혀가 높음)', both([[41, 135, 4, 4], [38, 139, 9, 2], [35, 141, 12, 5]]), 139],
  ['발목이 높은 신발', both([[39, 118, 8, 20], [37, 138, 10, 4], [33, 142, 14, 5]]), 118],
  ['발등이 파인 신발', both([[36, 136, 2, 5], [46, 136, 2, 5], [35, 141, 13, 5]]), 136],
  ['발보다 작은 신발', both([[39, 137, 8, 5]]), 137],
  ['발보다 큰 신발', both([[33, 136, 15, 10]]), 136]
];
for (const [name, boxes, top] of FOOTWEAR) test(`신발 속 발(${name}): 신발 밖으로 맨발이 안 나오고, 발목과 신발 사이는 비지 않는다`, () => {
  const body = draw(...LEGS), shoes = draw(...boxes), mask = m.footMask(body, shoes, C, R), seen = (x, y) => body[y * C + x] > 0 && (!mask || mask[y * C + x] > 0);
  for (let y = top; y < R; y++) for (const [a, b] of [[0, 50], [50, 100]]) { const at = []; for (let x = a; x < b; x++) if (shoes[y * C + x]) at.push(x); for (let x = a; x < b; x++) if (seen(x, y)) assert.ok(at.length && x >= at[0] && x <= at.at(-1), `신발 밖 맨발 (${x}, ${y})`); }
  for (const x of [42, 57]) for (let y = 60; y < 141; y++) assert.ok(seen(x, y) || shoes[y * C + x], `발목 빈틈 (${x}, ${y})`);
  for (const [x, y] of [[40, 125], [45, 125], [39, 100], [61, 100]]) if (y < top) assert.ok(seen(x, y), `다리는 그대로 (${x}, ${y})`);
});
test('신발 속 발: 바짓단이 발목을 덮은 줄에서는 바지 밖으로 벌어진 발등도 가리고, 바지가 안 닿는 줄은 신발 입구까지', () => {
  const body = draw(...LEGS), shoes = draw(...both([[36, 139, 11, 4], [33, 143, 14, 4]])), feet = pants => { const f = m.footMask(body, shoes, C, R, pants); return (x, y) => f[y * C + x] > 0; };
  const long = feet(draw(...both([[37, 70, 10, 67]]))); assert.equal(long(36, 136), false, '바짓단 옆 발등'); assert.ok(long(42, 136) && long(36, 138), '발목, 바짓단 아래 발등'); assert.ok(feet(draw(...both([[37, 70, 10, 20]])))(36, 136), '짧은 바지');
});
test('신발 속 발: 발등이 신발 입구보다 먼저 벌어지면 입구 폭까지만, 좌우는 따로, 신발이 없으면 맨발 그대로', () => {
  const body = draw(...LEGS), left = m.footMask(body, draw([39, 138, 8, 4], [33, 142, 14, 5]), C, R), on = (x, y) => left[y * C + x] > 0;
  assert.equal(on(36, 137), false, '입구 밖 발등'); assert.ok(on(42, 137), '입구 안 발목'); assert.ok(on(64, 139) && on(63, 137), '신발 없는 쪽 발은 그대로');
  assert.equal(m.footMask(body, null, C, R), null); assert.equal(m.footMask(body, new Uint8Array(C * R), C, R), null);
  const bare = draw([38, 60, 8, 80], [54, 60, 8, 80]); assert.equal(m.footMask(bare, draw(...both([[35, 136, 13, 10]])), C, R), null, '나온 발이 없으면 자를 것 없음');
});

// 허리 그림: 세로줄마다 밝기. 선 = [맨 위에서 가운데 깊이, 옆 끝 깊이, 어둡기(0~1), 굵기]. 옆 끝에서 만나는 선만 앞 허리선이고(뒤 허리단이 보임), 끝까지 떨어진 선은 허리단 아래 선이다.
const waist = (strokes, {top = () => 700, base = 150, skip = () => false} = {}) => Array.from({length: 45}, (_, i) => { const x = 370 + 260 * (i + 2) / 48, u = Math.abs(x - 500) / 130; return {x, top: Math.round(top(u)), lum: Array.from({length: 58}, (_, y) => { let v = y < 3 ? .75 : 0; if (!skip(i)) for (const [mid, end, dark, thick = 2] of strokes) if (Math.abs(y - (mid - (mid - end) * u * u)) <= thick / 2) v = Math.max(v, dark); return base * (1 - v); })}; });
const FULL_BAND = [[5, 5, .3, 1], [30, 22, .75]];
test('앞 허리선: 허리단 아래 선·박음질·고리만 있는 바지는 찾지 않는다(앞 허리단이 맨 위)', () => {
  const curved = {top: u => 710 - 6 * u * u};
  for (const [why, lines] of [['검은 아래 선', waist(FULL_BAND, curved)], ['짙은 바지', waist(FULL_BAND, {...curved, base: 45})], ['두꺼운 허리단', waist([[36, 32, .7]])], ['옅은 아래 선', waist([[28, 20, .3]])], ['옆이 많이 좁은 허리단', waist([[30, 13, .75]])], ['고무줄 바지', waist([])]]) assert.equal(m.frontRim(lines, [370, 630]), null, why);
});
test('앞 허리선: 뒤 허리단이 보이는 바지는 허리단 아래 선이 더 진해도 옆 끝에서 만나는 선을 찾고, 선을 따라간다', () => {
  for (const [why, depth, options] of [['밝은 바지', 13, {}], ['짙은 바지', 18, {base: 45}], ['위가 볼록', 19, {top: u => 705 + 5 * u * u}], ['얕은 틈', 9, {}], ['고리가 가린 줄', 14, {skip: i => i % 12 < 3}], ['작은 사본처럼 옅은 선', 14, {dark: .3}]]) {
    const got = m.frontRim(waist([[5, 5, .15, 1], [depth, 1, options.dark || .7], [depth + 28, 28, .85]], options), [370, 630]), top = options.top || (() => 700); assert.ok(got, why);
    for (const {x, y} of got.points) { const u = Math.abs(x - 500) / 130; assert.ok(Math.abs(y - (top(u) + depth - (depth - 1) * u * u)) <= 3, `${why} (${x}, ${y})`); }
    assert.ok(Math.abs(got.end - top(1)) <= 5, `${why}: 옆 끝에서 만남`);
  }
});
test('어깨 위로 얇게 남은 몸: 윤곽선 두께만큼은 감추고, 목·넓게 드러난 어깨·민소매 팔·허리 맨살은 그대로', () => {
  // 목 폭 10, 어깨는 y 33. 옷이 한 칸 낮으면 한 칸이 남는다
  const body = draw([41, 6, 18, 20], [45, 26, 10, 8], [30, 33, 40, 13], ...LIMBS), pants = draw([37, 70, 26, 70]), low = y => draw([29, y, 42, 12], [29, y, 7, 50], [64, y, 7, 50], [36, y, 28, 34]);
  const seen = (...worn) => { const f = m.bodyMask(body, worn, C, R); return (x, y) => !f || f[y * C + x] > 0; }, shirt = seen(low(34), pants);
  for (const x of [32, 38, 42, 57, 62, 68]) assert.equal(shirt(x, 33), false, `어깨 윤곽 ${x}`); for (const [x, y] of [[50, 30], [46, 32], [53, 33], [50, 15]]) assert.ok(shirt(x, y), `목·얼굴 (${x}, ${y})`); assert.ok(shirt(50, 69), '허리 맨살 한 줄');
  const round = seen(draw([29, 34, 15, 12], [56, 34, 15, 12], [36, 40, 28, 34]), pants); assert.ok(round(43, 33) && round(56, 33) && round(50, 36), '라운드 목선이 시작되는 자리'); assert.equal(round(36, 33), false, '라운드 옷의 어깨 윤곽');
  const wide = seen(low(36), pants); for (const x of [32, 38, 62]) assert.ok(wide(x, 34), `크게 드러난 어깨 ${x}`);
  const vest = seen(draw([38, 33, 5, 40], [57, 33, 5, 40], [38, 45, 24, 26]), pants); for (const [x, y] of [[32, 33], [35, 40], [67, 33], [50, 38]]) assert.ok(vest(x, y), `민소매 맨살 (${x}, ${y})`);
});

// 목 둘레(기준 몸: 목 폭 10, 어깨로 넓어지는 줄 33). 셔츠 깃은 겉옷 깃보다 높고 넓다(줄 30부터, 43~57).
const ROUND = [...ARMS, [28, 34, 16, 12], [56, 34, 16, 12], [36, 40, 28, 40], [43, 36, 2, 5], [55, 36, 2, 5]], TURTLE = [...ARMS, [28, 34, 44, 12], [36, 40, 28, 40], [43, 32, 14, 4]], COLLARS = top => [...ARMS, [28, 34, 18, 18], [54, 34, 18, 18], [41, top, 5, 34 - top + 2], [54, top, 5, 34 - top + 2], [36, 34, 10, 52], [54, 34, 10, 52]];
test('겉옷 깃: 안의 깃은 깃 위·바깥으로 안 나오고, 깃 사이와 앞자리에서는 그대로 보인다(깃 높이마다)', () => {
  for (const top of [28, 31, 33]) { const mask = m.coverMask(draw(...COLLARS(top)), C, R, {collared: true}); all(mask, false, [[43, top - 2, '왼쪽 깃 위'], [56, top - 2, '오른쪽 깃 위'], [40, top, '왼쪽 깃 바깥'], [59, top, '오른쪽 깃 바깥'], [47, top - 2, '목 옆 깃보다 위']]); all(mask, true, [[47, top + 1, '깃 사이 왼쪽'], [52, top + 1, '깃 사이 오른쪽'], [50, 40, '앞자리'], [50, 60, '앞자리 아래']]); }
});
test('깃 없는 라운드 니트: 셔츠 깃이 목선 위로 그대로 선다', () => { all(m.coverMask(draw(...ROUND), C, R), true, [[44, 32, '왼쪽 깃'], [55, 32, '오른쪽 깃'], [50, 36, '목선 안'], [47, 38, '목선 안 왼쪽']]); });
test('목을 감싼 옷(터틀넥·끝까지 올린 집업): 안의 깃이 목 위에 안 보인다. 집업을 열면 깃 사이로만', () => {
  for (const [why, boxes, x] of [['터틀넥', TURTLE, 47], ['높은 터틀넥', [...TURTLE, [45, 28, 10, 5]], 44], ['올린 집업', [...TURTLE, [43, 29, 3, 4], [54, 29, 3, 4]], 50]]) { const mask = m.coverMask(draw(...boxes), C, R); all(mask, false, [[42, 31, `${why} 왼쪽`], [57, 31, `${why} 오른쪽`], [50, 27, `${why} 위`], [x, 30, `${why} 목 옆`]]); all(mask, true, [[50, 82, `${why} 밑단 아래`]]); }
  const zip = m.coverMask(draw(...COLLARS(30)), C, R); all(zip, false, [[43, 28, '열린 집업 깃 위']]); all(zip, true, [[50, 40, '열린 집업 앞자리']]);
});
test('겉옷 깃보다 높은 터틀넥은 겉옷 안에서도 목 앞이 잘리지 않는다', () => {
  const coat = draw(...COLLARS(32)), inner = m.neckOf(draw(...TURTLE, [45, 28, 10, 5]), C, R).wrap; assert.equal(inner, 28); assert.equal(m.neckOf(draw(...ROUND), C, R), null);
  all(m.coverMask(coat, C, R, {collared: true, inner}), true, [[50, 29, '터틀넥 앞'], [47, 29, '터틀넥 옆']]); all(m.coverMask(coat, C, R, {collared: true, inner}), false, [[50, 26, '그 위'], [40, 30, '겉옷 깃 바깥']]); all(m.coverMask(coat, C, R, {collared: true}), false, [[47, 29, '셔츠 깃']]);
});

// 모자·소품은 몸에 걸친 옷이 아니다: 어깨·팔·목을 재는 계산은 있으나 없으나 같다(요청 4885번 검증).
test('어깨 윤곽: 바지·신발과 함께 입어도 어깨 높이는 윗옷만으로 재고, 윗옷이 없으면 감출 어깨도 없다', () => {
  const body = draw([41, 6, 18, 20], [45, 26, 10, 8], [30, 33, 40, 13], ...LIMBS), shirt = draw([29, 34, 42, 12], [29, 34, 7, 50], [64, 34, 7, 50], [36, 34, 28, 34]), pants = draw([37, 70, 26, 70]), tall = draw([37, 5, 26, 135]);
  const shown = (worn, tops) => { const f = m.bodyMask(body, worn, C, R, tops); return [32, 38, 62, 68].map(x => !f || f[33 * C + x] > 0); };
  assert.deepEqual(shown([shirt, pants], [shirt]), [false, false, false, false]); assert.deepEqual(shown([shirt, tall], [shirt]), [false, false, false, false], '윗옷이 아닌 것이 머리까지 올라와도'); assert.deepEqual(shown([pants], []), [true, true, true, true]);
});

test('겉옷 깃: 깃 윗끝이 몸의 목 뿌리보다 낮아도 깃으로 본다. 깃 없는 겉옷(카디건 등)은 라운드 니트처럼 셔츠 깃이 그대로 선다', () => {
  const low = top => draw([41, top, 5, 6], [54, top, 5, 6], [28, top + 1, 18, 14], [54, top + 1, 18, 14], [36, top + 1, 10, 50], [54, top + 1, 10, 50]);
  for (const top of [34, 35, 37, 39]) { const mask = m.coverMask(low(top), C, R, {collared: true}); all(mask, false, [[43, top - 2, '왼쪽 깃 위'], [56, top - 2, '오른쪽 깃 위'], [47, top - 2, '목 옆 깃보다 위'], [44, 29, '셔츠 깃 끝']]); all(mask, true, [[47, top + 1, '깃 사이'], [50, 60, '앞자리']]); }
  const bare = m.coverMask(low(35), C, R, {collared: false}); all(bare, true, [[44, 33, '왼쪽 셔츠 깃'], [55, 33, '오른쪽 셔츠 깃'], [50, 40, '앞자리']]);
  all(m.coverMask(draw(...COLLARS(30)), C, R, {collared: false}), false, [[43, 28, '깃 없는 옷이라 해도 그림에 깃이 서 있으면 깃으로']]);
});

test('겉옷에 깃이 있나: 그림에 양쪽 깃이 서 있으면 이름과 상관없이 있음, 아니면 이름, 이름도 모르면 소매 없는 것(조끼)은 깃 없음·소매 있는 것은 있음', () => {
  const vest = (l, r = l) => draw([36, 34, 10, 50], [54, 34, 10, 50], [41, l, 5, 6], [54, r, 5, 6]), jacket = draw(...ARMS, [28, 34, 18, 14], [54, 34, 18, 14], [36, 34, 10, 50], [54, 34, 10, 50]), has = (a, neck) => m.outerCollar(a, C, R, neck);
  assert.deepEqual([has(vest(33), ''), has(vest(33), 'bare'), has(vest(33), 'collar')], [false, false, true], '깃 없는 조끼'); assert.deepEqual([has(jacket, ''), has(jacket, 'bare'), has(jacket, 'collar')], [true, false, true], '소매 있는 겉옷');
  assert.deepEqual([has(vest(31), 'hood'), has(vest(35), 'hood'), has(jacket, 'hood')], [true, false, true], '모자는 목 뿌리 위까지 올라왔을 때 깃처럼');
  assert.equal(has(draw(...COLLARS(28)), 'bare'), true, '그림에 깃이 서 있음'); assert.equal(has(vest(33, 31), ''), false, '한쪽 끝만 조금 솟은 조끼는 깃이 아님');
});

// ---------- 어깨선 맞추기 ----------
// 200 × 300칸(앱이 재는 칸 수, 한 칸 = 5). 줄마다 가운데에서의 반폭으로 그린 가짜 도형. inner = 열린 앞자리의 반폭.
const FC = 200, FR = 300, wide = (rows, y) => { for (let i = 1; i < rows.length; i++) if (y >= rows[i - 1][0] && y <= rows[i][0]) return rows[i - 1][1] + (rows[i][1] - rows[i - 1][1]) * (y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]); return 0; };
const shape = (outer, inner = null, up = 0) => { const a = new Uint8Array(FC * FR); for (let y = 0; y < FR; y++) for (let x = 0; x < FC; x++) { const yy = (y + .5) * 5 + up, d = Math.abs((x + .5) * 5 - 500); if (d < wide(outer, yy) && !(inner && d < wide(inner, yy))) a[y * FC + x] = 255; } return a; };
const MAN = shape([[75, 40], [120, 85], [230, 82], [290, 50], [300, 42], [330, 42], [385, 165], [430, 190], [880, 212], [881, 100], [1450, 100]]), FLEECE = [[281, 85], [290, 102], [306, 136], [323, 158], [348, 181], [425, 212], [633, 240], [842, 228], [843, 155], [867, 155]], FRONT = [[281, 48], [340, 28], [867, 28]];
const NORMAL = [[331, 60], [345, 90], [361, 160], [385, 185], [440, 205], [842, 215], [843, 150], [867, 150]], topAt = (a, d) => { const x = Math.floor((500 + d) / 5); let y = 0; while (y < FR && a[y * FC + x] < 128) y++; return y * 5; };
const join = (...all) => all[0].map((v, i) => Math.max(...all.map(a => a[i]))), drop = a => m.shoulderDrop(a, MAN, FC, FR);
test('어깨가 턱 옆까지 솟은 겉옷만 몸의 어깨선에 맞춰 내리고, 여유(두께)는 남긴다', () => {
  const got = drop(shape(FLEECE, FRONT)); assert.ok(got.by >= 30 && got.by <= 50, JSON.stringify(got));
  for (const d of [100, 130, 160]) { const y = topAt(shape(FLEECE, FRONT), d); let to = 0; while (m.dropFrom(got, to) < y) to++; const left = topAt(MAN, d) - to; assert.ok(left >= 10 && left <= 45, `${d}칸 자리에 남은 높이 ${left}`); }
});
test('보통 옷은 그대로: 몸보다 조금 높은 두께·깃·터틀넥·모자·한쪽만 높음·조끼 어깨끈·몸보다 낮은 셔츠', () => {
  const coat = shape(NORMAL, [[331, 48], [867, 28]]), puffy = shape(NORMAL, null, 0), collar = shape([[285, 80], [340, 85]], [[285, 45], [340, 45]]), hood = shape([[250, 60], [290, 115], [345, 135], [400, 135]]), half = shape(FLEECE, FRONT).map((v, i) => (i % FC < FC / 2 ? v : 0));
  for (const [why, a] of [['겉옷', coat], ['두꺼운 겉옷', shape(NORMAL, null, 12)], ['깃 선 겉옷', join(coat, collar)], ['터틀넥', join(puffy, shape([[290, 50], [345, 55]]))], ['후드', join(coat, hood)], ['한쪽만 높음', join(coat, half)], ['좁은 어깨끈', shape([[300, 110], [867, 110]], FRONT)], ['낮은 셔츠', shape(NORMAL, null, -15)], ['빈 그림', new Uint8Array(FC * FR)]]) assert.equal(drop(a), null, why);
  assert.equal(m.shoulderDrop(shape(FLEECE, FRONT), new Uint8Array(FC * FR), FC, FR), null, '몸 어깨를 못 찾으면 그대로');
});
test('어깨 내리기: 깃·모자는 모양 그대로 함께 내려가고, 가슴 아래(소매 끝·밑단)는 그대로, 줄이 접히거나 지나치게 눌리지 않는다', () => {
  const most = drop(shape(FLEECE, FRONT, 45)); assert.equal(most.by, 55, '가장 많이 내려도 여기까지');
  for (const d of [drop(shape(FLEECE, FRONT)), most]) {
    assert.equal(m.dropFrom(d, d.from + d.by), d.from); assert.equal(m.dropFrom(d, d.from + d.by - 60), d.from - 60); for (const y of [d.to, 842, 867, 1400]) assert.equal(m.dropFrom(d, y), y);
    for (let y = 200; y < 700; y++) { const step = m.dropFrom(d, y + 1) - m.dropFrom(d, y); assert.ok(step > .99 && step < 1 / .64, `${y}줄 ${step}`); }
  }
});

// 밑단과 신발이 만나는 자리(3-3, 2026-12-27 사용자 요청). 200 × 300칸(한 칸 = 5): 바지통 370~480 / 520~630, 밑단 1400줄, 발바닥 1460줄.
const hemArt = (...boxes) => { const a = new Uint8Array(FC * FR); for (const [x, y, w, h] of boxes) for (const at of [x, 1000 - x - w]) for (let j = y / 5; j < (y + h) / 5; j++) a.fill(255, j * FC + at / 5, j * FC + (at + w) / 5); return a; };
const TROUSERS = (hem = 1400) => hemArt([370, 900, 110, hem - 900]), FRONT_ON = hemArt([385, 1360, 80, 40], [375, 1400, 100, 60]), ANGLED = hemArt([385, 1360, 75, 40], [375, 1400, 85, 60], [460, 1380, 40, 50]);
test('뒤축 조각: 정면 신발은 그대로, 비스듬한 신발은 바닥선이 뜬 안쪽만 양쪽 똑같이 지운다', () => {
  assert.deepEqual(m.heelCut(FRONT_ON, FC, FR), {l: null, r: null}); const {l, r} = m.heelCut(ANGLED, FC, FR); assert.deepEqual([l.at, r.at], [458, 542]); assert.ok(Math.abs(l.sole - 1460) < 1);
  const plan = m.hemPlan(TROUSERS(), ANGLED, FC, FR), on = (x, y) => plan.shoes[y / 5 * FC + x / 5]; for (const x of [475, 490, 505, 520]) assert.equal(on(x, 1410), 0, `조각 ${x}`); for (const x of [390, 450, 545, 610]) assert.equal(on(x, 1410), 255, `신발 ${x}`);
  assert.deepEqual(m.hemPlan(TROUSERS(), FRONT_ON, FC, FR).shoes, FRONT_ON, '정면 신발은 한 칸도 안 바뀜');
});
test('밑단 곡선: 가운데는 13칸 들리고 양 끝은 3칸 내려오며 좌우가 같다', () => {
  const plan = m.hemPlan(TROUSERS(), FRONT_ON, FC, FR); assert.equal(plan.up, 13); assert.deepEqual(plan.legs.map(g => [g.l, g.r]), [[370, 480], [520, 630]]); for (const g of plan.legs) assert.ok(Math.abs(g.hem - 1400) < 1);
  assert.deepEqual([-1, 0, 1].map(t => m.hemShift(plan.up, t)), [3, -13, 3]); assert.equal(m.hemShift(13, .5), m.hemShift(13, -.5));
});
test('신발의 잘린 윗선은 앞 밑단 위로 안 나온다: 윗선이 밑단에 가까울수록 덜 들리고, 못 덮으면 그림 그대로', () => {
  let was = 14; for (const top of [1360, 1385, 1390, 1395]) {
    const plan = m.hemPlan(TROUSERS(), hemArt([385, top, 80, 1460 - top]), FC, FR); assert.ok(plan, `윗선 ${top}`); assert.ok(plan.up <= was); was = plan.up; const g = plan.legs[0];
    for (let x = 387; x < 465; x += 5) { const t = (x - (g.l + g.r) / 2) / ((g.r - g.l) / 2); assert.ok(g.hem + m.hemShift(plan.up, t) >= top + 2, `윗선 ${top}, 세로줄 ${x}`); }
  }
  assert.ok(was < 2); assert.equal(m.hemPlan(TROUSERS(), hemArt([385, 1400, 80, 60]), FC, FR), null);
});
test('그대로 두는 코디: 맨발·짧은 바지·바지보다 넓은 부츠·치마·빈 그림', () => {
  assert.equal(m.hemPlan(TROUSERS(), null, FC, FR), null, '맨발'); assert.equal(m.hemPlan(TROUSERS(1200), FRONT_ON, FC, FR), null, '짧은 바지'); assert.equal(m.hemPlan(TROUSERS(), hemArt([340, 1200, 150, 260]), FC, FR), null, '바지보다 넓은 부츠');
  assert.equal(m.hemPlan(hemArt([370, 900, 130, 500]), FRONT_ON, FC, FR), null, '치마'); assert.equal(m.hemPlan(new Uint8Array(FC * FR), FRONT_ON, FC, FR), null); assert.equal(m.hemPlan(TROUSERS(), new Uint8Array(FC * FR), FC, FR), null);
});
test('바닥선이 평평한 신발의 뒤축이 바짓단 안쪽 옆으로 밑단보다 높이 나오면 바짓단 끝에서 밑창까지 둥글게 정리한다', () => {
  const plan = m.hemPlan(TROUSERS(), hemArt([385, 1360, 110, 40], [365, 1400, 130, 60]), FC, FR), on = (x, y) => plan.shoes[y / 5 * FC + x / 5]; assert.ok(plan.legs.every(g => g.side));
  for (const y of [1365, 1385, 1395]) for (const x of [485, 490, 505, 510]) assert.equal(on(x, y), 0, `밑단 위 옆 ${x},${y}`); for (const x of [480, 515]) assert.equal(on(x, 1450), 255, `밑창 ${x}`); assert.equal(on(425, 1365), 255);
});
test('신발 속 발: 뒤축 조각을 뺀 신발이 발목보다 좁아도 밑단 아래로 맨발이 안 나온다', () => {
  const body = hemArt([380, 700, 95, 755]), {shoes, legs} = m.hemPlan(TROUSERS(), ANGLED, FC, FR), mask = m.footMask(body, shoes, FC, FR, TROUSERS(), legs.map(g => g.hem)); for (const y of [1405, 1430, 1450]) for (const x of [465, 530]) assert.equal(mask[y / 5 * FC + x / 5], 0, `${x},${y}`);
});
// 신발을 밑단 가운데로(2026-12-28 사용자 요청): 어긋남 한도는 밑단 너비의 5%.
const offOf = plan => plan.legs.map((g, n) => { const f = m.shoeMiddle(plan.shoes, g.hem, FC, FR, n ? 100 : 0, n ? 200 : 100); return (f.at - (g.l + g.r) / 2) / (g.r - g.l) * (n ? 1 : -1); });
const FLARED = hemArt([330, 900, 150, 500]), SHOE_SHAPES = {정면: hemArt([335, 1360, 80, 40], [330, 1400, 90, 60]), 비스듬: hemArt([335, 1360, 75, 40], [325, 1400, 85, 60], [410, 1380, 60, 50]), '안쪽으로 치우침': hemArt([395, 1360, 80, 100]), '바지만큼 넓음': hemArt([345, 1360, 120, 40], [330, 1400, 150, 60])};
for (const [name, shoes] of Object.entries(SHOE_SHAPES)) test(`신발 자리(${name}): 통 넓은 바지에서도 밑단 가운데에서 밑단 너비의 5% 안, 좌우 대칭이고 겹치지 않는다`, () => {
  const plan = m.hemPlan(FLARED, shoes, FC, FR); assert.ok(plan); for (const v of offOf(plan)) assert.ok(Math.abs(v) <= .05, `${v}`); assert.ok(Math.abs(plan.legs[0].by + plan.legs[1].by) < .5);
  const [l, r] = [m.shoeMiddle(plan.shoes, 1400, FC, FR, 0, 100), m.shoeMiddle(plan.shoes, 1400, FC, FR, 100, 200)]; assert.ok(r.l > l.r);
});
test('신발 자리: 좌우 너비가 다른 바지는 다리마다 제 밑단을 따르고, 신발이 바지보다 넓어도 가운데 선을 넘지 않는다. 밑단이 안 덮는 바지는 옮기지 않는다', () => {
  const uneven = new Uint8Array(FC * FR); for (let y = 180; y < 280; y++) { uneven.fill(255, y * FC + 62, y * FC + 96); uneven.fill(255, y * FC + 104, y * FC + 130); }
  const plan = m.hemPlan(uneven, FRONT_ON, FC, FR); for (const v of offOf(plan)) assert.ok(Math.abs(v) <= .05, `${v}`);
  const near = m.hemPlan(hemArt([400, 900, 95, 500]), hemArt([395, 1360, 95, 40], [360, 1400, 130, 60]), FC, FR), [l, r] = [m.shoeMiddle(near.shoes, 1400, FC, FR, 0, 100), m.shoeMiddle(near.shoes, 1400, FC, FR, 100, 200)]; assert.ok(l.r < 500 && r.l > 500); assert.equal(m.hemPlan(TROUSERS(1200), SHOE_SHAPES['정면'], FC, FR), null);
});
