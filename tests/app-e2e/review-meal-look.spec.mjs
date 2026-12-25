// 앱 점검 03(RC7-07): 돌아보기는 식사 기록을 보기만 한다(사진·이름). 그 읽기가 습관 화면의 '마지막으로 본 줄'을 새 줄로 바꾸면,
// 옛 값을 띄워 둔 습관 칸에서 고칠 때 다른 기기에서 고친 식사를 묻지 않고 덮는다.
import {test, expect} from '@playwright/test';
import {openReviewHome} from './helpers/review-report-server.mjs';
import {repeatServer, repeatTrack, repeatEntry} from './helpers/repeat-server.mjs';
import {answerAsk} from './helpers/small-notice.mjs';

for (const [name, size] of [['폰 344', {width:344, height:882}], ['폰 360', {width:360, height:800}], ['폰 412', {width:412, height:900}], ['PC 1280', {width:1280, height:900}]]) {
  test(`${name}: 돌아보기가 식사를 읽은 뒤에도, 다른 기기에서 고친 식사는 습관 칸에서 묻고 덮지 않는다`, async ({page}) => {
    await page.setViewportSize(size);
    const item = kcal => ({name:'가상 국수', amount:'1인분', kcal, carb_g:88, protein_g:16, fat_g:4});
    const srv = repeatServer(page, {tracks:[repeatTrack('m', '식사', {shape:'meal', cadence:'log'})], entries:[repeatEntry('b1', 'm', '2026-12-19', 'meal', {slot:'lunch', items:[item(480)]})]});
    const {seen} = await openReviewHome(page, {repeatLine:true, beforeLoad:srv.install}), row = srv.state.entries[0];
    const line = page.locator('#journalRoot [data-journal-repeat]'), kcal = line.locator('.hrp-meal [data-meal-item="0"] [data-meal-k="kcal"]');
    const reads = () => srv.state.calls.filter(c => c.method === 'GET' && c.path.endsWith('/app_repeat_entries') && c.query.includes('kind=in.(meal)')).length;
    await line.locator('[data-repeat-chip]', {hasText:'식사'}).click();
    await expect(kcal).toHaveValue('480');
    // 다른 기기가 같은 끼니를 고친 뒤, 이 화면은 돌아보기 월간을 열어 만든다(식사 기록을 읽는다)
    Object.assign(row, {data:{slot:'lunch', items:[item(700)]}, updated_at:'2026-12-19T02:00:00Z'});
    await page.evaluate(() => window.KPTURouter.go('review', {source:'test'}));
    await page.locator('#reviewView [data-rr-unit="month"]').click();
    // 처음 연 주간도 저절로 만들어지므로 '다 됨' 표시로는 월간인지 모른다. 월간 AI 요청은 재료(식사 포함)를 다 받은 뒤에 나간다.
    await expect.poll(() => seen.ai.filter(a => a.unit === 'month').length, {timeout:20000}).toBe(1);
    expect(reads()).toBe(1);
    // 홈으로 돌아와 띄워 둔 옛 값(480)에서 고친다 → 묻고, 아니오면 다른 기기 것을 보인다
    await page.evaluate(() => window.KPTURouter.go('home', {source:'test'}));
    await expect(kcal).toHaveValue('480');
    await kcal.fill('520'); await kcal.blur();
    await expect(page.locator('.kptu-ask'), '묻지 않고 저장하면 다른 기기의 고침을 덮는다').toBeVisible();
    await answerAsk(page, false);
    await expect(kcal).toHaveValue('700');
    expect(row.data.items[0].kcal).toBe(700);
    expect(seen.errors).toEqual([]);
  });
}
