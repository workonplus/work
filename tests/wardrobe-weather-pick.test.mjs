// 오늘 코디 세 벌 고르기·펼친 코디 자리·옷 자리 바꾸기(요청 4756번, 설계 docs/design/wardrobe.md 4-4). 가짜 옷만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {LOOKS, SHARED_MAX, pickLooks, planFor, seasonOf} from '../app/wardrobe-weather-pick.mjs';
import {FLAT, entry, flatPlaces, sameLook, setSlot, shownSlots} from '../app/wardrobe-outfit-model.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, TODAY = '2026-12-19';
const c = (n, name, shape, x = {}) => ({id: U(n), name, shape, seasons: [], color: '', thick: '', text: '', broken: false, favorite: false, worn: [], ...x});
const W = ['겨울'], S = ['여름'];
const CLOSET = [c(1, '가상 울 코트', 'outer', {seasons: W, thick: '두꺼움'}), c(2, '가상 패딩', 'outer', {seasons: W, thick: '아주 두꺼움'}), c(3, '가상 바람막이', 'outer', {seasons: ['봄', '가을'], thick: '얇음'}), c(4, '가상 레인 재킷', 'outer', {seasons: ['봄', '가을']}),
  c(11, '가상 회색 니트', 'top', {seasons: W, color: '회색'}), c(12, '가상 남색 니트', 'top', {seasons: W, color: '남색'}), c(13, '가상 흰 셔츠', 'top', {color: '흰색'}), c(14, '가상 하늘 셔츠', 'top'), c(15, '가상 반팔 티셔츠', 'top', {seasons: S}), c(16, '가상 린넨 반팔 셔츠', 'top', {seasons: S}), c(17, '가상 반팔 폴로', 'top', {seasons: S}),
  c(21, '가상 코듀로이 바지', 'bottom', {seasons: W, color: '갈색'}), c(22, '가상 울 바지', 'bottom', {seasons: W, color: '검정'}), c(23, '가상 반바지', 'bottom', {seasons: S}), c(24, '가상 면바지', 'bottom', {color: '베이지'}), c(31, '가상 부츠', 'shoes'), c(32, '가상 흰 운동화', 'shoes', {color: '흰색'}), c(41, '가상 가방', 'acc')];
const pick = (over = {}) => pickLooks({clothes: CLOSET, today: TODAY, ...over}), ids = look => look.rows.map(r => r.note_id), shared = (a, b) => ids(a).filter(x => ids(b).includes(x)).length;

test('날마다 정해진 세 벌: 같은 날·같은 자료면 늘 같고(옷 차례가 달라도), 서로 겹치는 옷은 2벌 이하', () => {
  const a = pick(); assert.equal(a.length, LOOKS); assert.deepEqual(pick({clothes: [...CLOSET].reverse()}), a);
  for (let d = 1; d <= 28; d++) { const got = pick({today: `2026-12-${String(d).padStart(2, '0')}`}); assert.equal(got.length, 3); for (const [x, y] of [[0, 1], [0, 2], [1, 2]]) assert.ok(shared(got[x], got[y]) <= SHARED_MAX); assert.equal(new Set(got.map(l => l.why)).size, 3); }
  assert.notDeepEqual(Array.from({length: 7}, (_, i) => JSON.stringify(ids(pick({today: `2026-12-0${i + 1}`})[0]))).filter((x, i, all) => all.indexOf(x) === i).length, 1);
});
test('계절: 겨울엔 겉옷이 있고 반팔·반바지가 없으며, 여름엔 겉옷·니트가 없다', () => {
  for (const l of pick()) { const s = shownSlots(l.rows); assert.equal(s.outer.length, 1); assert.ok(![U(15), U(16), U(17), U(23), U(3)].some(x => ids(l).includes(x))); assert.ok(!ids(l).includes(U(41))); }
  for (const l of pick({today: '2026-07-10'})) { const s = shownSlots(l.rows); assert.deepEqual([s.outer, s.inner], [[], []]); assert.ok(![U(11), U(12), U(21), U(22)].some(x => ids(l).includes(x))); }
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
  const rows = [entry(U(22), 'bottom'), entry(U(12), 'top_in'), entry(U(2), 'outer'), entry(U(31), 'shoes')], small = CLOSET.filter(x => [2, 12, 22, 31].map(U).includes(x.id));
  assert.equal(pick({clothes: small, saved: [{name: '가상 출근', rows, made: '2026-12-01'}]})[0].why, '내 코디 · 가상 출근');
  assert.ok(!pick({saved: [{name: '가상 출근', rows: [...rows, entry(U(99), 'acc')], made: '2026-12-01'}]}).some(l => /가상 출근/.test(l.why)));
});
test('옷이 모자라면: 없으면 빈 목록, 하의가 없으면 있는 옷으로 한 벌과 까닭, 적으면 겹치지 않는 만큼만', () => {
  assert.deepEqual(pick({clothes: []}), []); assert.deepEqual(pick({clothes: [CLOSET.at(-1)]}), []);
  const [only, ...rest] = pick({clothes: CLOSET.filter(x => x.shape !== 'bottom')}); assert.equal(rest.length, 0); assert.equal(only.why, '하의가 없어요'); assert.ok(shownSlots(only.rows).top.length);
  assert.equal(pick({clothes: [c(1, '가상 코트', 'outer'), c(11, '가상 니트', 'top'), c(21, '가상 바지', 'bottom')]}).length, 1);
});
test('날씨: 기온 가운데로 겉옷 두께를, 비 오면 방수 겉옷과 젖어도 되는 신발을 먼저', () => {
  const w = (tmin, tmax, x = {}) => planFor({today: '2026-10-06', weather: {tmin, tmax, ...x}});
  assert.deepEqual([w(26, 32), w(17, 22), w(12, 18), w(5, 12), w(-5, 3)].map(p => [p.outer, p.inner, p.thick]), [['no', 'no', 0], ['maybe', 'maybe', 0], ['need', 'maybe', 1], ['need', 'need', 2], ['need', 'need', 3]]);
  assert.equal(w(12, 26).outer, 'need'); assert.equal(w(5, 12, {wet: '눈'}).thick, 3); assert.equal(w(5, 12, {feel: -4}).thick, 3); assert.equal(w(5, 12, {pop: 70}).rain, true); assert.equal(planFor({today: TODAY, weather: {tmin: null, tmax: null}}).fromWeather, false);
  const got = pick({today: '2026-10-06', weather: {tmin: 11, tmax: 17, pop: 80, wet: '비'}}); assert.ok(ids(got[0]).includes(U(4))); assert.ok(!ids(got[0]).includes(U(32))); assert.equal(got[0].why, '비 오는 날 겉옷');
});

test('옷 자리 바꾸기: 한 자리만 바뀌고, 상의 두 자리 사이로 옮기면 앞 자리가 비며, 뺀 옷·빈 값도 맞게', () => {
  const rows = [entry(U(21), 'bottom'), entry(U(13), 'top_in'), entry(U(11), 'top_out'), entry(U(1), 'outer')].map(r => ({...r, order: 0})), at = r => shownSlots(r);
  assert.deepEqual(at(setSlot(rows, 'outer', null)), {...at(rows), outer: []}); assert.deepEqual(at(setSlot(rows, 'bottom', U(22))), {...at(rows), bottom: [U(22)]});
  const alone = setSlot(rows, 'inner', null); assert.deepEqual([at(alone).top, at(alone).inner], [[U(11)], []]); assert.equal(alone.find(r => r.note_id === U(11)).layer, 'top_in');
  const back = setSlot(alone, 'inner', U(14)); assert.deepEqual([at(back).top, at(back).inner], [[U(11)], [U(14)]]);
  const moved = setSlot(rows, 'top', U(13)); assert.deepEqual([at(moved).top, at(moved).inner], [[U(13)], []]); assert.equal(setSlot(alone, 'inner', U(11)), alone);
  const hid = rows.map(r => r.layer === 'outer' ? {...r, hidden: true} : r); assert.deepEqual(at(hid).outer, []); assert.deepEqual(at(setSlot(hid, 'outer', U(1))).outer, [U(1)]);
  const bag = setSlot(rows, 'acc', U(41)); assert.deepEqual(at(bag).acc, [U(41)]); assert.ok(sameLook(setSlot(bag, 'acc', U(41)), rows)); assert.ok(!sameLook(bag, rows)); assert.ok(sameLook(hid, setSlot(rows, 'outer', null)));
});
test('펼친 코디: 두~열두 벌 어느 조합도 옷끼리 겹치지 않고 칸 안에, 네 벌이면 네 귀퉁이가 다 차고, 상의 둘은 같은 크기·겉옷은 조금 더 길게', () => {
  const full = {x: 0, y: 0, w: 1, h: 1, ratio: 1}, shapes = {외투: .8, 네모: 1, 긴: .45, 넓은: 1.9}, count = n => Array.from({length: n + 1}, (_, i) => i);
  const put = (slots, ratio) => flatPlaces(slots.map((slot, i) => ({id: `${slot}${i}`, slot, box: {...full, ratio: typeof ratio === 'number' ? ratio : ratio[slot]}})));
  let seen = 0;
  for (const o of count(2)) for (const t of count(1)) for (const n of count(3)) for (const b of count(2)) for (const s of count(1)) for (const a of count(4)) {
    const slots = [...Array(o).fill('outer'), ...Array(t).fill('top'), ...Array(n).fill('inner'), ...Array(b).fill('bottom'), ...Array(s).fill('shoes'), ...Array(a).fill('acc')]; if (slots.length < 1 || slots.length > 12) continue;
    for (const ratio of Object.values(shapes)) {
      const got = put(slots, ratio); seen++; assert.equal(got.length, slots.length);
      got.forEach((p, i) => {
        assert.ok(p.width > 0 && p.height > 0 && p.left >= 0 && p.top >= 0 && p.left + p.width <= FLAT + .01 && p.top + p.height <= FLAT + .01, `${slots} ${p.id} 칸 밖`);
        for (const q of got.slice(i + 1)) assert.ok(p.left + p.width <= q.left + .01 || q.left + q.width <= p.left + .01 || p.top + p.height <= q.top + .01 || q.top + q.height <= p.top + .01, `${slots}: ${p.id}·${q.id} 겹침`);
      });
    }
  }
  assert.ok(seen > 900);
  // 네 벌(과 신발): 옷마다 귀퉁이 하나
  const real = {outer: .8, top: 1, inner: 1, bottom: .45, shoes: 1.9, acc: 1}, half = FLAT / 2, corner = p => `${p.left + p.width / 2 < half ? '왼' : '오른'}${p.top + p.height / 2 < half ? '위' : '아래'}`;
  for (const more of [[], ['shoes'], ['shoes', 'acc']]) {
    const got = put(['outer', 'top', 'inner', 'bottom', ...more], real), at = slot => got.find(p => p.id.startsWith(slot));
    assert.deepEqual(['outer', 'top', 'inner', 'bottom'].map(x => corner(at(x))), ['왼위', '오른위', '왼아래', '오른아래']);
    assert.ok(Math.abs(at('top').width - at('inner').width) < .01 && Math.abs(at('top').height - at('inner').height) < .01); assert.ok(at('outer').height > at('top').height * 1.1 && at('outer').height < at('top').height * 1.5);
  }
  // 겉옷 없이 세 벌·두 벌도 상의끼리 같은 크기이고 양쪽 줄이 다 찬다
  const three = put(['top', 'inner', 'bottom'], real); assert.ok(Math.abs(three.find(p => p.id === 'top0').height - three.find(p => p.id === 'inner1').height) < .01);
  for (const slots of [['top', 'bottom'], ['top', 'inner', 'bottom'], ['outer', 'top', 'bottom']]) assert.equal(new Set(put(slots, real).map(p => p.left + p.width / 2 < half)).size, 2);
  // 그림 속 여백이 달라도 옷이 있는 자리로 크기를 맞춘다
  const [a] = flatPlaces([{id: 'a', slot: 'top', box: full}]), [b] = flatPlaces([{id: 'b', slot: 'top', box: {x: .25, y: .25, w: .5, h: .5, ratio: 1}}]); assert.ok(Math.abs(b.width / 2 - a.width) < .01); assert.ok(Math.abs(b.left + b.width * .25 - a.left) < .01);
});
