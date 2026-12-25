import { test, expect } from '@playwright/test';
import { openOccasions, SEED, U, man, occ, pay, MANY, giftNames as gifts, giftAmounts as paid, openMoney, readAmount } from './helpers/occasion-server.mjs';
import { expectSortMark } from './helpers/sort-mark.mjs';
import { screenFind } from './helpers/screen-find.mjs';

// 경조사: 사람 목록과 내 경조사의 받은 돈 목록을 [이름]·[금액]으로 정렬한다(표준 H1 머리 칸, 2026-12-25 사용자 요청). 가짜 서버·지어낸 이름만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const SIZES = [[1280, 800], [412, 860], [360, 780], [344, 820]];
const home = p => p.locator('#occasionsView .occ-home'), layer = p => p.locator('#occasionLayer'), body = p => layer(p).locator('.occ-layer-body');
const head = (p, where) => where(p).locator('.occ-sorts'), by = (p, where, key) => head(p, where).locator(`[data-head-sort="${key}"]`);
const press = (p, w, el) => w === 1280 ? el.click() : el.tap();
const people = p => home(p).locator('[data-occ="person"] .occ-nm').allTextContents();
const openMine = async p => { await home(p).locator('[data-occ="past"]').click(); await home(p).locator('[data-occ="open"]', { hasText: '내 결혼식' }).click(); };
const viewTab = (p, v) => home(p).locator(`[data-occ="view"][data-v="${v}"]`).click();
const fits = async p => {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  if (await layer(p).isVisible()) expect(await body(p).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
};
// 머리 칸과 그 줄의 다른 것이 겹치지 않고, 글자가 잘리지 않고, 누르는 높이가 줄 단추만큼은 된다.
const tidy = async (p, where) => {
  const b = await head(p, where).evaluate(el => {
    const r = [...el.parentElement.querySelectorAll(':scope > h3, .hs-btn')].map(x => ({ ...x.getBoundingClientRect().toJSON(), cut: (r => { r.selectNodeContents(x); return r.getBoundingClientRect().right - x.getBoundingClientRect().right; })(document.createRange()) }));
    return { hit: r.some((a, i) => r.slice(i + 1).some(c => a.left < c.right - .5 && c.left < a.right - .5 && a.top < c.bottom - .5 && c.top < a.bottom - .5)), cut: Math.max(...r.map(x => x.cut)), tall: Math.min(...[...el.querySelectorAll('.hs-btn')].map(x => x.getBoundingClientRect().height)) };
  });
  expect(b.hit).toBe(false); expect(b.cut).toBeLessThanOrEqual(1); expect(b.tall).toBeGreaterThanOrEqual(24);
};
const ko = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });
for (const [w, h] of SIZES) {
  test(`폭 ${w}: 사람 210명·받은 돈 206줄을 이름·금액으로, 다시 누르면 반대로 — 화살표·순서·넘침·속도`, async ({ page }) => {
    const seed = MANY(), { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed });
    const amount = new Map(seed.money.map(m => [m.person_id, m.amount])), rows = seed.people.map(p => ({ name: p.name, n: amount.get(p.id) }));
    const byName = [...rows].sort((a, b) => ko.compare(a.name, b.name)), none = byName.filter(x => x.n == null);
    const byAmount = s => [...byName.filter(x => x.n != null).sort((a, b) => s * (a.n - b.n) || ko.compare(a.name, b.name)), ...none];
    const names = l => l.map(x => x.name), given = l => l.filter(x => x.n != null);

    await viewTab(page, 'people');
    await expect(home(page).locator('[data-occ="person"]')).toHaveCount(210);
    expect(await people(page)).toEqual(names(byName));
    await expectSortMark(head(page, home), { key: 'name', dir: 'asc' }); await tidy(page, home); await fits(page);
    await press(page, w, by(page, home, 'amount')); expect(await people(page)).toEqual(names(byAmount(-1))); await expectSortMark(head(page, home), { key: 'amount', dir: 'desc' });
    await press(page, w, by(page, home, 'amount')); expect(await people(page)).toEqual(names(byAmount(1))); await expectSortMark(head(page, home), { key: 'amount', dir: 'asc' });
    await expect(head(page, home).locator('[aria-sort="ascending"]')).toHaveText('금액'); await tidy(page, home); await fits(page);
    await press(page, w, by(page, home, 'name')); expect(await people(page)).toEqual(names(byName));
    await press(page, w, by(page, home, 'name')); expect(await people(page)).toEqual(names([...byName].reverse()));
    // 키보드로도, 누른 머리 칸에 초점이 남는다
    await by(page, home, 'amount').focus(); await page.keyboard.press('Enter'); expect(await people(page)).toEqual(names(byAmount(-1))); await expect(by(page, home, 'amount')).toBeFocused();

    await viewTab(page, 'up'); await openMine(page);
    await expect(layer(page).locator('[data-occ-live="gifts"]')).toContainText('206명');
    expect(await gifts(page)).toEqual(names(given(byName))); await expectSortMark(head(page, layer), { key: 'name', dir: 'asc' }); await tidy(page, layer); await fits(page);
    await press(page, w, by(page, layer, 'amount')); expect(await gifts(page)).toEqual(names(given(byAmount(-1)))); expect((await paid(page))[0]).toBe(200000); await expectSortMark(head(page, layer), { key: 'amount', dir: 'desc' });
    await press(page, w, by(page, layer, 'amount')); expect(await gifts(page)).toEqual(names(given(byAmount(1)))); await tidy(page, layer); await fits(page);
    const ms = await page.evaluate(() => { const b = () => document.querySelector('#occasionLayer [data-head-sort="amount"]'), t = performance.now(); for (let i = 0; i < 6; i++) { b().click(); void document.body.offsetHeight; } return (performance.now() - t) / 6; });
    expect(ms).toBeLessThan(400); test.info().annotations.push({ type: '정렬 한 번(ms)', description: ms.toFixed(1) });
    // 이 화면을 여는 동안 기억한다: 닫았다 열어도, 다른 보기를 다녀와도 그대로
    await page.keyboard.press('Escape'); await home(page).locator('[data-occ="open"]', { hasText: '내 결혼식' }).click(); await expectSortMark(head(page, layer), { key: 'amount', dir: 'asc' });
    await page.keyboard.press('Escape'); await viewTab(page, 'people'); await expectSortMark(head(page, home), { key: 'amount', dir: 'desc' });
    expect(srv.writes()).toEqual([]); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 고치거나 더한 줄이 맞는 자리로 가고, 보던 자리가 튀지 않는다`, async ({ page }) => {
    const seed = MANY(), { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed });
    await openMine(page); await press(page, w, by(page, layer, 'amount'));
    const top = () => body(page).evaluate(el => el.scrollTop), order = async s => { const l = await paid(page); expect(l).toEqual([...l].sort((a, b) => s * (a - b))); };
    // 가운데 줄의 금액을 고치고 Enter
    const mid = layer(page).locator('.occ-read-amt').nth(100), id = await mid.getAttribute('data-v'), it = layer(page).locator(`[data-occ-edit="amount"][data-id="${id}"]`);
    await mid.scrollIntoViewIfNeeded(); const was = await top(); expect(was).toBeGreaterThan(500);
    await openMoney(page, id); expect(Math.abs(await top() - was)).toBeLessThanOrEqual(1); await it.fill('990000'); await it.press('Enter');
    await expect.poll(async () => (await paid(page))[0]).toBe(990000); await order(-1); expect(Math.abs(await top() - was)).toBeLessThanOrEqual(1);
    await expect.poll(() => srv.state.money.find(m => m.id === id).amount).toBe(990000);
    // 고친 뒤 그 줄 ✕에 있는 동안은 그대로, 줄에서 나오면 자리로 가고 초점은 다음 줄에 남는다
    const next = (await gifts(page))[1];
    await openMoney(page, id); await it.fill('1000'); await it.press('Tab');
    await expect.poll(() => srv.state.money.find(m => m.id === id).amount).toBe(1000); await expect(it).toHaveCount(1); expect((await layer(page).locator('[data-occ-money]').first().getAttribute('data-occ-money'))).toBe(id);
    await page.keyboard.press('Tab'); await expect(layer(page).locator('.occ-read-name', { hasText: next }).first()).toBeFocused();
    await expect.poll(async () => (await paid(page)).at(-1)).toBe(1000); await order(-1);
    // 새로 더하기(위에 붙은 칸, Enter): 자리로 들어가고, 적던 칸은 보던 자리에서 비워져 이어 적는다
    const name = layer(page).locator('#occGiftName'), amt = layer(page).locator('#occGiftAmt');
    await name.scrollIntoViewIfNeeded(); const at = (await name.boundingBox()).y;
    for (const [n, v] of [['가짜새이', '880000'], ['가짜두리', '770000']]) {
      await name.fill(n); await amt.fill(v); await amt.press('Enter');
      await expect(name).toHaveValue(''); await expect(amt).toHaveValue(''); await expect(name).toBeFocused();
      await expect.poll(() => gifts(page)).toContain(n);
      expect(Math.abs((await name.boundingBox()).y - at)).toBeLessThanOrEqual(1.5);
    }
    expect((await gifts(page)).slice(0, 2)).toEqual(['가짜새이', '가짜두리']); await order(-1);
    await expect(layer(page).locator('[data-occ-live="gifts"]')).toContainText('208명');
    // 이름순에서 이름을 고치면 이름 자리로
    await press(page, w, by(page, layer, 'name'));
    const first = await openMoney(page, await layer(page).locator('.occ-read-amt').first().getAttribute('data-v'), 'gname'); await first.fill('힣가짜'); await first.press('Enter');
    await expect.poll(async () => (await gifts(page)).filter(n => /[가-힣]/.test(n[0])).at(-1)).toBe('힣가짜');
    await fits(page); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 사람을 누르면 내 결혼식에 받은 돈이 바로 보이고, 새 경조사에서 그 사람을 고르면 참고로 보인다`, async ({ page }) => {
    const { errors } = await openOccasions(page, { width: w, height: h, ...SEED() });
    await viewTab(page, 'people'); await press(page, w, by(page, home, 'amount'));
    expect((await people(page)).slice(0, 2)).toEqual(['한가람', '서다온']); // 받은 돈 10만·5만, 그 뒤 낸 돈만·없음
    await home(page).locator('[data-occ="person"]').first().click();
    const line = layer(page).locator('.occ-rec', { hasText: '내 결혼식' });
    await expect(line).toBeInViewport({ ratio: 1 }); await expect(line).toContainText('받은 돈'); await expect(line.locator('.occ-read-amt')).toHaveText('100,000원');
    await expect(layer(page).locator('[data-occ-live="sums"]')).toContainText('10만 원'); await fits(page);
    await page.goBack(); await home(page).locator('[data-occ="view"][data-v="up"]').click(); await home(page).locator('[data-occ="add"]').click();
    await expect(layer(page).locator('#occPeople option[value="한가람"]')).toHaveCount(1);
    await layer(page).locator('#occName').fill('한가람');
    const past = layer(page).locator('[data-occ-past]');
    await expect(past).toContainText('지난번 받은 돈 10만 원 · 2025-05 내 결혼식'); await expect(past).toBeInViewport(); await fits(page);
    await layer(page).locator('#occName').fill('모르는 이'); await expect(past).toBeEmpty();
    expect(errors).toEqual([]);
  });
}

test('경조사에서 찾기로 좁힌 목록도 고른 정렬 순서이고, 정렬을 바꾸면 찾은 글자가 새 순서에서도 칠해진다', async ({ page }) => {
  const { errors } = await openOccasions(page, { width: 1280, height: 800, ...MANY() });
  await viewTab(page, 'people'); await by(page, home, 'amount').click(); const order = await people(page), only = l => l.filter(n => n.includes('가람'));
  const find = await screenFind(page); await find.fill('가람');
  const painted = () => page.evaluate(() => [...(CSS.highlights.get('kptu-find') || [])].filter(r => r.startContainer.isConnected && !r.collapsed && r.toString() === '가람').length);
  await expect.poll(painted).toBe(3); expect(await people(page)).toEqual(only(order));
  await by(page, home, 'amount').click(); const back = await people(page); expect([...back].sort()).toEqual([...only(order)].sort()); await expect.poll(painted).toBe(3);
  await expectSortMark(head(page, home), { key: 'amount', dir: 'asc' });
  await find.fill(''); await expect(home(page).locator('[data-occ="person"]')).toHaveCount(210); expect(only(await people(page))).toEqual(back);
  expect(errors).toEqual([]);
});

test('줄이 하나뿐이면 정렬 머리 칸을 두지 않는다', async ({ page }) => {
  await openOccasions(page, { people: [man(1, '한가람')], occasions: [occ(16, { person_id: null, whose: 'mine', on_date: '2025-05-17', memo: '내 결혼식' })], money: [pay(22, U(16), U(1), 'in', 100000)] });
  await openMine(page); await expect(readAmount(page, U(22))).toHaveText('100,000원'); await expect(head(page, layer)).toHaveCount(0);
  await page.keyboard.press('Escape'); await viewTab(page, 'people'); await expect(home(page).locator('[data-occ="person"]')).toHaveCount(1); await expect(head(page, home)).toHaveCount(0);
});
