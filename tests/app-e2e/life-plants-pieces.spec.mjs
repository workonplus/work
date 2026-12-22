import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, plants, row, logs, TODAY } from './helpers/plants-server.mjs';
import { U } from './helpers/wardrobe-server.mjs';
import { takenJpeg } from './helpers/taken-jpeg.mjs';
import { VIDEO } from './helpers/tiny-video.mjs';

// 식물 기록 = 글·사진·영상 조각(요청 #4187, app/life-plants-record.js·note-timeline-pieces.mjs·note-video.js, 설계 docs/design/plants.md '기록 조각' 절). 가짜 서버·가짜 사진·시험 무늬 영상. 시계 2026-10-06 10:00(서울).
const SIZES = [['폰 412', 412, 860, true], ['폴드 접힘 344', 344, 780, true], ['폴드 펼침 768', 768, 884, true], ['PC 1280', 1280, 900, false]];
const view = page => page.locator('#plantsView'), detail = page => view(page).locator('[data-lw-detail]'), sheetOf = page => page.locator('#lifeRecSheet');
const shot = (name, when = null) => ({ name, mimeType: 'image/jpeg', buffer: takenJpeg(when) }), clip = (name = 'clip.webm') => ({ name, mimeType: 'video/webm', buffer: VIDEO });
const D = '2026:10:06 08:00:00';

async function open(page, width, height, { dark = false, n = 203, ...server } = {}) {
  await page.setViewportSize({ width, height }); if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible();
  await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible();
  return { ...srv, errors, mine: () => srv.live(U(n)).filter(r => r.day === TODAY) };
}
async function record(page) { await detail(page).locator('[data-lp-rec-new]').click(); const sheet = sheetOf(page); await expect(sheet.locator('[data-lr-day]')).toHaveValue(TODAY); return sheet; }
const kinds = sheet => sheet.locator('[data-lr-piece]').evaluateAll(list => list.map(el => el.dataset.lrPiece));
const photos = async (sheet, files, n) => { await sheet.locator('[data-lr-file]').setInputFiles(files); await expect(sheet.locator('[data-lr-piece="photo"]')).toHaveCount(n); await expect(sheet.locator('[data-lr-say]')).toHaveText(''); };
const videos = async (sheet, files, n) => { await sheet.locator('[data-lr-video]').setInputFiles(files); await expect(sheet.locator('[data-lr-piece="video"]')).toHaveCount(n); await expect(sheet.locator('[data-lr-say]')).toHaveText(''); };
const text = async (sheet, words) => { await sheet.locator('[data-lr-add-text]').click(); await sheet.locator('[data-lr-text]').last().fill(words); };
const save = async sheet => { await sheet.locator('[data-lr-save]').click(); await expect(sheet).toHaveCount(0); };
const today = page => detail(page).locator(`[data-lp-day="${TODAY}"]`);
// 기록 목록에 보이는 차례: 글이면 글, 카드면 사진 수·영상, 설명.
const shown = page => today(page).locator('.lp-item').first().evaluate(el => [...el.children].filter(x => x.matches('.lp-memo,.lp-shot')).map(x => (x.matches('.lp-shot') ? [x.querySelector('.nv') ? '영상' : `사진${x.querySelectorAll('.lp-photo').length}`, x.querySelector('.lp-cap')?.textContent].filter(Boolean).join(':') : x.textContent)));
async function drag(page, from, to, { touch = false, where = 'before', drop = true } = {}) {
  await from.scrollIntoViewIfNeeded(); const a = await from.boundingBox(), b = await to.boundingBox();
  const s = { x: a.x + a.width / 2, y: a.y + a.height / 2 }, e = { x: where === 'before' ? b.x + 6 : b.x + b.width - 6, y: where === 'before' ? b.y + 5 : b.y + b.height - 5 };
  if (!touch) { await page.mouse.move(s.x, s.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(s.x + (e.x - s.x) * i / 8, s.y + (e.y - s.y) * i / 8); if (drop) await page.mouse.up(); return; }
  const c = await page.context().newCDPSession(page), send = (type, p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  await send('touchStart', s); await page.waitForFunction(() => !!document.querySelector('.re-grabbed'));
  for (let i = 1; i <= 8; i++) await send('touchMove', { x: s.x + (e.x - s.x) * i / 8, y: s.y + (e.y - s.y) * i / 8 });
  await send('touchEnd');
}

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  for (const [name, make, body, look] of [
    ['글만', async s => { await s.locator('[data-lr-memo]').fill('새 잎'); }, { memo: '새 잎', photo_files: [], pieces: null }, ['새 잎']],
    ['사진만', async s => photos(s, [shot('a.jpg', D), shot('b.jpg', D)], 2), { memo: null, photo_files: ['up1', 'up2'], pieces: null }, ['사진2']],
    ['글 + 사진', async s => { await s.locator('[data-lr-memo]').fill('물 준 뒤'); await photos(s, shot('a.jpg', D), 1); }, { memo: '물 준 뒤', photo_files: ['up1'], pieces: [{ t: 'text', text: '물 준 뒤' }, { t: 'photo', id: 'up1' }] }, ['물 준 뒤', '사진1']],
    ['영상만', async s => videos(s, clip(), 1), { memo: null, photo_files: [], pieces: [{ t: 'video', id: 'up1', ms: 2000 }] }, ['영상']],
    ['글 + 영상', async s => { await videos(s, clip(), 1); await text(s, '바람에 흔들려요'); }, { memo: '바람에 흔들려요', photo_files: [], pieces: [{ t: 'video', id: 'up1', ms: 2000 }, { t: 'text', text: '바람에 흔들려요' }] }, ['영상', '바람에 흔들려요']],
  ]) test(`${name}: 저장되고 그 차례로 보임`, async ({ page }) => {
    const { errors, mine } = await open(page, width, height), sheet = await record(page);
    await make(sheet);
    const box = await sheet.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width + 1); expect(await sheet.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await save(sheet);
    expect(mine()).toHaveLength(1); expect(mine()[0]).toMatchObject(body); expect(await shown(page)).toEqual(look); expect(errors).toEqual([]);
  });

  test('차례 바꾸기: 끌기와 Alt+↑↓, 설명은 사진을 따라가고, 저장한 뒤 다시 열어도 그대로', async ({ page }) => {
    const { errors, mine } = await open(page, width, height); let sheet = await record(page);
    await sheet.locator('[data-lr-memo]').fill('맨 앞 글'); await photos(sheet, [shot('a.jpg', D), shot('b.jpg', D)], 2);
    await sheet.locator('[data-lr-tile]').first().click(); await sheet.locator('[data-lr-cap]').fill('첫 사진 설명'); await videos(sheet, clip(), 1);
    expect(await kinds(sheet)).toEqual(['text', 'photo', 'photo', 'video']);
    await expect(sheet.locator('[data-lr-group="photo"]')).toHaveCount(2); // 설명에서 묶음이 나뉨
    await drag(page, sheet.locator('[data-lr-piece="video"]'), sheet.locator('[data-lr-piece="text"]'), { touch });
    await expect.poll(() => kinds(sheet)).toEqual(['video', 'text', 'photo', 'photo']); await expect(sheet).toBeVisible();
    await sheet.locator('[data-lr-tile]').nth(1).focus(); await page.keyboard.press('Alt+ArrowUp');
    expect(await kinds(sheet)).toEqual(['video', 'photo', 'text', 'photo']); await expect(sheet.locator('[data-lr-tile]').nth(1)).toBeFocused();
    await save(sheet);
    expect(mine()[0].pieces).toEqual([{ t: 'video', id: 'up3', ms: 2000 }, { t: 'photo', id: 'up1', memo: '첫 사진 설명' }, { t: 'text', text: '맨 앞 글' }, { t: 'photo', id: 'up2' }]);
    expect(await shown(page)).toEqual(['영상', '사진1:첫 사진 설명', '맨 앞 글', '사진1']);
    // 저장한 뒤 [수정]에서도 같은 차례로 열리고 또 바꿀 수 있다.
    await today(page).locator('[data-lp-more]').click(); await page.getByText('수정', { exact: true }).filter({ visible: true }).first().click();
    sheet = sheetOf(page); expect(await kinds(sheet)).toEqual(['video', 'photo', 'text', 'photo']);
    await sheet.locator('.lp-grip').focus(); await page.keyboard.press('Alt+ArrowDown'); expect(await kinds(sheet)).toEqual(['video', 'photo', 'photo', 'text']);
    await save(sheet); expect(await shown(page)).toEqual(['영상', '사진1:첫 사진 설명', '사진1', '맨 앞 글']);
    expect(mine()[0]).toMatchObject({ memo: '첫 사진 설명\n맨 앞 글', photo_files: ['up1', 'up2'], version: 2 }); expect(errors).toEqual([]);
  });

  test('영상: 첫 장면과 길이가 보이고 누르면 그 자리에서 재생', async ({ page }) => {
    const { s, errors } = await open(page, width, height), sheet = await record(page);
    await videos(sheet, clip(), 1); await expect(sheet.locator('[data-lr-piece="video"] img')).toBeVisible(); await expect(sheet.locator('.lp-tile-time')).toHaveText('▶ 0:02');
    await save(sheet);
    const nv = today(page).locator('.nv'); await nv.scrollIntoViewIfNeeded(); await expect(nv.locator('.nv-pic img')).toBeVisible(); // 이름 아래 식물 정보 카드로 기록이 아래로 밀려 늦게 읽는 그림 — 보이는 자리로 await expect(nv.locator('.nv-time')).toHaveText('0:02'); expect(s.media).toBeUndefined();
    await nv.locator('.nv-play').click();
    await expect.poll(() => nv.locator('video').evaluate(v => v.readyState >= 2 && v.currentTime > 0)).toBe(true);
    await expect(nv.locator('.nv-play')).toBeHidden(); expect(s.media).toEqual(['up1']); expect(errors).toEqual([]);
  });
});

test('끄는 중 Esc는 제자리로, 판은 그대로', async ({ page }) => {
  await open(page, 1280, 900); const sheet = await record(page);
  await sheet.locator('[data-lr-memo]').fill('글'); await photos(sheet, shot('a.jpg', D), 1);
  await drag(page, sheet.locator('[data-lr-piece="photo"]'), sheet.locator('[data-lr-piece="text"]'), { drop: false }); await expect(sheet.locator('.re-dragging')).toHaveCount(1);
  await page.keyboard.press('Escape'); await page.mouse.move(700, 500); await page.mouse.up();
  expect(await kinds(sheet)).toEqual(['text', 'photo']); await expect(sheet).toBeVisible(); await expect(sheet.locator('.re-dragging')).toHaveCount(0);
});

test('이어 더한 사진은 한 묶음, 낱장 차례를 바꾸고 하나씩 뺌, 마지막 사진의 설명이 묶음 설명', async ({ page }) => {
  const { mine } = await open(page, 412, 860), sheet = await record(page);
  await photos(sheet, ['a', 'b', 'c', 'd'].map(n => shot(`${n}.jpg`, D)), 4); await expect(sheet.locator('[data-lr-group]')).toHaveCount(1);
  await drag(page, sheet.locator('[data-lr-piece]').nth(3), sheet.locator('[data-lr-piece]').nth(0)); await sheet.locator('[data-lr-x]').nth(1).click();
  await expect(sheet.locator('[data-lr-piece]')).toHaveCount(3); await sheet.locator('[data-lr-cap]').fill('세 장');
  await save(sheet); expect(mine()[0]).toMatchObject({ photo_files: ['up4', 'up2', 'up3'], memo: '세 장', pieces: null });
  expect(await shown(page)).toEqual(['사진3:세 장']); await expect(today(page).locator('.lp-photos')).toHaveAttribute('data-cols', '3');
});

test('옛 기록: 코멘트는 사진 카드 아래 설명, 고치지 않으면 서버에 쓰지 않음, 글만 있는 기록은 점, 해가 바뀌면 연도 줄', async ({ page }) => {
  const rows = [row(1, U(203), '2026-09-20', { marks: ['issue'], memo: '잎 끝이 말랐어요', photo_files: ['f3'] }), row(2, U(203), '2025-12-30', { marks: [], memo: '옛 글' })];
  const { t } = await open(page, 412, 860, { rows }), day = detail(page).locator('[data-lp-day="2026-09-20"]');
  await expect(day.locator('.lp-shot .lp-cap')).toHaveText('잎 끝이 말랐어요'); await expect(day.locator('[data-lp-dot]')).toHaveAttribute('data-lp-dot', 'warn');
  await expect(detail(page).locator('[data-lp-day="2025-12-30"] .lp-dot')).toHaveClass(/is-text/); await expect(detail(page).locator('.lp-year')).toHaveText('2025'); expect(t.writes).toEqual([]);
});

test('기록 메모 안 링크 우클릭은 브라우저 링크 메뉴, 링크 밖 우클릭은 줄 메뉴(RC1-07)', async ({ page }) => {
  const rows = [row(1, U(203), '2026-09-20', { marks: [], memo: '잎을 봤어요 https://example.org/a' })];
  await open(page, 1280, 900, { rows });
  const memo = detail(page).locator('[data-lp-day="2026-09-20"] .lp-memo'), link = memo.locator('a[href]');
  await expect(link).toHaveCount(1);
  // 앱이 막지 않은(기본 동작이 살아 있는) 우클릭 = 브라우저 메뉴.
  await page.evaluate(() => window.addEventListener('contextmenu', e => { window.__native = !e.defaultPrevented; }));
  const edit = page.getByText('수정', { exact: true }).filter({ visible: true });
  await link.click({ button: 'right' });
  expect(await page.evaluate(() => window.__native)).toBe(true); await expect(edit).toHaveCount(0);
  await memo.click({ button: 'right', position: { x: 4, y: 6 } });
  expect(await page.evaluate(() => window.__native)).toBe(false); await expect(edit.first()).toBeVisible();
});

test('올리다 실패: 된 것은 남고 [다시 시도]로 못 올린 것만 이어 올림', async ({ page }) => {
  const { s, mine } = await open(page, 412, 860), sheet = await record(page);
  await sheet.locator('[data-lr-memo]').fill('글은 그대로'); s.fail.add('upload'); await sheet.locator('[data-lr-video]').setInputFiles(clip());
  await expect(sheet.locator('[data-lr-say]')).toHaveText('영상을 올리지 못했어요. 다시 시도해 주세요.'); await expect(sheet.locator('[data-lr-memo]')).toHaveValue('글은 그대로'); await expect(sheet.locator('[data-lr-piece="video"]')).toHaveCount(0);
  await sheet.locator('[data-lr-again]').click(); await expect(sheet.locator('[data-lr-piece="video"]')).toHaveCount(1); await expect(sheet.locator('[data-lr-again]')).toBeHidden();
  await save(sheet); expect(mine()[0].pieces.map(p => p.t)).toEqual(['text', 'video']);
});

test('저장 실패: 판과 쓰던 내용이 남고 다시 눌러 저장', async ({ page }) => {
  const { t, mine } = await open(page, 412, 860), sheet = await record(page);
  await sheet.locator('[data-lr-memo]').fill('새 잎'); t.fail.add('POST'); await sheet.locator('[data-lr-save]').click();
  await expect(sheet.locator('[data-lr-say]')).toContainText('저장하지 못했어요'); expect(mine()).toEqual([]); await save(sheet); expect(mine()).toHaveLength(1);
});

test('뒤로가기로 닫아도 쓰던 내용을 지킴: 다시 열면 이어 쓰고, [새로 쓰기]는 비움, 저장하면 남지 않음', async ({ page }) => {
  await open(page, 412, 860); let sheet = await record(page);
  await sheet.locator('[data-lr-memo]').fill('쓰던 글'); await photos(sheet, shot('a.jpg', D), 1); await sheet.locator('[data-lr-mark="bloom"]').click();
  await page.goBack(); await expect(sheet).toHaveCount(0); await expect(detail(page).locator('[data-lw-title]')).toBeVisible();
  sheet = await record(page); await expect(sheet.locator('[data-lr-kept]')).toBeVisible(); await expect(sheet.locator('[data-lr-memo]')).toHaveValue('쓰던 글'); expect(await kinds(sheet)).toEqual(['text', 'photo']);
  await expect(sheet.locator('[data-lr-mark="bloom"]')).toHaveAttribute('aria-pressed', 'true'); await save(sheet);
  sheet = await record(page); await expect(sheet.locator('[data-lr-kept]')).toBeHidden(); await sheet.locator('[data-lr-memo]').fill('둘째'); await page.goBack(); await expect(sheet).toHaveCount(0);
  sheet = await record(page); await sheet.locator('[data-lr-fresh]').click(); await expect(sheet.locator('[data-lr-memo]')).toHaveValue(''); await page.goBack(); await expect(sheet).toHaveCount(0);
  sheet = await record(page); await expect(sheet.locator('[data-lr-kept]')).toBeHidden();
});

test('영상을 받지 못하면 까닭과 Drive에서 열기, 다시 누르면 재생', async ({ page }) => {
  const notes = plants(); notes[2].attachments.push({ drive_file_id: 'v1', file_name: '20261006_080000.mp4', mime_type: 'video/mp4', size: 10 });
  const { s } = await open(page, 412, 860, { notes, rows: [row(1, U(203), TODAY, { marks: [], memo: '흔들림', pieces: [{ t: 'video', id: 'v1', memo: '흔들림' }] })] }), nv = today(page).locator('.nv');
  s.fail.add('media'); await nv.locator('.nv-play').click(); await expect(nv.locator('.nv-say')).toContainText('영상을 받지 못했어요.'); await expect(nv.locator('.nv-say a')).toHaveAttribute('href', /drive\.google\.com\/file\/d\/v1/);
  await nv.locator('.nv-play').click(); await expect(nv.locator('video')).toHaveCount(1); await expect(nv.locator('.nv-say')).toHaveText(''); expect(await shown(page)).toEqual(['영상:흔들림']);
});

test('영상도 찍은 날 기록으로 나뉘고, 옛 물 표시가 있는 날에는 그 표시가 그대로 남음', async ({ page }) => {
  const { live } = await open(page, 412, 860, { rows: [...logs(), row(8, U(203), TODAY)] }), sheet = await record(page);
  await videos(sheet, [clip('20260802_101500.webm'), clip('20261006_090000.webm')], 2);
  await expect(sheet.locator('[data-lr-when]')).toHaveText('2일로 나눠 넣어요 · 10. 6. 1개, 8. 2. 1개'); await save(sheet);
  expect(live(U(203)).filter(r => r.pieces).map(r => [r.day, r.marks, r.pieces.length]).sort()).toEqual([['2026-08-02', [], 1], [TODAY, ['water'], 1]]);
  await expect(detail(page).locator('[data-lp-water-open]')).toHaveCount(0);
});

test('서버에 조각 칸이 아직 없으면 옛 방식: 글과 사진은 저장되고 [＋ 영상]은 없음', async ({ page }) => {
  const { mine, errors } = await open(page, 412, 860, { noPieces: true }), sheet = await record(page);
  await expect(sheet.locator('[data-lr-add-video]')).toHaveCount(0); await photos(sheet, shot('a.jpg', D), 1); await sheet.locator('[data-lr-cap]').fill('설명'); await save(sheet);
  expect(mine()[0]).toMatchObject({ memo: '설명', photo_files: ['up1'] }); expect(await shown(page)).toEqual(['사진1:설명']); expect(errors).toEqual([]);
});

test('어두운 화면: 카드와 글이 구분되고 가로로 넘치지 않음', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { dark: true, rows: [row(1, U(203), TODAY, { memo: '설명', photo_files: ['f3'] })] });
  const look = await today(page).evaluate(el => { const c = getComputedStyle(el.querySelector('.lp-shot')), m = getComputedStyle(el.querySelector('.lp-cap')); return { bg: c.backgroundColor, ink: m.color, over: document.documentElement.scrollWidth - innerWidth }; });
  expect(look.bg).not.toBe('rgb(255, 255, 255)'); expect(look.bg).not.toBe(look.ink); expect(look.over).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
});
