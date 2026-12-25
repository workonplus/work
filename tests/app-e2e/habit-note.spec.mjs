import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, gotoRepeatDetail, REPEAT_TODAY } from './helpers/repeat-server.mjs';
import { habitNoteServer, habitNote } from './helpers/habit-note-server.mjs';
// 습관 › 근력 운동의 그날 내용(사용자 요청 12/25, docs/design/habit-note.md). 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const TRACKS = [T('s', '가상 근력', { shape: 'sets', cadence: 'weekly_n', per_week: 3 }), T('w', '가상 독서', { sort: 1 })];
const CHECKS = ['2026-10-01', '2026-10-03', '2026-10-05'].map(day => ({ track_id: 's', day }));
const NOTES = () => [habitNote('00000000-0000-4000-8000-00000000b001', 's', '2026-10-05', '벤치프레스 다섯 세트\n마지막에 힘들었다'), habitNote('00000000-0000-4000-8000-00000000b002', 's', '2026-09-20', '지난달 데드리프트')];
const OLD = [E('e1', 's', '2026-10-03', 'sets', { exercise: '스쿼트', sets: [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }] })];
const box = page => page.locator('#repeatSheet[open], #repeatPanel');
const win = page => page.locator('#edWindow');
const text = page => win(page).locator('.ed-input');
const note = (root, day) => root.locator(`[data-hv-note="${day}"]`);
const SIZES = [[1280, 900], [412, 915], [360, 780], [344, 882]];

async function boot(page, width, height, { notes = NOTES(), entries = OLD, checks = CHECKS, page: life = false } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, checks, entries }), hn = habitNoteServer(page, notes);
  await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); await hn.install(); } });
  if (life) { await page.evaluate(() => window.KPTURouter.go('habits')); await expect(page.locator('#habitsView [data-repeat-card="s"]')).toBeVisible(); return { srv, hn, errors, root: page.locator('#habitsView') }; }
  await page.locator('#journalRoot [data-repeat-open]').click();
  await expect(box(page)).toHaveCount(1);
  return { srv, hn, errors, root: box(page) };
}
// 날짜 칸 메뉴: PC는 우클릭, 폰은 꾹 누르기
const openCellMenu = async (el, w) => w >= 1100 ? el.click({ button: 'right' }) : (await import('./helpers/finger.mjs')).holdTouch(el);
const type = async (page, words) => { await expect(text(page)).toBeVisible(); await text(page).click(); await page.keyboard.type(words); };
const hangul = async (page, steps) => { const cdp = await page.context().newCDPSession(page); for (const [t, done] of steps) { if (done) await cdp.send('Input.insertText', { text: t }); else await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); } };

for (const [w, h] of SIZES) {
  test(`${w}: 지난 날을 누르면 한 번에 칠해지고 바로 아래 줄로 내용을 적는다 — 쓰는 대로 저장, 뒤로가기 = 보던 달력`, async ({ page }) => {
    const f = await boot(page, w, h), item = await gotoRepeatDetail(f.root, 's');
    // 내용이 있는 날은 점, 줄은 최신 날짜 먼저(오늘은 늘 있고, 한 날은 내용이 없어도 여는 줄이 있다)
    await expect(item.locator('[data-hv-paint="2026-10-05"]')).toHaveAttribute('data-noted', '');
    await expect(item.locator('[data-hv-paint="2026-10-03"]')).not.toHaveAttribute('data-noted', '');
    await expect(item.locator('[data-hv-note]')).toHaveText(['10/6내용 적기', '10/5벤치프레스 다섯 세트', '10/3스쿼트 60kg × 8회 × 2세트', '10/1내용 적기', '9/20지난달 데드리프트']);
    await item.locator('[data-hv-paint="2026-10-02"]').click();
    await expect(item.locator('[data-hv-paint="2026-10-02"]')).toHaveAttribute('aria-label', /함$/);
    await expect(note(item, '2026-10-02')).toContainText('내용 적기');
    await note(item, '2026-10-02').click();
    await expect(win(page)).toBeVisible();
    await expect(win(page).locator('.ed-window-head h2')).toHaveText('가상 근력 10월 2일');
    await expect(win(page).locator('.ed-bar')).toBeVisible(); // 노트와 같은 도구 줄
    await type(page, '풀업 셋째 날');
    await page.keyboard.press('Enter'); await page.keyboard.type('둘째 줄');
    await expect(win(page).locator('.ed-window-auto')).toHaveText('저장했어요');
    await expect.poll(() => f.hn.rows.find(r => r.metadata.habit.day === '2026-10-02')?.raw_text.split(/\n+/)).toEqual(['풀업 셋째 날', '둘째 줄']);
    const made = f.hn.rows.find(r => r.metadata.habit.day === '2026-10-02');
    expect(made).toMatchObject({ kind: 'note', title: '가상 근력 10.2', occurred_at: '2026-10-02T03:00:00.000Z', metadata: { habit: { track: 's', day: '2026-10-02' } } });
    // 창은 화면 안, 옆 넘침 없음
    const fit = await win(page).evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth; });
    expect(fit).toBe(true);
    await page.goBack();
    await expect(win(page)).toHaveCount(0);
    const back = box(page).locator('[data-repeat-item="s"]');
    await expect(back).toHaveCount(1);
    await expect(note(back, '2026-10-02')).toContainText('풀업 셋째 날');
    await expect(back.locator('[data-hv-paint="2026-10-02"]')).toHaveAttribute('data-noted', '');
    // 뒤로가기 차례: 세부 → 카드 목록 → 닫힘
    await page.goBack(); if (w < 1100) { await expect(box(page).locator('[data-repeat-card="s"]')).toBeVisible(); await page.goBack(); await expect(box(page)).toHaveCount(0); }
    expect(f.hn.calls.filter(c => c.m === 'POST')).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
}

for (const [w, h] of [[1280, 900], [412, 915]]) {
  test(`${w}: 카드에서 바로 — 날짜를 누르면 카드 아래 줄이 그날로 바뀌고, 안 칠한 오늘도 적으면 저절로 칠해진다`, async ({ page }) => {
    const f = await boot(page, w, h), card = f.root.locator('[data-repeat-card-item="s"]');
    await expect(note(card, REPEAT_TODAY)).toContainText('내용 적기');
    const y = async () => (await card.locator('.hv-dcal').boundingBox()).height, before = await y();
    await openCellMenu(card.locator('[data-hv-paint="2026-10-05"]'), w); await page.locator('#hrpCellMenu [data-repeat-menu-paint]').click(); // 내용이 있는 날은 줄 메뉴에서 푼다(HV8)
    await expect(note(card, '2026-10-05')).toContainText('벤치프레스 다섯 세트');
    expect(await y()).toBe(before);
    await expect.poll(() => f.srv.state.checks.some(c => c.day === '2026-10-05')).toBe(false);
    expect(f.hn.rows).toHaveLength(2); // 내용은 그대로
    await expect(page.locator('.kptu-notice-text')).toContainText('적어 둔 내용은 그대로예요');
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).click();
    await expect(card.locator('[data-hv-paint="2026-10-05"]')).toHaveAttribute('aria-label', '10/5 함, 내용 있음');
    await f.root.locator('[data-repeat-card="s"]').click();
    const item = f.root.locator('[data-repeat-item="s"]');
    await note(item, REPEAT_TODAY).click();
    await type(page, '오늘 어깨');
    await expect.poll(() => f.srv.state.checks.some(c => c.day === REPEAT_TODAY && c.track_id === 's')).toBe(true);
    await win(page).locator('[data-edw-save]').click();
    await expect(win(page)).toHaveCount(0);
    await expect(box(page).locator(`[data-hv-paint="${REPEAT_TODAY}"]`)).toHaveAttribute('aria-label', '10/6 함, 내용 있음');
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 고치기·삭제·되돌리기, 다 지우고 닫으면 휴지통(되돌리면 지우기 전 글)`, async ({ page }) => {
    const f = await boot(page, w, h, { page: true }), item = await gotoRepeatDetail(f.root, 's');
    await note(item, '2026-10-05').click();
    await expect(text(page)).toContainText('마지막에 힘들었다');
    await text(page).locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' 80kg');
    await win(page).locator('[data-close]').click(); // 기다리지 않고 닫아도 남은 글까지 저장
    await expect(win(page)).toHaveCount(0);
    await expect(note(item, '2026-10-05')).toContainText('벤치프레스 다섯 세트 80kg');
    expect(f.hn.rows.find(r => r.metadata.habit.day === '2026-10-05').raw_text.split(/\n+/)).toEqual(['벤치프레스 다섯 세트 80kg', '마지막에 힘들었다']);
    await note(item, '2026-10-05').click();
    await win(page).locator('[data-edw-remove]').click();
    await expect(win(page)).toHaveCount(0);
    await expect.poll(() => f.hn.rows.length).toBe(1);
    await expect(note(item, '2026-10-05')).toContainText('내용 적기');
    await expect(item.locator('[data-hv-paint="2026-10-05"]')).toHaveAttribute('aria-label', '10/5 함'); // 칠한 날은 그대로
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).click();
    await expect(note(item, '2026-10-05')).toContainText('벤치프레스 다섯 세트 80kg');
    // 다 지운 채 닫기
    await note(item, '2026-10-05').click();
    await text(page).click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Delete');
    await win(page).locator('[data-close]').click();
    await expect.poll(() => f.hn.rows.length).toBe(1);
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).last().click();
    await expect(note(item, '2026-10-05')).toContainText('벤치프레스 다섯 세트 80kg');
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 한글 조합 중 저장이 돌아도 글자가 깨지지 않는다(느린 저장)`, async ({ page }) => {
    const f = await boot(page, w, h, { page: true }), item = await gotoRepeatDetail(f.root, 's');
    await note(item, REPEAT_TODAY).click();
    await expect(text(page)).toBeVisible(); await text(page).click();
    let free; f.hn.wait = new Promise(done => { free = done; });
    await hangul(page, [['ㄱ'], ['그'], ['근'], ['근', true], ['ㄹ'], ['려'], ['력', true]]);
    await expect(win(page).locator('.ed-window-auto')).toHaveText('저장 중…');
    await hangul(page, [['ㅇ'], ['우'], ['운']]);
    f.hn.wait = null; free();
    await page.waitForTimeout(1200); // 조합이 열린 채 저장이 끝난다
    await hangul(page, [['운', true], ['ㄷ'], ['도'], ['동', true]]);
    await expect(text(page)).toHaveText('근력운동');
    await expect.poll(() => f.hn.rows.find(r => r.metadata.habit.day === REPEAT_TODAY)?.raw_text).toBe('근력운동');
    expect(f.hn.rows.filter(r => r.metadata.habit.day === REPEAT_TODAY)).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 저장이 안 되면 말하고, 닫아도 쓴 글을 되찾는 줄이 남는다`, async ({ page }) => {
    const f = await boot(page, w, h, { page: true }), item = await gotoRepeatDetail(f.root, 's');
    f.hn.fail = true;
    await note(item, REPEAT_TODAY).click();
    await type(page, '놓치면 안 되는 글');
    await expect(win(page).locator('.ed-window-status')).toContainText('저장하지 못했어요');
    await win(page).locator('[data-close]').click();
    const kept = page.locator('[data-notice="kept-mine"]');
    await expect(kept).toContainText('가상 근력 10월 6일');
    expect(f.hn.rows).toHaveLength(2);
    f.hn.fail = false;
    await kept.getByRole('button', { name: '내 글로 저장' }).click();
    await expect.poll(() => f.hn.rows.find(r => r.metadata.habit.day === REPEAT_TODAY)?.raw_text).toBe('놓치면 안 되는 글');
    await expect(note(item, REPEAT_TODAY)).toContainText('놓치면 안 되는 글');
    await expect(kept).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

// 이슈 #5215(2026-12-26): 내용이 있는 날을 누르면 칠이 지워지던 것 — 그날 내용을 연다. 내용이 없는 날은 그대로 한 번에 칠하기 ↔ 지우기.
for (const [w, h] of [[1280, 900], [412, 915], [344, 882]]) {
  test(`${w}: 내용이 있는 날은 누르면 내용이 열리고 칠은 그대로, 했음 풀기는 메뉴에서(되돌리기)`, async ({ page }) => {
    const f = await boot(page, w, h, { page: true }), card = f.root.locator('[data-repeat-card-item="s"]'), menu = page.locator('#hrpCellMenu');
    const has = day => f.srv.state.checks.some(c => c.track_id === 's' && c.day === day), cell = (root, day) => root.locator(`[data-hv-paint="${day}"]`);
    const menuOf = async (root, day) => { await openCellMenu(cell(root, day), w); await expect(menu).toBeVisible(); };
    await cell(card, '2026-10-05').click();
    await expect(text(page)).toContainText('벤치프레스 다섯 세트');
    expect(has('2026-10-05')).toBe(true);
    await page.goBack(); await expect(win(page)).toHaveCount(0);
    await expect(cell(card, '2026-10-05')).toHaveAttribute('aria-label', '10/5 함, 내용 있음');
    // 내용이 없는 날은 한 번에
    await cell(card, '2026-10-01').click(); await expect.poll(() => has('2026-10-01')).toBe(false);
    await cell(card, '2026-10-01').click(); await expect.poll(() => has('2026-10-01')).toBe(true);
    await expect(win(page)).toHaveCount(0);
    // 세부 달력도 같다
    const item = await gotoRepeatDetail(f.root, 's');
    await cell(item, '2026-10-05').click(); await expect(text(page)).toContainText('마지막에 힘들었다');
    await page.goBack(); await expect(win(page)).toHaveCount(0);
    // 했음 풀기 → 되돌리기 → 다시 풀고 메뉴 [했음]
    await menuOf(item, '2026-10-05'); await menu.locator('button', { hasText: '했음 풀기' }).click();
    await expect.poll(() => has('2026-10-05')).toBe(false);
    await expect(cell(item, '2026-10-05')).toHaveAttribute('aria-label', '10/5 안 함, 내용 있음');
    expect(f.hn.rows).toHaveLength(2); // 내용은 그대로
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).last().click();
    await expect.poll(() => has('2026-10-05')).toBe(true);
    await menuOf(item, '2026-10-05'); await menu.locator('button', { hasText: '했음 풀기' }).click(); await expect.poll(() => has('2026-10-05')).toBe(false);
    await menuOf(item, '2026-10-05'); await menu.getByRole('button', { name: '했음', exact: true }).click(); await expect.poll(() => has('2026-10-05')).toBe(true);
    // 내용을 삭제하면 그날도 다시 한 번에 칠하기 ↔ 지우기
    await menuOf(item, '2026-10-05'); await menu.locator('[data-repeat-menu-drop]').click(); await expect.poll(() => f.hn.rows.length).toBe(1);
    await cell(item, '2026-10-05').click(); await expect.poll(() => has('2026-10-05')).toBe(false);
    await expect(win(page)).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

test('412: 다른 기기에서 바뀐 글은 묻기 전에 덮지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { page: true }), item = await gotoRepeatDetail(f.root, 's'), id = NOTES()[0].id;
  await note(item, '2026-10-05').click();
  await expect(text(page)).toContainText('벤치프레스');
  f.hn.edit(id, '다른 기기에서 고친 글');
  await text(page).click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.type(' 내 글');
  const ask = page.getByRole('button', { name: '내 글로 저장' });
  await expect(ask).toBeVisible();
  expect(f.hn.rows.find(r => r.id === id).raw_text).toBe('다른 기기에서 고친 글');
  await ask.click();
  await expect.poll(() => f.hn.rows.find(r => r.id === id).raw_text.split(/\n+/)).toEqual(['벤치프레스 다섯 세트', '마지막에 힘들었다 내 글']);
  expect(f.errors).toEqual([]);
});

test('412: 삭제한 날에 다시 적어도 새로 저장되고, 옛 무게·횟수 기록은 창 아래 읽기로만 보인다', async ({ page }) => {
  const f = await boot(page, 412, 915, { page: true }), item = await gotoRepeatDetail(f.root, 's');
  for (const words of ['처음 적은 글', '다시 적은 글']) {
    await note(item, '2026-10-03').click();
    await expect(win(page).locator('[data-habit-old]')).toHaveText('스쿼트 60kg × 8회 × 2세트');
    await type(page, words);
    await win(page).locator('[data-close]').click();
    await expect(note(item, '2026-10-03')).toContainText(words);
    if (words.startsWith('처음')) {
      await note(item, '2026-10-03').click(); await win(page).locator('[data-edw-remove]').click();
      await expect(note(item, '2026-10-03')).toContainText('스쿼트');
    }
  }
  expect(f.hn.rows.filter(r => r.metadata.habit.day === '2026-10-03').map(r => r.raw_text)).toEqual(['다시 적은 글']);
  expect(f.srv.state.entries).toHaveLength(1); expect(f.srv.state.entries[0].deleted_at).toBe(null);
  expect(f.errors).toEqual([]);
});

test('1280: 처음 적는 날에 사진을 넣으면 그날 노트에 올라가고, 올리는 중에 닫아도 글에 남는다', async ({ page }) => {
  const f = await boot(page, 1280, 900, { page: true }), item = await gotoRepeatDetail(f.root, 's');
  await note(item, REPEAT_TODAY).click();
  await type(page, '기구 사진');
  await expect(win(page).locator('.ed-window-auto')).toHaveText('저장했어요');
  let free; f.hn.uploadWait = new Promise(done => { free = done; });
  await text(page).evaluate(async el => { // 붙여 넣은 그림 한 장
    const c = document.createElement('canvas'); c.width = c.height = 8; const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'gym.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(win(page).locator('.ed-input img')).toHaveCount(1);
  await win(page).locator('[data-close]').click();
  await expect(win(page)).toHaveCount(0);
  free();
  await expect.poll(() => JSON.stringify(f.hn.rows.find(r => r.metadata.habit.day === REPEAT_TODAY)?.doc)).toContain('drive:drv_1');
  expect(f.errors).toEqual([]);
});

test('412: 날짜 칸 꾹 누르기 메뉴에 내용 열기·삭제, 기록 없는 날은 내용 적기만', async ({ page }) => {
  const { holdTouch } = await import('./helpers/finger.mjs');
  const f = await boot(page, 412, 915, { page: true }), item = await gotoRepeatDetail(f.root, 's'), menu = page.locator('#hrpCellMenu');
  await holdTouch(item.locator('[data-hv-paint="2026-10-02"]'));
  await expect(menu.locator('button')).toHaveText(['내용 적기']);
  await page.keyboard.press('Escape');
  await holdTouch(note(item, '2026-10-05'));
  await expect(menu.locator('button')).toHaveText(['내용 열기', '노트로', '했음 풀기', '내용 삭제']);
  await menu.locator('[data-repeat-menu-drop]').click();
  await expect.poll(() => f.hn.rows.length).toBe(1);
  expect(f.errors).toEqual([]);
});

test('1280: 내용은 노트 목록에 없고, 찾기에서 열면 습관 화면이 그 내용을 연다', async ({ page }) => {
  const f = await boot(page, 1280, 900);
  await page.keyboard.press('Escape'); await expect(box(page)).toHaveCount(0);
  for (const [i, day] of [[0, '10월 5일'], [1, '9월 20일']]) { // 처음은 다른 화면에서, 다음은 습관 화면에서
    await page.evaluate(async id => { const m = await import('./source-open.js'); await m.openNote(id); }, NOTES()[i].id);
    await expect(win(page).locator('.ed-window-head h2')).toHaveText(`가상 근력 ${day}`);
    await win(page).locator('[data-close]').click();
    await expect(win(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe(i ? 'habits' : 'home'); // 닫으면 누른 화면으로
    if (!i) { await page.evaluate(() => window.KPTURouter.go('habits')); await expect(page.locator('#habitsView [data-repeat-card="s"]')).toBeVisible(); }
  }
  const split = await page.evaluate(async rows => { const m = await import('./life-folders.mjs'); return m.splitLife(rows, []); }, [...NOTES(), { id: 'n', metadata: {} }]);
  expect(split.notes.map(n => n.id)).toEqual(['n']); expect(split.life.map(x => x.kind)).toEqual(['habits', 'habits']);
  expect(f.errors).toEqual([]);
});
