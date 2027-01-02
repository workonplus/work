import { test, expect } from '@playwright/test';
import { plantAsks, asksFor, line, sheet, cell, cells, notice } from './helpers/plant-asks-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';
import { holdTouch } from './helpers/finger.mjs';
import { touchDrag } from './helpers/touch-drag.mjs';
import { row } from './helpers/plants-server.mjs';

// PLANTFIND ②(요청 #4187, 사용자 2026-12-20 "이것도 조팝나무 아니에요?"): 식물 상세 맨 아래 '이 식물 같은 사진 n장' → 묻는 판 [맞아요]/[아니에요].
// 물음이 없으면 줄 없음·알림 없음, 저절로 넣지 않음, 맞아요 = 찍은 날 기록, 아니에요 = 다시 안 물음, 되돌리기, 여러 장, 대표 사진과 나란히. 가짜 서버·가짜 그림만.
const SIZES = [['폰 412', 412, 860], ['폴드 펼침 690', 690, 840], ['PC 1280', 1280, 900]];
const detail = page => page.locator('#plantsView [data-lw-detail]');
const big = page => sheet(page).locator('[data-pa-big]');
const askSheet = async page => { await line(page).click(); await expect(cells(page).first()).toBeVisible(); };
const yes = (page, n) => cell(page, n).locator('[data-pa-yes]').click(), no = (page, n) => cell(page, n).locator('[data-pa-no]').click();
const askedDays = srv => srv.live(U(201)).filter(r => r.photo_files.some(f => f.startsWith('up'))).map(r => [r.day, r.photo_files.filter(f => f.startsWith('up')).length]).sort();
const over = page => page.evaluate(() => { const p = document.querySelector('#plantAskSheet'), r = p.getBoundingClientRect(), out = [...p.querySelectorAll('button,img,b,span')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > r.right + 1 || q.left < r.left - 1); }).length; return Math.max(document.documentElement.scrollWidth - innerWidth, p.scrollWidth - p.clientWidth, out * 100); });

for (const [label, width, height] of SIZES) test.describe(label, () => {
  test('한 줄 → 격자: [맞아요]는 찍은 날 기록, [아니에요]는 다시 안 물음, 각각 되돌리기', async ({ page }) => {
    const srv = await plantAsks(page, { width, height }); await srv.open();
    await expect(line(page)).toContainText('이 식물 같은 사진 5장');
    expect(await detail(page).evaluate(el => el.lastElementChild.matches('[data-lp-ask]'))).toBe(true);
    await askSheet(page); await expect(cells(page)).toHaveCount(5); expect(await over(page)).toBeLessThanOrEqual(1);
    expect(srv.s.uploads).toBe(0); expect(srv.states()).toEqual({ OD01: 'ask', OD02: 'ask', OD03: 'ask', OD04: 'ask', OD05: 'ask' }); // 열기만 해서는 아무것도 안 바뀜
    await no(page, 2); await expect(cells(page)).toHaveCount(4); await expect(notice(page)).toContainText('1장은 이 식물로 다시 묻지 않아요'); expect(srv.states().OD02).toBe('no');
    await notice(page).getByRole('button', { name: '되돌리기' }).click(); await expect(cells(page)).toHaveCount(5); expect(srv.states().OD02).toBe('ask');
    expect(await cells(page).evaluateAll(els => els.map(e => e.dataset.paCell))).toEqual(['OD01', 'OD02', 'OD03', 'OD04', 'OD05']); // 제자리로
    await yes(page, 3); await expect(cells(page)).toHaveCount(4); await expect(notice(page)).toContainText('가상 몬스테라에 넣었어요');
    expect(askedDays(srv)).toEqual([['2026-09-30', 1]]); expect(srv.states().OD03).toBe('yes');
    expect(Object.values(srv.row(U(201)).metadata.plant_photos)).toEqual(['onedrive:OD03']); expect(srv.row(U(201)).attachments.at(-1)).toMatchObject({ file_name: 'shot03.jpg', taken_at: srv.q.shots[2].taken_at });
    await notice(page).getByRole('button', { name: '되돌리기' }).click(); await expect(notice(page)).toContainText('되돌렸어요');
    await expect(cells(page)).toHaveCount(5); expect(askedDays(srv)).toEqual([]); expect(srv.states().OD03).toBe('ask');
    expect(srv.row(U(201)).attachments.map(f => f.drive_file_id)).toEqual(['f1', 'f2']); expect(srv.row(U(201)).metadata.plant_photos).toBeUndefined();
    expect(srv.errors).toEqual([]);
  });

  test('크게 보기: 대표 사진과 나란히, 앞뒤로, 답하면 다음 장, 뒤로가기는 격자 → 판 → 상세 한 겹씩', async ({ page }) => {
    const srv = await plantAsks(page, { width, height }); await srv.open(); await askSheet(page);
    await cell(page, 2).locator('[data-pa-pic]').click(); await expect(big(page).locator('figure')).toHaveCount(2);
    const boxes = await big(page).locator('figure').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), Math.round(r.left)]; }));
    expect(boxes[0][0]).toBe(boxes[1][0]); expect(Math.abs(boxes[0][1] - boxes[1][1])).toBeLessThanOrEqual(1); expect(boxes[0][2]).toBeLessThan(boxes[1][2]); expect(await over(page)).toBeLessThanOrEqual(1);
    await expect(big(page).locator('figcaption')).toHaveText(['대표 사진', '2026. 10. 1. (목)']); await expect(sheet(page).locator('[data-pa-head] b')).toHaveText('2 / 5');
    await big(page).locator('[data-pa-this] button').click(); await expect(big(page).locator('figure:visible')).toHaveCount(1); await big(page).locator('[data-pa-this] button').click(); await expect(big(page).locator('figure:visible')).toHaveCount(2);
    await big(page).locator('[data-pa-step="1"]').click(); await expect(sheet(page).locator('[data-pa-head] b')).toHaveText('3 / 5');
    await big(page).locator('[data-pa-no]').click(); await expect(sheet(page).locator('[data-pa-head] b')).toHaveText('3 / 4'); await expect(big(page).locator('[data-pa-no]')).toHaveAttribute('data-pa-no', 'OD04');
    await page.goBack(); await expect(cells(page)).toHaveCount(4); await expect(cells(page).first()).toBeVisible(); await expect(big(page)).toBeHidden();
    await page.goBack(); await expect(sheet(page)).toHaveCount(0); await expect(detail(page)).toBeVisible(); await expect(line(page)).toContainText('4장');
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(page.locator('#plantsView')).toBeVisible(); expect(srv.errors).toEqual([]);
  });

  test('여러 장 선택: [선택]·전체 선택 → [맞아요] 한 번에, 날짜마다 기록 하나, 한 번에 되돌리기', async ({ page }) => {
    const srv = await plantAsks(page, { width, height }); await srv.open(); await askSheet(page);
    const count = sheet(page).locator('.kptu-sb-count'), many = v => sheet(page).locator(`[data-pa-many="${v}"]`);
    await sheet(page).locator('[data-pa-pick]').click(); await expect(many('yes')).toBeDisabled();
    for (const n of [1, 3, 4]) await cell(page, n).locator('[data-pa-pic]').click(); await expect(count).toHaveText('3개 선택'); await cell(page, 1).locator('[data-pa-pic]').click(); await expect(count).toHaveText('2개 선택');
    await page.goBack(); await expect(count).toHaveCount(0); await expect(cells(page)).toHaveCount(5); // 뒤로가기 = 선택만 끝
    await sheet(page).locator('[data-pa-pick]').click(); await sheet(page).locator('[data-pa-all]').click(); await expect(count).toHaveText('5개 선택'); await cell(page, 5).locator('[data-pa-pic]').click();
    expect(await over(page)).toBeLessThanOrEqual(1); await many('yes').click();
    await expect(cells(page)).toHaveCount(1); await expect(notice(page)).toContainText('가상 몬스테라에 4장 넣었어요');
    expect(askedDays(srv)).toEqual([['2026-09-30', 2], ['2026-10-01', 2]]); expect(srv.states()).toEqual({ OD01: 'yes', OD02: 'yes', OD03: 'yes', OD04: 'yes', OD05: 'ask' });
    await notice(page).getByRole('button', { name: '되돌리기' }).click(); await expect(cells(page)).toHaveCount(5); await expect.poll(() => [askedDays(srv), Object.values(srv.states())]).toEqual([[], Array(5).fill('ask')]);
    await sheet(page).locator('[data-pa-pick]').click(); await sheet(page).locator('[data-pa-all]').click(); await many('no').click();
    await expect(sheet(page)).toHaveCount(0); await expect(line(page)).toHaveCount(0); await expect.poll(() => Object.values(srv.states())).toEqual(Array(5).fill('no')); // 다 답하면 판이 닫히고 줄도 사라짐
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(page.locator('#plantsView')).toBeVisible(); // 남은 빈 겹 없음
    expect(srv.errors).toEqual([]);
  });
});

test.describe('폰 412', () => {
  test('물음이 없는 식물·표가 아직 없는 서버: 줄도 알림도 없고 원드라이브에 묻지 않는다', async ({ page }) => {
    const srv = await plantAsks(page); await srv.open(202); await expect.poll(() => srv.q.reads).toBe(1);
    await page.waitForTimeout(300); await expect(line(page)).toHaveCount(0); await expect(notice(page)).toHaveCount(0); expect(srv.q.lib).toBe(0); expect(srv.errors).toEqual([]);
  });
  test('표가 아직 없으면(DB 적용 전) 식물 화면은 그대로다', async ({ page }) => {
    const srv = await plantAsks(page, { noTable: true }); await srv.open(); await page.waitForTimeout(300);
    await expect(line(page)).toHaveCount(0); await expect(notice(page)).toHaveCount(0); expect(srv.errors).toEqual([]);
  });
  test('원드라이브에서 사라진 사진·이미 든 사진·아니라고 한 사진은 묻지 않는다, 다른 식물 물음은 섞이지 않는다', async ({ page }) => {
    const asks = [...asksFor(5), { note_id: U(203), item_key: 'OD05', score: .5, state: 'ask' }]; asks[0].state = 'no'; asks[1].item_key = 'OD99';
    const { plants } = await import('./helpers/plants-server.mjs'), notes = plants(); notes[0].metadata = { ...notes[0].metadata, plant_photos: { f1: 'onedrive:OD03' } };
    const srv = await plantAsks(page, { asks, notes }); await srv.open(); await expect(line(page)).toContainText('2장'); await askSheet(page);
    expect(await cells(page).evaluateAll(els => els.map(e => e.dataset.paCell))).toEqual(['OD04', 'OD05']); expect(srv.errors).toEqual([]);
  });
  test('그날 기록이 있으면 거기에 더하고, 되돌리면 원래 기록만 남는다', async ({ page }) => {
    const srv = await plantAsks(page, { rows: [row(1, U(201), '2026-10-01', { memo: '원래 글', photo_files: ['f2'] })] }); await srv.open(); await askSheet(page);
    await yes(page, 1); await expect(notice(page)).toContainText('넣었어요'); expect(srv.live(U(201)).map(r => [r.memo, r.photo_files.length])).toEqual([['원래 글', 2]]);
    await notice(page).getByRole('button', { name: '되돌리기' }).click(); await expect(notice(page)).toContainText('되돌렸어요');
    expect(srv.live(U(201)).map(r => [r.memo, r.marks, r.photo_files])).toEqual([['원래 글', ['water'], ['f2']]]); expect(srv.errors).toEqual([]);
  });
  test('못 넣은 사진은 물음으로 돌아오고 [다시], 답 저장이 실패하면 올린 사본·기록도 남기지 않는다', async ({ page }) => {
    const srv = await plantAsks(page); srv.q.failPhoto.add('OD01'); await srv.open(); await askSheet(page);
    await sheet(page).locator('[data-pa-pick]').click(); for (const n of [1, 3]) await cell(page, n).locator('[data-pa-pic]').click(); await sheet(page).locator('[data-pa-many="yes"]').click();
    await expect(notice(page)).toContainText('1장은 넣지 못했어요'); await expect(cells(page)).toHaveCount(4); expect(srv.states()).toMatchObject({ OD01: 'ask', OD03: 'yes' });
    srv.q.failPhoto.clear(); await notice(page).getByRole('button', { name: '다시' }).click(); await expect(cells(page)).toHaveCount(3); await expect.poll(() => srv.states().OD01).toBe('yes');
    await expect(notice(page)).toContainText('넣었어요'); const before = srv.row(U(201)).attachments.length, days = askedDays(srv);
    srv.q.fail.add('yes'); await yes(page, 2); await expect(notice(page)).toContainText('넣지 못했어요'); await expect(cells(page)).toHaveCount(3); expect(srv.row(U(201)).attachments.length).toBe(before); expect(askedDays(srv)).toEqual(days);
    srv.q.fail.add('no'); await no(page, 5); await expect(notice(page)).toContainText('답을 저장하지 못했어요'); await expect(cells(page)).toHaveCount(3); expect(srv.errors).toEqual([]);
  });
  test('물음 300장: 열리고, 답한 칸만 빠지며 보던 자리는 그대로, 한 번에 45장 맞아요', async ({ page }) => {
    const srv = await plantAsks(page, { count: 300 }); await srv.open(); await expect(line(page)).toContainText('300장'); expect(srv.q.lib).toBe(2);
    await askSheet(page); await expect(cells(page)).toHaveCount(300);
    await cell(page, 100).scrollIntoViewIfNeeded(); const top = () => sheet(page).evaluate(el => el.scrollTop), at = await top(); expect(at).toBeGreaterThan(1000);
    await no(page, 101); await expect(cells(page)).toHaveCount(299); expect(Math.abs(await top() - at)).toBeLessThan(3);
    await sheet(page).locator('[data-pa-pick]').click(); await cell(page, 1).locator('[data-pa-pic]').click(); await cell(page, 45).locator('[data-pa-pic]').click({ modifiers: ['Shift'] });
    await expect(sheet(page).locator('.kptu-sb-count')).toHaveText('45개 선택'); await sheet(page).locator('[data-pa-many="yes"]').click();
    await expect(notice(page)).toContainText('45장 넣었어요', { timeout: 20000 }); await expect(cells(page)).toHaveCount(254);
    expect(askedDays(srv).reduce((n, [, c]) => n + c, 0)).toBe(45); expect(new Set(askedDays(srv).map(([d]) => d)).size).toBe(askedDays(srv).length); expect(srv.errors).toEqual([]);
  });
  test('앱을 껐다 켜도 답이 남고, 크게 보던 중 바탕을 눌러 닫아도 뒤로가기가 어긋나지 않는다', async ({ page }) => {
    const srv = await plantAsks(page); await srv.open(); await askSheet(page); await no(page, 1); await expect.poll(() => srv.states().OD01).toBe('no');
    await cell(page, 2).locator('[data-pa-pic]').click(); await expect(big(page)).toBeVisible(); await page.mouse.click(200, 5);
    await expect(sheet(page)).toHaveCount(0); await expect(line(page)).toContainText('4장'); await page.waitForTimeout(200); await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(page.locator('#plantsView')).toBeVisible();
    await page.reload(); await page.locator(`#plantsView [data-lw-open="${U(201)}"]`).click(); await expect(line(page)).toContainText('4장'); expect(srv.errors).toEqual([]);
  });
});
test.describe('폰 손가락', () => {
  test.use({ hasTouch: true });
  test('꾹 누르면 그 사진부터 선택', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 860 }); const srv = await plantAsks(page); await srv.open(); await askSheet(page);
    await cell(page, 2).locator('[data-pa-pic]').click({ trial: true }); // 판이 다 올라온 뒤
    const b = await cell(page, 2).locator('[data-pa-pic]').boundingBox(), cdp = await page.context().newCDPSession(page), point = [{ x: b.x + 20, y: b.y + 20 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point }); await page.waitForTimeout(650); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(sheet(page).locator('.kptu-sb-count')).toHaveText('1개 선택'); await expect(cell(page, 2).locator('[data-pa-pic]')).toHaveAttribute('aria-pressed', 'true'); await expect(big(page)).toBeHidden();
    await cell(page, 3).locator('[data-pa-pic]').tap(); await expect(sheet(page).locator('.kptu-sb-count')).toHaveText('2개 선택'); expect(srv.errors).toEqual([]);
  });
  test('꾹 눌러 아래로 끌면 지나간 사진까지 선택되고 판은 닫히지 않는다, 선택 중 새로 꾹 눌러 끌어도 더하기', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 860 }); const srv = await plantAsks(page); await srv.open(); await askSheet(page);
    await cell(page, 1).locator('[data-pa-pic]').click({ trial: true }); const pic = n => cell(page, n).locator('[data-pa-pic]'), count = sheet(page).locator('.kptu-sb-count');
    await touchDrag(page, pic(1), pic(4), { hold: 650, armed: () => expect(count).toHaveText('1개 선택') }); await expect(count).toHaveText('4개 선택'); await expect(pic(5)).toHaveAttribute('aria-pressed', 'false');
    await touchDrag(page, pic(5), null, { hold: 650 }); await expect(count).toHaveText('5개 선택'); await expect(sheet(page)).toBeVisible(); await expect(big(page)).toBeHidden(); expect(srv.errors).toEqual([]);
  });
  // 화면이 바쁘면 브라우저는 밀린 0.5초 예약보다 손 뗌을 먼저 처리한다. 그 차례를 늘 같게 만들려고 0.5초 예약만 늦춘다(pcm2-hold-menu.spec.mjs와 같은 방법).
  test('화면이 바빠 손 뗌이 먼저 처리돼도 꾹 누르면 선택, 짧게 누르면 크게 보기', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 860 }); const srv = await plantAsks(page); await srv.open(); await askSheet(page);
    await page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (fn, wait, ...rest) => real(fn, wait === 500 ? 2500 : wait, ...rest); });
    const count = sheet(page).locator('.kptu-sb-count'); await holdTouch(cell(page, 2).locator('[data-pa-pic]'));
    await expect(count).toHaveText('1개 선택'); await expect(cell(page, 2).locator('[data-pa-pic]')).toHaveAttribute('aria-pressed', 'true'); await expect(big(page)).toBeHidden();
    await page.goBack(); await expect(count).toHaveCount(0); await cell(page, 2).locator('[data-pa-pic]').tap(); await expect(big(page)).toBeVisible(); await expect(count).toHaveCount(0); expect(srv.errors).toEqual([]);
  });
});
test('PC 키: Ctrl·Shift+누름, Ctrl+A, ←→, Esc는 한 겹씩', async ({ page }) => {
  const srv = await plantAsks(page, { width: 1280, height: 900 }); await srv.open(); await askSheet(page); const count = sheet(page).locator('.kptu-sb-count');
  await cell(page, 1).locator('[data-pa-pic]').click({ modifiers: ['Control'] }); await expect(count).toHaveText('1개 선택'); await cell(page, 4).locator('[data-pa-pic]').click({ modifiers: ['Shift'] }); await expect(count).toHaveText('4개 선택');
  await page.keyboard.press('Control+a'); await expect(count).toHaveText('5개 선택'); await page.keyboard.press('Escape'); await expect(count).toHaveCount(0); await expect(sheet(page)).toBeVisible();
  await cell(page, 1).locator('[data-pa-pic]').click(); await page.keyboard.press('ArrowRight'); await expect(sheet(page).locator('[data-pa-head] b')).toHaveText('2 / 5'); await page.keyboard.press('ArrowLeft'); await expect(sheet(page).locator('[data-pa-head] b')).toHaveText('1 / 5');
  await page.keyboard.press('Escape'); await expect(cells(page).first()).toBeVisible(); await page.keyboard.press('Escape'); await expect(sheet(page)).toHaveCount(0); expect(srv.errors).toEqual([]);
});
