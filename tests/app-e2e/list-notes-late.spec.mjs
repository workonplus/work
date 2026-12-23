import { test, expect } from '@playwright/test';
import { start, line, enter, otherDevice, readAhead } from './helpers/list-notes.mjs';
// 나가는 데이터 05(요청 #4954): 받아 둔 목록으로 먼저 그린 노트 화면을 뒤에서 맞출 때, 연 노트·끄는 줄·고치던 칸은 그대로다(app/basket-notes.js redrawLate).

for (const width of [412, 1280]) {
  test(`${width}: 판이 오기 전에 연 노트도 새 글로 열리고, 목록이 맞춰져도 연 노트는 그대로`, async ({ page }) => {
    const t = await start(page, width);
    await readAhead(page, t); otherDevice(t);
    const release = t.hold(); await t.go('note'); await enter(page); await line(page, 3).click();
    const text = page.locator('#basketView [data-basket-read-text]'); await expect(text).toContainText('바뀐말'); release(); await t.settled();
    await expect(text).toContainText('바뀐말'); await page.goBack(); await expect(line(page, 900)).toBeVisible();
    await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); expect(t.errors).toEqual([]);
  });

  test(`${width}: 줄을 끄는 중이거나 노트를 고치는 중에는 답이 와도 다시 그리지 않고, 끝난 뒤 맞춰진다`, async ({ page }) => {
    const t = await start(page, width);
    await readAhead(page, t); otherDevice(t);
    const release = t.hold(); await t.go('note'); await enter(page);
    const drag = on => page.evaluate(on => document.querySelector('#basketView [data-note-list]').parentElement.classList.toggle('re-active', on), on); // 공용 끌기 부품이 끄는 동안 붙이는 표시
    await drag(true); release(); await t.settled(); await expect(line(page, 2)).toContainText('가상 노트 3'); await expect(line(page, 4)).toBeVisible();
    await line(page, 0).click(); await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', {name: '수정', exact: true}).click(); const title = page.locator('#basketView [data-note-title-input]'); await title.fill('고치던 제목'); await drag(false); await page.waitForTimeout(900);
    await expect(title).toHaveValue('고치던 제목');
    await title.fill('가상 노트 1'); await page.goBack(); await expect(title).toBeHidden(); await page.goBack(); await expect(line(page, 900)).toBeVisible(); await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); expect(t.errors).toEqual([]);
  });
}
