// NOTE-사진자르기: 자르기 틀의 순수 계산(app/note-image-crop-model.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ratioValue, fullRect, isFull, clampRect, applyRatio, moveRect, resizeRect, keyRect, outputSize, fitScale, cropName, RATIOS, MIN_SIDE, OUT_MAX} from '../app/note-image-crop-model.mjs';
import {isShot} from '../app/home-day-photos-model.mjs';

const W = 640, H = 480;
test('비율 값', () => {
  assert.equal(ratioValue('free', W, H), null); assert.equal(ratioValue('1:1', W, H), 1);
  assert.ok(Math.abs(ratioValue('16:9', W, H) - 16 / 9) < 1e-9); assert.ok(Math.abs(ratioValue('orig', W, H) - 4 / 3) < 1e-9);
  assert.equal(RATIOS.length, 5);
});
test('처음 틀은 사진 전체, 전체면 isFull', () => { assert.deepEqual(fullRect(W, H), {x: 0, y: 0, w: W, h: H}); assert.ok(isFull(fullRect(W, H), W, H)); assert.ok(!isFull({x: 1, y: 0, w: W - 1, h: H}, W, H)); });
test('clampRect: 사진 안·최소 크기', () => {
  assert.deepEqual(clampRect({x: -50, y: 500, w: 9999, h: 1}, W, H), {x: 0, y: 456, w: W, h: MIN_SIDE});
});
test('moveRect: 크기는 그대로, 사진 밖으로 못 나감', () => {
  const r = moveRect({x: 100, y: 100, w: 200, h: 100}, 1000, -1000, W, H);
  assert.deepEqual(r, {x: W - 200, y: 0, w: 200, h: 100});
});
test('resizeRect 자유: 반대쪽 모서리 고정, 사진 안, 최소 크기', () => {
  const r = resizeRect(fullRect(W, H), 'se', -320, -240, W, H);
  assert.deepEqual(r, {x: 0, y: 0, w: 320, h: 240});
  const tiny = resizeRect(fullRect(W, H), 'se', -9999, -9999, W, H);
  assert.deepEqual(tiny, {x: 0, y: 0, w: MIN_SIDE, h: MIN_SIDE});
  const out = resizeRect({x: 100, y: 100, w: 100, h: 100}, 'nw', -9999, -9999, W, H);
  assert.deepEqual(out, {x: 0, y: 0, w: 200, h: 200});
});
test('resizeRect 비율 고정: 비율을 지키고 사진 밖으로 안 나감', () => {
  for (const handle of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
    for (const [dx, dy] of [[-80, -60], [80, 60], [-400, 300], [500, 500], [-9999, -9999]]) {
      const r = resizeRect({x: 200, y: 100, w: 240, h: 240}, handle, dx, dy, W, H, 1);
      assert.ok(Math.abs(r.w - r.h) <= 1, `${handle} ${dx},${dy}: ${JSON.stringify(r)}`);
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H, `${handle} ${dx},${dy}: ${JSON.stringify(r)}`);
      assert.ok(r.w >= MIN_SIDE);
    }
  }
});
test('applyRatio: 지금 틀 안에서 가장 큰 비율 틀, 가운데 기준', () => {
  assert.deepEqual(applyRatio(fullRect(W, H), 1, W, H), {x: 80, y: 0, w: 480, h: 480});
  const wide = applyRatio(fullRect(W, H), 16 / 9, W, H);
  assert.equal(wide.w, 640); assert.ok(Math.abs(wide.h - 360) <= 1); assert.equal(wide.y, 60);
  assert.deepEqual(applyRatio({x: 10, y: 10, w: 100, h: 50}, null, W, H), {x: 10, y: 10, w: 100, h: 50});
});
test('keyRect: 방향키 1%, Shift 5%', () => {
  const r = {x: 100, y: 100, w: 200, h: 200};
  assert.equal(keyRect(r, 'ArrowRight', false, W, H).x, 106); assert.equal(keyRect(r, 'ArrowRight', true, W, H).x, 132);
  assert.deepEqual(keyRect(r, 'a', false, W, H), r);
  assert.equal(keyRect(r, 'ArrowRight', false, W, H, null, 'size').w, 206);
});
test('outputSize: 긴 변 상한, 작은 사진은 그대로', () => {
  assert.deepEqual(outputSize({x: 0, y: 0, w: 4000, h: 1000}), {width: OUT_MAX, height: 500});
  assert.deepEqual(outputSize({x: 0, y: 0, w: 100, h: 50}), {width: 100, height: 50});
});
test('fitScale은 키우지 않는다 · 파일 이름', () => {
  assert.equal(fitScale(100, 100, 500, 500), 1); assert.equal(fitScale(1000, 500, 500, 500), 0.5);
  assert.match(cropName(new Date(2026, 11, 5, 9, 8, 7)), /^사진 자름 20261205-090807\.jpg$/);
  // 요청 4844번: 화면 갈무리를 자르면 새 이름도 갈무리로 알아본다(자른 것을 또 잘라도).
  const once = cropName(new Date(2026, 11, 5, 9, 8, 7), 'Screenshot_20261205_090000.png'); assert.equal(once, '화면 캡처 자름 20261205-090807.jpg');
  assert.equal(isShot({file:{file_name:once}}), true); assert.match(cropName(new Date(), once), /^화면 캡처 자름 /); assert.match(cropName(new Date(), 'IMG_1.jpg'), /^사진 자름 /);
});
test('연결 정적 확인: 노트 사진만 crop, 편집기 메뉴·창·모양 파일', () => {
  const ed = readFileSync(new URL('../app/ed-editor.js', import.meta.url), 'utf8');
  assert.match(ed, /key: 'crop', text: '자르기'/); assert.match(ed, /import\('\.\/note-image-crop\.js'\)/);
  assert.match(readFileSync(new URL('../app/part-styles.js', import.meta.url), 'utf8'), /'note-image-crop': \['\.\/note-image-crop\.css'\]/);
  const crop = readFileSync(new URL('../app/note-image-crop.js', import.meta.url), 'utf8');
  const banned = ['local', 'session'].map(x => x + 'Storage').concat(['indexed' + 'DB']); // 기기 저장 금지(낱말 검사에 걸리지 않게 이어 붙임)
  for (const word of banned) assert.ok(!crop.includes(word), word);
});

// ── 칸에 맞춰 자르기(이슈 3663): 창과 칸이 같은 식(frameFit)으로 그리고, 저장 값은 정수 %·기본값 null.
import {frameStart, frameSaved, frameFit, framePan, frameZoom, sameFrame, frameBox, ZOOM_MAX} from '../app/note-image-crop-model.mjs';

test('frameStart·frameSaved: 저장 값 ↔ 창 상태, 기본값(100%·가운데)은 저장하지 않는다', () => {
  assert.deepEqual(frameStart({}), {z: 1, px: 0.5, py: 0.5});
  assert.deepEqual(frameStart({zoom: 250, posx: 0, posy: 100}), {z: 2.5, px: 0, py: 1});
  assert.deepEqual(frameStart({zoom: 999, posx: -3, posy: 20.5}), {z: 1, px: 0.5, py: 0.5}); // 이상한 값은 처음 모양
  assert.deepEqual(frameSaved({z: 1, px: 0.5, py: 0.5}), {zoom: null, posx: null, posy: null});
  assert.deepEqual(frameSaved({z: 2.004, px: 0.123, py: 1.4}), {zoom: 200, posx: 12, posy: 100});
  assert.deepEqual(frameSaved({z: 9, px: 0, py: 0}).zoom, ZOOM_MAX * 100);
  assert.equal(sameFrame({z: 1, px: 0.5, py: 0.5}, {z: 1.001, px: 0.502, py: 0.5}), true);
});

test('frameFit: 칸에 꽉 차게(cover) × 배율, 왼쪽 위 = −넘친 길이 × 보이는 부분 (CSS object-position과 같은 뜻)', () => {
  const g = frameFit(640, 480, 320, 240, {z: 2, px: 0.25, py: 1});
  assert.equal(g.s, 1); assert.equal(g.w, 640); assert.equal(g.ox, 320); assert.equal(g.oy, 240);
  assert.equal(g.left, -80); assert.equal(g.top, -240);
  // 세로로 긴 사진(300×600)은 가로로 꽉 차고 세로로 넘친다
  const t = frameFit(300, 600, 400, 300, {z: 1, px: 0.5, py: 0});
  assert.equal(t.w, 400); assert.equal(t.h, 800); assert.equal(t.ox, 0); assert.equal(t.top, -0);
});

test('framePan: 끈 만큼 옮기고 칸 밖 빈 곳이 보이기 전에 멈춘다, 넘치지 않는 쪽은 그대로', () => {
  const st = {z: 2, px: 0.5, py: 0.5};
  assert.deepEqual(framePan(640, 480, 320, 240, st, 80, 0), {z: 2, px: 0.25, py: 0.5});
  assert.deepEqual(framePan(640, 480, 320, 240, st, 9999, -9999), {z: 2, px: 0, py: 1});
  assert.deepEqual(framePan(640, 480, 320, 240, {z: 1, px: 0.5, py: 0.5}, 50, 50), {z: 1, px: 0.5, py: 0.5}); // 4:3 사진 꽉 참 = 움직일 곳 없음
});

test('frameZoom: 고정점이 가리키던 사진 자리는 그대로, 배율은 1~4배로 막는다', () => {
  const W = 640, H = 480, Fw = 320, Fh = 240;
  const st = {z: 1, px: 0.5, py: 0.5};
  const at = (s, fx, fy) => { const g = frameFit(W, H, Fw, Fh, s); return [(fx - g.left) / g.s, (fy - g.top) / g.s]; };
  for (const [fx, fy] of [[0, 0], [80, 60], [160, 120], [300, 200]]) {
    const n = frameZoom(W, H, Fw, Fh, st, 2, fx, fy);
    const [u0, v0] = at(st, fx, fy), [u1, v1] = at(n, fx, fy);
    assert.ok(Math.abs(u0 - u1) < 1e-6 && Math.abs(v0 - v1) < 1e-6, `${fx},${fy}`);
  }
  assert.equal(frameZoom(W, H, Fw, Fh, st, 10).z, 4);
  assert.equal(frameZoom(W, H, Fw, Fh, {z: 3, px: 0, py: 0}, 0.2).z, 1);
  // 줄일 때 빈 곳이 생기면 보이는 부분이 끝(0·1)에서 멈춘다
  const out = frameZoom(W, H, Fw, Fh, {z: 4, px: 1, py: 1}, 2, 0, 0);
  assert.ok(out.px >= 0 && out.px <= 1 && out.py >= 0 && out.py <= 1);
});

test('frameBox: 창 자리에 들어가는 가장 큰 4:3 칸', () => {
  assert.deepEqual(frameBox(400, 1000), {w: 400, h: 300});
  assert.deepEqual(frameBox(800, 300), {w: 400, h: 300});
});
