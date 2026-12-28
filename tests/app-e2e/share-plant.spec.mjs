import { deflateSync, crc32 } from 'node:zlib';
import { test, expect } from '@playwright/test';
import { ANDROID, sheet, notice } from './helpers/photo-plant-server.mjs';
import { sharePlant, box, SHARE } from './helpers/share-plant-server.mjs';
import { takenJpeg } from './helpers/taken-jpeg.mjs';
import { U } from './helpers/wardrobe-server.mjs';

// PLANTSHARE(요청 #4187, 사용자 2026-12-20): 갤럭시 갤러리 → 공유 → 'WORK ON+ 노트' 창 → [식물에 넣기] → 식물 = 두 번 누름. 가짜 이름·그림만(시계 2026-10-06 10:00 서울).
test.use({ userAgent: ANDROID, hasTouch: true });
const toPlant = page => box(page).getByRole('button', { name: '식물에 넣기', exact: true });
const picks = page => sheet(page).locator('[data-pp-pick]');
const pick = (page, n) => sheet(page).locator(`[data-pp-pick="${U(n)}"]`);
const shot = (name, when) => ({ name, body: takenJpeg(when) });
const A = shot('20261004_120000.jpg', '2026:10:04 12:00:00'), B = shot('b.jpg', '2026:10:04 13:00:00'), C = shot('c.jpg', '2026:09:20 09:00:00');
const days = (srv, n) => srv.live(U(n)).map(r => [r.day, r.photo_files.length]).sort();
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const open = async page => { await toPlant(page).tap(); await expect(picks(page).first()).toBeVisible(); };
// 크기만 큰 진짜 PNG(단색).
function bigPng(w, h) {
  const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(t.length + 8); o.writeUInt32BE(data.length, 0); t.copy(o, 4); o.writeUInt32BE(crc32(t), t.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc((w + 1) * h))), chunk('IEND', Buffer.alloc(0))]);
}

for (const [label, width, height] of [['폰 412', 412, 915], ['폴드 펼침 690', 690, 840]]) test.describe(label, () => {
  test('한 장: 두 번 누름(최근 식물이 맨 위) → 찍은 날 기록, 노트는 안 만듦, [식물 보기]', async ({ page }, info) => {
    const srv = await sharePlant(page, [A], { width, height });
    await expect(toPlant(page)).toBeVisible(); expect(await over(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`share-${width}.png`) });
    await open(page); await expect(picks(page).first().locator('b')).toHaveText('가상 선인장'); // 최근에 넣은 식물
    await page.screenshot({ path: info.outputPath(`sheet-${width}.png`) });
    expect(srv.app.reads).toBe(0); // 고르기 전에는 파일을 받지 않는다
    const before = srv.s.notes.length; await pick(page, 202).tap();
    await expect(notice(page)).toContainText('가상 고무나무에 넣었어요'); await expect(box(page)).toBeHidden();
    await page.screenshot({ path: info.outputPath(`done-${width}.png`) });
    expect(days(srv, 202)).toEqual([['2026-10-04', 1]]); expect(srv.row(U(202)).attachments[0].taken_at).toBe('2026-10-04T03:00:00.000Z');
    expect(srv.s.notes).toHaveLength(before); expect(srv.app.sent).toContain(`share:done:${SHARE}`);
    await notice(page).getByRole('button', { name: '식물 보기' }).tap();
    await expect(page.locator('#plantsView [data-lw-title]')).toHaveValue('가상 고무나무'); await expect(page.locator('#plantsView [data-lp-day="2026-10-04"] [data-lp-photo]')).toHaveCount(1);
    expect(srv.errors).toEqual([]);
  });

  test('새 식물: 이름·구분을 정해 만들고 넣기', async ({ page }) => {
    const srv = await sharePlant(page, [A], { width, height }); await open(page);
    await sheet(page).locator('[data-pp-new]').tap(); await sheet(page).locator('[data-pp-name]').fill('가상 민들레'); await sheet(page).locator('[data-pp-group="1"]').tap(); await sheet(page).locator('[data-pp-make]').tap();
    await expect(notice(page)).toContainText('가상 민들레에 넣었어요');
    const made = srv.s.notes.find(n => n.title === '가상 민들레'); expect(srv.live(made.id).map(r => r.day)).toEqual(['2026-10-04']); expect(srv.errors).toEqual([]);
  });
});

test('폴더 목록이 늦게 와도 [식물에 넣기]·[저장] 자리는 그대로, 누르는 사이에 와도 판이 열린다', async ({ page }) => {
  let send; const srv = await sharePlant(page, [A], { folders: new Promise(done => { send = done; }) }), folder = box(page).locator('[data-st-folder]');
  await expect(toPlant(page)).toBeVisible(); const save = box(page).locator('[data-st-save]'), was = [await toPlant(page).boundingBox(), await save.boundingBox()];
  const at = { x: was[0].x + was[0].width / 2, y: was[0].y + was[0].height / 2 }, cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); send();
  await expect(folder).toBeEnabled(); await expect(folder.locator('option')).not.toHaveCount(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect([await toPlant(page).boundingBox(), await save.boundingBox()]).toEqual(was);
  await expect(picks(page).first()).toBeVisible(); expect(srv.errors).toEqual([]);
});

test('여러 장: 찍은 날마다 기록 한 줄, 동영상은 빼고 알림, 할 일 창에서도 된다', async ({ page }) => {
  const srv = await sharePlant(page, [A, B, C, { name: 'v.mp4', type: 'video/mp4', body: Buffer.from('v') }], { target: 'task' });
  await open(page); await expect(sheet(page).locator('.bottom-sheet-head b')).toHaveText('식물에 넣기 · 사진 3장'); await pick(page, 206).tap();
  await expect(notice(page)).toContainText('가상 들꽃에 3장 넣었어요'); await expect(notice(page)).toContainText('사진이 아닌 1개는 넣지 않았어요');
  expect(days(srv, 206)).toEqual([['2026-09-20', 1], ['2026-10-04', 2]]); expect(srv.app.reads).toBe(3); expect(srv.errors).toEqual([]);
});

test('큰 사진은 줄여서 올린다, 100MB 넘는 사진은 빼고 알린다', async ({ page }) => {
  const srv = await sharePlant(page, [{ name: '20261003_100000.png', type: 'image/png', body: bigPng(6000, 4000) }, { ...B, size: 101 * 1048576 }]);
  await open(page); await pick(page, 202).tap();
  await expect(notice(page)).toContainText('가상 고무나무에 넣었어요'); await expect(notice(page)).toContainText('100MB 넘는 파일 1개');
  expect(srv.shots).toEqual([[1280, 853]]); expect(days(srv, 202)).toEqual([['2026-10-03', 1]]); expect(srv.errors).toEqual([]); // EXIF 없음 → 이름의 날짜
});

test('앱이 켜지며 같은 화면을 다시 알려도 고르는 판은 그대로, 다른 화면으로 가면 닫힌다', async ({ page }) => {
  await sharePlant(page, [A]);
  await open(page);
  await page.evaluate(() => window.KPTURouter.go(window.KPTURouter.current, { source: 'ready' }));
  await expect(picks(page).first()).toBeVisible(); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(sheet(page)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:view-changed', { detail: { view: 'calendar', source: 'api' } })));
  await expect(sheet(page)).toHaveCount(0);
});

test('찍은 날을 모르면 오늘 기록에 넣고 그렇다고 알린다 · 같은 사진을 또 공유하면 올리지 않고 \'이미 있어요\'', async ({ page }) => {
  const plain = shot('그림.jpg', null), srv = await sharePlant(page, [plain]);
  await open(page); await pick(page, 202).tap();
  await expect(notice(page)).toContainText('찍은 날 모름 · 오늘 기록에 넣었어요'); expect(days(srv, 202)).toEqual([['2026-10-06', 1]]);
  const again = async files => { const id = srv.app.give(files); expect(await page.evaluate(x => window.KPTUShareIntake.arrive(x), id)).toBe(true); await open(page); };
  await again([plain]); await pick(page, 202).tap(); await expect(notice(page)).toContainText('이미 있어요 · 가상 고무나무'); expect(srv.s.uploads).toBe(1);
  await again([A, plain]); await pick(page, 202).tap(); await expect(notice(page)).toContainText('가상 고무나무에 1장 넣었어요 · 1장은 이미 있어요'); expect(srv.s.uploads).toBe(2);
  await again([A]); await expect(pick(page, 202)).toContainText('이미 있어요'); // 이름에 찍은 때가 있으면 고르기 전에도 보인다
  expect(days(srv, 202)).toEqual([['2026-10-04', 1], ['2026-10-06', 1]]); expect(srv.errors).toEqual([]);
});

test('올리다 끊김: 들어간 것은 그대로, 다시 연결되면 남은 것만 저절로 이어 넣는다', async ({ page, context }) => {
  const srv = await sharePlant(page, [A, B, C]); let cut = 0;
  await page.route('**/functions/v1/basket-files', async r => { if (r.request().method() === 'POST' && ++cut === 2) { await context.setOffline(true); return r.abort('internetdisconnected'); } return r.fallback(); });
  await open(page); await pick(page, 202).tap();
  await expect(notice(page).getByRole('button', { name: '다시', exact: true })).toBeVisible(); await expect(notice(page)).toContainText('넣지 못했어요');
  await context.setOffline(false);
  await expect(notice(page)).toContainText('넣었어요'); await expect(notice(page)).not.toContainText('못했어요');
  expect(days(srv, 202)).toEqual([['2026-09-20', 1], ...days(srv, 202).slice(1)]);
  expect(srv.live(U(202)).flatMap(r => r.photo_files)).toHaveLength(3); expect(srv.row(U(202)).attachments).toHaveLength(3); expect(srv.app.reads).toBe(3); expect(srv.errors).toEqual([]);
});

test('올리다 앱이 꺼져 사진만 붙고 기록이 없으면, 다시 공유할 때 올리지 않고 기록만 채운다 · 되돌려도 사진은 남는다', async ({ page }) => {
  const srv = await sharePlant(page, [A]);
  srv.row(U(202)).attachments = [{ drive_file_id: 'half1', file_name: A.name, mime_type: 'image/jpeg', size: 9, taken_at: '2026-10-04T03:00:00.000Z' }];
  await open(page); await pick(page, 202).tap(); await expect(notice(page)).toContainText('가상 고무나무에 넣었어요');
  expect(srv.s.uploads).toBe(0); expect(srv.live(U(202)).map(r => [r.day, r.photo_files])).toEqual([['2026-10-04', ['half1']]]);
  await notice(page).getByRole('button', { name: '되돌리기' }).tap(); await expect(notice(page)).toContainText('되돌렸어요');
  expect(srv.live(U(202))).toEqual([]); expect(srv.row(U(202)).attachments).toHaveLength(1); expect(srv.errors).toEqual([]);
});

test('로그인 풀림: 파일을 받지 않아 앱이 든 공유가 남고, 다시 들어오면 이어서 넣는다', async ({ page }) => {
  const srv = await sharePlant(page, [A]); await open(page);
  await page.evaluate(() => { const s = window.KPTURuntime.session; Object.defineProperty(window, 'KPTURuntime', { configurable: true, value: { ...window.KPTURuntime, session: { ...s, ensure: async () => false } } }); });
  await pick(page, 202).tap(); await expect(notice(page)).toContainText('다시 로그인하면 이어서');
  expect(srv.app.reads).toBe(0); expect(srv.app.list).not.toBeNull(); expect(srv.s.uploads).toBe(0);
  await page.reload(); await open(page); await pick(page, 202).tap();
  await expect(notice(page)).toContainText('가상 고무나무에 넣었어요'); expect(days(srv, 202)).toEqual([['2026-10-04', 1]]); expect(srv.errors).toEqual([]);
});

test('판을 그냥 닫으면(뒤로가기) 받는 창으로 돌아오고 아무것도 저장하지 않음 · 앱이 파일을 못 주면 다시 공유하라고 알림', async ({ page }) => {
  const srv = await sharePlant(page, [{ ...A, gone: true }]); await open(page); await page.goBack();
  await expect(sheet(page)).toHaveCount(0); await expect(box(page)).toBeVisible(); expect(srv.app.reads).toBe(0); expect(srv.t.writes).toEqual([]);
  await open(page); await pick(page, 202).tap(); await expect(notice(page)).toContainText('그 앱에서 다시 공유해 주세요');
  await expect(notice(page).getByRole('button', { name: '다시', exact: true })).toHaveCount(0); expect(srv.live(U(202))).toEqual([]); expect(srv.errors).toEqual([]);
});

test('판이 떠 있는데 새 공유가 오면 새 공유로 바뀐다 · 사진이 없는 공유에는 [식물에 넣기]가 없다', async ({ page }) => {
  const srv = await sharePlant(page, [A]); await open(page);
  const id = srv.app.give([{ name: 'a.pdf', type: 'application/pdf', body: Buffer.from('%PDF') }]); await page.evaluate(x => window.KPTUShareIntake.arrive(x), id);
  await expect(sheet(page)).toHaveCount(0); await expect(box(page)).toBeVisible(); await expect(box(page).locator('[data-st-what]')).toContainText('파일 1'); await expect(toPlant(page)).toBeHidden(); expect(srv.errors).toEqual([]);
});
