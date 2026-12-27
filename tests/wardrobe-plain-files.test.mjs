// 사용자가 넣은 기본 무지티 그림(요청 5277번, 설계 docs/design/wardrobe-tee.md 3-1절): 파일 이름, 옷 노트 한 벌에 적기, 작은 사본, 목선 올리기. 가짜 그림만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {wornFiles, wornName} from '../app/wardrobe-worn-model.mjs';
import {fileNews, readItems} from '../app/wardrobe-sheet-model.mjs';
import {HALF, LONG, plainArt, plainFile, plainId, plainJobs, plainKeeper, plainNote, plainStale} from '../app/wardrobe-plain-model.mjs';
import {neckRim, raiseNeck} from '../app/wardrobe-plain-art.mjs';
import {thumbEdge, thumbVer} from '../app/photo-thumbs.js';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, F = n => `plainFile${String(n).padStart(12, 'A')}`, pic = (n, name, more = {}) => ({id: F(n), name, time: '2026-12-20T00:00:00Z', v: `v${n}`, ...more}), note = (id, plain) => ({id: U(id), metadata: {wardrobe: plain ? {plain} : {}}});
test('파일 이름: 반팔·긴팔 + 두 자리 번호 + 입은 그림이면 -w. 잘못 적은 이름은 조용히 지나친다', () => {
  assert.deepEqual(wornName('PLAIN-S01-w.png'), {plain: 'S01', on: true}); assert.deepEqual(wornName(' plain-l10.PNG '), {plain: 'L10', on: false});
  for (const name of ['PLAIN-S01-w_OLD.png', 'PLAIN-S01_OLD.png', 'PLAIN-S01.jpg', 'PLAIN-S01-w.webp']) assert.deepEqual(wornName(name), {}, name);
  for (const name of ['PLAIN-S1.png', 'PLAIN-M01.png', 'PLAIN_S01.png', 'PLAIN-S01 (1).png', 'PLAIN.png', '']) assert.equal(wornName(name)?.plain, undefined, name);
});
test('폴더: 같은 이름이면 새것, 크기가 약속과 다르면 없는 것, 옷의 그림으로는 쓰지 않는다', () => {
  const files = [pic(1, 'PLAIN-S01-w.png', {w: 1000, h: 1500}), pic(2, 'PLAIN-S01-w.png', {w: 1000, h: 1500, at: '2026-12-22T00:00:00Z'}), pic(3, 'PLAIN-S01.png', {w: 1000, h: 1000}), pic(4, 'PLAIN-L06-w.png', {w: 1000, h: 1000}), pic(5, 'PLAIN-L06.png', {w: 1000, h: 1500}), pic(6, 'PLAIN-S99.png'), pic(7, 'K-01.png'), pic(8, 'PLAIN-S02_OLD.png')], got = wornFiles(files);
  assert.deepEqual(got.plain, {on: {S01: {id: F(2), v: 'v2'}}, flat: {S01: {id: F(3), v: 'v3'}, S99: {id: F(6), v: 'v6'}}}); assert.equal(got.wear.size, 0); assert.equal(got.body, null);
  const news = fileNews(files); assert.deepEqual([...new Set(news.files.values())], [F(7)]); const items = readItems([['코드', '제품명', '그림'], ['K-01', '가상 니트', ''], ['PLAIN-S01', '가상 옷', '']], files).items; assert.deepEqual(items.map(i => [i.pic, i.wear]), [[F(7), null], [null, null]]);
  assert.deepEqual(wornFiles([]).plain, {on: {}, flat: {}});
});
test('옷 한 벌에 적어 두고 색·소매로 찾는다: 입은 그림과 펼친 그림은 따로, 없으면 null(앱이 그린 그림)', () => {
  const art = {on: {S01: {id: F(1), v: 'a'}, L06: {id: F(2), v: 'b'}}, flat: {S01: {id: F(3), v: 'c'}}}, keeper = plainKeeper([note(3), note(2, art), note(1)]), of = (no, s) => plainNote(plainId(no, s)).plain; assert.equal(keeper.id, U(2));
  assert.deepEqual(plainFile(keeper, of(1, HALF), 'on'), {note: U(2), id: F(1), v: 'a'}); assert.deepEqual(plainFile(keeper, of(1, HALF), 'flat'), {note: U(2), id: F(3), v: 'c'}); assert.equal(plainFile(keeper, of(6, LONG), 'on').id, F(2));
  for (const [p, w] of [[of(6, LONG), 'flat'], [of(6, HALF), 'on'], [of(10, LONG), 'on']]) assert.equal(plainFile(keeper, p, w), null); assert.equal(plainFile(null, of(1, HALF), 'on'), null);
  for (const bad of [null, 'x', [], {on: 'x', flat: 3}, {on: {S01: null, X1: {id: F(1)}, S02: {id: '../x'}}}]) assert.equal(plainArt(note(1, bad)), null);
});
test('적을 일: 처음엔 옷 하나, 같으면 없음, 바뀌면 그 옷만, 그림을 다 빼면 치우고, 둘에 적혀 있으면 하나로', () => {
  const a = {on: {S01: {id: F(1), v: 'a'}}, flat: {}}, b = {on: {S01: {id: F(1), v: 'b'}}, flat: {S01: {id: F(2), v: 'c'}}}, none = {on: {}, flat: {}};
  assert.deepEqual(plainJobs([note(1), note(2)], a, [U(2), U(1)]), [{id: U(1), plain: a}]); assert.deepEqual(plainJobs([note(1), note(2, a)], a, [U(1)]), []); assert.deepEqual(plainJobs([note(1), note(2, a)], b, [U(1)]), [{id: U(2), plain: b}]);
  assert.deepEqual(plainJobs([note(2, a)], none, []), [{id: U(2), plain: null}]); assert.deepEqual(plainJobs([note(1)], none, [U(1)]), []); assert.deepEqual(plainJobs([], a, []), []); assert.deepEqual(plainJobs([note(1, a), note(2, b)], a, []), [{id: U(2), plain: null}]);
  assert.deepEqual(plainStale([note(1, a)], b), [{id: F(1), v: 'a', which: 'on'}]); assert.deepEqual(plainStale([note(1, a)], a), []);
});
test('작은 사본은 다른 옷과 같은 크기·판', () => {
  assert.deepEqual(['plain-wear', 'plain-pic', 'wear', 'body', 'pic', 'photo'].map(thumbEdge), [640, 480, 640, 640, 480, 480]); assert.deepEqual(['plain-wear', 'plain-pic', '', 'wear', 'photo'].map(v => thumbVer(v, 'x')), ['x-w', 'x', 'x', 'x-w', 'x']);
});
// 200 × 300칸의 가짜 티셔츠: 목 옆(90·110칸)이 60줄, 목 가운데가 low줄까지 파이고 목단은 빨강 여섯 줄, 그 아래는 파랑.
function tee(low) {
  const w = 200, h = 300, d = new Uint8ClampedArray(w * h * 4);
  for (let x = 40; x < 160; x++) { const off = Math.abs(x - 100), top = off < 14 ? Math.round(60 + (low - 60) * (1 - (off / 14) ** 2)) : 60 + Math.round((off - 14) / 6); for (let y = top; y < 200; y++) d.set(off < 14 && y < top + 6 ? [220, 0, 0, 255] : [0, 0, 220, 255], (y * w + x) * 4); }
  return {d, w, h};
}
const alphaOf = ({d}) => Uint8Array.from({length: d.length / 4}, (_, i) => d[i * 4 + 3]);
test('받쳐 입은 그림의 목선: 둥근 목 옷보다 낮으면 그 위로 올리고, 어깨·밑단은 그대로, 이미 보이면 손대지 않는다', () => {
  const t = tee(84), at = neckRim(alphaOf(t), t.w, t.h); assert.equal(at, 420); const out = raiseNeck(t.d, t.w, t.h, 400), up = neckRim(alphaOf({d: out}), t.w, t.h); assert.ok(up <= 390 && up >= 375, String(up));
  const px = (d, x, y) => [...d.slice((y * t.w + x) * 4, (y * t.w + x) * 4 + 4)]; assert.deepEqual(px(out, 100, up / 5 + 2), [220, 0, 0, 255], '목단이 함께 올라감'); let red = 0; for (let y = 0; y < 200; y++) if (px(out, 100, y)[0] > 110) red++; assert.ok(red >= 5 && red <= 7, `목단 두께 ${red}`);
  for (const [x, y] of [[45, 70], [150, 80], [100, 190], [70, 150]]) assert.deepEqual(px(out, x, y), px(t.d, x, y), `${x},${y}`); for (let y = 90; y < 200; y++) assert.equal(px(out, 100, y)[3], 255);
  assert.equal(raiseNeck(t.d, t.w, t.h, 450), null); assert.equal(raiseNeck(t.d, t.w, t.h, null), null); assert.equal(raiseNeck(tee(60).d, 200, 300, 300), null, '목이 막힌 그림'); assert.equal(raiseNeck(new Uint8ClampedArray(200 * 300 * 4), 200, 300, 400), null, '빈 그림');
  const deep = neckRim(alphaOf({d: raiseNeck(t.d, t.w, t.h, 250)}), t.w, t.h); assert.ok(deep >= 310, `목 뿌리보다 위로는 아님 ${deep}`);
});
