// CAMPOS(요청 4407, 2026-12-14 사용자 결정 "가" + 사진 단추·[추가]도 같은 모양 "ㅇ"): 공용 입력 줄(app/input-line.mjs) 한 곳.
// 지키는 것(폰 412·폴드 884·PC 1280): ① 홈 '오늘 한 일'과 [할 일] 빠른 입력이 같은 부품(.ds-iline)이다 ② 칸 안 오른쪽 아래 아이콘(테두리 없음, 누르는 범위 44px)
// ③ 칸 아래 줄 왼쪽 안내·오른쪽 글자 단추([저장]·[추가], 테두리·바탕 없음) ④ 글이 비면 단추는 흐리고 글이 있으면 보통 ⑤ 긴 글이 아이콘 뒤로 가지 않게 칸 안 오른쪽 여백.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

test.use({ hasTouch: true });
const WIDTHS = [412, 884, 1280];

async function expectShape(line, { iconSel, saveSel, label }) {
  const box = line.locator('.ds-iline-box'), icon = line.locator(iconSel), save = line.locator(saveSel);
  await expect(icon, label + ' 아이콘은 칸 안').toHaveCount(1);
  await expect(box.locator(iconSel), label + ' 아이콘은 칸 안').toHaveCount(1);
  await expect(line.locator('.ds-iline-meta').locator(saveSel), label + ' 단추는 칸 아래 줄').toHaveCount(1);
  for (const [name, el] of [['아이콘', icon], ['글자 단추', save]]) {
    // 아이콘(공용 ⑥ icon-btn)은 투명 선, 글자 단추(공용 ③ row-act)는 선 없음.
    if (name === '아이콘') await expect(el, `${label} ${name} 테두리 안 보임`).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    else await expect(el, `${label} ${name} 테두리 없음`).toHaveCSS('border-top-width', '0px');
    await expect(el, `${label} ${name} 바탕 없음`).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await el.evaluate(e => parseFloat(getComputedStyle(e, '::after').height)), `${label} ${name} 누르는 범위`).toBeGreaterThanOrEqual(44);
    expect((await el.boundingBox()).height, `${label} ${name} 보이는 높이`).toBe(32);
  }
  const input = box.locator('textarea'), ib = await input.boundingBox(), cb = await icon.boundingBox(), sb = await save.boundingBox();
  expect(cb.x + cb.width, label + ' 아이콘 오른쪽 안').toBeLessThanOrEqual(ib.x + ib.width + 0.5);
  expect(cb.y + cb.height, label + ' 아이콘 아래 안').toBeLessThanOrEqual(ib.y + ib.height + 0.5);
  expect(ib.y + ib.height - (cb.y + cb.height), label + ' 아이콘은 칸 아래 끝').toBeLessThanOrEqual(8);
  expect(sb.y, label + ' 단추는 칸 아래').toBeGreaterThanOrEqual(ib.y + ib.height - 0.5);
  expect(sb.x + sb.width, label + ' 단추 오른쪽 끝').toBeGreaterThan(ib.x + ib.width - 16);
  // 긴 글이 아이콘 뒤로 가지 않게: 칸 오른쪽 안쪽 여백이 아이콘 폭 이상.
  const pad = await input.evaluate(el => parseFloat(getComputedStyle(el).paddingRight));
  expect(pad, label + ' 칸 오른쪽 안쪽 여백').toBeGreaterThanOrEqual(cb.width);
}

for (const width of WIDTHS) test(`공용 입력 줄: 홈 오늘 한 일 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const line = page.locator('#homeView [data-journal-line]');
  await expect(line.locator('.ds-iline')).toHaveCount(1);
  const input = line.locator('#journalLineInput'), save = line.locator('[data-journal-save]');
  await expect(input).toBeVisible();
  await input.fill('');
  await expect(save, '빈 글: 흐림').toHaveAttribute('data-empty', '');
  await expect(save).toHaveCSS('opacity', '0.5');
  await input.fill('오늘 한 일');
  await expect(save, '글이 있으면 보통').not.toHaveAttribute('data-empty', '');
  await expect(save).toHaveCSS('opacity', '1');
  await input.fill('   ');
  await expect(save, '공백만 있어도 빈 글').toHaveAttribute('data-empty', '');
  await input.fill('');
  await expectShape(line, { iconSel: '[data-journal-add-photo]', saveSel: '[data-journal-save]', label: `홈 ${width}` });
  await expect(line.locator('[data-journal-count]')).toHaveText(/\/300자/);
  expect(errors).toEqual([]);
});

for (const width of WIDTHS) test(`공용 입력 줄: [할 일] 빠른 입력 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await page.evaluate(() => window.KPTURouter.go('tasks'));
  const line = page.locator('#tasksView .home-quick[data-home-quick] .ds-iline');
  await expect(line).toHaveCount(1);
  const input = line.locator('[data-quick-input]');
  await expect(input).toBeVisible();
  // QUICK-한줄(2026-12-21): [할 일] 빠른 입력은 칸 한 줄뿐 — [추가] 단추·칸 아래 줄이 없고 엔터가 저장이다. 칸 안 오른쪽 아래 도구(⤢)는 그대로.
  await expect(line.locator('[data-quick-save], .ds-iline-meta')).toHaveCount(0);
  const icon = line.locator('[data-quick-detail]'), ib = await input.boundingBox(), cb = await icon.boundingBox();
  await expect(line.locator('.ds-iline-box').locator('[data-quick-detail]')).toHaveCount(1);
  await expect(icon).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  expect(cb.x + cb.width).toBeLessThanOrEqual(ib.x + ib.width + 0.5);
  expect(cb.y + cb.height).toBeLessThanOrEqual(ib.y + ib.height + 0.5);
  expect(await icon.evaluate(e => parseFloat(getComputedStyle(e, '::after').height))).toBeGreaterThanOrEqual(44);
  expect(errors).toEqual([]);
});
