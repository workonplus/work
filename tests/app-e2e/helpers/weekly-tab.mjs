import { expect } from '@playwright/test';
// NAV-조직사업합침(2026-11-28 사용자 결정): 주간 보고는 홈 [하루 | 주간 보고] 전환이 아니라 [조직·사업] 메뉴의 세 번째 큰 탭이다
// (라우터 이름 weekly — 업무일지 칸 #homeView/#journalRoot의 주간 쪽, 내용·확정 막대·동작은 그대로).
// 주간 보고 화면 시험은 이 길로 들어가고 나온다. 메뉴로 들어가는 길 자체는 tests/app-e2e/nav-org-biz-merge.spec.mjs가 지킨다.

// 홈과 주간 보고 사이에는 전환 단추가 없다. 메뉴로 들어가면 홈은 오늘·주간 보고는 이번 주다(journal.js enter). 보던 날을 이어 가야 하는 시험은
// 앱의 '그 주/그날로 열기' 길(사업 보고 [주간 보고에서 보기]·검색 결과 줄과 같은 화면 열기 → KPTUJournal.showWeek·show)로 오간다 — 주소에 적힌 날(day)이 있을 때만.
// NAV-조직사업하위줄: PC 틀(761px~)은 큰 탭 바꾸기가 왼쪽 메뉴 [조직·사업] 하위 줄이라 칸 위에 [주간 보고] 탭이 없다 — 켜진 표시는 그 하위 줄에서 본다.
const weeklyMark = async page => (await page.evaluate(() => matchMedia('(min-width:761px)').matches)
  ? expect(page.locator('#appView > .app-nav [data-nav-sub="team"] [data-view="weekly"]')).toHaveAttribute('aria-current', 'page')
  : expect(page.locator('#homeView [data-orgbiz-tabs] [data-view="weekly"]')).toHaveAttribute('aria-pressed', 'true'));
const shownDay = page => page.evaluate(() => new URL(location.href).searchParams.get('day'));

/** [조직·사업] › [주간 보고]를 연다(이미 그 화면이면 그대로). 홈에서 다른 날을 보던 중이면 그 주로(showWeek), 아니면 메뉴와 같은 라우터 길(이번 주). */
export async function openWeeklyTab(page) {
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  const day = await shownDay(page);
  const from = await page.evaluate(() => window.KPTURouter?.current);
  if (from !== 'weekly') await page.evaluate(() => window.KPTURouter?.go?.('weekly', { source: 'delegated' }));
  // 사업 보고 [주간 보고에서 보기]와 같은 길: 주간 보고를 연 뒤 그 주로(weekly-summary-table.js).
  if (from === 'home' && day) {
    await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode', 'week');
    await page.evaluate(day => window.KPTUJournal.showWeek(day), day);
    // 그 주를 다 그린 뒤(주 제목이 그 주 월요일) 다음 조작을 한다.
    const at = new Date(`${day}T00:00:00Z`); at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
    await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toContainText(`${at.getUTCMonth() + 1}.${at.getUTCDate()}~`);
  }
  await weeklyMark(page);
  await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode', 'week');
}

/** 홈([하루])으로 돌아온다. 주간 보고에서 다른 주를 보던 중이면 그날로(show), 아니면 메뉴 [홈]과 같은 길(오늘). */
export async function openDayHome(page) {
  const day = await shownDay(page);
  const from = await page.evaluate(() => window.KPTURouter?.current);
  if (from !== 'home') await page.evaluate(() => window.KPTURouter?.go?.('home', { source: 'delegated' }));
  // 검색 결과 줄과 같은 길: 홈을 연 뒤 그날로.
  if (from === 'weekly' && day) {
    await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode', 'day');
    await page.evaluate(day => window.KPTUJournal.show(day), day);
  }
  await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode', 'day');
  await expect(page.locator('#homeView [data-orgbiz-tabs]')).toBeHidden();
}

/** 주간 보고 탭이 켜졌는지(옛 '[주간 보고] 단추 aria-pressed=true' 자리). */
export async function expectWeeklyTab(page) {
  await weeklyMark(page);
  await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode', 'week');
}
