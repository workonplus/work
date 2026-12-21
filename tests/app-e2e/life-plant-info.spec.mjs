import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer } from './helpers/plants-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';

// 식물 정보 카드(요청 4910번, 설계 docs/design/plant-info.md, 확정 시안 docs/design/approved/plant-info.html).
// 이름 아래 카드 6줄 + 자세히 + 이야기 2줄 [더 보기]/[접기] · 정보가 빈 식물을 열면 저절로 한 번 채움 · 빈 식물 차례 채우기 · 줄 수정은 서버 저장, 다시 채우기에서 덮지 않음 · AI 글은 글자로만. 가짜 서버·가짜 식물.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const INFO = { sci: 'Olea europaea', family: '물푸레나무과', origin: '지중해 연안', life: '늘푸른 큰키나무', size: '화분 1–2m', winter: '베란다', tmin: -5, tmax: 38, year: '꽃 5–6월 연노랑', grow: '꺾꽂이 · 접붙이기', story: '가상 이야기 첫째 문장이에요. 둘째 문장이에요. 셋째 문장이에요. 넷째 문장이에요. <img src=x onerror="window.__pwned=1"> 다섯째예요.' };
const view = page => page.locator('#plantsView');
const card = page => view(page).locator('[data-lp-info] .lp-info-card');
const row = (page, key) => card(page).locator(`[data-pi-row="${key}"]`);
const metaPatches = s => s.writes.filter(w => w.m === 'PATCH' && w.body?.metadata?.plant);

async function open(page, width, height, server = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible();
  return { ...srv, errors };
}
const openPlant = async (page, n) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(view(page).locator('[data-lw-detail] [data-lw-title]')).toBeVisible(); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('빈 식물을 열면 이름으로 한 번 채워 카드에 보이고, 글은 글자로만 · 이야기 더 보기/접기', async ({ page }) => {
    const { errors, s, t } = await open(page, width, height, { plantInfo: { '가상 몬스테라': INFO } });
    await openPlant(page, 201);
    await expect(row(page, 'name')).toContainText('Olea europaea · 물푸레나무과');
    await expect(row(page, 'name').locator('i')).toHaveText('Olea europaea');
    await expect(row(page, 'winter')).toContainText('서울 베란다 (−5℃ ~ 38℃)');
    await expect(row(page, 'origin')).toContainText('지중해 연안 · 늘푸른 큰키나무');
    await expect(card(page).locator('.lp-info-links a')).toHaveText(['위키백과', 'Wikipedia', '국가생물종지식정보']);
    await expect(card(page).locator('.lp-info-ai')).toHaveText('AI');
    await expect(card(page).locator('[data-pi-refill]')).toHaveText('다시 채우기');
    expect(await card(page).locator('img').count()).toBe(0); expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    const more = card(page).locator('[data-pi-more]'); await expect(more).toHaveText('더 보기'); await more.click(); await expect(more).toHaveText('접기'); await more.click(); await expect(more).toHaveText('더 보기');
    await expect.poll(() => metaPatches(s).filter(w => w.id === U(201)).length).toBe(1);
    expect(metaPatches(s)[0].body.metadata).toMatchObject({ plant: { sci: 'Olea europaea', q: '가상 몬스테라', mine: [] } });
    expect(t.asks.filter(a => a.name === '가상 몬스테라').length).toBe(1);
    // 6줄 + 자세히 + 이야기 + 맨 아래 한 줄 — 화면을 덮지 않는 작은 카드(폰에서도 높이 300px 안)
    expect((await card(page).boundingBox()).height).toBeLessThan(300);
    expect(errors).toEqual([]);
  });

  test('줄 수정은 서버에 저장되고 [다시 채우기]가 덮지 않는다 · Esc는 취소', async ({ page }) => {
    const { errors, s } = await open(page, width, height, { plantInfo: { '가상 몬스테라': INFO } });
    await openPlant(page, 201); await expect(row(page, 'size')).toContainText('화분 1–2m');
    await row(page, 'size').locator('[data-pi-edit]').click();
    const input = row(page, 'size').locator('[data-pi-f="size"]'); await expect(input).toBeFocused();
    await input.fill('가상 키 80cm'); await input.press('Enter');
    await expect(row(page, 'size')).toContainText('가상 키 80cm');
    await expect.poll(() => metaPatches(s).at(-1)?.body.metadata.plant.mine).toEqual(['size']);
    await row(page, 'year').locator('[data-pi-edit]').click(); await row(page, 'year').locator('input').fill('바뀌면 안 됨'); await row(page, 'year').locator('input').press('Escape');
    await expect(row(page, 'year')).toContainText('꽃 5–6월 연노랑');
    const before = metaPatches(s).length;
    await card(page).locator('[data-pi-refill]').click();
    await expect.poll(() => metaPatches(s).length).toBe(before + 1);
    expect(metaPatches(s).at(-1).body.metadata.plant.size).toBe('가상 키 80cm');
    await expect(row(page, 'size')).toContainText('가상 키 80cm');
    expect(errors).toEqual([]);
  });

  test('서버가 답하지 못하면(배포 전) 조용히 빈 카드 · 쓰기 없음', async ({ page }) => {
    const { errors, s, t } = await open(page, width, height);
    await openPlant(page, 202);
    await expect(row(page, 'size')).toContainText('비어 있음');
    await expect.poll(() => t.asks.length).toBeGreaterThan(0);
    expect(metaPatches(s)).toEqual([]); expect(await page.locator('.kptu-notice-text').count()).toBe(0);
    expect(errors).toEqual([]);
  });
});
