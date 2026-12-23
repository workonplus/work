import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, garden, PL, HOME } from './helpers/plants-server.mjs';
import { note, U, wardrobeServer, closet } from './helpers/wardrobe-server.mjs';

// 생활 두 칸 화면(식물·옷장 공통 틀 .lw): PC에서 목록 칸과 상세 칸이 각자 따로 굴러가고, 페이지 전체는 굴러가지 않는다. 가짜 식물만.
const many = () => Array.from({ length: 40 }, (_, i) => note(U(300 + i), `가상 식물 ${i + 1}`, U(1), { props: { [PL.no]: `P-${i + 1}`, [PL.place]: HOME } }));
const long = (page, id) => page.evaluate(id => { const d = document.querySelector(`#${id} [data-lw-detail]`); const f = document.createElement('div'); f.style.height = '2400px'; f.dataset.fill = '1'; d.appendChild(f); }, id);

test.describe('PC 두 칸: 목록·상세 따로 스크롤', () => {
  test('식물: 한쪽을 굴려도 다른 쪽·페이지는 안 움직임', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const srv = plantsServer(page, { folders: garden(), notes: many(), rows: [] });
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    const v = page.locator('#plantsView');
    await expect(v.locator('[data-lw-card]').first()).toBeVisible();
    await v.locator(`[data-lw-open="${U(300)}"]`).click();
    await expect(v.locator('[data-lw-title]')).toBeVisible();
    await long(page, 'plantsView');
    const m = () => page.evaluate(() => { const l = document.querySelector('#plantsView [data-lw-list]'), d = document.querySelector('#plantsView [data-lw-detail]'); return { l: l.scrollTop, d: d.scrollTop, p: scrollY, lc: l.scrollHeight > l.clientHeight + 5, dc: d.scrollHeight > d.clientHeight + 5, doc: document.documentElement.scrollHeight - innerHeight }; });
    const a = await m(); expect(a.lc).toBe(true); expect(a.dc).toBe(true); expect(a.doc).toBeLessThanOrEqual(1);
    await v.locator('[data-lw-list]').hover(); await page.mouse.wheel(0, 600);
    await expect.poll(async () => (await m()).l).toBeGreaterThan(100);
    let b = await m(); expect(b.d).toBe(0); expect(b.p).toBe(0);
    await v.locator('[data-lw-detail]').hover(); await page.mouse.wheel(0, 500);
    await expect.poll(async () => (await m()).d).toBeGreaterThan(100);
    const c = await m(); expect(c.l).toBe(b.l); expect(c.p).toBe(0);
  });

  test('옷장: 같은 틀이라 같은 동작', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const clothes = Array.from({ length: 60 }, (_, i) => note(U(400 + i), `가상 옷 ${i + 1}`, U(2)));
    const srv = wardrobeServer(page, { folders: closet(), notes: clothes });
    await openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: srv.install });
    const v = page.locator('#wardrobeView');
    await expect(v.locator('[data-lw-card]').first()).toBeVisible();
    await v.locator(`[data-lw-open="${U(400)}"]`).click();
    await expect(v.locator('[data-lw-title]')).toBeVisible();
    await long(page, 'wardrobeView');
    const m = () => page.evaluate(() => { const l = document.querySelector('#wardrobeView [data-lw-list]'), d = document.querySelector('#wardrobeView [data-lw-detail]'); return { l: l.scrollTop, d: d.scrollTop, p: scrollY, lc: l.scrollHeight > l.clientHeight + 5, dc: d.scrollHeight > d.clientHeight + 5, doc: document.documentElement.scrollHeight - innerHeight }; });
    const a = await m(); expect(a.lc).toBe(true); expect(a.dc).toBe(true); expect(a.doc).toBeLessThanOrEqual(1);
    await v.locator('[data-lw-detail]').hover(); await page.mouse.wheel(0, 500);
    await expect.poll(async () => (await m()).d).toBeGreaterThan(100);
    const b = await m(); expect(b.l).toBe(0); expect(b.p).toBe(0);
  });

  test('한 칸(목록만)일 때는 페이지가 굴러가고, 아래쪽 카드를 열면 두 칸이 되며 그 카드가 목록 칸에 보이고, 닫으면 보던 자리', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const srv = plantsServer(page, { folders: garden(), notes: many(), rows: [] });
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    const v = page.locator('#plantsView'), last = v.locator(`[data-lw-card="${U(339)}"]`);
    await expect(v.locator('[data-lw-card]')).toHaveCount(40);
    await v.locator('[data-lw-card]').first().hover(); await page.mouse.wheel(0, 5000);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300); const at = await page.evaluate(() => scrollY);
    await last.locator('[data-lw-open]').click(); await expect(v.locator('[data-lw-title]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
    await expect(last).toBeInViewport({ ratio: 0.9 });
    await v.locator('[data-lw-back]').click(); await expect(v.locator('[data-lw-title]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(at => Math.abs(scrollY - at) < 2, at)).toBe(true);
  });

  test('식물: 한 개를 고르면 상세가 더 넓고 목록은 2열, 경계를 끌면 폭이 바뀜', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const srv = plantsServer(page, { folders: garden(), notes: many(), rows: [] });
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    const v = page.locator('#plantsView');
    await expect(v.locator('[data-lw-card]').first()).toBeVisible();
    await v.locator(`[data-lw-open="${U(300)}"]`).click();
    await expect(v.locator('[data-lw-title]')).toBeVisible();
    const w = () => page.evaluate(() => ({ l: document.querySelector('#plantsView [data-lw-list]').getBoundingClientRect().width, d: document.querySelector('#plantsView [data-lw-detail]').getBoundingClientRect().width, c: getComputedStyle(document.querySelector('#plantsView .lw-grid')).gridTemplateColumns.split(' ').length }));
    const a = await w(); expect(a.d).toBeGreaterThan(a.l * 1.5); expect(a.c).toBe(2);
    const h = v.locator('.split-resize-handle'); await expect(h).toBeVisible();
    const b = await h.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + 200); await page.mouse.down(); await page.mouse.move(b.x + 200, b.y + 200, { steps: 6 }); await page.mouse.up();
    const c = await w(); expect(c.l).toBeGreaterThan(a.l + 100);
  });
});
