import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { touchDrag } from './helpers/touch-drag.mjs';
import { repeatServer, repeatTrack as T } from './helpers/repeat-server.mjs';

// 습관 순서 바꾸기(표준 D1·D4·D6): 생활 › 습관 카드를 PC는 마우스로, 폰은 꾹 눌러 끌고, 키보드는 Alt+↑↓. 순서는 서버 sort 하나 — 홈 습관 줄·습관 창·일기가 같다.
// 가짜 서버·가짜 습관만. 손짓은 실제 터치(CDP).
const N = { a: '가상 걷기', b: '가상 독서', c: '가상 물', d: '가상 약' };
const tracks = (sorts = [1, 2, 3, 4], more = []) => [...Object.entries(N).map(([id, name], i) => T(id, name, { sort: sorts[i], created_at: `2026-10-01T00:00:0${i}Z` })), ...more];
const view = page => page.locator('#habitsView');
const cards = root => root.locator('[data-repeat-card-item]').evaluateAll(els => els.map(e => e.dataset.repeatCardItem).join(''));
const chips = page => page.locator('[data-journal-repeat] [data-repeat-chip]').evaluateAll(els => els.map(e => e.dataset.repeatChip).join(''));
const served = f => f.state.tracks.filter(t => !t.archived_at).sort((x, y) => x.sort - y.sort || (x.created_at < y.created_at ? -1 : 1)).map(t => t.id).join('');
const sorts = f => f.state.calls.filter(c => c.method === 'PATCH' && 'sort' in (c.body || {})).length;
const head = (root, id) => root.locator(`[data-repeat-card="${id}"]`);
const now = page => page.evaluate(() => window.KPTURouter?.current);

async function boot(page, { width = 412, height = 860, query = '?view=habits', ...opts } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const f = repeatServer(page, { tracks: tracks(), ...opts });
  await openHome(page, { menuLayout: null, repeatLine: true, query, beforeLoad: f.install });
  if (query.includes('habits')) await expect(view(page).locator('[data-repeat-card-item]').first()).toBeVisible();
  await page.waitForTimeout(300); // 끌기 부품(열 때 불러옴)과 화면 자리가 가라앉을 때까지
  return { ...f, errors };
}
const centerOf = async loc => { const b = await loc.boundingBox(); return { x: b.x + Math.min(b.width / 2, 120), y: b.y + b.height / 2 }; };
// from 카드 머리를 잡아 to 카드의 앞(위·왼쪽) 끝에 놓는다. before = 놓기 직전에 볼 것.
async function drag(page, root, from, to, { touch, before = null, wide = false, drop = true }) {
  const a = await centerOf(head(root, from)), t = await root.locator(`[data-repeat-card-item="${to}"]`).boundingBox();
  const b = wide ? { x: t.x + 12, y: t.y + t.height / 2 } : { x: a.x, y: t.y + 3 };
  if (touch) { await touchDrag(page, a, b, { hold: 650, before }); return; }
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 6, a.y + 6, { steps: 3 }); await page.mouse.move(b.x, b.y, { steps: 8 });
  await before?.(); if (drop) await page.mouse.up();
}
const swipe = async (page, from, to) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / 6, y: from.y + (to.y - from.y) * i / 6 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
};
const goHome = async page => { await page.evaluate(() => window.KPTURouter.go('home')); await expect(page.locator('[data-journal-repeat] [data-repeat-chip]')).toHaveCount(4); };

for (const [label, width, height, touch] of [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 800, true], ['폰 344', 344, 882, true]]) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('D6 습관 카드 끌기: 놓일 자리·조각이 보이고, 놓으면 바로 그 자리, 새로고침·홈 줄도 같은 순서', async ({ page }) => {
    const f = await boot(page, { width, height });
    const root = view(page), wide = width >= 600;
    expect(await cards(root)).toBe('abcd');
    await expect(root.locator('button', { hasText: /^\s*(위로|아래로|↑|↓|⠿)\s*$/ })).toHaveCount(0);
    await drag(page, root, 'd', 'b', { touch, wide, before: async () => {
      await expect(root.locator('.re-drop-before')).toHaveAttribute('data-repeat-card-item', 'b');
      const mark = await root.locator('.re-drop-before').evaluate(el => { const s = getComputedStyle(el, '::after'); return { w: parseFloat(s.width), h: parseFloat(s.height), bg: s.backgroundColor }; });
      expect(Math.min(mark.w, mark.h)).toBeGreaterThanOrEqual(1.5); expect(Math.max(mark.w, mark.h)).toBeGreaterThan(20); expect(mark.bg).not.toBe('rgba(0, 0, 0, 0)');
      await expect(page.locator('body')).toContainText(N.d);
      expect(await cards(root)).toBe('abcd');
    } });
    expect(await cards(root)).toBe('adbc');
    await expect(root.locator('.re-dragging,.re-grabbed,.re-drop-before,.re-drop-end')).toHaveCount(0);
    await expect(root.locator('[data-repeat-item]')).toHaveCount(0); // 끌고 놓은 것이 카드 열기로 새지 않는다
    expect(await now(page)).toBe('habits');
    await expect(page.locator('#kptuNotice, .kptu-notice').first()).toContainText('습관 순서를 바꿨어요');
    expect(served(f)).toBe('adbc');
    await page.reload();
    await expect(root.locator('[data-repeat-card-item]').first()).toBeVisible();
    expect(await cards(root)).toBe('adbc');
    // 한 번 벌린 뒤에는 한 줄만 고친다.
    const before = sorts(f);
    await page.waitForTimeout(300);
    await drag(page, root, 'c', 'a', { touch, wide });
    expect(await cards(root)).toBe('cadb');
    await expect.poll(() => served(f)).toBe('cadb');
    expect(sorts(f) - before).toBe(1);
    await goHome(page);
    await expect.poll(() => chips(page)).toBe('cadb');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(f.errors).toEqual([]);
  });
});

test.describe('폰 손짓', () => {
  test.use({ hasTouch: true });
  test('한 번 누르기 = 세부, 꾹 누르고 그대로 떼기 = 아무 일 없음, 위아래 밀기 = 스크롤, 좌우 밀기 = 아무 일 없음(생활은 밀어서 옮기지 않는다) — 순서는 그대로', async ({ page }) => {
    const f = await boot(page, { height: 420, tracks: tracks([1, 2, 3, 4], Array.from({ length: 12 }, (_, i) => T('x' + i, '가상 습관 ' + i, { sort: 10 + i }))) });
    const root = view(page), was = await cards(root);
    await touchDrag(page, await centerOf(head(root, 'b')), null, { hold: 700 });
    await page.waitForTimeout(200);
    await expect(root.locator('[data-repeat-item]')).toHaveCount(0);
    const top = () => page.evaluate(() => { let max = document.scrollingElement.scrollTop; for (const el of document.querySelectorAll('#appView *')) if (el.scrollTop > max) max = el.scrollTop; return max; });
    const at = await centerOf(head(root, 'c'));
    await swipe(page, { x: at.x, y: 330 }, { x: at.x, y: 120 });
    await expect.poll(top).toBeGreaterThan(40);
    expect(await cards(root)).toBe(was);
    await page.waitForTimeout(500);
    await root.locator('[data-repeat-card-item]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await page.touchscreen.tap(...Object.values(await centerOf(head(root, 'b'))));
    await expect(root.locator('[data-repeat-item="b"]')).toBeVisible();
    await root.locator('[data-repeat-detail-back]').click();
    await expect(head(root, 'a')).toBeVisible(); await page.waitForTimeout(700);
    await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + 1000)); // 시험은 시계를 멈춰 둔다 — 실제처럼 앞의 꾹 누르기보다 뒤에 시작한 손짓(gesture-claim.js)
    const p = await centerOf(head(root, 'b'));
    await swipe(page, { x: 320, y: p.y }, { x: 120, y: p.y });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); expect(await now(page)).toBe('habits'); // 화면 옮기기는 손을 뗄 때 정해진다: 두 번 그린 뒤에도 그대로
    expect(sorts(f)).toBe(0);
    expect(f.errors).toEqual([]);
  });
  test('펼친 폴드 690(두 줄): 옆으로 꾹 눌러 끌어도 옆 탭으로 넘어가지 않고 순서만 바뀐다', async ({ page }) => {
    const f = await boot(page, { width: 690, height: 829 });
    const root = view(page);
    await drag(page, root, 'b', 'a', { touch: true, wide: true });
    expect(await cards(root)).toBe('bacd');
    await expect.poll(() => served(f)).toBe('bacd');
    await page.waitForTimeout(400);
    expect(await now(page)).toBe('habits');
    expect(f.errors).toEqual([]);
  });
  test('홈 습관 창(아래 판) 412: 아래로 끌어도 판이 닫히지 않고, 뒤의 홈 칩도 바로 같은 순서', async ({ page }) => {
    const f = await boot(page, { query: '' });
    await page.locator('[data-journal-repeat] [data-repeat-open]').click();
    const sheet = page.locator('#repeatSheet'); await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(4); await page.waitForTimeout(500);
    const from = await centerOf(head(sheet, 'a')), end = await sheet.locator('[data-repeat-card-item="d"]').boundingBox();
    await touchDrag(page, from, { x: from.x, y: end.y + end.height - 2 }, { hold: 650, before: () => expect(sheet.locator('.re-drop-end')).toHaveAttribute('data-repeat-card-item', 'd') });
    await expect(sheet).toBeVisible();
    expect(await cards(sheet)).toBe('bcda');
    expect(await chips(page)).toBe('bcda');
    await expect.poll(() => served(f)).toBe('bcda');
    // 홈 칩 한 번 누르기(기록)는 그대로.
    await page.goBack(); await expect(sheet).toHaveCount(0);
    await page.locator('[data-repeat-chip="c"]').click();
    await expect(page.locator('[data-repeat-chip="c"]')).toHaveAttribute('data-rec', 'true');
    expect(await chips(page)).toBe('bcda');
    expect(f.errors).toEqual([]);
  });
});

test('좁은 PC 창 500(마우스): 아래 판에서 카드를 아래로 끌어도 판이 닫히지 않고 옮겨진다', async ({ page }) => {
  const f = await boot(page, { width: 500, query: '' });
  await page.locator('[data-journal-repeat] [data-repeat-open]').click();
  const sheet = page.locator('#repeatSheet'); await expect(sheet.locator('[data-repeat-card-item]')).toHaveCount(4); await page.waitForTimeout(500);
  await drag(page, sheet, 'a', 'd', {});
  await expect(sheet).toBeVisible();
  expect(await cards(sheet)).toBe('bcad');
  await expect.poll(() => served(f)).toBe('bcad');
  expect(f.errors).toEqual([]);
});

test('같은 순서 값(모두 0)인 옛 자료: 만든 순서로 보이고 옮긴 자리 그대로 · Alt+↑↓는 초점을 지키며 한 칸씩 · Esc = 취소', async ({ page }) => {
  const f = await boot(page, { width: 1280, height: 900, tracks: tracks([0, 0, 0, 0]).reverse() });
  const root = view(page);
  expect(await cards(root)).toBe('abcd');
  await drag(page, root, 'd', 'b', { wide: true, drop: false });
  await page.keyboard.press('Escape'); await page.mouse.up();
  await page.waitForTimeout(200);
  expect(await cards(root)).toBe('abcd'); expect(sorts(f)).toBe(0);
  await head(root, 'a').focus();
  await page.keyboard.press('Alt+ArrowUp'); // 맨 위에서는 그대로
  await page.keyboard.press('Alt+ArrowDown'); await page.keyboard.press('Alt+ArrowDown');
  expect(await cards(root)).toBe('bcad');
  await expect(head(root, 'a')).toBeFocused();
  await expect.poll(() => served(f)).toBe('bcad');
  await page.keyboard.press('Alt+ArrowUp');
  expect(await cards(root)).toBe('bacd');
  await expect.poll(() => served(f)).toBe('bacd');
  await page.keyboard.press('Enter');
  await expect(root.locator('[data-repeat-item="a"]')).toBeVisible();
  expect(f.errors).toEqual([]);
});

test('저장 실패 = 원래 순서로 돌아오고 알림 [다시 시도] · 되돌리기 = 있던 자리', async ({ page }) => {
  const f = await boot(page, { width: 1280, height: 900 });
  const root = view(page), notice = page.locator('#kptuNotice, .kptu-notice').first();
  let n = 0; f.state.sortHook = async () => (++n >= 3 ? 'fail' : ''); // 벌리던 도중에 끊긴다
  await drag(page, root, 'd', 'b', { wide: true });
  await expect(notice).toContainText('순서를 저장하지 못했어요');
  expect(await cards(root)).toBe('abcd'); expect(served(f)).toBe('abcd');
  f.state.sortHook = null;
  await notice.getByRole('button', { name: '다시 시도' }).click();
  expect(await cards(root)).toBe('adbc');
  await expect(notice).toContainText('습관 순서를 바꿨어요');
  await notice.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => cards(root)).toBe('abcd');
  await expect.poll(() => served(f)).toBe('abcd');
  expect(f.errors).toEqual([]);
});

test('다른 기기가 먼저 바꾼 뒤 옮기기: 습관이 그대로 넷이고 그 위에 옮겨진다 · 옮기자마자 홈으로 가도 새 순서', async ({ page }) => {
  const f = await boot(page, { width: 1280, height: 900 });
  const root = view(page);
  Object.assign(f.state.tracks.find(t => t.id === 'c'), { sort: -50 }); // 이 화면은 아직 모른다
  let release; const gate = new Promise(r => { release = r; });
  f.state.sortHook = () => gate;
  await drag(page, root, 'd', 'b', { wide: true });
  expect(await cards(root)).toBe('adbc');
  await page.evaluate(() => window.KPTURouter.go('home')); // 저장이 아직 가는 중
  await page.waitForTimeout(200); release();
  await expect.poll(() => served(f)).toBe('cadb');
  await expect.poll(() => chips(page)).toBe('cadb');
  expect(f.errors).toEqual([]);
});

test('그만 챙긴 습관은 끼어들지 않고 다시 챙기면 맨 아래 · 찾는 중에는 옮기지 않는다', async ({ page }) => {
  const f = await boot(page, { width: 1280, height: 900, tracks: tracks([1, 3, 4, 5], [T('o', '가상 옛 산책', { sort: 2, archived_at: '2026-09-01T00:00:00Z' })]) });
  const root = view(page);
  expect(await cards(root)).toBe('abcd');
  await drag(page, root, 'c', 'b', { wide: true });
  expect(await cards(root)).toBe('acbd');
  await expect.poll(() => served(f)).toBe('acbd');
  await root.locator('.hrp-old summary').click();
  await root.locator('[data-repeat-unarchive="o"]').click();
  await expect.poll(() => cards(root)).toBe('acbdo');
  expect(served(f)).toBe('acbdo');
  const before = sorts(f), find = await screenFind(page);
  await find.fill('가상');
  await drag(page, root, 'd', 'a', { wide: true });
  await page.waitForTimeout(200);
  expect(sorts(f)).toBe(before);
  expect(f.errors).toEqual([]);
});
