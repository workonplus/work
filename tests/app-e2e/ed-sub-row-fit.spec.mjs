// ED7 노트 편집기 둘째 줄(표·사진 단추 줄): 스크롤 막대가 위아래·좌우 모두 없고, 폭에 안 들어가는 단추는 줄 끝 [⋯] 목록에서 그대로 동작한다.
// 시험 브라우저는 막대를 숨기므로 막대 대신 넘침(scroll > client)과 overflow 값으로 잰다. 가짜 자료만 쓰는 시험 화면.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';

const NAMES = ['위에 행', '아래에 행', '왼쪽에 열', '오른쪽에 열', '행 삭제', '열 삭제', '칸 합치기', '칸 나누기', '음영 ▾', '머리줄', '글자에 맞추기', '표 선택', '표 삭제', '열 넓게', '열 좁게', '열 고르게'];
const para = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const cell = (r, c) => ({type: 'table_cell', attrs: {}, content: [para(`${r}${c}`)]});
const DOC = {v: 'ed1', doc: {type: 'doc', content: [para('앞 글'), {type: 'table', content: [0, 1].map(r => ({type: 'table_row', content: [0, 1].map(c => cell(r, c))}))}, para('뒤 글')]}};
const rowOf = page => page.locator('.ed-table-tools');
const moreOf = page => page.getByRole('button', {name: '표 단추 더 보기', exact: true});
const listOf = page => page.getByRole('group', {name: '표 단추 더 보기', exact: true});
const cells = page => page.locator('.ProseMirror td, .ProseMirror th');
const open = async (page, query = '') => {
  await page.goto(`${appOrigin}/tests/app-e2e/ed-editor-fixture.html?doc=${encodeURIComponent(JSON.stringify(DOC))}${query}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
};
const enter = async page => { await cells(page).first().click(); await expect(rowOf(page)).toBeVisible(); };
const measure = locator => locator.evaluate(el => {
  const cs = getComputedStyle(el);
  return {up: el.scrollHeight - el.clientHeight, side: el.scrollWidth - el.clientWidth, x: cs.overflowX, bar: cs.scrollbarWidth};
});
const names = locator => locator.locator('button:not(.ed-sub-more)').allTextContents();
// 줄 + [⋯] 목록 = 모든 단추, 지금 순서 그대로. 넘침 없음. 줄에 선 단추와 [⋯]가 줄 안에 다 보인다.
const whole = async page => {
  const m = await measure(rowOf(page));
  expect(m.up).toBeLessThanOrEqual(0); expect(m.side).toBeLessThanOrEqual(0);
  const inRow = await names(rowOf(page)), inMore = await names(listOf(page).or(page.locator('[data-ed-panel="tMore"]')));
  expect([...inRow, ...inMore]).toEqual(NAMES);
  expect(await moreOf(page).count()).toBe(inMore.length ? 1 : 0);
  if (inMore.length) expect(await moreOf(page).evaluate(b => Math.round(b.parentElement.getBoundingClientRect().right - b.getBoundingClientRect().right))).toBeLessThanOrEqual(9); // [⋯]는 줄 오른쪽 끝
  expect(await rowOf(page).evaluate(el => { const r = el.getBoundingClientRect(); return [...el.children].every(b => { const k = b.getBoundingClientRect(); return k.left >= r.left && k.right <= r.right + .5; }); })).toBe(true);
  return inMore.length;
};

for (const [width, scale] of [[1280, 1], [1280, 1.25], [929, 1], [929, 1.5], [800, 1]]) {
  test.describe(`${width}px 배율 ${scale}`, () => {
    test.use({viewport: {width, height: 800}, deviceScaleFactor: scale});
    test('표 단추 줄은 위아래·좌우로 넘치지 않고 남는 단추는 [⋯]에 있다', async ({page}) => {
      await open(page); await enter(page);
      const hidden = await whole(page);
      if (width < 929) expect(hidden).toBeGreaterThan(0);
    });
  });
}

test.describe('800px', () => {
  test.use({viewport: {width: 800, height: 800}});
  test('[⋯] 안 단추가 동작한다: 되풀이하는 것은 열린 채, 한 번에 끝나는 것은 닫힘, 바깥·Esc로 닫힘', async ({page}) => {
    await open(page); await enter(page);
    await moreOf(page).click();
    await expect(listOf(page)).toBeVisible();
    await expect(moreOf(page)).toHaveAttribute('aria-expanded', 'true');
    const width0 = (await laidOutBox(cells(page).first())).width;
    await listOf(page).getByRole('button', {name: '열 너비 좁게'}).click();
    await expect.poll(async () => (await laidOutBox(cells(page).first())).width).not.toBe(width0);
    await expect(listOf(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(listOf(page)).toBeHidden();
    await moreOf(page).click();
    await page.locator('.ProseMirror p', {hasText: '뒤 글'}).click();
    await expect(listOf(page)).toBeHidden();
    await enter(page);
    await moreOf(page).focus(); await page.keyboard.press('Enter');
    await expect(listOf(page)).toBeVisible();
    await listOf(page).getByRole('button', {name: '표 삭제'}).click();
    await expect(page.locator('.ProseMirror table')).toHaveCount(0);
    await expect(listOf(page)).toBeHidden(); await expect(rowOf(page)).toBeHidden();
  });

  test('줄은 나타나는 첫 그림부터 최종 모양이다', async ({page}) => {
    await open(page);
    await page.evaluate(() => {
      const row = document.querySelector('.ed-table-tools'); window.seen = [];
      const tick = () => { if (!row.hidden) window.seen.push([...row.children].map(b => b.textContent).join('|')); if (window.seen.length < 12) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await enter(page);
    await expect.poll(() => page.evaluate(() => window.seen.length)).toBe(12);
    expect(await page.evaluate(() => new Set(window.seen).size)).toBe(1);
  });
});

test('창 폭이 바뀌면 다시 맞춘다(마우스로 쓰는 좁은 창도 [⋯])', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 800});
  await open(page); await enter(page);
  const count = () => page.locator('[data-ed-panel="tMore"] button').count();
  const wide = await count();
  await page.setViewportSize({width: 800, height: 800});
  await expect.poll(count).toBeGreaterThan(wide);
  const mid = await whole(page);
  await page.setViewportSize({width: 500, height: 800});
  await expect.poll(count).toBeGreaterThan(mid);
  await whole(page);
  await page.setViewportSize({width: 1280, height: 800});
  await expect.poll(count).toBe(wide);
  await whole(page);
});

test.describe('폰 412', () => {
  test.use({viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true});
  test('모든 단추가 한 줄에 있고 옆으로만 민다(막대 없음, 위아래로 안 움직임)', async ({page}) => {
    await open(page); await cells(page).first().tap();
    await expect(rowOf(page)).toBeVisible();
    const m = await measure(rowOf(page));
    expect(m.up).toBeLessThanOrEqual(0); expect(m.side).toBeGreaterThan(0);
    expect(m.x).toBe('auto'); expect(m.bar).toBe('none');
    expect(await names(rowOf(page))).toEqual(NAMES);
    await expect(moreOf(page)).toHaveCount(0);
  });
});

for (const width of [1280, 800, 500]) test(`사진 단추 줄도 넘치지 않는다 ${width}`, async ({page}) => {
  await page.setViewportSize({width, height: 800});
  const doc = {v: 'ed1', doc: {type: 'doc', content: [para('앞 글'), {type: 'image', attrs: {src: 'share:p1'}}]}};
  await page.goto(`${appOrigin}/tests/app-e2e/ed-editor-fixture.html?photos=1&doc=${encodeURIComponent(JSON.stringify(doc))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await page.locator('.ProseMirror img.ed-photo-img').click();
  const row = page.locator('.ed-photo-tools');
  await expect(row).toBeVisible();
  const m = await measure(row);
  expect(m.up).toBeLessThanOrEqual(0); expect(m.side).toBeLessThanOrEqual(0);
  await expect(row.getByRole('button', {name: '옆 사진과 나란히'})).toBeVisible();
});
