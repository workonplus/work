import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { openWeeklyTab } from './helpers/weekly-tab.mjs';
import { screenFind, screenFindLocator } from './helpers/screen-find.mjs';

// 요청 4512번(2026-12-16 사용자 "홈 검색창은 전체 검색인데 조직·노트·사진에서는 그 화면 안에서만 찾고, 주간 보고에서는 검색창이 사라진다 /
// 어디서든 범위를 예측할 수 있게. 화면 안 검색이면 범위를 검색창에 분명히"):
//  ① 메뉴 화면인데 자기 걸러 내기가 없는 주간 보고도 같은 자리 칸이 사라지지 않는다 = '주간 보고에서 찾기'(화면 안 글자 찾기: 맞은 곳 칠하기·첫 곳으로)
//  ② 화면 찾기 칸에 글자를 치면 안내글이 사라져도 칸 오른쪽 끝에 범위('주간 보고에서')가 남는다. 홈 전체 검색 칸에는 범위 글자가 없다.
//  ③ 메뉴 밖 화면(내 프로필)은 지금처럼 칸이 없다(S70-57 규칙 3).
// 서버는 흉내(home-entry), 이름은 지어낸 것.
const marks = page => page.evaluate(() => (window.CSS?.highlights?.get('kptu-find')?.size) ?? -1);
const marked = page => page.evaluate(() => [...(window.CSS?.highlights?.get('kptu-find') || [])].map(r => r.toString()));

for (const width of [1280, 412]) test(`${width}: 주간 보고도 같은 자리 칸 = '주간 보고에서 찾기', 치면 맞은 곳을 칠하고 범위 글자가 남는다`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await openWeeklyTab(page);
  const find = await screenFind(page);
  await expect(find).toHaveAttribute('placeholder', '주간 보고에서 찾기');
  await expect(find).toHaveAttribute('data-screen-find', 'page:weekly');
  // 주간 보고에 보이는 글자 중 하나(주 제목의 '주간')로 찾는다 — 화면 글은 바뀌지 않고 칠하기만.
  const before = await page.locator('#journalRoot [data-journal-weekly-title]').innerText();
  await find.fill('주간');
  // 칠한 곳은 모두 친 글자. 화면이 그 뒤 다시 그려지면 다시 칠하므로 떨어져 나간 빈 구간이 남지 않는다(이슈 4805).
  const painted = async () => { const got = await marked(page); return got.length > 0 && got.every(t => t === '주간'); };
  await expect.poll(painted).toBe(true);
  // 찾는 동안 화면이 다시 그려져도(늦게 온 자료) 칠이 남는다: 주 제목 글자 마디를 같은 글의 새 마디로 바꾼다.
  await page.evaluate(() => { const p = [...document.querySelectorAll('#journalRoot [data-journal-weekly-title]')].at(-1); p.replaceChildren(...[...p.childNodes].map(n => n.cloneNode(true))); });
  // 다시 칠하기는 다음 그림 틀이라 그 한 틀 사이는 비어 있을 수 있다 — 한 번 읽지 않고, 새 제목까지 모두 칠한 상태가 되는지 본다.
  await expect.poll(() => page.evaluate(() => { const r = [...window.CSS.highlights.get('kptu-find')]; return r.every(x => x.toString() === '주간') && r.some(x => x.startContainer.isConnected && x.startContainer.parentElement?.closest('[data-journal-weekly-title]')); })).toBe(true);
  await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toHaveText(before);
  // 범위 글자: PC 틀 맨 위 칸(폭이 정해진 칸)만. 폰 틀 머리 줄 칸은 폭이 글자를 따라가 안내글·돋보기 이름이 범위를 말한다(칸 크기 그대로 — Q3).
  const tag = find.locator('xpath=..').locator('.gs-scope-tag');
  if (width > 760) {
    await expect(tag).toBeVisible();
    await expect(tag).toHaveText('주간 보고에서');
    const [t, i] = await Promise.all([tag.boundingBox(), find.boundingBox()]);
    expect(t.x + t.width).toBeLessThanOrEqual(i.x + i.width); // 칸 안
  } else await expect(tag).toBeHidden();
  await find.press('Enter'); // 다음 곳(오류 없이)
  await find.fill('');
  await expect.poll(() => marks(page)).toBe(0);
  await expect(tag).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('홈 전체 검색 칸에는 범위 글자가 없고, 메뉴 밖 화면(내 프로필)은 칸이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  const top = page.locator('#gsTopInput');
  await expect(top).toHaveAttribute('placeholder', '전체 검색');
  await top.fill('회의');
  await expect(top.locator('xpath=..').locator('.gs-scope-tag')).toBeHidden();
  await top.fill('');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.KPTURouter.go('profile', { source: 'delegated' }));
  await expect(page.locator('#profileView')).toBeVisible();
  await expect(screenFindLocator(page)).toBeHidden();
});
