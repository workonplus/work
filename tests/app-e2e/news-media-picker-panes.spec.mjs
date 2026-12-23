import { test, expect } from '@playwright/test';
import { start, openNews } from './helpers/news-server.mjs';
import { openPane, pickMedia, leftNames, rightNames, mediaPicker } from './helpers/media-picker.mjs';
// V91-MD1 ② 매체 고르기 C안(사용자 선택, 시안 C 2단): 읽을 거리 [매체 ▾] 창이 두 칸 — 왼쪽 묶음·중분류(개수), 오른쪽 그 묶음 매체(이름 앞 첫 글자 네모).
// 확정 동작: ① 왼쪽 묶음을 누르면 오른쪽만 바뀐다(고르지 않음·창 그대로·높이 그대로) ② 오른쪽 '「묶음」 전체 보기'·매체를 눌러야 고른다
// ③ 매체 이름 앞에 첫 글자 네모(로고 자리, 접근성 이름에는 안 든다) + 고유색 점 ④ 다시 열면 고른 매체의 묶음이 열려 있다 ⑤ 찾을 때는 한 줄 목록 ⑥ 폰도 가로 스크롤 없음.
// 서버는 흉내 낸다(news-server.mjs). 매체·기사는 모두 가짜.
const noWideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [412, 1280]) {
  test(`매체 고르기 C안 ${width}: 두 칸·묶음 누르면 오른쪽만 바뀜·고르면 닫힘·다시 열면 그 묶음·찾기는 한 줄·첫 글자 네모`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    server.sources.set('news-fake-en', { source_key: 'news-fake-en', enabled: true, last_ok_at: '2026-10-06T00:07:00Z', last_error: null }); // 국제 묶음도 켜 둔다
    await openNews(page, width);
    // 화면을 열 때 같은 목록을 두 번 읽는다(둘째가 늦게 나간다). 둘 다 나간 뒤부터 세야 아래 '서버에 새 글 요청 없음'이 그 읽기와 섞이지 않는다.
    await expect.poll(() => server.calls.filter(c => c.what === 'app_news_articles' && c.query.includes('order=kst_day')).length).toBe(2);
    const dd = page.locator('.sf-tools [data-nw-media]');
    await dd.click();
    const pick = mediaPicker(page);
    await expect(pick).toBeVisible();
    // 두 칸: 왼쪽 묶음 줄 셋 + 켠 매체가 있는 중분류, 오른쪽은 첫 중분류가 열려 있다.
    await expect(pick.locator('.lu-move-left')).toBeVisible();
    await expect(pick.locator('.lu-move-right')).toBeVisible();
    await expect(leftNames(page)).toHaveText(['전체 글', '사회운동 전체', '언론 전체', '언론 국내', '언론 국제']);
    await expect(pick.locator('[data-lu-move-pane]').first()).toHaveAttribute('aria-expanded', 'true');
    // 왼쪽 중분류 줄에는 개수가 붙는다.
    await expect(pick.locator('[data-lu-move-pane="r:domestic"] .lu-move-meta')).toHaveText(/^\d+$/);
    if (width >= 761) {
      const [l, r] = await Promise.all([pick.locator('.lu-move-left').boundingBox(), pick.locator('.lu-move-right').boundingBox()]);
      expect(r.x).toBeGreaterThan(l.x + l.width - 2); // PC·폴드 펼침: 왼쪽 | 오른쪽 나란히
    } else {
      const [l, r] = await Promise.all([pick.locator('.lu-move-left').boundingBox(), pick.locator('.lu-move-right').boundingBox()]);
      expect(r.y).toBeGreaterThanOrEqual(l.y + l.height - 2); // 폰: 위 묶음 격자 + 아래 매체
      expect(await pick.locator(".lu-move-left").evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true); // V92-MD3: 위 칸 높이 제한·안쪽 스크롤 없음
    }
    // ① 왼쪽 묶음을 누르면 오른쪽만 바뀌고 고르지 않는다(창 그대로 열림·높이 그대로·서버에 새 글 요청 없음).
    const before = await pick.boundingBox();
    const callsBefore = server.calls.filter(c => c.what === 'app_news_articles').length;
    await openPane(page, 'r:foreign');
    await expect(rightNames(page)).toHaveText(['「언론 국제」 전체 보기', 'Fake Wire']);
    await expect(pick).toBeVisible();
    await expect(dd).toHaveText('매체: 언론 전체');
    expect((await pick.boundingBox()).height).toBe(before.height);
    expect(server.calls.filter(c => c.what === 'app_news_articles').length).toBe(callsBefore);
    // ③ 매체 줄 앞 첫 글자 네모: 이름 첫 글자(영문 대문자), 화면 읽기 이름에는 안 든다.
    const fake = pick.locator('.lu-move-right [data-lu-move-folder="n:news-fake-en"]');
    await expect(fake.locator('.lu-move-mark')).toHaveText('F');
    await expect(fake.locator('.lu-move-mark')).toHaveAttribute('aria-hidden', 'true');
    await expect(pick.getByRole('button', { name: 'Fake Wire', exact: true })).toHaveCount(1);
    // ② 오른쪽 매체를 누르면 고르고 닫힌다.
    await fake.click();
    await expect(pick).toBeHidden();
    await expect(dd).toHaveText('매체: Fake Wire');
    await expect.poll(() => server.calls.filter(c => c.what === 'app_news_articles').at(-1).query).toContain('source_key=in.(news-fake-en)');
    // ④ 다시 열면 고른 매체의 묶음이 열려 있고, 그 줄에 '선택됨'.
    await dd.click();
    await expect(pick.locator('[data-lu-move-pane="r:foreign"]')).toHaveAttribute('aria-expanded', 'true');
    await expect(pick.locator('.lu-move-right [data-lu-move-folder="n:news-fake-en"] .lu-move-tag')).toHaveText('선택됨');
    // 묶음 전체 보기도 오른쪽 맨 위 줄에서 고른다.
    await pickMedia(page, 'r:domestic', 'r:domestic');
    await expect(pick).toBeHidden();
    await expect(dd).toHaveText('매체: 언론 국내');
    // ⑤ 찾을 때는 두 칸이 아니라 한 줄 목록(이름에 든 것만, '묶음 › 매체'), 지우면 두 칸으로 돌아온다.
    await dd.click();
    await pick.locator('.lu-move-find').fill('Fake');
    await expect(pick.locator('.lu-move-left, .lu-move-right')).toHaveCount(0);
    await expect(pick.locator('.lu-move-item')).toHaveCount(1);
    await expect(pick.locator('.lu-move-item .lu-move-name')).toHaveText('언론 국제 › Fake Wire');
    await pick.locator('.lu-move-find').fill('');
    await expect(pick.locator('.lu-move-left')).toBeVisible();
    expect(await noWideScroll(page)).toBe(true);
    // 왼쪽 묶음 줄(언론 묶음)은 바로 고른다.
    await pick.locator('[data-lu-move-folder="t:media"]').click();
    await expect(pick).toBeHidden();
    await expect(dd).toHaveText('매체: 언론 전체');
    expect(errors).toEqual([]);
  });
}

// STAB123: 창을 연 뒤 늦게 온 자료(새 글·매체 표 읽기 끝)가 같은 값이면 열린 두 칸을 다시 만들지 않는다 — 칸을 통째로 바꿔 치면 그 순간 칸이 사라져 보여 시험이 간헐로 깨졌다.
for (const width of [412, 1280]) {
  test(`매체 고르기 C안 ${width}: 열린 뒤 같은 값의 자료가 다시 와도 두 칸은 그대로(다시 만들지 않음)`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors } = await start(page, width);
    await openNews(page, width);
    const dd = page.locator('.sf-tools [data-nw-media]');
    await dd.click();
    const pick = mediaPicker(page);
    await expect(pick.locator('.lu-move-left')).toBeVisible();
    await expect(pick.locator('.lu-move-right')).toBeVisible();
    await page.evaluate(() => {
      for (const c of ['.lu-move-left', '.lu-move-right']) document.querySelector(`#nwMediaPicker ${c}`).dataset.same = 'yes';
      window.KPTUNow.metaChanged(null); window.KPTUNow.metaChanged(null); // 같은 값으로 다시 그리라는 신호(늦게 온 자료와 같은 길: 화면 머리 글자 다시 그리기 → 열린 창 refresh)
    });
    await expect(pick.locator('.lu-move-left[data-same="yes"]')).toBeVisible();
    await expect(pick.locator('.lu-move-right[data-same="yes"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

// 키보드: 찾기 칸에서 ↓로 줄에 들어가 ↓·↑로 오가고, 묶음 줄에서 Enter로 오른쪽이 바뀌며, Esc로 닫으면 [매체 ▾]로 돌아온다.
test('매체 고르기 C안 1280: 키보드로 묶음 줄 열기·매체 고르기·Esc', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await start(page, 1280);
  server.sources.set('news-fake-en', { source_key: 'news-fake-en', enabled: true, last_ok_at: '2026-10-06T00:07:00Z', last_error: null });
  await openNews(page, 1280);
  const dd = page.locator('.sf-tools [data-nw-media]');
  await dd.focus();
  await page.keyboard.press('Enter');
  const pick = mediaPicker(page);
  await expect(pick).toBeVisible();
  const foreign = pick.locator('[data-lu-move-pane="r:foreign"]');
  await foreign.focus();
  await page.keyboard.press('Enter');
  await expect(foreign).toHaveAttribute('aria-expanded', 'true');
  await expect(rightNames(page)).toHaveText(['「언론 국제」 전체 보기', 'Fake Wire']);
  await page.keyboard.press('Escape');
  await expect(pick).toBeHidden();
  await expect(dd).toBeFocused();
  expect(errors).toEqual([]);
});
