import { test, expect } from '@playwright/test';
import { openOccasions, SEED, U, man, occ, pay, MANY, giftNames, giftAmounts, openMoney, readAmount } from './helpers/occasion-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';

// 경조사: 사람 210명·받은 돈 206줄에서 찾기·더하기·읽기(이슈 #5215, PR #5233 검증에서 나온 불편 여섯). 가짜 서버·지어낸 이름만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const SIZES = [[1280, 800], [412, 860], [360, 780], [344, 820]];
const home = p => p.locator('#occasionsView .occ-home'), layer = p => p.locator('#occasionLayer'), body = p => layer(p).locator('.occ-layer-body');
const press = (p, w, el) => w === 1280 ? el.click() : el.tap();
const openMine = async p => { await home(p).locator('[data-occ="past"]').click(); await home(p).locator('[data-occ="open"]', { hasText: '내 결혼식' }).or(home(p).locator('[data-occ="open"]', { hasText: '나' })).first().click(); };
const people = p => home(p).locator('[data-occ="person"] .occ-nm').allTextContents();
const viewTab = (p, v) => home(p).locator(`[data-occ="view"][data-v="${v}"]`).click();
const find = p => layer(p).locator('#occFind'), scrollTop = p => body(p).evaluate(el => el.scrollTop);
const ko = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' }), sorted = l => [...l].sort(ko.compare);
const undo = p => p.getByRole('button', { name: '되돌리기', exact: true }).click();
const fits = async p => {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  if (await layer(p).isVisible()) expect(await body(p).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
};
// 다른 것에 가리지 않고 화면 안에 온전히 보인다(하단바·붙은 줄 밑에 숨지 않음).
const seen = el => el.evaluate(e => { const r = e.getBoundingClientRect(), at = y => { const h = document.elementFromPoint(r.left + r.width / 2, y); return !!h && (e.contains(h) || h.contains(e)); }; return r.top >= 0 && r.bottom <= innerHeight && at(r.top + 3) && at(r.bottom - 3); });
// 한글 조합: 자판이 조합 중인 글자를 바꿔 가며 넣는다(글자마다 input). 마지막에 확정.
async function compose(page, steps, done) {
  const cdp = await page.context().newCDPSession(page);
  for (const s of steps) { await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length }); await page.waitForTimeout(30); }
  await cdp.send('Input.insertText', { text: done });
}

for (const [w, h] of SIZES) {
  test(`폭 ${w}: 결혼식 창 안에서 이름으로 찾는다 — 치면 바로 그 이름만, 초성·한글 조합, 정렬 그대로`, async ({ page }) => {
    const seed = MANY(), { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed }), all = sorted(seed.people.slice(0, 206).map(p => p.name));
    await openMine(page);
    await expect(find(page)).toBeInViewport({ ratio: 1 }); expect(await seen(find(page))).toBe(true); await expect(find(page)).toHaveValue('');
    // 내려 보던 중에도 칸은 위에 붙어 있고, 치면 찾은 줄이 바로 보인다
    await body(page).evaluate(el => { el.scrollTop = 2500; }); await expect.poll(() => seen(find(page))).toBe(true);
    await press(page, w, find(page)); await compose(page, ['ㄱ', '가', '갈', '가라', '가람'], '가람');
    await expect(find(page)).toBeFocused(); await expect(find(page)).toHaveValue('가람');
    expect(await giftNames(page)).toEqual(all.filter(n => n.startsWith('가람'))); expect((await giftNames(page)).length).toBe(3);
    expect(await seen(readAmount(page, seed.money.find(m => m.person_id === seed.people.find(p => p.name === '가람').id).id))).toBe(true);
    await expect(layer(page).locator('[data-occ-live="gifts"]')).toContainText('206명'); // 합계는 찾기와 상관없이 전체
    await find(page).fill('ㄴㅅ'); expect(await giftNames(page)).toEqual(sorted(all.filter(n => /^나(새|솔)/.test(n))));
    await layer(page).locator('[data-head-sort="amount"]').click(); { const l = await giftAmounts(page); expect(l).toEqual([...l].sort((a, b) => b - a)); expect(l).toHaveLength(6); }
    await layer(page).locator('[data-head-sort="name"]').click();
    await find(page).fill('없는가짜이름'); await expect(layer(page).locator('[data-occ-rows]')).toHaveText('맞는 사람이 없어요.'); await fits(page);
    // Esc 한 번은 글자만 비우고 창은 그대로
    await find(page).press('Escape'); await expect(find(page)).toHaveValue(''); await expect(layer(page)).toBeVisible(); expect(await giftNames(page)).toEqual(all);
    expect(srv.writes()).toEqual([]); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 받은 돈 줄은 읽는 글자 — 이름은 그 사람으로, 금액을 눌렀을 때만 칸이 되고 뒤로 오면 보던 자리`, async ({ page }) => {
    const seed = MANY(), { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed });
    await openMine(page); await expect(layer(page).locator('.occ-money input')).toHaveCount(0);
    const name = layer(page).locator('.occ-read-name').nth(90), who = await name.textContent();
    await name.scrollIntoViewIfNeeded(); const was = await scrollTop(page); expect(was).toBeGreaterThan(500);
    await press(page, w, name);
    await expect(layer(page).locator('.occ-layer-title')).toHaveText(who);
    expect(await page.evaluate(() => document.activeElement.matches('input,textarea,select'))).toBe(false); // 자판이 뜨지 않는다
    // 맨 위 한 줄에 받은 돈 · 낸 돈
    const sums = body(page).locator('.occ > *').first(); await expect(sums).toHaveText(/^받은 돈 \d+만 원 · 낸 돈 0원$/); expect((await sums.boundingBox()).height).toBeLessThan(28);
    await page.goBack(); await expect(layer(page).locator('.occ-layer-title')).toContainText('나'); expect(Math.abs(await scrollTop(page) - was)).toBeLessThanOrEqual(1);
    // 금액: 한 번 눌러 바로 고친다(전부 골라진 채). 그만두기(Esc)는 저장하지 않고 창도 닫지 않는다
    const ids = await layer(page).locator('.occ-read-amt').evaluateAll(els => els.slice(90, 93).map(e => e.dataset.v)), [a, b] = ids, old = await readAmount(page, a).textContent();
    const y = (await readAmount(page, a).boundingBox()).y; await press(page, w, readAmount(page, a));
    const el = id => layer(page).locator(`[data-occ-edit="amount"][data-id="${id}"]`);
    await expect(el(a)).toBeFocused(); expect(Math.abs((await el(a).boundingBox()).y - y)).toBeLessThanOrEqual(1); expect(await seen(el(a))).toBe(true);
    await page.keyboard.type('123'); await expect(el(a)).toHaveValue('123'); await page.keyboard.press('Escape');
    await expect(readAmount(page, a)).toHaveText(old); await expect(readAmount(page, a)).toBeFocused(); await expect(layer(page)).toBeVisible();
    // 누르기만 하고 다른 줄을 누르면 아무것도 바뀌지 않는다
    await press(page, w, readAmount(page, a)); await press(page, w, readAmount(page, b)); await expect(el(b)).toBeFocused(); await expect(el(a)).toHaveCount(0); expect(srv.writes()).toEqual([]);
    // 고치고 곧바로 다음 줄의 금액을 누르면: 앞 줄은 저장, 누른 줄은 손 밑에서 바로 칸
    await page.keyboard.type('880000'); const c = ids[2], cy = (await readAmount(page, c).boundingBox()).y; await press(page, w, readAmount(page, c));
    await expect(el(c)).toBeFocused(); expect(Math.abs((await el(c).boundingBox()).y - cy)).toBeLessThanOrEqual(1);
    await expect.poll(() => srv.state.money.find(m => m.id === b).amount).toBe(880000); await expect(readAmount(page, b)).toHaveText('880,000원');
    await expect(el(c)).toBeFocused(); await page.keyboard.press('Enter'); await expect(readAmount(page, c)).toBeFocused();
    expect(srv.writes()).toHaveLength(1); await fits(page); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 되돌린 줄·이름 바꾼 줄이 지금 정렬의 맞는 자리로 간다`, async ({ page }) => {
    const seed = MANY(), { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed });
    await openMine(page); const order = await giftNames(page);
    for (const key of ['name', 'amount']) {
      if (key === 'amount') await layer(page).locator('[data-head-sort="amount"]').click();
      const before = await giftNames(page), who = before[50];
      await layer(page).getByRole('button', { name: `삭제: ${who}`, exact: true }).click(); await expect(layer(page).locator('.occ-read-name')).toHaveCount(205);
      // 되돌리는 동안 찾기 칸을 쓰고 있어도 줄은 바로 제자리에
      if (key === 'amount') { await find(page).fill(who.slice(0, 2)); await expect(layer(page).getByRole('button', { name: `삭제: ${who}`, exact: true })).toHaveCount(0); }
      await undo(page); await expect(layer(page).getByRole('button', { name: `삭제: ${who}`, exact: true })).toHaveCount(1);
      if (key === 'amount') { expect(await giftNames(page)).toEqual(before.filter(n => n.startsWith(who.slice(0, 2)))); await find(page).fill(''); }
      expect(await giftNames(page)).toEqual(before);
    }
    await layer(page).locator('[data-head-sort="name"]').click();
    const id = await layer(page).locator('.occ-read-amt').nth(order.indexOf('가람')).getAttribute('data-v');
    const el = await openMoney(page, id, 'gname'); await el.fill('파도가짜'); await el.press('Enter');
    await expect.poll(() => giftNames(page)).toEqual(sorted(order.map(n => n === '가람' ? '파도가짜' : n)));
    await expect.poll(() => srv.state.people.some(p => p.name === '파도가짜')).toBe(true); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 받은 돈 더하기는 열자마자, 206줄을 내려 보던 중에도 스크롤 없이 — 자판이 올라와도 보인다`, async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width: w, height: h, ...MANY() });
    await openMine(page);
    const name = layer(page).locator('#occGiftName'), amt = layer(page).locator('#occGiftAmt'), add = layer(page).locator('[data-occ="gift-add"]');
    expect(await scrollTop(page)).toBe(0); for (const el of [name, amt, add]) expect(await seen(el)).toBe(true);
    await body(page).evaluate(el => { el.scrollTop = 4000; }); const was = await scrollTop(page);
    for (const el of [name, amt, add]) await expect.poll(() => seen(el)).toBe(true);
    await press(page, w, name); expect(await scrollTop(page)).toBe(was);
    if (w < 761) { // 폰 자판: 화면이 300px 낮아진다
      await page.setViewportSize({ width: w, height: h - 300 }); await expect(page.locator('body')).toHaveClass(/kptu-mobile-keyboard/);
      await expect.poll(() => seen(name)).toBe(true); for (const el of [amt, add]) expect(await seen(el)).toBe(true);
      expect(await layer(page).evaluate(el => innerHeight - el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);
    }
    await compose(page, ['ㅎ', '히', '힣', '힣가', '힣가ㅉ'], '힣가짜'); await amt.fill('120000'); await amt.press('Enter');
    await expect(name).toHaveValue(''); await expect(name).toBeFocused(); await expect.poll(() => seen(name)).toBe(true);
    await expect(layer(page).locator('[data-occ-live="gifts"]')).toContainText('207명'); await expect.poll(() => srv.state.money.length).toBe(207);
    // 다른 이름을 찾던 중에 더하면 찾기를 비워 새 줄이 보인다
    await find(page).fill('가람'); await name.fill('파도가짜'); await amt.fill('50000'); await add.click();
    await expect(find(page)).toHaveValue(''); await expect.poll(() => giftNames(page)).toContain('파도가짜'); expect(await giftNames(page)).toEqual(sorted(await giftNames(page)));
    // 자판이 올라온 채 맨 아래 줄의 금액을 눌러도 칸이 가리지 않는다
    if (w < 761) { await page.setViewportSize({ width: w, height: h }); const last = layer(page).locator('.occ-read-amt').last(); await last.scrollIntoViewIfNeeded(); await last.tap(); await page.setViewportSize({ width: w, height: h - 300 }); await expect.poll(() => seen(layer(page).locator('.occ-money [data-occ-edit="amount"]'))).toBe(true); }
    await fits(page); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 새 경조사 — 이름 일부만 쳐도 맞는 사람이 뜨고, 고르면 지난번 받은 돈·낸 돈이 바로 보인다`, async ({ page }) => {
    const seed = MANY(), one = seed.people.find(p => p.name === '가람빛'); seed.occasions.push(occ(17, { person_id: one.id, kind: 'opening', on_date: '2024-03-02' })); seed.money.push(pay(9000, U(17), one.id, 'out', 70000));
    const { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed }), got = seed.money.find(m => m.person_id === one.id && m.dir === 'in').amount / 10000;
    await home(page).locator('[data-occ="add"]').click();
    const name = layer(page).locator('#occName'), picks = layer(page).locator('[data-occ="f-pick"]'), past = layer(page).locator('[data-occ-past]'), y = async () => (await layer(page).locator('#occFPlace').boundingBox()).y;
    const at = await y(); await press(page, w, name); await expect(picks).toHaveCount(0);
    await compose(page, ['ㄱ', '가', '갈', '가라', '가람'], '가람'); await expect(name).toBeFocused(); await expect(name).toHaveValue('가람');
    await expect(picks).toHaveCount(3); await expect(picks.first()).toContainText(/^가람받은 돈 \d+만 원$/); // 똑같은 이름이 맨 위에 받은 돈과 함께
    await expect(picks.nth(1)).toContainText('가람빛'); await expect(picks.nth(1)).toContainText(`받은 돈 ${got}만 원 · 낸 돈 7만 원`);
    for (const i of [0, 1, 2]) expect(await seen(picks.nth(i))).toBe(true);
    await name.fill('ㄱㄹㅂ'); await expect(picks).toHaveCount(1); await fits(page); expect(await y()).toBe(at); // 떠 있어서 아래 칸이 밀리지 않는다
    await press(page, w, picks.first());
    await expect(name).toHaveValue('가람빛'); await expect(picks).toHaveCount(0); await expect(name).not.toBeFocused();
    await expect(past).toContainText(`지난번 받은 돈 ${got}만 원 · 2025-05 내 결혼식`); await expect(past).toContainText('지난번 낸 돈 7만 원 · 2024-03 개업'); expect(await seen(past)).toBe(true);
    // 키보드: ↓로 후보에, Enter로 고르기, Esc는 후보만 닫는다
    await name.fill('나'); await expect(picks).toHaveCount(5); await expect(layer(page).locator('.occ-pick-more')).toHaveText(/^외 \d+명$/);
    await name.press('Escape'); await expect(picks).toHaveCount(0); await expect(layer(page)).toBeVisible(); await expect(name).toBeFocused();
    await name.fill('나람'); await name.press('ArrowDown'); await expect(picks.first()).toBeFocused(); await page.keyboard.press('ArrowUp'); await expect(name).toBeFocused(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await expect(picks.nth(1)).toBeFocused();
    const chosen = seed.people.find(p => p.name === '나람빛'); await page.keyboard.press('Enter'); await expect(name).toHaveValue('나람빛');
    // 다른 칸으로 가면 닫히고, 저장하면 새 사람을 만들지 않고 그 사람에게 붙는다
    await name.fill('나람빛'); await layer(page).locator('#occFPlace').focus(); await expect(picks).toHaveCount(0);
    await layer(page).locator('#occDate').fill('2026-12-01'); await layer(page).locator('[data-occ="save"]').click();
    await expect.poll(() => srv.state.occasions.find(o => o.on_date === '2026-12-01')?.person_id).toBe(chosen.id); expect(srv.state.people).toHaveLength(210); expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 맨 위 찾기 칸으로 사람·경조사 목록이 맞는 줄만 남는다 — 초성·한글 조합, 이름은 AI로 가지 않는다`, async ({ page }) => {
    const asked = []; page.on('request', r => { if (r.url().includes('/functions/v1/ai-assist')) asked.push(r.url()); });
    const seed = MANY(), s = SEED(), { errors } = await openOccasions(page, { width: w, height: h, people: [...seed.people, ...s.people], occasions: [...seed.occasions, ...s.occasions.filter(o => o.id !== U(16))], money: seed.money });
    await viewTab(page, 'people'); await expect(home(page).locator('[data-occ="person"]')).toHaveCount(215);
    const box = await screenFind(page); await box.click(); await compose(page, ['ㄱ', '가', '갈', '가라', '가람'], '가람');
    await expect(box).toBeFocused(); await expect(box).toHaveValue('가람');
    await expect.poll(() => people(page)).toEqual(['가람', '가람빛', '가람이(모임)', '한가람']); await expect(home(page).locator('.occ-n')).toHaveText('4명'); await fits(page);
    await box.fill('ㅅㄷㅇ'); await expect.poll(() => people(page)).toEqual(['서다온']);
    await box.fill('없는가짜이름'); await expect(home(page)).toContainText('맞는 사람이 없어요.');
    // 다가오는 것: 지난 것도 접혀 있지 않고 맞는 줄만
    await box.fill('서다온'); await viewTab(page, 'up'); await expect(home(page).locator('[data-occ="open"]')).toHaveCount(1); await expect(home(page).locator('[data-occ="open"]')).toContainText('서다온');
    await box.fill('윤새벽'); await expect(home(page).locator('[data-occ="open"]')).toHaveCount(1);
    await box.fill('없는가짜이름'); await expect(home(page)).toContainText('맞는 경조사가 없어요.');
    // 합계로 가면 찾기를 비우고, 합계에서 찾으면 사람으로
    await viewTab(page, 'sum'); await expect(home(page).locator('.occ-yr')).toBeVisible();
    const again = await screenFind(page); await expect(again).toHaveValue(''); await again.fill('한가람'); await expect.poll(() => people(page)).toEqual(['한가람']);
    await page.waitForTimeout(1200); expect(asked).toEqual([]); expect(errors).toEqual([]);
  });
}

test('준 사람을 바꾸고 바로 금액까지 고쳐도 둘 다 저장된다(서버가 늦어도)', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await openMine(page); const who = await openMoney(page, U(22), 'gname');
  let go; srv.state.hold = new Promise(r => { go = r; });
  await who.fill('표나루'); await who.press('Tab');
  const amt = layer(page).locator('.occ-money [data-occ-edit="amount"]'); await expect(amt).toBeFocused(); await amt.fill('330000');
  srv.state.hold = null; go();
  await expect.poll(() => srv.state.money.some(m => m.id === U(22))).toBe(false); // 옛 줄이 새 줄로 옮겨졌다
  await expect(amt).toBeFocused(); await expect(amt).toHaveValue('330000'); await amt.press('Enter');
  await expect.poll(() => srv.state.money.filter(m => m.dir === 'in').map(m => m.amount).sort()).toEqual([330000, 50000]);
  await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 38만 원 · 2명'); expect(await giftNames(page)).toEqual(['서다온', '표나루']); expect(errors).toEqual([]);
});

test('사람의 지난 기록이 많아도 받은 돈 더하기가 그 위에 있고, 금액은 눌러야 칸이 된다 · 받은 줄이 적으면 찾기 칸을 두지 않는다', async ({ page }) => {
  const list = Array.from({ length: 30 }, (_, i) => occ(100 + i, { person_id: U(1), kind: 'other', on_date: `20${String(24 - (i % 20)).padStart(2, '0')}-0${1 + i % 9}-10` }));
  const { srv, errors } = await openOccasions(page, { width: 360, height: 780, people: [man(1, '한가람'), man(2, '서다온')], occasions: [...list, occ(16, { person_id: null, whose: 'mine', on_date: '2025-05-17', memo: '내 결혼식' })], money: [...list.map((o, i) => pay(500 + i, o.id, U(1), 'out', 10000)), pay(700, U(16), U(2), 'in', 50000)] });
  await openMine(page); await expect(find(page)).toHaveCount(0); await page.goBack();
  await viewTab(page, 'people'); await home(page).locator('[data-occ="person"]', { hasText: '한가람' }).click();
  await expect(layer(page).locator('.occ-rec')).toHaveCount(30); await expect(layer(page).locator('.occ-rec input')).toHaveCount(0); expect(await seen(layer(page).locator('#occGiftAmt'))).toBe(true);
  await expect(body(page).locator('.occ > *').first()).toHaveText('받은 돈 0원 · 낸 돈 30만 원');
  await layer(page).locator('#occGiftAmt').fill('90000'); await layer(page).locator('[data-occ="gift-add"]').click(); await expect(body(page).locator('.occ > *').first()).toHaveText('받은 돈 9만 원 · 낸 돈 30만 원');
  await expect.poll(() => srv.state.money.length).toBe(32); expect(errors).toEqual([]);
});
