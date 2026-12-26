// 옷장 코디 계산(app/wardrobe-outfit-model.mjs) — 화면 없는 시험. 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/wardrobe-outfit-model.mjs';
import {templateDef} from '../app/note-props-model.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [KNIT, SHIRT, PANTS, COAT, SHOES, BAG] = [1, 2, 3, 4, 5, 6].map(U), DAY = '2026-12-01';
const ids = rows => rows.map(r => [r.note_id, r.layer]);
const set = list => m.cleanOutfit(list.map(([id, layer]) => m.entry(id, layer)));

test('저장 모양: 모르는 층·같은 옷 두 번·이상한 값·12벌 넘는 줄은 빠지고 설계 4-2 칸만 남는다', () => {
  const got = m.cleanOutfit([{note_id: COAT, layer: 'outer', order: 0, dx: 999, dy: 'x', hidden: 1, extra: '<img>'}, {note_id: PANTS, layer: 'bottom', tuck: true}, {note_id: PANTS, layer: 'acc'}, {note_id: 'x', layer: 'acc'}, {note_id: KNIT, layer: 'cape'}, null]);
  assert.deepEqual(got, [{note_id: PANTS, layer: 'bottom', order: 0, dx: 0, dy: 0, hidden: false, tuck: true}, {note_id: COAT, layer: 'outer', order: 0, dx: 90, dy: 0, hidden: false, tuck: false}]);
  assert.equal(m.cleanOutfit(Array.from({length: 30}, (_, i) => ({note_id: U(i + 10), layer: 'acc'}))).length, m.LAYERS_MAX); assert.deepEqual(m.cleanOutfit('x'), []);
});
test('겹치는 차례: 하의 → 안쪽 → 바깥 → 겉옷 → 신발 → 소품, 넣어 입기면 하의가 안쪽 상의 위, 뺀 옷은 안 그림', () => {
  const rows = set([[COAT, 'outer'], [SHIRT, 'top_in'], [BAG, 'acc'], [KNIT, 'top_out'], [SHOES, 'shoes'], [PANTS, 'bottom']]);
  assert.deepEqual(ids(m.drawOrder(rows)), [[PANTS, 'bottom'], [SHIRT, 'top_in'], [KNIT, 'top_out'], [COAT, 'outer'], [SHOES, 'shoes'], [BAG, 'acc']]);
  assert.deepEqual(m.drawOrder(rows.map(r => r.layer === 'bottom' ? {...r, tuck: true} : r)).map(r => r.note_id), [SHIRT, PANTS, KNIT, COAT, SHOES, BAG]); assert.equal(m.drawOrder(rows.map(r => r.note_id === COAT ? {...r, hidden: true} : r)).length, 5);
});
test('자리: 그림 속 옷 크기가 달라도 목선·길이가 같고, 총장이 있으면 길이를 따르며, 사람이 맞춘 값은 범위 안에서만', () => {
  const at = (box, more) => { const p = m.placeGarment({layer: 'top_in', box, ...more}); return {top: p.top + box.y * p.height, h: box.h * p.height, mid: p.left + (box.x + box.w / 2) * p.width}; };
  const big = {x: .1, y: .1, w: .8, h: .8, ratio: 1}, small = {x: .3, y: .25, w: .4, h: .4, ratio: 1};
  for (const b of [big, small]) { const p = at(b); assert.ok(Math.abs(p.top - 40) < .01 && Math.abs(p.mid - 90) < .01 && Math.abs(p.h - at(big).h) < .01); }
  assert.ok(at(big, {length: 80}).h > at(big, {length: 60}).h); assert.equal(at(big, {length: 900}).h, at(big, {length: 100}).h);
  const moved = at(big, {place: {x: 5, y: -3, k: 1.1}}); assert.ok(Math.abs(moved.top - 37) < .01 && Math.abs(moved.mid - 95) < .01 && Math.abs(moved.h / at(big).h - 1.1) < .001);
  assert.deepEqual(m.cleanPlace({x: 9999, y: NaN, k: 50}), {x: m.PLACE.x, y: 0, k: m.PLACE.max}); assert.equal(m.cleanPlace({x: 0, y: 0, k: 1}), null); assert.equal(m.cleanPlace('x'), null);
  const alpha = new Uint8Array(100); for (const i of [23, 24, 33, 34]) alpha[i] = 255; assert.deepEqual(m.opaqueBox(alpha, 10), {x: .3, y: .2, w: .2, h: .2, ratio: 1}); assert.equal(m.opaqueBox(new Uint8Array(100), 10).w, 1);
});
test('입은 날: 코디가 적은 날만 코디에서 빠지고, 따로 적은 날과 다른 코디가 적은 날은 남는다', () => {
  const a = U(50), b = U(51), own = {worn: [DAY]};
  assert.equal(m.putWorn(own, DAY, true, a), null); assert.equal(m.putWorn(own, DAY, false, a), null);
  const one = m.putWorn({}, DAY, true, a); assert.deepEqual(one, {worn: [DAY], worn_by: {[DAY]: [a]}}); const two = m.putWorn(one, DAY, true, b); assert.deepEqual(two.worn_by[DAY], [a, b]);
  assert.deepEqual(m.putWorn(two, DAY, false, a), {worn: [DAY], worn_by: {[DAY]: [b]}}); assert.deepEqual(m.putWorn(one, DAY, false, a), {worn: [], worn_by: {}});
  assert.deepEqual(m.putWorn(two, DAY, false), {worn: [], worn_by: {}}); assert.equal(m.putWorn({}, 'x', true), null);
  assert.deepEqual(m.restoreDay({worn: ['2026-12-02'], worn_by: {}}, DAY, two), {worn: [DAY, '2026-12-02'], worn_by: {[DAY]: [a, b]}});
});

const HEAD = ['이름', '계절', '겉옷', '바깥 상의', '안쪽 상의', '하의', '신발', '소품', '이유'], CODES = new Map([['J-01', COAT], ['K-01', KNIT], ['K-02', SHIRT], ['P-01', PANTS]]);
const defs = templateDef(null, 'wardrobe'), row = (over = {}) => m.readOutfits([HEAD, HEAD.map(h => ({'이름': '가을 출근', '계절': '가을, 겨울', '겉옷': 'j-01', '바깥 상의': 'K-01', '하의': 'P-01', '이유': '차분한 색끼리', ...over})[h] ?? '')])[0];
const noteOf = got => ({id: U(99), title: got.title, props: got.props, raw_text: got.why, doc: null, metadata: {wardrobe: {outfit: got.outfit, sheet: got.sheet}}});
test('코디 탭 읽기: 제목은 이름으로, 이름 없는 줄·같은 이름은 건너뜀, 탭이 없거나 비면 빈 목록, 길이·개수 상한', () => {
  for (const none of [undefined, null, [], [[]], [HEAD], [['다른 제목'], ['x']], 'x']) assert.deepEqual(m.readOutfits(none), []);
  const got = m.readOutfits([['이유', '이름(한글)', '하의'], ['<img src=x>', ' 가을  출근 ', 'p-01, P-01，B-2'], ['', '가을 출근', 'X'], ['x', '', 'X'], ['가'.repeat(900), '나'.repeat(300), '1,2,3,4,5,6,7']]);
  assert.deepEqual(got[0], {key: '가을 출근', name: '가을 출근', season: undefined, why: '<img src=x>', slots: {bottom: ['P-01', 'B-2']}});
  assert.deepEqual([got.length, got[1].name.length, got[1].why.length, got[1].slots.bottom.length], [2, m.OUTFIT_NAME_MAX, m.WHY_MAX, 5]);
  assert.equal(m.readOutfits([HEAD, ...Array.from({length: 300}, (_, i) => ['코디' + i])]).length, m.OUTFIT_ROWS_MAX);
});
test('시트 반영: 두 번 읽어도 그대로, 사람이 바꾼 층·계절·글은 지키고 나머지는 따라가며, 모르는 코드는 그 자리만 비움', () => {
  const made = m.mergeOutfit(null, row({'신발': 'S-99'}), CODES, defs); assert.deepEqual(ids(made.outfit), [[PANTS, 'bottom'], [KNIT, 'top_out'], [COAT, 'outer']]); assert.equal(made.why, '차분한 색끼리');
  const note = JSON.parse(JSON.stringify(noteOf(made))); assert.equal(m.mergeOutfit(note, row({'신발': 'S-99'}), CODES, defs).same, true);
  const later = m.mergeOutfit(note, row({'신발': 'S-99'}), new Map([...CODES, ['S-99', SHOES]]), defs); assert.deepEqual(ids(later.outfit).at(-1), [SHOES, 'shoes']);
  // 겉옷을 사람이 뺌 + 글을 사람이 고침 → 시트가 둘 다 바꿔도 지킴, 바깥 상의는 따라감. 뺀 채 보기(hidden)는 남음.
  note.metadata.wardrobe.outfit = m.dropCloth(note.metadata.wardrobe.outfit, COAT).map(r => r.note_id === PANTS ? {...r, hidden: true} : r); note.raw_text = '내 글';
  const next = m.mergeOutfit(note, row({'겉옷': 'K-02', '바깥 상의': 'K-02', '이유': '새 이유'}), CODES, defs);
  assert.deepEqual(ids(next.outfit), [[PANTS, 'bottom'], [SHIRT, 'top_out']]); assert.equal(next.why, '내 글'); assert.equal(next.outfit[0].hidden, true);
  // 칸은 그대로인데 옷이 휴지통에 있으면 자리를 남기고, 칸을 비우면 빠진다
  const base = noteOf(m.mergeOutfit(null, row(), CODES, defs)); assert.equal(m.mergeOutfit(base, row(), new Map([['P-01', PANTS], ['K-01', KNIT]]), defs).same, true);
  assert.deepEqual(ids(m.mergeOutfit(base, row({'겉옷': ''}), CODES, defs).outfit), [[PANTS, 'bottom'], [KNIT, 'top_out']]);
  assert.equal(m.mergeOutfit(null, row(), new Map(), defs).empty, true);
});
test('손으로 만든 같은 이름 코디: 이어지되 이미 넣은 층은 그대로, 빈 층만 채움. 이름은 늘 같은 노트 id', async () => {
  const mine = {id: U(98), title: '가을 출근', props: null, raw_text: '', metadata: {wardrobe: {outfit: set([[SHIRT, 'top_in'], [U(40), 'bottom']])}}};
  assert.deepEqual(m.planOutfits([row()], [mine]), [{item: row(), id: U(98)}]); assert.equal(m.planOutfits([row()], [mine, {...mine, id: U(97)}])[0].id, null);
  const got = m.mergeOutfit(mine, row({'안쪽 상의': 'K-01', '바깥 상의': ''}), CODES, defs); assert.deepEqual(ids(got.outfit), [[U(40), 'bottom'], [SHIRT, 'top_in'], [COAT, 'outer']]);
  const renamed = {...noteOf(got), id: U(96), title: '내 이름'}; assert.equal(m.planOutfits([row()], [renamed])[0].id, U(96));
  const id = await m.outfitId('w', 'r', '가을 출근'); assert.equal(id, await m.outfitId('w', 'r', m.outfitKey(' 가을   출근 '))); assert.notEqual(id, await m.outfitId('w', 'r', '겨울')); assert.match(m.outfitGone(id), /^OUTFIT:[0-9A-F]{12}$/);
});

// ---------- 안쪽 옷이 겉옷 밖으로 안 나오게(fitInside) — 가짜 알파만 ----------
const N = m.SPAN_N;
// 가로 [x0, x1) 세로 [y0, y1)(0~1 비율)가 불투명인 가짜 그림(몸통 + 양쪽 소매 선택).
const art = (rects) => { const a = new Uint8Array(N * N); for (const [x0, y0, x1, y1] of rects) for (let y = Math.floor(y0 * N); y < Math.floor(y1 * N); y++) for (let x = Math.floor(x0 * N); x < Math.floor(x1 * N); x++) a[y * N + x] = 255; return a; };
const piece = (id, layer, rects, params = {}) => { const alpha = art(rects), box = m.opaqueBox(alpha, N, 1); return {id, layer, runs: m.rowRuns(alpha, N), box, alpha, params: {layer, box, length: null, name: '', icon: false, ...params}}; };
const placed = (x, fits, extra = {}) => m.placeGarment({...x.params, ...extra, fit: fits.get(x.id) || null});
const edges = (x, fits, y, extra) => { const at = placed(x, fits, extra), row = m.profile(at, x.runs, x.box)[y]; return row && [row[0][0], row.at(-1)[1]]; };
const WIDE = [[0, 0, 1, 1]], NARROW = [[.2, 0, .8, 1]];
test('안쪽 옷 줄 끝이 겉옷 안에: 겉옷보다 넓은 니트는 줄고 조금 내려가며, 겉옷 없으면 원래 크기', () => {
  const coat = piece('c', 'outer', NARROW), knit = piece('k', 'top_out', WIDE), fits = m.fitInside([knit, coat]);
  assert.ok(fits.get('k').k < 1 && fits.get('k').k >= m.SHRINK.min - 1e-6 && fits.get('k').dy >= 0 && fits.get('k').dy <= m.DROP_MAX);
  const wall = m.profile(placed(coat, fits), coat.runs, coat.box, N, true);
  const mine = m.profile(placed(knit, fits), knit.runs, knit.box);
  for (let y = 0; y < m.STAGE.h; y++) if (mine[y] && wall[y]) assert.ok(mine[y][0][0] >= wall[y][0][0] - 1e-6 && mine[y].at(-1)[1] <= wall[y].at(-1)[1] + 1e-6, `줄 ${y}`);
  assert.equal(m.fitInside([knit]).size, 0); assert.equal(m.fitInside([coat, piece('p', 'bottom', NARROW)]).size, 0);
  assert.deepEqual(m.placeGarment({...knit.params, fit: null}), m.placeGarment(knit.params));
});
test('맞춘 값은 계산 뒤에 그대로 더해지고, 겉옷이 더 넓으면 그대로 둔다', () => {
  const coat = piece('c', 'outer', WIDE), knit = piece('k', 'top_out', NARROW);
  assert.equal(m.fitInside([knit, coat]).size, 0);
  const wide = piece('k', 'top_out', WIDE), narrow = piece('c', 'outer', NARROW), fits = m.fitInside([wide, narrow]), base = placed(wide, fits), moved = placed(wide, fits, {place: {x: 6, y: 4, k: 1.2}, dx: 1, dy: 2});
  assert.ok(Math.abs((moved.height / base.height) - 1.2) < 1e-9); assert.ok(Math.abs(moved.left + moved.width / 2 - (base.left + base.width / 2) - 7) < 1e-6);
});
test('겉옷 아래로 나온 밑단은 그대로 두고, 겉옷 없이 안쪽·바깥 상의만 있어도 안쪽 상의는 바깥 상의 안에 들어온다(깃은 조금 보여도 됨)', () => {
  const short = piece('c', 'outer', NARROW, {length: 45}), knit = piece('k', 'top_out', NARROW), fits = m.fitInside([knit, short]);
  assert.equal(fits.get('k'), undefined, '넓지 않은 니트는 그대로(밑단이 겉옷 아래로 나와도 줄지 않음)');
  const shirt = piece('s', 'top_in', WIDE), sweater = piece('w', 'top_out', NARROW), two = m.fitInside([shirt, sweater]);
  assert.ok(two.get('s').k < 1 && !two.has('w'));
  const solo = placed(shirt, two), wall = m.profile(placed(sweater, two), sweater.runs, sweater.box, N, true), mine = m.profile(solo, shirt.runs, shirt.box);
  for (let y = 0; y < m.STAGE.h; y++) if (mine[y] && wall[y] && y > solo.top + 1 + m.COLLAR) assert.ok(mine[y][0][0] >= wall[y][0][0] - m.TOL.inner - 1e-6 && mine[y].at(-1)[1] <= wall[y].at(-1)[1] + m.TOL.inner + 1e-6, `줄 ${y}`);
});
test('소매와 몸통 사이 빈틈으로 안쪽 옷이 비치지 않고, 앞이 열린 가운데 빈 곳은 안쪽 옷이 보여도 된다', () => {
  // 겉옷: 몸통 좌우 + 소매(가운데는 열림, 몸통과 소매 사이 좁은 빈틈)
  const open = piece('c', 'outer', [[0, 0, .15, 1], [.85, 0, 1, 1]]), knit = piece('k', 'top_out', [[.3, 0, .7, 1]]), fits = m.fitInside([knit, open]);
  assert.equal(fits.get('k'), undefined, '가운데 열린 곳에 있는 니트는 그대로');
  const gap = piece('g', 'outer', [[0, 0, .2, 1], [.3, 0, .7, 1], [.8, 0, 1, 1]]), got = m.fitInside([piece('k', 'top_out', [[.1, 0, .9, 1]]), gap]);
  assert.ok(got.get('k').k < 1, '소매 빈틈에 걸치는 넓은 니트는 줄어든다');
});

test('모자 자리: 한 벌만, 없이가 있고, 시트 코디 탭의 모자 칸도 읽으며, 없으면 빈 자리로 남지 않는다', () => {
  const hat = U(9), rows = m.setSlot(set([[KNIT, 'top_in'], [PANTS, 'bottom']]), 'hat', hat); assert.deepEqual(m.shownSlots(rows).hat, [hat]); assert.deepEqual(m.shownSlots(m.setSlot(rows, 'hat', BAG)).hat, [BAG]); assert.deepEqual(ids(m.setSlot(rows, 'hat', null)), [[PANTS, 'bottom'], [KNIT, 'top_in']]);
  assert.deepEqual(m.readOutfits([['이름', '모자'], ['가상', 'H-01']])[0].slots, {hat: ['H-01']});
});

// ---------- 종류 자리(요청 4873번) ----------
const TEE = U(7), KNIT2 = U(8);
test('줄 이름은 입는 자리: 겉옷·미드레이어·셔츠·티셔츠·맨투맨·하의·신발·모자·소품 차례, 겹치는 차례는 하의 → 티셔츠 → 셔츠 → 니트 → 겉옷', () => {
  assert.deepEqual(Object.values(m.SLOT_NAMES), ['겉옷', '미드레이어', '셔츠', '티셔츠·맨투맨', '하의', '신발', '모자', '소품']);
  assert.equal('CAN_EMPTY' in m, false);
  const rows = set([[COAT, 'outer'], [KNIT, 'knit'], [TEE, 'tee'], [SHIRT, 'shirt'], [PANTS, 'bottom']]);
  assert.deepEqual(ids(m.drawOrder(rows)), [[PANTS, 'bottom'], [TEE, 'tee'], [SHIRT, 'shirt'], [KNIT, 'knit'], [COAT, 'outer']]);
  assert.deepEqual(m.drawOrder(rows.map(r => r.layer === 'bottom' ? {...r, tuck: true} : r)).map(r => r.note_id), [TEE, PANTS, SHIRT, KNIT, COAT]);
});
test('한 줄만 바뀐다: 니트를 [없이]로 해도 셔츠는 셔츠 줄에 남고 위로 올라가지 않으며, 니트 줄에 다른 니트를 넣으면 앞 니트만 빠진다', () => {
  const rows = set([[KNIT, 'knit'], [SHIRT, 'shirt'], [PANTS, 'bottom']]), off = m.setSlot(rows, 'knit', null);
  assert.deepEqual(m.shownSlots(off).knit, []); assert.deepEqual(m.shownSlots(off).shirt, [SHIRT]); assert.deepEqual(ids(off), [[PANTS, 'bottom'], [SHIRT, 'shirt']]);
  const two = m.setSlot(rows, 'knit', KNIT2); assert.deepEqual(m.shownSlots(two).knit, [KNIT2]); assert.deepEqual(m.shownSlots(two).shirt, [SHIRT]);
  const tee = m.setSlot(off, 'tee', TEE); assert.deepEqual(ids(tee), [[PANTS, 'bottom'], [TEE, 'tee'], [SHIRT, 'shirt']]);
  assert.deepEqual(ids(m.setSlot(tee, 'shirt', null)), [[PANTS, 'bottom'], [TEE, 'tee']]);
});
test('옛 코디(안쪽·바깥 상의 자리)는 읽을 때 옷의 지금 종류 줄로 옮기고, 못 찾은 옷은 바깥 = 니트·안쪽 = 셔츠, 다른 자리는 그대로', () => {
  const kinds = new Map([[KNIT, 'knit'], [SHIRT, 'shirt'], [TEE, 'tee']]), topOf = id => kinds.get(id) || null;
  const old = m.cleanOutfit([{note_id: SHIRT, layer: 'top_out'}, {note_id: KNIT, layer: 'top_in'}, {note_id: PANTS, layer: 'bottom'}, {note_id: COAT, layer: 'outer'}]);
  assert.deepEqual(ids(m.kindRows(old, topOf)), [[PANTS, 'bottom'], [SHIRT, 'shirt'], [KNIT, 'knit'], [COAT, 'outer']]);
  const lone = m.cleanOutfit([{note_id: TEE, layer: 'top_in'}, {note_id: PANTS, layer: 'bottom'}]); assert.deepEqual(m.shownSlots(m.kindRows(lone, topOf)).tee, [TEE]);
  assert.deepEqual(ids(m.kindRows(m.cleanOutfit([{note_id: U(70), layer: 'top_out'}, {note_id: U(71), layer: 'top_in'}]), () => null)), [[U(71), 'shirt'], [U(70), 'knit']]);
  // 이미 새 형식이어도 옷의 종류가 바뀌었으면 제 줄로
  assert.deepEqual(ids(m.kindRows(set([[TEE, 'shirt']]), topOf)), [[TEE, 'tee']]);
  const plain = set([[PANTS, 'bottom'], [COAT, 'outer']]); assert.equal(m.kindRows(plain, topOf), plain);
  // kindRows 없이 읽어도 옛 줄이 빈 칸으로 사라지지 않는다
  assert.deepEqual(m.shownSlots(old).knit, [SHIRT]); assert.deepEqual(m.shownSlots(old).shirt, [KNIT]);
  // 시트 코디 탭의 새 칸
  assert.deepEqual(m.readOutfits([['이름', '니트', '셔츠', '티셔츠'], ['가상', 'K-01', 'K-02', 'T-01']])[0].slots, {knit: ['K-01'], shirt: ['K-02'], tee: ['T-01']});
});
test('시트 코디 탭(옛 칸 바깥 상의·안쪽 상의)도 옷의 종류 줄로 맞춰 견준다: 앱이 종류 줄로 옮겨 저장한 뒤 시트가 바깥 상의를 비우면 그 니트가 빠진다', () => {
  const kinds = new Map([[KNIT, 'knit'], [SHIRT, 'shirt']]), topOf = id => kinds.get(id) || null;
  const made = m.mergeOutfit(null, row({'안쪽 상의': 'K-02'}), CODES, defs, topOf); assert.deepEqual(ids(made.outfit), [[PANTS, 'bottom'], [SHIRT, 'shirt'], [KNIT, 'knit'], [COAT, 'outer']]);
  assert.equal('top_out' in made.sheet.last, false); assert.deepEqual([made.sheet.last.knit, made.sheet.last.shirt, made.sheet.last.tee], [KNIT, SHIRT, '']);
  const note = JSON.parse(JSON.stringify(noteOf(made))); assert.equal(m.mergeOutfit(note, row({'안쪽 상의': 'K-02'}), CODES, defs, topOf).same, true, '두 번 읽어도 그대로');
  // 옛 방식으로 저장돼 있던 코디(옛 칸 이름의 last)도 같은 결과
  const legacy = JSON.parse(JSON.stringify(noteOf(m.mergeOutfit(null, row({'안쪽 상의': 'K-02'}), CODES, defs))));
  assert.deepEqual(legacy.metadata.wardrobe.outfit.map(r => r.layer), ['bottom', 'top_in', 'top_out', 'outer']);
  const off = m.mergeOutfit(legacy, row({'안쪽 상의': 'K-02', '바깥 상의': ''}), CODES, defs, topOf); assert.deepEqual(ids(off.outfit), [[PANTS, 'bottom'], [SHIRT, 'shirt'], [COAT, 'outer']]);
  // 사람이 앱에서 니트를 다른 니트로 바꿨으면 시트가 그대로여도 지킨다
  const mine = {...note, metadata: {wardrobe: {...note.metadata.wardrobe, outfit: m.setSlot(note.metadata.wardrobe.outfit, 'knit', U(30))}}}; kinds.set(U(30), 'knit');
  assert.deepEqual(m.shownSlots(m.mergeOutfit(mine, row({'안쪽 상의': 'K-02'}), CODES, defs, topOf).outfit).knit, [U(30)]);
  // 새 칸(니트·셔츠·티셔츠)
  const fresh = m.mergeOutfit(null, m.readOutfits([['이름', '니트', '셔츠', '하의'], ['가상', 'K-01', 'K-02', 'P-01']])[0], CODES, defs, topOf); assert.deepEqual(ids(fresh.outfit), [[PANTS, 'bottom'], [SHIRT, 'shirt'], [KNIT, 'knit']]);
});

// ---------- 한 줄에서 한 겹 더(설계 docs/design/wardrobe-layers.md 2절) ----------
const [HALF, HALF2, LONG_T, SWEAT, HOODIE, CARD, FLEECE, VEST, SHELL] = [41, 42, 43, 44, 45, 46, 47, 48, 49].map(U);
const LAYER = {[HALF]: ['tee', 'tee'], [HALF2]: ['tee', 'tee'], [LONG_T]: ['tee', 'long'], [SWEAT]: ['tee', 'sweat'], [HOODIE]: ['tee', 'sweat'], [KNIT]: ['knit', 'knit'], [CARD]: ['knit', 'knit'], [FLEECE]: ['knit', 'mid'], [VEST]: ['knit', 'mid'], [SHIRT]: ['shirt', 'shirt'], [SHELL]: ['outer', 'outer']};
const topOf = id => LAYER[id]?.[0] || null, partOf = id => LAYER[id]?.[1] || 'tee', tap = (rows, ...ids) => ids.reduce((r, id) => m.tapCloth(r, topOf(id), id, partOf), rows);
test('겹쳐 고르기: 갈래가 다르면 겹치고, 같으면 바뀌고, 다시 누르면 빠지고, [없이]는 모두 비운다. 누른 차례와 상관없이 안 → 밖', () => {
  const tee = (...ids) => m.shownSlots(tap([], ...ids)).tee, mid = (...ids) => m.shownSlots(tap([], ...ids)).knit;
  assert.deepEqual(tee(HALF, SWEAT), [HALF, SWEAT]); assert.deepEqual(tee(SWEAT, HALF), [HALF, SWEAT]); assert.deepEqual(tee(SWEAT, HALF, HOODIE), [HALF, HOODIE]); assert.deepEqual(tee(SWEAT, HALF, HALF2), [HALF2, SWEAT]); assert.deepEqual(tee(SWEAT, HALF, HALF), [SWEAT]); assert.deepEqual(tee(SWEAT, HALF, SWEAT), [HALF]);
  assert.deepEqual(tee(HALF, LONG_T), [HALF, LONG_T]); assert.deepEqual(tee(HALF, LONG_T, SWEAT), [HALF, SWEAT], '셋이면 긴팔이 빠짐'); assert.deepEqual(tee(HALF, SWEAT, LONG_T), [LONG_T, SWEAT], '맨투맨 안이 바뀜'); assert.deepEqual(tee(LONG_T, SWEAT, HALF), [HALF, SWEAT]);
  assert.deepEqual(mid(FLEECE, KNIT), [KNIT, FLEECE]); assert.deepEqual(mid(FLEECE, KNIT, VEST), [KNIT, VEST]); assert.deepEqual(mid(KNIT, CARD), [CARD]); assert.deepEqual(mid(KNIT, FLEECE, KNIT), [FLEECE]);
  assert.deepEqual(m.shownSlots(m.setSlot(tap([], HALF, SWEAT, KNIT, FLEECE), 'knit', null)), {...m.shownSlots([]), tee: [HALF, SWEAT]});
  const lone = tap([], SHELL, SHIRT); assert.deepEqual(m.shownSlots(tap(lone, SHELL)).outer, [SHELL], '하나씩 고르는 줄은 전과 같음');
});
test('꼭 되는 조합: 반팔 + 맨투맨 + 플리스 + 셸 / 티 + 셔츠 + 니트 + 경량 패딩 + 셸 / 셔츠 + 맨투맨 + 코트, 저장하고 다시 읽어도 그대로', () => {
  for (const ids of [[HALF, SWEAT, FLEECE, SHELL], [HALF, SHIRT, KNIT, VEST, SHELL], [SHIRT, SWEAT, SHELL]]) {
    const rows = m.setSlot(tap([], ...[...ids].reverse()), 'bottom', PANTS), saved = JSON.parse(JSON.stringify(rows)); assert.equal(rows.length, ids.length + 1);
    const back = m.kindRows(m.outfitOf({metadata: {wardrobe: {outfit: saved}}}), topOf, partOf); assert.deepEqual(back, rows); assert.deepEqual(m.kindRows(back, topOf, partOf), back, '열기만 해서는 바뀌지 않음'); assert.ok(m.sameLook(back, rows));
    assert.equal(new Set(rows.map(r => r.note_id)).size, rows.length, '같은 옷이 두 줄에 없음');
  }
});
test('옛 코디: 니트 자리의 맨투맨·겉옷 자리의 플리스는 열 때 제 줄로, 다른 옷은 그대로', () => {
  const old = set([[PANTS, 'bottom'], [HALF, 'tee'], [SWEAT, 'knit'], [FLEECE, 'outer']]), s = m.shownSlots(m.kindRows(old, topOf, partOf)); assert.deepEqual([s.tee, s.knit, s.outer, s.bottom], [[HALF, SWEAT], [FLEECE], [], [PANTS]]);
  const mixed = m.kindRows(set([[FLEECE, 'knit'], [KNIT, 'knit']]), topOf, partOf); assert.deepEqual(m.shownSlots(mixed).knit, [KNIT, FLEECE], '차례도 안 → 밖');
});
test('시트 코디 탭: 옛 제목(니트·티셔츠)과 새 제목(미드레이어·티셔츠·맨투맨·맨투맨)을 읽고, 니트 칸의 맨투맨은 제 줄로 가며, 시트가 그대로면 바뀌지 않는다', () => {
  assert.deepEqual(m.readOutfits([['이름', '미드레이어', '니트', '티셔츠 · 맨투맨', '맨투맨'], ['가상', 'F-1', 'K-1', 'T-1', 'S-1']])[0].slots, {knit: ['F-1', 'K-1'], tee: ['T-1', 'S-1']});
  const ids = new Map([['S-1', SWEAT], ['T-1', HALF], ['F-1', FLEECE], ['K-1', KNIT], ['P-1', PANTS]]), read = (knit, outer = 'F-1', tee = 'T-1') => m.readOutfits([['이름', '겉옷', '니트', '티셔츠', '하의'], ['가상', outer, knit, tee, 'P-1']])[0], noteAs = got => JSON.parse(JSON.stringify({title: '가상', raw_text: '', props: null, metadata: {wardrobe: {outfit: got.outfit, sheet: got.sheet}}}));
  const made = m.mergeOutfit(null, read('S-1'), ids, [], topOf), s = m.shownSlots(m.kindRows(made.outfit, topOf, partOf)); assert.deepEqual([s.outer, s.knit, s.tee], [[], [FLEECE], [HALF, SWEAT]]);
  assert.equal(m.mergeOutfit(noteAs(made), read('S-1'), ids, [], topOf).same, true, '두 번 읽어도 그대로');
  // 예전에 니트 자리로 저장된 코디(옛 last)도 사람이 고친 것으로 보지 않는다: 시트에서 빼면 빠진다
  const legacy = noteAs(m.mergeOutfit(null, read('S-1'), ids)); assert.deepEqual(m.mergeOutfit(legacy, read('S-1'), ids, [], topOf).outfit.map(r => r.note_id).sort(), [HALF, PANTS, SWEAT, FLEECE].sort());
  const off = m.shownSlots(m.kindRows(m.mergeOutfit(legacy, read(''), ids, [], topOf).outfit, topOf, partOf)); assert.deepEqual([off.tee, off.knit], [[HALF], [FLEECE]]);
  // 사람이 앱에서 한 겹 더 고른 줄은 시트를 다시 읽어도 남는다
  const mine = noteAs(made); mine.metadata.wardrobe.outfit = tap(m.kindRows(made.outfit, topOf, partOf), KNIT); assert.deepEqual(m.shownSlots(m.kindRows(m.mergeOutfit(mine, read('S-1'), ids, [], topOf).outfit, topOf, partOf)).knit, [KNIT, FLEECE]);
});
test('유니폼(kit)은 긴팔과 겹치면 바깥이고, 받쳐 입는 티와는 같은 갈래라 바뀐다', async () => {
  const {plyPart, partOfPly} = await import('../app/note-wardrobe-model.mjs');
  for (const [part, name, want] of [['tee', '가상 축구 유니폼', 'kit'], ['tee', '가상 농구 저지', 'kit'], ['tee', '가상 흰 반팔 티셔츠', 'tee'], ['tee', '가상 축구 이너', 'tee'], ['long', '가상 긴팔 유니폼', 'long'], ['sweat', '가상 농구 후디', 'sweat'], ['knit', '가상 니트', 'knit']]) assert.equal(plyPart(part, name), want, name);
  assert.deepEqual(['kit', 'tee', 'long'].map(partOfPly), ['tee', 'tee', 'long']);
  const [TEE, LONG, KIT, SWEAT] = [901, 902, 903, 904].map(n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`), part = id => ({[TEE]: 'tee', [LONG]: 'long', [KIT]: 'kit', [SWEAT]: 'sweat'})[id], tap = (...list) => m.shownSlots(list.reduce((r, id) => m.tapCloth(r, 'tee', id, part), [])).tee;
  assert.deepEqual(tap(KIT, LONG), [LONG, KIT]); assert.deepEqual(tap(LONG, KIT), [LONG, KIT]); assert.deepEqual(tap(TEE, KIT), [KIT]); assert.deepEqual(tap(KIT, LONG, TEE), [TEE, LONG]); assert.deepEqual(tap(KIT, SWEAT), [KIT, SWEAT]); assert.deepEqual(tap(LONG, KIT, SWEAT), [KIT, SWEAT]);
  const was = [{...m.entry(KIT, 'tee'), order: 0}, {...m.entry(LONG, 'tee'), order: 1}]; assert.deepEqual(m.shownSlots(m.kindRows(was, () => 'tee', part)).tee, [LONG, KIT], '전에 저장한 코디도 열 때 차례가 맞음');
});
