import test from 'node:test';
import assert from 'node:assert/strict';
import {clothesList, cleanGuess, cropRect, firstIn, groupShots, guessFrom, guessOf, isShotTitle, kindForSlot, newName, openGuess, shotDay, shotTitle, teeKind, withSure, wornByDay, wornGaps, PHOTOS_MAX} from '../app/wardrobe-shot-model.mjs';
import {putWorn, setSlot, shownSlots} from '../app/wardrobe-outfit-model.mjs';
import {clothKindOf, isShot, wardrobeItems} from '../app/note-wardrobe-model.mjs';
import {monthCells} from '../app/repeat-model.mjs';

// 요청 #5186 입은 옷 사진 기록의 계산. 가짜 옷만.
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, D = '2026-10-05';
const row = (id, layer) => ({note_id: U(id), layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false});
const shot = (id, day, rows = [], more = {}) => ({id: U(id), created_at: `2026-10-05T0${id % 10}:00:00Z`, metadata: {folder_id: 'o', wardrobe: {shot: true, worn: [day], outfit: rows, ...more}}});
const cloth = (id, wardrobe = {}) => ({id: U(id), metadata: {folder_id: 'k', wardrobe}});
const g = (slot, more = {}) => ({slot, name: '', color: '', look: '', id: null, alike: [], ...more});

test('사진 묶기: 날마다 하나, 넉 장이 넘으면 나눔, 늦은 날 먼저', () => {
  const got = groupShots([{file: 1, day: '2026-10-03'}, {file: 2, day: D}, ...[3, 4, 5, 6].map(file => ({file, day: D}))]);
  assert.deepEqual(got, [{day: D, files: [2, 3, 4, 5]}, {day: D, files: [6]}, {day: '2026-10-03', files: [1]}]); assert.equal(PHOTOS_MAX, 4);
  assert.equal(shotTitle(D), '10월 5일 입은 옷'); assert.equal(isShotTitle(shotTitle(D)), true); assert.equal(isShotTitle('가상 이름'), false); assert.equal(shotDay(shot(1, D)), D); assert.equal(shotDay(cloth(1, {worn: [D]})), null);
});

test('보내는 목록에는 옷 id가 없고, 돌아온 번호는 목록 안의 것만', () => {
  const {ids, send} = clothesList([{id: U(1), slot: 'knit', color: '회색', name: '가상\n니트', info: '회색'}, {id: U(2), slot: 'hanger', name: 'x'}, {id: U(3), slot: 'shoes', color: '', name: '가상 '.repeat(60), info: ''}]);
  assert.deepEqual(ids, [U(1), U(3)]); assert.deepEqual(send[0], {slot: 'knit', color: '회색', text: '가상 니트 · 회색'}); assert.equal([...send[1].text].length, 80); assert.ok(!JSON.stringify(send).includes('0000-4000'));
  const item = (slot, no, alike = [], more = {}) => ({photo: 1, slot, name: '가상', color: '회색', pattern: '체크', neck: '해당 없음', box: [.1, .1, .2, .2], no, alike, ...more});
  assert.deepEqual(guessFrom([item('knit', 1), item('shoes', 9, [2, 0, 3, -1, '1'])], ids, ['f1']), [{slot: 'knit', name: '가상', color: '회색', look: '체크', box: [.1, .1, .2, .2], file: 'f1', id: U(1), alike: []}, {slot: 'shoes', name: '가상', color: '회색', look: '체크', box: [.1, .1, .2, .2], file: 'f1', id: null, alike: [U(3)]}]);
  assert.equal(guessFrom([item('knit', 1, [], {photo: 5})], ids, ['f1'])[0].box, undefined); assert.deepEqual(guessFrom('x', ids, []), []); assert.deepEqual(guessFrom([null, 3, item('robe', 1), item('constructor', 1)], ids, []), []);
});

test('서버에 적힌 읽은 값도 모양을 맞춘다', () => {
  assert.deepEqual(cleanGuess([g('knit', {id: 'x', alike: ['y', U(1), U(1)], color: '무지개', box: [0, 0, 2, 1], file: 'f'}), g('knit'), ...Array(6).fill(g('acc'))]).map(x => [x.slot, x.id, x.alike.length, x.color, !!x.box]), [['knit', null, 1, '', false], ['knit', null, 0, '', false], ...Array(4).fill(['acc', null, 0, '', false])]);
  assert.deepEqual(guessOf({metadata: {wardrobe: {guess: {a: 1}}}}), []); assert.deepEqual(guessOf(null), []);
});

test('확실한 것만 미리 얹고, 손댄 자리·이미 고른 자리는 그대로, 나머지는 고르라고 한다', () => {
  const slots = {[U(1)]: 'knit', [U(2)]: 'shirt', [U(3)]: 'bottom', [U(4)]: 'acc'}, slotOf = id => slots[id] || null, guess = [g('knit', {id: U(1)}), g('bottom', {alike: [U(3)]}), g('shoes'), g('acc', {id: U(4)}), g('outer', {id: U(99)})];
  const rows = withSure([], guess, slotOf); assert.deepEqual([shownSlots(rows).knit, shownSlots(rows).bottom, shownSlots(rows).acc], [[U(1)], [], [U(4)]]); assert.deepEqual(openGuess(rows, guess).map(x => x.slot), ['bottom', 'shoes', 'outer']); // 없어진 옷도 다시 고르게
  assert.deepEqual(withSure([], guess, slotOf, new Set(['knit', 'acc'])), []); assert.deepEqual(withSure([row(5, 'knit')], [g('knit', {id: U(1)})], slotOf), [row(5, 'knit')]);
  assert.deepEqual(openGuess(rows, guess, new Set(['shoes', 'outer'])).map(x => x.slot), ['bottom']); assert.deepEqual(openGuess(setSlot(rows, 'bottom', U(3)), guess, new Set(['shoes', 'outer'])), []);
  assert.deepEqual(openGuess([row(2, 'shirt')], [g('knit', {alike: [U(2)]})]), []); // 니트로 읽혔지만 셔츠 줄의 옷을 고름
  assert.deepEqual(firstIn([g('knit', {alike: [U(2), U(1)]})], 'knit'), [U(2), U(1)]);
});

test('새 옷: 이름과 종류를 미리 채우고, 사진에서 그 옷만 자르되 위(얼굴 쪽)로는 넓히지 않는다', () => {
  assert.equal(newName({name: '회색 니트', color: '회색'}, 'knit'), '회색 니트'); assert.equal(newName({name: '', color: '흰색'}, 'tee'), '흰색 티셔츠'); assert.equal(newName(null, 'shoes'), '신발');
  const kinds = ['겉옷', '상의', '하의', '신발', '모자', '소품'].map(name => ({name})), slotOfKind = name => clothKindOf(name, '가상 셔츠');
  assert.deepEqual(['shirt', 'tee', 'outer', 'hat'].map(s => kindForSlot(kinds, s, slotOfKind).name), ['상의', '상의', '겉옷', '모자']); assert.equal(kindForSlot([{name: '니트'}, {name: '셔츠'}], 'shirt', n => clothKindOf(n)).name, '셔츠');
  assert.deepEqual(cropRect([.5, .25, .25, .5], 200, 400), {x: 94, y: 100, w: 62, h: 212}); assert.deepEqual(cropRect([0, 0, 1, 1], 100, 50), {x: 0, y: 0, w: 100, h: 50});
});

test('입은 날을 옷에 맞추기: 더할 것·뺄 것만, 사람이 적은 날은 그대로, 두 번 계산하면 없음', () => {
  const s = shot(1, D, [row(11, 'knit'), row(12, 'bottom'), row(13, 'shoes')]), old = '2026-10-01';
  const clothes = [cloth(11), cloth(12, {worn: [D]}), cloth(13, {worn: [old], worn_by: {[old]: [U(1)]}}), cloth(14, {worn: [D], worn_by: {[D]: [U(1), U(9)]}})];
  const gaps = wornGaps(s, clothes); assert.deepEqual(gaps, [{id: U(11), day: D, on: true}, {id: U(13), day: old, on: false}, {id: U(13), day: D, on: true}, {id: U(14), day: D, on: false}]);
  const apply = (list, all) => all.map(c => list.filter(x => x.id === c.id).reduce((n, x) => ({...n, metadata: {...n.metadata, wardrobe: {...n.metadata.wardrobe, ...putWorn(n.metadata.wardrobe, x.day, x.on, U(1))}}}), c)), next = apply(gaps, clothes);
  assert.deepEqual(wornGaps(s, next), []); assert.deepEqual(next[3].metadata.wardrobe, {worn: [D], worn_by: {[D]: [U(9)]}}); // 다른 코디가 적은 것은 남음
  const gone = apply(wornGaps(s, next, {gone: true}), next); assert.deepEqual(gone.map(c => c.metadata.wardrobe.worn), [[], [D], [], [D]]);
  const full = cloth(11, {worn: Array.from({length: 365}, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))}); assert.deepEqual(wornGaps(s, [full]), []); // 365개에 밀려난 날을 열 때마다 다시 적지 않는다
});

test('달력: 기록 먼저, 같은 옷의 코디는 한 번만, 내 코디에는 기록이 안 나온다', () => {
  const look = (id, rows, worn) => ({id: U(id), metadata: {folder_id: 'o', wardrobe: {outfit: rows, worn}}}), a = shot(2, D, [row(11, 'knit')]), b = shot(1, D), same = look(21, [row(11, 'knit')], [D, '2026-10-04']), other = look(22, [row(12, 'knit')], [D]), blank = look(23, [], [D]);
  const days = wornByDay([same, other, a, b, blank]); assert.deepEqual(days.get(D).map(n => n.id), [b, a, other, blank].map(n => n.id)); assert.deepEqual(days.get('2026-10-04').map(n => n.id), [same.id]);
  const folders = [{id: 'r'}, {id: 'o', parent_id: 'r', name: '코디'}, {id: 'k', parent_id: 'r', name: '상의'}], list = outfit => wardrobeItems({rootId: 'r', folders, notes: [a, same, cloth(11)], folderOf: n => n.metadata.folder_id, outfit}).map(x => x.note.id);
  assert.deepEqual([list(true), list('shot'), list(false)], [[same.id], [a.id], [U(11)]]); assert.equal(isShot(a), true); assert.equal(isShot({metadata: {wardrobe: {shot: 'yes'}}}), false);
});

test('달 격자는 어느 달이나 여섯 줄', () => { for (const m of ['2026-02', '2026-08', '2026-10', '2027-02']) { const cells = monthCells(m, new Set(), D); assert.equal(cells.length, 42); assert.equal(new Date(cells[0].day + 'T00:00:00Z').getUTCDay(), 0); assert.ok(cells[0].day <= `${m}-01`); } });
test('사진에서 찾은 새 티셔츠는 이름의 소매를 보고 티셔츠 종류로, 티셔츠 종류가 없으면 정하지 않는다', () => {
  const kinds = ['상의', '셔츠', '반팔 티셔츠', '긴팔 티셔츠'].map(name => ({name})), of = (list, name) => teeKind(list, name)?.name;
  assert.deepEqual([of(kinds, '흰 로고'), of(kinds, '줄무늬 긴팔'), of([{name: '티셔츠'}], '줄무늬 긴팔'), of([{name: '상의'}], '흰 반팔')], ['반팔 티셔츠', '긴팔 티셔츠', '티셔츠', undefined]);
});

test('겹쳐 입은 사진: 갈래가 다른 두 벌은 함께 얹고, 같은 갈래면 이미 고른 옷을 지킨다. 빈 겹만 더 고르라고 한다', () => {
  const part = {[U(11)]: 'tee', [U(12)]: 'sweat', [U(13)]: 'sweat', [U(14)]: 'knit', [U(15)]: 'mid'}, slot = {[U(11)]: 'tee', [U(12)]: 'tee', [U(13)]: 'tee', [U(14)]: 'knit', [U(15)]: 'knit'}, partOf = id => part[id] || 'tee', slotOf = id => slot[id] || null;
  const guess = [g('tee', {id: U(12), name: '맨투맨'}), g('tee', {id: U(11), name: '티셔츠'}), g('knit', {id: U(15), name: '플리스'}), g('knit', {id: U(14), name: '니트'})], rows = withSure([], guess, slotOf, new Set(), partOf); assert.deepEqual([shownSlots(rows).tee, shownSlots(rows).knit], [[U(11), U(12)], [U(14), U(15)]]); assert.deepEqual(openGuess(rows, guess, new Set(), partOf), []);
  const kept = withSure([row(13, 'tee')], guess.slice(0, 1), slotOf, new Set(), partOf); assert.deepEqual(shownSlots(kept).tee, [U(13)]);
  assert.deepEqual(openGuess([row(13, 'tee')], [g('tee', {name: '흰 티셔츠'}), g('tee', {name: '회색 후디'})], new Set(), partOf).map(x => x.name), ['흰 티셔츠']);
});
test('유니폼은 받쳐 입는 티와 같은 갈래라 사진에서 읽어도 둘을 함께 놓지 않는다', () => {
  const part = id => (id === U(21) ? 'kit' : id === U(22) ? 'long' : 'tee'), at = () => 'tee', both = (...n) => shownSlots(withSure([], n.map(i => g('tee', {id: U(i), name: '가상'})), at, new Set(), part)).tee;
  assert.deepEqual(both(21, 23), [U(21)]); assert.deepEqual(both(21, 22), [U(22), U(21)]);
});
