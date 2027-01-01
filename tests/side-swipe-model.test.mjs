import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startSwipe, moveSwipe, endSwipe, swipeStep, LOCK_PX, LOCK_RATIO, RATIO, MIN_PX, MIN_FRAC, FLICK_PX, FLICK_MS, MAX_MS, EDGE_SKIP, JUMP_PX} from '../app/side-swipe-model.mjs';
import {ITEMS} from '../app/menu-model.mjs';

// V93-SW1(요청 #3882, 2026-12-09 사용자 "글 읽으면서 상하 스크롤 의도로 스크롤 했는데 좌우로 받아들이고 원치 않은 탭변경"):
// 좌우 밀기로 탭·칩·보기를 넘기는 판정 한 곳. 폰 412 폭 기준으로 본다.
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const W = 412;
// 손가락 길: [[x, y, ms], ...] 첫 점이 댄 곳, 마지막 점이 뗀 곳.
function run(path, {width = W, scrolled = false} = {}) {
  const [[x, y, t]] = path;
  const tr = startSwipe({x, y, t: 1000 + t, width});
  for (const [px, py] of path.slice(1, -1)) moveSwipe(tr, {x: px, y: py});
  const [ex, ey, et] = path.at(-1);
  return endSwipe(tr, {x: ex, y: ey, t: 1000 + et, scrolled});
}
const line = (x0, y0, x1, y1, ms = 300, steps = 10) => Array.from({length: steps + 1}, (_, i) => [x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, ms * i / steps]);

test('숫자: 잠금 12px·잠금 비율 2·끝 비율 2.5·폭 20%(412 → 82px, 최소 60)·튕기기 250ms 안 45px·1초 넘으면 아님·양쪽 끝 24px', () => {
  assert.deepEqual([LOCK_PX, LOCK_RATIO, RATIO, MIN_PX, MIN_FRAC, FLICK_PX, FLICK_MS, MAX_MS, EDGE_SKIP], [12, 2, 2.5, 60, 0.2, 45, 250, 1000, 24]);
});

test('확실한 좌우 밀기는 넘긴다: 왼쪽 = 다음(1), 오른쪽 = 앞(-1)', () => {
  assert.equal(run(line(300, 400, 160, 400)), 1);
  assert.equal(run(line(120, 400, 260, 410)), -1);
  assert.equal(run(line(300, 400, 215, 420, 400)), 1, '폭 20%(82px)를 넘으면 느려도 넘긴다');
  assert.equal(run(line(300, 400, 250, 405, 150)), 1, '빠른 튕기기(150ms·50px)');
});

test('비스듬한 위아래 밀기(가로 성분 있음)는 넘기지 않는다', () => {
  assert.equal(run(line(300, 500, 200, 300)), 0, '가로 100·세로 200');
  assert.equal(run(line(300, 500, 180, 440)), 0, '가로 120·세로 60(옛 판정 2배 기준에서는 넘겼다)');
  assert.equal(run(line(300, 500, 230, 470, 120)), 0, '튕기기여도 세로가 가로의 반에 가까우면 아님');
});

test('세로로 잠긴 밀기는 뒤에 옆으로 흔들려도 넘기지 않는다(옛 판정은 넘겼다)', () => {
  // 위로 굴리다(세로 80) 되돌아오며 옆으로 140 흐른 손가락 — 댄 곳·뗀 곳 두 점만 보면 가로 140·세로 0.
  const path = [...line(300, 500, 300, 420, 200, 5), ...line(300, 420, 160, 500, 300, 10).slice(1).map(([x, y, t]) => [x, y, 200 + t])];
  assert.equal(run(path), 0);
  assert.equal(swipeStep({x0: 300, y0: 500, x1: 160, y1: 500}), 1, '대조: 두 점만 보면 가로 밀기로 보인다');
});

test('가로로 잠겼어도 중간에 크게 위아래로 벗어났으면 넘기지 않는다(벗어난 세로 × 2.5 > 가로)', () => {
  const path = [[300, 500, 0], [285, 501, 30], [250, 560, 150], [200, 520, 250], [160, 500, 300]];
  assert.equal(run(path), 0);
});

test('짧은 밀기·느린 짧은 밀기·1초 넘게 끈 손가락은 넘기지 않는다', () => {
  assert.equal(run(line(300, 400, 240, 400, 400)), 0, '60px·느림(폭 20% 82px 못 미침)');
  assert.equal(run(line(300, 400, 260, 400, 100)), 0, '40px 튕기기(45px 못 미침)');
  assert.equal(run(line(300, 400, 100, 400, 1200)), 0, '1.2초');
});

test('밀기 동안 화면이 위아래로 굴러갔으면 넘기지 않는다', () => {
  assert.equal(run(line(300, 400, 160, 400), {scrolled: true}), 0);
});

test('화면 왼쪽·오른쪽 끝 24px 안에서 시작하면 폰 뒤로가기 몸짓 몫', () => {
  assert.equal(run(line(EDGE_SKIP, 400, EDGE_SKIP + 150, 400)), 0);
  assert.equal(run(line(W - EDGE_SKIP, 400, W - EDGE_SKIP - 150, 400)), 0);
  assert.equal(run(line(EDGE_SKIP + 1, 400, EDGE_SKIP + 151, 400)), -1);
});

test('알림 하나에 200px 넘게 튄 점(늦게 온 앞 손짓의 점)은 손가락 길로 치지 않는다', () => {
  assert.equal(JUMP_PX, 200);
  assert.equal(run([[276, 302, 0], [252, 302, 16], [136, 760, 33], [229, 302, 50], [182, 302, 80], [136, 302, 100]]), 1);
  assert.equal(run([[300, 300, 0], [300, 286, 16], [140, 300, 300]]), 0, '세로로 잠근 뒤 뗀 점은 그대로 센다(잠금 유지)');
});

test('움직임 알림 없이 두 점만 온 손짓(합성)도 같은 잠금 규칙, 잘못된 값은 0', () => {
  assert.equal(swipeStep({x0: 200, y0: 300, x1: 200 - MIN_PX, y1: 300}), 1, '폭을 모르면 최소 60px');
  assert.equal(swipeStep({x0: 200, y0: 300, x1: 200 + MIN_PX, y1: 310}), -1);
  assert.equal(swipeStep({x0: 200, y0: 300, x1: 200 - MIN_PX + 1, y1: 300}), 0);
  assert.equal(swipeStep({x0: 200, y0: 300, x1: 100, y1: 360}), 0);
  assert.equal(swipeStep({x0: NaN, y0: 0, x1: 0, y1: 0}), 0);
  assert.equal(endSwipe(null, {x: 0, y: 0}), 0);
});

test('같은 종류 전수: 탭·보기를 넘기는 곳(하위 탭 줄·노트 보기)이 모두 공용 bindSideSwipe 하나를 쓰고, 자기 거리·비율 숫자를 두지 않는다', () => {
  for (const file of ['app/tab-swipe.js', 'app/basket-notes.js']) {
    const src = read(file);
    assert.match(src, /import \{ ?bindSideSwipe ?\} from '\.\/side-swipe\.js';/, file);
    assert.doesNotMatch(src, /Math\.abs\(dx\) < \d+|Math\.abs\(dy\) \* 2/, `${file}: 옛 두 점 판정이 남아 있음`);
  }
  assert.doesNotMatch(read('app/org-biz-tabs.mjs'), /export function swipeStep/, '옛 판정 자리');
  const bind = read('app/side-swipe.js');
  assert.match(bind, /addEventListener\('touchmove'/, '움직임마다 방향 잠금');
  assert.doesNotMatch(bind, /passive: false|preventDefault/, '위아래 굴리기를 막지 않는다');
  // RSW1(2026-12-10 사용자 결정, 요청 3976번): [읽기]의 [글|밑줄|메모] 보기·[저장한 글] 칩은 좌우 밀기가 없다(코드·연결 제거 — 끄는 표시로 숨기지 않음).
  for (const file of ['app/outside-statements.js', 'app/reading.js', 'app/arsenal.js']) {
    const src = read(file);
    assert.doesNotMatch(src, /bindSideSwipe|side-swipe\.js|useSwipe|gesture-claim\.js|data-no-tab-swipe/, `${file}: 읽기 밀기 연결이 남아 있음`);
  }
  assert.doesNotMatch(read('app/gesture-claim.js'), /useSwipe|swipeUsed/, '읽기 화면 보기 줄 밀기 표시(쓰는 곳 없음)');
  // 하위 탭 밀기를 켜고 끄는 판정은 메뉴 표 한 곳(tabSwipe) — 화면마다 묶음 이름 목록을 두지 않는다.
  assert.match(read('app/menu-model.mjs'), /\{id: 'note',[^\n]*tabSwipe: false/);
  assert.match(read('app/menu-model.mjs'), /\{id: 'life',[^\n]*tabSwipe: false/);
  // 2027-01-01 사용자 결정: [파일]·[조직·사업]도 끈다 — 좌우 밀기로 옆 칸에 가는 메뉴가 하나도 없다(하위 줄이 있는 칸 전수).
  assert.deepEqual(ITEMS.filter(item => item.sub && item.tabSwipe !== false).map(item => item.id), []);
  const tabs = read('app/menu-sub-tabs.js');
  assert.match(tabs, /swipe: item\.tabSwipe !== false/);
  assert.match(tabs, /if \(group\.swipe\) bindTabSwipe\(/);
  assert.doesNotMatch(tabs, /'read'|'outside', 'recs'/, '묶음 이름 목록 없음');
});
