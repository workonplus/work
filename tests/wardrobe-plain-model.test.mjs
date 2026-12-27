// 기본 무지티(요청 12/26, 설계 docs/design/wardrobe-tee.md): 정해진 번호·코디 저장 모양·시트·추천·그림. 가짜 옷만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {HALF, LONG, isPlain, plainCodes, plainId, plainNote, plainNotes, sleeveOf, withSleeve} from '../app/wardrobe-plain-model.mjs';
import {PLAIN_COLORS} from '../app/wardrobe-color-model.mjs';
import {clothKindOf, colorCss} from '../app/note-wardrobe-model.mjs';
import {cleanOutfit, entry, kindRows, mergeOutfit, readOutfits, setSlot, shownSlots, tapCloth} from '../app/wardrobe-outfit-model.mjs';
import {codeKey} from '../app/wardrobe-sheet-model.mjs';
import {anchorOf} from '../app/wardrobe-lay-model.mjs';
import {wornGaps} from '../app/wardrobe-shot-model.mjs';
import {pickLooks} from '../app/wardrobe-weather-pick.mjs';
import {bodyMarks, flatTee, neckRim, shades, wornTee} from '../app/wardrobe-plain-art.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, WHITE = plainId(1), NAVY = plainId(6);
test('번호: 색·소매마다 늘 같은 옷 id 모양이고, 모르는 번호·보통 옷은 무지티가 아니다', () => {
  // 저장된 코디에 남는 번호라 바뀌면 안 된다
  assert.deepEqual(PLAIN_COLORS.map(c => [c.no, c.name]), [[1, '흰색'], [2, '아이보리'], [3, '회색'], [4, '차콜'], [5, '검정'], [6, '네이비'], [7, '베이지'], [8, '브라운'], [9, '올리브그린'], [10, '하늘색']]);
  assert.equal(WHITE, 'ffffffff-7ee0-4000-8000-000000000001'); assert.equal(plainId(10, LONG), 'ffffffff-7ee0-4000-8000-000000010010');
  const all = [...plainNotes(HALF), ...plainNotes(LONG)]; assert.equal(new Set(all.map(n => n.id)).size, 20); assert.equal(new Set(PLAIN_COLORS.map(c => c.css)).size, 10);
  for (const n of all) { assert.ok(isPlain(n.id)); assert.equal(plainNote(n.id), n); assert.equal(clothKindOf('티셔츠', n.title), 'tee'); assert.match(n.plain.css, /^#[0-9a-f]{6}$/); }
  assert.equal(plainNote(WHITE).title, '흰색 무지티'); for (const x of [null, '', U(1), 'ffffffff-7ee0-4000-8000-000000000099', 'ffffffff-7ee0-4000-8000-000000020001']) assert.equal(plainNote(x), null);
  for (const [name, word] of [['검정', '검정'], ['네이비', '남색'], ['베이지', '베이지'], ['브라운', '갈색'], ['올리브그린', '올리브'], ['하늘색', '하늘']]) assert.equal(PLAIN_COLORS.find(c => c.name === name).css, colorCss(word));
});
test('고르기: 다시 누르면 빠지고, 소매만 바꾸면 색은 그대로, 등록한 티셔츠와 한 자리', () => {
  const one = [entry(WHITE, 'tee')], part = () => 'tee'; assert.deepEqual(tapCloth(one, 'tee', WHITE, part), []); assert.deepEqual(shownSlots(tapCloth([], 'tee', WHITE, part)).tee, [WHITE]); assert.deepEqual(shownSlots(tapCloth(one, 'tee', NAVY, part)).tee, [NAVY]); assert.equal(withSleeve(NAVY, LONG), plainId(6, LONG)); assert.equal(withSleeve(U(1), LONG), U(1));
  assert.equal(sleeveOf([U(1), plainId(6, LONG)]), LONG); assert.equal(sleeveOf([U(1)]), null);
  const rows = setSlot([entry(U(21), 'bottom'), entry(U(15), 'tee')], 'tee', WHITE); assert.deepEqual(shownSlots(rows).tee, [WHITE]);
});
test('코디 저장 모양: 있는 자리에 그대로 들어가고, 이 번호를 모르는 앱이 다른 자리를 고쳐도 남는다', () => {
  const rows = cleanOutfit([entry(U(21), 'bottom'), entry(WHITE, 'tee'), entry(U(13), 'shirt')]); assert.deepEqual(rows.map(r => r.note_id), [U(21), WHITE, U(13)]);
  assert.deepEqual(kindRows(rows, () => null), rows, '옷을 못 찾아도 티셔츠 줄 그대로'); assert.deepEqual(shownSlots(setSlot(rows, 'bottom', U(22))).tee, [WHITE]);
  assert.equal(anchorOf([WHITE, U(21)]), U(21), '오늘 코디의 놓은 자리는 등록한 옷에 적힌다');
  const shot = {id: U(90), metadata: {wardrobe: {shot: true, worn: ['2026-10-06'], outfit: rows}}}; assert.deepEqual(wornGaps(shot, [{id: U(21), metadata: {}}]).map(g => g.id), [U(21)], '무지티에는 입은 날을 적지 않는다');
});
test('시트 코디 탭: 앱에서 고른 무지티는 시트를 다시 읽어도 남고, 티셔츠 칸에 색 이름으로 적을 수도 있다', () => {
  const ids = new Map([...plainCodes(codeKey), ['T-01', U(15)], ['P-01', U(21)]]), read = tee => readOutfits([['이름', '티셔츠', '하의'], ['가상 코디', tee, 'P-01']])[0];
  const first = mergeOutfit(null, read('T-01'), ids), note = {title: '가상 코디', raw_text: '', metadata: {wardrobe: {outfit: setSlot(first.outfit, 'tee', NAVY), sheet: first.sheet}}};
  for (const tee of ['T-01', '', 'T-01, 없는코드']) assert.deepEqual(shownSlots(mergeOutfit(note, read(tee), ids).outfit).tee, [NAVY], tee);
  assert.deepEqual([read('흰색 무지티'), read('네이비 긴팔 무지티'), read('흰색 반팔 무지티')].map(x => shownSlots(mergeOutfit(null, x, ids).outfit).tee[0]), [WHITE, plainId(6, LONG), WHITE]);
});

const c = (n, name, shape, x = {}) => ({id: U(n), name, shape, seasons: [], color: '', thick: '', text: '', broken: false, favorite: false, worn: [], ...x});
const BASE = [c(1, '가상 얇은 재킷', 'outer', {seasons: ['봄', '가을']}), c(11, '가상 회색 니트', 'knit', {seasons: ['가을', '겨울'], color: '회색'}), c(13, '가상 흰 셔츠', 'shirt', {color: '흰색'}), c(14, '가상 하늘 셔츠', 'shirt', {color: '하늘'}), c(21, '가상 면바지', 'bottom', {color: '베이지'}), c(22, '가상 데님', 'bottom', {color: '남색'}), c(31, '가상 운동화', 'shoes')];
const day = (tmin, tmax, x = {}) => ({today: '2026-10-06', weather: {tmin, tmax}, plain: true, clothes: BASE, ...x}), slots = looks => looks.map(l => shownSlots(l.rows)), tees = looks => slots(looks).flatMap(s => s.tee);
test('추천: 더운 날은 무지티 한 장 + 하의가 꼭 나오고 바지와 같은 색은 피하며, 반팔이다', () => {
  for (let d = 1; d <= 28; d++) {
    const got = pickLooks(day(25, 33, {today: `2026-07-${String(d).padStart(2, '0')}`})), only = slots(got).filter(s => s.tee.length && !s.shirt.length && !s.knit.length && !s.outer.length); assert.equal(got.length, 3); assert.ok(only.length >= 1);
    for (const s of only) { const t = plainNote(s.tee[0]).plain; assert.equal(t.sleeve, HALF); assert.ok(s.bottom.length === 1 && !(t.name === '네이비' && s.bottom[0] === U(22))); }
  }
});
test('추천: 봄·가을은 셔츠·니트 안에 받치고(17도 아래 긴팔), 겉옷 안 셔츠와 같은 색은 피한다', () => {
  for (const [w, sleeve] of [[[10, 18], LONG], [[15, 22], HALF]]) { const got = pickLooks(day(...w)); assert.equal(tees(got).length, got.length, '벌마다 받쳐 입음'); assert.ok(new Set(tees(got)).size >= 2, '벌마다 다른 색'); for (const s of slots(got)) if (s.tee.length) { assert.equal(plainNote(s.tee[0]).plain.sleeve, sleeve); assert.ok(s.shirt.length + s.knit.length === 1); assert.ok(!(s.tee[0] === plainId(1, sleeve) && s.shirt[0] === U(13))); } }
});
test('추천: 등록한 티셔츠가 있으면 그것이 먼저(무지티 없음), 철이 안 맞는 것뿐이면 무지티, 겨울은 무지티를 켜도 그대로', () => {
  const own = [...BASE, c(15, '가상 줄무늬 반팔 티셔츠', 'tee', {seasons: ['여름']}), c(16, '가상 긴팔 티셔츠', 'tee', {seasons: ['봄', '가을']})];
  const hot = pickLooks(day(25, 33, {clothes: own})), mild = pickLooks(day(10, 18, {clothes: own})); assert.ok(!tees(hot).some(isPlain) && !tees(mild).some(isPlain)); assert.ok(tees(mild).includes(U(16)));
  assert.ok(tees(pickLooks(day(25, 33, {clothes: own.filter(x => x.id !== U(15))}))).some(isPlain));
  for (const shuffle of [0, 7]) for (const clothes of [BASE, own]) { const cold = day(-5, 3, {clothes, shuffle}); assert.deepEqual(pickLooks(cold), pickLooks({...cold, plain: false})); }
  assert.ok(!tees(pickLooks(day(25, 33, {plain: false}))).length, '켜지 않으면 예전 그대로');
});
test('추천: 무지티가 든 내 코디도 후보에 남고, 고른 까닭에 안 입은 날을 지어내지 않는다', () => {
  const rows = cleanOutfit([entry(U(21), 'bottom'), entry(plainId(9), 'tee'), entry(U(31), 'shoes')]), got = pickLooks(day(25, 33, {clothes: BASE.filter(x => [21, 31, 13].map(U).includes(x.id)), saved: [{name: '가상 여름', rows, made: '2026-09-01'}]}));
  assert.ok(got.some(l => l.why === '내 코디 · 가상 여름')); for (const l of pickLooks(day(25, 33))) assert.doesNotMatch(l.why, /티셔츠 (아직|\d+일째) 안 입음/);
});

// 가짜 몸(200 × 300칸): 목·어깨·떨어진 팔·몸통·다리
function body({arms = true} = {}) { const a = new Uint8Array(200 * 300), put = (x0, x1, y0, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * 200 + x] = 255; }; put(84, 116, 14, 56); put(90, 110, 56, 68); put(66, 134, 68, 90); if (arms) { put(56, 70, 72, 172); put(130, 144, 72, 172); } put(76, 124, 68, 180); put(76, 97, 180, 286); put(103, 124, 180, 286); return a; }
const pathOf = svg => [...svg.match(/<path d="([^"]+)" fill="#/)[1].matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[A-Z ]|$)/g)].map(m => [+m[1], +m[2]]), box = p => [Math.min(...p.map(q => q[0])), Math.max(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[1]))];
test('입은 그림: 몸의 목·팔·몸통을 재어 그 몸에 맞고(반팔은 팔 위쪽, 긴팔은 손목까지), 몸보다 1.15배 넓지 않으며, 못 가르는 몸에서도 값이 나온다', () => {
  const m = bodyMarks(body(), 200, 300); assert.deepEqual([m.neck.l, m.neck.r], [450, 550]); assert.ok(m.split.l && m.split.r); assert.ok(Math.abs(m.hand.l - 860) < 10);
  const half = pathOf(wornTee(HALF, '#ffffff', body(), 200, 300)), long = pathOf(wornTee(LONG, '#ffffff', body(), 200, 300)), [l, r, t, b] = box(half); assert.ok(l < 285 && r > 715 && r - l <= 440 * 1.15, `${l} ${r}`); assert.ok(t >= 230 && t <= 400); assert.ok(b > 760 && b < 860); assert.ok(Math.abs(l + r - 1000) < 4, '좌우 같음');
  const sleeve = p => Math.max(...p.filter(q => q[0] < 340 && q[0] < 360).map(q => q[1])); assert.ok(sleeve(half) < 580); assert.ok(sleeve(long) > 700 && sleeve(long) < 800);
  for (const a of [body({arms: false}), new Uint8Array(60000), new Uint8Array(60000).fill(255)]) for (const s of [HALF, LONG]) assert.doesNotMatch(wornTee(s, '#2b2b2b', a, 200, 300), /NaN|undefined|Infinity/);
});
test('맨투맨·니트 안에 받치면 목선이 바깥 목선보다 조금 위라 가늘게 보이고, 목 뿌리보다 위로는 안 간다', () => {
  const low = p => Math.max(...p.filter(q => Math.abs(q[0] - 500) < 3 && q[1] < 480).map(q => q[1])), at = rim => low(pathOf(wornTee(HALF, '#ffffff', body(), 200, 300, rim))), alone = at(null), cover = new Uint8Array(200 * 300); for (let y = 78; y < 170; y++) cover[y * 200 + 100] = 255;
  assert.equal(neckRim(cover, 200, 300), 390); assert.equal(neckRim(new Uint8Array(200 * 300), 200, 300), null); assert.ok(at(alone) < alone); assert.equal(at(alone + 200), alone, '바깥 목이 더 파였으면 그대로'); assert.ok(at(200) > alone - 40);
});
test('그림의 결: 어두운 색은 빛, 밝은 색은 그늘이 더 진해 주름이 보이고, 글자·바깥 주소가 없다', () => {
  const dark = shades('#2b2b2b'), light = shades('#fafaf7'); assert.ok(dark.glow > .15 && light.glow === 0); assert.ok(dark.fold > light.fold);
  for (const c of PLAIN_COLORS) for (const s of [HALF, LONG]) { const svg = flatTee(s, c.css); assert.ok(svg.includes(`fill="${c.css}"`)); assert.doesNotMatch(svg, /<text|<image|href|NaN|undefined|<script/); }
});
