import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// 창(.modal)·겹을 닫으면 자기 기록 칸을 지우려 뒤로가기를 부른다. 그것이 오기 전의 화면 이동은 되돌려지지 않고(app-router.js lateSteps),
// 뒤로가기가 닿은 아래 칸에 같은 창 이름이 남아 있어도 '아직 오는 중'으로 멈추지 않는다(mobile-modal-history.js arrived).
test.use({hasTouch: true});
const at = page => page.evaluate(() => ({view: window.KPTURouter.current, url: new URLSearchParams(location.search).get('view') || 'home', index: window.navigation.currentEntry.index}));
const settled = page => page.evaluate(() => new Promise(done => setTimeout(done, 300)));
async function boot(page, {delay = 0} = {}) {
  await page.setViewportSize({width: 412, height: 860});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await page.evaluate(async delay => {
    for (const view of ['files', 'basket', 'calendar']) await window.KPTUViewLoader.load(view);
    // 지어낸 창: 앱의 다른 창과 똑같이 .modal이라 공용 기록(mobile-modal-history.js)이 붙는다.
    const tick = () => new Promise(done => setTimeout(done, 0));
    window.__win = async (id, open) => {
      let el = document.getElementById(id);
      if (!el) { el = document.createElement('div'); el.id = id; el.className = 'modal hidden'; document.body.append(el); await tick(); }
      el.classList.toggle('hidden', !open);
    };
    if (!delay) return;
    const back = history.back.bind(history);
    window.__later = 0; history.back = () => { window.__later++; setTimeout(() => { back(); window.__later--; }, delay); };
  }, delay);
  return errors;
}
// 멈추지 않았다: 화면·주소가 같고, 새로 연 겹이 제 칸을 쌓고, 뒤로 한 번에 그 겹만 닫힌다.
async function alive(page, view) {
  await expect.poll(() => at(page)).toMatchObject({view, url: view});
  const before = await at(page);
  await page.evaluate(() => { window.__closed = 0; window.KPTURouter.layer.open('test-layer', {close: () => { window.__closed++; return true; }}); });
  await expect.poll(async () => (await at(page)).index).toBe(before.index + 1);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.__closed)).toBe(1);
  expect(await at(page)).toEqual(before);
}

test('새 일정 창을 연 채 새로고침하고 다시 열어 ✕ → 다른 화면: 주소와 겹이 멈추지 않는다', async ({page}) => {
  const errors = await boot(page);
  const open = () => page.evaluate(() => { void window.KPTUEventCreate.open({}); });
  await open(); await expect(page.locator('#eventModal')).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay)).toBe('eventModal');
  await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  expect(await page.evaluate(() => history.state?.kptuOverlay)).toBe('eventModal'); // 아래 칸에 창 이름이 남는다
  await page.evaluate(async () => { for (const view of ['calendar', 'files']) await window.KPTUViewLoader.load(view); });
  await open(); await expect(page.locator('#eventModal')).toBeVisible();
  await page.locator('#eventModal [data-close="eventModal"]').first().click(); await expect(page.locator('#eventModal')).toBeHidden();
  await page.evaluate(() => { window.KPTURouter.go('files', {source: 'menu'}); });
  await alive(page, 'files');
  expect(errors).toEqual([]);
});
test('창이 보이는 채 화면이 옮겨진 뒤 창이 닫혀도 그 화면에 그대로 있고 멈추지 않는다', async ({page}) => {
  const errors = await boot(page);
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(() => { window.KPTURouter.go('files', {source: 'menu'}); });
  await page.evaluate(() => window.__win('winA', false)); await page.evaluate(() => { window.KPTURouter.setPlace('files', {}); }); await settled(page);
  await alive(page, 'files');
  await page.evaluate(() => { window.KPTURouter.go('basket', {source: 'menu'}); }); await alive(page, 'basket');
  expect(errors).toEqual([]);
});
test('창 위에 작은 칸이 얹힌 채 창만 닫고 옮겨도 멈추지 않는다', async ({page}) => {
  const errors = await boot(page);
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(async () => { history.pushState({...history.state, kptuSmall: 1}, '', location.href); await window.__win('winA', false); window.KPTURouter.go('files', {source: 'menu'}); });
  await settled(page);
  await alive(page, 'files');
  expect(errors).toEqual([]);
});
test('두 창 중 위만 닫고 옮긴 뒤 아래를 닫아도 그 화면에 그대로 있고 멈추지 않는다', async ({page}) => {
  const errors = await boot(page, {delay: 300});
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(() => window.__win('winB', true)); await settled(page);
  await page.evaluate(async () => { await window.__win('winB', false); window.KPTURouter.go('files', {source: 'menu'}); });
  await expect.poll(() => page.evaluate(() => window.__later)).toBe(0); await settled(page);
  await page.evaluate(() => window.__win('winA', false)); await settled(page); await settled(page);
  await alive(page, 'files');
  expect(errors).toEqual([]);
});
for (const [name, steps, last, added] of [
  ['둘째가 주소 바꿔 쓰기면 첫 걸음의 칸은 그대로 쌓인다', [['files', 'menu'], ['basket', 'api']], 'basket', 1],
  ['둘 다 쌓기면 칸도 둘', [['files', 'menu'], ['basket', 'menu']], 'basket', 2],
  ['둘 다 바꿔 쓰기면 칸이 늘지 않는다', [['files', 'api'], ['basket', 'api']], 'basket', 0],
]) test(`닫자마자 두 번 옮김: ${name}`, async ({page}) => {
  const errors = await boot(page, {delay: 400}), before = (await at(page)).index;
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(async steps => { await window.__win('winA', false); await Promise.resolve(); for (const [view, source] of steps) window.KPTURouter.go(view, {source}); }, steps);
  expect(await page.evaluate(() => window.__later)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__later)).toBe(0);
  await expect.poll(() => at(page)).toEqual({view: last, url: last, index: before + added});
  if (added) { await page.goBack(); await expect.poll(async () => (await at(page)).view).toBe(added === 2 ? 'files' : 'home'); }
  expect(errors).toEqual([]);
});
test('부른 뒤로가기가 끝내 오지 않아도 잠시 뒤 주소·자리·겹을 적는다', async ({page}) => {
  const errors = await boot(page);
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(async () => { window.__back = history.back; history.back = () => {}; await window.__win('winA', false); await Promise.resolve(); window.KPTURouter.go('files', {source: 'menu'}); });
  expect((await at(page)).url).toBe('home');
  await alive(page, 'files');
  expect(errors).toEqual([]);
});
// #5057 검토의 남은 문제: 창 위에 겹(사진 크게 보기 등)이 열린 채 창만 닫고 곧바로 옮기면 앞 화면으로 되돌아갔다(겹이 지금 칸의 주인이라 기다리지 않음).
for (const delay of [0, 300]) test(`창 위에 겹이 열린 채 창만 닫고 옮겨도 새 화면에 그대로, 뒤로 한 번 = 앞 화면 (뒤로가기 ${delay}ms)`, async ({page}) => {
  const errors = await boot(page, {delay});
  const base = await at(page);
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(() => { window.__over = 0; window.KPTURouter.layer.open('over-window', {close: () => { window.__over++; return true; }}); }); await settled(page);
  expect((await at(page)).index).toBe(base.index + 2);
  await page.evaluate(async () => { await window.__win('winA', false); window.KPTURouter.go('files', {source: 'menu'}); });
  if (delay) await expect.poll(() => page.evaluate(() => window.__later)).toBe(0);
  await settled(page); await settled(page);
  await alive(page, 'files');
  // 닫힌 창·겹의 칸이 남지 않는다: 뒤로 한 번이면 떠난 화면.
  expect((await at(page)).index).toBe(base.index + 1);
  await page.goBack();
  await expect.poll(() => at(page)).toEqual(base);
  expect(errors).toEqual([]);
});
test('창 위에 겹이 열린 채 창만 닫으면(옮기지 않음) 겹도 닫히고 칸이 남지 않는다', async ({page}) => {
  const errors = await boot(page);
  const base = await at(page);
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(() => { window.__over = 0; window.KPTURouter.layer.open('over-window', {close: () => { window.__over++; return true; }}); }); await settled(page);
  await page.evaluate(() => window.__win('winA', false)); await page.evaluate(() => { window.KPTURouter.setPlace('home', {}); });
  await expect.poll(() => page.evaluate(() => window.__over)).toBe(1);
  await expect.poll(() => at(page)).toEqual(base);
  await alive(page, 'home');
  expect(errors).toEqual([]);
});
// 닫자마자 같은 창을 다시 열면 열린 채 남는다(닫을 때 부른 뒤로가기가 새로 연 창을 닫지 않는다).
for (const delay of [0, 300]) test(`창을 닫자마자 같은 창을 다시 열면 열린 채 남고, 뒤로 한 번에 닫힌다 (뒤로가기 ${delay}ms)`, async ({page}) => {
  const errors = await boot(page, {delay});
  const base = await at(page);
  await page.evaluate(() => window.__win('winA', true)); await settled(page);
  await page.evaluate(async () => { await window.__win('winA', false); await window.__win('winA', true); });
  if (delay) await expect.poll(() => page.evaluate(() => window.__later)).toBe(0);
  await settled(page); await settled(page);
  await expect(page.locator('#winA')).not.toHaveClass(/hidden/);
  expect((await at(page)).index).toBe(base.index + 1);
  await page.goBack(); await settled(page);
  await expect(page.locator('#winA')).toHaveClass(/hidden/);
  await expect.poll(() => at(page)).toEqual(base);
  await alive(page, 'home');
  expect(errors).toEqual([]);
});
