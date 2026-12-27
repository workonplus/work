// 돌아보기 확정(요청 4878, 기준 docs/design/approved/review-keep.md): 확정 → 보는 모드 → 수정 모드 → 끝내기 → 모음 표지, 확정 취소, 다시 만들기 묻기, 쓰던 글 지키기.
import {test, expect} from '@playwright/test';
import {openKeep} from './helpers/review-keep-server.mjs';

const view = page => page.locator('#reviewView');
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
const mag = page => view(page).locator('.rk-mag:not([aria-busy])');
const fix = page => view(page).locator('.rr-nav [data-rr-fix]:not(.rk-lost)');
const done = page => view(page).locator('[data-rr-done]');
const at = (page, key) => view(page).locator(`[data-rr-edit="${key}"]`);
const keptOf = note => note.metadata.review_kept;
const WEEK = '?view=review&rp=week.2026-12-06';
async function type(page, key, text) { await at(page, key).click(); await at(page, key).locator('textarea').fill(text); }

for (const [label, size] of [['폰 412', {width:412, height:900}], ['PC 1280', {width:1280, height:900}]]) {
  test.describe(label, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});

    test('[확정] → 보는 모드 → [수정] → 글 수정 → [수정 끝내기] → 모음 표지에 반영, 확정한 때는 그대로', async ({page}) => {
      const {seen, of} = await openKeep(page, {query:WEEK}); await ready(page);
      await view(page).locator('[data-rr-keep]').click();
      await expect(mag(page)).toBeVisible(); await expect(view(page).locator('[data-rr-made]')).toHaveText('확정함 · 12/19');
      await expect(view(page).locator('.rr-foot [data-rr-fix]')).toBeFocused();
      await expect.poll(() => keptOf(of('week', '2026-12-06'))?.head).toBe('첫눈 오는 날, 이름을 적었다');
      const time = keptOf(of('week', '2026-12-06')).at;
      // 보는 모드: 표지가 첫 화면이고 고치는 것이 하나도 없다
      await expect(mag(page).locator('h1')).toHaveText('첫눈 오는 날, 이름을 적었다'); await expect(mag(page)).toContainText('12월 둘째 주');
      await expect(view(page).locator('[data-rr-edit],[data-rr-menu],[data-rr-pick],[data-rr-again],[data-rr-asks],.rr-tag,[data-rr-put]')).toHaveCount(0);
      await view(page).locator('[data-rr-day="2026-12-07"]').click(); await expect(view(page).locator('[data-rr-day-panel]')).toContainText('1번째 날 이야기다.');
      await expect(view(page).locator('[data-rr-edit],[data-rr-rep]')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await fix(page).click(); await expect(done(page)).toBeFocused();
      await type(page, 'title', '손으로 바꾼 제목'); await type(page, 'h:t0', '바꾼 첫 기사');
      await done(page).click();
      await expect(mag(page).locator('h1')).toHaveText('손으로 바꾼 제목'); await expect(fix(page)).toBeFocused();
      await expect.poll(() => keptOf(of('week', '2026-12-06'))).toMatchObject({at:time, head:'손으로 바꾼 제목', themes:['바꾼 첫 기사', '둘째 기사', '셋째 기사']});
      await view(page).locator('[data-rr-unit="list"]').click();
      const tile = view(page).locator('[data-rk-open="week.2026-12-06"]');
      await expect(tile).toContainText('손으로 바꾼 제목'); await expect(tile).toContainText('바꾼 첫 기사');
      expect(seen.errors).toEqual([]);
    });

    test('끝나지 않은 주에는 [확정]이 없다. 새로고침해도 보는 모드·수정 모드 그대로', async ({page}) => {
      const {seen} = await openKeep(page, {query:'?view=review&rp=week.2026-12-13'}); await ready(page);
      await expect(view(page).locator('[data-rr-keep],[data-rr-fix]')).toHaveCount(0);
      await view(page).locator('[data-rr-go="-1"]').click(); await expect(view(page).locator('[data-rr-keep]')).toBeVisible({timeout:20000});
      await view(page).locator('[data-rr-go="-1"]').click(); await expect(mag(page)).toBeVisible({timeout:20000}); // 확정한 주
      await page.reload(); await expect(mag(page)).toBeVisible({timeout:20000});
      await fix(page).click(); await page.reload(); await expect(done(page)).toBeVisible({timeout:20000});
      await page.goBack(); await expect(mag(page)).toBeVisible(); await expect(view(page).locator('[data-rr-name]')).toHaveText('12월 1주');
      expect(seen.errors).toEqual([]);
    });
  });
}

test('확정 취소는 수정 모드 ⋯ 안: 전처럼 고치는 화면이 되고, [되돌리기]는 처음 확정한 때로', async ({page}) => {
  const {seen, of} = await openKeep(page, {query:'?view=review&rp=week.2026-11-29'}); await ready(page);
  await fix(page).click(); await view(page).locator('[data-rk-menu]').click();
  await page.locator('#rowMenu [data-row-item="unkeep"]').click();
  await expect(view(page).locator('[data-rr-keep]')).toBeVisible(); await expect(view(page).locator('[data-rr-unit="week"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => keptOf(of('week', '2026-11-29'))).toBe(undefined);
  await page.locator('.kptu-notice-undo').click();
  await expect(mag(page)).toBeVisible(); await expect.poll(() => keptOf(of('week', '2026-11-29'))?.at).toBe('2026-12-07T01:00:00.000Z');
  expect(seen.errors).toEqual([]);
});

test('확정한 것을 다시 만들 때 한 번 묻고, 다시 만든 뒤에도 확정과 손댄 것이 남는다. 확정 안 한 것은 묻지 않는다', async ({page}) => {
  const {seen, of} = await openKeep(page, {query:WEEK}); await ready(page);
  await view(page).locator('[data-rr-again]').click(); await expect.poll(() => seen.ai.length, {timeout:20000}).toBe(1); await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(view(page).locator('[data-rr-status]')).toHaveText('', {timeout:20000});
  await view(page).locator('[data-rr-keep]').click(); await expect.poll(() => !!keptOf(of('week', '2026-12-06'))).toBe(true);
  const time = keptOf(of('week', '2026-12-06')).at;
  await fix(page).click(); const again = view(page).locator('[data-rr-again]');
  await again.click(); await expect(page.locator('.kptu-ask')).toContainText('손댄 것은 그대로 남아요');
  await page.locator('.kptu-ask .secondary').click(); await expect(page.locator('.kptu-ask')).toHaveCount(0); expect(seen.ai).toHaveLength(1);
  await again.click(); await page.locator('.kptu-ask .primary').click();
  await expect.poll(() => seen.ai.length, {timeout:20000}).toBe(2);
  await expect(view(page).locator('[data-rr-status]')).toHaveText('', {timeout:20000});
  await expect(done(page)).toBeVisible(); // 수정 모드 그대로
  await expect(at(page, 'title')).toHaveText('첫눈 오는 날, 이름을 적었다');
  expect(keptOf(of('week', '2026-12-06'))).toMatchObject({at:time, head:'첫눈 오는 날, 이름을 적었다'});
  expect(seen.errors).toEqual([]);
});

test('저장이 안 된 채 수정을 끝내도 글을 잃지 않는다: 위 줄의 수를 누르면 그 칸으로', async ({page}) => {
  const {opts, of} = await openKeep(page, {query:'?view=review&rp=week.2026-11-29'}); await ready(page);
  await fix(page).click(); opts.refuse = true;
  await type(page, 'title', '아직 저장 못 한 제목');
  await page.goBack(); // 쓰던 채 뒤로가기 = 끝내기
  const lost = view(page).locator('.rk-lost');
  await expect(lost).toHaveText('저장 안 된 글 1', {timeout:20000}); await expect(mag(page)).toBeVisible();
  opts.refuse = false; await lost.click();
  await expect(at(page, 'title').locator('textarea')).toHaveValue('아직 저장 못 한 제목');
  await at(page, 'title').locator('textarea').press('Control+Enter');
  await expect.poll(() => keptOf(of('week', '2026-11-29')).head).toBe('아직 저장 못 한 제목');
  await done(page).click(); await expect(lost).toHaveCount(0); await expect(mag(page).locator('h1')).toHaveText('아직 저장 못 한 제목');
});

test('다른 기기에서 그사이 고쳤어도 확정이 그 글을 덮지 않고, 확정이 안 되면 전 화면으로 돌아온다', async ({page}) => {
  const {opts, of} = await openKeep(page, {query:WEEK}); await ready(page);
  opts.refuse = true; await view(page).locator('[data-rr-keep]').click();
  await expect(page.locator('.kptu-notice.error')).toBeVisible(); await expect(view(page).locator('[data-rr-keep]')).toBeVisible();
  opts.refuse = false;
  const note = of('week', '2026-12-06'); note.metadata.review.report.edits.title = '다른 기기의 제목'; note.updated_at = '2026-12-19T01:00:00.000Z';
  await view(page).locator('[data-rr-keep]').click();
  await expect.poll(() => keptOf(note)?.head).toBe('다른 기기의 제목');
  await expect(mag(page).locator('h1')).toHaveText('다른 기기의 제목');
});
