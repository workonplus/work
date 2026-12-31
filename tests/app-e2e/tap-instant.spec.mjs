// CC149: 화면 안에서 누른 것은 서버 답을 기다리지 않고 바로 반응한다. 시간을 재지 않고 '답을 붙든 동안 열렸나'·'요청을 몇 번 보냈나'·'모양을 다시 센 요소 수'만 본다.
// 가짜 서버·가짜 자료만(helpers/speed-server.mjs, helpers/speed-taps-data.mjs).
import { test, expect } from '@playwright/test';
import { testOrigin } from './helpers/test-origin.mjs';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { tapTables, tapAnswer, NO_DELAYS, TAP_FEATURES } from './helpers/speed-taps-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { openReviewHome, SB } from './helpers/review-report-server.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
import { homeTodayShown, openScreen } from './helpers/speed-measure.mjs';

const APP = testOrigin + '/app/';
// hold: 이 모양의 요청 답을 붙든다(풀 때까지). seen: 보낸 요청 [{path, body}].
async function open(page, view, width = 1280) {
  await page.setViewportSize({width, height: 915});
  const box = {hold: null, seen: [], waiting: []};
  const server = await installSpeedServer(page, {real: true, realFor: tapTables, delays: NO_DELAYS, features: TAP_FEATURES, answer: tapAnswer()});
  server.gate = (url, body) => {
    const line = decodeURIComponent(url.pathname + url.search); box.seen.push({line, body});
    return box.hold?.test(line) || box.hold?.test(`${line} ${JSON.stringify(body)}`) ? new Promise(go => box.waiting.push(go)) : undefined;
  };
  box.free = () => { box.hold = null; box.waiting.splice(0).forEach(go => go()); };
  box.count = re => box.seen.filter(x => re.test(x.line)).length;
  box.tables = server.tables; box.server = server;
  await page.goto(`${APP}login/?return=${encodeURIComponent(APP)}`);
  await signInWithSession(page); await homeTodayShown(page, 30000);
  await openScreen(page, view);
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe(view);
  return box;
}
const calm = (page, box) => expect.poll(async () => { const n = box.seen.length; await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); return box.server.pending === box.waiting.length && box.seen.length === n; }).toBe(true);
const NEXT = '지어낸 다음 계획';

test('폰 사업 보고: 답을 붙든 동안에도 창이 이름과 함께 열리고, 다시 열면 지난 내용이 바로 보인다', async ({page}) => {
  const box = await open(page, 'meetings', 412), row = page.locator('[data-mrd-meeting]:visible').first(), modal = page.locator('#meetingRoundDetailModal');
  await expect(row).toBeVisible(); await calm(page, box);
  const one = /\/app_meetings\?id=eq\./;
  box.hold = one; await row.click();
  await expect(modal).toBeVisible(); await expect(page.locator('#mrdTitle')).toHaveText(/가상/); await expect(page.locator('#mrdLoading kptu-wait')).toBeVisible();
  await expect(page.locator('#mrdView')).toBeHidden(); await expect(page.locator('#mrdMore')).toBeHidden(); // 다 받기 전에는 고칠 수 없다
  const shut = page.locator('#mrdClose'), top = (await laidOutBox(shut)).y; // 받는 동안과 받은 뒤 [×] 자리가 같다(창 높이가 바뀌지 않는다)
  box.free(); await expect(page.locator('#mrdView')).toBeVisible(); await expect(modal).toContainText(NEXT); await expect(page.locator('#mrdLoading')).toBeHidden(); expect((await laidOutBox(shut)).y).toBe(top);
  await calm(page, box);
  await page.locator('#mrdClose').click(); await expect(modal).toBeHidden();
  box.hold = one; await row.click();
  await expect(modal).toContainText(NEXT); await expect(page.locator('#mrdView')).toBeVisible(); await expect.poll(() => box.waiting.length).toBeGreaterThan(0); // 뒤에서 다시 읽는 중
  box.free();
});

test('폰 사업 보고: 처음 읽지 못하면 빈 창을 두지 않고, 답이 오기 전에 닫으면 늦은 답이 창을 다시 띄우지 않는다', async ({page}) => {
  const box = await open(page, 'meetings', 412), row = page.locator('[data-mrd-meeting]:visible').first(), modal = page.locator('#meetingRoundDetailModal');
  await expect(row).toBeVisible(); await calm(page, box);
  box.hold = /\/app_meetings\?id=eq\./; await row.click(); await expect(modal).toBeVisible();
  await page.locator('#mrdClose').click(); await expect(modal).toBeHidden(); box.free(); await calm(page, box); await expect(modal).toBeHidden();
  const gate = box.server.gate; box.server.gate = (url, body) => /app_meetings\?id=eq/.test(url.pathname + url.search) ? 'cut' : gate(url, body);
  await row.click(); await expect(page.locator('#kptuNotice')).toBeVisible(); await expect(modal).toBeHidden();
});

test('사업 보고: 저장한 뒤 다시 열면 옛 내용으로 열리지 않는다', async ({page}) => {
  const box = await open(page, 'meetings', 412), row = page.locator('[data-mrd-meeting]:visible').first(), modal = page.locator('#meetingRoundDetailModal');
  await expect(row).toBeVisible(); await row.click(); await expect(modal).toContainText(NEXT); await calm(page, box);
  await page.locator('#mrdClose').click(); await expect(modal).toBeHidden();
  const id = await row.getAttribute('data-mrd-meeting');
  await page.evaluate(id => window.KPTURuntime.api(`/rest/v1/app_meetings?id=eq.${id}`, {method: 'PATCH', prefer: 'return=representation', body: {next_plan: '새로 적은 계획'}}), id);
  box.hold = /\/app_meetings\?id=eq\./; await row.click();
  await expect(modal).toBeVisible(); await expect(page.locator('#mrdView')).toBeHidden(); // 받아 둔 옛 내용을 쓰지 않는다
  box.free(); await expect(modal).toContainText('새로 적은 계획');
});

for (const width of [1280, 412]) test(`조직 관리 ⋯: 휴지통 수를 묻는 답을 붙들어도 메뉴가 열리고, 온 뒤 줄 수는 그대로 수만 바뀐다 (${width})`, async ({page}) => {
  const box = await open(page, 'team', width), more = page.locator('.so-team-more:visible').first(), menu = page.locator('#soTeamMenu');
  await expect(more).toBeVisible(); await calm(page, box);
  box.hold = /app_trash_list/; await more.click();
  await expect(menu).toBeVisible(); await expect(menu.locator('[data-so-trash]')).toHaveText('휴지통'); await expect.poll(() => box.waiting.length).toBeGreaterThan(0);
  const lines = await menu.locator('button').count(), high = (await laidOutBox(menu)).height;
  box.free(); await calm(page, box);
  expect(await menu.locator('button').count()).toBe(lines); expect((await laidOutBox(menu)).height).toBe(high);
});

test('텔레그램 방 상세: 여러 날을 날마다 묻지 않고 두 요청으로 한 번에 읽는다', async ({page}) => {
  const box = await open(page, 'telegram'); await calm(page, box);
  await page.locator('[data-tg-by="room"]').click(); const room = page.locator('[data-tg-roomopen]:visible').first(); await expect(room).toBeVisible(); await calm(page, box);
  const from = box.seen.length; await room.click(); await expect(page.locator('#tgDetail [data-tg-roomdetail] [data-tg-rday]').nth(2)).toBeVisible(); await calm(page, box);
  const reads = box.seen.slice(from).filter(x => /app_feed_items\?.*room_key=eq|app_feed_room_days\?/.test(x.line)), days = await page.locator('#tgDetail [data-tg-rday]').count();
  expect(days).toBeGreaterThan(2); expect(reads.length).toBeLessThan(days); // 날마다 둘씩이면 2 × 날 수
  expect(reads.some(x => /day=in\.\(/.test(x.line))).toBe(true);
});

test('일기: 본 달로 돌아오면 답을 붙든 동안에도 그 달 내용이 바로 보인다', async ({page}) => {
  const box = await open(page, 'diary'); const cells = page.locator('#diaryView .diary-photo'), now = page.locator('#diaryView');
  await expect(cells.first()).toBeVisible(); await calm(page, box);
  const text = () => now.locator('[data-diary-day]').evaluateAll(list => list.map(x => x.getAttribute('aria-label')).join('|')), was = await text();
  await page.locator('[data-diary-prev]').click(); await calm(page, box); expect(await text()).not.toBe(was);
  box.hold = /kind=eq\.diary|onedrive-photos/; await page.locator('[data-diary-next]').click();
  await expect.poll(text).toBe(was); await expect.poll(() => box.waiting.length).toBeGreaterThan(0); box.free();
});

test('돌아보기: 본 기간으로 돌아오면 답을 붙든 동안에도 그 보고서가 바로 보인다', async ({page}) => {
  const {seen} = await openReviewHome(page, {query: '?view=review&rp=month.2026-12-01'}), v = page.locator('#reviewView'), made = v.locator('[data-rr-made]'), name = v.locator('[data-rr-name]');
  await expect(made).toBeVisible(); const first = await name.textContent(), body = await v.innerText();
  // 앞 달은 처음이라 새로 만들어 저장된다(저장이 있으면 받아 둔 것을 버린다). 한 번씩 더 오가 둘 다 읽어 둔 뒤에 본다.
  for (const [step, text] of [['-1', '2026년 11월'], ['1', first], ['-1', '2026년 11월']]) { await v.locator(`[data-rr-go="${step}"]`).click(); await expect(name).toHaveText(text); await expect(made).toBeVisible(); }
  let free, asked = 0; const held = new Promise(go => { free = go; });
  await page.route(url => url.origin === SB && url.pathname === '/rest/v1/app_notes', async route => { if (route.request().method() === 'GET') { asked++; await held; } return route.fallback(); });
  await v.locator('[data-rr-go="1"]').click(); await expect(name).toHaveText(first); await expect.poll(() => v.innerText()).toBe(body);
  await expect.poll(() => asked).toBeGreaterThan(0); free(); expect(seen.errors).toEqual([]);
});

test('드라이브: 본 묶음(별표)으로 돌아오면 답을 붙든 동안에도 받아 둔 줄이 보인다', async ({page}) => {
  const box = await open(page, 'files'); await calm(page, box);
  const shelf = page.locator('[data-fx-shelf]:visible').first(), list = page.locator('[data-fx-list]').first();
  await shelf.click(); await expect(list).toContainText('가상 별표 파일'); await calm(page, box); const was = await list.innerText();
  await page.locator('[data-fx-go]:visible').first().click(); await calm(page, box); expect(await list.innerText()).not.toBe(was);
  box.hold = /app_cloud_find_in/; await shelf.click(); await expect.poll(() => list.innerText()).toBe(was); await expect.poll(() => box.waiting.length).toBeGreaterThan(0); box.free();
});

test('식물 그림: 받아 둔 그림으로 바로 바뀌고 답은 뒤에서 맞춘다', async ({page}) => {
  const box = await open(page, 'plants'), map = page.locator('[data-lp-map]'); await expect(map.first()).toBeVisible(); await calm(page, box);
  await map.first().click(); await expect(page.locator('.lpm-rest,.lpm-pin').first()).toBeVisible(); await calm(page, box);
  await map.first().click(); await expect(page.locator('.lpm-rest,.lpm-pin')).toHaveCount(0);
  box.hold = /app_note_board_texts/; await map.first().click(); await expect(page.locator('.lpm-rest,.lpm-pin').first()).toBeVisible(); await expect.poll(() => box.waiting.length).toBeGreaterThan(0); box.free();
});

test('사업영역 창 첫 열기: 같은 사업영역 목록을 두 번 읽지 않는다', async ({page}) => {
  const box = await open(page, 'meetings'), add = page.locator('[data-biz-area-open]:visible').first(); await expect(add).toBeVisible(); await calm(page, box);
  const from = box.seen.length; await page.evaluate(() => void window.KPTUAreaWindow.open()); await expect(page.locator('#areaWindow #projectGrid .ps3-plist')).toBeVisible(); await calm(page, box);
  expect(box.seen.slice(from).filter(x => /\/app_spaces\?/.test(x.line) && /select=\*/.test(x.line)).length).toBeLessThanOrEqual(1);
});

// 가장 큰 까닭: 요소 하나가 바뀌어도 온 문서(여러 화면을 다녀온 앱은 1만 개가 넘음)의 모양을 다시 세던 것. 브라우저가 알려 주는 '다시 센 요소 수'를 본다.
for (const width of [1280, 412]) test(`메뉴 하나를 열어도 온 문서의 모양을 다시 세지 않는다 (${width})`, async ({page}) => {
  const box = await open(page, 'tasks', width);
  for (const view of ['meetings', 'note', 'reading', 'team']) { await openScreen(page, view); await calm(page, box); }
  const more = page.locator('.so-team-more:visible').first(); await expect(more).toBeVisible();
  // 이슈 5496: PC는 조직 목록 오른쪽 상세를 목록 뒤에 이어 읽어 한 번에 그린다(연결 할 일 300줄, 약 2,600개). 읽기와 읽기 사이의 짧은 틈에도 calm이 참이 되어
  // 그 첫 그리기가 메뉴를 재는 사이에 들면 메뉴 탓으로 셌다. 상세의 할 일 줄까지 다 그려진 화면에서 메뉴만 잰다(폰은 상세 칸이 없다).
  if (width === 1280) { await expect(page.locator('#wdDetailPane #wdTaskBody .gt-row').first()).toBeVisible(); await calm(page, box); }
  await more.evaluate(el => el.click()); await expect(page.locator('#soTeamMenu')).toBeVisible(); await calm(page, box); await page.keyboard.press('Escape'); await expect(page.locator('#soTeamMenu')).toBeHidden(); // 메뉴 부품·모양 파일을 처음 받는 때는 뺀다
  const all = await page.evaluate(() => document.querySelectorAll('*').length); expect(all).toBeGreaterThan(3000);
  const cdp = await page.context().newCDPSession(page), events = []; cdp.on('Tracing.dataCollected', d => events.push(...d.value));
  await cdp.send('Tracing.start', {transferMode: 'ReportEvents', traceConfig: {includedCategories: ['devtools.timeline']}});
  await more.evaluate(el => el.click()); await expect(page.locator('#soTeamMenu')).toBeVisible();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done;
  const most = Math.max(...events.filter(e => e.name === 'UpdateLayoutTree').map(e => e.args?.elementCount || 0));
  expect(most).toBeGreaterThan(0); expect(most, `한 번에 다시 센 요소 ${most} / 문서 ${all}`).toBeLessThan(400);
});
