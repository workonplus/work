import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, P, GRAY } from './helpers/wardrobe-server.mjs';
import { lookServer, odPhoto, person, place } from './helpers/look-server.mjs';

// 요청 #5215(설계 docs/design/wardrobe-looks.md 1~3절): 코디 달력에서 날을 누르면 그날 찍은 사진이 먼저, 옷차림이 보이는 사진은 추천으로 맨 앞, 그런 사진이 있는데 안 적은 날은 달력에 표시. 가짜 서버·지어낸 그림만. 시계 2026-10-06 10:00 KST.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 780, true]], TODAY = '2026-10-06', DAY = '2026-10-04', BARE = '2026-10-03', DONE = '2026-10-02';
const KNIT = U(101), line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false });
const NOTES = () => [note(KNIT, '가상 회색 니트', U(2), { props: { [P.color.id]: GRAY } }), note(U(301), '10월 2일 입은 옷', U(4), { metadata: { folder_id: U(4), wardrobe: { shot: true, worn: [DONE], outfit: [line(KNIT, 'knit')] } } })];
// 한국 시간 10월 4일의 처음과 끝(00:10, 23:50)도 그날이다. 앞날 밤 사진은 서버가 다른 날로 준다.
const DAYS = () => ({ [DAY]: [odPhoto('sky', '2026-10-03T15:10:00Z'), odPhoto('mirror', '2026-10-04T00:20:00Z'), odPhoto('burst', '2026-10-04T00:20:01Z'), odPhoto('screen', '2026-10-04T01:00:00Z', 'Screenshot_1.png'), odPhoto('night', '2026-10-04T14:50:00Z')], '2026-10-05': [odPhoto('other', '2026-10-05T03:00:00Z')] });
const PICS = { mirror: person([140, 140, 146], [45, 60, 92]), burst: person([140, 140, 146], [45, 60, 92]), sky: place([120, 170, 220], [140, 150, 110]), night: place([30, 36, 60], [50, 50, 60]) };
const LOOKS = () => ({ photos: [{ s: 'onedrive', k: 'mirror', d: DAY, r: 3, l: false }, { s: 'phone', k: 'ms:9', d: BARE, r: 2, l: false }, { s: 'phone', k: 'ms:8', d: DONE, r: 2, l: false }, { s: 'phone', k: 'ms:7', d: '2025-12-24', r: 2, l: false }] });

const view = page => page.locator('#wardrobeView'), sheet = page => page.locator('#lifeWornSheet'), cell = (page, d) => view(page).locator(`[data-lc-day="${d}"]`), row = page => sheet(page).locator('[data-lc-day-row]'), shotsIn = page => row(page).locator('[data-lc-day-shot]'), says = page => sheet(page).locator('[data-lc-say]');
const kept = s => s.notes.filter(n => n.metadata?.wardrobe?.shot && n.id !== U(301));
async function open(page, width, height, { days = DAYS(), looks = LOOKS(), connected = true, ids = null, ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: [...closet(), folder(6, '겉옷', U(1))], notes: NOTES(), ...server }), od = lookServer(page, { days, looks, pictures: PICS, connected, ids }); srv.s.photo = PICS.mirror; srv.s.wear = () => [];
  await openHome(page, { menuLayout: null, query: '?view=wardrobe', beforeLoad: async () => { await srv.install(); await od.install(); } }); await expect(cell(page, TODAY)).toBeAttached(); return { s: srv.s, od: od.s, errors };
}
const settled = page => sheet(page).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
// 하단바 위에서 끝나고 가로로 넘치지 않는다.
async function fits(page) {
  await settled(page); const box = await sheet(page).boundingBox(), bar = await page.evaluate(() => { const b = [...document.querySelectorAll('.mobile-tabs,#mobileTabs,.kptu-mobile-tabs')].find(x => x.getClientRects().length); return b ? b.getBoundingClientRect().top : innerHeight; });
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(bar + 1); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
}

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('날을 누르면 그날 찍은 사진이 먼저, 추천이 맨 앞, 눌러야 저장된다', async ({ page }) => {
    const { s, od, errors } = await open(page, width, height); await cell(page, DAY).click();
    await expect(shotsIn(page)).toHaveCount(5); expect(await shotsIn(page).evaluateAll(b => b.map(x => x.dataset.lcDayShot))).toEqual(['mirror', 'sky', 'burst', 'night', 'screen']); // 추천 → 찍은 차례(연속 촬영도) → 화면 캡처
    await expect(row(page).locator('.lc-shot-tag')).toHaveCount(1); await expect(shotsIn(page).first()).toHaveAttribute('aria-label', '사진 1 09:20 추천'); await expect(shotsIn(page).nth(1)).toHaveAttribute('aria-label', '사진 2 00:10'); await expect(shotsIn(page).first().locator('img')).toHaveJSProperty('complete', true);
    await expect(sheet(page).locator('[data-lc-photo="file"]')).toBeVisible(); expect(await sheet(page).locator('[data-lc-photo="camera"]').count()).toBe(touch ? 1 : 0); await fits(page);
    expect(kept(s)).toEqual([]); expect(od.words).toEqual([]); // 보기만 해서는 아무것도 저장되지 않는다
    await shotsIn(page).first().click(); await expect(sheet(page).locator('[data-lc-save]')).toBeVisible(); await expect(sheet(page).locator('[data-lc-date]')).toHaveValue(DAY); await expect.poll(() => kept(s).map(n => [n.metadata.wardrobe.worn, n.attachments.length, n.attachments[0]?.taken_at])).toEqual([[[DAY], 1, '2026-10-04T00:20:00.000Z']]);
    expect(od.bytes).toEqual([['mirror', 'large']]); await expect.poll(() => od.words).toEqual([{ workspace_id: 'w', source: 'onedrive', item_key: 'mirror', word: '입은 옷', origin: 'auto', label: `wear:${kept(s)[0].id}`, score: null, taken_day: DAY }]); await fits(page);
    // 이미 적은 날에도 그날 사진으로 하나 더, 다른 길(＋ 사진·앨범)도 그대로
    await sheet(page).locator('[data-lc-more-day]').click(); await expect(shotsIn(page)).toHaveCount(5); await fits(page); await shotsIn(page).nth(1).click(); await expect.poll(() => kept(s).length).toBe(2); await expect(sheet(page).locator('[data-lc-tab]')).toHaveCount(2);
    await page.goBack(); await expect(sheet(page)).toHaveCount(0); await expect(view(page)).toBeVisible(); await expect(cell(page, DAY).locator('.lc-more')).toHaveText('2'); expect(errors).toEqual([]);
  });

  test('달력 표시: 사진이 있는데 안 적은 날만, 달력과 함께 한 번에', async ({ page }) => {
    const { od, errors } = await open(page, width, height); await expect(cell(page, DAY).locator('.lc-look')).toBeAttached(); await expect(cell(page, BARE).locator('.lc-look')).toBeAttached(); await expect(view(page).locator('.lc-look')).toHaveCount(2);
    await expect(cell(page, DONE).locator('.lc-look')).toHaveCount(0); await expect(cell(page, DONE).locator('.lc-pic')).toBeAttached(); await expect(cell(page, DAY)).toHaveAttribute('aria-label', '10.4 (일) 옷차림 사진 있음'); await expect(cell(page, TODAY)).not.toHaveAttribute('aria-label', /옷차림/);
    expect(od.calls).toEqual([{ p_from: '2025-11-01', p_to: '2026-10-31', p_photos: false }]); expect(od.photos.filter(m => m !== '2026-10')).toEqual([]); expect(od.bytes).toEqual([]); // 달력 때문에 사진 목록·그림을 받지 않는다
    // 달을 넘겨도 열두 달 안이면 다시 묻지 않는다
    for (let i = 0; i < 10; i++) await view(page).locator('[data-lc-month="-1"]').click(); await expect(cell(page, '2025-12-24').locator('.lc-look')).toBeAttached(); expect(od.calls.length).toBe(1); await view(page).locator('[data-lc-month="-1"]').click(); await expect(view(page).locator('.lc .lw-cal-month')).toHaveText('2025년 11월');
    await view(page).locator('[data-lc-month="-1"]').click(); await expect(view(page).locator('.lc .lw-cal-month')).toHaveText('2025년 10월'); expect(od.calls.at(-1)).toEqual({ p_from: '2024-11-01', p_to: '2025-10-31', p_photos: false }); expect(errors).toEqual([]);
  });

  test('사진이 없는 날·읽는 동안·있는 날: 창의 높이와 단추 자리가 같다', async ({ page }) => {
    const { od, errors } = await open(page, width, height); let free; od.hold = new Promise(ok => { free = ok; });
    const place = async () => { await settled(page); return [(await sheet(page).boundingBox()).height, (await sheet(page).locator('[data-lc-photo="file"]').boundingBox()).y].map(Math.round); };
    await view(page).locator('[data-lc-month="-1"]').click(); await cell(page, '2026-09-10').click(); await expect(row(page)).toHaveAttribute('aria-busy', 'true'); const waiting = await place(); await fits(page);
    free(); await expect(row(page)).toHaveClass(/is-empty/); expect(await place()).toEqual(waiting); await expect(shotsIn(page)).toHaveCount(0); await page.keyboard.press('Escape'); await expect(sheet(page)).toHaveCount(0);
    await view(page).locator('[data-lc-month="1"]').click(); await cell(page, DAY).click(); await expect(shotsIn(page)).toHaveCount(5); expect(await place()).toEqual(waiting); expect(errors).toEqual([]);
  });
});

test('후보 함수가 아직 없거나 원드라이브가 끊겨도 달력과 사진 고르기는 그대로', async ({ page }) => {
  const { s, od, errors } = await open(page, 412, 860, { looks: { missing: true } }); await expect(view(page).locator('.lc-look')).toHaveCount(0); await cell(page, DAY).click(); await expect(shotsIn(page)).toHaveCount(5); await expect(row(page).locator('.lc-shot-tag')).toHaveCount(0); expect(od.calls.length).toBe(1);
  await sheet(page).locator('[data-lc-file="file"]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PICS.mirror }); await expect.poll(() => kept(s).map(n => n.metadata.wardrobe.worn)).toEqual([[DAY]]); expect(od.words).toEqual([]); expect(errors).toEqual([]);
});
test('원드라이브를 연결하지 않았으면 고르는 길만', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { connected: false }); await cell(page, DAY).click(); await expect(row(page)).toHaveClass(/is-empty/); await expect(sheet(page).locator('[data-lc-photo="file"]')).toBeVisible(); expect(errors).toEqual([]);
});
test('사진을 못 가져오면 알리고 다시 누를 수 있고, 가져오는 동안 창을 닫아도 저장된다', async ({ page }) => {
  const { s, od, errors } = await open(page, 412, 860); od.fail.add('photo'); await cell(page, DAY).click(); await shotsIn(page).first().click(); await expect(says(page)).toHaveText('사진을 가져오지 못했어요. 다시 눌러 주세요'); expect(kept(s)).toEqual([]);
  let free; od.byteHold = new Promise(ok => { free = ok; }); await shotsIn(page).first().click(); await expect(says(page)).toHaveText('사진 가져오는 중'); await page.keyboard.press('Escape'); await expect(sheet(page)).toHaveCount(0); free();
  await expect.poll(() => kept(s).map(n => n.attachments.length)).toEqual([1]); await expect(sheet(page)).toHaveCount(0); await expect(cell(page, DAY).locator('.lc-pic')).toBeAttached(); await expect(cell(page, DAY).locator('.lc-look')).toHaveCount(0); expect(errors).toEqual([]);
});
test('표시가 늦게 와도 칸 자리가 밀리지 않는다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { looks: { ...LOOKS(), delay: 2600 } }); const at = async () => (await view(page).locator('.lc-grid').boundingBox()), before = await at(); await expect(view(page).locator('.lc-look')).toHaveCount(0); await expect(view(page).locator('.lc-look')).toHaveCount(2); expect(await at()).toEqual(before); expect(errors).toEqual([]);
});

test('사진 한 장 빼기와 되돌리기: 그날 사진과 옷 사진', async ({ page }) => {
  const pic = id => ({ drive_file_id: id, file_name: `${id}.png`, mime_type: 'image/png', size: 70 }), notes = [note(KNIT, '가상 회색 니트', U(2), { attachments: [pic('k1')] }), note(U(301), '10월 2일 입은 옷', U(4), { attachments: [pic('a1'), pic('a2')], metadata: { folder_id: U(4), wardrobe: { shot: true, worn: [DONE], outfit: [line(KNIT, 'knit')] } } })];
  const { s, errors } = await open(page, 412, 860, { notes }), files = id => s.notes.find(n => n.id === id).attachments.map(f => f.drive_file_id), undo = () => page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }).click();
  await cell(page, DONE).click(); const big = page.locator('[data-basket-photo-view]'), more = big.locator('.basket-photo-more-btn'), out = big.getByRole('button', { name: '이 사진 빼기' }); await sheet(page).locator('[data-lc-pic="a1"]').click(); await more.click(); await out.click(); await expect(big).toHaveCount(0); await expect.poll(() => files(U(301))).toEqual(['a2']); await expect(sheet(page).locator('[data-lc-pic]')).toHaveCount(1); await sheet(page).locator('[data-lc-wide="photo"]').click(); await more.click(); await expect(out).toHaveCount(0); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await expect(big).toHaveCount(0); // 마지막 한 장은 기록 [삭제]로
  await page.keyboard.press('Escape'); await undo(); await expect.poll(() => files(U(301))).toEqual(['a1', 'a2']); expect(s.notes.find(n => n.id === U(301)).metadata.wardrobe.worn).toEqual([DONE]);
  await view(page).locator('[data-lw-tab="cloth"]').click(); await view(page).locator(`[data-lw-card="${KNIT}"]`).click({ button: 'right' }); await page.getByRole('menuitem', { name: '사진 빼기' }).or(page.locator('.row-menu, [role="menu"]').getByText('사진 빼기', { exact: true })).first().click(); await expect.poll(() => files(KNIT)).toEqual([]); await expect(view(page).locator(`[data-lw-card="${KNIT}"] .lw-ico`)).toBeAttached();
  s.fail.add('patch'); await undo(); await page.waitForTimeout(300); expect(files(KNIT)).toEqual([]); await expect(view(page).locator(`[data-lw-card="${KNIT}"] .lw-ico`)).toBeAttached(); expect(errors).toEqual([]);
});

test.describe('폰 앱', () => {
  const KEY = 'PhoneKeyForTest_0123456789', shot = (id, name, at) => ({ id, name, day: DAY, taken_at: at, uploaded_at: at, size_bytes: 11, approx: false, kind: 'photo', width: 9, height: 12, duration_ms: null, screenshot: false });
  test.use({ hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.65' });
  test('폰 사진에 붙은 후보를 같은 원드라이브 사진에 잇는다: 그 자리에서 추천, PC용 표시는 한 줄', async ({ page }) => {
    await page.addInitScript(key => { const listeners = [], prev = window.KPTUAppShell; window.KPTUAppShell = { postMessage(m) { if (m === 'photos:hello') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true}` })), 0); prev?.postMessage?.(m); }, addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); } }; }, KEY);
    const { od, errors } = await open(page, 412, 860, { looks: { photos: [{ s: 'phone', k: 'ms:9', d: DAY, r: 2, l: false }, { s: 'phone', k: 'ms:5', d: DAY, r: 1, l: false }] }, ids: [shot('9', 'MIRROR.jpg', '2026-10-04T00:20:01Z'), shot('5', 'elsewhere.jpg', '2026-10-04T02:00:00Z')] });
    const linked = { workspace_id: 'w', source: 'onedrive', item_key: 'mirror', word: '입은 옷', origin: 'auto', label: 'ms:9', score: null, taken_day: DAY };
    await expect.poll(() => od.words[0]).toEqual(linked); await cell(page, DAY).click(); await expect(shotsIn(page)).toHaveCount(6); await expect(row(page).locator('.lc-shot-tag')).toHaveCount(2); expect(await shotsIn(page).evaluateAll(b => b.slice(0, 2).map(x => x.dataset.lcDayShot))).toEqual(['mirror', 'ms:5']);
    expect(od.words.every(w => w.item_key === 'mirror')).toBe(true); expect(errors).toEqual([]);
  });
});
