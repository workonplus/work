// 사진 장소별 보기 순수 규칙(app/photo-places-model.mjs, 이슈 5455번, 설계 docs/design/photo-more-features.md 4절). 좌표·이름은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/photo-places-model.mjs';
import {koPlace, mergePlaces, SAME_M} from '../app/photo-place-names.mjs';
import {cellCenter, CELL_RE} from '../supabase/functions/photo-places/model.mjs';
import {parsePhotoView, photoViewValue} from '../app/photos-model.mjs';
import {parsePrefs} from '../app/view-prefs.js';

const at = (d, h = 3) => Date.parse(`${d}T0${h}:00:00Z`);
const row = (id, day, lat, lon, name = `${id}.jpg`, size = 100, h = 3) => [id, name, at(day, h), day, lat, lon, size, 40, 30, false];
const od = (...r) => M.rowsItems(r, 'onedrive'), ph = (...r) => M.rowsItems(r, 'phone');

test('칸: 화면과 서버가 같은 지오해시 7글자를 쓴다(가운데를 다시 칸으로 바꾸면 그 칸)', () => {
  // 화면 시험(photos-places-map.spec.mjs)이 적어 둔 다섯 곳의 칸.
  assert.deepEqual([[10.001, 20.001], [10.02, 20.02], [10.04, 20.001], [-30.5, 100.5], [45.2, -70.4]].map(p => M.cellOf(...p)), ['s3y0zhs', 's3y1p84', 's3y1p5s', 'q4x6qzt', 'f2jcnh2']);
  for (const [lat, lon] of [[10.001, 20.002], [-33.9, 151.2], [64.1, -21.9], [0.0001, -0.0001], [-89.9, 179.99]]) {
    const c = M.cellOf(lat, lon), mid = cellCenter(c); assert.match(c, M.CELL_RE); assert.match(c, CELL_RE);
    assert.equal(M.cellOf(mid.lat, mid.lon), c); assert.ok(Math.abs(mid.lat - lat) < 0.001 && Math.abs(mid.lon - lon) < 0.001);
  }
  assert.equal(cellCenter('nope'), null); assert.equal(cellCenter('wyaaaaa'), null);
});

test('줄 → 사진 칸: 원드라이브·폰이 기존 칸 모양, 위치가 없거나 0,0이거나 범위 밖이면 위치 없음, 틀린 줄은 버림', () => {
  const [o] = od(row('X1', '2026-11-10', 10, 20)), [p] = ph(row('12', '2026-11-10', 10, 20));
  assert.deepEqual([o.kind, o.id, o.day, o.lat, o.video], ['od', 'X1', '2026-11-10', 10, false]); assert.deepEqual([p.kind, p.id, p.phoneId, p.lon], ['phone', 'ph:12', '12', 20]);
  for (const [la, lo] of [[null, null], [0, 0], [91, 0], [10, 181], ['10', 20], [NaN, 1]]) assert.equal(od(row('A', '2026-11-10', la, lo))[0].lat, undefined);
  assert.deepEqual(M.rowsItems([null, 'x', [], ['a', 'n', 'x', '2026-11-10'], ['a', 'n', 1, 'bad'], ['', 'n', 1, '2026-11-10'], ['a', 'n', 1e20, '2026-11-10']], 'onedrive'), []); assert.deepEqual(M.rowsItems(null, 'phone'), []);
});

test('두 출처: 같은 사진은 한 장(원드라이브 칸), 위치는 있는 쪽 것을 빌리고, 위치 없는 장수도 한 장으로 센다', () => {
  const j = M.joinSources({od: od(row('A', '2026-11-10', 10, 20, 'IMG_1.jpg', 11), row('B', '2026-11-11', null, null, 'IMG_2.jpg', 12), row('C', '2026-11-12', null, null, 'IMG_3.jpg', 13), row('D', '2026-11-13', null, null)),
    phone: ph(row('1', '2026-11-10', 10, 20, 'IMG_1.jpg', 11), row('2', '2026-11-11', 11, 21, 'IMG_2.jpg', 12), row('3', '2026-11-12', null, null, 'IMG_3.jpg', 13), row('4', '2026-11-14', 12, 22, 'IMG_4.jpg', 14), row('5', '2026-11-15', null, null, 'IMG_5.jpg', 15))});
  assert.deepEqual(j.items.map(x => [x.id, x.lat]), [['A', 10], ['B', 11], ['ph:4', 12]]); assert.equal(j.none, 3, 'C(폰 3과 한 장)·D·폰 5');
  assert.deepEqual([...j.copies].map(([k, v]) => [k, v.map(x => x.id)]), [['A', ['ph:1']], ['B', ['ph:2']], ['C', ['ph:3']]]);
  // 폰이 없으면 서버가 센 장수를 그대로.
  assert.deepEqual([M.joinSources({od: od(row('A', '2026-11-10', 1, 2)), odNone: 7}).none, M.joinSources().none], [7, 0]);
});

test('묶기: 300m 안 칸은 한 장소, 먼 칸은 따로. 사진 많은 순, 장수 합은 늘 같고 들어온 차례와 상관없다', () => {
  const items = od(row('a', '2026-11-10', 10.0001, 20.0001), row('b', '2026-11-12', 10.0012, 20.0001), row('c', '2026-11-11', 10.0001, 20.0001), row('d', '2026-01-01', 10.02, 20.02), row('e', '2026-01-03', 10.0201, 20.02), row('f', '2026-12-01', -30, 100));
  const g = M.groupPlaces(items), again = M.groupPlaces([...items].reverse());
  assert.deepEqual(g.map(p => [p.n, p.from, p.to]), [[3, '2026-11-10', '2026-11-12'], [2, '2026-01-01', '2026-01-03'], [1, '2026-12-01', '2026-12-01']]);
  assert.deepEqual(g[0].items.map(x => x.id), ['b', 'c', 'a'], '최근 먼저'); assert.equal(g[0].key, M.cellOf(10.0001, 20.0001)); assert.deepEqual(again, g);
  assert.equal(g.reduce((s, p) => s + p.n, 0), items.length); assert.deepEqual(M.groupPlaces([]), []);
});

test('대표 사진: 별표 가운데 가장 최근 > 가장 최근', () => {
  const [p] = M.groupPlaces(od(row('a', '2026-11-10', 1, 2), row('b', '2026-11-11', 1, 2), row('c', '2026-11-12', 1, 2)));
  assert.equal(M.repOf(p.items).id, 'c'); assert.equal(M.repOf(p.items, x => x.id !== 'c').id, 'b'); assert.equal(M.repOf([]), null);
});

test('이름: 바꾼 이름 > 자동 이름 > 아직 모름(빈 글). 이름 없는 곳은 다시 묻지 않고, 물을 칸은 20개씩', () => {
  const [p] = M.groupPlaces(od(row('a', '2026-11-10', 10.0001, 20.0001), row('b', '2026-11-12', 10.0012, 20.0001), row('c', '2026-11-11', 10.0001, 20.0001))), [k, other] = p.cells;
  const name = rows => { const n = M.placeName(p, M.namesMap(rows)); return [n.text, n.cell, n.custom, n.known]; };
  assert.deepEqual(name([]), ['', k, false, false]); assert.deepEqual(name([[k, '가상시', null]]), ['가상시', k, false, true]); assert.deepEqual(name([[k, '', null]]), ['이름 없는 장소', k, false, true]);
  assert.deepEqual(name([[k, '가상시', null], [other, null, '우리 텃밭']]), ['우리 텃밭', other, true, true], '묶음 안 다른 칸에 붙인 이름도');
  assert.deepEqual(name([[k, null, null], [other, '샘동', null]]), ['샘동', k, false, true]);
  const many = Array.from({length: 45}, (_, i) => ({key: M.cellOf(i, i), cells: [M.cellOf(i, i)]})), chunks = M.askCells(many, new Map(), new Set([many[0].key]));
  assert.deepEqual(chunks.map(c => c.length), [20, 20, 4]); assert.deepEqual(M.askCells([p], M.namesMap([[k, '', null]])), []); assert.equal(M.namesMap([['bad', 'x'], null, 'y']).size, 0);
});

test('한글 이름: 나라까지 같은 널리 알려진 도시만 바꾸고, 표에 없는 마을·다른 나라의 같은 이름·한국 동네는 받은 그대로', () => {
  for (const [a, b] of [['Oslo, 노르웨이', '오슬로, 노르웨이'], ['München, 독일', '뮌헨, 독일'], ['munich, 독일', '뮌헨, 독일'], ['Zürich, 스위스', '취리히, 스위스'], ['Kraków, 폴란드', '크라쿠프, 폴란드'], ['Praha, 체코', '프라하, 체코'], ['Praha, 체키아', '프라하, 체키아'], ['Đà Nẵng, 베트남', '다낭, 베트남'],
    ['Washington, D.C., 미국', 'Washington, D.C., 미국'], ['Paris, 미국', 'Paris, 미국'], ['Zzmaeul, 스위스', 'Zzmaeul, 스위스'], ['오슬로, 노르웨이', '오슬로, 노르웨이'], ['가상시 가상구 가짜동', '가상시 가상구 가짜동'], ['독일', '독일'], ['', '']]) assert.equal(koPlace(a), b, a);
});

test('합치기: 300m 넘게 떨어진 같은 동네는 한 줄(장수·날짜·칸을 모두 모음), 멀리 있는 같은 이름·모르는 곳·이름 없는 곳은 따로', () => {
  const spots = M.groupPlaces(od(row('a', '2026-11-10', 10, 20), row('b', '2026-11-12', 10, 20), row('c', '2026-03-01', 10.02, 20.02), row('d', '2026-12-05', 10.04, 20), row('e', '2026-11-11', 12, 20), row('f', '2026-11-11', 30, 20), row('g', '2026-11-11', 31, 20), row('h', '2026-11-11', 40, 20), row('i', '2026-11-11', 40.01, 20))), k = (...p) => M.cellOf(...p);
  assert.equal(spots.length, 8);
  const names = M.namesMap([[k(10, 20), '가짜동', null], [k(10.02, 20.02), '가짜동', null], [k(10.04, 20), '가짜동', null], [k(12, 20), '가짜동', null], [k(30, 20), '', null], [k(31, 20), '', null]]), got = mergePlaces(spots, names);
  assert.deepEqual(got.map(p => [p.key, p.n, p.from, p.to, p.spots.length])[0], [k(10, 20), 4, '2026-03-01', '2026-12-05', 3]);
  assert.deepEqual(got[0].items.map(x => x.id), ['d', 'b', 'a', 'c'], '최근 먼저'); assert.deepEqual(new Set(got[0].cells), new Set([k(10, 20), k(10.02, 20.02), k(10.04, 20)]));
  assert.equal(got.length, 6, '먼 같은 이름 1 + 이름 없는 곳 2 + 모르는 곳 2는 그대로'); assert.ok(M.cellOf(12, 20) === got.find(p => p.items[0].id === 'e').key && SAME_M < 220000);
  assert.equal(got.reduce((s, p) => s + p.n, 0), 9); assert.deepEqual(mergePlaces(spots, new Map()).map(p => p.key), spots.map(p => p.key), '이름을 모르면 자리 그대로');
  // 한 자리에만 내가 붙인 이름은 그 자리만 갈라지고, 모든 자리에 붙이면 한 줄로 남는다.
  const one = new Map(names); one.set(k(10.02, 20.02), {auto: '가짜동', custom: '우리 텃밭'});
  assert.deepEqual(mergePlaces(spots, one).filter(p => ['a', 'b', 'c', 'd'].includes(p.items[0].id)).map(p => [M.placeName(p, one).text, p.n]), [['가짜동', 3], ['우리 텃밭', 1]]);
  const all = new Map(names); for (const s of got[0].spots) all.set(s.key, {auto: '가짜동', custom: '우리 동네'});
  assert.deepEqual([mergePlaces(spots, all)[0].n, M.placeName(mergePlaces(spots, all)[0], all).text], [4, '우리 동네']);
});

test('합치기는 사진 5만 장·자리 2천 곳에서도 한 번 그리는 시간 안', () => {
  const list = M.rowsItems(Array.from({length: 50000}, (_, i) => row(`p${i}`, '2026-11-10', 10 + (i % 2000) * 0.01, 20, `p${i}.jpg`, i)), 'onedrive'), spots = M.groupPlaces(list), names = new Map(spots.map((s, i) => [s.key, {auto: `가상동${i % 300}`, custom: null}]));
  const t = performance.now(), got = mergePlaces(spots, names), ms = performance.now() - t;
  assert.equal(got.reduce((s, p) => s + p.n, 0), 50000); assert.ok(ms < 500, `${ms}ms`);
});

test('글: 기간·장수·끝 줄·배지·폰 안내', () => {
  const s = (a, b) => M.spanText(a, b, '2026-12-30');
  assert.deepEqual([s('2026-11-14', '2026-11-14'), s('2026-11-14', '2026-11-15'), s('2026-11-14', '2026-12-02'), s('2024-11-14', '2024-11-15'), s('2024-11-14', '2026-01-02'), s('', '')], ['11월 14일', '11월 14일~15일', '11월 14일~12월 2일', '2024년 11월 14일~15일', '2024년~2026년', '']);
  assert.equal(M.sumText(12, 1204), '장소 12곳 · 위치 없는 사진 1,204장'); assert.equal(M.sumText(3, 0), '장소 3곳');
  assert.deepEqual([1, 999, 1000, 1234, 10000, 25000].map(M.badgeText), ['1', '999', '1천', '1.2천', '1만', '2만']);
  assert.deepEqual([null, {loc: false, run: false, left: 3}, {loc: true, run: true, left: 1200}, {loc: true, run: false, left: 5}, {loc: true, run: false, left: 0}].map(M.phoneLine),
    ['', '폰 사진 위치를 볼 수 있게 허용해 주세요', '폰 사진 위치 읽기 · 1,200장 남음', '폰 사진 5장은 위치를 아직 안 읽었어요', '']);
  assert.equal(M.cleanPlaceName('  우리\n 텃밭  '), '우리 텃밭'); assert.equal(M.cleanPlaceName('가'.repeat(80)).length, 60);
});

test('폰 답: 모양이 맞을 때만(옛 앱·틀린 답은 null)', () => {
  assert.deepEqual(M.phoneAnswer({ok: true, loc: true, run: false, left: 2, none: 1, rows: []}), {rows: [], loc: true, run: false, left: 2});
  for (const v of [null, {}, {ok: true}, {ok: true, rows: 'x'}, {ok: false, rows: []}]) assert.equal(M.phoneAnswer(v), null);
});

test('보기 값: 예전 photo_view.cal(달력 안 장소)은 읽지도 적지도 않고, 남아 있어도 거르기·칸 수를 버리지 않는다', () => {
  const old = {filter: 'star', cols: 5, cal: 'place'}, kept = parsePrefs({photo_view: old}).photo_view;
  assert.deepEqual(kept, old); const v = parsePhotoView(kept); assert.equal(v.filter, 'star'); assert.equal(v.cols, 5); assert.ok(!('cal' in v));
  assert.deepEqual(photoViewValue({...v, cal: 'place'}), {filter: 'star', cols: 5});
});

test('소스: 지도 스크립트 주소는 지도 파일 한 곳, 열쇠 글자 없음, 사진 화면은 장소 화면을 나중에 부른다', () => {
  const read = f => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8'), files = ['photo-places.js', 'photo-places-data.js', 'photo-places-map.js', 'photos-places-link.js', 'photo-places-model.mjs', 'photo-place-names.mjs'];
  for (const f of files) { const t = read(f); assert.doesNotMatch(t, /AIza/, f); assert.equal(/maps\.googleapis\.com/.test(t), f === 'photo-places-map.js', f); }
  assert.doesNotMatch(read('photos.js') + read('photos-places-link.js'), /^import .*'\.\/photo-places(?:-map|-data)?\.js'/m); assert.doesNotMatch(read('photos.js') + read('photos-places-link.js') + read('photo-places-model.mjs'), /(?:from|import\()\s*'\.\/photo-place-names/, '짝 표는 [지도]를 열 때만');
  assert.match(read('photo-places.js'), /import\('\.\/photo-places-map\.js'\)/);
});
