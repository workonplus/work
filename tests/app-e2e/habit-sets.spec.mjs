import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, gotoRepeatDetail, REPEAT_TODAY } from './helpers/repeat-server.mjs';
import { habitNoteServer } from './helpers/habit-note-server.mjs';
// 근력 운동 내용 창의 [운동 넣기](사용자 요청 12/25, docs/design/habit-note.md 2단계). 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const OLD = [E('00000000-0000-4000-8000-0000000000e1', 's', '2026-10-03', 'sets', { exercise: '벤치프레스', sets: [{ kg: 60, reps: 8 }, { kg: 70, reps: 6 }] }), E('00000000-0000-4000-8000-0000000000e2', 's', '2026-10-01', 'sets', { exercise: '스쿼트', sets: [{ kg: 80, reps: 5 }] })];
const win = page => page.locator('#edWindow'), text = page => win(page).locator('.ed-input'), form = page => win(page).locator('.hs-form');
const note = (root, day) => root.locator(`[data-hv-note="${day}"]`);
const field = (page, i, key) => form(page).locator(`[data-hs-row="${i}"] [data-hs="${key}"]`);
async function boot(page, width, height) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: [T('s', '가상 근력', { shape: 'sets', cadence: 'weekly_n', per_week: 3 })], checks: [{ track_id: 's', day: '2026-10-03' }], entries: OLD }), hn = habitNoteServer(page);
  // 새 기록 줄은 실제 서버처럼 uuid 번호를 받는다(글 안의 한 칸은 uuid만 가리킨다).
  await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); await hn.install();
    await page.route(u => u.pathname === '/rest/v1/app_repeat_entries', async route => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
      if (body?.kind !== 'sets' || srv.state.entryFail) return route.fallback();
      const row = E(`00000000-0000-4000-8000-${String(srv.state.entries.length + 1).padStart(12, '0')}`, body.track_id, body.day, 'sets', body.data, { photo: null });
      srv.state.entries.push(row); srv.state.calls.push({ path: '/rest/v1/app_repeat_entries', method: 'POST', query: '', body });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([row]) });
    }); } });
  await page.evaluate(() => window.KPTURouter.go('habits'));
  const root = page.locator('#habitsView'); await expect(root.locator('[data-repeat-card="s"]')).toBeVisible();
  const item = await gotoRepeatDetail(root, 's');
  return { srv, hn, errors, item, live: day => srv.state.entries.filter(e => e.day === day && !e.deleted_at) };
}
const openToday = async f => { await note(f.item, REPEAT_TODAY).click(); };

for (const [w, h] of [[1280, 900], [412, 915], [360, 780], [344, 882]]) {
  test(`${w}: 전에 한 운동 고르기 → 지난번 그대로 → 세트마다 다르게 → 글 안 한 줄 → 눌러 고치기`, async ({ page }) => {
    const f = await boot(page, w, h);
    await openToday(f);
    await win(page).locator('[data-hs-new]').click();
    await expect(form(page).locator('[data-hs="name"]')).toBeFocused();
    await expect(form(page).locator('[data-hs-name]')).toHaveText(['벤치프레스', '스쿼트']);
    await form(page).locator('[data-hs-name="벤치프레스"]').click();
    await expect(form(page).locator('.hs-hint')).toHaveText('60kg×8 · 70kg×6');
    await form(page).locator('[data-hs-last]').click();
    await expect(field(page, 1, 'kg')).toHaveValue('70');
    await form(page).locator('[data-hs-add]').click();
    await field(page, 2, 'reps').fill('5');
    const fit = await form(page).evaluate(el => { const r = el.getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight * 0.6 && document.documentElement.scrollWidth <= innerWidth && [...el.querySelectorAll('.hs-set')].every(s => s.scrollWidth <= s.clientWidth + 1); });
    expect(fit, '폼이 화면 안(자판 위 자리)·한 세트 한 줄').toBe(true);
    await form(page).locator('[type="submit"]').click();
    await expect(form(page)).toHaveCount(0);
    await expect(text(page).locator('[data-workout-open]')).toHaveText('벤치프레스 60kg×8 · 70kg×6 · 70kg×5');
    expect(f.live(REPEAT_TODAY).map(e => e.data)).toEqual([{ exercise: '벤치프레스', sets: [{ kg: 60, reps: 8 }, { kg: 70, reps: 6 }, { kg: 70, reps: 5 }] }]);
    await page.keyboard.type('어깨가 조금 뻐근'); // 넣은 뒤 바로 이어 쓴다
    await expect.poll(() => f.hn.rows[0]?.raw_text.split(/\n+/).filter(Boolean)).toEqual(['벤치프레스 60kg×8 · 70kg×6 · 70kg×5', '어깨가 조금 뻐근']);
    // 눌러 고치기: 맨몸에 더한 무게
    await text(page).locator('[data-workout-open]').click();
    for (const i of [2, 1]) await form(page).locator(`[data-hs-row="${i}"] [data-hs-del]`).click();
    await form(page).locator('[data-hs="name"]').fill('턱걸이');
    await form(page).locator('[data-hs-body]').click();
    await field(page, 0, 'kg').fill('10');
    await field(page, 0, 'reps').press('Enter');
    await expect(text(page).locator('[data-workout-open]')).toHaveText('턱걸이 맨몸+10kg × 8회 × 1세트');
    await expect.poll(() => f.live(REPEAT_TODAY).map(e => e.data)).toEqual([{ exercise: '턱걸이', sets: [{ kg: 10, reps: 8, body: true }] }]);
    await expect.poll(() => f.hn.rows[0].raw_text).toContain('턱걸이 맨몸+10kg × 8회 × 1세트');
    await win(page).locator('[data-close]').click();
    await expect(note(f.item, REPEAT_TODAY)).toContainText('턱걸이 맨몸+10kg');
    expect(f.live(REPEAT_TODAY)).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
}

for (const [w, h] of [[1280, 900], [412, 915]]) {
  test(`${w}: 새 운동 직접 적기(한글 조합 Enter로 저장되지 않음)·빈 칸 알림·맨몸, 뒤로가기는 폼만 닫음`, async ({ page }) => {
    const f = await boot(page, w, h);
    await openToday(f);
    await win(page).locator('[data-hs-new]').click();
    await page.goBack();
    await expect(form(page)).toHaveCount(0); await expect(win(page)).toBeVisible();
    await win(page).locator('[data-hs-new]').click();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: '푸시업', selectionStart: 3, selectionEnd: 3 });
    await form(page).locator('[data-hs="name"]').evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
    expect(f.live(REPEAT_TODAY)).toHaveLength(0);
    await cdp.send('Input.insertText', { text: '푸시업' });
    await form(page).locator('[type="submit"]').click();
    await expect(form(page).locator('.hs-err')).toContainText('무게');
    await expect(field(page, 0, 'kg')).toBeFocused();
    await form(page).locator('[data-hs-body]').click();
    await expect(field(page, 0, 'reps')).toBeFocused();
    await page.keyboard.type('15'); await form(page).locator('[data-hs-add]').click();
    await form(page).locator('[type="submit"]').click();
    await expect(text(page).locator('[data-workout-open]')).toHaveText('푸시업 맨몸 × 15회 × 2세트');
    expect(f.live(REPEAT_TODAY)[0].data).toEqual({ exercise: '푸시업', sets: [{ kg: 0, reps: 15 }, { kg: 0, reps: 15 }] });
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 글에서 뺀 운동은 창을 닫으면 휴지통(되돌리기), 내용을 삭제하면 운동도 함께 갔다 함께 돌아온다`, async ({ page }) => {
    const f = await boot(page, w, h);
    const put = async name => { await win(page).locator('[data-hs-new]').click(); await form(page).locator(`[data-hs-name="${name}"]`).click(); await form(page).locator('[data-hs-last]').click(); await form(page).locator('[type="submit"]').click(); await expect(text(page).locator('[data-workout-open]', { hasText: name })).toBeVisible(); };
    await openToday(f);
    await put('벤치프레스'); await put('스쿼트');
    await expect(text(page).locator('[data-workout]')).toHaveCount(2);
    await text(page).locator('[data-workout-open]', { hasText: '스쿼트' }).click();
    await form(page).locator('[data-hs-drop]').click();
    await expect(text(page).locator('[data-workout]')).toHaveCount(1);
    expect(f.live(REPEAT_TODAY)).toHaveLength(2); // 창이 열려 있는 동안은 ↶로 되돌릴 수 있게 그대로
    await win(page).locator('[data-close]').click();
    await expect.poll(() => f.live(REPEAT_TODAY).map(e => e.data.exercise)).toEqual(['벤치프레스']);
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).click();
    await expect.poll(() => f.live(REPEAT_TODAY).length).toBe(2);
    await note(f.item, REPEAT_TODAY).click();
    await expect(win(page).locator('[data-habit-old]')).toHaveText(/스쿼트/); // 되살린 줄은 글 아래 읽기로
    await win(page).locator('[data-edw-remove]').click();
    await expect.poll(() => f.hn.rows.length).toBe(0);
    await expect.poll(() => f.live(REPEAT_TODAY).map(e => e.data.exercise)).toEqual(['스쿼트']);
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).click();
    await expect.poll(() => f.live(REPEAT_TODAY).map(e => e.data.exercise).sort()).toEqual(['벤치프레스', '스쿼트']);
    await note(f.item, REPEAT_TODAY).click();
    await expect(text(page).locator('[data-workout-open]')).toHaveText(/벤치프레스/);
    expect(f.errors).toEqual([]);
  });
}

test('412: 저장이 안 되면 폼에 말하고 적은 것이 남는다, 휴지통에 간 운동은 글에서 되살린다', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await openToday(f);
  await win(page).locator('[data-hs-new]').click();
  await form(page).locator('[data-hs-name="스쿼트"]').click(); await form(page).locator('[data-hs-last]').click();
  f.srv.state.entryFail = true;
  await form(page).locator('[type="submit"]').click();
  await expect(form(page).locator('.hs-err')).toContainText('저장하지 못했어요');
  await expect(field(page, 0, 'kg')).toHaveValue('80');
  f.srv.state.entryFail = false;
  await form(page).locator('[type="submit"]').click();
  await expect(text(page).locator('[data-workout-open]')).toHaveText('스쿼트 80kg × 5회 × 1세트');
  await expect(win(page).locator('.ed-window-auto')).toHaveText('저장했어요');
  await win(page).locator('[data-close]').click(); await expect(win(page)).toHaveCount(0);
  f.live(REPEAT_TODAY)[0].deleted_at = '2026-10-06T02:00:00Z'; // 다른 기기에서 휴지통으로
  await note(f.item, REPEAT_TODAY).click();
  await text(page).locator('[data-workout-back]').click();
  await expect(text(page).locator('[data-workout-open]')).toHaveText('스쿼트 80kg × 5회 × 1세트');
  expect(f.live(REPEAT_TODAY)).toHaveLength(1);
  expect(f.errors).toEqual([]);
});
