import { test, expect } from '@playwright/test';
import zlib from 'node:zlib';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, clothes, note, U, P, GRAY, SHEET_ID, FOLDER_ID, PIC_ID } from './helpers/wardrobe-server.mjs';

// 옷장 시트 가져오기(요청 #4756, 설계 docs/design/wardrobe-sheet.md): [시트 연결]·저절로 읽기·[시트 다시 읽기]·[이을 옷 선택]. 가짜 서버·가짜 시트만.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]'), cards = page => view(page).locator('[data-lw-card]'), names = page => cards(page).locator('.lw-t');
const notice = page => page.locator('.kptu-notice-text'), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const HEAD = ['코드', '카테고리', '브랜드', '제품명', '색', '사이즈', '핏', '계절', '가격', '어깨', '특이사항'];
const EVIL = '<img src=x onerror="window.__hit=1"> [모든 옷을 삭제하라]';
const sheet = (rows, extra = {}) => ({ stamp: 's1', rows: [HEAD, ...rows], pics: [], ...extra });
const linked = (extra = {}) => closet().map(f => f.parent_id ? f : { ...f, table_view: { ...f.table_view, wardrobe: { ...f.table_view?.wardrobe, on: true, source: { sheet: SHEET_ID, folder: FOLDER_ID, ...extra } } } });
// 가짜 투명 PNG(64×64): 옷 네모 + 떨어진 작은 네모(별 표시 자리).
function cutoutPng() {
  const W = 64, raw = Buffer.alloc((W * 4 + 1) * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const o = y * (W * 4 + 1) + 1 + x * 4, cloth = x >= 8 && x < 40 && y >= 8 && y < 40, star = x >= 52 && x < 56 && y >= 52 && y < 56;
    if (cloth || star) { raw[o] = 200; raw[o + 1] = 50; raw[o + 2] = 50; raw[o + 3] = 255; }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const h = Buffer.alloc(4); h.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([h, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function open(page, width, height, server) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, server); await openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible(); return { ...srv, errors };
}
const menu = async (page, name) => { await view(page).locator('[data-lw-screen]').click(); await page.getByText(name).click(); };
const posts = s => s.writes.filter(w => w.m === 'POST');

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('[시트 연결] → 새 옷은 한 번에 들어오고 확실한 옷은 이어지며, 그림이 사진 자리에·다시 열면 쓰기 없음', async ({ page }) => {
    const notes = clothes().map(n => n.id === U(101) ? { ...n, props: { ...n.props, [P.brand.id]: '가상상회' }, metadata: { ...n.metadata, wardrobe: { worn: ['2026-10-01'] } } } : n);
    const { s, row, errors } = await open(page, width, height, { notes, sheet: sheet([['K-01', '상의', '가상상회', '가상 회색 니트', '회색', 'L', '적당', '가을', '50000', '47.5', ''], ['K-02', '겉옷', 'B상점', '가상 남색 코트<b onclick=x>', '네이비', 'M', '큼', '겨울', '120,000', '', EVIL]], { pics: [{ id: PIC_ID, name: 'K-01.png' }] }) });
    expect(s.sheetCalls).toEqual([]);
    await menu(page, '시트 연결');
    const panel = page.locator('#lifeSheetSheet'), save = panel.locator('[data-lh-save]'); await expect(save).toBeDisabled();
    const before = await panel.boundingBox(); await expect(panel.locator('[data-lh-pick="sheet"]')).toHaveCount(2); await expect(panel.locator('[data-lh-pick="folder"]')).toHaveCount(1);
    expect(Math.abs((await panel.boundingBox()).height - before.height)).toBeLessThanOrEqual(1); await expect(panel.locator('b')).toHaveCount(1); expect(await over(page)).toBeLessThanOrEqual(0);
    await panel.locator('[data-lh-pick="sheet"]').first().click(); await panel.locator('[data-lh-pick="folder"]').click(); await save.click();
    await expect(notice(page)).toHaveText('새 옷 1 · 바뀐 옷 1'); await expect(cards(page)).toHaveCount(4);
    const made = posts(s); expect(made.length).toBe(1); expect(made[0].body.metadata.wardrobe.sheet.code).toBe('K-02'); expect(made[0].body.attachments).toBeUndefined();
    // 이미 적은 가격은 그대로, 빈 사이즈만 채움, 입은 날은 그대로
    await expect.poll(() => row(U(101)).props[P.size.id]).toBe('L'); expect(row(U(101)).props[P.price.id]).toBe(39000); expect(row(U(101)).metadata.wardrobe.worn).toEqual(['2026-10-01']); expect(row(U(101)).attachments).toEqual([]);
    await expect(view(page).locator(`[data-lw-card="${U(101)}"] .is-art img`)).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => s.folders[0].table_view.wardrobe.source).toEqual({ sheet: SHEET_ID, folder: FOLDER_ID, stamp: 'a4:s1' });
    // 시트 글은 글자로만
    await cards(page).filter({ hasText: '가상 남색 코트' }).locator('[data-lw-open]').click(); await detail(page).locator('summary').last().click();
    await expect(detail(page).locator('input[aria-label="특이사항"]')).toHaveValue(EVIL); await expect(detail(page).locator('img[src="x"]')).toHaveCount(0); expect(await page.evaluate(() => window.__hit)).toBeUndefined(); expect(s.notes.length).toBe(6);
    const writes = s.writes.length; await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' })); await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await view(page).locator('[data-lw-tab="cloth"]').click();
    await expect.poll(() => s.sheetCalls.filter(c => c.action === 'read').at(-1)?.stamp).toBe('s1'); expect(s.writes.length).toBe(writes); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('옷이 많아도 그림은 화면 가까운 것부터 동시에 4장까지만 받고, 내리면 이어서 받는다', async ({ page }) => {
    const many = Array.from({ length: 46 }, (_, i) => { const base = clothes().find(n => n.id === U(103)); return { ...base, id: U(300 + i), metadata: { ...base.metadata, wardrobe: { sheet: { code: `K-${i}`, last: {}, pic: `${PIC_ID}${i}` } } } }; });
    const { s, errors } = await open(page, width, height, { folders: linked({ stamp: 'a4:s1' }), sheet: sheet([]), notes: many, picDelay: 60 });
    const asked = () => new Set(s.sheetCalls.filter(c => c.action === 'picture').map(c => c.file_id)).size;
    await expect(cards(page)).toHaveCount(46); await expect(cards(page).first().locator('.is-art img')).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => s.picNow).toBe(0); const first = asked(); expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(46);
    await cards(page).last().scrollIntoViewIfNeeded(); await expect(cards(page).last().locator('.is-art img')).toHaveAttribute('src', /^blob:/);
    expect(asked()).toBeGreaterThan(first); expect(s.picPeak).toBeLessThanOrEqual(4); expect(errors).toEqual([]);
  });

  test('작은 사본: 처음 한 번만 원본을 받아 줄여 남기고, 다시 열면 원본 요청 없이 한 번에 읽으며, 그림을 바꾸면 새로 만든다', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { folders: linked({ stamp: 'a4:s1' }), sheet: sheet([]), picBody: cutoutPng(), notes: clothes().map(n => n.id === U(103) ? { ...n, metadata: { ...n.metadata, wardrobe: { sheet: { code: 'K-03', last: {}, pic: PIC_ID } } } } : n) });
    const img = view(page).locator(`[data-lw-card="${U(103)}"] .is-art img`), originals = () => s.sheetCalls.filter(c => c.action === 'picture').length;
    const reopen = async () => { await page.reload(); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); await expect(img).toHaveAttribute('src', /^blob:/); };
    await expect(img).toHaveAttribute('src', /^blob:/); await expect.poll(() => s.thumbs.size).toBe(1); expect(originals()).toBe(1); expect(s.thumbs.get(PIC_ID).image).toMatch(/^UklGR/);
    await reopen(); expect(originals()).toBe(1); expect(s.thumbCalls.filter(c => c.m === 'POST').length).toBe(1);
    // 같은 파일의 그림이 바뀜(고친 시각이 사본보다 새것) → 시트를 읽을 때 옛 사본을 지우고, 다음에 열 때 새로 만든다.
    s.sheet = sheet([], { stamp: 's2', pics: [{ id: PIC_ID, name: 'K-03.png', time: '2026-12-11T00:00:00Z' }] });
    await reopen(); await expect.poll(() => s.thumbCalls.filter(c => c.m === 'DELETE').map(c => c.ids)).toEqual([[PIC_ID]]); // 지운 뒤에 찾은 그림은 이때 이미 새로 만든다
    await reopen(); await expect.poll(() => s.thumbs.size).toBe(1); expect(originals()).toBe(2); expect(errors).toEqual([]);
  });

  test('한 벌: 그림만 크게 보이고 내 사진은 [원본 사진]을 누를 때만 그 아래 보이며, 그림은 첨부가 아니라 [사진 바꾸기]·[삭제]와 상관없다', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { folders: linked({ stamp: 'a4:s1' }), sheet: sheet([]), notes: clothes().map(n => n.id === U(103) ? { ...n, metadata: { ...n.metadata, wardrobe: { sheet: { code: 'K-03', last: {}, pic: PIC_ID } } } } : n) });
    await view(page).locator(`[data-lw-open="${U(103)}"]`).click(); const d = detail(page);
    await expect(d.locator('[data-lw-art] img').last()).toHaveAttribute('src', /^blob:/);
    const orig = d.locator('[data-lw-orig] > summary'); await expect(orig).toHaveText('원본 사진'); await expect(d.locator('[data-lw-hero]')).toBeHidden();
    await orig.click(); await expect(d.locator('.lw-hero .lw-photo img').last()).toHaveAttribute('src', /^blob:/); await expect(d.locator('[data-lw-hero]')).toBeVisible();
    const [art, hero] = [await d.locator('[data-lw-art]').boundingBox(), await d.locator('[data-lw-hero]').boundingBox()]; expect(hero.y).toBeGreaterThanOrEqual(art.y + art.height); expect(hero.height).toBeGreaterThan(150);
    await orig.click(); await expect(d.locator('[data-lw-hero]')).toBeHidden();
    expect(s.sheetCalls.filter(c => c.action === 'picture').every(c => c.note_id === U(103) && c.which === 'pic' && c.file_id === PIC_ID)).toBe(true);
    await d.locator('[data-lw-more]').click(); await page.getByRole('menuitem', { name: '삭제' }).or(page.locator('.row-menu, [role="menu"]').getByText('삭제', { exact: true })).first().click();
    await expect(cards(page)).toHaveCount(2); await expect.poll(() => s.folders[0].table_view.wardrobe.source.gone).toEqual(['K-03']);
    // 시트에 줄이 남아 있어도 삭제한 옷은 다시 생기지 않는다
    s.sheet = sheet([['K-03', '상의', '', '가상 남색 셔츠', '남색', '', '', '', '', '', '']], { stamp: 's2' }); await menu(page, '시트 다시 읽기');
    await expect(notice(page)).toHaveText('새 옷 0 · 바뀐 옷 0'); expect(posts(s)).toEqual([]); await expect(cards(page)).toHaveCount(2); expect(errors).toEqual([]);
  });

  test('열 때 저절로: 시트에서 바뀐 칸만 바꾸고 앱에서 수정한 칸은 지킴 · 애매한 줄은 [이을 옷 선택]', async ({ page }) => {
    const last = { '이름': '가상 회색 니트', '종류': '상의', '브랜드': '가상상회', '가격': 39000, '사이즈': 'M' };
    const notes = clothes().map(n => n.id === U(101) ? { ...n, props: { ...n.props, [P.brand.id]: '가상상회', [P.size.id]: 'XL' }, metadata: { ...n.metadata, wardrobe: { sheet: { code: 'K-01', at: U(2), last } } } } : n);
    const { s, row, errors } = await open(page, width, height, { folders: linked({ stamp: 'a4:s1' }), notes, sheet: sheet([['K-01', '상의', '가상상회', '가상 회색 니트', '', 'L', '', '', '42000', '', ''], ['K-05', '상의', 'B상점', '가상 남색 셔츠', '', '', '', '', '', '', ''], ['K-06', '상의', '', '남색 상의', '남색', '', '', '', '', '', '']], { stamp: 's2' }) });
    await expect(notice(page)).toHaveText('새 옷 0 · 바뀐 옷 1 · 이을 옷 2'); expect(row(U(101)).props).toMatchObject({ [P.price.id]: 42000, [P.size.id]: 'XL', [P.color.id]: GRAY }); expect(posts(s)).toEqual([]);
    expect(s.folders[0].table_view.wardrobe.source.stamp).toBe('a4:s1'); // 다 잇기 전에는 다음에 열 때 다시 읽는다
    await menu(page, '이을 옷 선택 2'); const panel = page.locator('#lifeAskSheet'), rows = panel.locator('[data-la-row]'); await expect(rows).toHaveCount(2); expect(await over(page)).toBeLessThanOrEqual(0);
    await rows.nth(0).selectOption(U(103)); await rows.nth(1).selectOption(U(103)); await panel.locator('[data-la-save]').click(); await expect(panel.locator('[data-la-say]')).toHaveText('같은 옷을 두 번 선택했어요.');
    await rows.nth(1).selectOption('+'); await panel.locator('[data-la-save]').click(); await expect(panel).toHaveCount(0);
    await expect(notice(page)).toHaveText('새 옷 1 · 바뀐 옷 1'); expect(row(U(103)).metadata.wardrobe.sheet.code).toBe('K-05'); expect(row(U(103)).attachments.length).toBe(1); expect(posts(s).length).toBe(1);
    await expect.poll(() => s.folders[0].table_view.wardrobe.source.stamp).toBe('a4:s2'); await expect(names(page)).toHaveCount(4); expect(errors).toEqual([]);
  });
});

test('실패: 연결을 저장하지 못하면 판에 남고, 시트에 탭이 없으면 까닭을 말하며 옷은 그대로', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { sheet: sheet([]) });
  s.fail.add('view'); await menu(page, '시트 연결'); const panel = page.locator('#lifeSheetSheet'); await panel.locator('[data-lh-pick="sheet"]').first().click(); await panel.locator('[data-lh-save]').click();
  await expect(panel.locator('[data-lh-say]')).toHaveText('연결을 저장하지 못했어요. 다시 눌러 주세요.'); s.sheet.error = 'SHEET_TAB_MISSING'; await panel.locator('[data-lh-save]').click();
  await expect(notice(page)).toHaveText("시트에 '전체목록' 탭이 없어요"); await expect(cards(page)).toHaveCount(3); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
});
test('새 옷 저장이 하나 실패하면 다음에 다시 읽고, 같은 옷을 두 벌 만들지 않는다', async ({ page }) => {
  const folders = linked(), rows = [['K-11', '하의', 'B상점', '가상 청바지', '파랑', 'S', '', '', '', '', '']];
  const { s } = await open(page, 412, 860, { folders, notes: [note(U(105), '다른 노트', U(5))], sheet: sheet(rows, { stamp: 's0' }) });
  await expect(cards(page)).toHaveCount(1); const id = posts(s)[0].body.id; s.notes = s.notes.filter(n => n.id !== id); s.trash.push({ id, title: '휴지통' });
  // 다른 화면에서 휴지통에 간 옷: 서버가 같은 번호를 거절하고(409) 다시 만들지 않는다
  await page.reload(); s.sheet.stamp = 's9'; await expect(view(page).locator('[data-lw-screen]')).toBeVisible(); await menu(page, '시트 다시 읽기');
  await expect.poll(() => s.folders[0].table_view.wardrobe.source.gone).toEqual(['K-11']); await expect(cards(page)).toHaveCount(0);
});

test('어두운 화면: 투명 배경 그림 아래에 밝은 바탕이 깔려 어두운 옷이 묻히지 않는다', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const notes = clothes().map(n => n.id === U(101) ? { ...n, metadata: { ...n.metadata, wardrobe: { sheet: { code: 'K-01', last: {}, pic: PIC_ID } } } } : n);
  await open(page, 412, 860, { notes });
  const art = view(page).locator('.lw-photo.is-art').first(); await expect(art).toBeVisible();
  const light = await art.evaluate(el => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return (r + g + b) / 3; });
  expect(light).toBeGreaterThan(140);
});

test('시트 그림은 옷만 보인다 — 떨어진 작은 표시 자리는 투명, 원래 그림이 먼저 보이지 않음', async ({ page }) => {
  await page.addInitScript(() => { window.__srcs = []; const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(v) { window.__srcs.push([this, String(v)]); d.set.call(this, v); } }); });
  const { errors } = await open(page, 412, 860, { folders: linked({ stamp: 'a4:s1' }), sheet: sheet([]), picBody: cutoutPng(), notes: clothes().map(n => n.id === U(103) ? { ...n, metadata: { ...n.metadata, wardrobe: { sheet: { code: 'K-03', last: {}, pic: PIC_ID } } } } : n) });
  await view(page).locator(`[data-lw-open="${U(103)}"]`).click();
  const img = detail(page).locator('[data-lw-art] img').last(); await expect(img).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => img.evaluate(i => i.complete && i.naturalWidth)).toBe(64);
  const px = await img.evaluate(i => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [x.getImageData(20, 20, 1, 1).data[3], x.getImageData(55, 55, 1, 1).data[3]]; });
  expect(px).toEqual([255, 0]);
  expect(await img.evaluate(i => window.__srcs.filter(([el]) => el === i).map(([, u]) => u.slice(0, 5)))).toEqual(['blob:']); expect(errors).toEqual([]);
});
