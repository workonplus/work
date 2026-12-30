import { test, expect } from '@playwright/test';
import { openRowMenuOn } from './helpers/finger.mjs';
import { openSavedDoc, openNewsDoc, READ_ID } from './helpers/doc-view.mjs';
import { noticeText } from './helpers/small-notice.mjs';
// S71-69 SHARE-글공유 ①(사용자 결정 2026-11-26 "기사는 링크로 공유"): 읽을 거리·저장한 글 [공유] = 제목 + 원래 주소.
// - 2026-12-01 사용자 결정 "저장도 저기 넣어줘 ... 안에": 글 보기 머리 줄에는 [공유] 아이콘을 두지 않고 글 보기 ⋯ 안에 [공유].
//   저장한 글 목록 줄 ⋯ [공유], 읽을 거리 줄 우클릭·⋯ [공유](숨기기 바로 앞, V91-HL5 [메모]가 저장 뒤에 더해짐).
// - 폰 390 = 기기 공유 창(navigator.share 흉내), PC 1280 = 복사 + '복사했어요'(공유 창을 열지 않음). 주소는 http·https만.
// 서버로 새로 보내는 요청 없음(공유는 이 기기 안에서만). 서버는 흉내, 글·주소는 모두 예시.
async function fakeShare(page) {
  await page.addInitScript(() => {
    window.__copied = []; window.__shared = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied.push(t); }, write: async () => {} } });
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: async d => { window.__shared.push(d); } });
  });
}
// 저장한 글을 연 뒤 늦게 오는 다시 그리기(본문 받기·'읽음' 저장 → draw)가 끝난 뒤 ⋯를 연다 — 열린 메뉴 항목이 누르는 순간 새로 그려져
// 누름이 떨어진 항목에 가지 않게(CI spec-repeat 1/100 실패, S73-138). 시간 기다리기가 아니라 화면 상태로 본다.
async function savedSettled(page, detail) {
  await expect(page.locator(`#readingView .rd-row[data-rd-open="${READ_ID}"]`)).not.toHaveClass(/is-unread/);
  await expect(detail.locator('[data-rd-prose] p').first()).toBeVisible();
}
const got = page => page.evaluate(() => ({ shared: window.__shared, copied: window.__copied }));
const headShare = detail => detail.locator('.ds-doc-top .ds-doc-icons [aria-label="공유"]');

for (const width of [390, 1280]) {
  test(`저장한 글 ${width}: 글 보기 ⋯ [공유]·목록 줄 ⋯ [공유] = 제목 + 원래 주소`, async ({ page }) => {
    test.setTimeout(60000);
    await fakeShare(page);
    const { errors, detail } = await openSavedDoc(page, width, { title: '예시 기사 하나' });
    // 머리 줄에는 [공유] 아이콘이 없다(⋯ 안).
    await expect(headShare(detail)).toHaveCount(0);
    await savedSettled(page, detail);
    await detail.locator('[data-rd-head-more]').click();
    const headMenu = page.locator('#rdRowMenu');
    await expect(headMenu.getByRole('button', { name: '공유' })).toBeVisible();
    await headMenu.getByRole('button', { name: '공유' }).click();
    if (width <= 760) {
      await expect.poll(async () => (await got(page)).shared.length).toBe(1);
      expect((await got(page)).shared[0]).toEqual({ title: '예시 기사 하나', text: '예시 기사 하나', url: 'https://example.com/a' });
      expect((await got(page)).copied).toEqual([]);
    } else {
      await expect.poll(async () => (await got(page)).copied.at(-1)).toBe('예시 기사 하나\nhttps://example.com/a');
      expect((await got(page)).shared).toEqual([]);
      expect(await noticeText(page)).toBe('복사했어요');
    }
    // 목록 줄 ⋯ [공유]도 같은 일(PC는 두 칸이라 목록이 보이고, 폰은 목록으로 돌아가서).
    if (width <= 760) await detail.locator('[data-rd-back]').click();
    // PCM5: 넓은 화면·마우스 기기는 줄 ⋯ 없이 그 줄 우클릭(공용 도우미 — 손가락 폰은 ⋯).
    await openRowMenuOn(page.locator(`#readingView [data-rd-list] .rd-row[data-rd-pick="${READ_ID}"]`).first(), '[data-rd-more]');
    const menu = page.locator('#rdRowMenu');
    await expect(menu.getByRole('button', { name: '공유' })).toBeVisible();
    await menu.getByRole('button', { name: '공유' }).click();
    if (width <= 760) await expect.poll(async () => (await got(page)).shared.length).toBe(2);
    else await expect.poll(async () => (await got(page)).copied.length).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test(`읽을 거리 ${width}: 글 보기 원문 ⋯ [공유] = 제목 + 원래 주소`, async ({ page }) => {
    test.setTimeout(60000);
    await fakeShare(page);
    const { errors, detail } = await openNewsDoc(page, width);
    const title = (await detail.locator('.ds-doc-title, .nd-title').first().textContent()).replace(/\s+/g, ' ').trim();
    const url = await detail.locator('.ds-doc-top a.nd-site').getAttribute('href');
    expect(url).toMatch(/^https?:\/\//);
    await expect(headShare(detail)).toHaveCount(0);
    await detail.locator('[data-nd-ob-more]').first().click();
    await page.locator('#ndObMenu').getByRole('button', { name: '공유' }).click();
    if (width <= 760) {
      await expect.poll(async () => (await got(page)).shared.length).toBe(1);
      expect((await got(page)).shared[0]).toEqual({ title, text: title, url });
    } else {
      await expect.poll(async () => (await got(page)).copied.at(-1)).toBe(`${title}\n${url}`);
      expect((await got(page)).shared).toEqual([]);
      expect(await noticeText(page)).toBe('복사했어요');
    }
    expect(errors).toEqual([]);
  });
}

test('읽을 거리 1280: 줄 우클릭 메뉴 [공유] = 제목 + 원래 주소 복사(숨기기 바로 앞, V91-HL5 [메모]가 저장 뒤에 더해짐)', async ({ page }) => {
  test.setTimeout(60000);
  await fakeShare(page);
  const { errors } = await openNewsDoc(page, 1280);
  const row = page.locator('#newsRoot [data-nc-item="c1"]');
  await row.locator('.nw-title').click({ button: 'right' });
  const items = page.locator('[data-row-item]:visible');
  await expect(items).toHaveText(['좋아요', '별로예요', '수정', '저장', '댓글', '공유', '숨기기']); // 평가 두 항목(W4)이 맨 앞
  await items.filter({ hasText: '공유' }).click();
  await expect.poll(async () => (await got(page)).copied.at(-1)).toBe('가짜 채널 기사\nhttps://example.org/c1');
  expect(errors).toEqual([]);
});
