import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, DEF } from './helpers/wardrobe-server.mjs';
import { fingers, reload } from './helpers/wardrobe-lay.mjs';

// 옷장 유형 칩(2026-12-30 사용자 결정 안 A, docs/design/approved/wardrobe-types.md): 줄 안에서 옷을 빨리 찾기. 가짜 서버·지어낸 옷 이름만. 시계 2026-10-06 10:00 KST.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 344', 344, 780, true], ['폴드 690', 690, 860, true], ['폴드 880', 880, 860, true]];
const MADE = { id: 'p_made0001', name: '재질', type: 'text' }, LOOK = U(301), SHOT = U(302), TODAY = '2026-10-06';
// 겉옷 9(유형 여섯 가운데 다섯 + 그 밖), 셔츠 8, 미드레이어 7(칩 없음), 하의 8(모두 데님 — 칩 없음), 티셔츠·맨투맨 1.
const RACK = { outer: [6, ['가상 더플 코트', '가상 싱글 코트', '가상 숏 패딩', '가상 롱 패딩', '가상 데님 재킷', '가상 워크 재킷', '가상 왁스 재킷', '가상 바람막이', '가상 블루종']],
  shirt: [2, ['가상 블루 체크 셔츠', '가상 그린 체크 셔츠', '가상 깅엄 셔츠', '가상 플란넬 셔츠', '가상 데님 셔츠', '가상 샴브레이 셔츠', '가상 드레스 셔츠', '가상 네이비 셔츠']],
  knit: [2, ['가상 와인 니트', '가상 크림 니트', '가상 케이블 니트', '가상 오트밀 하프집업', '가상 그린 하프집업', '가상 플리스', '가상 브라운 플리스']],
  bottom: [3, [1, 2, 3, 4, 5, 6, 7, 8].map(n => `가상 데님 팬츠 ${n}`)], tee: [2, ['가상 맨투맨']] };
const IDS = new Map(Object.values(RACK).flatMap(([, names]) => names).map((name, i) => [name, U(101 + i)])), id = name => { if (!IDS.has(name)) throw new Error(name); return IDS.get(name); };
const cloth = (name, f, extra = {}) => note(id(name), name, U(f), { created_at: '2026-01-01T00:00:00Z', ...(name === '가상 네이비 셔츠' ? { props: { [MADE.id]: '면 100' } } : {}), metadata: { folder_id: U(f), wardrobe: { row: null, worn: ['2026-09-01'], ...extra } } });
const CLOTHES = (skip = []) => Object.values(RACK).flatMap(([f, names]) => names.filter(n => !skip.includes(n)).map(n => cloth(n, f)));
const line = (name, layer, order = 0) => ({ note_id: id(name), layer, order, dx: 0, dy: 0, hidden: false, tuck: false });
const look = (outfit, no = LOOK, wardrobe = {}) => note(no, '가상 코디', U(4), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(4), wardrobe: { outfit, ...wardrobe } } });
const FOLDERS = () => { const all = [...closet(), folder(6, '겉옷', U(1))]; all[0].props_def = [...DEF, MADE]; return all; };
const view = page => page.locator('#wardrobeView'), home = page => view(page).locator('[data-lo-home]'), detail = page => view(page).locator('[data-lw-detail]'), row = (box, slot) => box.locator(`[data-lo-slot="${slot}"]`), chips = (box, slot) => row(box, slot).locator('.lo-types'), chip = (box, slot, name) => chips(box, slot).getByText(name, { exact: true });
const tile = (box, slot, name) => row(box, slot).locator(`[data-lo-pick="${name ? id(name) : ''}"]`).first(), pressed = (el, on = true) => expect(el).toHaveAttribute('aria-pressed', String(on));
const shown = (box, slot) => row(box, slot).locator('.lo-strip:not(.lo-basic) > [data-lo-pick]:visible').evaluateAll(els => els.map(e => e.getAttribute('aria-label').split(' · ')[0]).sort()), sees = (box, slot, names) => expect.poll(() => shown(box, slot)).toEqual(['없이', ...names].sort());
const CHECKS = ['가상 블루 체크 셔츠', '가상 그린 체크 셔츠', '가상 깅엄 셔츠'], says = page => page.locator('.kptu-notice-text').last(), over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function open(page, width, height, { query = '', notes = CLOTHES(), ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message)); const srv = wardrobeServer(page, { folders: FOLDERS(), notes, ...server });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe' + query, beforeLoad: srv.install }); await expect(query.includes('cloth=') ? detail(page).getByLabel('코디 줄') : view(page).locator('[data-lo-slot="shirt"]:visible').first()).toBeVisible(); return { ...srv, errors, wear: name => srv.row(id(name)).metadata.wardrobe };
}
// 오늘 코디의 그 줄을 정해진 옷 하나로 맞춘다.
const put = async (box, slot, name) => { if (await tile(box, slot, '').getAttribute('aria-pressed') !== 'true') await tile(box, slot, '').click(); if (name) { await tile(box, slot, name).click(); await pressed(tile(box, slot, name)); } };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('칩을 누르면 그 줄만 걸러지고, 입은 옷은 남고, 옷을 바꿔도 칸이 밀리지 않으며, 같은 칩을 다시 누르면 전체다', async ({ page }) => {
    const { s, errors } = await open(page, width, height), H = home(page);
    await expect(chips(H, 'outer').locator('button')).toHaveText(['전체', '코트', '패딩', '워크·데님', '왁스·필드', '바람막이', '그 밖']); await expect(chips(H, 'shirt').locator('button')).toHaveText(['전체', '옥스퍼드·면', '체크', '플란넬', '데님', '드레스']);
    for (const slot of ['knit', 'bottom', 'tee']) await expect(chips(H, slot), slot).toHaveCount(0); await expect(chip(H, 'shirt', '체크')).toHaveAccessibleName('체크 3벌'); await pressed(chip(H, 'shirt', '전체'));
    await put(H, 'shirt', '가상 드레스 셔츠'); await put(H, 'knit', '가상 와인 니트'); const writes = s.writes.length, tops = () => H.locator('[data-lo-slot]').evaluateAll(els => els.map(e => [e.dataset.loSlot, Math.round(e.offsetTop), Math.round(e.offsetHeight)])), before = await tops(), outer = await shown(H, 'outer'), head = await row(H, 'shirt').locator('[data-lo-now]').textContent();
    await tile(H, 'shirt', '가상 깅엄 셔츠').evaluate(e => { e.dataset.same = '1'; });
    await chip(H, 'shirt', '체크').click(); await sees(H, 'shirt', [...CHECKS, '가상 드레스 셔츠']); await pressed(chip(H, 'shirt', '체크')); await pressed(chip(H, 'shirt', '전체'), false); await pressed(tile(H, 'shirt', '가상 드레스 셔츠')); expect(await tops(), '줄 자리·높이 그대로').toEqual(before); expect(await shown(H, 'outer'), '다른 줄 그대로').toEqual(outer); await expect(row(H, 'shirt').locator('[data-lo-now]')).toHaveText(head);
    // 옷을 바꿔도 앞에 입던 옷 칸이 남아 아무 칸도 움직이지 않는다.
    const at = async () => row(H, 'shirt').locator('.lo-strip > [data-lo-pick]:visible').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left))), x = await at(); await tile(H, 'shirt', '가상 깅엄 셔츠').click(); await pressed(tile(H, 'shirt', '가상 깅엄 셔츠')); await pressed(tile(H, 'shirt', '가상 드레스 셔츠'), false); expect(await at()).toEqual(x);
    // 겹쳐 입기는 유형과 상관없다: 니트 위에 하프집업.
    await tile(H, 'knit', '가상 플리스').click(); await pressed(tile(H, 'knit', '가상 플리스')); await pressed(tile(H, 'knit', '가상 와인 니트'));
    await chip(H, 'shirt', '데님').click(); await sees(H, 'shirt', ['가상 데님 셔츠', '가상 샴브레이 셔츠', '가상 깅엄 셔츠']); await chip(H, 'shirt', '데님').click(); await sees(H, 'shirt', RACK.shirt[1]); await pressed(chip(H, 'shirt', '전체')); await expect(tile(H, 'shirt', '가상 깅엄 셔츠')).toBeInViewport();
    await expect(tile(H, 'shirt', '가상 깅엄 셔츠'), '옷 칸을 다시 만들지 않는다').toHaveAttribute('data-same', '1'); await chip(H, 'shirt', '체크').click(); await tile(H, 'shirt', '').click(); await pressed(tile(H, 'shirt', '')); await sees(H, 'shirt', CHECKS);
    expect(s.writes.length, '거르기는 저장하지 않는다').toBe(writes); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });

  test('칩 모양: 공용 칩 한 줄이고, 누르는 범위 44는 위로만 넓어 아래 옷 칸을 가리지 않으며, 넘치면 옆으로 민다', async ({ page }) => {
    const { errors } = await open(page, width, height), H = home(page), box = chips(H, 'outer'); await box.evaluate(e => e.scrollIntoView({ block: 'center' }));
    const got = await box.evaluate(e => { const b = e.children[1], r = b.getBoundingClientRect(), hit = y => document.elementFromPoint(r.left + r.width / 2, y)?.closest('button'), strip = e.nextElementSibling.getBoundingClientRect(), head = e.previousElementSibling.getBoundingClientRect();
      return { h: r.height, up: hit(r.bottom - 43) === b, down: hit(r.bottom + 6)?.dataset.loPick != null, gap: strip.top - r.bottom, under: r.top - head.bottom, one: new Set([...e.children].map(c => c.getBoundingClientRect().top)).size, left: e.firstElementChild.getBoundingClientRect().left + parseFloat(getComputedStyle(e.firstElementChild).paddingLeft) - head.left, cls: [...e.children].every(c => c.className === 'ds-chip') }; });
    expect(got).toMatchObject({ h: 28, up: true, down: true, gap: 0, one: 1, left: 0, cls: true }); expect(Math.abs(got.under)).toBeLessThan(1); // 끝 칩까지 닿는다
    await box.evaluate(e => { e.scrollLeft = 9999; }); await chip(H, 'outer', '그 밖').click(); await sees(H, 'outer', ['가상 블루종', ...(await row(H, 'outer').locator('[data-lo-type][aria-pressed="true"]').evaluateAll(els => els.map(e => e.getAttribute('aria-label').split(' · ')[0]))).filter(n => n !== '가상 블루종')]);
    await expect(chip(H, 'outer', '그 밖')).toBeInViewport({ ratio: .9 }); expect(await over(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('다른 벌로 넘기면 칩은 그대로이고 남겨 둘 옷만 그 벌 것으로 바뀐다. 다른 화면·[옷]에 다녀오면 전체, 옷을 열었다 돌아오면 그대로', async ({ page }) => {
  const { errors } = await open(page, 412, 860), H = home(page), dot = i => H.locator(`[data-lo-at="${i}"]`), on = i => expect(H.locator(`[data-lo-look="${i}"]`)).toHaveClass(/is-on/); await on(0);
  await put(H, 'shirt', '가상 드레스 셔츠'); await dot(0).focus(); await page.keyboard.press('ArrowRight'); await on(1); await put(H, 'shirt', '가상 데님 셔츠'); await dot(1).focus(); await page.keyboard.press('ArrowLeft'); await on(0);
  await chip(H, 'shirt', '체크').click(); await sees(H, 'shirt', [...CHECKS, '가상 드레스 셔츠']); await dot(0).focus(); await page.keyboard.press('ArrowRight'); await on(1); await sees(H, 'shirt', [...CHECKS, '가상 데님 셔츠']); await pressed(chip(H, 'shirt', '체크'));
  await tile(H, 'shirt', '가상 깅엄 셔츠').click({ button: 'right' }); await page.locator('#rowMenu').getByText('옷 열기').click(); await expect(detail(page).getByLabel('유형', { exact: true })).toHaveValue('check'); await page.goBack(); await sees(H, 'shirt', [...CHECKS, '가상 데님 셔츠']); await pressed(chip(H, 'shirt', '체크'));
  await view(page).locator('[data-lw-tab="cloth"]').click(); await expect(H).toBeHidden(); await view(page).locator('[data-lw-tab="outfit"]').click(); await sees(H, 'shirt', RACK.shirt[1]); await pressed(chip(H, 'shirt', '전체'));
  await chip(H, 'shirt', '체크').click(); await page.evaluate(() => window.KPTURouter.go('home')); await expect(view(page)).toBeHidden(); await page.goBack(); await expect(H).toBeVisible(); await sees(H, 'shirt', RACK.shirt[1]);
  // 옷을 열어 둔 채 다른 화면으로 가도 전체로 돌아온다.
  await chip(H, 'shirt', '체크').click(); await tile(H, 'shirt', '가상 깅엄 셔츠').click({ button: 'right' }); await page.locator('#rowMenu').getByText('옷 열기').click(); await expect(H).toBeHidden(); await page.evaluate(() => window.KPTURouter.go('home')); await expect(view(page)).toBeHidden(); await page.evaluate(() => window.KPTURouter.go('wardrobe')); await sees(H, 'shirt', RACK.shirt[1]); expect(errors).toEqual([]);
});

test('키보드: Tab·Enter로 고르고, 옷 줄의 좌우 화살표는 숨은 칸을 건너뛴다', async ({ page }) => {
  const { errors } = await open(page, 1280, 900), H = home(page); await put(H, 'shirt', ''); await chip(H, 'shirt', '전체').focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await expect(chip(H, 'shirt', '체크')).toBeFocused(); await page.keyboard.press('Enter'); await sees(H, 'shirt', CHECKS); await expect(chip(H, 'shirt', '체크')).toBeFocused();
  await tile(H, 'shirt', '').focus(); const names = []; for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); names.push(await page.evaluate(() => document.activeElement.getAttribute('aria-label').split(' · ')[0])); } expect(new Set(names)).toEqual(new Set(CHECKS)); expect(errors).toEqual([]);
});

for (const [label, width, touch] of [['폰 412', 412, true], ['PC 1280', 1280, false]]) test.describe(`끌기 ${label}`, () => {
  test.use({ hasTouch: touch });
  test('거르는 줄로 끌어 놓은 옷은 유형이 달라도 보인다. 8벌이 되면 칩이 생긴다', async ({ page }) => {
    const { errors, wear } = await open(page, width, 860), H = home(page), mid = async el => { const b = await el.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }; await expect(chips(H, 'knit')).toHaveCount(0); await put(H, 'knit', ''); await put(H, 'outer', ''); await chip(H, 'outer', '패딩').click(); await sees(H, 'outer', ['가상 숏 패딩', '가상 롱 패딩']);
    const from = tile(H, 'knit', '가상 와인 니트'); await row(H, 'knit').evaluate(e => e.scrollIntoView({ block: 'center' })); await page.evaluate(() => import('./life-wardrobe-drag.js').then(() => new Promise(r => setTimeout(r)))); const [x, y] = await mid(from), [tx, ty] = await mid(tile(H, 'outer', '가상 숏 패딩'));
    if (touch) { await page.evaluate(() => { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: ms => { if (ms === 12) window.__lifted = true; return true; } }); }); const send = await fingers(page); await send('touchStart', [[x, y]]); await page.waitForFunction(() => window.__lifted, null, { polling: 20, timeout: 5000 }); for (const p of [[x, y - 18], [x, y - 24], [tx, ty]]) await send('touchMove', [p]); await send('touchEnd'); }
    else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 20); await page.mouse.move(tx, ty, { steps: 4 }); await page.mouse.up(); }
    await sees(H, 'outer', ['가상 숏 패딩', '가상 롱 패딩', '가상 와인 니트']); await expect(tile(H, 'outer', '가상 와인 니트')).toBeInViewport(); await pressed(chip(H, 'outer', '패딩')); await expect.poll(() => wear('가상 와인 니트').row).toBe('outer'); await expect(chip(H, 'outer', '그 밖')).toHaveAccessibleName('그 밖 2벌');
    await chip(H, 'outer', '코트').click(); await sees(H, 'outer', ['가상 더플 코트', '가상 싱글 코트']); expect(errors).toEqual([]);
  });
});

test('칩은 8벌부터: 7벌에서는 없고, 옷 상세에서 줄을 옮겨 8벌이 되면 생긴다', async ({ page }) => {
  const { errors } = await open(page, 412, 860, { notes: CLOTHES(['가상 네이비 셔츠']) }), H = home(page); await expect(row(H, 'shirt')).toBeVisible(); await expect(chips(H, 'shirt')).toHaveCount(0); await expect(row(H, 'shirt').locator('[data-lo-type]')).toHaveCount(0);
  await tile(H, 'knit', '가상 크림 니트').click({ button: 'right' }); await page.locator('#rowMenu').getByText('옷 열기').click(); const D = detail(page), type = D.getByLabel('유형', { exact: true }); await expect(type).toHaveValue('knit'); await D.getByLabel('코디 줄').selectOption('shirt'); await expect(type).toHaveValue(''); await expect(type.locator('option')).toHaveText(['그 밖', '옥스퍼드·면', '체크', '플란넬', '데님', '드레스', '워크']);
  await page.goBack(); await expect(chips(H, 'shirt').locator('button')).toHaveText(['전체', '체크', '플란넬', '데님', '드레스', '그 밖']); expect(errors).toEqual([]);
});

test('옷 상세 [유형]: 고친 것만 metadata.wardrobe.type 한 칸에 적고, 저절로 정해지는 유형으로 돌리면 지우며, 다른 칸은 그대로다', async ({ page }) => {
  const NAME = '가상 네이비 셔츠', { s, errors, wear, row: server } = await open(page, 412, 860, { query: `&cloth=${id('가상 네이비 셔츠')}` }), D = detail(page), type = D.getByLabel('유형', { exact: true });
  await expect(type).toHaveValue('oxford'); await expect(type.locator('option')).toHaveText(['옥스퍼드·면', '체크', '플란넬', '데님', '드레스', '워크']); const was = structuredClone(wear(NAME)); expect(s.writes).toHaveLength(0);
  await type.selectOption('check'); await expect.poll(() => wear(NAME).type).toBe('shirt.check'); expect(wear(NAME).worn).toEqual(was.worn); expect(server(id(NAME)).metadata.folder_id).toBe(U(2)); expect(server(id(NAME)).props).toEqual({ [MADE.id]: '면 100' }); await reload(page); await expect(type).toHaveValue('check');
  // 줄을 옮기면 그 줄의 낱말로 정하고, 적어 둔 유형은 남아 되돌아오면 다시 쓰인다.
  await D.getByLabel('코디 줄').selectOption('outer'); await expect(type).toHaveValue(''); await expect.poll(() => wear(NAME).row).toBe('outer'); expect(wear(NAME).type).toBe('shirt.check'); await D.getByLabel('코디 줄').selectOption('shirt'); await expect(type).toHaveValue('check'); await expect.poll(() => wear(NAME).row).toBeFalsy();
  await D.getByLabel('코디 줄').selectOption('tee'); await expect(type).toHaveCount(0); await D.getByLabel('코디 줄').selectOption('shirt'); await expect(type).toHaveValue('check'); await expect.poll(() => wear(NAME).row).toBeFalsy();
  await type.focus(); await type.selectOption('oxford'); await expect.poll(() => 'type' in wear(NAME)).toBe(false); await expect(type).toBeFocused();
  // 실패하면 되돌리고 알린다.
  s.fail.add('patch'); await type.selectOption('denim'); await expect(says(page)).toContainText('저장하지 못했어요'); await expect(type).toHaveValue('oxford'); expect('type' in wear(NAME)).toBe(false);
  // 다른 기기에서 바꾼 유형은 덮지 않고 그 유형을 보인다.
  Object.assign(server(id(NAME)), { metadata: { ...server(id(NAME)).metadata, wardrobe: { ...wear(NAME), type: 'shirt.dress' } }, updated_at: '2026-10-06T00:59:00Z' }); await type.selectOption('work'); await expect(says(page)).toContainText('다른 기기에서 바꾼 옷이에요. 그 유형으로 다시 불러왔어요'); await expect(type).toHaveValue('dress'); expect(wear(NAME).type).toBe('shirt.dress'); expect(errors).toEqual([]);
});

test('고친 유형이 칩에 바로 보인다: 그 밖의 옷을 코트로 고치면 그 밖 칩이 사라지고 거르기는 전체로 돌아온다', async ({ page }) => {
  const { errors } = await open(page, 1280, 900), H = home(page), type = detail(page).getByLabel('유형', { exact: true }); await put(H, 'outer', ''); await chip(H, 'outer', '그 밖').click(); await sees(H, 'outer', ['가상 블루종']);
  await tile(H, 'outer', '가상 블루종').click({ button: 'right' }); await page.locator('#rowMenu').getByText('옷 열기').click(); await expect(type).toHaveValue(''); await type.selectOption('coat'); await expect(type.locator('option')).toHaveText(['코트', '패딩', '워크·데님', '왁스·필드', '바람막이', '가죽·블레이저']); await page.goBack();
  await expect(chip(H, 'outer', '그 밖')).toHaveCount(0); await sees(H, 'outer', RACK.outer[1]); await pressed(chip(H, 'outer', '전체')); await expect(chip(H, 'outer', '코트')).toHaveAccessibleName('코트 3벌'); expect(errors).toEqual([]);
});

test('저장한 코디와 [입은 옷] 창에서도 같은 칩이고, 거르기만으로는 코디를 저장하지 않는다', async ({ page }) => {
  const worn = [line('가상 드레스 셔츠', 'shirt'), line('가상 데님 팬츠 1', 'bottom')], { s, errors, row: server, patches } = await open(page, 412, 860, { notes: [...CLOTHES(), look(worn), look(worn, SHOT, { shot: true, worn: [TODAY] })], query: `&outfit=${LOOK}` }), D = detail(page);
  await chip(D, 'shirt', '체크').click(); await sees(D, 'shirt', [...CHECKS, '가상 드레스 셔츠']); expect(patches(LOOK)).toHaveLength(0); await tile(D, 'shirt', '가상 깅엄 셔츠').click(); await expect.poll(() => server(LOOK).metadata.wardrobe.outfit.map(r => r.note_id).sort()).toEqual([id('가상 깅엄 셔츠'), id('가상 데님 팬츠 1')].sort()); await sees(D, 'shirt', [...CHECKS, '가상 드레스 셔츠']); expect(JSON.stringify(server(LOOK).metadata), '코디에 유형을 적지 않는다').not.toContain('"type"');
  await page.goBack(); await view(page).locator(`[data-lc-day="${TODAY}"]`).click(); const sheet = page.locator('#lifeWornSheet'); await sheet.locator('[data-lc-swap] > summary').click(); await chip(sheet, 'shirt', '플란넬').click(); await sees(sheet, 'shirt', ['가상 플란넬 셔츠', '가상 드레스 셔츠']); await expect(sheet.locator('[data-lc-save]')).toBeDisabled(); await expect(sheet.locator('[data-lo-slot="shirt"] .lc-add')).toBeVisible(); await tile(sheet, 'shirt', '가상 플란넬 셔츠').click(); await pressed(tile(sheet, 'shirt', '가상 플란넬 셔츠')); await expect(sheet.locator('[data-lc-save]')).toBeEnabled();
  expect(patches(SHOT)).toHaveLength(0); expect(await over(page)).toBeLessThanOrEqual(0); expect(JSON.stringify(s.writes.map(w => w.body.metadata?.wardrobe || {}))).not.toContain('"type"'); expect(errors).toEqual([]);
});
