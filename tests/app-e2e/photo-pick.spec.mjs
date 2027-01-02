// 사진 고르기 창 하나로 1단계(이슈 5644번, docs/design/photo-picker.md): 일기 사진 단추가 앱 안 사진 고르기 창을 연다.
// 사진·폰 앱·서버는 모두 지어낸 것(helpers/photo-pick-server.mjs).
import { test, expect } from '@playwright/test';
import { ANDROID, DAY, openDiaryWithPhotos, openPicker, openDiaryEditor, phoneShots, picker, pickCells, picked, pickPng } from './helpers/photo-pick-server.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
import { asUser } from './helpers/session-login.mjs';

const day = page => picker(page).locator('[data-ppk-day="1"]'), all = page => picker(page).locator('[data-ppk-day=""]'), ok = page => picker(page).locator('[data-ppk-ok]');
const shot = async (page, name) => { if (process.env.KPTU_SHOTS) await page.screenshot({ path: `${process.env.KPTU_SHOTS}/${name}.png` }); };
const settled = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const mid = async (page, i) => { const b = await laidOutBox(pickCells(page).nth(i)); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
async function finger(page) {
  const cdp = await page.context().newCDPSession(page); let at;
  const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  return { down: async p => { at = p; await send('touchStart', p); }, up: () => send('touchEnd'), to: async p => { for (let i = 1; i <= 6; i++) await send('touchMove', { x: at.x + (p.x - at.x) * i / 6, y: at.y + (p.y - at.y) * i / 6 }); at = p; } };
}

for (const [name, width] of [['폰 412', 412], ['폴드 690', 690], ['폴드 884', 884]]) test.describe(`손가락 ${name}`, () => {
  test.use({ userAgent: ANDROID, viewport: { width, height: 860 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul' });
  test('그날 사진부터 보이고, 누른 차례로 일기에 사본이 들어가며 원본 표시가 남는다', async ({ page }) => {
    const s = await openDiaryWithPhotos(page), ed = await openPicker(page);
    await expect(day(page)).toHaveText('10월 6일 12'); // 폰 11 + 원드라이브 2 - 같은 사진 1, 동영상은 없음
    await expect(pickCells(page)).toHaveCount(12);
    await expect(day(page)).toHaveAttribute('aria-pressed', 'true');
    // 창은 화면 가득: 위는 화면 맨 위, 아래는 하단바 바로 위.
    const box = await laidOutBox(picker(page)), floor = width <= 760 ? (await laidOutBox(page.locator('.mobile-tabs'))).y : 860; // 넓은 폴드에는 하단바가 없다
    expect(box.x).toBe(0); expect(box.y).toBe(0); expect(Math.round(box.width)).toBe(width);
    expect(Math.abs(box.y + box.height - floor)).toBeLessThanOrEqual(1);
    await shot(page, `picker-${width}-day`);
    const top = (await laidOutBox(pickCells(page).nth(3))).y;
    await pickCells(page).nth(3).tap(); await pickCells(page).nth(1).tap(); await pickCells(page).nth(2).tap(); await pickCells(page).nth(1).tap();
    expect((await laidOutBox(pickCells(page).nth(3))).y).toBe(top); // 아래 막대가 떠도 격자는 움직이지 않는다
    const want = await picked(page); expect(want).toHaveLength(2); await expect(ok(page)).toHaveText('넣기 2');
    await shot(page, `picker-${width}-picked`);
    const names = { 'O2': 'od_a' };
    await ok(page).tap();
    await expect(picker(page)).toHaveCount(0);
    await expect(ed.locator('.diary-thumb')).toHaveCount(2); // 올리기 전에 작은 그림이 먼저 보인다
    await expect.poll(() => s.uploads.length).toBe(2);
    await expect(ed.locator('.diary-thumb.pending')).toHaveCount(0);
    expect(s.uploads.map(u => u.name.replace(/\.\w+$/, ''))).toEqual(want.map(id => names[id] || `IMG_${id.replace('ph:', '')}`));
    for (const u of s.uploads) expect(u.taken.slice(0, 10)).toBe(DAY); // 찍은 때는 목록 값
    await ed.locator('[data-diary-save]').tap(); await expect(ed).toBeHidden();
    await expect.poll(() => Object.values(s.rows[0].metadata.photo_origins || {})).toEqual(want.map(id => id.startsWith('ph:') ? `phone:ms:${id.slice(3)}` : `onedrive:${id}`));
    expect(s.errors).toEqual([]);
  });
  test('꾹 눌러 끌면 지나간 칸이 누른 칸부터 차례로 골라지고(위·아래), 되돌아오면 줄어든다', async ({ page }) => {
    await openDiaryWithPhotos(page); await openPicker(page); await expect(pickCells(page)).toHaveCount(12);
    const ids = await pickCells(page).evaluateAll(l => l.map(c => c.dataset.photosId)), f = await finger(page);
    await f.down(await mid(page, 1)); await expect.poll(() => picked(page)).toEqual([ids[1]]);
    await f.to(await mid(page, 3)); await expect.poll(() => picked(page)).toEqual(ids.slice(1, 4));
    await f.to(await mid(page, 2)); await expect.poll(() => picked(page)).toEqual(ids.slice(1, 3)); await f.up();
    await f.down(await mid(page, 8)); await expect.poll(() => picked(page)).toEqual([ids[1], ids[2], ids[8]]);
    await f.to(await mid(page, 6)); await expect.poll(() => picked(page)).toEqual([ids[1], ids[2], ids[8], ids[7], ids[6]]); await f.up();
    await settled(page); expect(await picked(page)).toHaveLength(5); // 손 뗀 뒤 따라온 누르기가 바꾸지 않는다
  });
});

test.describe('폰 412', () => {
  test.use({ userAgent: ANDROID, viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul' });
  test('[모든 사진]은 한 쪽씩만 읽고 아래로 가면 이어 읽는다. 고른 것은 보기를 바꿔도 남는다', async ({ page }) => {
    const s = await openDiaryWithPhotos(page); await openPicker(page); await expect(pickCells(page)).toHaveCount(12);
    await pickCells(page).nth(4).tap(); const keep = await picked(page);
    s.reads.length = 0; await all(page).tap();
    await expect.poll(() => pickCells(page).count()).toBeGreaterThan(60);
    expect(s.reads.filter(r => r.phone)).toHaveLength(1); // 처음에는 출처마다 한 쪽
    expect(await picked(page)).toEqual(keep); await expect(ok(page)).toHaveText('넣기 1');
    const before = await pickCells(page).count(); await shot(page, 'picker-412-all');
    await picker(page).locator('[data-ppk-body]').evaluate(b => { b.scrollTop = b.scrollHeight; });
    await expect.poll(() => pickCells(page).count()).toBeGreaterThan(before);
    expect(s.errors).toEqual([]);
  });
  test('그날 0장이면 모든 사진으로 열고, [그날]을 누르면 사진 없음', async ({ page }) => {
    await openDiaryWithPhotos(page, { phone: phoneShots({ today: 0 }), od: [] }); await openPicker(page);
    await expect(all(page)).toHaveAttribute('aria-pressed', 'true'); await expect(day(page)).toHaveText('10월 6일 0');
    await expect.poll(() => pickCells(page).count()).toBeGreaterThan(20);
    await day(page).tap(); await expect(picker(page).locator('[data-ppk-foot]')).toHaveText('사진 없음');
  });
  test('거르기: 스크린샷·★', async ({ page }) => {
    await openDiaryWithPhotos(page, { stars: [{ source: 'phone', item_key: 'ms:3', taken_day: DAY }, { source: 'onedrive', item_key: 'O4', taken_day: '2026-08-27' }] }); await openPicker(page);
    const filter = picker(page).locator('[data-ppk-filter]');
    await expect(pickCells(page)).toHaveCount(12); await filter.selectOption('star'); await expect(pickCells(page)).toHaveCount(1);
    await all(page).tap(); await expect(pickCells(page)).toHaveCount(2);
    await filter.selectOption('shot'); await expect.poll(() => pickCells(page).count()).toBeGreaterThan(20);
    await expect(day(page)).toHaveText('10월 6일 12'); // 그날 장수는 거르기와 상관없다
  });
  test('일기 사진은 20장까지: 넘치면 거기서 멈추고 한 줄로 알린다', async ({ page }) => {
    await openDiaryWithPhotos(page, { phone: phoneShots({ today: 30, past: 2 }) }); await openPicker(page); await expect(pickCells(page)).toHaveCount(31);
    await picker(page).locator('[data-photos-day-pick]').tap();
    await expect(ok(page)).toHaveText('넣기 20'); await expect(picker(page).locator('[data-ppk-say]')).toHaveText('일기 사진은 20장까지예요');
    await pickCells(page).first().tap(); await expect(ok(page)).toHaveText('넣기 19'); await expect(picker(page).locator('[data-ppk-say]')).toBeEmpty();
    // 알림·막대는 하단바 위에 있다.
    const b = await laidOutBox(ok(page)), bar = await laidOutBox(page.locator('.mobile-tabs')); expect(b.y + b.height).toBeLessThanOrEqual(bar.y);
  });
  test('이미 넣은 사진은 [넣음]이고 고를 수 없다(같은 사진의 다른 출처 칸도)', async ({ page }) => {
    const rows = [{ id: 'd1', workspace_id: 'w', kind: 'diary', journal_day: DAY, title: null, raw_text: '글', occurred_at: '2026-10-06T01:00:00Z', created_at: '2026-10-06T01:00:00Z', updated_at: '2026-10-06T01:00:00Z', archived_at: null,
      attachments: [{ drive_file_id: 'a1', file_name: 'a.jpg', mime_type: 'image/jpeg', size_bytes: 9 }], metadata: { photo_origins: { a1: 'phone:ms:1' } } }];
    await openDiaryWithPhotos(page, { rows }); await openPicker(page, { edit: true }); await expect(pickCells(page)).toHaveCount(12);
    const mine = picker(page).locator('[data-photos-id="O1"]'); await expect(mine.locator('.ppk-in')).toHaveText('넣음');
    await mine.tap({ force: true }); expect(await picked(page)).toEqual([]);
    await picker(page).locator('[data-photos-day-pick]').tap(); await expect(ok(page)).toHaveText('넣기 11');
  });
  test('뒤로가기는 한 겹씩: 메뉴 → 크게 보기 → 고른 것 풀기 → 창. 쓰던 글은 그대로', async ({ page }) => {
    await openDiaryWithPhotos(page); const ed = await openDiaryEditor(page); await ed.locator('.ProseMirror').click(); await page.keyboard.type('쓰던 글');
    await ed.locator('[data-diary-pick]').click(); await expect(pickCells(page)).toHaveCount(12);
    await pickCells(page).nth(2).tap(); await pickCells(page).nth(4).tap();
    await picker(page).locator('[data-ppk-more]').tap(); await expect(page.locator('#photoPickMenu')).toBeVisible(); await shot(page, 'picker-412-menu');
    await page.goBack(); await expect(page.locator('#photoPickMenu')).toBeHidden(); expect(await picked(page)).toHaveLength(2);
    await picker(page).locator('.ppk-thumb').first().tap(); const big = page.locator('.basket-photo-view'); await expect(big).toBeVisible(); await expect(big.locator('.basket-photo-pick')).toHaveText('선택 1'); await shot(page, 'picker-412-big');
    await big.locator('.basket-photo-pick').tap(); await expect(ok(page)).toHaveText('넣기 1'); await big.locator('.basket-photo-pick').tap(); await expect(ok(page)).toHaveText('넣기 2');
    await page.goBack(); await expect(big).toHaveCount(0); expect(await picked(page)).toHaveLength(2);
    await page.goBack(); await expect.poll(() => picked(page)).toEqual([]); await expect(picker(page)).toBeVisible();
    await page.goBack(); await expect(picker(page)).toHaveCount(0); await expect(ed.locator('.ProseMirror')).toHaveText('쓰던 글'); await expect(ed).toBeVisible();
    // 고른 채 ✕로 바로 닫아도 기록 칸이 남지 않아, 다시 열고 뒤로 가면 창만 닫힌다.
    await ed.locator('[data-diary-pick]').click(); await expect(pickCells(page)).toHaveCount(12); await pickCells(page).first().tap(); await picker(page).locator('[data-ppk-close]').tap(); await expect(picker(page)).toHaveCount(0); await expect(ed).toBeVisible();
    await ed.locator('[data-diary-pick]').click(); await expect(pickCells(page)).toHaveCount(12); await page.goBack(); await expect(picker(page)).toHaveCount(0); await expect(ed).toBeVisible();
  });
  test('사진 찍기·이 기기의 파일은 고른 사진 뒤에 붙어 바로 들어간다', async ({ page }) => {
    const s = await openDiaryWithPhotos(page), ed = await openPicker(page); await expect(pickCells(page)).toHaveCount(12); await pickCells(page).nth(2).tap();
    const chooser = page.waitForEvent('filechooser'); await picker(page).locator('[data-ppk-camera]').tap(); const fc = await chooser;
    expect(await fc.element().getAttribute('capture')).toBe('environment'); await fc.setFiles([pickPng('찍음.png')]);
    await expect(picker(page)).toHaveCount(0); await expect(ed.locator('.diary-thumb')).toHaveCount(2); await expect(ed.locator('.diary-thumb.pending')).toHaveCount(0); expect(s.uploads).toHaveLength(2);
    await ed.locator('[data-diary-pick]').click(); await picker(page).locator('[data-ppk-more]').tap();
    const second = page.waitForEvent('filechooser'); await page.locator('#photoPickMenu [data-ppk-files]').tap(); await (await second).setFiles([pickPng('a.png'), pickPng('b.png')]);
    await expect(ed.locator('.diary-thumb')).toHaveCount(4);
  });
  test('늦은 출처: 폰 사진이 먼저 보이고, 늦게 온 사진은 날짜 자리에 끼되 보던 줄은 그대로. 장수는 다 온 뒤에', async ({ page }) => {
    let free; const od = new Promise(r => { free = r; });
    await openDiaryWithPhotos(page, { phone: phoneShots({ today: 60 }), hold: { od } }); await openPicker(page);
    await expect(pickCells(page)).toHaveCount(60); await expect(picker(page).locator('[data-ppk-n] .wait-inline')).toHaveCount(1);
    await picker(page).locator('[data-ppk-body]').evaluate(b => { b.scrollTop = 500; }); await settled(page);
    const look = picker(page).locator('[data-photos-id="ph:33"]'), y = (await laidOutBox(look)).y;
    free(); await expect(pickCells(page)).toHaveCount(61); await settled(page); await expect(day(page)).toHaveText('10월 6일 61');
    expect(Math.abs((await laidOutBox(look)).y - y)).toBeLessThanOrEqual((await laidOutBox(look)).height + 2); // 한 칸 밀려도 보던 줄 언저리
  });
  test('한 출처가 막혀도 나머지는 보이고 [다시]로 이어진다', async ({ page }) => {
    await openDiaryWithPhotos(page, { fail: { od: 1 } }); await openPicker(page); await expect(pickCells(page)).toHaveCount(11);
    await expect(picker(page).locator('[data-wait-fail]')).toBeVisible(); await picker(page).locator('[data-ppk-retry]').tap();
    await expect(pickCells(page)).toHaveCount(12); await expect(picker(page).locator('[data-wait-fail]')).toHaveCount(0);
  });
  test('폰 사진 접근이 없으면 [허용] 한 줄이고 다른 출처는 보인다. 허용하면 바로 보인다', async ({ page }) => {
    await openDiaryWithPhotos(page, { access: 'none' }); await openPicker(page); await expect(pickCells(page)).toHaveCount(2);
    await picker(page).locator('[data-ppk-ask]').tap(); await expect(pickCells(page)).toHaveCount(12); await expect(picker(page).locator('[data-ppk-ask]')).toHaveCount(0);
  });
  test('일부만 허용이면 한 줄로 알린다', async ({ page }) => {
    await openDiaryWithPhotos(page, { access: 'partial' }); await openPicker(page); await expect(picker(page).locator('.ppk-note')).toHaveText('폰 사진은 선택한 것만 보여요 더 선택');
  });
  test('못 받은 사진은 일기의 [다시 올리기]로 다시 받는다', async ({ page }) => {
    let good = false; const s = await openDiaryWithPhotos(page, { blob: () => good }), ed = await openPicker(page); await expect(pickCells(page)).toHaveCount(12);
    await picker(page).locator('[data-photos-id="ph:5"]').tap(); await ok(page).tap(); await expect(ed.locator('.diary-thumb')).toHaveCount(1);
    const again = page.getByRole('button', { name: '못 올린 사진 다시 올리기' }); await expect(again).toBeVisible(); expect(s.uploads).toHaveLength(0);
    good = true; await again.tap(); await expect.poll(() => s.uploads.length).toBe(1); await expect(ed.locator('.diary-thumb.pending')).toHaveCount(0);
  });
  test('전체 기능이 없는 계정은 전처럼 기본 창이고 사진을 읽지 않는다', async ({ page }) => {
    asUser(page); const s = await openDiaryWithPhotos(page), ed = await openDiaryEditor(page); s.reads.length = 0;
    const chooser = page.waitForEvent('filechooser'); await ed.locator('[data-diary-pick]').click(); await chooser;
    await expect(picker(page)).toHaveCount(0); expect(s.reads).toEqual([]);
  });
  test('폭을 바꿔도(접었다 펴기) 고른 것이 남는다', async ({ page }) => {
    await openDiaryWithPhotos(page); await openPicker(page); await expect(pickCells(page)).toHaveCount(12); await pickCells(page).nth(3).tap(); const keep = await picked(page);
    await page.setViewportSize({ width: 884, height: 860 }); expect(await picked(page)).toEqual(keep); expect(Math.round((await laidOutBox(picker(page))).width)).toBe(884);
  });
});

test.describe('PC 1280', () => {
  test.use({ viewport: { width: 1280, height: 860 }, timezoneId: 'Asia/Seoul' });
  const sources = { onedrive: true, gdrive: false, phone: false };
  const od = phoneShots({ today: 20, past: 50 }).map(m => ({ ...m, id: 'P' + m.id }));
  test('가운데 창, 끌기·Shift·Ctrl+A·방향키·우클릭 크게 보기·Esc 한 겹씩. 카메라 단추는 없다', async ({ page }) => {
    const s = await openDiaryWithPhotos(page, { app: false, sources, od }); await openPicker(page); await expect(pickCells(page)).toHaveCount(20);
    const box = await laidOutBox(picker(page)); expect(box.width).toBe(900); expect(Math.abs(box.x * 2 + box.width - 1280)).toBeLessThanOrEqual(1);
    await expect(picker(page).locator('[data-ppk-camera]')).toHaveCount(0); await shot(page, 'picker-1280-day');
    const ids = await pickCells(page).evaluateAll(l => l.map(c => c.dataset.photosId)), a = await mid(page, 9), b = await mid(page, 11);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
    expect(await picked(page)).toEqual(ids.slice(9, 12));
    await pickCells(page).nth(12).click(); await pickCells(page).nth(14).click({ modifiers: ['Shift'] }); expect(await picked(page)).toEqual(ids.slice(9, 15));
    await pickCells(page).nth(0).focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); await expect(pickCells(page).nth(9)).toBeFocused();
    await page.keyboard.press('Space'); expect(await picked(page)).toEqual(ids.slice(10, 15));
    await pickCells(page).nth(1).click({ button: 'right' }); await page.locator('#photoPickMenu [data-ppk-see]').click(); await expect(page.locator('.basket-photo-view')).toBeVisible();
    await page.keyboard.press('Escape'); await expect(page.locator('.basket-photo-view')).toHaveCount(0); await expect(picker(page)).toBeVisible(); expect(await picked(page)).toHaveLength(5);
    await page.keyboard.press('Control+a'); await expect(ok(page)).toHaveText('넣기 20');
    await page.keyboard.press('Escape'); await expect.poll(() => picked(page)).toEqual([]); await expect(picker(page)).toBeVisible();
    await page.keyboard.press('Escape'); await expect(picker(page)).toHaveCount(0); expect(s.errors).toEqual([]);
  });
  test('⋯ 크기는 메뉴를 닫지 않고 칸 수를 바꾼다', async ({ page }) => {
    await openDiaryWithPhotos(page, { app: false, sources, od }); await openPicker(page); await expect(pickCells(page)).toHaveCount(20);
    const w = (await laidOutBox(pickCells(page).first())).width; await picker(page).locator('[data-ppk-more]').click(); await page.locator('#photoPickMenu [data-photo-size="1"]').click();
    await expect(page.locator('#photoPickMenu')).toBeVisible(); expect((await laidOutBox(pickCells(page).first())).width).toBeGreaterThan(w); await shot(page, 'picker-1280-menu');
  });
  test('원드라이브 연결이 없으면 기본 창', async ({ page }) => {
    await openDiaryWithPhotos(page, { app: false, sources, connected: false }); const ed = await openDiaryEditor(page);
    const chooser = page.waitForEvent('filechooser'); await ed.locator('[data-diary-pick]').click(); await chooser; await expect(picker(page)).toHaveCount(0);
  });
});
