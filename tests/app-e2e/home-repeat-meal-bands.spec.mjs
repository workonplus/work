import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// 요청 4886: 식사 달력 날짜 칸 색 구간 — 기준(유지 칼로리, 없으면 열량 목표) 대비 감량(초록 3단계)·유지(무색)·증가(빨강 3단계), 범례 한 줄.
// 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const day = (d, kcal) => E('e' + d, 'm', `2026-10-${d}`, 'meal', { slot: 'day', items: [{ name: '가상 식사', amount: '1인분', kcal, carb_g: 10, protein_g: 5, fat_g: 2 }] });
const ENTRIES = [day('01', 2300), day('02', 1900), day('03', 1700), day('04', 1400), day('05', 2700), day('06', 3300)];
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
async function boot(page, width, height, fields) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: [T('m', '식사', { shape: 'meal', cadence: 'log', fields })], entries: ENTRIES });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await line(page).locator('[data-repeat-open]').click();
  await expect(sheetBox(page)).toHaveCount(1);
  await page.waitForTimeout(250);
  const item = await gotoRepeatDetail(sheetBox(page), 'm');
  return { ...srv, errors, item };
}
const cellOf = (item, d) => item.locator(`[data-repeat-day="2026-10-${d}"]`);
// 칸 배경 밝기(0~1)와 글자 대비.
const paint = loc => loc.evaluate(el => {
  const rgb = s => { const n = (s.match(/[\d.]+/g) || []).slice(0, 4).map(Number); return s.startsWith('color(') ? n.map((v, i) => (i < 3 ? v * 255 : v)) : n; }; // color-mix는 color(srgb 0~1)로 나온다
  const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const bg = rgb(getComputedStyle(el).backgroundColor), fg = rgb(getComputedStyle(el.querySelector('b')).color), fg2 = rgb(getComputedStyle(el.querySelector('span')).color);
  const solid = bg.length === 4 && bg[3] === 0 ? null : bg;
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  return { cls: el.className, solid: !!solid, lum: solid ? lum(solid) : null, red: solid ? solid[0] - solid[1] : 0, contrast: solid ? Math.min(ratio(fg, solid), ratio(fg2, solid)) : 99 };
});

for (const [width, height, scheme] of [[412, 915, 'light'], [1280, 900, 'light'], [412, 915, 'dark']]) {
  test(`${width} ${scheme}: 유지 칼로리 기준 — 감량 초록 3단계·유지 무색·증가 빨강 3단계, 범례 한 줄, 글자 대비 4.5 이상`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const { item, errors } = await boot(page, width, height, { goal: { kcal: 1850, maintain_kcal: 2300 } });
    const cls = async d => (await cellOf(item, d).getAttribute('class')).match(/hv-mb-(\w+)/)?.[1] ?? 'none';
    expect([await cls('01'), await cls('02'), await cls('03'), await cls('04'), await cls('05'), await cls('06')]).toEqual(['keep', 'down1', 'down2', 'down3', 'up1', 'up3']);
    const p = {}; for (const d of ['01', '02', '03', '04', '05', '06']) p[d] = await paint(cellOf(item, d));
    // 유지는 칠하지 않음 = 기록 없는 칸과 같은 바탕(앱 기본 칸 색)
    expect(p['01'].cls).not.toContain('hv-on');
    const base = await page.evaluate(() => { const e = document.createElement('i'); e.style.background = 'var(--kptu-surface-subtle)'; document.body.append(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; });
    expect(await cellOf(item, '01').evaluate(el => getComputedStyle(el).backgroundColor)).toBe(base);
    const k = scheme === 'dark' ? -1 : 1; // 진하게 = 밝은 모양에서는 어둡게, 어두운 모양에서는 밝게(바탕에서 멀어짐)
    expect(k * (p['02'].lum - p['03'].lum)).toBeGreaterThan(0); expect(k * (p['03'].lum - p['04'].lum)).toBeGreaterThan(0); // 많이 줄일수록 진하게
    expect(k * (p['05'].lum - p['06'].lum)).toBeGreaterThan(0); // 많이 늘수록 진하게
    expect(p['02'].red).toBeLessThan(0); expect(p['05'].red).toBeGreaterThan(0); // 초록·빨강 쪽
    for (const d of ['02', '03', '04', '05', '06']) expect(p[d].contrast).toBeGreaterThanOrEqual(4.5);
    const lg = item.locator('[data-hv-meal-legend]');
    await expect(lg).toHaveCount(1); await expect(lg).toHaveText(/^\s*감량\s*유지\s*증가\s*$/);
    const rows = await lg.locator('.hv-mlg-c').evaluateAll(a => new Set(a.map(e => Math.round(e.getBoundingClientRect().top))).size);
    expect(rows).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1)).toBe(true);
    expect(errors).toEqual([]);
    if (scheme === 'light') await page.screenshot({ path: `/tmp/meal4886/${width}-detail.png` });
  });
}

test('유지 칼로리가 없으면 열량 목표가 기준, 목표도 없으면 옛 모양(구간 없음·범례 없음)', async ({ page }) => {
  let b = await boot(page, 412, 915, { goal: { kcal: 2300 } });
  const cls = async d => (await cellOf(b.item, d).getAttribute('class')).match(/hv-mb-(\w+)/)?.[1] ?? 'none';
  expect([await cls('01'), await cls('02'), await cls('06')]).toEqual(['keep', 'down1', 'up3']);
  await expect(b.item.locator('[data-hv-meal-legend]')).toHaveCount(1);
});
test('목표가 하나도 없으면 옛 모양 그대로(같은 연주황·범례 없음)', async ({ page }) => {
  const b = await boot(page, 412, 915, {});
  for (const d of ['01', '02', '06']) { const c = await cellOf(b.item, d).getAttribute('class'); expect(c).toContain('hv-on'); expect(c).not.toContain('hv-mb'); }
  await expect(b.item.locator('[data-hv-meal-legend]')).toHaveCount(0);
});
test('설정에서 유지 칼로리를 넣고 저장하면 서버 목표에 담기고 달력 색이 바뀐다', async ({ page }) => {
  const b = await boot(page, 412, 915, { goal: { kcal: 1850 } });
  await b.item.locator('[data-repeat-edit]').click();
  const box = page.locator('[data-repeat-edit-box="m"]');
  await box.locator('[data-hv-f="maint"]').fill('2300');
  await box.locator('[data-hv-ed-save]').click();
  await expect.poll(() => b.state.tracks.find(t => t.id === 'm').fields.goal).toEqual({ kcal: 1850, maintain_kcal: 2300 });
  await expect(box).toHaveCount(0);
  const item = page.locator('[data-repeat-item="m"]'); // 저장 뒤 화면은 세부 또는 목록(둘 다 받음)
  await expect(item.or(sheetBox(page).locator('[data-repeat-card="m"]')).first()).toBeVisible();
  if (!(await item.count())) await sheetBox(page).locator('[data-repeat-card="m"]').click();
  await expect(cellOf(item, '02')).toHaveClass(/hv-mb-down1/);
});
