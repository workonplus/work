// 사진 격자 끌어 고르기(이슈 5620번, standard-interactions.md S14): '맞는지 확인' 얼굴 격자에서 꾹 눌러 끌면 지나간 칸이 한꺼번에 바뀐다.
// 얼굴 그림은 화면 가까운 칸만 몇 장씩 받고, 지운 사진의 얼굴은 빼고 보인다. 사람·얼굴은 가짜, 서버는 지어낸 답만.
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {scrollStill} from './helpers/scroll-still.mjs';
import {peopleServer, routePeople, A, B} from './helpers/photo-people-server.mjs';

const root = page => page.locator('#photosRoot'), sec = page => root(page).locator('.photos-ask'), cells = page => sec(page).first().locator('[data-pp-face]');
const out = page => cells(page).evaluateAll(l => l.flatMap((e, i) => (e.getAttribute('aria-pressed') === 'true' ? [i] : [])));
const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i);
async function asks(page, width, s, {thumb = null} = {}) {
  const {state} = await phonePhotosFixture(page, {app: true, before: () => routePeople(page, s)});
  if (thumb) await page.route('**/__phone/**/thumb/**', thumb);
  await openPhotos(page, width); await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('people');
  await root(page).locator('[data-pp-asks]').click(); await expect(sec(page)).toHaveCount(2); return state;
}
const settled = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const mid = async (page, i) => { const b = await cells(page).nth(i).boundingBox(); return {x: b.x + b.width / 2, y: b.y + b.height / 2}; };
// 한 손가락: 내리기·가기·떼기(브라우저 입력 단계 — 굴리기·꾹 누르기 판정까지 진짜).
async function finger(page) {
  const cdp = await page.context().newCDPSession(page), send = (type, p) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: p ? [{x: p.x, y: p.y, id: 1}] : []}); let at;
  return {down: async p => { at = p; await send('touchStart', p); }, up: () => send('touchEnd'),
    to: async p => { for (let i = 1; i <= 6; i++) await send('touchMove', {x: at.x + (p.x - at.x) * i / 6, y: at.y + (p.y - at.y) * i / 6}); at = p; }};
}

for (const [name, width] of [['폰 412', 412], ['펼친 폴드 690', 690], ['펼친 폴드 884', 884]]) test.describe(`손가락 ${name}`, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('꾹 눌러 끌면 지나간 칸이 모두 바뀌고, 되돌아오면 원래대로, 첫 칸이 빠진 칸이면 되돌리기', async ({page}) => {
    const s = peopleServer({asksA: 40}), state = await asks(page, width, s), f = await finger(page), save = sec(page).first().locator('[data-pp-judge]');
    await f.down(await mid(page, 1)); await expect.poll(() => out(page)).toEqual([1]); // 꾹 누른 칸부터 바뀐다
    await f.to(await mid(page, 14)); await expect.poll(() => out(page)).toEqual(range(1, 14)); await expect(save).toHaveText('26장 맞아요 · 14장 아니에요');
    await f.to(await mid(page, 5)); await expect.poll(() => out(page)).toEqual(range(1, 5)); await f.up();
    expect(await out(page)).toEqual(range(1, 5)); // 손을 뗀 뒤 따라오는 누르기가 한 칸을 더 바꾸지 않는다
    await f.down(await mid(page, 3)); await expect.poll(() => out(page)).toEqual([1, 2, 4, 5]); await f.to(await mid(page, 9)); await expect.poll(() => out(page)).toEqual([1, 2]); await f.up();
    await cells(page).nth(7).tap(); expect(await out(page)).toEqual([1, 2, 7]); await cells(page).nth(7).tap(); expect(await out(page)).toEqual([1, 2]);
    const want = await cells(page).evaluateAll(l => [l[1], l[2]].map(e => e.dataset.ppFace)); await save.tap(); await expect(sec(page)).toHaveCount(1);
    await expect.poll(() => s.nots.map(n => n.face_id).sort()).toEqual([...want].sort()); await expect.poll(() => s.faces.filter(x => x.state === 'me' && x.person_id === A).length).toBe(38);
    expect(s.calls.filter(c => /nots|PATCH/.test(c))).toHaveLength(4); // 칸 수와 상관없이 한 번에 저장
    expect(state.errors).toEqual([]);
  });
  test('꾹 누르지 않고 위아래로 밀면 굴리기만 한다', async ({page}) => {
    await asks(page, width, peopleServer({asksA: 150})); const f = await finger(page), y = () => page.evaluate(() => scrollY), from = await mid(page, 13);
    await f.down(from); await f.to({x: from.x, y: from.y - 120}); await expect.poll(y).toBeGreaterThan(60);
    await f.up(); await scrollStill(page); expect(await out(page)).toEqual([]);
  });
  test('꾹 눌러 아래 끝에 대면 저절로 굴러 이어 바뀐다', async ({page}) => {
    await asks(page, width, peopleServer({asksA: 150})); const f = await finger(page), y = () => page.evaluate(() => scrollY);
    await f.down(await mid(page, 2)); await expect.poll(() => out(page)).toEqual([2]); await f.to({x: width / 2, y: 850});
    await expect.poll(async () => (await out(page)).length).toBeGreaterThan(40); await expect.poll(y).toBeGreaterThan(200); // 손가락은 막대 위에 가만히 있어도 굴러가며 지나간 칸이 바뀐다
    await f.to({x: width / 2, y: 430}); const got = await out(page); await f.up();
    expect(got.length).toBeGreaterThan(20); expect(got).toEqual(range(2, got.at(-1)));
  });
  test('꾹 누른 사이 격자가 다시 그려져 포인터 붙잡기가 풀려도 끝에 대면 굴러가고, 떼면 끝난다', async ({page}) => {
    await asks(page, width, peopleServer({asksA: 150})); const f = await finger(page), y = () => page.evaluate(() => scrollY);
    await f.down(await mid(page, 2)); await expect.poll(() => out(page)).toEqual([2]); await f.to(await mid(page, 9)); await expect.poll(() => out(page)).toEqual(range(2, 9));
    await sec(page).first().evaluate(e => { const h = e.parentElement; h.replaceChildren(...h.children); });
    await f.to({x: width / 2, y: 850}); await expect.poll(y).toBeGreaterThan(200); await f.up(); await scrollStill(page);
    const got = await out(page); expect(got).toEqual(range(2, got.at(-1))); await cells(page).nth(4).evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'})); await cells(page).nth(4).tap(); expect(await out(page)).toEqual(got.filter(i => i !== 4));
  });
});

test.describe('마우스 PC 1280', () => {
  test.use({userAgent: ANDROID, viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('마우스로 끌기와 Shift+누르기로 여러 칸, 그냥 누르기는 한 칸', async ({page}) => {
    const state = await asks(page, 1280, peopleServer({asksA: 40})), at = async i => { const p = await mid(page, i); return [p.x, p.y]; };
    await page.mouse.move(...await at(2)); await page.mouse.down(); await page.mouse.move(...await at(8), {steps: 6}); await expect.poll(() => out(page)).toEqual(range(2, 8));
    await page.mouse.move(...await at(4), {steps: 4}); await expect.poll(() => out(page)).toEqual(range(2, 4)); await page.mouse.up(); expect(await out(page)).toEqual(range(2, 4));
    await cells(page).nth(10).click(); await cells(page).nth(13).click({modifiers: ['Shift']}); expect(await out(page)).toEqual([2, 3, 4, 10, 11, 12, 13]);
    await cells(page).nth(3).click(); await cells(page).nth(11).click({modifiers: ['Shift']}); expect(await out(page)).toEqual([2, 12, 13]); // 앞에 누른 칸이 되돌리기면 되돌리기로
    expect(state.errors).toEqual([]);
  });
});

test.describe('브라우저가 포인터를 거둠', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('꾹 누른 뒤 포인터만 취소돼도 손가락을 따라 이어 바뀌고, 떼면 끝난다', async ({page}) => {
    await page.addInitScript(() => addEventListener('pointerdown', e => { window.lastPointer = e.pointerId; }, true));
    await asks(page, 412, peopleServer({asksA: 40})); const f = await finger(page);
    await f.down(await mid(page, 1)); await expect.poll(() => out(page)).toEqual([1]);
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointercancel', {pointerId: window.lastPointer, pointerType: 'touch', bubbles: true})));
    await f.to(await mid(page, 10)); await expect.poll(() => out(page)).toEqual(range(1, 10)); await f.up();
    await cells(page).nth(12).tap(); expect(await out(page)).toEqual([...range(1, 10), 12]);
  });
});

test.describe('격자 밖', () => {
  test.use({userAgent: ANDROID, viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('마우스를 격자 밖에서 떼면 끝 — 그 뒤 누르지 않은 마우스는 칸을 바꾸지 않는다', async ({page}) => {
    await asks(page, 1280, peopleServer({asksA: 40})); const b = await cells(page).first().boundingBox(), p = await mid(page, 5);
    await page.mouse.move(b.x + 4, b.y + 30); await page.mouse.down(); await page.mouse.move(b.x - 5, b.y + 30, {steps: 3}); await page.mouse.up();
    await page.mouse.move(p.x, p.y, {steps: 8}); await settled(page); expect(await out(page)).toEqual([]);
    await page.mouse.move(b.x + 4, b.y + 30); await page.mouse.down(); await page.mouse.move(p.x, p.y, {steps: 4}); await page.mouse.move(b.x - 8, b.y + 30, {steps: 4}); await page.mouse.up();
    const got = await out(page); await page.mouse.move(p.x, p.y, {steps: 8}); await settled(page); expect(await out(page)).toEqual(got);
  });
});

test.describe('얼굴 그림', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('수백 칸이어도 보이는 칸부터 몇 장씩만 받고, 건너뛴 칸은 기다리지 않는다', async ({page}) => {
    const seen = []; let now = 0, most = 0;
    await asks(page, 412, peopleServer({asksA: 200}), {thumb: async r => { seen.push(new URL(r.request().url()).pathname.split('/').pop()); most = Math.max(most, ++now); await new Promise(ok => setTimeout(ok, 120)); now--; await r.fallback(); }});
    await expect.poll(() => seen.length).toBeGreaterThan(4); const before = seen.length;
    await cells(page).nth(196).evaluate(e => e.scrollIntoView({block: 'end', behavior: 'instant'}));
    await expect(cells(page).nth(196).locator('.photos-face')).toHaveAttribute('data-img-state', 'shown');
    expect(most).toBeLessThanOrEqual(8); // 받는 4장 + 굴려 내려가며 방금 거둔 4장(서버 쪽에는 잠깐 남는다)
    expect(seen.length).toBeLessThan(120); expect(before).toBeLessThan(60);
  });
  for (const stuck of [4, 8]) test(`답이 없는 그림 ${stuck}장이 다른 칸을 막지 않고, 굴려 내려간 칸도 찬다`, async ({page}) => {
    const s = peopleServer({asksA: 80}), dead = s.faces.filter(f => f.cand_person_id === A).slice(0, stuck).map(f => f.item_key.slice(3));
    await asks(page, 412, s, {thumb: r => (dead.includes(new URL(r.request().url()).pathname.split('/').pop()) ? undefined : r.fallback())});
    const filled = (a, b) => cells(page).evaluateAll((l, [a, b]) => l.slice(a, b).filter(e => e.querySelector('.photos-face').dataset.imgState === 'shown').length, [a, b]);
    await expect.poll(() => filled(stuck, 20), {timeout: 8000}).toBe(20 - stuck); expect(await filled(0, stuck)).toBe(0);
    await cells(page).nth(60).evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'})); await expect.poll(() => filled(55, 65)).toBe(10);
  });
  test('지운 사진의 얼굴은 ↻로 남지 않고 빠지며, 목록의 확인할 수도 같이 준다', async ({page}) => {
    const s = peopleServer({asksA: 12}), mine = s.faces.filter(f => f.cand_person_id === A); for (const f of mine.slice(0, 5)) s.gone.add(f.item_key.slice(3));
    const state = await asks(page, 412, s, {thumb: r => (s.gone.has(new URL(r.request().url()).pathname.split('/').pop()) ? r.fulfill({status: 404, json: {error: 'not_found'}}) : r.fallback())});
    await expect(cells(page)).toHaveCount(7); await expect(root(page)).toContainText('이 폰에 없는 사진 5장은 빼고 보여요.');
    await expect(cells(page).locator('.photos-face[data-img-state="shown"]')).toHaveCount(7); await expect(root(page).locator('[data-img-retry]')).toHaveCount(0);
    await page.goBack(); await expect(root(page).locator('[data-pp-asks]')).toContainText('9'); expect(state.errors).toEqual([]);
  });
  test('한 사람을 저장해도 남은 사람의 얼굴 그림을 다시 받지 않는다', async ({page}) => {
    const s = peopleServer(), got = []; await asks(page, 412, s, {thumb: r => { got.push(new URL(r.request().url()).pathname.split('/').pop()); return r.fallback(); }});
    await expect(sec(page).nth(1).locator('.photos-face[data-img-state="shown"]')).toHaveCount(3); const keys = s.faces.filter(f => f.cand_person_id === B).map(f => f.item_key.slice(3)), n = () => got.filter(k => keys.includes(k)).length, before = n();
    await sec(page).first().locator('[data-pp-judge]').tap(); await expect(sec(page)).toHaveCount(1); await expect(sec(page).locator('.photos-face[data-img-state="shown"]')).toHaveCount(3);
    await page.getByRole('button', {name: '되돌리기', exact: true}).tap(); await expect(sec(page)).toHaveCount(2); expect(n()).toBe(before);
  });
});
