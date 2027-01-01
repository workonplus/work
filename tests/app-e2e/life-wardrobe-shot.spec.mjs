import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, P, GRAY, NAVY, artPng } from './helpers/wardrobe-server.mjs';
import { reload, enlarge, shrink, full, bigPic } from './helpers/wardrobe-lay.mjs';

// 요청 #5186(설계 docs/design/wardrobe-shot.md): 옷장 [코디]에 그날 입은 옷 사진을 올리면 달력에 사진과 코디 그림이 함께 남는다. 가짜 서버·가짜 옷·지어낸 그림만. 시계 2026-10-06 10:00 KST.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 780, true]], TODAY = '2026-10-06', YESTERDAY = '2026-10-05';
const [KNIT, KNIT2, SHIRT, PANTS, COAT, SHOES, LOOK] = [101, 109, 102, 103, 106, 107, 201].map(U), art = n => `artFile${String(n).padStart(20, 'A')}`;
const PICTURES = { [art(1)]: artPng([[10, 10, 80, 70, [140, 140, 146]]]), [art(2)]: artPng([[25, 20, 18, 60, [200, 180, 140]], [57, 20, 18, 60, [200, 180, 140]]]), [art(3)]: artPng([[32, 6, 36, 88, [45, 60, 92]]]) };
const cloth = (id, title, f, n, extra = {}) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: n ? { sheet: { code: `C-${n}${title.length}`, last: {}, pic: art(n) } } : {} }, ...extra });
const FOLDERS = () => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))], line = (id, layer) => ({ note_id: id, layer, order: 0, dx: 0, dy: 0, hidden: false, tuck: false });
const NOTES = () => [cloth(KNIT, '가상 회색 니트', 2, 1, { props: { [P.color.id]: GRAY } }), cloth(KNIT2, '가상 다른 니트', 2, 1), cloth(SHIRT, '가상 셔츠', 2, 0, { props: { [P.color.id]: NAVY } }), cloth(PANTS, '가상 바지', 3, 3), cloth(COAT, '가상 코트', 6, 2), cloth(SHOES, '가상 운동화', 7, 0)];
const look = (worn = []) => note(LOOK, '가상 출근', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit: [line(PANTS, 'bottom'), line(KNIT2, 'knit')], worn } } });
// 사람 모양으로 지어낸 사진(60 × 90): 얼굴 자리·회색 윗옷·남색 바지·흰 신발.
const PHOTO = artPng([[0, 0, 60, 90, [225, 222, 214]], [22, 6, 16, 14, [222, 190, 165]], [14, 20, 32, 28, [140, 140, 146]], [18, 48, 24, 32, [45, 60, 92]], [16, 80, 12, 6, [240, 240, 240]], [32, 80, 12, 6, [240, 240, 240]]], 60, 90), FILE = { name: 'photo.png', mimeType: 'image/png', buffer: PHOTO };
// 서버가 검사해 돌려주는 모양. 니트 = 확실, 바지 = 애매, 신발 = 내 옷에 없음.
const item = (slot, name, more = {}) => ({ photo: 1, slot, name, color: '', pattern: '민무늬', neck: '해당 없음', box: null, no: null, alike: [], ...more }), no = (b, t) => b.clothes.findIndex(c => c.text.startsWith(t)) + 1;
const READ = b => [item('knit', '회색 니트', { color: '회색', neck: '라운드', box: [.23, .22, .54, .31], no: no(b, '가상 회색 니트') }), item('bottom', '남색 바지', { color: '남색', box: [.3, .53, .4, .36], alike: [no(b, '가상 바지')] }), item('shoes', '흰색 운동화', { color: '흰색', box: [.26, .88, .5, .08] })];

const view = page => page.locator('#wardrobeView'), sheet = page => page.locator('#lifeWornSheet'), says = page => sheet(page).locator('[data-lc-say]'), day = (page, d = TODAY) => view(page).locator(`[data-lc-day="${d}"]`), slot = (page, s) => sheet(page).locator(`[data-lo-slot="${s}"]`);
const pick = (page, s, id = '') => slot(page, s).locator(`[data-lo-pick="${id}"]`), save = page => sheet(page).locator('[data-lc-save]'), notice = page => page.locator('.kptu-notice-text'), undo = page => page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }), trashed = page => page.locator('[data-undo-notice]');
const shots = s => s.notes.filter(n => n.metadata?.wardrobe?.shot), wear = (s, id) => s.notes.find(n => n.id === id)?.metadata.wardrobe || {}, rows = n => n.metadata.wardrobe.outfit.map(r => r.note_id).sort(), drawn = box => box.locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG).sort());
async function open(page, width, height, { wear: read = READ, notes = NOTES(), ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes, pictures: PICTURES, ...server }); srv.s.photo = PHOTO; srv.s.wear = read;
  await openHome(page, { menuLayout: null, query: '?view=wardrobe', beforeLoad: srv.install }); await expect(day(page)).toBeAttached(); return { ...srv, errors };
}
const shot = (n, d, files, worn = [], at = '00') => note(U(n), '입은 옷', U(4), { created_at: `2026-01-01T00:${at}:00Z`, attachments: files.map(f => ({ drive_file_id: f, file_name: 'a.png', mime_type: 'image/png', size: 70 })), metadata: { folder_id: U(4), wardrobe: { shot: true, worn: [d], outfit: worn } } });
const photo = (page, d = TODAY) => day(page, d).locator('[data-lc-day-shot] .lw-photo img:not(.img-slot-preview)'), mark = img => img.evaluate(i => { i.dataset.same = '1'; }), marked = img => img.evaluate(i => i.dataset.same === '1');
// 그 표시가 사진에 가리지 않고 맨 위에 있는가(가운데 점을 눌러 본다).
const onTop = el => el.evaluate(n => { n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
const give = async (page, files = FILE) => sheet(page).locator('[data-lc-file="file"]').setInputFiles(files);
const upload = async (page, files = FILE) => { await view(page).locator('[data-lc-new]').click(); await give(page, files); await expect(sheet(page).locator('[data-lc-save]')).toBeVisible(); };
// 찍은 때가 다른 사진(파일 시각): 고르기 칸에 직접 넣는다.
const giveDated = (page, list) => sheet(page).locator('[data-lc-file="file"]').evaluate((el, { list, bytes }) => { const t = new DataTransfer(); list.forEach((at, i) => t.items.add(new File([new Uint8Array(bytes)], `p${i}.png`, { type: 'image/png', lastModified: Date.parse(at) }))); el.files = t.files; el.dispatchEvent(new Event('change', { bubbles: true })); }, { list, bytes: [...PHOTO] });
const fits = async page => { await sheet(page).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished))); const box = await sheet(page).boundingBox(), size = page.viewportSize(), bar = await page.evaluate(() => { const b = [...document.querySelectorAll('.mobile-tabs,#mobileTabs,.kptu-mobile-tabs')].find(x => x.getClientRects().length); return b ? b.getBoundingClientRect().top : innerHeight; }); expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(Math.min(size.height, bar) + 1); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('사진 한 장: 먼저 저장 → 확실한 옷만 미리 고름 → 애매하면 고르고 없으면 새 옷 → 달력에 그림, 다시 열어도 그대로', async ({ page }) => {
    const { s, errors } = await open(page, width, height); await upload(page); await expect(says(page)).toHaveText('선택할 옷 2 · 하의·신발'); await fits(page);
    // 사진과 날짜는 이미 서버에, 정한 옷은 아직 없음(저절로 확정하지 않는다)
    const [rec] = shots(s); expect([rec.title, rec.metadata.wardrobe.worn, rec.metadata.wardrobe.outfit, rec.attachments.length, rec.metadata.folder_id]).toEqual(['10월 6일 입은 옷', [TODAY], [], 1, U(4)]); expect(wear(s, KNIT).worn).toBeUndefined();
    expect(s.wearCalls.length).toBe(1); expect(s.wearCalls[0].images[0]).toMatch(/^data:image\/jpeg;base64,/); expect(JSON.stringify(s.wearCalls[0].clothes)).not.toContain('0000-4000'); expect(Object.keys(s.wearCalls[0]).sort()).toEqual(['clothes', 'images', 'kind']);
    await expect(pick(page, 'knit', KNIT)).toHaveAttribute('aria-pressed', 'true'); await expect(slot(page, 'bottom').locator('[aria-pressed="true"]')).toHaveCount(0); await expect(slot(page, 'bottom')).toContainText('비슷한 옷이 있어요'); await expect(slot(page, 'shoes')).toContainText('내 옷에 없어 보여요');
    await pick(page, 'bottom', PANTS).click(); await expect(says(page)).toHaveText('선택할 옷 1 · 신발'); await sheet(page).locator('[data-lc-add="shoes"]').click(); const form = sheet(page).locator('.lc-new');
    await expect(form.locator('[data-lc-name]')).toHaveValue('흰색 운동화'); await expect(form.locator('[data-lc-kind] option:checked')).toHaveText('신발'); await expect(form.locator('img')).toBeVisible(); await form.locator('[data-lc-name]').fill('가상 새 신발'); await fits(page); await form.locator('[type="submit"]').click(); await expect(form).toHaveCount(0);
    await expect(says(page)).toHaveText(''); const shoe = s.notes.find(n => n.title === '가상 새 신발'); expect(shoe.metadata.folder_id).toBe(U(7)); await expect(pick(page, 'shoes', shoe.id)).toHaveAttribute('aria-pressed', 'true'); await expect.poll(() => shoe.attachments.length).toBe(1);
    expect(shots(s)[0].metadata.wardrobe.outfit).toEqual([]); await save(page).click(); await expect(sheet(page)).toHaveCount(0); await expect(notice(page)).toHaveText('10.6 (화) 입은 옷을 저장했어요');
    const want = [KNIT, PANTS, shoe.id].sort(); await expect.poll(() => rows(shots(s)[0])).toEqual(want); for (const id of want) await expect.poll(() => wear(s, id).worn_by).toEqual({ [TODAY]: [rec.id] }); expect(shots(s)[0].metadata.wardrobe.guess).toBeUndefined();
    await expect(view(page).locator('[data-lw-card]')).toHaveCount(0); // '내 코디'에는 섞이지 않는다
    await reload(page); await day(page).scrollIntoViewIfNeeded(); await expect(day(page).locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); expect(await drawn(day(page))).toEqual(want); await day(page).click();
    await expect(sheet(page).locator('[data-lc-photos] img:not(.img-slot-preview)')).toBeVisible(); expect(await drawn(sheet(page).locator('[data-lc-wide="draw"]'))).toEqual(want); await expect(sheet(page).locator('[data-lc-names]')).toContainText('가상 새 신발'); await expect(sheet(page).locator('[data-lc-swap]')).not.toHaveAttribute('open'); await expect(sheet(page).locator('[data-lc-outfit]')).toBeHidden(); await fits(page);
    // 그날 사진도 누르면 바로 전체 화면(2026-12-27 사용자 요청): 화면을 꽉 채우고, 뒤로가기 한 번이면 이 창 그대로.
    const big = page.locator('[data-basket-photo-view]'); await sheet(page).locator('[data-lc-wide="photo"]').click(); await expect(big.locator('.diary-photo img:not(.img-slot-preview)')).toBeVisible(); expect(await onTop(big.locator('.diary-photo img:not(.img-slot-preview)'))).toBe(true); expect(await big.boundingBox()).toMatchObject({ x: 0, y: 0, width, height });
    await page.goBack(); await expect(big).toHaveCount(0); await expect(sheet(page)).toBeVisible(); await expect(sheet(page).locator('[data-lc-wide="draw"]')).toBeVisible(); await sheet(page).locator('[data-lc-wide="photo"]').click(); await expect(big).toBeVisible(); await page.keyboard.press('Escape'); await expect(big).toHaveCount(0); await expect(sheet(page)).toBeVisible();
    // 코디 그림은 어디서 누르든 전체 화면(2026-12-27 사용자 결정): 뒤로가기·✕ 한 번이면 이 창 그대로.
    const art = sheet(page).locator('[data-lc-wide="draw"]'); await enlarge(page, art); expect(await drawn(bigPic(page))).toEqual(want); await expect(full(page).locator('[data-lo-full-names]')).toContainText('가상 새 신발'); await page.goBack(); await expect(full(page)).toHaveCount(0); await expect(sheet(page).locator('[data-lc-photos]')).toBeVisible(); await expect(art).toBeVisible();
    await enlarge(page, art); await shrink(page); await expect(sheet(page)).toBeVisible();
    await page.goBack(); await expect(sheet(page)).toHaveCount(0); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('wardrobe'); expect(s.wearCalls.length).toBe(1); expect(errors).toEqual([]);
  });

  test('읽기 실패·상한: 사진과 날짜는 남고 손으로 고른다, 다시 읽어도 손댄 자리는 그대로', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { wear: (b, n) => (n === 1 ? { status: 502, body: { error: 'ai_invalid_response' } } : n === 2 ? [...READ(b), item('hat', '모자', { no: 99, alike: [98, -1] })] : { status: 429, body: { error: 'daily_limit' } }) });
    await upload(page); await expect(says(page)).toContainText('옷을 읽지 못했어요'); expect(shots(s)[0].attachments.length).toBe(1); await expect(save(page)).toBeDisabled();
    await pick(page, 'knit', KNIT2).click(); await expect(save(page)).toBeEnabled(); await sheet(page).locator('[data-lc-again]').click(); await expect(says(page)).toHaveText('선택할 옷 3 · 하의·신발·모자'); await expect(pick(page, 'knit', KNIT2)).toHaveAttribute('aria-pressed', 'true'); await expect(pick(page, 'knit', KNIT)).toHaveAttribute('aria-pressed', 'false');
    await pick(page, 'hat').click(); await expect(says(page)).toHaveText('선택할 옷 2 · 하의·신발'); await save(page).click(); await expect.poll(() => rows(shots(s)[0])).toEqual([KNIT2]); expect(shots(s)[0].metadata.wardrobe.guess.map(g => g.slot)).toEqual(['bottom', 'shoes']); // 안 고른 자리는 다음에 이어서
    await day(page, YESTERDAY).click(); await give(page); await expect(says(page)).toHaveText('오늘 AI 사용 횟수를 다 썼어요. 아래에서 선택해 주세요'); await expect(sheet(page).locator('[data-lc-again]')).toHaveCount(0); expect(shots(s).map(n => n.metadata.wardrobe.worn[0]).sort()).toEqual([YESTERDAY, TODAY]);
    await page.keyboard.press('Escape'); await expect(day(page, YESTERDAY).locator('img')).toBeVisible(); await expect(day(page, YESTERDAY).locator('.lc-dot')).toBeVisible(); expect(errors).toEqual([]);
  });

  test('올리는 중·읽는 중에 다른 화면으로 떠나도 기록·사진·읽은 것이 남는다', async ({ page }) => {
    let up, ai; const { s, errors } = await open(page, width, height, { wear: async b => { await new Promise(ok => { ai = ok; }); return READ(b); } }); s.uploadHold = new Promise(ok => { up = ok; });
    await upload(page); await expect(says(page)).toHaveText('사진 저장 중'); await expect.poll(() => shots(s).length).toBe(1); await expect.poll(() => s.uploads).toBe(1); await page.goBack(); await expect(sheet(page)).toHaveCount(0); await page.evaluate(() => window.KPTURouter.go('habits', { source: 'delegated' })); await expect(view(page)).toBeHidden();
    await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await expect(day(page).locator('.lc-pic')).toBeAttached(); await page.evaluate(() => window.KPTURouter.go('habits', { source: 'delegated' })); // 올리는 중에 다시 읽어도 그날 칸에 있다
    up(); await expect.poll(() => shots(s)[0].attachments.length).toBe(1); await expect.poll(() => !!ai).toBe(true); ai(); await expect.poll(() => shots(s)[0].metadata.wardrobe.guess?.length).toBe(3);
    await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await day(page).click(); await expect(says(page)).toHaveText('선택할 옷 2 · 하의·신발'); await expect(pick(page, 'knit', KNIT)).toHaveAttribute('aria-pressed', 'true'); await reload(page); await day(page).click(); await expect(says(page)).toHaveText('선택할 옷 2 · 하의·신발'); expect(s.wearCalls.length).toBe(1); expect(errors).toEqual([]);
  });

  test('같은 날 두 번: 덮지 않고 둘 다 남고, [바꾸기]면 앞의 것만 치우고 되돌릴 수 있다', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: [...NOTES(), look([TODAY])] }); await expect(day(page)).toHaveAttribute('aria-label', /입은 옷 1$/); await day(page).click(); await expect(sheet(page).locator('[data-lc-outfit]')).toBeVisible(); await expect(save(page)).toBeHidden(); await give(page); await expect(says(page)).toContainText('선택할 옷 2');
    await expect(sheet(page).locator('[data-lc-both]')).toBeVisible(); await expect(sheet(page).locator('[data-lc-keep="both"]')).toHaveAttribute('aria-pressed', 'true'); await save(page).click(); await expect.poll(() => rows(shots(s)[0])).toEqual([KNIT]); expect(wear(s, LOOK).worn).toEqual([TODAY]); await expect(day(page).locator('.lc-more')).toHaveText('2'); const first = shots(s)[0].id;
    await day(page).click(); await expect(sheet(page).locator('[data-lc-both]')).toBeVisible(); await expect(sheet(page).locator('[data-lc-tab]')).toHaveCount(2); await give(page); await expect(says(page)).toContainText('선택할 옷 2'); await expect(sheet(page).locator('[data-lc-tab]')).toHaveCount(3); await sheet(page).locator('[data-lc-keep="swap"]').click(); expect(shots(s).length).toBe(2); // 닫기 전에는 치우지 않는다
    await save(page).click(); await expect.poll(() => shots(s).length).toBe(1); const second = shots(s)[0].id; expect(second).not.toBe(first); await expect.poll(() => wear(s, LOOK).worn || []).toEqual([]); await expect.poll(() => wear(s, KNIT).worn_by).toEqual({ [TODAY]: [second] }); await expect(day(page).locator('.lc-more')).toHaveCount(0);
    await expect(trashed(page)).toContainText('입은 옷 기록을 휴지통으로 옮겼어요.'); await trashed(page).locator('[data-undo-action]').click(); await expect.poll(() => shots(s).length).toBe(2); await expect.poll(() => (wear(s, KNIT).worn_by?.[TODAY] || []).slice().sort()).toEqual([first, second].sort()); await expect(day(page).locator('.lc-more')).toHaveText('2'); expect(errors).toEqual([]);
  });

  test('고치기·날짜·삭제와 되돌리기: 옷에 적힌 입은 날도 함께 따라간다', async ({ page }) => {
    const { s, errors } = await open(page, width, height); await upload(page); await expect(says(page)).toContainText('선택할 옷'); await save(page).click(); await expect.poll(() => wear(s, KNIT).worn).toEqual([TODAY]); const id = shots(s)[0].id;
    await day(page).click(); await sheet(page).locator('[data-lc-swap] > summary').click(); await pick(page, 'knit', KNIT2).click(); await expect(save(page)).toBeEnabled(); expect(rows(shots(s)[0])).toEqual([KNIT]); await save(page).click(); await expect.poll(() => rows(shots(s)[0])).toEqual([KNIT2]); await expect.poll(() => [wear(s, KNIT).worn || [], wear(s, KNIT2).worn]).toEqual([[], [TODAY]]);
    await undo(page).click(); await expect.poll(() => rows(shots(s)[0])).toEqual([KNIT]); await expect.poll(() => [wear(s, KNIT).worn, wear(s, KNIT2).worn || []]).toEqual([[TODAY], []]);
    await day(page).click(); await sheet(page).locator('[data-lc-date]').fill(YESTERDAY); await expect.poll(() => [shots(s)[0].metadata.wardrobe.worn, shots(s)[0].title]).toEqual([[YESTERDAY], '10월 5일 입은 옷']); await expect.poll(() => wear(s, KNIT).worn).toEqual([YESTERDAY]); await expect(day(page).locator('.lc-pic')).toHaveCount(0); await expect(day(page, YESTERDAY).locator('.lo-flat')).toBeAttached();
    await sheet(page).locator('[data-lc-date]').fill('2026-10-20'); await expect(sheet(page).locator('[data-lc-date]')).toHaveValue(YESTERDAY); // 앞날은 받지 않는다
    await sheet(page).locator('[data-lc-delete]').click(); await expect(sheet(page)).toHaveCount(0); await expect.poll(() => shots(s).length).toBe(0); await expect.poll(() => wear(s, KNIT).worn || []).toEqual([]); await expect(day(page, YESTERDAY).locator('.lc-pic')).toHaveCount(0);
    await trashed(page).locator('[data-undo-action]').click(); await expect.poll(() => shots(s).map(n => n.id)).toEqual([id]); await expect.poll(() => wear(s, KNIT).worn).toEqual([YESTERDAY]); await expect(day(page, YESTERDAY).locator('.lo-flat')).toBeAttached(); expect(errors).toEqual([]);
  });

  test('사진 여러 장: 찍은 날마다 나뉘고, 같은 날 사진은 한 기록에 모여 한 번만 읽는다', async ({ page }) => {
    const { s, errors } = await open(page, width, height); await view(page).locator('[data-lc-new]').click(); await giveDated(page, ['2026-10-04T03:00:00Z', '2026-10-05T01:00:00Z', '2026-10-05T02:00:00Z']); await expect(says(page)).toContainText('선택할 옷 2'); await expect(sheet(page).locator('[data-lc-date]')).toHaveValue(YESTERDAY); await expect(sheet(page).locator('[data-lc-photos] img')).toHaveCount(2); await fits(page);
    await expect.poll(() => s.wearCalls.map(b => b.images.length).sort()).toEqual([1, 2]); expect(shots(s).map(n => [n.metadata.wardrobe.worn[0], n.attachments.length]).sort()).toEqual([['2026-10-04', 1], [YESTERDAY, 2]]); await page.keyboard.press('Escape'); await expect(day(page, '2026-10-04').locator('.lc-dot')).toBeVisible(); await expect(day(page, YESTERDAY).locator('.lc-dot')).toBeVisible(); expect(errors).toEqual([]);
  });

  test('사진 저장이 실패하면 알리고 [다시 시도], 기록이 둘 생기지 않는다', async ({ page }) => {
    const { s, errors } = await open(page, width, height); s.fail.add('create'); await upload(page); await expect(says(page)).toContainText('사진을 저장하지 못했어요'); expect(shots(s).length).toBe(0); s.fail.add('upload'); await sheet(page).locator('[data-lc-again]').click(); await expect.poll(() => shots(s).length).toBe(1); await expect(says(page)).toContainText('사진을 저장하지 못했어요');
    await sheet(page).locator('[data-lc-again]').click(); await expect(says(page)).toContainText('선택할 옷 2'); expect([shots(s).length, shots(s)[0].attachments.length, s.wearCalls.length]).toEqual([1, 1, 1]); expect(errors).toEqual([]);
  });

  test('달력 칸은 올린 사진이 먼저: 옷을 고른 날도 사진, 사진 없는 날만 코디 그림, 점·수·날짜는 사진 위에', async ({ page }) => {
    const notes = [...NOTES(), shot(301, TODAY, ['f1'], [line(KNIT, 'knit')]), shot(302, YESTERDAY, [], [line(SHIRT, 'top')], '01'), shot(303, YESTERDAY, ['f2'], [], '02'), shot(304, '2026-10-04', [], [line(PANTS, 'bottom')]), shot(305, '2026-09-30', ['f3'], [line(KNIT, 'knit')])];
    const { s, errors } = await open(page, width, height, { notes }), asked = []; page.on('request', r => { if (r.url().includes('/functions/v1/basket-files?')) asked.push(new URL(r.url()).searchParams.get('size')); }); await reload(page); await day(page).scrollIntoViewIfNeeded();
    for (const d of [TODAY, YESTERDAY]) { await expect(photo(page, d)).toBeVisible(); await expect.poll(() => photo(page, d).evaluate(i => i.naturalWidth)).toBeGreaterThan(0); }
    await expect(day(page).locator('.lc-back')).toHaveCSS('opacity', '0');
    // 첫 기록에 사진이 없으면 다음 사진 있는 기록: 사진 뒤 그림은 옷이 있는 기록의 것
    await expect(day(page, YESTERDAY).locator('.lc-more')).toHaveText('2'); await expect(day(page, YESTERDAY).locator('.lc-dot')).toBeVisible();
    for (const part of ['.lc-n', '.lc-more', '.lc-dot']) expect(await onTop(day(page, YESTERDAY).locator(part)), part).toBe(true);
    await expect(photo(page, '2026-10-04')).toHaveCount(0); await expect(day(page, '2026-10-04').locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); expect(await drawn(day(page, '2026-10-04'))).toEqual([PANTS]); await expect(day(page, '2026-10-04').locator('.lc-back')).toHaveCount(0);
    await view(page).locator('[data-lc-month="-1"]').click(); await expect(photo(page, '2026-09-30')).toBeVisible(); await expect.poll(() => photo(page, '2026-09-30').evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
    expect(asked.length).toBeGreaterThan(0); expect([...new Set(asked)]).toEqual(['small']); expect(s.writes.filter(w => w.id === U(304))).toEqual([]); expect(errors).toEqual([]);
  });

  test('달력 칸의 사진은 잘리지 않고 다 보인다: 세로·가로 사진, 칸 높이는 사진이 있든 없든 같고 늦게 와도 자리가 그대로', async ({ page }) => {
    const tall = artPng([[0, 0, 60, 130, [225, 222, 214]], [14, 20, 32, 100, [45, 60, 92]]], 60, 130), flat = artPng([[0, 0, 80, 60, [225, 222, 214]]], 80, 60), notes = [...NOTES(), shot(301, TODAY, ['tall'], [line(KNIT, 'knit')]), shot(302, YESTERDAY, ['flat']), shot(303, '2026-10-04', [], [line(PANTS, 'bottom')])];
    const { errors } = await open(page, width, height, { notes }); let go; const wait = new Promise(ok => { go = ok; });
    await page.route(u => u.pathname === '/functions/v1/basket-files' && ['tall', 'flat'].includes(u.searchParams.get('file_id')), async r => { await wait; return r.fulfill({ contentType: 'image/png', body: new URL(r.request().url()).searchParams.get('file_id') === 'tall' ? tall : flat }); }); await reload(page); await day(page).scrollIntoViewIfNeeded();
    const grid = () => view(page).locator('.lc-grid').boundingBox(), before = await grid(); go(); await expect.poll(() => photo(page).evaluate(i => i.naturalHeight)).toBe(130); await expect.poll(() => photo(page, YESTERDAY).evaluate(i => i.naturalWidth)).toBe(80); expect(await grid()).toEqual(before);
    for (const d of [TODAY, YESTERDAY]) { const at = await photo(page, d).evaluate(i => { const c = i.closest('.lc-cell').getBoundingClientRect(), r = i.getBoundingClientRect(), k = Math.min(r.width / i.naturalWidth, r.height / i.naturalHeight); return { fit: getComputedStyle(i).objectFit, inside: r.top >= c.top - .5 && r.bottom <= c.bottom + .5 && r.left >= c.left - .5 && r.right <= c.right + .5, tall: k * i.naturalHeight, wide: k * i.naturalWidth, cell: c.width }; });
      expect([at.fit, at.inside]).toEqual(['contain', true]); if (d === TODAY) expect(at.tall).toBeGreaterThanOrEqual(width > 760 ? 90 : 56); else expect(at.wide).toBeGreaterThanOrEqual(at.cell * .85); }
    expect(new Set(await view(page).locator('.lc-cell').evaluateAll(l => l.map(c => Math.round(c.getBoundingClientRect().height)))).size).toBe(1); expect(errors).toEqual([]);
  });

  test('올리는 중 사진도 칸에, 옷을 고르고 저장해도 같은 사진이 그대로(깜박임 없음), 지우면 그림', async ({ page }) => {
    let up; const { s, errors } = await open(page, width, height, { notes: [...NOTES(), look([TODAY])] }); s.uploadHold = new Promise(ok => { up = ok; });
    await day(page).click(); await give(page); await expect(says(page)).toHaveText('사진 저장 중'); await expect(photo(page)).toHaveAttribute('src', /^blob:/); await mark(photo(page)); await pick(page, 'knit', KNIT).click(); await save(page).click(); await expect(sheet(page)).toHaveCount(0); await expect.poll(() => shots(s).length).toBe(1);
    await expect(day(page).locator('.lc-back')).toHaveCount(1); await expect(photo(page)).toBeVisible(); expect(await marked(photo(page))).toBe(true);
    up(); await expect.poll(() => shots(s)[0].attachments.length).toBe(1); await expect.poll(() => s.wearCalls?.length).toBe(1); await expect(photo(page)).toBeVisible(); expect(await marked(photo(page))).toBe(true);
    // 다시 연 화면(받은 사진): 옷을 바꿔 저장해도 그 사진 요소 그대로
    await reload(page); await day(page).scrollIntoViewIfNeeded(); await expect.poll(() => photo(page).evaluate(i => i.naturalWidth)).toBeGreaterThan(0); await mark(photo(page));
    await day(page).click(); await sheet(page).locator('[data-lc-tab]').first().click(); await sheet(page).locator('[data-lc-swap] > summary').click(); await pick(page, 'knit', KNIT2).click(); await save(page).click(); await expect.poll(() => rows(shots(s)[0])).toEqual([KNIT2]); await expect(photo(page)).toBeVisible(); expect(await marked(photo(page))).toBe(true);
    await day(page).click(); await sheet(page).locator('[data-lc-delete]').click(); await expect.poll(() => shots(s).length).toBe(0); await expect(photo(page)).toHaveCount(0); await expect(day(page).locator('.lo-flat')).toBeVisible(); expect(errors).toEqual([]);
  });

  test('사진을 빼면 다음 사진, 사진을 못 읽으면 코디 그림', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: [...NOTES(), shot(301, TODAY, ['f1', 'f2'], [line(KNIT, 'knit')]), shot(302, YESTERDAY, ['bad'], [line(PANTS, 'bottom')])] });
    await page.route(u => u.pathname === '/functions/v1/basket-files' && u.searchParams.get('file_id') === 'bad', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })); await reload(page); await day(page).scrollIntoViewIfNeeded();
    await expect(day(page, YESTERDAY).locator('.lc-back')).toHaveCSS('opacity', '1'); await expect(day(page, YESTERDAY).locator('.lo-flat')).toBeVisible(); await expect(day(page, YESTERDAY).locator('.lw-photo')).toBeHidden(); await expect(day(page, YESTERDAY).locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); expect(await drawn(day(page, YESTERDAY))).toEqual([PANTS]);
    await expect(day(page).locator('[data-lc-day-shot="f1"]')).toHaveCount(1); await expect(photo(page)).toBeVisible(); await day(page).click(); await sheet(page).locator('[data-lc-wide="photo"] [data-lc-pic="f1"]').click(); const big = page.locator('[data-basket-photo-view]'); await expect(big.locator('.basket-photo-count')).toHaveText('1/2'); await big.locator('.basket-photo-more-btn').click(); await big.getByRole('button', { name: '이 사진 빼기' }).click(); await expect(big).toHaveCount(0); await expect.poll(() => shots(s)[0].attachments.length).toBe(1);
    await expect(day(page).locator('[data-lc-day-shot="f2"]')).toHaveCount(1); await expect(photo(page)).toBeVisible(); expect(errors).toEqual([]);
  });

  test('달을 넘겨도 ‹ › 가 제자리: 입은 옷 달력과 옷의 입은 날 달력', async ({ page }) => {
    const { errors } = await open(page, width, height, { notes: [...NOTES(), look([TODAY])] }), rect = el => el.evaluate(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width].map(v => Math.round(v * 10) / 10); });
    const steady = async (box, prev, next, label) => { await prev.scrollIntoViewIfNeeded(); await page.waitForTimeout(200); const at = [await rect(prev), await rect(next)], high = (await box.boundingBox()).height, [x, y, w] = at[0]; for (const m of ['9월', '8월', '7월', '6월', '5월', '4월', '3월', '2월']) { await page.mouse.click(x + w / 2, y + 12); await expect(label).toHaveText(`2026년 ${m}`); expect([await rect(prev), await rect(next)]).toEqual(at); expect((await box.boundingBox()).height).toBe(high); } };
    const cal = view(page).locator('.lc'); await steady(cal, cal.locator('[data-lc-month="-1"]'), cal.locator('[data-lc-month="1"]'), cal.locator('.lw-cal-month'));
    await view(page).locator(`[data-lw-open="${LOOK}"]`).click(); const box = view(page).locator('[data-lw-worn]'); await steady(box.locator('.lw-cal'), box.locator('[data-lw-month="-1"]'), box.locator('[data-lw-month="1"]'), box.locator('.lw-cal-month')); expect(errors).toEqual([]);
  });
});

for (const late of [false, true]) test(`새 옷 칸(412): 잘라낸 그림이 저절로 들어온 것${late ? '(늦게 와도)' : ''}은 쓴 것이 아니라 묻지 않고 닫히고, 이름을 고쳤으면 묻는다`, async ({ page }) => {
  await open(page, 412, 860); await upload(page); await expect(says(page)).toHaveText('선택할 옷 2 · 하의·신발');
  const form = sheet(page).locator('.lc-new'), img = form.locator('img'), name = form.locator('[data-lc-name]'), ask = page.locator('.kptu-ask-text'), add = () => sheet(page).locator('[data-lc-add="shoes"]').click();
  // 늦게: 그림 자르기를 붙잡아 두었다가 칸이 열린 뒤 놓는다.
  if (late) { await page.goBack(); await expect(sheet(page)).toHaveCount(0); await reload(page); await page.evaluate(() => { const real = HTMLCanvasElement.prototype.toBlob; window.__held = []; HTMLCanvasElement.prototype.toBlob = function (...a) { window.__held.push(() => real.apply(this, a)); }; }); await day(page).click(); }
  const release = () => page.evaluate(() => { for (const go of window.__held.splice(0)) go(); });
  await add(); await expect(name).toHaveValue('흰색 운동화');
  if (late) { await expect.poll(() => page.evaluate(() => window.__held.length)).toBeGreaterThan(0); await expect(img).toHaveCount(0); await release(); }
  await expect(img).toBeVisible(); await page.goBack(); await expect(sheet(page)).toHaveCount(0); await expect(ask).toHaveCount(0);
  await day(page).click(); await add(); await expect(img).toBeVisible(); await name.fill('가상 새 신발'); await page.goBack();
  await expect(ask).toBeVisible(); await page.getByRole('button', { name: '머물기', exact: true }).click(); await expect(name).toHaveValue('가상 새 신발');
});
test('다른 곳(찾기)에서 기록을 열면 그날 창, 저장 도중 끊긴 입은 날은 다음에 열 때 맞춰진다', async ({ page }) => {
  const rec = note(U(301), '10월 5일 입은 옷', U(4), { attachments: [{ drive_file_id: 'f9', file_name: 'a.png', mime_type: 'image/png', size: 70 }], metadata: { folder_id: U(4), wardrobe: { shot: true, worn: [YESTERDAY], outfit: [line(KNIT, 'knit')] } } });
  const { s, errors } = await open(page, 1280, 900, { notes: [...NOTES(), rec] }); await expect.poll(() => wear(s, KNIT).worn_by).toEqual({ [YESTERDAY]: [U(301)] }); await page.evaluate(() => window.KPTURouter.go('habits', { source: 'delegated' }));
  await page.evaluate(async id => { const m = await import('./basket-note-tasks.js'); m.requestLifeOpen(id); window.KPTURouter.go('wardrobe', { source: 'delegated' }); }, U(301)); await expect(sheet(page).locator('[data-lc-date]')).toHaveValue(YESTERDAY); await expect(view(page).locator('[data-lw-detail]')).toBeHidden(); expect(errors).toEqual([]);
});
