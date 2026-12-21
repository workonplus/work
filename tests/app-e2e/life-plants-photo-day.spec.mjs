import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, plants, row, logs, TODAY } from './helpers/plants-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';
import { takenJpeg } from './helpers/taken-jpeg.mjs';

// 식물 사진 기록은 사진 찍은 날로(요청 #4187, app/life-plants.js·life-plants-data.js·photo-taken-model.mjs). 가짜 서버·가짜 사진. 시계 2026-10-06 10:00(서울).
const SIZES = [['폰 412', 412, 860, true], ['폴드 접힘 344', 344, 780, true], ['폴드 펼침 768', 768, 884, true], ['PC 1280', 1280, 900, false]];
const view = page => page.locator('#plantsView');
const detail = page => view(page).locator('[data-lw-detail]');
const sheetOf = page => page.locator('#lifeRecSheet');
const shot = (name, when = null) => ({ name, mimeType: 'image/jpeg', buffer: takenJpeg(when) });
const A = shot('a.jpg', '2026:08:02 09:10:00'), B = shot('b.jpg', '2026:08:05 18:00:00'), C = shot('c.jpg', '2026:09:11 12:00:00'), NONE = shot('none.jpg');

async function open(page, width, height, n = 203, server = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible();
  if (n) { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); }
  return { ...srv, errors };
}
async function record(page) { await detail(page).locator('[data-lp-rec-new]').click(); await expect(sheetOf(page).locator('[data-lr-day]')).toHaveValue(TODAY); return sheetOf(page); }
const add = async (sheet, files, count) => { await sheet.locator('[data-lr-file]').setInputFiles(files); await expect(sheet.locator('[data-lr-pick][aria-pressed="true"]')).toHaveCount(count); await expect(sheet.locator('[data-lr-say]')).toHaveText(''); };
const save = async sheet => { await sheet.locator('[data-lr-save]').click(); await expect(sheet).toHaveCount(0); };
const days = list => list.map(r => [r.day, r.photo_files.length]).sort((a, b) => b[0].localeCompare(a[0]));

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('사진 한 장을 더하면 날짜 칸이 찍은 날로 바뀌고 그 날 기록으로 저장', async ({ page }) => {
    const { errors, live } = await open(page, width, height), sheet = await record(page);
    await add(sheet, A, 1);
    await expect(sheet.locator('[data-lr-day]')).toHaveValue('2026-08-02');
    await expect(sheet.locator('[data-lr-when]')).toHaveText('사진 찍은 날 2026. 8. 2. (일) 기록에 넣어요');
    await save(sheet);
    expect(days(live(U(203)))).toEqual([['2026-10-01', 0], ['2026-08-02', 1]]);
    await expect(detail(page).locator('[data-lp-day="2026-08-02"] .lp-photo')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('찍은 날이 다른 사진 여럿: 저장 전에 알리고 날짜별 기록으로, 표시·코멘트는 날짜 칸의 날 하나에만', async ({ page }) => {
    const { errors, live } = await open(page, width, height), sheet = await record(page);
    await add(sheet, [A, C, B], 3);
    await expect(sheet.locator('[data-lr-day]')).toHaveValue('2026-09-11');
    await expect(sheet.locator('[data-lr-when]')).toHaveText('3일로 나눠 넣어요 · 9. 11. 1장, 8. 5. 1장, 8. 2. 1장');
    const box = await sheet.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await sheet.locator('[data-lr-mark="bloom"]').click(); await sheet.locator('[data-lr-add-text]').click(); await sheet.locator('[data-lr-memo]').fill('새순');
    await save(sheet);
    const made = live(U(203)).filter(r => r.photo_files.length).sort((a, b) => b.day.localeCompare(a.day));
    expect(made.map(r => [r.day, r.marks, r.memo, r.photo_files.length])).toEqual([['2026-09-11', ['bloom'], '새순', 1], ['2026-08-05', [], null, 1], ['2026-08-02', [], null, 1]]);
    expect(errors).toEqual([]);
  });
});

test('찍은 날을 모르면 오늘 기록에 넣고 작게 알림, 아는 사진과 섞이면 모르는 것만 오늘', async ({ page }) => {
  const { live } = await open(page, 412, 860), sheet = await record(page);
  await add(sheet, NONE, 1);
  await expect(sheet.locator('[data-lr-day]')).toHaveValue(TODAY); await expect(sheet.locator('[data-lr-when]')).toHaveText('찍은 날 모름 · 오늘 기록에 넣어요');
  await add(sheet, A, 2);
  await expect(sheet.locator('[data-lr-when]')).toHaveText('2일로 나눠 넣어요 · 10. 6. 1장, 8. 2. 1장 · 찍은 날 모름 1장은 오늘');
  await save(sheet); expect(days(live(U(203)))).toEqual([[TODAY, 1], ['2026-10-01', 0], ['2026-08-02', 1]]);
});

test('찍은 날 정보가 없으면 파일 이름의 날짜', async ({ page }) => {
  const { live } = await open(page, 412, 860), sheet = await record(page);
  await add(sheet, shot('20260714_235959.jpg'), 1); await expect(sheet.locator('[data-lr-day]')).toHaveValue('2026-07-14');
  await save(sheet); expect(live(U(203)).some(r => r.day === '2026-07-14' && r.photo_files.length === 1)).toBe(true);
});

test('한국 시각 자정 근처: 8. 2. 0시 1분은 8. 2., 8. 1. 23시 59분은 8. 1.', async ({ page }) => {
  const { live } = await open(page, 412, 860), sheet = await record(page);
  await add(sheet, [shot('m1.jpg', '2026:08:02 00:01:00'), shot('m2.jpg', '2026:08:01 23:59:00')], 2); await save(sheet);
  expect(days(live(U(203)))).toEqual([['2026-10-01', 0], ['2026-08-02', 1], ['2026-08-01', 1]]);
});

test('날짜를 직접 고른 뒤에는 사진을 더해도 그대로, 모두 그 날 기록 하나', async ({ page }) => {
  const { live } = await open(page, 412, 860), sheet = await record(page);
  await sheet.locator('[data-lr-day]').fill('2026-09-01');
  await add(sheet, [A, B], 2);
  await expect(sheet.locator('[data-lr-day]')).toHaveValue('2026-09-01'); await expect(sheet.locator('[data-lr-when]')).toHaveText('사진 찍은 날은 8. 5., 8. 2. · 선택한 날짜에 넣어요');
  await save(sheet); expect(days(live(U(203)))).toEqual([['2026-10-01', 0], ['2026-09-01', 2]]);
});

test('그 날짜 기록이 이미 있으면 거기에 더하고, 같은 사진은 다시 올리지도 넣지도 않음', async ({ page }) => {
  const rows = [...logs(), row(7, U(203), '2026-08-02', { marks: [], memo: '처음 쓴 글' })], { live, s } = await open(page, 412, 860, 203, { rows });
  let sheet = await record(page); await add(sheet, A, 1); await save(sheet);
  const of = () => live(U(203)).filter(r => r.day === '2026-08-02');
  expect(of().map(r => [r.memo, r.photo_files])).toEqual([['처음 쓴 글', ['up1']]]);
  await expect(detail(page).locator('[data-lp-day="2026-08-02"] .lp-item')).toHaveCount(1);
  sheet = await record(page); await add(sheet, A, 1); expect(s.uploads).toBe(1);
  await sheet.locator('[data-lr-save]').click(); await expect(sheet.locator('[data-lr-say]')).toHaveText('그 날짜 기록에 이미 있는 사진이에요.');
  expect(of().map(r => r.photo_files)).toEqual([['up1']]);
});

test('상세의 사진 넣기·바꾸기: 새 사진이 찍은 날 기록에 들어감, 모르면 오늘 + 알림', async ({ page }) => {
  const { live, row: noteRow } = await open(page, 412, 860, 202);
  await view(page).locator('[data-lw-file]').evaluate(el => { el.click = () => {}; });
  await detail(page).locator('[data-lw-photo-set]').click(); await view(page).locator('[data-lw-file]').setInputFiles(A);
  await expect.poll(() => days(live(U(202)))).toEqual([['2026-08-02', 1]]); await expect(detail(page).locator('[data-lp-day="2026-08-02"] .lp-photo')).toHaveCount(1);
  expect(noteRow(U(202)).attachments[0].taken_at).toBe('2026-08-02T00:10:00.000Z');
  await detail(page).locator('[data-lw-photo-set]').click(); await view(page).locator('[data-lw-file]').setInputFiles(NONE);
  await expect.poll(() => days(live(U(202)))).toEqual([[TODAY, 1], ['2026-08-02', 1]]);
  await expect(page.locator('body')).toContainText('찍은 날 모름 · 오늘 기록에 넣었어요');
});

for (const input of ['file', 'camera']) test(`새 식물의 사진(${input === 'file' ? '사진 선택' : '사진 찍기'})도 찍은 날 기록, 들인 날은 그대로`, async ({ page }) => {
  const { live, s } = await open(page, 412, 860, null);
  await view(page).locator('[data-lw-new]').click(); const sheet = page.locator('#lifePlantSheet');
  await sheet.locator(`[data-ls-file="${input}"]`).setInputFiles(A); await expect(sheet.locator('[data-ls-when]')).toHaveText('사진 찍은 날 2026. 8. 2. (일) 기록에 넣어요'); await expect(sheet.locator('[data-ls-day]')).toHaveValue(TODAY);
  await sheet.locator('[data-ls-name]').fill('가상 고사리'); await sheet.locator('[data-ls-save]').click(); await expect(sheet).toHaveCount(0);
  const made = () => s.notes.find(n => n.title === '가상 고사리');
  await expect.poll(() => (made() ? days(live(made().id)) : null)).toEqual([['2026-08-02', 1]]);
});

test('기록에 넣기가 실패하면 사진은 남고 [다시 시도]로 다시 넣음', async ({ page }) => {
  const { live, t, s } = await open(page, 412, 860, 202);
  await view(page).locator('[data-lw-file]').evaluate(el => { el.click = () => {}; }); t.fail.add('POST');
  await detail(page).locator('[data-lw-photo-set]').click(); await view(page).locator('[data-lw-file]').setInputFiles(A);
  await expect(page.locator('body')).toContainText('사진을 기록에 넣지 못했어요'); expect(live(U(202))).toEqual([]);
  await page.locator('.kptu-notice-action', { hasText: '다시 시도' }).click();
  await expect.poll(() => days(live(U(202)))).toEqual([['2026-08-02', 1]]); expect(s.uploads).toBe(1);
});

test('오늘 물 기록에 사진이 더해졌으면 [빼기]는 물 표시만 빼고 사진은 남김', async ({ page }) => {
  const notes = plants(), { live } = await open(page, 412, 860, 203, { notes, rows: [...logs(), row(8, U(203), TODAY)] }), sheet = await record(page);
  await add(sheet, NONE, 1); await save(sheet);
  expect(live(U(203)).filter(r => r.day === TODAY).map(r => [r.marks, r.photo_files.length])).toEqual([[['water'], 1]]);
  await detail(page).locator('[data-lp-water-open]').click(); await page.getByRole('button', { name: '빼기' }).click();
  await expect.poll(() => live(U(203)).filter(r => r.day === TODAY).map(r => [r.marks, r.photo_files.length])).toEqual([[[], 1]]);
});

test('PC 끌어 놓기: 여러 장을 놓아도 찍은 날대로 나뉨', async ({ page }) => {
  const { live } = await open(page, 1280, 900), sheet = await record(page);
  const data = await page.evaluateHandle(list => { const d = new DataTransfer(); for (const [name, b64] of list) d.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type: 'image/jpeg' })); return d; }, [A, B].map(f => [f.name, f.buffer.toString('base64')]));
  await sheet.locator('[data-lr-form]').dispatchEvent('drop', { dataTransfer: data });
  await expect(sheet.locator('[data-lr-pick][aria-pressed="true"]')).toHaveCount(2); await expect(sheet.locator('[data-lr-say]')).toHaveText(''); await save(sheet);
  expect(days(live(U(203)))).toEqual([['2026-10-01', 0], ['2026-08-05', 1], ['2026-08-02', 1]]);
});
