// 오늘 코디 세 벌 고르기·펼친 코디 자리·옷 자리 바꾸기(요청 4756번, 설계 docs/design/wardrobe.md 4-4). 가짜 옷만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {LOOKS, SHARED_MAX, pickLooks, planFor, seasonOf} from '../app/wardrobe-weather-pick.mjs';
import {entry, sameLook, setSlot, shownSlots} from '../app/wardrobe-outfit-model.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, TODAY = '2026-12-19';
const c = (n, name, shape, x = {}) => ({id: U(n), name, shape, seasons: [], color: '', thick: '', text: '', broken: false, favorite: false, worn: [], ...x});
const W = ['겨울'], S = ['여름'];
const CLOSET = [c(1, '가상 울 코트', 'outer', {seasons: W, thick: '두꺼움'}), c(2, '가상 패딩', 'outer', {seasons: W, thick: '아주 두꺼움'}), c(3, '가상 바람막이', 'outer', {seasons: ['봄', '가을'], thick: '얇음'}), c(4, '가상 레인 재킷', 'outer', {seasons: ['봄', '가을']}),
  c(11, '가상 회색 니트', 'knit', {seasons: W, color: '회색'}), c(12, '가상 남색 니트', 'knit', {seasons: W, color: '남색'}), c(13, '가상 흰 셔츠', 'shirt', {color: '흰색'}), c(14, '가상 하늘 셔츠', 'shirt'), c(15, '가상 반팔 티셔츠', 'tee', {seasons: S}), c(16, '가상 린넨 반팔 셔츠', 'shirt', {seasons: S}), c(17, '가상 반팔 폴로', 'tee', {seasons: S}),
  c(21, '가상 코듀로이 바지', 'bottom', {seasons: W, color: '갈색'}), c(22, '가상 울 바지', 'bottom', {seasons: W, color: '검정'}), c(23, '가상 반바지', 'bottom', {seasons: S}), c(24, '가상 면바지', 'bottom', {color: '베이지'}), c(31, '가상 부츠', 'shoes'), c(32, '가상 흰 운동화', 'shoes', {color: '흰색'}), c(41, '가상 가방', 'acc')];
const pick = (over = {}) => pickLooks({clothes: CLOSET, today: TODAY, ...over}), ids = look => look.rows.map(r => r.note_id), shared = (a, b) => ids(a).filter(x => ids(b).includes(x)).length;

test('날마다 정해진 세 벌: 같은 날·같은 자료면 늘 같고(옷 차례가 달라도), 서로 겹치는 옷은 2벌 이하', () => {
  const a = pick(); assert.equal(a.length, LOOKS); assert.deepEqual(pick({clothes: [...CLOSET].reverse()}), a);
  for (let d = 1; d <= 28; d++) { const got = pick({today: `2026-12-${String(d).padStart(2, '0')}`}); assert.equal(got.length, 3); for (const [x, y] of [[0, 1], [0, 2], [1, 2]]) assert.ok(shared(got[x], got[y]) <= SHARED_MAX); assert.equal(new Set(got.map(l => l.why)).size, 3); }
  assert.notDeepEqual(Array.from({length: 7}, (_, i) => JSON.stringify(ids(pick({today: `2026-12-0${i + 1}`})[0]))).filter((x, i, all) => all.indexOf(x) === i).length, 1);
});
test('계절: 겨울엔 겉옷이 있고 반팔·반바지가 없으며, 여름엔 겉옷·니트가 없다', () => {
  for (const l of pick()) { const s = shownSlots(l.rows); assert.equal(s.outer.length, 1); assert.ok(![U(15), U(16), U(17), U(23), U(3)].some(x => ids(l).includes(x))); assert.ok(!ids(l).includes(U(41))); }
  for (const l of pick({today: '2026-07-10'})) { const s = shownSlots(l.rows); assert.deepEqual([s.outer, s.knit], [[], []]); assert.equal(s.shirt.length + s.tee.length, 1); assert.ok(![U(11), U(12), U(21), U(22)].some(x => ids(l).includes(x))); }
  assert.deepEqual(['2026-03-01', '2026-06-30', '2026-09-01', '2026-12-31', '2026-02-28'].map(seasonOf), ['봄', '여름', '가을', '겨울', '겨울']);
});
test('최근 입은 옷은 뒤로, 오늘 적은 날과 오늘 만든 코디는 세 벌을 바꾸지 않는다', () => {
  const before = pick(), worn = ids(before[0]);
  assert.deepEqual(pick({clothes: CLOSET.map(x => worn.includes(x.id) ? {...x, worn: [TODAY]} : x), saved: [{name: '코디 1', rows: before[0].rows, made: TODAY}]}), before);
  const next = pick({clothes: CLOSET.map(x => [U(1), U(11)].includes(x.id) ? {...x, worn: ['2026-12-18']} : x)}); assert.ok(!ids(next[0]).includes(U(1)) && !ids(next[0]).includes(U(11)));
});
test('한 달 넘게 안 입은 옷은 세 벌 중 하나에 꼭, 이유는 실제 날 수', () => {
  const clothes = CLOSET.map(x => ({...x, worn: ['2026-12-10']})).map(x => x.id === U(22) ? {...x, worn: ['2026-11-01']} : x), got = pick({clothes}), look = got.find(l => ids(l).includes(U(22)));
  assert.ok(look); assert.equal(look.why, '하의 48일째 안 입음');
});
test('저장한 코디도 후보: 휴지통 옷이 든 것·그날 안 입을 겉옷이 든 것은 빠지고, 고르면 이름을 이유로', () => {
  const rows = [entry(U(22), 'bottom'), entry(U(12), 'knit'), entry(U(2), 'outer'), entry(U(31), 'shoes')], small = CLOSET.filter(x => [2, 12, 22, 31].map(U).includes(x.id));
  assert.equal(pick({clothes: small, saved: [{name: '가상 출근', rows, made: '2026-12-01'}]})[0].why, '내 코디 · 가상 출근');
  assert.ok(!pick({saved: [{name: '가상 출근', rows: [...rows, entry(U(99), 'acc')], made: '2026-12-01'}]}).some(l => /가상 출근/.test(l.why)));
});
test('옷이 모자라면: 없으면 빈 목록, 하의가 없으면 있는 옷으로 한 벌과 까닭, 적으면 겹치지 않는 만큼만', () => {
  assert.deepEqual(pick({clothes: []}), []); assert.deepEqual(pick({clothes: [CLOSET.at(-1)]}), []);
  const [only, ...rest] = pick({clothes: CLOSET.filter(x => x.shape !== 'bottom')}); assert.equal(rest.length, 0); assert.equal(only.why, '하의가 없어요'); assert.equal(['knit', 'shirt', 'tee'].flatMap(k => shownSlots(only.rows)[k]).length, 1);
  assert.equal(pick({clothes: [c(1, '가상 코트', 'outer'), c(11, '가상 니트', 'knit'), c(21, '가상 바지', 'bottom')]}).length, 1);
});
test('날씨: 기온 가운데로 겉옷 두께를, 비 오면 방수 겉옷과 젖어도 되는 신발을 먼저', () => {
  const w = (tmin, tmax, x = {}) => planFor({today: '2026-10-06', weather: {tmin, tmax, ...x}});
  assert.deepEqual([w(26, 32), w(17, 22), w(12, 18), w(5, 12), w(-5, 3)].map(p => [p.outer, p.inner, p.thick]), [['no', 'no', 0], ['maybe', 'maybe', 0], ['need', 'maybe', 1], ['need', 'need', 2], ['need', 'need', 3]]);
  assert.equal(w(12, 26).outer, 'need'); assert.equal(w(5, 12, {wet: '눈'}).thick, 3); assert.equal(w(5, 12, {feel: -4}).thick, 3); assert.equal(w(5, 12, {pop: 70}).rain, true); assert.equal(planFor({today: TODAY, weather: {tmin: null, tmax: null}}).fromWeather, false);
  const got = pick({today: '2026-10-06', weather: {tmin: 11, tmax: 17, pop: 80, wet: '비'}}); assert.ok(ids(got[0]).includes(U(4))); assert.ok(!ids(got[0]).includes(U(32))); assert.equal(got[0].why, '비 오는 날 겉옷');
});

test('옷 자리 바꾸기(종류 자리): 한 자리만 바뀌고, 니트를 빼도 셔츠는 셔츠 줄에, 뺀 옷·빈 값도 맞게', () => {
  const rows = [entry(U(21), 'bottom'), entry(U(13), 'shirt'), entry(U(11), 'knit'), entry(U(1), 'outer')].map(r => ({...r, order: 0})), at = r => shownSlots(r);
  assert.deepEqual(at(setSlot(rows, 'outer', null)), {...at(rows), outer: []}); assert.deepEqual(at(setSlot(rows, 'bottom', U(22))), {...at(rows), bottom: [U(22)]});
  const alone = setSlot(rows, 'knit', null); assert.deepEqual([at(alone).knit, at(alone).shirt], [[], [U(13)]]); assert.equal(alone.find(r => r.note_id === U(13)).layer, 'shirt');
  const back = setSlot(alone, 'knit', U(12)); assert.deepEqual([at(back).knit, at(back).shirt], [[U(12)], [U(13)]]);
  const tee = setSlot(rows, 'tee', U(15)); assert.deepEqual([at(tee).knit, at(tee).shirt, at(tee).tee], [[U(11)], [U(13)], [U(15)]]);
  const hid = rows.map(r => r.layer === 'outer' ? {...r, hidden: true} : r); assert.deepEqual(at(hid).outer, []); assert.deepEqual(at(setSlot(hid, 'outer', U(1))).outer, [U(1)]);
  const bag = setSlot(rows, 'acc', U(41)); assert.deepEqual(at(bag).acc, [U(41)]); assert.ok(sameLook(setSlot(bag, 'acc', U(41)), rows)); assert.ok(!sameLook(bag, rows)); assert.ok(sameLook(hid, setSlot(rows, 'outer', null)));
});
test('세 벌의 윗옷은 제 종류 줄에: 니트 안에는 셔츠·티셔츠만, 셔츠 줄에 니트가 없다', () => {
  const kind = new Map(CLOSET.map(x => [x.id, x.shape]));
  for (let d = 1; d <= 28; d++) for (const l of pick({today: `2026-12-${String(d).padStart(2, '0')}`})) { for (const r of l.rows) assert.equal(r.layer, kind.get(r.note_id)); assert.ok(shownSlots(l.rows).knit.length <= 1); }
});

test('다시 선택(shuffle): 0은 기존과 같고, 다르면 세 벌이 바뀌며, 맞지 않는 옷은 안 나오고, avoid가 겹침을 줄인다', () => {
  const base = pick(), same = (a, b) => JSON.stringify(a.map(ids)) === JSON.stringify(b.map(ids));
  assert.deepEqual(pick({shuffle: 0, avoid: []}), base);
  let changed = 0; for (let k = 1; k <= 20; k++) { const got = pick({shuffle: k * 7919}); assert.equal(got.length, 3); assert.deepEqual(pick({shuffle: k * 7919}), got); if (!same(got, base)) changed++; }
  assert.ok(changed >= 15, `바뀐 횟수 ${changed}`);
  const bad = {겨울: [U(15), U(16), U(17), U(23), U(3)], 여름: [U(11), U(12), U(21), U(22)]};
  for (let k = 1; k <= 30; k++) {
    for (const l of pick({shuffle: k * 104729, weather: {tmin: -6, tmax: 3}})) assert.ok(!bad.겨울.some(x => ids(l).includes(x)));
    for (const l of pick({today: '2026-07-10', shuffle: k * 104729, weather: {tmin: 25, tmax: 33}})) assert.ok(!bad.여름.some(x => ids(l).includes(x)));
  }
  const used = (looks, set) => looks.reduce((n, l) => n + ids(l).filter(x => set.has(x)).length, 0); let more = 0, less = 0;
  for (let k = 1; k <= 20; k++) { const prev = new Set(base.flatMap(ids)), a = used(pick({shuffle: k}), prev), b = used(pick({shuffle: k, avoid: [...prev]}), prev); if (b < a) less++; if (b > a) more++; }
  assert.ok(less > more, `avoid 효과 ${less} vs ${more}`);
});

test('다시 선택: 추운 날 shuffle 1~200 모두 반팔·반바지 없음, 더운 날 니트 없음, 맞는 옷이 없는 종류는 감점 방식으로 남음', () => {
  const cold = [U(15), U(16), U(17), U(23)], knits = [U(11), U(12)];
  for (let k = 1; k <= 200; k++) {
    for (const l of pick({shuffle: k, weather: {tmin: -2, tmax: 6}})) assert.ok(!cold.some(x => ids(l).includes(x)), `추움 ${k}`);
    for (const l of pick({shuffle: k, weather: {tmin: 12, tmax: 16}})) assert.ok(!cold.some(x => ids(l).includes(x)), `쌀쌀 ${k}`);
    for (const l of pick({today: '2026-07-10', shuffle: k, weather: {tmin: 25, tmax: 33}})) assert.ok(!knits.some(x => ids(l).includes(x)), `더움 ${k}`);
  }
  const onlyShorts = CLOSET.filter(x => x.shape !== 'bottom' || x.id === U(23)); assert.ok(pick({clothes: onlyShorts, shuffle: 5, weather: {tmin: -2, tmax: 6}}).length >= 1);
});

test('목이 감싸인 니트(터틀넥·목폴라·집업) 안에는 깃 있는 셔츠·카라티를 받치지 않는다. 티셔츠와 라운드 니트의 셔츠는 그대로, 저장한 코디도 그대로', () => {
  const base = CLOSET.filter(x => x.shape !== 'knit' && x.shape !== 'tee' && x.shape !== 'shirt'), shirts = [c(13, '가상 흰 셔츠', 'shirt'), c(14, '가상 하늘 셔츠', 'shirt')], under = (looks, shape) => looks.some(l => shownSlots(l.rows)[shape].length), all = clothes => Array.from({length: 40}, (_, k) => pick({clothes, shuffle: k})).flat();
  for (const name of ['가상 캐시미어 터틀넥', '가상 목폴라', '가상 풀집 니트', '가상 하프집업 니트', '가상 mock neck knit']) {
    const knit = c(11, name, 'knit', {favorite: true}), got = all([...base, knit, ...shirts, c(18, '가상 카라티', 'tee')]).filter(l => ids(l).includes(knit.id)); assert.ok(got.length, name); assert.ok(!under(got, 'shirt') && !under(got, 'tee'), name); assert.ok(got.every(l => shownSlots(l.rows).outer.length === 1), `${name}: 겉옷 + 니트 두 겹`); assert.ok(got.every(l => l.why !== '겉옷까지 세 겹'), name);
    assert.ok(under(all([...base, knit, c(19, '가상 긴팔 티셔츠', 'tee')]), 'tee'), `${name}: 티셔츠는 받침`);
  }
  for (const name of ['가상 라운드 니트', '가상 폴라플리스', '가상 폴로 니트']) assert.ok(under(all([...base, c(11, name, 'knit'), ...shirts]).filter(l => shownSlots(l.rows).knit.length), 'shirt'), name);
  const rows = [entry(U(22), 'bottom'), entry(U(13), 'shirt'), entry(U(11), 'knit'), entry(U(2), 'outer'), entry(U(31), 'shoes')], mine = [c(11, '가상 터틀넥', 'knit'), shirts[0], ...CLOSET.filter(x => [2, 22, 31].map(U).includes(x.id))];
  assert.ok(pick({clothes: mine, saved: [{name: '가상 출근', rows, made: '2026-12-01'}]}).some(l => /가상 출근/.test(l.why) && shownSlots(l.rows).shirt.length === 1));
});

test('감싼 목의 니트도 깃 없는 티셔츠는 전처럼 받친다: 옷이 몇 벌 없을 때, 셔츠가 많을 때, 카라멜·칼라블록 티셔츠', () => {
  const shoes = CLOSET.filter(x => [U(31), U(22), U(1)].includes(x.id)), warm = {tmin: -2, tmax: 6}, looks = (clothes, days = 60) => Array.from({length: days}, (_, k) => pick({clothes, shuffle: k, weather: warm})).flat(), knit = name => c(11, name, 'knit', {thick: '두꺼움'}), tee = name => c(19, name, 'tee');
  const rate = clothes => { const all = looks(clothes).filter(l => shownSlots(l.rows).knit.length); return all.filter(l => shownSlots(l.rows).tee.length).length / all.length; };
  for (const name of ['가상 긴팔 티셔츠', '가상 카라멜 티셔츠', '가상 칼라블록 티셔츠']) { const plain = rate([...shoes, knit('가상 라운드 니트'), tee(name)]), wrapped = rate([...shoes, knit('가상 터틀넥 니트'), tee(name)]); assert.ok(plain > .5, `${name} 라운드 ${plain}`); assert.equal(wrapped, plain, `${name} 터틀넥 ${wrapped}`); }
  const shirts = Array.from({length: 6}, (_, i) => c(50 + i, `가상 셔츠 ${i}`, 'shirt', {favorite: true, seasons: W})), many = looks([...shoes, knit('가상 터틀넥 니트'), tee('가상 긴팔 티셔츠'), ...shirts]).filter(l => shownSlots(l.rows).knit.length); assert.ok(many.length); assert.ok(many.every(l => !shownSlots(l.rows).shirt.length)); assert.ok(many.some(l => shownSlots(l.rows).tee.length), '셔츠가 많아도 티셔츠가 후보에 남음');
  for (const name of ['가상 폴라 니트', '가상 목 폴라', '가상 지퍼 니트', '가상 스탠드카라 니트']) assert.ok(!looks([...shoes, knit(name), ...shirts], 20).some(l => { const s = shownSlots(l.rows); return s.knit.length && s.shirt.length; }), name);
});

// ---------- 겹쳐 입기(설계 docs/design/wardrobe-layers.md 4절) ----------
const p = (n, name, shape, part, x = {}) => c(n, name, shape, {part, ...x}), LAYERED = [p(1, '가상 울 코트', 'outer', 'outer', {seasons: W, thick: '두꺼움'}), p(2, '가상 롱패딩', 'outer', 'outer', {seasons: W, thick: '아주 두꺼움'}), p(3, '가상 하드쉘 재킷', 'outer', 'outer'), p(4, '가상 얇은 재킷', 'outer', 'outer', {seasons: ['봄', '가을'], thick: '얇음'}),
  p(5, '가상 플리스 재킷', 'knit', 'mid'), p(6, '가상 경량 패딩', 'knit', 'mid', {seasons: ['가을', '겨울']}), p(7, '가상 두꺼운 다운 조끼', 'knit', 'mid', {thick: '두꺼움'}), p(11, '가상 회색 니트', 'knit', 'knit', {seasons: ['가을', '겨울'], color: '회색'}), p(12, '가상 회색 맨투맨', 'tee', 'sweat', {color: '회색'}), p(13, '가상 흰 셔츠', 'shirt', 'shirt', {color: '흰색'}), p(17, '가상 축구 유니폼', 'tee', 'tee', {seasons: S}),
  p(21, '가상 검정 바지', 'bottom', 'bottom', {color: '검정'}), p(22, '가상 면바지', 'bottom', 'bottom', {color: '베이지'}), p(31, '가상 운동화', 'shoes', 'shoes')];
const layers = (weather, more = {}) => Array.from({length: 24}, (_, k) => pickLooks({clothes: LAYERED, today: `2026-12-${String(k + 1).padStart(2, '0')}`, weather, plain: true, ...more})), partIn = l => Object.fromEntries(LAYERED.filter(x => ids(l).includes(x.id)).map(x => [x.part, x]));
test('추운 날: 세 벌 중 하나에는 꼭 미드레이어가 겉옷 안에 있고, 그 안에는 무지티 + 맨투맨이나 니트. 두꺼운 것끼리는 겹치지 않는다', () => {
  for (const w of [{tmin: -8, tmax: 0}, {tmin: 3, tmax: 11}]) for (const looks of layers(w)) {
    const over = looks.map(partIn).filter(x => x.mid); assert.ok(over.length, JSON.stringify(looks)); for (const x of over) { assert.ok(x.outer); assert.notEqual(x.outer.id, U(2), '롱패딩 안에는 넣지 않음'); assert.ok(!(x.mid.id === U(7) && x.outer.id === U(1)), '두꺼운 조끼 + 두꺼운 코트'); }
    assert.ok(looks.some(l => { const s = shownSlots(l.rows); return s.tee[0]?.startsWith('ffffffff') && s.tee.length + s.knit.length >= 3 && s.outer.length === 1; }), '무지티 + 맨투맨·니트 + 미드레이어 + 겉옷'); for (const l of looks) assert.ok(new Set(ids(l)).size === ids(l).length && !ids(l).includes(U(17)));
  }
  const [first] = layers({tmin: -8, tmax: 0})[0]; assert.equal(first.why, '겉옷까지 네 겹');
});
test('아주 춥거나 비·눈·바람이면 미드레이어 위의 셸이 바깥에 온다. 비 오는 날 미드레이어만 걸치지 않는다', () => {
  for (const w of [{tmin: -8, tmax: 0}, {tmin: 1, tmax: 7, wet: '비', pop: 80}, {tmin: 1, tmax: 6, wet: '눈'}, {tmin: 3, tmax: 11, wind: 9}, {tmin: 10, tmax: 17, wet: '비', pop: 80}]) for (const looks of layers(w)) { const x = partIn(looks[0]); assert.equal(x.outer?.id, U(3), JSON.stringify(w)); assert.ok(x.mid); for (const l of looks) { const y = partIn(l); assert.ok(!(y.mid && !y.outer)); } }
});
test('봄·가을은 겉옷과 미드레이어 가운데 하나만, 17도 이상은 따뜻한 미드레이어가 없고, 여름은 없다', () => {
  for (const looks of layers({tmin: 10, tmax: 17})) for (const l of looks) { const x = partIn(l); assert.ok(!(x.mid && x.outer) && (x.mid || x.outer)); }
  for (const looks of layers({tmin: 17, tmax: 22})) for (const l of looks) assert.ok(!partIn(l).mid); for (const looks of layers({tmin: 25, tmax: 33})) for (const l of looks) { const x = partIn(l); assert.ok(!x.mid && !x.outer && !x.sweat); }
});
test('미드레이어가 없는 옷장의 겨울 추천은 겹을 알려 줘도 전과 같고, 겹친 내 코디도 후보에 든다', () => {
  const plain = CLOSET.map(x => ({...x, part: x.shape})); for (const weather of [null, {tmin: -5, tmax: 3}, {tmin: 4, tmax: 11}]) assert.deepEqual(pick({clothes: plain, weather, plain: true}), pick({weather}));
  const mine = LAYERED.filter(x => [3, 5, 11, 13, 21].map(U).includes(x.id)), rows = [[21, 'bottom'], [13, 'shirt'], [11, 'knit'], [5, 'knit'], [3, 'outer']].map(([n, layer]) => entry(U(n), layer));
  const got = pickLooks({clothes: mine, today: TODAY, weather: {tmin: -8, tmax: 0}, saved: [{name: '가상 산책', rows, made: '2026-12-01'}]}); assert.ok(got.some(l => l.why === '내 코디 · 가상 산책' && ids(l).length === 5));
});
test('두꺼운 윗옷과 두꺼운 겉옷 사이에는 미드레이어를 더 넣지 않는다(두께 칸이 비면 이름으로). 얇은 셸과는 그대로 겹친다', () => {
  const only = (coat, top) => [coat, top, p(6, '가상 경량 패딩', 'knit', 'mid', {seasons: W}), p(21, '가상 검정 바지', 'bottom', 'bottom', {color: '검정'}), p(31, '가상 운동화', 'shoes', 'shoes')];
  for (const [coat, top] of [[p(1, '가상 울 코트', 'outer', 'outer', {thick: '두꺼움'}), p(11, '가상 터틀넥 니트', 'knit', 'knit', {thick: '두꺼움'})], [p(1, '가상 두꺼운 울 코트', 'outer', 'outer'), p(11, '가상 두꺼운 터틀넥 니트', 'knit', 'knit')]]) for (const l of layers({tmin: 3, tmax: 9}, {clothes: only(coat, top)}).flat()) assert.ok(!([U(1), U(6), U(11)].every(id => ids(l).includes(id))), '세 겹 모두 두꺼움');
  const thin = layers({tmin: -8, tmax: 0}, {clothes: only(p(3, '가상 하드쉘 재킷', 'outer', 'outer'), p(11, '가상 두꺼운 니트', 'knit', 'knit'))}).flat(); assert.ok(thin.some(l => [U(3), U(6), U(11)].every(id => ids(l).includes(id))), '셸 안에는 겹친다');
});
