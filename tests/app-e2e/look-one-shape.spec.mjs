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

test('접은 폴드 344: 일기의 생활 탭 일곱 칸이 [+] 앞에 다 보인다', async ({page}) => {
  await page.setViewportSize({width: 344, height: 900}); await finger(page);
  await openHome(page); await clickView(page, 'diary');
  const tabs = page.locator('#diaryView [data-menu-sub-tabs="life"] .ds-seg-btn');
  await expect(tabs).toHaveCount(7);
  const plus = await laidOutBox(page.locator('#newDiaryBtn'));
  for (const box of await tabs.evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.left, r.right, el.scrollWidth - el.clientWidth]; }))) {
    expect(box[0]).toBeGreaterThanOrEqual(0); expect(box[1]).toBeLessThanOrEqual(plus.x); expect(box[2]).toBeLessThanOrEqual(1);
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

test('펼친 폴드 880: 왼쪽 메뉴에 노트는 한 번, 고른 표시는 칸 머리에', async ({page}) => {
  await page.setViewportSize({width: 880, height: 900}); await finger(page);
  await openHome(page); await chooseBasketKind(page, 'note');
  const nav = page.locator('#appView > .app-nav');
  await expect(nav.locator(':is(.nav-btn,.nav-sub-btn)').filter({hasText: /^노트$/}).locator('visible=true')).toHaveCount(1);
  const head = nav.locator('.nav-btn[data-menu-id="note"]');
  await expect.poll(() => head.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  // 숨긴 [노트] 줄의 일은 머리가 맡는다: 보드에서 누르면 노트 목록으로 돌아온다.
  const list = page.locator('.nv-switch[data-nv-group="note"]').locator('visible=true');
  await nav.locator('[data-read-bar-item="board"]').click(); await expect(list).toHaveCount(0);
  await head.click(); await expect(list).toHaveCount(1);
  await clickView(page, 'tasks');
  await expect.poll(() => head.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});
