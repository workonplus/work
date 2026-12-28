import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer } from './helpers/plants-server.mjs';
import { wardrobeServer, U as W } from './helpers/wardrobe-server.mjs';
import { goalServer, GOAL_NOW, GOAL_FEATURES } from './helpers/goal-server.mjs';
import { openOccasions, SEED, U as O } from './helpers/occasion-server.mjs';
import { openMind, pause } from './helpers/mind-server.mjs';

// 기능 점검 12/28 11번: 생활 칸에서 연 자리(식물 한 그루 · 경조사 보기·지난 것·연 건·사람 · 휴식에서 펼친 묶음)가 주소에 적혀 새로고침해도 그 자리이고, 뒤로가기 한 번 = 한 겹.
// 없는 번호 주소는 노트와 같은 말로 알리고 목록만 보인다. 가짜 서버·가짜 이름만.
const SIZES = [['폰 412', 412, 860], ['PC 1280', 1280, 900]];
const view = page => page.evaluate(() => window.KPTURouter?.current);
const param = (page, k) => page.evaluate(x => new URLSearchParams(location.search).get(x), k);
const ready = page => page.waitForFunction(() => document.querySelector('#appView')?.classList.contains('kptu-ui-ready'));
// 알림은 2초 뒤 사라지므로(여는 도우미가 화면 준비를 기다리는 사이) 뜬 글을 적어 두고 본다.
const listen = page => page.addInitScript(() => { window.__said = []; addEventListener('DOMContentLoaded', () => new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.textContent) window.__said.push(n.textContent); }).observe(document.body, { childList: true, subtree: true })); });
const lost = (page, text) => expect.poll(() => page.evaluate(t => window.__said.some(x => x.includes(t)), `${text} 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.`)).toBe(true);
const GONE = W(999);

for (const [label, width, height] of SIZES) test.describe(label, () => {
  test('식물: 연 한 그루가 주소에 적히고, 새로고침해도 그 그루, 뒤로가기 한 번이면 목록', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = plantsServer(page); await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    const title = page.locator('#plantsView [data-lw-detail] [data-lw-title]');
    await page.locator(`#plantsView [data-lw-open="${W(202)}"]`).click();
    await expect(title).toHaveValue('가상 고무나무'); await expect.poll(() => param(page, 'plant')).toBe(W(202));
    await page.reload(); await ready(page);
    await expect(title).toHaveValue('가상 고무나무'); expect(await param(page, 'plant')).toBe(W(202));
    await page.goBack();
    await expect(page.locator('#plantsView [data-lw-detail]')).toBeHidden(); expect(await view(page)).toBe('plants'); await expect.poll(() => param(page, 'plant')).toBeNull();
    // 화면 안 ‹로 닫아도 주소에서 빠진다
    await page.locator(`#plantsView [data-lw-open="${W(201)}"]`).click(); await expect.poll(() => param(page, 'plant')).toBe(W(201));
    await page.locator('#plantsView [data-lw-back]').click(); await expect.poll(() => param(page, 'plant')).toBeNull();
  });

  test('없는 번호 주소: 식물·옷·목표·경조사 모두 노트와 같은 말로 알리고 목록만 보인다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const plants = plantsServer(page); await listen(page);
    await openHome(page, { menuLayout: null, query: `?view=plants&plant=${GONE}`, beforeLoad: plants.install });
    await lost(page, '식물을'); await expect(page.locator('#plantsView [data-lw-card]')).toHaveCount(3); await expect(page.locator('#plantsView [data-lw-detail]')).toBeHidden(); expect(await param(page, 'plant')).toBeNull();
    const more = async run => { const p = await page.context().newPage(); await p.setViewportSize({ width, height }); await listen(p); await run(p); await p.close(); };
    await more(async p => {
      const srv = wardrobeServer(p); await openHome(p, { menuLayout: null, query: `?view=wardrobe&cloth=${GONE}`, beforeLoad: srv.install });
      await lost(p, '옷을'); await expect(p.locator('#wardrobeView [data-lw-detail]')).toBeHidden(); expect(await param(p, 'cloth')).not.toBe(GONE);
    });
    await more(async p => {
      const srv = goalServer(p); await openHome(p, { menuLayout: null, query: `?view=goals&goal=${GONE}`, now: GOAL_NOW, features: GOAL_FEATURES, beforeLoad: srv.install });
      await lost(p, '목표를'); expect(await param(p, 'goal')).toBeNull();
    });
    await more(async p => {
      await openOccasions(p, { width, height, ...SEED(), query: `?view=occasions&occ=o:${O(999)}` });
      await lost(p, '경조사를'); await expect(p.locator('#occasionLayer')).toBeHidden(); expect(await param(p, 'occ')).toBeNull();
    });
  });

  test('경조사: 고른 보기·펼친 지난 것·연 건이 새로고침 뒤에도 그대로, 뒤로가기는 한 겹씩', async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width, height, ...SEED(), calendar: false });
    const home = page.locator('#occasionsView .occ-home'), layer = page.locator('#occasionLayer');
    await home.locator('[data-occ="past"]').click(); await expect(home.locator('[data-occ="open"]')).toHaveCount(7);
    await page.reload(); await ready(page);
    await expect(home.locator('[data-occ="open"]')).toHaveCount(7);
    await home.locator('[data-occ="view"][data-v="people"]').click(); expect(await param(page, 'ov')).toBe('people');
    await home.locator('[data-occ="person"]', { hasText: '한가람' }).click();
    await layer.locator('[data-occ="open"]').first().click(); await expect(layer.locator('.occ-layer-title')).toContainText('한가람'); await expect(layer.locator('#occMemo')).toBeVisible();
    await page.reload(); await ready(page);
    await expect(layer.locator('#occMemo')).toBeVisible(); await expect(home.locator('[data-occ="view"][aria-pressed="true"]')).toHaveText('사람');
    await page.goBack(); await expect(layer.locator('#occPName')).toHaveValue('한가람');
    await page.goBack(); await expect(layer).toBeHidden(); expect(await view(page)).toBe('occasions'); expect(await param(page, 'occ')).toBeNull();
    await expect(home.locator('[data-occ="view"][aria-pressed="true"]')).toHaveText('사람');
    expect(srv.writes()).toEqual([]); expect(errors).toEqual([]);
  });

  test('휴식: 펼친 묶음과 지난 날이 새로고침 뒤에도 펼쳐져 있고, 뒤로가기는 한 겹씩', async ({ page }) => {
    const { errors } = await openMind(page, { width, height, pauses: [pause(1)], moods: [{ day: '2026-10-04', words: ['tired'], line: '가짜 한 줄' }] });
    const open = k => page.locator(`#mindView [data-mind-sec="${k}"] .mind-body`), past = page.locator('#mindView [data-mind="past"]');
    await page.locator('#mindView [data-mind="sec"][data-v="pause"]').click(); await expect(open('pause')).toBeVisible();
    await past.click(); await expect(past).toHaveAttribute('aria-expanded', 'true');
    await page.reload(); await ready(page);
    await expect(open('pause')).toBeVisible(); await expect(past).toHaveAttribute('aria-expanded', 'true');
    await page.goBack(); await expect(past).toHaveAttribute('aria-expanded', 'false'); await expect(open('pause')).toBeVisible();
    await page.goBack(); await expect(open('pause')).toHaveCount(0); expect(await view(page)).toBe('mind'); expect(await param(page, 'ms')).toBeNull();
    expect(errors).toEqual([]);
  });

  // 느린 연결: 되살린 상세가 이미 보이는데 시작 마무리(kptu-ui-ready)만 남은 사이에 뒤로가기를 누른다. 라우터가 이 뒤로가기를 버려 상세가 닫히지 않던 것(2026-12-28 식물 시험 간헐 실패의 원인).
  // 마무리 바로 앞에서 받는 파일(version-notice.js)의 답을 붙잡아 그 사이를 확정으로 만든다.
  async function backBeforeReady(page, open, name) {
    const shell = page.locator('#appView'); let go; const held = new Promise(ok => { go = ok; });
    await page.route(u => u.pathname.endsWith('/app/version-notice.js'), async r => { await held; await r.continue(); });
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(v => window.KPTURouter?.current === v, name); // 앱이 다시 떠서 화면이 열릴 때까지
    await expect(open).toBeVisible(); await expect(shell).not.toHaveClass(/kptu-ui-ready/);
    await page.goBack(); await expect(open).toBeHidden();
    go(); await ready(page); await expect(open).toBeHidden(); expect(await view(page)).toBe(name);
  }
  const title = (page, box) => page.locator(`${box} [data-lw-detail] [data-lw-title]`);
  test('시작 마무리 전 뒤로가기: 되살린 식물이 한 번에 닫히고, 목록에서 다시 열린다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = plantsServer(page), plant = page.locator(`#plantsView [data-lw-open="${W(202)}"]`), one = title(page, '#plantsView');
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    await plant.click(); await expect(one).toBeVisible();
    await backBeforeReady(page, one, 'plants'); await expect.poll(() => param(page, 'plant')).toBeNull();
    await plant.click(); await expect(one).toBeVisible();
  });
  test('시작 마무리 전 뒤로가기: 되살린 옷이 한 번에 닫힌다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = wardrobeServer(page), one = title(page, '#wardrobeView');
    await openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: srv.install });
    await page.locator('#wardrobeView [data-lw-open]').first().click(); await expect(one).toBeVisible();
    await backBeforeReady(page, one, 'wardrobe'); await expect.poll(() => param(page, 'cloth')).toBe('all');
  });
  test('시작 마무리 전 뒤로가기: 되살린 목표가 한 번에 닫힌다', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = goalServer(page), one = page.locator('#goalsView [data-lw-detail] .gl-name');
    await openHome(page, { menuLayout: null, query: '?view=goals', now: GOAL_NOW, features: GOAL_FEATURES, beforeLoad: srv.install });
    await page.locator('#goalsView [data-gl-open]').first().click(); await expect(one).toBeVisible();
    await backBeforeReady(page, one, 'goals'); await expect.poll(() => param(page, 'goal')).toBeNull();
  });
  test('시작 마무리 전 뒤로가기: 되살린 경조사 한 건이 한 번에 닫힌다', async ({ page }) => {
    await openOccasions(page, { width, height, ...SEED(), calendar: false }); const layer = page.locator('#occasionLayer');
    await page.locator('#occasionsView .occ-home [data-occ="open"]').first().click(); await expect(layer).toBeVisible();
    await backBeforeReady(page, layer, 'occasions'); await expect.poll(() => param(page, 'occ')).toBeNull();
  });
  test('시작 마무리 전 뒤로가기: 되살린 휴식 묶음이 한 번에 닫힌다', async ({ page }) => {
    await openMind(page, { width, height, pauses: [pause(1)] }); const body = page.locator('#mindView [data-mind-sec="pause"] .mind-body');
    await page.locator('#mindView [data-mind="sec"][data-v="pause"]').click(); await expect(body).toBeVisible();
    await backBeforeReady(page, body, 'mind'); await expect.poll(() => param(page, 'ms')).toBeNull();
  });
});
