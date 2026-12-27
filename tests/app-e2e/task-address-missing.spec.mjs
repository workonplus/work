// 할 일 하나의 직접 주소(?view=tasks&task=…, 텔레그램 봇 [열기] 등): 없거나 지운 할 일이면 다른 기록의 직접 주소처럼 말로 알리고 목록은 그대로 둔다.
// 할 일 연결이 끊겼거나 목록을 못 읽었거나 아직 읽는 중이면 '없다'고 하지 않는다. 이름·내용은 지어낸 것.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';

const TEXT = '할 일을 찾을 수 없어요. 이미 삭제했거나 완료한 지 오래됐을 수 있어요.';
const notice = page => page.locator('.kptu-notice', {hasText:'할 일을 찾을 수 없어요'});
const row = (page, id) => page.locator(`#gtTaskBody [data-google-task="${id}"]`);
const task = (id, title) => ({id, title, taskListId:'l1', taskListTitle:'업무', due:'2026-10-06T00:00:00.000Z', notes:'', status:'needsAction', source:'google-task'});
const LIST = {connected:true, authorized:true, needs_reconnect:false, pending_scope:'all', tasks:[task('botTask_1', '가상 첫 할 일'), task('botTask_2', '가상 둘째 할 일')]};
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.65';
// 알림은 2초면 사라지므로 뜬 글을 모두 적어 둔다.
const listen = page => page.addInitScript(() => {
  window.__said = [];
  new MutationObserver(() => { const t = document.querySelector('.kptu-notice')?.textContent || ''; if (t && window.__said.at(-1) !== t) window.__said.push(t); }).observe(document, {subtree:true, childList:true, characterData:true});
});
const said = page => page.evaluate(() => window.__said.filter(t => t.includes('찾을 수 없어요')));
async function open(page, [width, height], id, reply = () => ({json:LIST})) {
  await page.setViewportSize({width, height});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await listen(page);
  await openHome(page, {query:`?view=tasks&task=${id}`, beforeLoad:() => page.route('**/functions/v1/google-tasks**', async r => r.fulfill(await reply()))});
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('tasks');
  return errors;
}

for (const size of [[1280, 860], [880, 1000], [412, 860], [344, 800]]) {
  test(`${size[0]}: 없는 할 일 주소는 짧게 알리고 목록은 그대로, 새로고침에 다시 알리지 않는다`, async ({page}) => {
    const errors = await open(page, size, 'goneTask_9');
    await expect(notice(page)).toContainText(TEXT);
    const box = await notice(page).boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(size[0]);
    if (process.env.KPTU_SHOTS) await page.screenshot({path:`${process.env.KPTU_SHOTS}/task-${size[0]}.png`});
    await expect(row(page, 'botTask_1')).toBeVisible(); await expect(row(page, 'botTask_2')).toBeVisible();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    expect(new URL(page.url()).searchParams.get('task')).toBe(null);
    expect(await said(page)).toHaveLength(1);
    await page.reload(); await expect(row(page, 'botTask_1')).toBeVisible(); await page.waitForTimeout(600);
    expect(await said(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('412: 있는 할 일 주소는 그 할 일 창이 열리고 알리지 않는다', async ({page}) => {
  const errors = await open(page, [412, 860], 'botTask_2');
  await expect(page.locator('#gtTaskModal')).toBeVisible(); await expect(page.locator('#gtEditTitle')).toHaveValue('가상 둘째 할 일');
  expect(await said(page)).toEqual([]); expect(errors).toEqual([]);
});

for (const [name, reply] of [
  ['연결한 적이 없으면', () => ({json:{connected:false, authorized:false, needs_reconnect:false, tasks:[]}})],
  ['연결이 끊겼으면', () => ({json:{connected:true, authorized:false, needs_reconnect:true, tasks:[]}})],
  ['목록을 못 읽었으면', () => ({status:500, json:{error:'가상 실패'}})],
]) test(`412: ${name} '없는 할 일'이라고 하지 않는다`, async ({page}) => {
  await open(page, [412, 860], 'goneTask_9', reply);
  await expect(page.locator('#gtTaskBody').getByRole('button').first()).toBeVisible({timeout:20000}); // [연결]·[다시]
  await page.waitForTimeout(500);
  expect(await said(page)).toEqual([]);
});

test('412: 읽는 동안에는 말하지 않고, 다 읽은 뒤에 알린다', async ({page}) => {
  let go; const gate = new Promise(r => { go = r; });
  const errors = await open(page, [412, 860], 'goneTask_9', async () => { await gate; return {json:LIST}; });
  await page.waitForTimeout(700); expect(await said(page)).toEqual([]);
  go(); await expect(notice(page)).toContainText(TEXT); expect(errors).toEqual([]);
});

test.describe('폰 앱이 떠 있을 때', () => {
  test.use({userAgent:ANDROID, viewport:{width:412, height:860}, hasTouch:true});
  test('없는 할 일을 열면 같은 말로 알리고 목록을 보인다', async ({page}) => {
    await listen(page);
    await openHome(page, {beforeLoad:() => page.route('**/functions/v1/google-tasks**', r => r.fulfill({json:LIST}))});
    await page.waitForFunction(() => typeof window.KPTUAppNav?.open === 'function');
    expect(await page.evaluate(() => window.KPTUAppNav.open('?view=tasks&task=goneTask_9'))).toBe(true);
    await expect(notice(page)).toContainText(TEXT); await expect(row(page, 'botTask_1')).toBeVisible();
  });
});
