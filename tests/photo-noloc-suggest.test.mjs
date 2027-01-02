// 위치 제안 순수 규칙(app/photo-noloc-suggest.mjs, 이슈 5619번 4단계, 설계 docs/design/photo-location.md 2절). 이름·좌표·날짜는 모두 가짜.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../app/photo-noloc-suggest.mjs';
import * as M from '../app/photo-noloc-model.mjs';

const KST = 9 * 3600000, H = 3600000, P1 = [10.001, 127.001], P2 = [10.05, 127.05], FAR = [10.001, 15.001];
const at = (day, hm) => Date.parse(`${day}T${hm}:00+09:00`);
const it = (id, t, more = {}) => ({id, kind: 'od', name: `${id}.jpg`, video: false, approx: false, taken_at: new Date(t).toISOString(), day: new Date(t + KST).toISOString().slice(0, 10), ...more});
const real = (id, t, [lat, lon], more) => it(id, t, {lat, lon, ...more});
const run = (n, head, t0, step = 60000) => Array.from({length: n}, (_, i) => it(`${head}${i}`, t0 + i * step, {name: `${head}_${String(i).padStart(4, '0')}.JPG`}));
const D = '2026-05-02';
const whys = (items, refs, shift) => S.splitBySuggest(items, S.evidenceOf(refs), shift).map(g => [g.sg && g.sg.why, g.items.map(x => x.id).join()]);

test('근거 말: 1시간·3시간 경계, 그보다 멀면 같은 날, 다른 날이면 제안 없음', () => {
  const refs = [real('r', at(D, '12:00'), P1)], one = (ms, day) => whys([it('a', day ? at(day, '12:00') : at(D, '12:00') + ms)], refs)[0][0];
  assert.deepEqual([0, H, H + 1, 3 * H, 3 * H + 1, -3 * H - 1].map(ms => one(ms)), [0, 0, 1, 1, 2, 2]);
  assert.equal(one(0, '2026-05-03'), null); assert.equal(whys([it('late', at('2026-05-03', '00:10'))], [real('r', at(D, '23:50'), P1)])[0][0], null, '20분 차이라도 날이 다르면 권하지 않는다');
  assert.deepEqual(S.WHY, ['1시간 안에 찍음', '3시간 안에 찍음', '같은 날 찍음']);
});

test('하루 두 곳이면 가까운 쪽으로 나누고, 3시간 넘게 차이 나는 것은 같은 곳이라도 따로 묶는다. 넣을 점은 가장 가까운 사진의 자리, 말은 가장 먼 것 기준', () => {
  const refs = [real('r1', at(D, '10:00'), P1), real('r1b', at(D, '10:30'), [10.0011, 127.0011]), real('r2', at(D, '15:00'), P2)], items = [it('e', at(D, '20:00')), it('d', at(D, '15:10')), it('c', at(D, '12:00')), it('b', at(D, '10:31')), it('a', at(D, '05:00'))];
  const got = S.splitBySuggest(items, S.evidenceOf(refs)); assert.deepEqual(got.map(g => [g.sg.why, g.items.map(x => x.id).join()]), [[2, 'e'], [0, 'd'], [1, 'c,b'], [2, 'a']]);
  assert.deepEqual(got[2].sg.at, {lat: 10.0011, lon: 127.0011}); assert.deepEqual(got[1].sg.at, {lat: P2[0], lon: P2[1]}); assert.equal(new Set(got.map(g => g.key)).size, 4);
});

test('근거에서 빼는 것: 내가 넣은 위치·어림 시각·동영상. 권하지 않는 사진: 어림 시각·스크린샷·받은 사진·동영상', () => {
  const t = at(D, '12:00'); for (const more of [{mine: true}, {approx: true}, {video: true}]) assert.equal(whys([it('a', t)], [real('r', t, P1, more)])[0][0], null, JSON.stringify(more));
  // 더 가까운 것이 내가 넣은 위치여도 원래 위치가 있는 먼 것을 쓴다.
  assert.deepEqual(S.splitBySuggest([it('a', t)], S.evidenceOf([real('m', t, P2, {mine: true}), real('r', t + 2 * H, P1)]))[0].sg.at, {lat: P1[0], lon: P1[1]});
  const no = [{approx: true}, {video: true}, {screenshot: true}, ...['Screenshot_1.png', '스크린샷 1.png', '화면 캡처 2.png', 'KakaoTalk_2026.jpg', 'received_12.jpeg', 'IMG-20260502-WA0003.jpg', 'photo_2026-05-02.jpg'].map(name => ({name}))];
  for (const more of no) assert.equal(whys([it('a', t, more)], [real('r', t, P1)])[0][0], null, JSON.stringify(more)); assert.equal(whys([it('a', t, {name: 'IMG_0001.JPG'})], [real('r', t, P1)])[0][0], 0);
});

test('시계가 안 맞는 듯: 절반 넘게 밤 10시~새벽 5시, 또는 그날 경도로 본 시간대가 한국과 2시간 넘게 다르다. 어림 시각 묶음은 아니다', () => {
  const of = (items, refs = []) => S.clockOdd(M.runsOf(items)[0], S.evidenceOf(refs));
  assert.equal(of(run(60, 'GSA', at(D, '12:00'))), false); assert.equal(of(run(96, 'YMB', at(D, '23:05'), 84000)), true);
  assert.equal(of(run(60, 'GSA', at(D, '21:30'))), false, '꼭 절반은 아니다'); assert.equal(of(run(60, 'GSA', at(D, '21:31'))), true);
  assert.equal(of(run(60, 'GSA', at(D, '04:30'))), false); assert.equal(of(run(60, 'GSA', at(D, '04:29'))), true);
  const near = lon => of(run(60, 'GSA', at(D, '12:00')), [real('r', at(D, '12:00'), [10, lon])]); assert.deepEqual([127, 139, 104, 90, 15, -75].map(near), [false, false, false, true, true, true]);
  assert.equal(of(run(60, 'GSA', at(D, '12:00')), [real('r', at(D, '12:00'), [10, 15], {mine: true})]), false, '내가 넣은 위치로는 판단하지 않는다');
  assert.equal(of(run(96, 'YMB', at(D, '23:05'), 84000).map(x => ({...x, approx: true}))), false);
});

test('시계 맞추기 처음 값: 1시간 안에 드는 장수가 가장 많은 정각, 반이 안 되면 0시간, 시간대 차이가 있으면 그 값(양쪽)을 먼저', () => {
  const r = M.runsOf(run(96, 'YMB', at(D, '23:05'), 84000))[0], g = refs => S.guessShift(r, S.evidenceOf(refs));
  assert.equal(g([real('a', at(D, '15:25'), P1), real('b', at(D, '16:00'), P1), real('c', at(D, '17:00'), P1)]), -8); assert.equal(g([]), 0); assert.equal(g([real('a', at(D, '10:00'), P1)]) !== 0, true);
  const few = M.runsOf([...run(60, 'GSA', at(D, '08:00'), 10 * 60000)])[0]; assert.equal(S.guessShift(few, S.evidenceOf([real('a', at(D, '12:00'), P1)])), 0, '반이 안 되면 모름');
  // 유럽쪽 시간대(차이 8시간): 7시간·9시간으로도 들어맞지만 8시간을 먼저 본다.
  const day = M.runsOf(run(60, 'GSA', at(D, '04:00')))[0], wide = [11, 12, 13].map(h => real(`w${h}`, at(D, `${h}:00`), FAR)); assert.equal(S.zoneGap(day, S.evidenceOf(wide)), 8); assert.equal(S.guessShift(day, S.evidenceOf(wide)), 8);
  assert.deepEqual([8, 0, -3].map(S.shiftText), ['+8시간', '0시간', '−3시간']);
});

test('민 시각으로 권하되 사진은 그대로다. 날도 민 시각으로 본다', () => {
  const items = run(50, 'YMB', at('2026-05-03', '00:10')).reverse(), ev = S.evidenceOf([real('a', at(D, '16:20'), P1)]); assert.equal(S.splitBySuggest(items, ev)[0].sg, null);
  const [g] = S.splitBySuggest(items, ev, -8); assert.deepEqual([g.sg.day, g.sg.why, g.items.length], [D, 0, 50]); assert.equal(g.items[0], items[0]);
  assert.deepEqual(S.topSuggest(items, ev, -8), {at: {lat: P1[0], lon: P1[1]}, n: 50}); assert.equal(S.topSuggest(items, ev, 0), null); assert.equal(S.topSuggest(items, ev, -4), null, '3시간 넘게 차이 나면 맞았다고 하지 않는다');
  assert.equal(M.runWhen([items[0], items.at(-1)], false, -8 * H), '16:10~16:59');
});

test('날짜 칸에 얹기: 묶음 줄은 첫 칸에만 남은 장수 전부로, 제안만·묶음만 거르면 첫 칸이 이어받는다. 맞추기 전 묶음은 제안 없이 한 칸', () => {
  const big = run(120, 'GSA', at(D, '10:00'), 5 * 60000), loose = [it('L1', at(D, '10:05')), it('L2', at('2026-05-09', '10:05'))], all = [...big, ...loose].sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1)), runs = M.runsOf(all), ev = S.evidenceOf([real('a', at(D, '10:30'), P1), real('b', at(D, '19:30'), P2)]);
  const got = S.withSuggest(M.sectionsOf(all, runs), ev, () => 0), day = got.find(s => s.day === D); assert.equal(day.n, 121); assert.equal(got.reduce((n, s) => n + s.parts.reduce((m, p) => m + p.items.length, 0), 0), 122);
  const own = day.parts.filter(p => p.run); assert.ok(own.length > 1); assert.deepEqual(own.map(p => p.lead), own.map((_, i) => i === 0)); assert.ok(own.every(p => p.whole.length === 120)); assert.equal(new Set(day.parts.map(p => p.key)).size, day.parts.length);
  const sg = S.keepParts(got, p => p.sg); assert.deepEqual(sg.map(s => s.day), [D]); assert.equal(sg[0].parts.filter(p => p.lead).length, 1); const ro = S.keepParts(got, p => p.run); assert.deepEqual(ro.map(s => s.n), [120]);
  const off = S.withSuggest(M.sectionsOf(all, runs), ev, () => null).find(s => s.day === D).parts.filter(p => p.run); assert.deepEqual(off.map(p => [p.sg, p.items.length, p.lead]), [[null, 120, true]]);
});

test('권하지 않는 사진은 제안보다 앞에 온다(뒤에 붙으면 앞 제안에 드는 것처럼 보인다). 제안끼리는 나온 차례 그대로', () => {
  const ev = S.evidenceOf([real('r', at(D, '12:00'), P1)]), items = [it('c', at(D, '20:00')), it('b', at(D, '13:00')), it('s', at(D, '12:30'), {name: 'Screenshot_1.png'}), it('k', at(D, '12:20'), {name: 'KakaoTalk_2.jpg'}), it('x', at(D, '12:10'), {approx: true})];
  assert.deepEqual(S.splitBySuggest(items, ev).map(g => [g.sg && g.sg.why, g.items.map(x => x.id).join()]), [[null, 's,k,x'], [2, 'c'], [0, 'b']]);
});
