// 옷장의 기본 소품(설계 docs/design/wardrobe-outfit.md 1-2절): 번호·색, 고르기, 자리 재기, 그림, 낱말 표, 넣은 그림의 이름. 가짜 옷·코드로 만든 가짜 몸만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ACC_MAX, cleanOutfit, entry, kindRows, mergeOutfit, readOutfits, setSlot, shownSlots} from '../app/wardrobe-outfit-model.mjs';
import {FRAME_COLORS, PLAIN_COLORS, PROP_COLORS} from '../app/wardrobe-color-model.mjs';
import {isPlain, plainArt, plainCodes, plainFile, plainId, plainKeeper, plainNote} from '../app/wardrobe-plain-model.mjs';
import {PROP_LINES, basicNote, formIn, formsOf, isBasic, propCodes, propId, propNote, propNotes, tapProp, withForm} from '../app/wardrobe-prop-model.mjs';
import {flatBasic, wornProp} from '../app/wardrobe-prop-art.mjs';
import {headMarks} from '../app/wardrobe-worn-clip.mjs';
import {accSpot, clothLayer, kindIconOf, shapeOf} from '../app/note-wardrobe-model.mjs';
import {wornFiles, wornName} from '../app/wardrobe-worn-model.mjs';
import {codeKey} from '../app/wardrobe-sheet-model.mjs';
import {clothesList, wornGaps} from '../app/wardrobe-shot-model.mjs';
import {pickLooks} from '../app/wardrobe-weather-pick.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, KINDS = ['cap', 'beanie', 'round', 'square', 'muffler'], ALL = KINDS.flatMap(propNotes);
const CAP = propId(5, 'cap'), ROUND = propId(1, 'round'), SQUARE = propId(2, 'square'), SCARF = propId(11, 'muffler'), names = {[U(41)]: '가상 뿔테 안경', [U(42)]: '가상 체크 목도리', [U(43)]: '가상 가방'}, spotOf = id => propNote(id)?.plain.spot || accSpot(names[id]);
const accs = rows => shownSlots(rows).acc;

test('번호와 색: 저장되는 번호는 그대로이고, 무지티와 섞이지 않는다', () => {
  assert.deepEqual([CAP, propId(1, 'beanie'), ROUND, SQUARE, SCARF], ['20005', '30001', '40001', '50002', '60011'].map(t => `ffffffff-7ee0-4000-8000-0000000${t}`)); assert.equal(new Set(ALL.map(n => n.id)).size, 11 * 3 + 4 * 2);
  assert.deepEqual(PROP_COLORS.slice(0, 10), PLAIN_COLORS); assert.deepEqual(FRAME_COLORS.map(c => [c.no, c.name]), [[1, '검정'], [2, '브라운'], [3, '은색'], [4, '금색']]);
  assert.deepEqual([CAP, ROUND, SQUARE, SCARF].map(id => propNote(id).title), ['검정 볼캡', '검정 둥근 안경', '브라운 네모 안경', '버건디 목도리']);
  for (const n of ALL) { assert.equal(propNote(n.id.toUpperCase()), n); assert.equal(plainNote(n.id), null); assert.ok(!isPlain(n.id) && isBasic(n.id)); assert.equal(basicNote(n.id), n); assert.equal(accSpot(n.title), n.plain.spot, n.title); assert.equal(clothLayer(n.plain.slot === 'hat' ? '모자' : '소품', n.title).row, n.plain.slot); }
  for (const x of [null, '', U(1), plainId(1), 'ffffffff-7ee0-4000-8000-000000020099', 'ffffffff-7ee0-4000-8000-000000040005', 'ffffffff-7ee0-4000-8000-000000070001']) assert.equal(propNote(x), null, String(x)); assert.ok(isBasic(plainId(1)));
  assert.deepEqual(Object.entries(PROP_LINES).map(([slot, lines]) => [slot, lines.flatMap(l => formsOf(l.spot).map(k => k.name))]), [['hat', ['볼캡', '비니']], ['acc', ['둥근 안경', '네모 안경', '목도리']]]);
});
test('고르기: 다시 누르면 빠지고, 안경과 목도리는 함께, 같은 자리는 바뀌고, 등록한 가방·다른 자리는 그대로', () => {
  let rows = cleanOutfit([entry(U(21), 'bottom'), entry(U(43), 'acc')]); for (const [slot, id] of [['hat', CAP], ['acc', ROUND], ['acc', SCARF]]) rows = tapProp(rows, slot, id, spotOf);
  assert.deepEqual(shownSlots(rows).hat, [CAP]); assert.deepEqual(accs(rows), [U(43), ROUND, SCARF]); assert.deepEqual(cleanOutfit(JSON.parse(JSON.stringify(rows))), rows, '저장했다 읽어도 같다');
  assert.deepEqual(accs(tapProp(rows, 'acc', SQUARE, spotOf)), [U(43), SCARF, SQUARE]); assert.deepEqual(accs(tapProp(rows, 'acc', SCARF, spotOf)), [U(43), ROUND]); assert.deepEqual(shownSlots(tapProp(rows, 'hat', CAP, spotOf)).hat, []); assert.deepEqual(shownSlots(tapProp(rows, 'hat', propId(3, 'beanie'), spotOf)).hat, [propId(3, 'beanie')]); assert.deepEqual(shownSlots(tapProp(rows, 'hat', U(40), spotOf)).hat, [U(40)]);
  assert.deepEqual(accs(tapProp(rows, 'acc', null, spotOf)), []); assert.deepEqual(shownSlots(tapProp(rows, 'acc', null, spotOf)).hat, [CAP]);
  // 등록한 안경과 기본 안경은 서로 바뀌고, 등록한 것끼리는 전처럼 함께 둔다
  assert.deepEqual(accs(tapProp(rows, 'acc', U(41), spotOf)), [U(43), SCARF, U(41)]); assert.deepEqual(accs(tapProp([entry(U(41), 'acc')], 'acc', ROUND, spotOf)), [ROUND]); assert.deepEqual(accs(tapProp([entry(U(41), 'acc')], 'acc', U(42), spotOf)), [U(41), U(42)]);
  const full = cleanOutfit([U(51), U(52), U(53), ROUND].map(id => entry(id, 'acc'))); assert.equal(accs(full).length, ACC_MAX); assert.deepEqual(accs(tapProp(full, 'acc', SQUARE, spotOf)), [U(51), U(52), U(53), SQUARE]); assert.deepEqual(accs(tapProp(full, 'acc', SCARF, spotOf)), accs(full));
});
test('모양만 바꾸면 색은 그대로, 다른 자리의 모양으로는 바뀌지 않는다', () => {
  assert.equal(withForm(CAP, 'beanie'), propId(5, 'beanie')); assert.equal(withForm(ROUND, 'square'), propId(1, 'square')); assert.equal(withForm(CAP, 'round'), CAP); assert.equal(withForm(U(1), 'cap'), U(1)); assert.equal(formIn([U(1), SQUARE], 'face'), 'square'); assert.equal(formIn([CAP], 'face'), null);
});
test('코디 저장 모양: 이 번호를 모르는 앱이 다른 자리를 고쳐도 남고, 입은 날과 AI에 보내는 목록에는 들지 않는다', () => {
  const rows = cleanOutfit([entry(U(21), 'bottom'), entry(U(13), 'shirt'), entry(CAP, 'hat'), entry(ROUND, 'acc'), entry(SCARF, 'acc')]); assert.deepEqual(kindRows(rows, () => null), rows); assert.deepEqual(accs(setSlot(rows, 'bottom', U(22))), [ROUND, SCARF]);
  const shot = {id: U(90), metadata: {wardrobe: {shot: true, worn: ['2026-10-06'], outfit: rows}}}; assert.deepEqual(wornGaps(shot, [{id: U(21), metadata: {}}]).map(g => g.id), [U(21)]); assert.deepEqual(clothesList([{id: U(21), slot: 'bottom', color: '', name: '가상 바지', info: ''}]).ids, [U(21)]);
});
test('추천: 기본 소품이 든 저장 코디가 있어도 세 벌 고르기는 그대로이고, 추천이 소품을 넣지 않는다', () => {
  const c = (n, name, shape) => ({id: U(n), name, shape, seasons: [], color: '', thick: '', text: '', broken: false, favorite: false, worn: []}), clothes = [c(1, '가상 재킷', 'outer'), c(13, '가상 셔츠', 'shirt'), c(21, '가상 면바지', 'bottom'), c(31, '가상 운동화', 'shoes')];
  const ask = saved => pickLooks({clothes, saved, today: '2026-10-06', weather: {tmin: 10, tmax: 18}, plain: true}), withProps = [{name: '가상 코디', made: '2026-10-01', rows: cleanOutfit([entry(U(13), 'shirt'), entry(U(21), 'bottom'), entry(CAP, 'hat'), entry(ROUND, 'acc')])}];
  assert.deepEqual(ask(withProps), ask([])); for (const l of ask(withProps)) assert.ok(!l.rows.some(r => propNote(r.note_id)));
});
test('시트 코디 탭: 모자·소품 칸에 이름으로 적을 수 있고, 앱에서 고른 것은 시트를 다시 읽어도 남는다', () => {
  const ids = new Map([...plainCodes(codeKey), ...propCodes(codeKey), ['P-01', U(21)]]), read = (hat, acc) => readOutfits([['이름', '하의', '모자', '소품'], ['가상 코디', 'P-01', hat, acc]])[0], first = mergeOutfit(null, read('검정 볼캡', '검정 둥근 안경, 버건디 목도리'), ids); assert.deepEqual([shownSlots(first.outfit).hat, accs(first.outfit)], [[CAP], [ROUND, SCARF]]);
  const none = mergeOutfit(null, read('', ''), ids), note = {title: '가상 코디', raw_text: '', metadata: {wardrobe: {outfit: tapProp(none.outfit, 'hat', CAP, spotOf), sheet: none.sheet}}}; assert.deepEqual(shownSlots(mergeOutfit(note, read('', ''), ids).outfit).hat, [CAP]);
});

test('낱말: 흔한 이름이 모자·소품과 제 몸 자리로 가고, 비슷하게 생긴 옷 이름은 휩쓸리지 않는다', () => {
  for (const [name, row, spot] of [['검정 볼캡', 'hat', 'head'], ['야구캡', 'hat', 'head'], ['울 비니', 'hat', 'head'], ['워치캡', 'hat', 'head'], ['버킷햇', 'hat', 'head'], ['베레모', 'hat', 'head'], ['둥근 안경', 'acc', 'face'], ['선글라스', 'acc', 'face'], ['회색 머플러', 'acc', 'neck'], ['실크 스카프', 'acc', 'neck'], ['넥워머', 'acc', 'neck'], ['가죽 벨트', 'acc', 'waist'], ['손목시계', 'acc', 'side'], ['버킷백', 'acc', 'side'], ['레그워머', 'acc', 'side'], ['가죽 장갑', 'acc', 'side']])
    for (const kind of ['소품', '모자', '액세서리', '악세사리']) { assert.equal(clothLayer(kind, name).row, row, `${kind}/${name}`); assert.equal(accSpot(name), spot, name); }
  assert.equal(clothLayer('모자', '가상 검정').row, 'hat'); assert.equal(clothLayer('소품', '가상 검정').row, 'acc');
  for (const [word, shape] of [['안경', 'acc'], ['선글라스', 'acc'], ['머플러', 'acc'], ['스카프', 'acc'], ['시계', 'acc'], ['벨트', 'acc'], ['캡', 'hat'], ['벨트 코트', 'outer'], ['반지퍼 니트', 'top'], ['캡 슬리브 티셔츠', 'top'], ['후드티', 'top']]) assert.equal(shapeOf(word), shape, word);
  assert.deepEqual([['소품', '둥근 안경'], ['소품', '회색 목도리'], ['소품', '가방'], ['소품', '볼캡'], ['티셔츠', '흰색 무지티']].map(a => kindIconOf(...a)), ['glasses', 'scarf', 'acc', 'hat', 'tee']);
});

// 200 × 300칸의 가짜 몸(1000 × 1500 칸으로 적음): 머리 타원, 목, 어깨. dy만큼 내리고 dx만큼 옆으로.
function body({dx = 0, dy = 0, head = [82, 105]} = {}) {
  const a = new Uint8Array(200 * 300); for (let j = 0; j < 300; j++) for (let i = 0; i < 200; i++) { const x = i * 5 + 2.5 - 500 - dx, y = j * 5 + 2.5 - dy, [w, h] = head; if ((x / w) ** 2 + ((y - 105 - h) / h) ** 2 <= 1 || (Math.abs(x) < 45 && y > 280 && y < 345) || (Math.abs(x) < 180 && y >= 340 && y < 1400)) a[j * 200 + i] = 255; } return a;
}
test('머리 자리 재기: 몸이 옮겨지면 눈·정수리도 같이 옮겨지고, 머리를 못 찾으면 보통 몸의 값', () => {
  const m = headMarks(body(), 200, 300); assert.ok(Math.abs(m.top - 105) <= 6 && Math.abs(m.mid - 500) <= 4 && m.jaw > 270 && m.jaw < 325 && m.eye > 205 && m.eye < 238, JSON.stringify(m)); const n = headMarks(body({dx: 15, dy: 40}), 200, 300); assert.ok(Math.abs(n.top - m.top - 40) <= 5 && Math.abs(n.eye - m.eye - 40) <= 6 && Math.abs(n.mid - 515) <= 4, JSON.stringify(n));
  const hole = body(); for (let j = 71; j < 84; j++) for (let i = 88; i < 112; i++) if (i < 92 || i >= 108) hole[j * 200 + i] = 0; const h = headMarks(hole, 200, 300); assert.ok(Math.abs(h.eye - m.eye) <= 4, `목둘레가 뚫린 몸에서도 눈은 제자리 ${h.eye} ${m.eye}`);
  for (const none of [new Uint8Array(200 * 300), new Uint8Array(200 * 300).fill(255)]) { const u = headMarks(none, 200, 300); assert.deepEqual([u.top, u.jaw, u.mid], [105, 297, 500]); assert.ok(u.half(u.eye) > 60); }
});
const numbers = svg => [...svg.matchAll(/ d="([^"]+)"/g)].flatMap(m => m[1].match(/-?[\d.]+/g).map(Number));
test('그림: 다섯 모양 모두 그 색으로 그리고 깨진 값이 없으며, 글자·바깥 그림이 없다', () => {
  for (const b of [body(), body({dy: 40}), body({head: [120, 100]}), new Uint8Array(200 * 300)]) for (const n of ALL) for (const [svg, box] of [[wornProp(n.plain, b, 200, 300), '0 0 1000 1500'], [flatBasic(n.plain), '']]) {
    assert.ok(svg.startsWith('<svg xmlns=') && svg.includes(n.plain.css) && svg.includes(`viewBox="${box}`)); assert.doesNotMatch(svg, /NaN|undefined|Infinity|<text|<image|href|<script/); assert.ok(numbers(svg).every(Number.isFinite)); assert.ok(svg.length < 20000);
  }
  assert.notEqual(wornProp(propNote(CAP).plain, body(), 200, 300), wornProp(propNote(CAP).plain, body({dy: 40}), 200, 300)); assert.ok(flatBasic(plainNote(plainId(1)).plain).includes('#fafaf7'), '무지티는 전과 같은 길');
  const lens = /fill="#eaf4fb" fill-opacity="([\d.]+)"/.exec(wornProp(propNote(ROUND).plain, body(), 200, 300)); assert.ok(+lens[1] <= .2, '눈이 보이게 알은 거의 투명');
});
test('사용자가 넣는 그림: 무지티와 같은 폴더·같은 이름 규칙(C 볼캡·B 비니·R 둥근 안경·Q 네모 안경·N 목도리)', () => {
  assert.deepEqual(['PLAIN-C05-w.png', 'plain-r01.png', 'PLAIN-N11-w.png'].map(wornName), [{plain: 'C05', on: true}, {plain: 'R01', on: false}, {plain: 'N11', on: true}]); assert.equal(wornName('PLAIN-X01.png')?.plain, undefined);
  const F = n => `propFile${String(n).padStart(12, 'A')}`, got = wornFiles([{id: F(1), name: 'PLAIN-C05-w.png', time: '2026-12-20T00:00:00Z', w: 1000, h: 1500, v: 'a'}, {id: F(2), name: 'PLAIN-R01.png', time: '2026-12-20T00:00:00Z', w: 1000, h: 1000, v: 'b'}]).plain, keeper = plainKeeper([{id: U(1), metadata: {wardrobe: {plain: got}}}]); assert.deepEqual(plainArt(keeper), got);
  assert.deepEqual(plainFile(keeper, propNote(CAP).plain, 'on'), {note: U(1), id: F(1), v: 'a'}); assert.equal(plainFile(keeper, propNote(ROUND).plain, 'flat').id, F(2)); for (const [id, w] of [[CAP, 'flat'], [propId(5, 'beanie'), 'on'], [ROUND, 'on']]) assert.equal(plainFile(keeper, propNote(id).plain, w), null); assert.equal(plainFile(keeper, plainNote(plainId(5)).plain, 'on'), null);
});
