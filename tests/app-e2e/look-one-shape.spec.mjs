// CC149-K 디자인 점검 고침: 같은 것이 화면마다 다르게 보이던 자리와 잘리던 자리를 지킨다(점검 2-1·2-2·1-5·1-10·2-3).
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {finger} from './helpers/finger.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';

const LONG = '아주 긴 할 일을 넣었을 때 칸이 어떻게 되는지 보는 줄 하나 더 길게 적어 보기 그리고 조금 더 길게';
for (const width of [344, 412, 1280]) test(`할 일 빠른 입력은 긴 글도 한 줄이고 칸 안 아이콘과 겹치지 않는다 (${width})`, async ({page}) => {
  await page.setViewportSize({width, height: 900}); if (width < 760) await finger(page);
  await openHome(page); await clickView(page, 'tasks');
  const input = page.locator('#tasksView [data-quick-input]');
  const height = (await laidOutBox(input)).height;
  await input.fill(LONG);
  const got = await input.evaluate(el => {
    const clip = /inset\(0px ([\d.]+)px 0px ([\d.]+)px\)/.exec(getComputedStyle(el).clipPath), box = el.getBoundingClientRect();
    const tools = el.closest('.ds-iline-box').querySelector('.ds-iline-tools').getBoundingClientRect(), file = el.closest('.ds-iline-box').querySelector('[data-quick-file-picker]:not([hidden])')?.getBoundingClientRect();
    return {lines: el.scrollHeight - el.clientHeight, top: el.scrollTop, right: tools.left - (box.right - Number(clip[1])), left: file ? box.left + Number(clip[2]) - file.right : 0};
  });
  expect((await laidOutBox(input)).height).toBe(height);
  expect(got.lines).toBe(0); expect(got.top).toBe(0);
  expect(got.right).toBeGreaterThanOrEqual(-1); expect(got.left).toBeGreaterThanOrEqual(0);
});

test('접은 폴드 344: 일기의 생활 탭 여덟 칸이 다 보이고 [+]는 그 줄 위에 뜬다', async ({page}) => {
  await page.setViewportSize({width: 344, height: 900}); await finger(page);
  await openHome(page); await clickView(page, 'diary');
  const tabs = page.locator('#diaryView [data-menu-sub-tabs="life"] .ds-seg-btn');
  await expect(tabs).toHaveCount(8);
  const plus = await laidOutBox(page.locator('#newDiaryBtn')), row = await laidOutBox(tabs.first());
  expect(plus.y + plus.height).toBeLessThanOrEqual(row.y);
  for (const box of await tabs.evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.left, r.right, el.scrollWidth - el.clientWidth]; }))) {
    expect(box[0]).toBeGreaterThanOrEqual(0); expect(box[1]).toBeLessThanOrEqual(344); expect(box[2]).toBeLessThanOrEqual(1);
  }
});

test('일기 달 넘기기와 달력 머리는 같은 모양', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900}); await openHome(page);
  const look = selector => page.locator(selector).evaluate(el => { const c = getComputedStyle(el); return [c.height, c.borderTopWidth, c.fontSize, c.color]; });
  await clickView(page, 'calendar'); const today = await look('#calendarTodayBtn'), arrow = await look('#prevMonthBtn');
  await clickView(page, 'diary');
  expect(await look('[data-diary-today]')).toEqual(today);
  const mine = await look('[data-diary-prev]'); expect([mine[1], mine[3]]).toEqual([arrow[1], arrow[3]]);
});

// LOOK-다섯가지 ⑤(2026-12-28): 지금 묶음 [노트]가 펼쳐져 묶음 줄과 그 아래 [노트] 줄이 보이고, 다른 화면으로 가면 접혀 묶음 줄만 남는다.
test('펼친 폴드 880: 지금 묶음 [노트]만 펼쳐지고, 고른 표시는 다른 화면으로 가면 사라진다', async ({page}) => {
  await page.setViewportSize({width: 880, height: 900}); await finger(page);
  await openHome(page); await chooseBasketKind(page, 'note');
  const nav = page.locator('#appView > .app-nav');
  const notes = nav.locator(':is(.nav-btn,.nav-sub-btn)').filter({hasText: /^노트$/}).locator('visible=true');
  await expect(notes).toHaveCount(2); await expect(notes.last()).toHaveAttribute('aria-current', /.+/);
  await clickView(page, 'tasks');
  await expect(notes).toHaveCount(1); await expect(nav.locator('.nav-sub-btn[aria-current]:visible')).toHaveText('할 일');
});
