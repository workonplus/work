// CC149-K 홈 열 때 안 밀림: 불러오는 중 뼈대가 다 열린 뒤와 같은 자리를 잡는지(AGENTS.md 4절 '열 때 한 번에 최종 모양').
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';

const ROW = 8; // 반 줄도 안 되게(요청 5426에서 44 → 8로 좁힘: 할 일 뼈대 한 줄이 실제 줄보다 커서 아래가 올라오던 것)
const hold = () => { let free; const wait = new Promise(done => { free = done; }); return {wait, free}; };
const top = (page, selector) => page.evaluate(s => { const el = document.querySelector('#homeView ' + s), r = el?.getBoundingClientRect(); return r && r.height ? Math.round(r.top + window.scrollY) : null; }, selector);
const INPUT = '.journal-line-input, .journal-day textarea', TODO = '.journal-tasks .journal-heading';

for (const [name, width] of [['폰', 412], ['좁은 폰', 344], ['펼친 폴드', 880], ['PC', 1280]]) test.describe(`${name} ${width}`, () => {
  test.use({viewport: {width, height: 900}});
  test('불러오는 중과 다 열린 뒤의 오늘 할 일·오늘 한 일 자리가 그대로(8px 안쪽)', async ({page}) => {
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
