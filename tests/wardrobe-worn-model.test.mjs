// 옷장 코디의 입은 모습 계산(app/wardrobe-worn-model.mjs) — 화면 없는 시험. 파일 이름·그림은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/wardrobe-worn-model.mjs';

const F = (id, name, day = 1, size = {}) => ({id, name, time: `2026-12-${String(day).padStart(2, '0')}T00:00:00Z`, ...size});
const box = (x0, x1, y0, y1) => ({x0, x1, y0, y1, clear: .7}), pic = (...b) => ({ratio: 2 / 3, box: box(...b)});
const BODY = pic(300, 700, 60, 1450);

test('파일 이름: 옷 코드-w와 BODY-01만 쓰고, _OLD·다른 몸·투명이 없는 형식은 버리고, 보통 옷 그림은 그대로 둔다', () => {
  for (const [name, want] of [['K-05-w.png', {wear: 'K-05'}], [' k-05-W.PNG ', {wear: 'K-05'}], ['A B-01-w.png', {wear: 'A B-01'}], ['BODY-01.png', {body: true}], ['body-01.png', {body: true}], ['BODY-02.png', {}], ['BODY-01.jpg', {}], ['K-05-w.jpg', {}], ['K-05-w_OLD.png', {}], ['K-05-w_OLD_V2.png', {}], ['K-05_OLD_V2.png', {}], ['BODY-01_OLD.png', {}], ['K-05_old.png', {}],
    ['K-05.png', null], ['BODY.png', null], ['W-01.png', null], ['K-05-wide.png', null], ['-w.png', null], ['', null], [null, null]]) assert.deepEqual(m.wornName(name), want, String(name));
});
test('고르기: 같은 이름이 둘이면 새것, 새것의 크기가 다르면 옛것으로 되돌아가지 않고 없는 것으로, 모르는 크기는 받음', () => {
  const size = (w, h) => ({w, h}), got = m.wornFiles([F('old', 'K-05-w.png', 1), F('new', 'K-05-w.png', 5, size(1000, 1500)), F('gone', 'K-05-w_OLD.png', 9), F('b1', 'BODY-01.png', 1), F('b2', 'BODY-01.png', 2, size(0, 0)), F('p', 'K-05.png', 3), F('s1', 'P-01-w.png', 1, size(1000, 1500)), F('s2', 'P-01-w.png', 2, size(1000, 1000))]);
  assert.equal(got.body, 'b2'); assert.deepEqual([...got.wear], [['K-05', 'new']]); assert.deepEqual([...got.not].sort(), ['b1', 'b2', 'gone', 'new', 'old', 's1', 's2']);
  assert.deepEqual(m.wornFiles(null), {body: null, wear: new Map(), plain: {on: {}, flat: {}}, not: new Set()});
});
test('맞음 판정: 어깨·팔 너비 1.15배와 목 자리 안이면 맞고, 넓거나 목이 어긋나거나 크기가 다르면 안 맞음', () => {
  assert.equal(m.bodyFits(BODY), true);
  for (const top of [290, 310, 330]) for (const slot of ['tee', 'shirt', 'knit', 'outer']) assert.equal(m.wornFits(slot, pic(286, 714, top, 800), BODY), true, slot + top);
  assert.equal(m.wornFits('outer', pic(270, 730, 290, 1100), BODY), true, '딱 1.15배'); assert.equal(m.wornFit('outer', pic(270, 730, 290, 1100), BODY), null, '줄이지 않음');
  for (const slot of ['tee', 'shirt', 'knit', 'outer']) { assert.equal(m.wornFits(slot, pic(177, 820, 300, 900), BODY), true, '1.6배는 줄여서 씀'); assert.equal(m.wornFits(slot, pic(100, 900, 300, 900), BODY), false, '2배는 다시 그릴 그림'); assert.equal(m.wornFits(slot, pic(300, 700, 120, 700), BODY), false); assert.equal(m.wornFits(slot, pic(300, 700, 500, 1000), BODY), false); assert.equal(m.wornFits(slot, pic(400, 820, 300, 900), BODY), false); }
  assert.equal(m.wornFits('bottom', pic(330, 670, 700, 1400), BODY), true); assert.equal(m.wornFits('shoes', pic(340, 660, 1380, 1480), BODY), true);
  for (const slot of ['bottom', 'shoes', 'knit']) { assert.equal(m.wornFits(slot, {...pic(300, 700, 300, 900), ratio: 1}, BODY), false, '네모 그림'); assert.equal(m.wornFits(slot, {ratio: 2 / 3, box: null}, BODY), false, '빈 그림'); assert.equal(m.wornFits(slot, {ratio: 2 / 3, box: {...box(0, 1000, 0, 1500), clear: 0}}, BODY), false, '배경이 안 뚫린 그림'); }
  assert.equal(m.bodyFits({...BODY, ratio: 1}), false); assert.equal(m.bodyFits(pic(0, 1000, 0, 1500)), false); assert.equal(m.bodyFits(null), false);
});
test('옷이 있는 자리: 1000 × 1500 칸으로 재고, 옅은 번짐은 세지 않으며, 비면 null', () => {
  const a = new Uint8Array(10 * 15); for (let y = 3; y < 8; y++) for (let x = 3; x < 7; x++) a[y * 10 + x] = 255; a[0] = 40;
  const got = m.wornBox(a, 10, 15); assert.deepEqual([got.x0, got.x1, got.y0, got.y1], [300, 700, 300, 800]); assert.ok(got.clear > .8); assert.equal(m.wornBox(new Uint8Array(150), 10, 15), null);
});
const row = (slot, more = {}) => ({id: `n-${slot}`, slot, wear: true, body: true, ...more}), ALL = ['outer', 'knit', 'shirt', 'tee', 'bottom', 'shoes'].map(s => row(s));
test('몸보다 큰 그림 줄이기: 목 자리(위 끝)는 그대로, 좌우 가운데는 몸 가운데로, 몸 너비 1.15배가 되게', () => {
  const fit = m.wornFit('knit', pic(180, 840, 320, 900), BODY); assert.ok(Math.abs(fit.s - 460 / 660) < 1e-9); assert.equal(fit.from, 510); assert.equal(fit.to, 500); assert.equal(fit.y0, 320);
  for (const slot of ['bottom', 'shoes', 'hat']) assert.equal(m.wornFit(slot, pic(100, 900, 700, 1400), BODY), null, slot);
  assert.equal(m.wornFault('outer', pic(100, 900, 500, 1000), BODY), 'off', '목 자리가 어긋나면 줄이지 않고 안 맞음');
});
test('입은 모습은 상의·하의가 있고 모든 옷에 그림이 있을 때만, 신발은 없으면 없이, 겹치는 차례는 하의 → 신발 → 안쪽 상의 → 상의 → 겉옷', () => {
  assert.equal(m.wornBlock(ALL), null); assert.deepEqual(m.wornOrder(ALL).map(x => x.slot), ['shoes', 'bottom', 'tee', 'shirt', 'knit', 'outer']);
  for (const slot of ['shoes', 'outer', 'knit', 'shirt', 'tee']) assert.equal(m.wornBlock(ALL.filter(x => x.slot !== slot)), null, slot);
  for (const up of ['knit', 'shirt', 'tee']) assert.equal(m.wornBlock([row(up), row('bottom')]), null, up);
  for (const slot of ['outer', 'knit', 'shirt', 'tee', 'shoes', 'bottom']) assert.deepEqual(m.wornBlock(ALL.map(x => x.slot === slot ? {...x, wear: false, body: false} : x)), {why: 'none', ids: [`n-${slot}`]}, slot);
  assert.deepEqual(m.wornBlock(ALL.filter(x => x.slot !== 'bottom')), {why: 'lack', slots: ['bottom']}); assert.deepEqual(m.wornBlock(ALL.filter(x => !['knit', 'shirt', 'tee'].includes(x.slot))), {why: 'lack', slots: ['top']}, '윗옷 셋 다 없음');
  assert.deepEqual(m.wornBlock([]), {why: 'lack', slots: ['top', 'bottom']}); assert.deepEqual(m.wornBlock(ALL.map(x => ({...x, body: false}))), {why: 'nobody'});
});
test('볼 수 없는 까닭: 몸보다 넓은 옷·자리가 어긋난 옷·안 맞는 기준 몸을 가려 말하고, 아직 안 온 그림은 까닭이 아니다', () => {
  const ok = pic(290, 710, 300, 900), big = pic(100, 900, 300, 900), off = pic(300, 700, 500, 1000), set = (slot, p) => ALL.map(x => ({...x, pic: x.slot === slot ? p : ['outer', 'knit', 'shirt', 'tee'].includes(x.slot) ? ok : pic(330, 670, 700, 1400)}));
  assert.equal(m.wornBlock(set('knit', ok), BODY), null); assert.equal(m.wornBlock(set('outer', null), BODY), null); assert.equal(m.wornBlock(set('outer', big)), null, '기준 몸이 아직 안 옴');
  assert.deepEqual(m.wornBlock(set('outer', big), BODY), {why: 'big', ids: ['n-outer']}); assert.deepEqual(m.wornBlock(set('knit', off), BODY), {why: 'off', ids: ['n-knit']}); assert.deepEqual(m.wornBlock(set('shoes', {ratio: 1, box: null}), BODY), {why: 'off', ids: ['n-shoes']});
  assert.deepEqual(m.wornBlock(set('knit', ok), {...BODY, ratio: 1}), {why: 'body'});
  const say = b => m.wornSay(b, id => ({a: '가상 코트', b: '가상 바지'})[id], {bottom: '하의'}); // 윗옷(top)은 자리 이름표에 없어도 '상의'
  assert.equal(say({why: 'none', ids: ['a', 'b']}), '입은 그림 없음: 가상 코트, 가상 바지'); assert.equal(say({why: 'big', ids: ['a']}), '그림이 몸보다 큼: 가상 코트'); assert.equal(say({why: 'off', ids: ['b']}), '그림이 몸과 안 맞음: 가상 바지');
  assert.equal(say({why: 'lack', slots: ['top', 'bottom']}), '상의·하의 없음'); assert.equal(say({why: 'nobody'}), '기준 몸 그림 없음'); assert.equal(say({why: 'body'}), '기준 몸 그림이 안 맞음'); assert.equal(say({why: 'fail'}), '입은 그림을 불러오지 못했어요'); assert.equal(say(null), '');
});
test('보일 자리: 사람 자리만 자르되 긴 겉옷·신발은 잘리지 않고 몸은 늘 가운데', () => {
  assert.deepEqual(m.wornView(BODY.box, [box(286, 714, 300, 800)]), {x: 250, y: 35, w: 500, h: 1440});
  const v = m.wornView(BODY.box, [box(200, 720, 290, 1300), box(340, 660, 1380, 1490)]); assert.ok(v.x <= 190 && v.x + v.w >= 730); assert.equal(v.x + v.w / 2, 500); assert.equal(v.y + v.h, 1500);
});
test('겹: 코디의 자리와 갈래에서 정해지고, 맨투맨은 티셔츠와 한 줄이어도 셔츠 위에 그린다', () => {
  assert.deepEqual([['tee', 'tee'], ['tee', 'long'], ['tee', 'sweat'], ['knit', 'knit'], ['knit', 'mid'], ['shirt', 'shirt'], ['outer', 'mid'], ['tee', undefined], ['bottom', 'bottom']].map(x => m.plyOf(...x)), ['tee', 'long', 'sweat', 'knit', 'mid', 'shirt', 'outer', 'tee', 'bottom']);
  const rows = ['outer', 'mid', 'sweat', 'knit', 'shirt', 'long', 'tee', 'bottom'].map(slot => ({slot})); assert.deepEqual(m.wornOrder(rows).map(x => x.slot), ['bottom', 'tee', 'long', 'shirt', 'sweat', 'knit', 'mid', 'outer']);
});
test('유니폼은 긴팔 위·셔츠 아래 겹이고, 윗옷이 기본 무지티뿐인 코디는 하의가 없어도 된다', () => {
  assert.equal(m.plyOf('tee', 'kit'), 'kit'); assert.deepEqual(m.wornOrder(['shirt', 'kit', 'sweat', 'long', 'tee'].map(slot => ({slot}))).map(x => x.slot), ['tee', 'long', 'kit', 'shirt', 'sweat']);
  const tee = {id: 'a', slot: 'tee', wear: true, body: true}; assert.deepEqual(m.wornBlock([tee]), {why: 'lack', slots: ['bottom']}); assert.equal(m.wornBlock([tee], null, true), null); assert.deepEqual(m.wornBlock([{...tee, body: false}], null, true), {why: 'nobody'});
});
