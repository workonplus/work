// 돌아보기에서 고치던 중에 다른 기간·다른 화면으로 옮겨 가도, 쓴 글·고른 것은 '칸을 연 때의 기간'에만 저장된다.
// 고장: 달 → 메뉴 [돌아보기](이번 주) → 제목을 쓰는 채로 뒤로가기 = 주에 쓴 글이 달의 제목으로 저장됐다.
import {test, expect} from '@playwright/test';
import {pickRead} from './helpers/shell-navigation.mjs';
import {openReviewHome, SB} from './helpers/review-report-server.mjs';

const view = page => page.locator('#reviewView');
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
const name = page => view(page).locator('[data-rr-name]');
const MONTH = '2026년 12월', WEEK = '12월 3주';
const edits = (state, kind) => state.notes.find(n => n.metadata.review.kind === kind)?.metadata.review.report.edits;
// 그날 짧은 글은 펼침 칸과 하루하루 두 곳에 있다: 여기서는 펼침 칸의 것.
const at = (page, key) => view(page).locator(`${key.startsWith('d:') ? '[data-rr-day-panel] ' : ''}[data-rr-edit="${key}"]`);
const firstTheme = page => view(page).locator('[data-rr-theme]').first().getAttribute('data-rr-theme');
const menu = (page, id) => page.locator(`#rowMenu [data-row-item="${id}"]`);
const quiet = page => page.waitForTimeout(700); // 저장이 있다면 끝났을 시간
// 달 보고서 → 제목 고르기 [돌아보기] = 이번 주. 뒤로가기 한 번이 달로 돌아간다.
async function monthThenWeek(page) {
  const got = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
  await ready(page);
  const monthTitle = await at(page, 'title').textContent();
  await pickRead(page, 'review');
  await expect(name(page)).toHaveText(WEEK); await ready(page);
  return {...got, monthTitle};
}
async function back(page) { await page.goBack(); await expect(name(page)).toHaveText(MONTH); await ready(page); }
async function type(page, target, text) { await target.click(); await target.locator('textarea').fill(text); }

for (const [label, size] of [['폰 412', {width:412, height:900}], ['PC 1280', {width:1280, height:900}]]) {
  test.describe(label, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});

    // 고칠 수 있는 글 자리 모두. 테마 제목·문단은 덩어리(t:<id>)에, 나머지는 제 이름에 저장된다.
    for (const [what, open] of [
      ['제목', async () => ({key:'title', saved:'title'})],
      ['부제', async () => ({key:'sub', saved:'sub'})],
      ['테마 제목', async page => { const id = await firstTheme(page); return {key:`h:${id}`, saved:`t:${id}`}; }],
      ['테마 문단', async page => { const id = await firstTheme(page); return {key:`b:${id}:0`, saved:`t:${id}`}; }],
      ['달력 짧은 글', async page => { await view(page).locator('[data-rr-day="2026-12-13"]').click(); return {key:'d:2026-12-13:w', saved:'d:2026-12-13:w'}; }],
    ]) {
      test(`주의 ${what}을 쓰는 채로 뒤로가기 → 주에만 저장, 달은 그대로`, async ({page}) => {
        const {seen, state, monthTitle} = await monthThenWeek(page);
        const {key, saved} = await open(page);
        await type(page, at(page, key), '주에 쓴 글');
        await back(page); await quiet(page);
        expect(edits(state, 'month') || {}).toEqual({});
        expect(Object.keys(edits(state, 'week'))).toEqual([saved]);
        expect(JSON.stringify(edits(state, 'week')[saved])).toContain('주에 쓴 글');
        await expect(at(page, 'title')).toHaveText(monthTitle);
        await expect(view(page)).not.toContainText('주에 쓴 글');
        await page.goForward(); await expect(name(page)).toHaveText(WEEK); await ready(page);
        if (key.startsWith('d:')) await view(page).locator('[data-rr-day="2026-12-13"]').click();
        await expect(at(page, key)).toHaveText('주에 쓴 글');
        expect(seen.errors).toEqual([]);
      });
    }

    test('달의 제목을 쓰는 채로 [주]·‹ 누르기, 다른 화면으로 뒤로가기 → 달에만 저장', async ({page}) => {
      const {seen, state} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      await type(page, at(page, 'title'), '달에 쓴 글');
      await view(page).locator('[data-rr-unit="week"]').click();
      await expect(name(page)).toHaveText(WEEK); await ready(page); await quiet(page);
      expect(edits(state, 'month')).toEqual({title:'달에 쓴 글'}); expect(edits(state, 'week') || {}).toEqual({});
      await type(page, at(page, 'title'), '주에 쓴 글');
      await view(page).locator('[data-rr-go="-1"]').click();
      await expect(name(page)).toHaveText('12월 2주'); await ready(page); await quiet(page);
      expect(state.notes.filter(n => n.metadata.review.report?.edits.title).map(n => n.metadata.review.from).sort()).toEqual(['2026-12-01', '2026-12-13']);
      await type(page, at(page, 'title'), '지난주에 쓴 글');
      await page.evaluate(() => window.KPTURouter.go('home')); // 칸에 초점을 둔 채 다른 화면으로
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
      await quiet(page);
      expect(state.notes.find(n => n.metadata.review.from === '2026-12-06').metadata.review.report.edits).toEqual({title:'지난주에 쓴 글'});
      expect(edits(state, 'month')).toEqual({title:'달에 쓴 글'});
      expect(seen.errors).toEqual([]);
    });

    test('뒤로가기 뒤 [되돌리기]는 쓴 기간을 되돌리고, 지금 보는 기간은 그대로', async ({page}) => {
      const {seen, state} = await monthThenWeek(page);
      await type(page, at(page, 'title'), '주에 쓴 글'); await at(page, 'title').locator('textarea').press('Control+Enter');
      await expect.poll(() => edits(state, 'week')).toEqual({title:'주에 쓴 글'});
      const toast = page.getByRole('button', {name:'되돌리기'});
      await expect(toast).toBeVisible();
      await back(page);
      const title = await at(page, 'title').textContent(), heading = await view(page).locator('[data-rr-theme] h2').first().textContent();
      await toast.click();
      await expect.poll(() => edits(state, 'week')).toEqual({});
      expect(edits(state, 'month') || {}).toEqual({});
      await expect(name(page)).toHaveText(MONTH); await expect(at(page, 'title')).toHaveText(title);
      await view(page).locator('[data-rr-note]').click(); // 지금 보는 달의 노트가 열린다
      await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText(heading);
      expect(seen.errors).toEqual([]);
    });

    test('저장이 늦게 실패한 사이 다녀왔으면: 그 뒤에 쓴 글과 치던 칸을 옛 글로 되돌리지 않는다', async ({page}) => {
      const {seen, state} = await monthThenWeek(page);
      const week = state.notes.find(n => n.metadata.review.kind === 'week').id;
      let release, held = false; const hold = new Promise(r => { release = r; });
      await page.route(`${SB}/rest/v1/app_notes**`, async r => {
        if (held || r.request().method() !== 'PATCH' || !r.request().url().includes(week)) return r.fallback();
        held = true; await hold; await r.fulfill({status:500, contentType:'application/json', body:'{"message":"x"}'});
      });
      await type(page, at(page, 'title'), '첫 글'); await at(page, 'title').locator('textarea').press('Control+Enter');
      await expect.poll(() => held).toBe(true);
      await back(page);
      await page.goForward(); await expect(name(page)).toHaveText(WEEK); await ready(page);
      await type(page, at(page, 'title'), '둘째 글'); await at(page, 'title').locator('textarea').press('Control+Enter');
      await type(page, at(page, 'sub'), '치는 중');
      release();
      await expect.poll(() => edits(state, 'week')).toEqual({title:'둘째 글'});
      await quiet(page);
      await expect(at(page, 'title')).toHaveText('둘째 글');
      await expect(at(page, 'sub').locator('textarea')).toBeFocused();
      await expect(at(page, 'sub').locator('textarea')).toHaveValue('치는 중');
      expect(seen.errors.filter(e => !/500/.test(String(e)))).toEqual([]);
    });

    test('다음 기간을 읽는 동안: 쓰던 글은 쓴 기간에 저장되고, 늦게 끝난 저장이 새 화면을 덮지 않는다', async ({page}) => {
      const {seen, state} = await monthThenWeek(page);
      let release; const hold = new Promise(r => { release = r; });
      let finish; const slow = new Promise(r => { finish = r; });
      await page.route(`${SB}/rest/v1/app_notes**`, async r => {
        if (r.request().method() === 'GET' && r.request().url().includes('eq.2026-12-01')) await hold;
        if (r.request().method() === 'PATCH') await slow;
        await r.fallback();
      });
      await type(page, at(page, 'title'), '주에 쓴 글');
      await page.goBack();
      await expect.poll(() => page.url()).toContain('rp=month.2026-12-01');
      await page.waitForTimeout(300);
      await expect(view(page).locator('textarea')).toHaveCount(0); // 옮겨 가는 순간 칸을 닫고 저장을 보냈다(저장은 아직 가는 중)
      release();
      await expect(name(page)).toHaveText(MONTH); await ready(page);
      finish(); // 달이 다 뜬 뒤에 저장이 끝난다
      await expect.poll(() => edits(state, 'week')).toEqual({title:'주에 쓴 글'}); await quiet(page);
      expect(edits(state, 'month') || {}).toEqual({});
      await expect(view(page)).not.toContainText('주에 쓴 글');
      expect(seen.errors).toEqual([]);
    });

    test('다음 기간을 읽는 동안 [저장]한 물음의 답: 늦게 끝나도 새 화면을 옛 보고서로 덮지 않는다', async ({page}) => {
      const {seen, state} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      let releaseWeek, releaseDiary; const week = new Promise(r => { releaseWeek = r; }), diary = new Promise(r => { releaseDiary = r; });
      await page.route(`${SB}/rest/v1/app_notes**`, async r => {
        const req = r.request(), url = req.url();
        if (req.method() === 'GET' && url.includes('eq.2026-12-13')) await week;
        if (req.method() === 'PATCH' && url.includes('id=eq.d4000000')) await diary;
        await r.fallback();
      });
      const li = view(page).locator('[data-rr-asks] li').filter({hasText:'병원에는 다시 갔나요?'});
      await li.locator('[data-rr-answer]').click(); await li.locator('textarea').fill('새해에 다시 시작한다.');
      await view(page).locator('[data-rr-unit="week"]').click();
      await li.getByRole('button', {name:'저장'}).click(); // 주를 아직 읽는 중
      releaseWeek();
      await expect(name(page)).toHaveText(WEEK); await ready(page);
      releaseDiary();
      await expect.poll(() => Object.keys(edits(state, 'month') || {}).length).toBe(1);
      await quiet(page);
      await expect(view(page).locator('[data-rr-day]')).toHaveCount(7); // 주 화면 그대로
      await expect(view(page)).not.toContainText('새해에 다시 시작한다.');
      expect(edits(state, 'week') || {}).toEqual({});
      expect(seen.errors).toEqual([]);
    });
  });
}
