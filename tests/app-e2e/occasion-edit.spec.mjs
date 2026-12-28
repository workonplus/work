import { test, expect } from '@playwright/test';
import { openOccasions, SEED, U, man, occ, pay, openMoney, putMoney, readAmount, giftNames } from './helpers/occasion-server.mjs';

// 경조사 칸에 적은 것은 모두 추가·수정·삭제가 된다(이슈 #5215, 점검표 RC7-24). 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const SIZES = [[1280, 800], [412, 860], [360, 780], [344, 820]];
const home = p => p.locator('#occasionsView .occ-home'), layer = p => p.locator('#occasionLayer');
const row = (p, n) => home(p).locator('[data-occ="open"]', { hasText: n });
const notice = p => p.locator('.kptu-notice, [data-small-notice], .small-notice').first();
const undo = p => p.getByRole('button', { name: '되돌리기', exact: true }).click();
const cell = (p, key, k) => layer(p).locator(`[data-occ-edit="${key}"]${k ? `[data-id="${U(k)}"]` : ''}`);
const put = async (el, v) => { await el.fill(v); await el.blur(); };
const viewTab = (p, v) => home(p).locator(`[data-occ="view"][data-v="${v}"]`).click();
const db = (srv, name, k) => srv.state[name].find(x => x.id === U(k));
const press = async (p, w, el) => w === 1280 ? el.click() : el.tap();
const fits = async p => {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  if (await layer(p).isVisible()) expect(await layer(p).locator('.occ-layer-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
};
const openMine = async p => { await home(p).locator('[data-occ="past"]').click(); await row(p, '나').click(); };
const openPerson = async (p, n) => { await viewTab(p, 'people'); await home(p).locator('[data-occ="person"]', { hasText: n }).click(); };
for (const [w, h] of SIZES) {
  test(`폭 ${w}: 한 건의 모든 칸(종류·누구·날짜·시간·장소·메모·낸 돈)을 고치면 저장되고 다시 열어도 같다`, async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width: w, height: h, ...SEED() });
    await row(page, '강하늘').click();
    await layer(page).locator('[data-occ="kind"][data-v="other"]').click();
    await expect.poll(() => db(srv, 'occasions', 14).kind).toBe('other');
    await put(cell(page, 'name'), '강바다'); // 이 기록 하나뿐인 사람 = 이름을 고침
    await expect.poll(() => db(srv, 'people', 5).name).toBe('강바다');
    await expect(layer(page).locator('.occ-layer-title')).toContainText('강바다');
    await put(cell(page, 'on_date'), '2026-12-05'); await put(cell(page, 'at_time'), '15:30');
    await put(cell(page, 'place'), '가상 새 자리'); await put(cell(page, 'memo'), '가짜 새 메모'); await put(cell(page, 'out'), '30,000');
    await expect.poll(() => { const o = db(srv, 'occasions', 14); return [o.on_date, o.at_time, o.place, o.memo, srv.state.money.find(m => m.occasion_id === U(14))?.amount]; }).toEqual(['2026-12-05', '15:30', '가상 새 자리', '가짜 새 메모', 30000]);
    await fits(page);
    await page.reload(); await expect(row(page, '강바다')).toContainText('3만 원'); // 새로고침해도 보던 한 건이 그대로 열려 있다(기능 점검 12/28)
    for (const [k, v] of [['name', '강바다'], ['on_date', '2026-12-05'], ['at_time', '15:30'], ['place', '가상 새 자리'], ['memo', '가짜 새 메모'], ['out', '30,000']]) await expect(cell(page, k)).toHaveValue(v);
    await expect(layer(page).locator('[data-occ="kind"][aria-pressed="true"]')).toHaveText('기타');
    expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 생일 [해마다]를 ${w === 1280 ? '마우스' : '손가락'}·키보드로 켜고 끄면 저장되고 다시 열어도 같다 · 구글 일정도 옮긴다`, async ({ page }) => {
    const seed = { people: [man(1, '민들레')], occasions: [occ(11, { person_id: U(1), kind: 'birthday', yearly: true, on_date: '2026-09-20', cal_id: 'primary', event_id: 'evb' })], events: { evb: { start: '2027-09-20', allDay: true, location: '' } } };
    const { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed });
    await row(page, '민들레').click();
    const box = layer(page).getByRole('checkbox', { name: '해마다' }), o = () => db(srv, 'occasions', 11).yearly;
    await expect(box).toBeChecked();
    const size = await layer(page).locator('.occ-check').evaluate(el => el.getBoundingClientRect().height); expect(size).toBeGreaterThanOrEqual(w === 1280 ? 24 : 32);
    await press(page, w, layer(page).locator('.occ-check')); // 글자를 눌러도 된다
    await expect(box).not.toBeChecked(); await expect.poll(o).toBe(false);
    await expect.poll(() => srv.state.events.evb.start).toBe('2026-09-20');
    await expect(layer(page).locator('[data-occ-live="when"]')).not.toContainText('해마다');
    await page.reload(); await expect(box).not.toBeChecked(); // 새로고침해도 보던 한 건 그대로
    await box.focus(); await page.keyboard.press('Space');
    await expect(box).toBeChecked(); await expect.poll(o).toBe(true); await expect(box).toBeFocused();
    await expect.poll(() => srv.state.events.evb.start).toBe('2027-09-20');
    await page.keyboard.press('Escape');
    // 새로 적을 때도
    await home(page).locator('[data-occ="add"]').click();
    await layer(page).locator('[data-occ="f-kind"][data-v="birthday"]').click();
    await press(page, w, box); await expect(box).not.toBeChecked();
    await layer(page).locator('#occName').fill('표나루'); await layer(page).locator('#occDate').fill('2026-11-02');
    await expect(box).not.toBeChecked();
    await fits(page);
    await layer(page).locator('[data-occ="save"]').click();
    await expect.poll(() => srv.state.occasions.find(x => x.on_date === '2026-11-02')?.yearly).toBe(false);
    expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 받은 돈을 사람마다 고치고 지우고 되돌린다 — 합계가 맞고 두 번 세지 않는다`, async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width: w, height: h, ...SEED() });
    await openMine(page);
    const head = layer(page).locator('[data-occ-live="gifts"]');
    await expect(head).toHaveText('받은 돈 15만 원 · 2명');
    await putMoney(page, U(22), 'amount', '200000');
    await expect(head).toHaveText('받은 돈 25만 원 · 2명'); await expect.poll(() => db(srv, 'money', 22).amount).toBe(200000);
    expect(db(srv, 'money', 23).amount).toBe(50000);
    // 준 사람 바꾸기: 다른 기록도 있는 사람이면 이 줄만 옮긴다
    await putMoney(page, U(22), 'gname', '표나루');
    await expect(notice(page)).toContainText('받은 돈 준 사람: 한가람 → 표나루'); await expect(head).toHaveText('받은 돈 25만 원 · 2명');
    expect(srv.state.money.filter(m => m.dir === 'in').map(m => m.amount).sort()).toEqual([200000, 50000]);
    await undo(page); await expect.poll(() => srv.state.money.filter(m => m.dir === 'in' && m.person_id === U(1)).map(m => m.amount)).toEqual([200000]);
    await expect(notice(page)).toContainText('되돌렸어요'); // 되돌리기가 끝난 뒤에 이어 간다(서버에 먼저 들어가고 알림은 나중에 뜬다)
    // 이미 적은 사람으로는 바꾸지 않고, 쓴 이름은 남긴다
    await expect(layer(page).locator('.occ-read-name')).toHaveCount(2);
    await putMoney(page, U(23), 'gname', '한가람'); await expect(notice(page)).toContainText('이미 적은 사람이에요');
    await expect(cell(page, 'gname', 23)).toHaveValue('한가람');
    await layer(page).getByRole('button', { name: '취소' }).click(); await expect(layer(page).locator('.occ-read-name')).toHaveText(['서다온', '한가람']);
    // 같은 사람을 또 더하면 그 줄을 고친다(두 줄이 되지 않음)
    await layer(page).locator('#occGiftName').fill('서다온'); await layer(page).locator('#occGiftAmt').fill('70000'); await layer(page).locator('[data-occ="gift-add"]').click();
    await expect(notice(page)).toContainText('서다온 받은 돈 5만 원 → 7만 원'); await expect(head).toHaveText('받은 돈 27만 원 · 2명');
    await layer(page).getByRole('button', { name: '삭제: 서다온' }).click();
    await expect(head).toHaveText('받은 돈 20만 원 · 1명'); await expect(notice(page)).toContainText('서다온 받은 돈 삭제'); await undo(page); await expect(head).toHaveText('받은 돈 27만 원 · 2명');
    await fits(page);
    await page.keyboard.press('Escape'); await viewTab(page, 'sum'); await home(page).locator('[data-occ="year"][data-v="-1"]').click();
    await expect(home(page).locator('.occ-sumt')).toContainText('27만 원');
    // 사람 칸에서도 고친다
    await openPerson(page, '한가람');
    await layer(page).getByRole('button', { name: '수정: 받은 돈: 2025-05 내 결혼식' }).click();
    await put(layer(page).getByLabel('받은 돈: 2025-05 내 결혼식', { exact: true }), '150,000');
    await expect(layer(page).locator('[data-occ-live="sums"]')).toContainText('15만 원');
    await expect.poll(() => srv.state.money.find(m => m.dir === 'in' && m.person_id === U(1)).amount).toBe(150000);
    await fits(page);
    expect(errors).toEqual([]);
  });

  test(`폭 ${w}: 사람 삭제 — 이어진 기록은 지우지 않고 함께 가려졌다가 [되돌리기]·휴지통 되살리기로 돌아온다`, async ({ page }) => {
    const seed = SEED(), { srv, errors } = await openOccasions(page, { width: w, height: h, ...seed, events: { ev12: { start: '2026-10-09T03:30:00.000Z', allDay: false, location: '가상웨딩홀 2층 가람홀' } } });
    await openPerson(page, '한가람');
    await layer(page).locator('[data-occ="delete"]').click();
    await expect(layer(page)).toBeHidden();
    await expect(notice(page)).toContainText('한가람 삭제 · 경조사 2건·받은 돈 1건도 함께 · 구글 일정도 삭제');
    await expect(home(page).locator('[data-occ="person"]', { hasText: '한가람' })).toHaveCount(0);
    expect(srv.writes().some(c => c.method === 'DELETE')).toBe(false);
    expect([12, 17].map(k => db(srv, 'occasions', k).deleted_at)).toEqual([null, null]); expect(srv.state.money).toHaveLength(4);
    await undo(page);
    await expect(home(page).locator('[data-occ="person"]', { hasText: '한가람' })).toContainText('받은 돈 10만 원');
    await expect.poll(() => Object.keys(srv.state.events)).toHaveLength(1); await expect.poll(() => db(srv, 'occasions', 12).event_id).toBe(Object.keys(srv.state.events)[0]);
    // 알림이 사라진 뒤에는 휴지통에서
    await openPerson(page, '한가람'); await layer(page).locator('[data-occ="delete"]').click(); await expect(layer(page)).toBeHidden();
    await expect.poll(() => Object.keys(srv.state.events)).toHaveLength(0); // 일정은 지우고 번호는 남겨 둔다(되살릴 때 다시 만든다)
    await page.reload(); await expect(home(page).locator('[data-occ="view"][aria-pressed="true"]')).toHaveText('사람'); // 보던 보기 그대로
    await home(page).locator('[data-occ="view"][data-v="up"]').click(); await expect(row(page, '한가람')).toHaveCount(0);
    await home(page).locator('[data-occ="trash"]').click();
    const line = home(page).locator('.tr-row'); await expect(line).toContainText('한가람 · 경조사 2건·받은 돈 1건');
    await fits(page);
    await line.getByRole('button', { name: /되살리기/ }).click();
    await expect(row(page, '한가람')).toHaveCount(1); await expect(home(page).locator('[data-occ="trash"]')).toHaveCount(0);
    await expect.poll(() => Object.keys(srv.state.events)).toHaveLength(1);
    await openMine(page); await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 15만 원 · 2명');
    expect(errors).toEqual([]);
  });
}

for (const how of ['뒤로가기', 'Esc', '다른 화면']) test(`고친 뒤 칸에서 나오지 않고 ${how}로 떠나도 저장된다`, async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await row(page, '강하늘').click();
  await cell(page, 'place').fill('떠나며 고친 곳');
  if (how === '뒤로가기') await page.goBack(); else if (how === 'Esc') await page.keyboard.press('Escape'); else await page.evaluate(() => window.KPTURouter.go('habits'));
  await expect.poll(() => db(srv, 'occasions', 14).place).toBe('떠나며 고친 곳');
  await expect(layer(page)).toBeHidden();
  expect(srv.writes()).toHaveLength(1); expect(errors).toEqual([]);
});

// 이슈 #5215: 금액 칸(96px)에서 123,456,789의 끝이 '원'에 가렸다. 칸이 받는 가장 긴 금액(13글자)까지 다 보인다.
for (const [w, h] of [[1280, 800], [412, 860], [344, 820]]) {
  test(`폭 ${w}: 큰 금액도 '원'에 가리지 않는다 — 낸 돈 칸과 받은 돈 줄`, async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width: w, height: h, ...SEED() });
    const clear = async el => {
      const v = await el.evaluate(e => { const s = getComputedStyle(e), c = document.createElement('canvas').getContext('2d'); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const r = e.getBoundingClientRect(), won = e.nextElementSibling.getBoundingClientRect(); return { cut: e.scrollWidth - e.clientWidth, room: Math.min(r.right, won.left) - r.left - c.measureText(e.value).width, won: e.nextElementSibling.textContent }; });
      expect(v.won).toBe('원'); expect(v.cut).toBeLessThanOrEqual(0); expect(v.room).toBeGreaterThanOrEqual(0);
    };
    await row(page, '강하늘').click();
    await cell(page, 'out').fill('1,234,567,890'); await clear(cell(page, 'out')); await fits(page);
    await put(cell(page, 'out'), '123,456,789');
    await expect.poll(() => srv.state.money.find(m => m.occasion_id === U(14))?.amount).toBe(123456789);
    await clear(cell(page, 'out')); await fits(page);
    await page.goBack(); await openMine(page);
    const amt = await openMoney(page, U(22)); await amt.fill('1,234,567,890'); await clear(amt); await fits(page);
    await put(amt, '123456789'); await expect(readAmount(page, U(22))).toContainText('123,456,789'); await fits(page);
    expect(errors).toEqual([]);
  });
}

test('일정을 읽는 사이 고친 장소를 옛 일정으로 덮지 않는다 · 일정을 못 옮겼으면 다시 열 때 옛 일정에 맞추지 않고 다시 옮긴다', async ({ page }) => {
  const { srv } = await openOccasions(page, { ...SEED(), events: { ev12: { start: '2026-10-09T03:30:00.000Z', allDay: false, location: '가상웨딩홀 2층 가람홀' } } });
  let go; const gate = new Promise(r => { go = r; });
  await page.route(u => u.pathname === '/functions/v1/google-calendar' && u.searchParams.get('action') === 'event', async r => { await gate; await r.fallback(); }, { times: 1 });
  await row(page, '한가람').click();
  const old = page.waitForResponse(r => r.url().includes('action=event'));
  srv.state.fail.add('CAL update-event');
  await put(cell(page, 'place'), '가상 새 홀');
  await expect(notice(page)).toContainText('구글 일정은 옮기지 못했어요');
  go(); await old; await expect(layer(page).locator('[data-occ-link]')).toHaveAttribute('href', /calendar\.example/);
  expect(db(srv, 'occasions', 12).place).toBe('가상 새 홀');
  await page.goBack(); await row(page, '한가람').click();
  await expect.poll(() => srv.state.events.ev12.location).toBe('가상 새 홀');
  await expect(cell(page, 'place')).toHaveValue('가상 새 홀'); expect(db(srv, 'occasions', 12).place).toBe('가상 새 홀');
});

test('음력 생일: 음력 월·일을 고치고, [해마다]를 끄면 다음 날짜 한 번만, 양력으로 바꾸고, 종류를 바꿔도 날짜가 남는다', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await row(page, '민들레').click();
  await put(cell(page, 'ld'), '16');
  await expect.poll(() => db(srv, 'occasions', 13).lunar_day).toBe(16);
  await expect(layer(page).locator('[data-occ-live="when"]')).toContainText('2026. 10. 26. (월) · 음력 9월 16일');
  await put(cell(page, 'lm'), '13'); await expect(notice(page)).toContainText('음력 월·일을 확인해 주세요'); await layer(page).getByRole('button', { name: '취소' }).click();
  const box = layer(page).getByRole('checkbox', { name: '해마다' });
  await box.uncheck(); await expect.poll(() => { const o = db(srv, 'occasions', 13); return [o.yearly, o.on_date, o.lunar_month]; }).toEqual([false, '2026-10-26', 9]);
  await expect(layer(page).locator('[data-occ-live="when"]')).toHaveText('2026. 10. 26. (월) · 음력 9월 16일 · 20일 뒤');
  await box.check(); await expect.poll(() => db(srv, 'occasions', 13).yearly).toBe(true);
  await layer(page).locator('[data-occ="cal"][data-v="solar"]').click(); await expect(cell(page, 'on_date')).toHaveValue('2026-10-26');
  await layer(page).locator('[data-occ="cal"][data-v="lunar"]').click(); await expect(cell(page, 'ld')).toHaveValue('16');
  await layer(page).locator('[data-occ="kind"][data-v="other"]').click();
  await expect.poll(() => { const o = db(srv, 'occasions', 13); return [o.kind, o.yearly, o.lunar_month, o.on_date]; }).toEqual(['other', false, null, '2026-10-26']);
  expect(errors).toEqual([]);
});

test('누구 바꾸기: 다른 기록도 있는 사람이면 이 경조사만 옮기고(낸 돈·일정도 함께), 되돌리면 제자리 · 내 경조사로 바꾸기', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await home(page).locator('[data-occ="past"]').click(); await row(page, '서다온').click();
  await put(cell(page, 'name'), '윤새벽');
  await expect(notice(page)).toContainText('이 경조사만 바꿈: 서다온 → 윤새벽');
  const live = () => srv.state.occasions.filter(o => !o.deleted_at && o.on_date === '2026-06-13').map(o => o.person_id), paid = () => srv.state.money.filter(m => m.amount === 100000 && m.dir === 'out').map(m => m.person_id);
  expect(live()).toEqual([U(3)]); expect(paid()).toEqual([U(3)]); expect(db(srv, 'people', 2).name).toBe('서다온');
  // 옮긴 뒤 이어서 고친 것도 새 줄에 저장
  await put(cell(page, 'memo'), '옮긴 뒤 메모'); await expect.poll(() => srv.state.occasions.find(o => o.on_date === '2026-06-13').memo).toBe('옮긴 뒤 메모');
  await layer(page).locator('[data-occ="mine"]').click(); await expect(notice(page)).toContainText('낸 돈을 먼저 비워 주세요');
  await put(cell(page, 'out'), ''); await expect(notice(page)).toContainText('윤새벽 낸 돈 삭제');
  await layer(page).locator('[data-occ="mine"]').click(); await expect(layer(page).locator('.occ-layer-title')).toContainText('나');
  await expect.poll(() => srv.state.occasions.filter(o => o.on_date === '2026-06-13').map(o => o.whose)).toEqual(['mine']);
  await undo(page); await expect.poll(live).toEqual([U(3)]);
  // 옮기다 실패하면 그대로 두고 쓴 이름은 남긴다
  srv.state.fail.add('PATCH occasions');
  await put(cell(page, 'name'), '강하늘'); await expect(layer(page).locator('.occ-keep')).toContainText('저장 안 됨');
  expect(live()).toEqual([U(3)]); await expect(cell(page, 'name')).toHaveValue('강하늘');
  expect(errors).toEqual([]);
});

test('사람: 추가·이름 수정(모든 기록에)·관계, 꾹 누르기 대신 우클릭 [삭제], 사람 칸에서 받은 돈 더하기', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { width: 1280, height: 800, ...SEED() });
  await viewTab(page, 'people'); await home(page).locator('[data-occ="add-person"]').click();
  await layer(page).locator('#occNName').fill('표나루'); await layer(page).locator('#occNRel').fill('가짜 이웃'); await layer(page).locator('[data-occ="save"]').click();
  await expect(home(page).locator('[data-occ="person"]', { hasText: '표나루' })).toContainText('가짜 이웃');
  await openPerson(page, '표나루');
  await layer(page).locator('#occGiftAmt').fill('30000'); await layer(page).locator('[data-occ="gift-add"]').click();
  await expect(layer(page).locator('[data-occ-live="sums"]')).toContainText('3만 원'); await expect(layer(page).locator('#occGiftAmt')).toHaveCount(0);
  await put(cell(page, 'pname'), '서다온'); await expect(notice(page)).toContainText('같은 이름이 이미 있어요'); await expect(cell(page, 'pname')).toHaveValue('서다온');
  await put(cell(page, 'pname'), '표가람'); await expect.poll(() => srv.state.people.map(p => p.name)).toContain('표가람');
  await layer(page).locator('.occ-close').click();
  await home(page).locator('[data-occ="person"]', { hasText: '윤새벽' }).click({ button: 'right' });
  await page.locator('#rowMenu [data-row-item="delete"]').click();
  await expect(notice(page)).toContainText('윤새벽 삭제 · 경조사 1건도 함께'); expect(db(srv, 'people', 3).deleted_at).toBeTruthy();
  expect(errors).toEqual([]);
});

test('휴지통: 경조사 되살리기·영구 삭제, 사람 영구 삭제는 묻고 이어진 것까지 · 다른 사람 것은 그대로', async ({ page }) => {
  const seed = SEED(); seed.occasions.push(occ(18, { person_id: U(4), kind: 'other', on_date: '2026-10-20', deleted_at: '2026-10-01T00:00:00Z' })); seed.people.push(man(6, '지운이')); seed.people[5].deleted_at = '2026-10-02T00:00:00Z';
  seed.occasions.push(occ(19, { person_id: U(6), on_date: '2026-10-21' })); seed.money.push(pay(25, U(16), U(6), 'in', 40000), pay(26, U(19), U(6), 'out', 10000));
  const { srv, errors } = await openOccasions(page, seed);
  await expect(home(page).locator('[data-occ="trash"]')).toContainText('휴지통 2'); await expect(row(page, '지운이')).toHaveCount(0);
  await home(page).locator('[data-occ="trash"]').click();
  await home(page).getByRole('button', { name: '되살리기: 민들레 기타' }).click(); await expect(row(page, '민들레')).toHaveCount(2);
  await home(page).getByRole('button', { name: /영구 삭제: 지운이/ }).click(); await expect(page.locator('.kptu-ask')).toContainText('되돌릴 수 없어요');
  await page.locator('.kptu-ask').getByRole('button', { name: '영구 삭제' }).click();
  await expect(home(page).locator('[data-occ="trash"]')).toHaveCount(0);
  expect(srv.state.people.some(p => p.id === U(6))).toBe(false); expect(srv.state.occasions.some(o => o.person_id === U(6))).toBe(false); expect(srv.state.money).toHaveLength(4);
  expect(errors).toEqual([]);
});

test('받은 돈 더하기가 실패하면 적은 이름·금액이 칸에 남고, 닫았다 열어도 남는다', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await openMine(page);
  await layer(page).locator('#occGiftName').fill('한가람'); await layer(page).locator('#occGiftName').fill('민들레'); await layer(page).locator('#occGiftAmt').fill('60000');
  srv.state.fail.add('POST money'); await layer(page).locator('[data-occ="gift-add"]').click(); await expect(notice(page)).toContainText('저장하지 못했어요');
  await expect(layer(page).locator('#occGiftName')).toHaveValue('민들레'); await expect(layer(page).locator('#occGiftAmt')).toHaveValue('60000');
  await page.goBack(); await row(page, '나').click(); await expect(layer(page).locator('#occGiftAmt')).toHaveValue('60000');
  await layer(page).locator('[data-occ="gift-add"]').click(); await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 21만 원 · 3명');
  await expect(layer(page).locator('#occGiftName')).toHaveValue(''); expect(errors).toEqual([]);
});

for (const w of [1280, 412]) test(`폭 ${w}: 칸을 고친 뒤 바로 누른 단추도 첫 누름에 듣고, 저절로 다시 그려져도 쓰던 글이 흐트러지지 않는다`, async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { width: w, height: 860, ...SEED() });
  await openMine(page);
  await (await openMoney(page, U(22))).fill('120000');
  await press(page, w, layer(page).getByRole('button', { name: '삭제: 서다온' }));
  await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 12만 원 · 1명');
  await expect.poll(() => srv.state.money.filter(m => m.dir === 'in').map(m => m.amount)).toEqual([120000]);
  await cell(page, 'memo').fill('쓰던 가짜 글'); await cell(page, 'memo').press('ArrowLeft');
  await page.getByRole('button', { name: '되돌리기', exact: true }).dispatchEvent('click'); // 다른 일이 뒤에서 끝남
  await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 17만 원 · 2명');
  await expect(cell(page, 'memo')).toBeFocused(); await page.keyboard.type('X'); await expect(cell(page, 'memo')).toHaveValue('쓰던 가짜 X글');
  await cell(page, 'memo').blur(); await expect.poll(() => giftNames(page)).toEqual(['서다온', '한가람']); await expect(readAmount(page, U(23))).toHaveText('50,000원');
  await expect.poll(() => db(srv, 'occasions', 16).memo).toBe('쓰던 가짜 X글');
  expect(errors).toEqual([]);
});

test('음력 계산을 못 하는 기기: [해마다]를 끈 뒤 음력으로 바꾸면 까닭을 보이고 저장을 막는다 · [해마다]를 켜면 저장된다', async ({ page }) => {
  await page.addInitScript(() => { const Real = Intl.DateTimeFormat; Intl.DateTimeFormat = new Proxy(Real, { construct: (t, [l, o]) => new t(typeof l === 'string' ? l.replace('-u-ca-dangi', '') : l, o) }); });
  const { srv, errors } = await openOccasions(page, { width: 344, height: 820, people: [man(1, '민들레')], occasions: [occ(11, { person_id: U(1), kind: 'birthday', yearly: false, lunar_month: 9, lunar_day: 15, on_date: '2026-10-25' })] });
  await home(page).locator('[data-occ="add"]').click();
  await layer(page).locator('[data-occ="f-kind"][data-v="birthday"]').click();
  await layer(page).locator('#occName').fill('민들레'); await layer(page).locator('#occDate').fill('2026-11-02');
  const box = layer(page).getByRole('checkbox', { name: '해마다' }), save = layer(page).locator('[data-occ="save"]');
  await box.uncheck(); await layer(page).locator('[data-occ="f-cal"][data-v="lunar"]').click();
  await layer(page).locator('#occLm').fill('9'); await layer(page).locator('#occLd').fill('15');
  await expect(layer(page).locator('[data-occ-lunar]')).toHaveText('이 기기는 음력을 해마다만 저장해요'); await expect(save).toBeDisabled(); await fits(page);
  await box.check(); await expect(layer(page).locator('[data-occ-lunar]')).toHaveText('이 기기는 음력 계산을 못 해요'); await expect(save).toBeEnabled();
  await save.click(); await expect.poll(() => srv.state.occasions.find(o => o.yearly)?.lunar_day).toBe(15);
  // 이미 한 번만으로 적어 둔 것: 월·일을 고치면 날짜가 어긋나므로 까닭을 알리고, [해마다]는 켤 수 있다
  await row(page, '10/25').click(); await put(cell(page, 'ld'), '16');
  await expect(notice(page)).toContainText('이 기기는 음력 계산을 못 해요'); expect(db(srv, 'occasions', 11).lunar_day).toBe(15);
  await layer(page).getByRole('button', { name: '취소' }).click(); await box.check(); await expect.poll(() => db(srv, 'occasions', 11).yearly).toBe(true);
  expect(errors).toEqual([]);
});
