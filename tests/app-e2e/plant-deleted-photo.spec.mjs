import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, garden, row, PL, HOME, TODAY } from './helpers/plants-server.mjs';
import { note, U } from './helpers/wardrobe-server.mjs';

// 식물 사진 모음: 기록에서 뺀·휴지통 간 기록의 사진은 첨부(연결)에 남아 있어도 [대표 사진] 판·기록 판의 '이 식물 사진'에 안 보인다(파일·연결은 그대로). 가짜 서버·가짜 식물만.
const att = id => ({ drive_file_id: id, file_name: `${id}.png`, mime_type: 'image/png', size: 70 });
const plant = () => [note(U(201), '가상 몬스테라', U(1), { props: { [PL.no]: 'P-001', [PL.place]: HOME, [PL.start]: '2026-07-01' }, attachments: ['f1', 'f2', 'f3', 'f4', 'f5'].map(att) })];
// f1 = 대표 사진(기록에는 없음), f2·f3 = 9/20 기록, f4 = 10/03 기록, f5 = 기록에서 이미 뺀 사진(첨부에만 남음)
const rowsOf = () => [row(1, U(201), '2026-10-03', { photo_files: ['f4'] }), row(2, U(201), '2026-09-20', { photo_files: ['f2', 'f3'] })];
const detail = page => page.locator('#plantsView [data-lw-detail]'), sheet = page => page.locator('#lifeCoverSheet');
const picks = page => sheet(page).locator('[data-lc-pick]').evaluateAll(l => l.map(b => b.dataset.lcPick));

for (const [label, width, height, touch] of [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]]) test.describe(label, () => {
  test.use({ hasTouch: touch });
  async function open(page) {
    await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = plantsServer(page, { folders: garden(), notes: plant(), rows: rowsOf() });
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    await page.locator(`#plantsView [data-lw-open="${U(201)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible();
    await expect(detail(page).locator('[data-lp-day]').first()).toBeVisible();
    return { ...srv, errors };
  }

  test('대표 사진 판: 살아 있는 기록의 사진 + 대표 사진만, 기록을 휴지통으로 보내면 그 사진은 빠지고 첨부는 그대로', async ({ page }) => {
    const { errors, t, row: noteRow } = await open(page);
    await detail(page).locator('[data-lw-photo-set]').click();
    await expect.poll(() => picks(page)).toEqual(['f4', 'f2', 'f3', 'f1']);
    await expect(sheet(page).locator('[data-lc-pick="f5"]')).toHaveCount(0);
    await page.keyboard.press('Escape'); await expect(sheet(page)).toHaveCount(0);
    await detail(page).locator('[data-lp-day="2026-10-03"] [data-lp-more]').click(); await page.getByText('삭제', { exact: true }).filter({ visible: true }).first().click();
    await expect(detail(page).locator('[data-lp-day="2026-10-03"]')).toHaveCount(0);
    await detail(page).locator('[data-lw-photo-set]').click();
    await expect.poll(() => picks(page)).toEqual(['f2', 'f3', 'f1']);
    expect(noteRow(U(201)).attachments.map(a => a.drive_file_id)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5']);
    expect(errors).toEqual([]);
  });

  test('기록 수정에서 사진을 빼고 저장하면 대표 사진 판에서 빠진다', async ({ page }) => {
    const { errors, row: noteRow } = await open(page);
    await detail(page).locator('[data-lp-day="2026-09-20"] [data-lp-more]').click(); await page.getByText('수정', { exact: true }).filter({ visible: true }).first().click();
    const rec = page.locator('#lifeRecSheet'); await expect(rec.locator('[data-lr-piece="photo"]')).toHaveCount(2);
    await expect(rec.locator('[data-lr-pick]')).toHaveCount(4); // 이 식물 사진: f1~f4 (f5 없음)
    await expect(rec.locator('[data-lr-pick="f5"]')).toHaveCount(0);
    await rec.locator('[data-lr-x]').first().click(); await rec.locator('[data-lr-save]').click(); await expect(rec).toHaveCount(0);
    await detail(page).locator('[data-lw-photo-set]').click();
    await expect.poll(() => picks(page)).toEqual(['f4', 'f3', 'f1']);
    expect(noteRow(U(201)).attachments).toHaveLength(5); expect(errors).toEqual([]);
  });
});
