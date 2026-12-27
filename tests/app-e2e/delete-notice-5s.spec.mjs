import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// 요청 #4825(2026-12-20 사용자 결정, standard-interactions R2): 삭제 뒤 [되돌리기] 알림만 5초, 그 밖의 알림은 2초.
// 실제 앱 화면·실제 공용 부품(small-notice.js notify, basket-record-delete.js offerUndoNotice). 시계는 시험이 민다(기다리지 않음).
// 화면별로 이 부품에 삭제 뜻(deleted)을 주는지는 tests/delete-notice-5s.test.mjs 표가 본다. 글은 가짜.
const small = page => page.locator('#kptuNotice:not([hidden])');
const undoBox = page => page.locator('.kptu-undo-notice');
async function ready(page, width) {
  await page.setViewportSize({ width, height: 800 });
  await openHome(page);
  await page.evaluate(async () => { window.__n = await import('/app/small-notice.js'); window.__d = await import('/app/basket-record-delete.js'); window.__undone = []; });
  await page.clock.install({ time: new Date('2026-10-06T01:00:00Z') });
  await page.clock.pauseAt(new Date('2026-10-06T01:01:00Z')); // install만 하면 진짜 시간도 함께 흘러 바쁜 러너에서 5초를 먼저 넘긴다
}
const say = (page, text, opts = {}) => page.evaluate(([t, o]) => { window.__n.notify(t, { ...o, undo: o.undo === false ? null : () => { window.__undone.push(t); } }); }, [text, opts]);
const offer = (page, text, opts = {}) => page.evaluate(([t, o]) => { window.__d.offerUndoNotice({ ...o, text: t, onUndo: async () => { window.__undone.push(t); return { status: 'restored', message: '되돌렸어요.' }; } }); }, [text, opts]);

for (const width of [1280, 412]) {
  test(`R2 ${width}px: 삭제 알림 5초 · 이동·저장 알림 2초`, async ({ page }) => {
    await ready(page, width);
    for (const [show, box] of [[say, small], [offer, undoBox]]) {
      await show(page, '가상 항목을 삭제했어요', { deleted: true });
      await page.clock.runFor(4800); await expect(box(page)).toBeVisible();
      await page.clock.runFor(300); await expect(box(page)).toHaveCount(0);
      await show(page, '가상 항목을 옮겼어요');
      await page.clock.runFor(1800); await expect(box(page)).toBeVisible();
      await page.clock.runFor(300); await expect(box(page)).toHaveCount(0);
    }
    await say(page, '저장했어요', { undo: false });
    await page.clock.runFor(1800); await expect(small(page)).toBeVisible();
    await page.clock.runFor(300); await expect(small(page)).toHaveCount(0);
  });

  test(`R2 ${width}px: 삭제 알림도 올려 두면 멈추고, 떠나면 5초를 다시 잰다`, async ({ page }) => {
    await ready(page, width);
    for (const [show, box] of [[say, small], [offer, undoBox]]) {
      await show(page, '가상 항목을 삭제했어요', { deleted: true });
      const button = box(page).getByRole('button', { name: '되돌리기' });
      await button.focus();
      await page.clock.runFor(20000); await expect(box(page)).toBeVisible();
      await button.evaluate(b => b.blur());
      await page.clock.runFor(4800); await expect(box(page)).toBeVisible();
      await page.clock.runFor(300); await expect(box(page)).toHaveCount(0);
    }
  });
}

test('R2 1280px: 마우스를 [되돌리기]에 올려 둔 동안 멈춘다', async ({ page }) => {
  await ready(page, 1280);
  await say(page, '가상 항목을 삭제했어요', { deleted: true });
  await small(page).getByRole('button', { name: '되돌리기' }).hover();
  await page.mouse.move(...await small(page).getByRole('button', { name: '되돌리기' }).boundingBox().then(b => [b.x + b.width / 2 + 2, b.y + b.height / 2]));
  await page.clock.runFor(20000); await expect(small(page)).toBeVisible();
  await page.mouse.move(5, 700);
  await page.clock.runFor(5100); await expect(small(page)).toHaveCount(0);
});

test('R2: 잇달아 지우거나 다른 알림이 와도 — 휴지통 알림은 남고, 앞에 지운 것은 Ctrl+Z로 되돌린다', async ({ page }) => {
  await ready(page, 1280);
  // 휴지통 알림(offerUndoNotice)이 떠 있는 중 다른 작은 알림: 한 줄 아래에 따로 뜨고 [되돌리기]는 5초를 채운다.
  await offer(page, '가상 가 삭제', { deleted: true });
  await say(page, '저장했어요', { undo: false });
  await page.clock.runFor(4500);
  await expect(small(page)).toHaveCount(0); await expect(undoBox(page).getByRole('button', { name: '되돌리기' })).toBeVisible();
  // 잇달아 지움: 알림은 마지막 것 하나, 5초를 새로 잰다. 둘 다 되돌리기 기록에 있다.
  await offer(page, '가상 나 삭제', { deleted: true });
  await expect(undoBox(page)).toHaveCount(1); await expect(undoBox(page)).toContainText('가상 나 삭제');
  await page.clock.runFor(4800); await expect(undoBox(page)).toBeVisible();
  expect(await page.evaluate(() => window.__n.undoLabels())).toEqual(['가상 가 삭제', '가상 나 삭제']);
  await page.evaluate(async () => { document.activeElement?.blur?.(); });
  await page.keyboard.press('Control+z'); await expect.poll(() => page.evaluate(() => window.__undone)).toEqual(['가상 나 삭제']);
  await page.keyboard.press('Control+z'); await expect.poll(() => page.evaluate(() => window.__undone)).toEqual(['가상 나 삭제', '가상 가 삭제']);
});

test('R2: 되돌린 삭제를 다시 실행해도 그 삭제 알림은 5초', async ({ page }) => {
  await ready(page, 1280);
  await page.evaluate(() => { window.__n.notify('가상 칸 삭제', { deleted: true, label: '가상 칸 삭제', undo: async () => true, redo: async () => true }); document.activeElement?.blur?.(); });
  await page.keyboard.press('Control+z'); await expect(small(page)).toContainText('되돌렸어요');
  await page.keyboard.press('Control+y'); await expect(small(page)).toContainText('다시 했어요');
  await page.clock.runFor(4800); await expect(small(page)).toBeVisible();
  await page.clock.runFor(300); await expect(small(page)).toHaveCount(0);
});
