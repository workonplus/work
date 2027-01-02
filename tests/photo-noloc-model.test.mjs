// 위치 없는 사진에 위치 넣기 순수 규칙(app/photo-noloc-model.mjs·photo-user-places.js, 이슈 5619번). 이름·좌표·날짜는 모두 가짜.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../app/photo-noloc-model.mjs';
import * as P from '../app/photo-places-model.mjs';
import {beforeId, readPoint} from '../app/photo-places-data.js';
import {putPlaces, readRecent} from '../app/photo-user-places.js';

const KST = 9 * 3600000;
const it = (id, name, t, more = {}) => ({id, kind: 'od', name, video: false, approx: false, taken_at: new Date(t).toISOString(), day: new Date(t + KST).toISOString().slice(0, 10), ...more});
const at = (day, hm) => Date.parse(`${day}T${hm}:00+09:00`);
const many = (n, head, t0, step = 60000, more) => Array.from({length: n}, (_, i) => it(`${head}${t0}-${i}`, `${head}_${String(i).padStart(4, '0')}.JPG`, t0 + i * step, more));
const newest = l => [...l].sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1));

test('파일 이름 앞글자: 카메라 이름 꼴만 카메라라고 부르고, 숫자로 시작하거나 스크린샷이면 묶지 않는다', () => {
  assert.deepEqual(['GSA_0001.JPG', '_DSC0012.jpg', 'img 12.jpg', '20261110_1.jpg', 'Screenshot_2026.png', '스크린샷 1.png', '', null].map(M.headOf), ['GSA', 'DSC', 'IMG', '', '', '', '', '']);
  assert.equal(M.headText('GSA'), 'GSA 카메라'); assert.equal(M.headText(M.headOf('KakaoTalk_2026.jpg')), 'KakaoTalk');
});

test('묶음: 50장부터, 6시간 넘게 끊기면 나뉘고, 자정을 넘겨도 시작한 날 한 묶음', () => {
  const t = at('2026-05-02', '22:30'), night = many(60, 'GSA', t, 2 * 60000), few = many(49, 'YMB', t);
  const [r, ...rest] = M.runsOf([...night, ...few]); assert.equal(rest.length, 0); assert.deepEqual([r.head, r.day, r.ids.length], ['GSA', '2026-05-02', 60]);
  assert.ok(night.some(x => x.day === '2026-05-03')); assert.equal(r.ids[0], night.at(-1).id, '최근 먼저');
  const gap = ms => M.runsOf([...many(50, 'GSA', t), ...many(50, 'GSA', t + 49 * 60000 + ms)]).length;
  assert.deepEqual([gap(M.RUN_GAP_MS), gap(M.RUN_GAP_MS + 1)], [1, 2]);
  assert.equal(M.runsOf(many(60, 'GSA', t, 60000, {video: true})).length, 0);
  const some = M.runsOf([...many(60, 'GSA', t), ...many(60, 'GSA', t, 60000, {approx: true}).map(x => ({...x, id: 'a' + x.id}))]); assert.deepEqual(some.map(x => x.approx).sort(), [false, true], '어림 시각은 섞지 않는다');
});

test('날짜 칸: 묶음만 큰 것부터 / 전체는 최근 날부터. 순서에는 접힌 것까지 모두 들어간다', () => {
  const big = many(70, 'GSA', at('2026-05-02', '10:00')), small = many(55, 'YMB', at('2026-06-02', '10:00')), loose = [it('L1', '20260502.jpg', at('2026-05-02', '09:00')), it('L2', '1.jpg', at('2026-07-01', '09:00'))], all = newest([...big, ...small, ...loose]), runs = M.runsOf(all);
  const run = M.sectionsOf(all, runs, 'run'); assert.deepEqual(run.map(s => [s.day, s.n]), [['2026-05-02', 70], ['2026-06-02', 55]]); assert.equal(M.orderOf(run).length, 125);
  const every = M.sectionsOf(all, runs); assert.deepEqual(every.map(s => [s.day, s.n, s.parts.map(p => !!p.run)]), [['2026-07-01', 1, [false]], ['2026-06-02', 55, [true]], ['2026-05-02', 71, [false, true]]]);
  assert.deepEqual(new Set(M.orderOf(every).map(x => x.id)), new Set(all.map(x => x.id)));
  // 묶음 일부에 넣어도 남은 것이 묶음으로 남는다(묶음은 원래 위치 없는 사진 전부로 나눈다).
  const left = all.filter(x => !big.slice(0, 40).includes(x)); assert.deepEqual(M.sectionsOf(left, runs, 'run').map(s => s.n), [55, 30]);
  assert.deepEqual(M.scopesOf(runs.find(r => r.head === 'GSA'), all, runs).map(s => [s.id, s.text, s.items.length]), [['run', '이 묶음', 70], ['day', '이날 전체', 71]]);
  const more = [...all, ...many(3, 'GSA', at('2026-08-01', '10:00'))]; assert.deepEqual(M.scopesOf(runs.find(r => r.head === 'GSA'), more, runs).at(-1).text, 'GSA 모두(2일)');
});

test('접기: 60장까지는 다 보이고, 넘으면 두 줄에서 한 칸을 +n이 쓴다', () => {
  assert.deepEqual([M.foldCount(60, 4), M.foldCount(61, 4), M.foldCount(5270, 12), M.foldCount(5270, 4, 17), M.foldCount(65, 4, 17)], [60, 7, 23, 67, 65]);
});

test('묶음 시각 글', () => {
  const l = (a, b) => [it('b', 'x', b), it('a', 'x', a)];
  assert.equal(M.runWhen(l(at('2026-05-02', '10:10'), at('2026-05-02', '18:34'))), '10:10~18:34'); assert.equal(M.runWhen(l(at('2026-05-02', '23:10'), at('2026-05-03', '01:34'))), '23:10~01:34');
  assert.equal(M.runWhen(l(at('2026-05-02', '10:10'), at('2026-05-04', '09:00'))), '5월 2일 10:10~5월 4일 09:00'); assert.equal(M.runWhen(l(1, 2), true), '찍은 시각 모름'); assert.equal(M.runWhen([]), '');
});

test('읽는 순서: 그 사진 원본 > 짝 사본 원본 > 내가 넣은 위치', () => {
  const row = (id, lat, mine) => [id, `IMG_${id}1.jpg`, at('2026-05-02', '10:00'), '2026-05-02', lat, lat === null ? null : 20, 100 + (lat || 1), 4, 3, false, mine];
  const od = P.rowsItems([row('A', 10, false), row('B', 11, true), row('C', 12, true), row('D', null, false)], 'onedrive'); assert.deepEqual(od.map(x => x.mine), [undefined, true, true, undefined]);
  const ph = P.rowsItems([['1', 'IMG_B1.jpg', at('2026-05-02', '10:00'), '2026-05-02', 40, 21, 111, 4, 3, false]], 'phone'), j = P.joinSources({od, phone: ph});
  assert.deepEqual(j.items.map(x => [x.id, x.lat, !!x.mine]), [['A', 10, false], ['B', 40, false], ['C', 12, true]]); assert.deepEqual([j.noloc.map(x => x.id), j.phoneNone, j.none], [['D'], 0, 1]);
});

// ---- 서버로 나눠 넣기 ----
const rowsOf = n => Array.from({length: n}, (_, i) => [`I${i}`, 10, 20]);
function server({bad = new Set(), cut = null, lost = null} = {}) {
  const have = new Map(), calls = [];
  const read = () => new Map([...Array(6000).keys()].map(i => `I${i}`).map(id => [id, bad.has(id) ? {lat: 50, lon: 60, mine: false} : have.has(id) ? {...have.get(id), mine: true} : {lat: null, lon: null, mine: false}]));
  return {have, calls, read, api: async (path, o) => {
    const rows = o.body.p_rows; calls.push(rows.length); if (calls.length === cut) throw new Error('끊김');
    if (rows.some(r => bad.has(r[0]))) throw new Error('PHOTO_PLACES_NOT_ELIGIBLE');
    const back = rows.map(([id]) => { const h = have.get(id); return [id, h?.lat ?? null, h?.lon ?? null]; });
    for (const [id, lat, lon] of rows) if (lat === null) have.delete(id); else have.set(id, {lat, lon});
    if (calls.length === lost) throw new Error('답이 안 옴');
    return back;
  }};
}
const go = (s, rows, reread = async () => s.read()) => putPlaces(s, rows, {was: () => null, reread});
test('5,270장은 1,000장씩 모두 들어가고, 답을 되넣으면 처음 상태', async () => {
  const s = server(), r = await go(s, rowsOf(5270)); assert.deepEqual(s.calls, [1000, 1000, 1000, 1000, 1000, 270]); assert.equal(r.doneIds.length, 5270); assert.equal(s.have.size, 5270);
  await go(s, r.undo); assert.equal(s.have.size, 0);
});
test('그사이 원본 위치가 생긴 사진: 다시 읽어 걸린 것만 빼고 나머지는 넣는다', async () => {
  const s = server({bad: new Set(['I1500'])}), r = await go(s, rowsOf(2100)); assert.deepEqual(s.calls, [1000, 1000, 999, 100]); assert.deepEqual([r.doneIds.length, r.badIds, r.leftIds.length], [2099, ['I1500'], 0]);
});
test('중간에 끊기면 들어간 것만 센다: 안 들어감 · 들어갔는데 답이 안 옴 · 다시 읽지도 못함', async () => {
  let s = server({cut: 3}), r = await go(s, rowsOf(5270)); assert.deepEqual([r.doneIds.length, r.leftIds.length, r.unsureIds.length, s.have.size], [2000, 3270, 0, 2000]); assert.equal(r.undo.length, 2000);
  s = server({lost: 3}); r = await go(s, rowsOf(5270)); assert.deepEqual([r.doneIds.length, r.leftIds.length, s.have.size], [3000, 2270, 3000]); await go(s, r.undo); assert.equal(s.have.size, 0, '되돌리기는 들어간 것 모두');
  s = server({cut: 2}); r = await go(s, rowsOf(2500), async () => { throw new Error('x'); }); assert.deepEqual([r.doneIds.length, r.unsureIds.length, r.leftIds.length], [1000, 1000, 500]);
});
test('결과 글은 사실대로', () => {
  assert.equal(M.putText({done: 5270, bad: 0, left: 0, unsure: 0}, '가상동'), '5,270장을 가상동에 넣었어요'); assert.equal(M.putText({done: 2000, bad: 1, left: 3269, unsure: 0}, '가상동'), '2,000장을 가상동에 넣었어요 · 1장은 이미 위치가 있거나 바뀐 사진이라 뺐어요 · 3,269장은 넣지 못했어요');
  assert.equal(M.putText({done: 0, bad: 0, left: 3, unsure: 0}, 'x', true), '3장은 지우지 못했어요');
});
test('최근: 한꺼번에 넣은 것은 한 번만, 그 시각 앞으로 건너뛰며 읽는다. 주소에 좌표를 싣지 않는다', async () => {
  const urls = [], page = (lat, t) => Array.from({length: 50}, () => ({lat, lon: 1, updated_at: t})), pages = [page(1, 'c'), page(1, 'b'), [{lat: 2, lon: 1, updated_at: 'a'}]];
  assert.deepEqual(await readRecent({api: async u => { urls.push(u); return pages.shift(); }}), [{lat: 1, lon: 1}, {lat: 2, lon: 1}]); assert.equal(urls.length, 3); assert.match(urls[1], /updated_at=lt\.c/); assert.doesNotMatch(urls.join(), /lat=eq|lat=neq/);
  assert.deepEqual(await readRecent({api: async () => { throw new Error('404'); }}), []);
});

test('한 장만 읽기: 바로 앞 자리 글자는 바이트 차례로도 사전 차례로도 그 번호 바로 앞이다(같은 길이 이웃 번호는 걸리지 않음)', () => {
  const near = ['X!12340', 'X!12344', 'X!12345', 'X!12346', 'X!sab9', 'X!saba', 'X!sabb', 'X!sabc', 'X!SABA', 'X!SABB'], dict = new Intl.Collator('en').compare, byte = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  for (const cmp of [byte, dict]) for (const id of near) { const at = beforeId(id); assert.ok(cmp(at, id) < 0, `${at} < ${id}`); assert.ok(near.filter(x => x.toLowerCase() !== id.toLowerCase() && cmp(at, x) < 0 && cmp(x, id) < 0).length <= 2, id); }
});
test('한 장만 읽기: 서버 줄 가운데 그 번호만 쓰고, 없으면 null', async () => {
  const sent = [], rt = rows => ({api: async (u, o) => { sent.push([u, o.body]); return {on: true, rows}; }});
  assert.deepEqual(await readPoint(rt([['X!1', 'a'], ['X!2', 'b']]), 'X!2'), ['X!2', 'b']); assert.equal(await readPoint(rt([['X!3', 'c']]), 'X!2'), null);
  assert.deepEqual(sent[0], ['/rest/v1/rpc/app_photo_place_points', {p_all: true, p_after: 'X!1zz', p_limit: 20}]); await assert.rejects(readPoint({api: async () => null}, 'X!2'));
});
