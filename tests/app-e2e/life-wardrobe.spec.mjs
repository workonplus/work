import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { wardrobeServer, closet, clothes, folder, note, U, P, PNG } from './helpers/wardrobe-server.mjs';

// LIFE-L2 생활 › 옷장(요청 #4634·#4185, 설계 docs/design/life-tab.md 3-1·4-2·4-3절, 확정 docs/design/approved/life-tab.md 2·5·6번).
// 그림 칸·종류 칩·[＋ 새 옷] 판·한 벌(사진 크게, 그 자리 고치기, 오늘 입음)·지우기·노트 목록에서 빠지고 찾기에는 '생활'. 가짜 서버·가짜 옷만. 시계 2026-10-06 10:00 KST.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const view = page => page.locator('#wardrobeView');
const cards = page => view(page).locator('[data-lw-card]');
const names = page => cards(page).locator('.lw-t');
const detail = page => view(page).locator('[data-lw-detail]');
const now = page => page.evaluate(() => window.KPTURouter?.current);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function open(page, width, height, { query = '?view=wardrobe&cloth=all', ...server } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, server);
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  if (query === '?view=wardrobe&cloth=all') { await expect.poll(() => now(page)).toBe('wardrobe'); await expect(view(page).locator('[data-lw-new]')).toBeVisible(); }
  return { ...srv, errors };
}
const openCloth = async (page, n) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('그림 칸: 폰 3열·PC 6열, 코디 폴더·다른 노트는 빠짐, 그림·사진·아이콘 자리 같은 크기, 종류 칩 거르기', async ({ page }) => {
    const { errors, s } = await open(page, width, height);
    await expect(names(page)).toHaveText(['가상 남색 셔츠', '가상 회색 니트', '가상 면바지']);
    expect(await view(page).locator('.lw-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(width < 761 ? 3 : 6);
    await expect(view(page).locator(`[data-lw-card="${U(102)}"] img.lw-svg`)).toHaveAttribute('src', /^data:image\/svg\+xml/);
    await expect(view(page).locator(`[data-lw-card="${U(103)}"] .lw-photo img`)).toHaveCount(1);
    await expect(view(page).locator(`[data-lw-card="${U(101)}"] svg.lw-ico`)).toHaveCount(1);
    const sizes = await cards(page).locator('.lw-pic').evaluateAll(els => els.map(e => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
    for (const [w, h] of sizes) { expect(Math.abs(w - h)).toBeLessThanOrEqual(1); expect(w).toBe(sizes[0][0]); }
    const chips = view(page).locator('[data-lw-kind]');
    await expect(chips).toHaveText(['전체 3', '상의 2', '하의 1']);
    await chips.nth(1).click(); await expect(cards(page)).toHaveCount(2); await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await chips.nth(1).click(); await expect(cards(page)).toHaveCount(3);
    expect(await over(page)).toBeLessThanOrEqual(0); expect(s.writes).toEqual([]); expect(s.views).toEqual([]); expect(errors).toEqual([]);
  });

  test('한 벌: 사진 크게, 계절 한 줄·원은 값 옆, 노트 머리·본문 안내·관련 칸 없음, 뒤로가기 = 목록 → 앞 화면', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=home' });
    await page.evaluate(() => window.KPTURouter.go('wardrobe', { source: 'delegated' })); await view(page).locator('[data-lw-tab="cloth"]').click();
    await expect(cards(page)).toHaveCount(3);
    await openCloth(page, 103);
    const hero = await detail(page).locator('.lw-hero').boundingBox();
    expect(hero.width).toBeGreaterThan(width < 761 ? 360 : 280); expect(hero.height).toBeGreaterThan(150);
    await expect(detail(page).locator('.lw-hero img')).toHaveCount(1);
    await expect(detail(page)).not.toContainText('본문이 없는 노트'); await expect(detail(page)).not.toContainText('관련');
    await page.goBack(); await expect(detail(page)).toBeHidden(); await expect(cards(page)).toHaveCount(3);
    await openCloth(page, 101);
    const tops = await detail(page).locator('.lw-seasons button').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(tops.length).toBe(4); expect(new Set(tops).size).toBe(1);
    const gap = await detail(page).locator('.lw-unit').first().evaluate(el => el.querySelector('em').getBoundingClientRect().left - el.querySelector('input').getBoundingClientRect().right);
    expect(gap).toBeLessThanOrEqual(6);
    await expect(detail(page).locator(`[data-lw-prop="${P.price.id}"]`)).toHaveValue('39,000');
    await expect(detail(page).locator('[data-lw-facts]')).toContainText('상의 · 회색');
    if (width < 761) await expect(view(page).locator('[data-lw-list]')).toBeHidden(); else await expect(cards(page).first()).toBeVisible();
    expect(await over(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape'); await expect(detail(page)).toBeHidden(); expect(await now(page)).toBe('wardrobe');
    await page.goBack(); await expect.poll(() => now(page)).toBe('home');
    expect(errors).toEqual([]);
  });

  test('그 자리 고치기: 칸·이름·종류가 서버 저장, 실패하면 되돌림 · [오늘 입음]과 되돌리기', async ({ page }) => {
    const { errors, s, row } = await open(page, width, height);
    await openCloth(page, 101);
    const d = detail(page), winter = d.locator(`[data-lw-check="${P.winter.id}"]`);
    await winter.click(); await expect(winter).toHaveAttribute('aria-pressed', 'true');
    await d.locator(`[data-lw-prop="${P.brand.id}"]`).fill('가상상회'); await d.locator(`[data-lw-prop="${P.price.id}"]`).fill('41000');
    await d.locator('[data-lw-title]').fill('가상 회색 스웨터'); await page.keyboard.press('Enter');
    await expect.poll(() => row(U(101)).props).toEqual({ [P.color.id]: 'o_gray0001', [P.price.id]: 41000, [P.fall.id]: true, [P.winter.id]: true, [P.brand.id]: '가상상회' });
    await expect.poll(() => row(U(101)).title).toBe('가상 회색 스웨터');
    await expect(d.locator(`[data-lw-prop="${P.price.id}"]`)).toHaveValue('41,000');
    await d.locator('[data-lw-kind-set]').selectOption({ label: '하의' });
    await expect.poll(() => row(U(101)).metadata.folder_id).toBe(U(3)); await expect(d.locator('[data-lw-facts]')).toContainText('하의');
    await d.locator('[data-lw-wear]').click();
    await expect(d.locator('[data-lw-facts]')).toContainText('마지막 입음 오늘');
    await expect.poll(() => row(U(101)).metadata.wardrobe?.worn).toEqual(['2026-10-06']);
    await page.locator('.kptu-notice-undo').click();
    await expect.poll(() => row(U(101)).metadata.wardrobe).toBeUndefined(); await expect(d.locator('[data-lw-facts]')).toContainText('아직 안 입음');
    s.fail.add('patch'); await winter.click();
    await expect(page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요'); await expect(winter).toHaveAttribute('aria-pressed', 'true');
    expect(row(U(101)).props[P.winter.id]).toBe(true); expect(errors).toEqual([]);
  });

  test('[＋ 새 옷]: 사진·이름·종류·색·계절 → 노트 하나, 맨 앞에 보이고 [열기], 판은 하단바 위, 실패하면 쓴 글이 남음', async ({ page }) => {
    const { errors, s, row } = await open(page, width, height);
    await view(page).locator('[data-lw-kind]', { hasText: '하의' }).click();
    await view(page).locator('[data-lw-new]').click();
    const sheet = page.locator('#lifeClothSheet');
    await expect(sheet.locator('[data-ls-save]')).toBeDisabled();
    await expect(sheet.locator('[data-ls-kind][aria-pressed="true"]')).toHaveText('하의'); // 보던 종류가 골라져 있다
    const geo = await page.evaluate(async () => { await Promise.all(document.querySelector('#lifeClothSheet').getAnimations().map(x => x.finished)); const a = document.querySelector('#lifeClothSheet').getBoundingClientRect(), b = document.querySelector('#appView .mobile-tabs')?.getBoundingClientRect(); return { bottom: a.bottom, bar: b?.height ? b.top : innerHeight, left: a.left, right: innerWidth - a.right }; });
    expect(geo.bottom).toBeLessThanOrEqual(geo.bar + 1); expect(geo.left).toBeGreaterThanOrEqual(0); expect(geo.right).toBeGreaterThanOrEqual(0);
    await sheet.locator('[data-ls-file="file"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
    await expect(sheet.locator('[data-ls-pic] img')).toHaveCount(1);
    await sheet.locator('[data-ls-name]').fill('가상 코트'); await sheet.locator('[data-ls-kind]', { hasText: '겉옷' }).click();
    await sheet.locator('[data-lw-hue]', { hasText: '남색' }).click(); await sheet.locator('[data-ls-season="겨울"]').click();
    s.fail.add('create'); await sheet.locator('[data-ls-save]').click();
    await expect(sheet.locator('[data-ls-say]')).toContainText('저장하지 못했어요'); await expect(sheet.locator('[data-ls-name]')).toHaveValue('가상 코트');
    await expect(sheet.locator('[data-ls-save]')).toBeEnabled(); await sheet.locator('[data-ls-save]').click();
    await expect(sheet).toHaveCount(0);
    await expect(names(page).first()).toHaveText('가상 코트'); await expect(cards(page)).toHaveCount(4);
    const made = s.notes.find(n => n.title === '가상 코트'), outer = s.folders.filter(f => f.name === '겉옷');
    expect(outer.length).toBe(1); expect(outer[0].parent_id).toBe(U(1)); // 실패 뒤 다시 눌러도 종류 폴더는 하나
    expect(made.metadata.folder_id).toBe(outer[0].id); expect(made.props).toEqual({ [P.color.id]: 'o_navy0001', [P.winter.id]: true });
    await expect.poll(() => row(made.id).attachments.length).toBe(1);
    await page.locator('.kptu-notice-action', { hasText: '열기' }).click();
    await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 코트');
    expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('처음 쓰는 사람: 빈 안내 한 줄, 첫 옷 저장 때 옷장·종류 폴더와 칸 틀이 생김', async ({ page }) => {
    const { errors, s } = await open(page, width, height, { folders: [folder(5, '가상 서랍')], notes: [note(U(105), '다른 노트', U(5))] });
    await expect(view(page)).toContainText('옷이 없어요'); expect(s.writes).toEqual([]);
    await view(page).locator('[data-lw-new]').click();
    await page.locator('#lifeClothSheet [data-ls-name]').fill('가상 티셔츠'); await page.locator('#lifeClothSheet [data-ls-season="여름"]').click();
    await page.locator('#lifeClothSheet [data-ls-name]').press('Enter');
    await expect(names(page)).toHaveText(['가상 티셔츠']);
    const root = s.folders.find(f => f.name === '옷장'), top = s.folders.find(f => f.name === '상의');
    expect(root.table_view).toEqual({ wardrobe: { on: true }, life: 'wardrobe' }); expect(root.props_def.length).toBe(19); expect(top.parent_id).toBe(root.id);
    const made = s.notes.find(n => n.title === '가상 티셔츠');
    expect(made.metadata.folder_id).toBe(top.id); expect(made.props).toEqual({ [root.props_def.find(p => p.name === '여름').id]: true });
    expect(errors).toEqual([]);
  });

  test('메뉴·고르기: 우클릭/⋯ = 사진 바꾸기·삭제, 꾹 누르기/Ctrl = 고르기, 삭제는 휴지통 + 되돌리기, 실패하면 남음', async ({ page }) => {
    const { errors, s } = await open(page, width, height);
    const card = n => view(page).locator(`[data-lw-card="${U(n)}"]`);
    if (touch) await card(103).locator('[data-lw-more]').click(); else await card(103).click({ button: 'right' });
    const menu = page.locator('[role="menu"]:visible, .row-menu:visible').first();
    await expect(page.getByRole('menuitem', { name: '사진 바꾸기' }).or(menu.getByText('사진 바꾸기')).first()).toBeVisible();
    await page.keyboard.press('Escape');
    if (touch) {
      const box = await card(101).boundingBox(), cdp = await page.context().newCDPSession(page), at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
      await expect(view(page).locator('.kptu-sb-count')).toHaveText('1개 선택');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await card(102).locator('[data-lw-open]').tap();
    } else for (const n of [101, 102]) await card(n).locator('[data-lw-open]').click({ modifiers: ['Control'] });
    await expect(view(page).locator('.kptu-sb-count')).toHaveText('2개 선택'); await expect(detail(page)).toBeHidden();
    s.fail.add('delete'); await view(page).locator('[data-lw-pick-delete]').click();
    await expect(page.locator('.kptu-notice-text')).toContainText('삭제하지 못했어요'); await expect(cards(page)).toHaveCount(2); // 한 벌은 지워지고 한 벌은 남음
    await card(103).locator('[data-lw-open]').click(); await detail(page).locator('[data-lw-more]').click();
    await page.getByRole('menuitem', { name: '삭제' }).or(page.locator('.row-menu, [role="menu"]').getByText('삭제', { exact: true })).first().click();
    await expect(cards(page)).toHaveCount(1); await expect(detail(page)).toBeHidden();
    await expect(page.locator('body')).toContainText('옷 1벌을 휴지통으로 옮겼어요'); await expect.poll(() => s.trash.length).toBe(2);
    await page.getByRole('button', { name: '되돌리기' }).last().click(); await expect(cards(page)).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('고르기 중 뒤로가기 = 고르기만 끝, 화면은 그대로', async ({ page }) => {
    const { errors } = await open(page, width, height);
    await view(page).locator(`[data-lw-open="${U(101)}"]`).click({ modifiers: ['Control'] });
    await expect(view(page).locator('[data-lw-bar]')).toBeVisible();
    await page.goBack(); await expect(view(page).locator('[data-lw-bar]')).toHaveCount(0); await expect(cards(page)).toHaveCount(3); expect(await now(page)).toBe('wardrobe');
    expect(errors).toEqual([]);
  });

  test('노트 화면: 옷장 폴더·옷은 목록과 개수에서 빠지고, 찾기에는 생활 줄로 남아 누르면 생활 › 옷장의 그 한 벌', async ({ page }) => {
    const { errors } = await open(page, width, height, { query: '?view=home' });
    await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' })); await chooseBasketKind(page, 'note');
    const notes = page.locator('#basketView');
    await expect(notes.locator('[data-nx-count]')).toHaveText('노트 · 1');
    await expect(notes).toContainText('가상 서랍'); await expect(notes).not.toContainText('가상 옷장'); await expect(notes).not.toContainText('가상 면바지');
    await page.evaluate(async () => { const m = await import('/app/screen-find.js'); m.screenFind().apply('면바지'); });
    const found = notes.locator(`[data-nx-life="${U(102)}"]`);
    await expect(found).toBeVisible(); await expect(notes.locator('#noteRows')).toContainText('생활'); await expect(notes).not.toContainText('맞는 노트 없음');
    await found.click();
    await expect.poll(() => now(page)).toBe('wardrobe'); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 면바지');
    expect(errors).toEqual([]);
  });
});

test('사진 바꾸기: 새 사진이 맨 앞 사진이 되고 옛 사진은 옷에서 빠짐, 실패하면 옛 사진 그대로', async ({ page }) => {
  const { row, s } = await open(page, 412, 860);
  await openCloth(page, 103);
  const file = { name: 'b.png', mimeType: 'image/png', buffer: PNG };
  s.fail.add('upload'); await view(page).locator('[data-lw-file]').evaluate(el => { el.click = () => {}; });
  await detail(page).locator('[data-lw-photo-set]').click(); await view(page).locator('[data-lw-file]').setInputFiles(file);
  await expect(page.locator('.kptu-notice-text')).toContainText('사진을 올리지 못했어요'); expect(row(U(103)).attachments.map(a => a.drive_file_id)).toEqual(['f1']);
  await page.locator('.kptu-notice-action', { hasText: '다시 시도' }).click();
  await expect.poll(() => row(U(103)).attachments.map(a => a.drive_file_id)).toEqual(['up2']);
});

test('다른 기기가 그사이 고친 옷: 내 칸만 얹고 그쪽 칸은 남김', async ({ page }) => {
  const { row } = await open(page, 1280, 900);
  await openCloth(page, 101);
  Object.assign(row(U(101)), { props: { ...row(U(101)).props, [P.size.id]: '95' }, updated_at: '2026-10-06T02:00:00.000Z' });
  await detail(page).locator(`[data-lw-prop="${P.brand.id}"]`).fill('가상상회'); await page.keyboard.press('Enter');
  await expect.poll(() => row(U(101)).props).toMatchObject({ [P.size.id]: '95', [P.brand.id]: '가상상회', [P.price.id]: 39000 });
});

test('예전에 노트에서 켠 옷장 폴더는 열 때 저절로 생활 것이 되고, 옷장 ⋯ 메뉴에 [노트 폴더로 되돌리기]는 없음', async ({ page }) => {
  const { s } = await open(page, 1280, 900, { folders: closet({ wardrobe: { on: true }, cols: ['x'] }) });
  await expect(cards(page)).toHaveCount(3);
  expect(s.views).toEqual([{ p_id: U(1), p_view: { cols: ['x'], wardrobe: { on: true }, life: 'wardrobe' } }]);
  await view(page).locator('[data-lw-screen]').click(); await expect(page.getByText('시트 연결', { exact: true })).toBeVisible();
  await expect(page.getByText('노트 폴더로 되돌리기')).toHaveCount(0);
  expect(s.folders.find(f => f.id === U(1)).table_view).toEqual({ cols: ['x'], wardrobe: { on: true }, life: 'wardrobe' });
});

test('두 기기가 같이 처음 저장: 서버가 이미 옷장이 있다고 하면 그 옷장에 넣고 빈 폴더를 남기지 않음', async ({ page }) => {
  const other = () => [folder(70, '옷장', null, { props_def: [], table_view: { wardrobe: { on: true }, life: 'wardrobe' } })];
  const { s } = await open(page, 412, 860, { folders: [], notes: [], taken: other });
  await view(page).locator('[data-lw-new]').click();
  await page.locator('#lifeClothSheet [data-ls-name]').fill('가상 모자'); await page.locator('#lifeClothSheet [data-ls-save]').click();
  await expect(names(page)).toHaveText(['가상 모자']);
  expect(s.folders.filter(f => f.name === '옷장').map(f => f.id)).toEqual([U(70)]); expect(s.folders.find(f => f.name === '상의').parent_id).toBe(U(70));
});

test('노트 폴더 ⋯: 옷장이 이미 있으면 [생활 옷장으로]가 없고, 없으면 그 폴더가 생활 옷장이 됨', async ({ page }) => {
  const { s } = await open(page, 1280, 900, { query: '?view=home', folders: [folder(5, '가상 서랍')], notes: [note(U(105), '가상 외투', U(5))] });
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' })); await chooseBasketKind(page, 'note');
  await page.locator(`#basketView [data-nx-tree] [data-nx-folder="${U(5)}"]`).first().click({ button: 'right' });
  await page.locator('#noteDocMenu [data-nx-wardrobe]').click();
  await expect.poll(() => now(page)).toBe('wardrobe'); await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(names(page)).toHaveText(['가상 외투']);
  expect(s.folders[0].table_view.life).toBe('wardrobe'); expect(s.folders[0].props_def.length).toBe(19);
});

test('전체 검색: 옷 노트 줄에 생활 표시, 누르면 생활 › 옷장의 그 한 벌, 뒤로가기 한 번 = 홈 · 다른 노트 줄은 그대로', async ({ page }) => {
  const item = (id, title) => ({ kind: 'note', source: 'note', id, title, matched_in: 'title', snippet: null, occurred_at: '2026-10-01T01:00:00Z', day: null, state: null, project_id: null, project_name: null, organization_id: null, organization_name: null });
  const { errors } = await open(page, 1280, 900, { query: '?view=home' });
  await page.route('**/rest/v1/rpc/app_search_records', r => { const b = r.request().postDataJSON(), items = [item(U(102), '가상 면바지'), item(U(105), '가상 다른 노트')];
    return r.fulfill({ json: { words: ['가상'], groups: ['update', 'note', 'work', 'document', 'meeting', 'project', 'organization', 'milestone', 'reading'].map(kind => ({ kind, total: kind === 'note' ? 2 : 0, capped: false, offset: 0, items: kind === 'note' ? items.slice(0, b.p_per_kind) : [] })) } }); });
  await page.locator('[data-search-slot] input[type="search"]').click();
  await page.locator('[data-search-slot] input[type="search"]').fill('가상');
  const cloth = page.locator(`#gsPanel [data-gs-key="note:${U(102)}"]`);
  await expect(cloth).toContainText('생활'); await expect(page.locator(`#gsPanel [data-gs-key="note:${U(105)}"]`)).not.toContainText('생활');
  await cloth.click();
  await expect.poll(() => now(page)).toBe('wardrobe'); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 면바지');
  await page.goBack(); await expect.poll(() => now(page)).toBe('home');
  expect(errors).toEqual([]);
});

// 요청 4749번: 그림 칸은 그대로 두고 [자세히] 보기를 더한다.
for (const [label, width, height, touch] of SIZES) test.describe(`자세히 ${label}`, () => {
  test.use({ hasTouch: touch });
  test('[자세히]: 사진 옆 글, 보기 모양 서버 저장(새로 열어도 그대로), 다시 누르면 그림 칸', async ({ page }) => {
    const { errors, s } = await open(page, width, height), look = view(page).locator('[data-lw-look]');
    await expect(look).toHaveAttribute('aria-pressed', 'false');
    await look.click(); await expect(look).toHaveAttribute('aria-pressed', 'true'); await expect(look).toBeFocused();
    await expect(view(page).locator('.lw-grid')).toHaveCount(0); await expect(names(page)).toHaveText(['가상 남색 셔츠', '가상 회색 니트', '가상 면바지']);
    await expect(view(page).locator(`[data-lw-card="${U(101)}"] .lw-line`)).toHaveText('회색 · 가을');
    await expect.poll(() => s.views.at(-1)?.p_view).toEqual({ wardrobe: { on: true, look: 'detail' }, life: 'wardrobe' });
    const row = view(page).locator(`[data-lw-card="${U(101)}"]`), pic = await row.locator('.lw-pic').boundingBox(), text = await row.locator('.lw-t').boundingBox(), conds = await row.locator('[data-lw-cond]').first().boundingBox();
    expect(text.x).toBeGreaterThan(pic.x + pic.width); expect(conds.x).toBeGreaterThan(pic.x + pic.width - 1); expect(conds.y).toBeGreaterThan(text.y);
    expect(await over(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.KPTURouter.go('home')); await page.evaluate(() => window.KPTURouter.go('wardrobe')); await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(view(page).locator('.lw-rows')).toBeVisible();
    await look.click(); await expect(view(page).locator('.lw-grid')).toBeVisible(); await expect.poll(() => s.views.at(-1)?.p_view).toEqual({ wardrobe: { on: true }, life: 'wardrobe' });
    s.fail.add('view'); await look.click(); await expect(look).toHaveAttribute('aria-pressed', 'false'); await expect(view(page).locator('.lw-grid')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('[자세히]: 상태 한 번 누르기(하나만·애착템은 따로, 예전 옷장은 칸부터 더함), 메모 바로 적기는 다시 그려도 남음', async ({ page }) => {
    const { errors, s, row } = await open(page, width, height, { folders: closet({ wardrobe: { on: true, look: 'detail' }, life: 'wardrobe' }) });
    const card = view(page).locator(`[data-lw-card="${U(101)}"]`), chip = t => card.getByRole('button', { name: t, exact: true });
    const value = name => { const p = s.folders[0].props_def.find(x => x.name === name), v = p && row(U(101)).props?.[p.id]; return p?.options ? p.options.find(o => o.id === v)?.name ?? null : v ?? null; };
    expect(s.folders[0].props_def.some(p => p.name === '옷 상태')).toBe(false);
    await chip('좋음').click(); await expect(chip('좋음')).toHaveAttribute('aria-pressed', 'true'); await expect.poll(() => value('옷 상태')).toBe('좋음');
    await chip('애착템').click(); await chip('수선 필요').click();
    await expect(chip('좋음')).toHaveAttribute('aria-pressed', 'false'); await expect.poll(() => [value('옷 상태'), value('애착템')]).toEqual(['수선 필요', true]);
    expect(s.folders[0].props_def.filter(p => p.name === '옷 상태')).toHaveLength(1);
    await chip('수선 필요').click(); await expect.poll(() => value('옷 상태')).toBe(null);
    await expect(detail(page)).toBeHidden();
    const memo = card.locator('[data-lw-memo-in]');
    await memo.click(); await memo.pressSequentially('가상 메모');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:feature-lock-changed')));
    await expect(memo).toHaveValue('가상 메모'); await expect(memo).toBeFocused(); await memo.pressSequentially(' 둘');
    await view(page).locator('[data-lw-kind=""]').click(); await expect.poll(() => row(U(101)).raw_text).toBe('가상 메모 둘');
    await expect(memo).toHaveValue('가상 메모 둘');
    // 메모를 쓰다가 다른 옷을 누르면 한 번에 열리고, 쓰던 글은 저장된다.
    await memo.click(); await memo.press('End'); await memo.pressSequentially(' 셋');
    await view(page).locator(`[data-lw-open="${U(102)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toHaveValue('가상 면바지');
    await expect.poll(() => row(U(101)).raw_text).toBe('가상 메모 둘 셋');
    await page.keyboard.press('Escape'); await expect(detail(page)).toBeHidden();
    await card.locator('[data-lw-open]').click(); await expect(detail(page).locator('[data-lw-memo]')).toHaveValue('가상 메모 둘 셋');
    expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('[자세히]: 여러 줄 메모는 처음부터 다 보인다', async ({ page }) => {
  const notes = [note(U(101), '가상 회색 니트', U(2), { raw_text: '한 줄\n두 줄\n세 줄\n네 줄' })];
  await open(page, 412, 860, { folders: closet({ wardrobe: { on: true, look: 'detail' }, life: 'wardrobe' }), notes });
  const memo = view(page).locator('[data-lw-memo-in]'); await expect(memo).toBeVisible();
  expect(await memo.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
});

// 요청 #4749: 핏(끼임·딱·적당·큼)·종류에 맞는 실측 숫자 칸, 다른 기기가 적은 칸을 덮지 않기.
for (const [label, width, height, touch] of SIZES) test.describe(`핏·실측 ${label}`, () => {
  test.use({ hasTouch: touch });

  test('한 벌: 핏 고르기·실측 숫자 저장, 숫자 아니면 되돌림, 종류를 바꾸면 그 종류의 칸, 목록 [자세히]에 한 줄', async ({ page }) => {
    const { errors, s, row } = await open(page, width, height);
    await openCloth(page, 101);
    const d = detail(page), size = n => d.getByLabel(`${n}(cm)`, { exact: true }), fit = n => d.locator('.lw-fits').getByRole('button', { name: n, exact: true });
    const value = name => { const p = s.folders.find(f => f.id === U(2)).props_def.find(x => x.name === name); const v = row(U(101)).props?.[p.id]; return p.type === 'select' ? p.options.find(o => o.id === v)?.name : v; };
    await expect(d.locator('.lw-fits button')).toHaveText(['끼임', '딱', '적당', '큼']);
    await expect(d.locator('.lw-size > span:first-child')).toHaveText(['어깨', '가슴 단면', '총장', '소매']);
    await fit('적당').click(); await expect(fit('적당')).toHaveAttribute('aria-pressed', 'true');
    await size('어깨').fill('47.5'); await size('가슴 단면').fill('55.5cm'); await page.keyboard.press('Enter');
    await expect(size('가슴 단면')).toHaveValue('55.5');
    await expect.poll(() => [value('핏'), value('어깨'), value('가슴 단면')]).toEqual(['적당', 47.5, 55.5]);
    await size('총장').fill('길다'); await page.keyboard.press('Enter'); await expect(page.locator('.kptu-notice-text')).toContainText('숫자로 써 주세요'); await expect(size('총장')).toHaveValue('');
    expect(await over(page)).toBeLessThanOrEqual(0);
    await d.locator('[data-lw-kind-set]').selectOption({ label: '하의' });
    await expect(d.locator('.lw-size > span:first-child')).toHaveText(['허리 단면', '엉덩이 단면', '허벅지 단면', '밑위', '밑단', '총장']);
    await d.locator('[data-lw-kind-set]').selectOption({ label: '상의' }); await expect(size('어깨')).toHaveValue('47.5');
    await page.keyboard.press('Escape'); await view(page).locator('[data-lw-look]').click();
    await expect(view(page).locator(`[data-lw-card="${U(101)}"]`)).toContainText('핏 적당'); await expect(view(page).locator(`[data-lw-card="${U(101)}"]`)).toContainText('어깨 47.5 · 가슴 단면 55.5cm');
    expect(errors).toEqual([]);
  });

  test('종류를 빠르게 두 번 바꾸고 [자세히]를 켜도, 늦게 끝난 앞 저장이 화면을 되돌리지 않는다', async ({ page }) => {
    const { errors, s, row } = await open(page, width, height);
    await openCloth(page, 101);
    let release; s.hold = new Promise(done => { release = done; });
    const kind = detail(page).locator('[data-lw-kind-set]');
    await kind.selectOption({ label: '하의' }); await kind.selectOption({ label: '상의' });
    await detail(page).locator('[data-lw-back]').click(); await view(page).locator('[data-lw-look]').click(); await expect(view(page).locator('.lw-rows')).toBeVisible();
    s.hold = null; release();
    await expect.poll(() => row(U(101)).metadata.folder_id).toBe(U(2));
    await page.waitForTimeout(400);
    await expect(view(page).locator('.lw-rows')).toBeVisible(); await expect(view(page).locator('[data-lw-kind]')).toHaveText(['전체 3', '상의 2', '하의 1']);
    expect(errors).toEqual([]);
  });

  // 흔들림(12/29 '핏·실측 412'): 앞서 보낸 칸 저장의 늦은 답이 방금 바꾼 종류를 화면 자료에서만 옛 종류로 되돌려, 이어서 옛 종류를 다시 고르면 '이미 그 종류'로 보고 버렸다.
  test('칸 저장의 답이 종류를 바꾼 뒤에 와도, 이어서 고른 종류가 버려지지 않는다', async ({ page }) => {
    const { errors, s, row } = await open(page, width, height);
    await openCloth(page, 101);
    const hold = () => { let go; s.hold = new Promise(done => { go = done; }); return go; }, at = s.writes.length, sizes = detail(page).locator('.lw-size > span:first-child');
    const kind = detail(page).locator('[data-lw-kind-set]'), first = hold();
    await detail(page).locator('.lw-fits').getByRole('button', { name: '적당', exact: true }).click(); await expect.poll(() => s.writes.length).toBe(at + 1);
    await kind.selectOption({ label: '하의' }); await expect(sizes.first()).toHaveText('허리 단면');
    const second = hold(); first(); await expect.poll(() => s.writes.length).toBe(at + 2); // 핏 저장의 답(옛 종류)이 왔고, 종류 저장이 떠났다
    await kind.selectOption({ label: '상의' }); await expect(sizes.first()).toHaveText('어깨');
    s.hold = null; second();
    await expect.poll(() => s.writes.length).toBe(at + 3); await expect.poll(() => row(U(101)).metadata.folder_id).toBe(U(2));
    await page.evaluate(() => window.KPTURuntime.quiet()); await expect(sizes.first()).toHaveText('어깨'); await expect(kind).toHaveValue(U(2));
    expect(errors).toEqual([]);
  });

  test('열어 둔 사이 다른 기기가 적은 칸을 지우지 않는다(이름을 고친 뒤 칸 저장)', async ({ page }) => {
    const { errors, row } = await open(page, width, height);
    await openCloth(page, 101);
    const other = row(U(101)); other.props = { ...other.props, [P.brand.id]: '다른 기기 상표' }; other.updated_at = '2026-10-06T01:00:30.000000+00:00';
    const d = detail(page);
    await d.locator('[data-lw-title]').fill('가상 새 이름'); await page.keyboard.press('Enter'); await expect.poll(() => row(U(101)).title).toBe('가상 새 이름');
    await d.locator(`[data-lw-check="${P.winter.id}"]`).click();
    await expect.poll(() => row(U(101)).props[P.winter.id]).toBe(true);
    expect(row(U(101)).props[P.brand.id]).toBe('다른 기기 상표'); await expect(d.locator(`[data-lw-prop="${P.brand.id}"]`)).toHaveValue('다른 기기 상표');
    expect(errors).toEqual([]);
  });

  test('새 옷 판: 핏·실측을 함께 저장, 신발은 칸 없음', async ({ page }) => {
    const { errors, s } = await open(page, width, height);
    await view(page).locator('[data-lw-new]').click();
    const sheet = page.locator('#lifeClothSheet'), body = sheet.locator('[data-ls-body]');
    await sheet.locator('[data-ls-name]').fill('가상 새 셔츠');
    await sheet.getByRole('button', { name: '신발', exact: true }).click(); await expect(body).toBeHidden();
    await sheet.getByRole('button', { name: '상의', exact: true }).click(); await body.locator('summary').click();
    await body.getByRole('button', { name: '큼', exact: true }).click(); await body.getByLabel('총장(cm)', { exact: true }).fill('72');
    await sheet.locator('[data-ls-save]').click(); await expect(sheet).toHaveCount(0);
    const def = s.folders.find(f => f.id === U(2)).props_def, made = s.notes.find(n => n.title === '가상 새 셔츠');
    expect(made.props[def.find(p => p.name === '총장').id]).toBe(72); expect(made.props[def.find(p => p.name === '핏').id]).toBe(def.find(p => p.name === '핏').options[3].id);
    expect(errors).toEqual([]);
  });
});

// 사용자 신고(12/19 폰 앱): 입은 날을 뺄 수 없음·달력으로도 보기, 종류 줄이 위아래로도 밀리고 막대가 보임, [자세히]에서 누르면 사진이 글 위로 튐.
for (const [label, width, height, touch] of SIZES) test.describe(`입은 날·종류 줄 ${label}`, () => {
  test.use({ hasTouch: touch });

  test('입은 날: [오늘 입음] 다시 누르면 빠짐, 달력에서 지난 날 넣고 빼기, 목록 [빼기], 앞날은 못 누름', async ({ page }) => {
    const { errors, row } = await open(page, width, height);
    await openCloth(page, 101);
    const d = detail(page), wear = d.locator('[data-lw-wear]'), day = k => d.locator(`[data-lw-day="${k}"]`), worn = () => row(U(101)).metadata.wardrobe?.worn || [];
    await wear.click(); await expect(wear).toHaveAttribute('aria-pressed', 'true'); await expect(day('2026-10-06')).toHaveAttribute('aria-pressed', 'true'); expect(await day('2026-10-06').locator('.ds-day-num').evaluate(e => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)'); await expect.poll(worn).toEqual(['2026-10-06']);
    await wear.click(); await expect(wear).toHaveAttribute('aria-pressed', 'false'); await expect.poll(worn).toEqual([]);
    await expect(day('2026-10-07')).toBeDisabled(); await expect(d.locator('[data-lw-month="1"]')).toBeDisabled();
    await day('2026-10-03').click(); await d.locator('[data-lw-month="-1"]').click(); await expect(d.locator('.lw-cal-head')).toContainText('2026년 9월');
    await day('2026-09-30').click(); await expect.poll(worn).toEqual(['2026-10-03', '2026-09-30']);
    await expect(d.locator('.lw-worn li')).toHaveCount(2);
    await d.locator('[data-lw-day-off="2026-10-03"]').click(); await expect.poll(worn).toEqual(['2026-09-30']); await expect(d.locator('.lw-worn li')).toHaveCount(1);
    expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('종류 줄은 옆으로만 밀리고 막대 없음, [자세히] 줄을 누르는 동안 사진이 글과 겹치지 않음', async ({ page }) => {
    const { errors } = await open(page, width, height);
    const chips = view(page).locator('.lw-chips').first();
    expect(await chips.evaluate(el => [getComputedStyle(el).overflowY, el.offsetHeight - el.clientHeight, el.offsetWidth - el.clientWidth])).toEqual(['hidden', 0, 0]);
    await view(page).locator('[data-lw-look]').click();
    const card = view(page).locator(`[data-lw-card="${U(101)}"]`), gap = () => card.evaluate(el => el.querySelector('.lw-name').getBoundingClientRect().left - el.querySelector('.lw-pic').getBoundingClientRect().right);
    expect(await gap()).toBeGreaterThan(0);
    const b = await card.locator('.lw-name').boundingBox();
    await page.mouse.move(b.x + 20, b.y + 6); await page.mouse.down(); await page.waitForTimeout(150);
    expect(await gap()).toBeGreaterThan(0); await page.mouse.up(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

for (const width of [344, 412, 1280]) test(`[자세히] 브랜드가 길어도 한 줄: 브랜드만 줄고 색·사이즈·계절은 끝까지 보임 ${width}`, async ({ page }) => {
  const long = n => ({ ...n.props, [P.brand.id]: n.id === U(101) ? '가상 브랜드 (Gasang Brand Melville)' : '아주아주아주긴가상브랜드이름이줄을넘치는경우를보려는브랜드', [P.size.id]: '프리' });
  await open(page, width, 860, { folders: closet().map(f => f.parent_id ? f : { ...f, table_view: { ...f.table_view, wardrobe: { ...f.table_view?.wardrobe, on: true, look: 'detail' } } }), notes: clothes().map(n => ({ ...n, props: long(n) })) });
  const line = id => view(page).locator(`[data-lw-card="${U(id)}"] .lw-line`);
  await expect(line(101).locator('.lw-brand')).toHaveText('가상 브랜드'); await expect(line(101).locator('.lw-rest')).toContainText('프리');
  const one = await line(101).boundingBox(), two = await line(102).boundingBox(); expect(Math.abs(one.height - two.height)).toBeLessThan(1); expect(one.height).toBeLessThan(26);
  expect(await line(102).evaluate(e => { const b = e.querySelector('.lw-brand'), r = e.querySelector('.lw-rest'); return [b.scrollWidth > b.clientWidth, r.scrollWidth <= r.clientWidth]; })).toEqual([true, true]);
});
