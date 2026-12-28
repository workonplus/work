import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noAhead } from './helpers/no-ahead.mjs';

// 홈 하나의 읽기만 센다: 쉬는 틈의 미리 열기(다른 화면의 첫 읽기)는 끈다.
test.beforeEach(({page}) => noAhead(page));

// 요청 4823 ②: 홈을 한 번 열 때 같은 것을 두 번 묻지 않는다. 시계는 2026-10-06(화) 10:00 한국 고정.
// - 구글 일정은 그 주 한 번 + 캘린더 목록 한 번(잊지 말기 '다가오는 것'은 그 답에서 고른다).
// - 구글 할 일은 두 번(하루 칸의 최근 끝낸 것 포함 + 할 일 화면 사본) — '다가오는 것'이 또 묻지 않는다.
// - 주소가 똑같은 읽기는 한 번씩만.
async function open(page, now) {
  const gets = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() === 'GET' && /\.supabase\.co\/(rest|functions)\//.test(r.url())) gets.push(decodeURIComponent(r.url().split('/v1/')[1])); });
  const waiting = page.waitForResponse(/app_waiting_items/); // 잊지 말기 숫자 세기(다가오는 것과 함께 시작)
  await openHome(page, now ? {now} : {});
  await expect(page.locator('[data-journal-schedule] [data-today-sheet]')).toBeVisible();
  await waiting;
  await page.waitForTimeout(1500); // 뒤따르는 읽기까지
  return {gets, errors, of: re => gets.filter(u => re.test(u))};
}
for (const width of [412, 1280]) test(`홈 첫 열기: 구글 일정·할 일을 겹쳐 묻지 않고, 똑같은 읽기가 없다 ${width}`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const {gets, errors, of} = await open(page);
  expect(of(/^google-calendar\?action=events/)).toHaveLength(1);
  expect(of(/^google-calendar\?action=status/)).toHaveLength(1);
  expect(of(/^google-tasks\?action=(tasks|overview)/)).toHaveLength(2);
  expect(of(/^app_documents\?.*or=\(and\(created_at|^app_share_pages/)).toEqual([]);
  expect(gets.filter((u, i) => gets.indexOf(u) !== i)).toEqual([]);
  expect(errors).toEqual([]);
});
test('토요일에는 내일이 다음 주라 오늘·내일 일정만 한 번 더 묻고, 캘린더 목록은 그대로 한 번', async ({page}) => {
  const {of} = await open(page, '2026-10-10T01:00:00Z');
  expect(of(/^google-calendar\?action=events/)).toHaveLength(2);
  expect(of(/^google-calendar\?action=status/)).toHaveLength(1);
});
