// CC149-K 홈 열 때 안 밀림: 불러오는 중 뼈대가 다 열린 뒤와 같은 자리를 잡는지(AGENTS.md 4절 '열 때 한 번에 최종 모양').
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';

const ROW = 44; // 한 줄(누르는 자리) 높이
const hold = () => { let free; const wait = new Promise(done => { free = done; }); return {wait, free}; };
const top = (page, selector) => page.evaluate(s => { const el = document.querySelector('#homeView ' + s), r = el?.getBoundingClientRect(); return r && r.height ? Math.round(r.top + window.scrollY) : null; }, selector);
const INPUT = '.journal-line-input, .journal-day textarea', TODO = '.journal-tasks .journal-heading';

for (const [name, width] of [['폰', 412], ['좁은 폰', 344], ['펼친 폴드', 880], ['PC', 1280]]) test.describe(`${name} ${width}`, () => {
  test.use({viewport: {width, height: 900}});
  test('불러오는 중과 다 열린 뒤의 오늘 할 일·오늘 한 일 자리가 한 줄 안쪽', async ({page}) => {
    const gate = hold();
    await openHome(page, {holds: {'google-tasks': gate.wait, 'google-calendar': gate.wait, app_project_milestones: gate.wait}});
    await expect(page.locator('#homeView [data-journal-sheet-wait]').first()).toBeAttached();
    const before = {todo: await top(page, TODO), input: await top(page, INPUT)};
    gate.free();
    await expect(page.locator('#homeView .journal-tasks .journal-task-item').first()).toBeVisible();
    await expect(page.locator('#homeView [data-journal-dday]')).toBeVisible();
    await expect(page.locator('#homeView .journal-day [data-wait]:visible')).toHaveCount(0);
    const after = {todo: await top(page, TODO), input: await top(page, INPUT)};
    expect(before.input).not.toBeNull();
    expect(Math.abs(after.todo - before.todo), `오늘 할 일 ${before.todo} → ${after.todo}`).toBeLessThan(ROW);
    expect(Math.abs(after.input - before.input), `오늘 한 일 ${before.input} → ${after.input}`).toBeLessThan(ROW);
  });
});

test.describe('지난번 줄 수를 따른다', () => {
  test.use({viewport: {width: 412, height: 900}});
  test('다가오는 일이 없는 계정은 두 번째부터 그 자리를 비워 두지 않는다', async ({page}) => {
    const holds = {};
    await openHome(page, {holds, milestones: false});
    const input = page.locator('#homeView ' + INPUT).first(), wait = page.locator('#homeView [data-journal-sheet-wait]');
    await expect(page.locator('#homeView [data-today-sheet]')).toBeVisible();
    await expect(wait).toHaveCount(0);
    await expect(input).toBeVisible();
    const done = await top(page, INPUT);
    const gate = hold();
    for (const key of ['google-tasks', 'google-calendar', 'app_project_milestones']) holds[key] = gate.wait;
    await page.reload();
    await expect(wait).toBeVisible();
    await expect(page.locator('#homeView [data-journal-dday-wait]')).toHaveCount(0);
    expect(Math.abs(await top(page, INPUT) - done)).toBeLessThan(ROW / 2);
    // 남기는 것은 줄 개수뿐이다(제목·내용 없음).
    expect(await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes('home-rows-v1')).map(([, v]) => v))).toEqual(['2,0,1,1']);
    gate.free();
  });
});
