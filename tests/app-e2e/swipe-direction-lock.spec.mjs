import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { NOTE_CELLS } from './helpers/note-view.mjs';

// V93-SW1(요청 #3882, 2026-12-09 사용자 "읽기에서 좌우 스와이프로 … 의도되지 않은 탭변경이 많음 / 글 읽으면서 상하 스크롤 의도로 스크롤 했는데
// 좌우로 받아들이고 원치 않은 탭변경"): 좌우 밀기로 탭을 넘기는 판정은 공용 side-swipe.js 한 곳 — 처음 12px 움직인 방향으로 그 밀기 전체를 잠근다.
// 폰 412, 실제 터치(CDP Input.dispatchTouchEvent). (그때) 위 큰 탭 = 하위 탭 줄 [읽을 거리|추천|저장한 글|아스날],
// 아래 작은 탭 = [읽을 거리]의 [글|밑줄|메모](outside-statements.js). 글은 넣지 않고 목록 칸에 긴 빈 칸만 더해 화면이 굴러가게 한다(가짜 자료 없음).
// RSW1(2026-12-10 사용자 결정, 요청 3976번 "읽기에서 좌우 스와이프로 탭 이동 아예 빼자"): [읽기]는 위 큰 탭·작은 탭·[저장한 글] 칩 모두 밀기로 넘기지 않는다 —
// 확실한 좌우 밀기도 그대로. 2027-01-01 사용자 결정으로 [파일] 하위 탭 밀기도 없어져, 방향 잠금(공용 side-swipe.js)은 밀기가 남은 노트 보기(폴더·목록·태그)에서 지킨다(맨 아래 시험).
test.use({ hasTouch: true });

const view = page => page.evaluate(() => window.KPTURouter?.current);
// RTB2(2026-12-10): 화면 안 [글|밑줄|메모] 탭 줄 대신 [읽기] 아래 막대 — 눌린 칸 글자를 본다.
// 글을 연 좁은 폰 화면에서는 막대가 숨지만 눌린 칸은 그대로라 숨은 막대에서도 읽는다.
const smallTab = page => page.locator('[data-read-bar] [aria-pressed="true"]').textContent().then(t => t.trim());
const scrollTop = page => page.evaluate(() => document.scrollingElement.scrollTop);

// 손가락 길 [[x, y], ...]: 첫 점에 대고, 점마다 움직이고, 마지막 점에서 뗀다. 떼기 전 화면 한 장을 기다려 마지막 움직임이 먼저 닿게 한다
// (기다리지 않으면 시험 브라우저가 마지막 움직임을 다음 손짓 도중에 늦게 보낸다 — 실제 손가락은 떼기 전에 멈춘다).
async function finger(page, path) {
  const cdp = await page.context().newCDPSession(page);
  const at = ([x, y]) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(path[0]) });
  for (const p of path.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
// 튕겨 굴러가던 화면이 멈출 때까지(굴러가는 중에 댄 손가락은 일부러 넘기지 않는다 — side-swipe.js).
async function settle(page) {
  let last = -1;
  await expect.poll(async () => { const now = await page.evaluate(() => [...document.querySelectorAll('*')].reduce((n, el) => n + el.scrollTop, document.scrollingElement.scrollTop)); const same = now === last; last = now; return same; }, { intervals: [150] }).toBe(true);
}
const line = (x0, y0, x1, y1, steps = 8) => Array.from({ length: steps + 1 }, (_, i) => [x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]);

async function openOutside(page) {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: null, query: '?view=outside' });
  await expect.poll(() => view(page)).toBe('outside');
  await expect(page.locator('[data-read-bar]:visible button')).toHaveCount(NOTE_CELLS.length);
  // 목록 칸에 긴 빈 칸(글 줄이 아닌 곳 — 줄 밀기 몫이 아님)을 더해 화면이 위아래로 굴러가게 한다.
  await page.evaluate(() => {
    // 목록 칸(.os-list)은 늦게 온 읽기로 다시 그려질 수 있어 그 바로 뒤(같은 #outsideRoot 안)에 둔다.
    const list = document.querySelector('#outsideRoot .os-list');
    const fill = document.createElement('div'); fill.id = 'swFill'; fill.style.height = '3000px'; list.after(fill);
  });
  expect(await smallTab(page)).toBe('읽을 거리');
}
async function expectSame(page, small = '읽을 거리') {
  await page.waitForTimeout(400);
  await settle(page);
  expect(await view(page)).toBe('outside');
  expect(await smallTab(page)).toBe(small);
}

test('읽을 거리 폰 412: 비스듬한 위아래 밀기·세로 굴리다 옆으로 흔들기·확실한 좌우 밀기 모두 탭을 바꾸지 않고 목록은 굴러간다(RSW1)', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openOutside(page);
  // ① 비스듬한 위로 밀기(가로 120·세로 240): 목록이 굴러가고 탭은 그대로.
  await finger(page, line(300, 700, 180, 460));
  await expectSame(page);
  await expect(page.locator('#swFill')).toHaveCount(1);
  expect(await scrollTop(page)).toBeGreaterThan(100);
  // ② 가로가 세로의 2배를 조금 넘는 비스듬한 밀기(가로 130·세로 60) — 옛 판정(두 점, 2배)은 탭을 넘겼다.
  await finger(page, line(320, 500, 190, 440));
  await expectSame(page);
  // ③ 위아래로 굴리다(위로 150 → 다시 아래로 150) 옆으로 140 흐른 손가락 — 댄 곳·뗀 곳만 보면 가로 140·세로 0. 세로로 잠겼으니 그대로.
  await finger(page, [...line(300, 600, 300, 450, 6), ...line(300, 450, 160, 600, 8).slice(1)]);
  await expectSame(page);
  // ④ RSW1: 확실한 좌우 밀기도 작은 탭·위 하위 탭·주소를 바꾸지 않는다(눌러서만 옮김).
  const url = page.url();
  for (const path of [line(320, 500, 180, 500), line(120, 500, 260, 505), line(320, 300, 60, 300)]) { await finger(page, path); await expectSame(page); }
  expect(page.url()).toBe(url);
  expect(errors).toEqual([]);
});

test('읽을 거리 폰 412: 표·사진 줄(옆으로 굴러가는 칸) 안 가로 밀기, 글 읽기 본문 안 밀기는 작은 탭도 위 하위 탭도 바꾸지 않는다', async ({ page }) => {
  await openOutside(page);
  await page.evaluate(() => {
    const list = document.querySelector('#outsideRoot .os-list');
    const row = document.createElement('div'); row.id = 'swWide'; row.style.cssText = 'overflow-x:auto;height:60px';
    row.innerHTML = '<div style="width:1400px;height:60px">가로로 긴 표</div>';
    list.before(row);
  });
  const box = await page.locator('#swWide').boundingBox();
  await finger(page, line(320, box.y + 30, 160, box.y + 30));
  await expectSame(page);
  // 글 읽기(폰은 글 보기 칸이 화면 전체): 본문 안에서 시작한 밀기는 넘기지 않는다(data-no-tab-swipe).
  await page.evaluate(() => {
    const root = document.getElementById('outsideRoot'), detail = document.getElementById('nowDetail');
    detail.innerHTML = `<article style="padding:16px">${'<p>가상 본문 문단입니다. '.repeat(3)}</p>`.repeat(40) + '</article>';
    root.dataset.detail = 'open';
  });
  const d = await page.locator('#nowDetail').boundingBox();
  expect(d.height).toBeGreaterThan(200);
  const y = d.y + Math.min(d.height, 600) / 2;
  await finger(page, line(320, y, 170, y));
  await finger(page, line(320, y + 100, 200, y - 100));
  await expectSame(page);
});

test('저장한 글 폰 412: 비스듬한 위아래 밀기도 확실한 좌우 밀기도 칩·하위 탭·주소를 바꾸지 않는다(RSW1)', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: null, query: '?view=reading' });
  await expect.poll(() => view(page)).toBe('reading');
  const chip = () => page.evaluate(() => document.querySelector('#readingView [data-filter-value][aria-checked="true"]')?.dataset.filterValue || '');
  const before = await chip();
  await page.evaluate(() => { const f = document.createElement('div'); f.style.height = '3000px'; document.querySelector('#readingView [data-rd-list]').after(f); });
  await finger(page, line(320, 700, 190, 640)); // 가로 130·세로 60
  await finger(page, line(300, 700, 180, 460)); // 비스듬한 위로
  await page.waitForTimeout(400);
  await settle(page);
  expect(await view(page)).toBe('reading');
  expect(await chip()).toBe(before);
  const url = page.url();
  for (const path of [line(320, 500, 180, 500), line(100, 500, 300, 500)]) {
    await finger(page, path);
    await page.waitForTimeout(400);
    await settle(page);
    expect(await chip()).toBe(before);
    expect(await view(page)).toBe('reading');
  }
  expect(page.url()).toBe(url);
});

test('노트 보기 폰 412: 공용 밀기의 방향 잠금 — 비스듬한 위아래 밀기는 그대로, 확실한 좌우 밀기는 옆 보기(목록)', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: null, query: '?view=basket' }); // 노트 화면 모듈을 첫 화면에서 받아 두고
  await chooseBasketKind(page, 'note'); // [노트] 칸으로
  const shown = () => page.locator('[data-note-list]').getAttribute('data-notes-view');
  await expect.poll(shown).toBe('folder');
  await page.evaluate(() => { const f = document.createElement('div'); f.style.height = '3000px'; document.querySelector('[data-note-list]').append(f); });
  await finger(page, line(320, 700, 190, 640)); // 가로 130·세로 60
  await finger(page, line(300, 700, 180, 460)); // 비스듬한 위로
  await page.waitForTimeout(400);
  await settle(page);
  expect(await shown()).toBe('folder');
  await finger(page, line(320, 500, 180, 500));
  await expect.poll(shown).toBe('list');
});
