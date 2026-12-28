import { test, expect } from '@playwright/test';
import { start, id, F, otherDevice } from './helpers/list-notes.mjs';
import { noAhead } from './helpers/no-ahead.mjs';
// 고르기 창 하나의 읽기를 센다: 쉬는 틈의 미리 열기(노트 화면이 읽는 글)는 끈다(미리 열기는 speed-switch.spec.mjs).
test.beforeEach(({ page }) => noAhead(page));
// 나가는 데이터 05(요청 #4954): 노트 고르기 창(app/note-pick.js)도 그 한 벌을 쓴다.

for (const width of [412, 1280]) {
  test(`${width}: 노트 고르기 창: 다시 열면 바로 보이고, 펼친 폴더·찾는 말·초점을 지킨 채 맞춰지며, 고른 노트의 마지막 두 줄은 새 글`, async ({ page }) => {
    const t = await start(page, width);
    await page.evaluate(() => { void import('/app/note-pick.js').then(({createNoteTarget}) => {
      const box = document.createElement('div'); box.id = 'pickHost'; box.style.cssText = 'position:fixed;left:20px;top:80px;z-index:50;background:#fff'; const target = createNoteTarget({rt: window.KPTURuntime});
      box.append(target.button, target.info, target.tail); document.body.append(box); }); });
    const pick = page.locator('[data-note-pick]'), at = n => pick.locator(`.nbb-pick-list [data-np-note="${id('b', n)}"]`), button = page.locator('#pickHost [data-edw-target]');
    await button.click(); await expect(at(2).first()).toBeVisible(); await t.settled(); expect(t.whole()).toBe(2); expect(t.log.filter(p => /app_notes\?/.test(p) && /raw_text/.test(p))).toEqual([]);
    await page.keyboard.press('Escape'); await expect(pick).toHaveCount(0); await t.stale(); otherDevice(t);
    const release = t.hold(); await button.click(); await expect(at(2).first()).toContainText('가상 노트 3'); await pick.locator(`[data-np-folder="${F}"]`).click(); await at(20).first().focus();
    release(); await expect(at(900).first()).toBeVisible(); await expect(at(2).first()).toContainText('다른 기기에서 고친 이름'); await expect(at(4)).toHaveCount(0); await expect(at(20).first()).toBeFocused();
    const find = pick.locator('[data-np-find]'); await find.fill('마지막 줄 21'); await expect(at(20)).toHaveCount(1); await expect(pick.locator('[data-np-note]')).toHaveCount(1); // 글 속에만 있는 말
    await find.fill('없는 말'); await expect(pick).toContainText('맞는 노트 없음'); await find.fill('가상 노트 4'); await at(3).first().click();
    await expect(page.locator('#pickHost [data-edw-target-tail] > div')).toHaveText(['… 바뀐말 줄', '마지막 줄 4']); expect(t.whole()).toBe(2); expect(t.errors).toEqual([]);
  });
}
