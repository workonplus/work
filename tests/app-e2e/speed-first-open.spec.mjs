import { test, expect } from '@playwright/test';
import { installOpenServer, isWhole, isFirst, LOOSE } from './helpers/first-open-server.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { trackSteps, stepsUntil } from './helpers/press-steps.mjs';
import { noAhead } from './helpers/no-ahead.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 요청 5422: 앱을 켜고 15초 안(미리 열기 전)에 업무 자료·드라이브를 처음 눌러도 첫 내용이 1초 안에 보인다.
// 판정은 시계가 아니라 차례다: 업무 자료는 전체 목록의 답을 하나도 주지 않은 채 첫 내용이 보여야 하고, 드라이브는 누른 뒤 한 번의 답으로 보여야 한다. ms는 기록에만 남긴다.
// 덜 온 동안 전부인 것처럼 보이는 것이 없는지, 다 온 뒤 줄 수·자리가 그대로인지도 여기서 본다.
const gate = () => { let go; const wait = new Promise(done => { go = done; }); return {wait, go: () => go()}; };
async function start(page, width, options = {}, {ahead = false} = {}) {
  const errors = []; page.on('pageerror', e => { if (!/serviceWorker/.test(e.message)) errors.push(e.message); });
  if (!ahead) await noAhead(page);
  await page.setViewportSize({width, height: 900});
  const server = await installOpenServer(page, options);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page);
  await expect.poll(() => server.pending === 0 && Date.now() - server.last > 500, {timeout: 10000}).toBe(true);
  server.asked.length = 0;
  return {server, errors};
}
const list = page => page.locator('#documentList');
const folderRow = (page, name) => list(page).locator('.ft-folder, summary.lu-node-head').filter({hasText: name}).first();
const COUNT = '.ft-num, .lu-node-count';
// 화면에 보이는 줄(최근 칸·폴더·폴더 밖 자료)의 글자와 자리. 개수 글자는 빼고 견준다.
const rowsAt = page => page.evaluate(COUNT => [...document.querySelectorAll('#libraryRecent .lu-recent-row, #libraryRecent .lu-photo-fold, #documentList .ft-folder, #documentList summary.lu-node-head, #documentList .lu-row, #libraryFolderNav .ft-row')]
  .filter(el => { const r = el.getBoundingClientRect(); return r.width && r.top < innerHeight; }).map(el => { const r = el.getBoundingClientRect(), copy = el.cloneNode(true); copy.querySelectorAll(COUNT).forEach(n => n.remove()); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.height)} ${copy.textContent.trim()}`; }), COUNT);
const counts = page => page.locator('#libraryView').locator(COUNT).evaluateAll(els => els.filter(e => e.getClientRects().length && !e.closest('.ft-trash,[data-lu-trash]')).map(e => e.textContent.trim()).filter(Boolean));
// 전체 목록(자료·폴더 연결의 1000줄 쪽)만 붙들고 업무 자료를 연다.
async function openHeld(page, width, options = {}) {
  const all = gate(), got = await start(page, width, {...options, hold: url => isWhole(url) ? all.wait : null});
  await openScreen(page, 'library');
  await expect(folderRow(page, '가상 자료 폴더 1')).toBeVisible();
  return {...got, all};
}
const whole = page => expect.poll(() => counts(page).then(c => c.length)).toBeGreaterThan(5);

for (const [name, width, two] of [['두 칸', 1280, true], ['한 칸', 1280, false], ['폰', 412, true]]) {
  test(`업무 자료: 전체 목록이 오기 전에 폴더와 최근 줄이 보이고, 다 와도 줄과 자리가 그대로다 ${name}`, async ({page}) => {
    const {server, errors, all} = await openHeld(page, width, {two});
    await expect(page.locator('#libraryRecent .lu-recent-row')).toHaveCount(5);
    expect(server.asked.filter(a => isFirst({pathname: a.path, search: a.search})).length).toBe(2);
    expect(await counts(page), '덜 온 수를 보이지 않는다').toEqual([]);
    const before = await rowsAt(page);
    expect(before.length).toBeGreaterThan(15);
    all.go(); await whole(page);
    expect(await rowsAt(page)).toEqual(before);
    await expect(page.locator('#documentList, #libraryFolderNav').locator('.ft-folder, summary.lu-node-head').filter({hasText: '폴더 밖'}).first().locator(COUNT)).toHaveText(String(LOOSE + 1)); // 자료 7 + 업무 메모 노트 1(회의자료 분류는 이 자료에 없다)
    expect(errors).toEqual([]);
  });
}

test('업무 자료: 느린 서버(작은 읽기 0.25초·큰 쪽 0.9초)에서 첫 내용은 큰 쪽의 답보다 먼저다', async ({page}) => {
  const {server} = await start(page, 1280);
  server.slow({rest: 250, whole: 900, status: 600});
  await openScreen(page, 'library');
  const ms = await screenShown(page, 'library');
  console.log(`FIRST_OPEN library ${Math.round(ms)}ms`);
  expect(await counts(page)).toEqual([]);
  await whole(page);
});

test('업무 자료: 덜 온 동안 폴더를 펼치면 기다림 줄이고, 다 오면 그 자리에서 내용으로 바뀐다', async ({page}) => {
  const {all, errors} = await openHeld(page, 1280);
  const pane = page.locator('[data-lu-pane-i="0"]');
  await pane.locator('[data-lu-nav]').filter({hasText: '가상 자료 폴더 1'}).first().click();
  await expect(pane.locator('kptu-wait')).toBeVisible();
  await expect(pane).toContainText('가상 자료 폴더 25'); // 하위 폴더는 이미 다 안다
  await expect(pane.locator('.lu-row')).toHaveCount(0);
  await expect(pane).not.toContainText('빈 폴더');
  all.go();
  await expect(pane.locator('.lu-row').first()).toBeVisible();
  await expect(pane.locator('kptu-wait')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('업무 자료: 덜 온 동안 찾으면 기다림을 보이고, 다 온 뒤 전부에서 찾은 것을 보인다', async ({page}) => {
  const {all} = await openHeld(page, 1280);
  await page.locator('#gsTopInput').fill('맨끝표본');
  await expect(list(page).locator('kptu-wait').first()).toBeVisible();
  await expect(list(page).locator('.lu-row')).toHaveCount(0);
  await expect(list(page)).not.toContainText('없음');
  all.go();
  await expect(page.locator('#libraryRecent .lu-recent-row').filter({hasText: '맨끝표본'})).toBeVisible();
});

test('업무 자료: 덜 온 동안 고르기·끌기·이름 바꾸기는 시작되지 않고, 누른 메뉴는 다 온 뒤 그 자리에서 열린다', async ({page}) => {
  const {all, errors} = await openHeld(page, 1280, {two: false});
  await expect(page.locator('#libraryView [draggable="true"]')).toHaveCount(0);
  const row = list(page).locator('summary.lu-node-head').filter({hasText: '가상 자료 폴더 2'}).first();
  await row.focus(); await page.keyboard.press('F2'); await page.keyboard.press('Control+a');
  await expect(page.locator('.lu-folder-rename, .lu-rename-input')).toHaveCount(0);
  await expect(page.locator('#librarySelectBar')).toBeHidden();
  await row.click({button: 'right'});
  const menu = page.getByText('이 폴더로 들어가기', {exact: true});
  await expect(menu).toHaveCount(0);
  all.go();
  await expect(menu).toBeVisible();
  await expect(page.locator('#libraryView [draggable="true"]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

// 미룬 읽기(이 파일)와 이름 칸의 그리기 미루기(library-rename.js createNameHold)가 만나는 자리: 덜 온 동안 누른 메뉴로 이름 칸을 연 사이, 뒤에 늦게 온 읽기가 목록을 바꾼다.
for (const [kind, at, box] of [['파일 이름 칸', 0, '.fr-input'], ['제목 칸', 1, '.lu-rename-input']]) {
  test(`업무 자료: 덜 온 동안 누른 메뉴에서 연 ${kind}은 늦게 온 읽기에도 글과 초점이 남고, 닫으면 새 줄이 보인다`, async ({page}) => {
    const late = gate(), all = gate(), {server, errors} = await start(page, 1280, {two: false, hold: url => isWhole(url) ? all.wait : null});
    const docs = server.tables.app_documents;
    if (at) docs[at].title = '가상 다른 제목';
    await openScreen(page, 'library');
    const row = list(page).locator(`[data-lu-document="${docs[at].id}"]`), input = row.locator(box), added = {...docs[at], id: 'd0000000-0000-4000-8000-00000000ffff', title: '늦게 온 자료', file_name: '늦게 온 자료.pdf', created_at: new Date().toISOString(), updated_at: new Date().toISOString()};
    await row.click({button: 'right'});
    await expect(page.locator('#luMorePanel [data-lu-rename]')).toHaveCount(0);
    all.go();
    await page.locator('#luMorePanel [data-lu-rename]').click();
    await expect(input).toBeFocused(); await input.fill('쓰던 이름');
    // 뒤에서 다시 읽는 답이 쓰는 도중에 온다.
    let held = 0;
    server.gate = url => url.pathname.startsWith('/rest/v1/') ? (held++, late.wait) : null;
    docs.unshift(added);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:documents-changed')));
    await expect.poll(() => held).toBeGreaterThan(0);
    late.go(); server.gate = null;
    await expect.poll(() => server.pending === 0 && Date.now() - server.last > 500).toBe(true);
    await expect(input).toBeFocused(); await expect(input).toHaveValue('쓰던 이름');
    const fresh = list(page).locator(`[data-lu-document="${added.id}"]`);
    await expect(fresh).toHaveCount(0);
    await input.press('Escape');
    await expect(input).toHaveCount(0); await expect(fresh).toHaveCount(1);
    expect((await counts(page)).length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test('업무 자료 폰: 덜 온 동안에도 [드라이브] 탭은 바로 간다', async ({page}) => {
  const {errors} = await openHeld(page, 412);
  await page.locator('#libraryView [data-menu-sub-tabs] [data-view="files"]').click();
  await expect(page.locator('#filesView')).toBeVisible(); // 자료 전체는 아직 붙들려 있다
  expect(errors).toEqual([]);
});

test('업무 자료: 나머지를 못 받으면 못 받았다고 말하고 [다시]로 이어 받는다', async ({page}) => {
  const {server} = await start(page, 1280);
  server.gate = url => isWhole(url) ? 'cut' : null;
  await openScreen(page, 'library');
  await expect(list(page)).toContainText('업무 자료를 불러오지 못했어요', {timeout: 10000});
  server.gate = null;
  await list(page).locator('[data-lu-first-retry]').click();
  await whole(page);
  await expect(folderRow(page, '가상 자료 폴더 1')).toBeVisible();
});

// 이 몫만으로 첫 모양이 정해지지 않으면 전처럼 다 받은 뒤 한 번에 그린다.
for (const [name, options] of [['폴더 연결을 함께 못 읽는 서버', {oldServer: true}], ['사업영역 묶기', {group: 'project'}], ['폴더 밖 자료가 한 쪽을 넘음', {loose: 260}]]) {
  test(`업무 자료: ${name}이면 덜 온 모양을 보이지 않는다`, async ({page}) => {
    const all = gate(), {server, errors} = await start(page, 1280, {...options, hold: url => isWhole(url) ? all.wait : null});
    await openScreen(page, 'library');
    // 붙든 쪽 말고 모든 답이 온 뒤에도 화면은 열리지 않는다.
    await expect.poll(() => server.asked.filter(a => isWhole({pathname: a.path, search: a.search})).length).toBe(6);
    await expect.poll(() => server.pending === 6 && Date.now() - server.last > 500).toBe(true);
    await expect(page.locator('#libraryView')).toBeHidden();
    all.go();
    await expect(page.locator('#libraryView')).toBeVisible();
    expect((await counts(page)).length).toBeGreaterThan(0); // 처음 보일 때부터 다 센 모양
    expect(errors).toEqual([]);
  });
}

// ── 드라이브 ──
const FILES = {files_last: [{od: 'od1'}, {gd: 'gd2'}], files_two: {pc: {fold: true, wide: true}}};
const paneRows = () => { const lists = [...document.querySelectorAll('#filesView [data-fx-list]')].filter(el => el.getClientRects().length); return lists.length === 2 && lists.every(el => el.querySelector('[data-fx-row]')); };
test('드라이브: 두 칸 모두 누른 뒤 한 번의 답으로 보이고, 같은 폴더를 두 번 묻지 않는다', async ({page}) => {
  await trackSteps(page);
  const {server, errors} = await start(page, 1280, {files: FILES});
  const got = await stepsUntil(page, () => openScreen(page, 'files'), paneRows);
  console.log(`FIRST_OPEN files ${JSON.stringify(got)}`);
  expect(got.steps).toBe(1);
  const asked = server.asked.filter(a => /app_cloud_(list_page|trail)$/.test(a.path)).map(a => `${a.path.slice(13)} ${JSON.stringify(a.body)}`);
  expect(new Set(asked).size).toBe(asked.length);
  expect(errors).toEqual([]);
});

test('드라이브: 연결 상태는 켠 뒤 먼저 한 번만 물어 두고, 처음 열 때 그 답을 쓴다', async ({page}) => {
  const status = a => a.path === '/functions/v1/cloud-files' && a.body?.action === 'status', held = gate();
  const {server, errors} = await start(page, 1280, {files: FILES});
  // 미리 열기 없이 그 물음 하나만: 앱이 쓰는 그 함수를 바로 부른다(언제 묻는지는 open-ahead.test.mjs).
  expect(await page.evaluate(async () => (await import('/app/files-first.mjs')).askStatusAhead(window.KPTURuntime))).toBe(true);
  await expect.poll(() => server.asked.filter(status).length).toBe(1);
  await expect.poll(() => server.pending).toBe(0);
  server.gate = (url, body) => body?.action === 'status' ? held.wait : null; // 또 물으면 답이 없다
  await openScreen(page, 'files');
  await page.waitForFunction(paneRows);
  expect(server.asked.filter(status).length).toBe(1);
  expect(errors).toEqual([]);
});

// 먼저 물어 둔 답이 쓸 수 없어도(옛 판 서버의 빈 답·끝내 안 옴·망 끊김) 나무의 저장소 상자는 반드시 그려진다 — 그 답을 그대로 쓰면 '연결된 저장소 없음'으로 굳었다.
for (const width of [1280, 412]) for (const how of ['다른 모양', '연결 없음', '안 옴', '끊김']) {
  test(`드라이브: 먼저 물어 둔 연결 상태가 ${how}이면 새로 물어 나무와 저장소 상자를 그린다 ${width}`, async ({page}) => {
    const held = gate(), {server, errors} = await start(page, width, {files: {files_last: [{od: 'od1'}]}});
    let asks = 0;
    const once = value => asks++ ? null : value;
    if (how === '다른 모양') server.slow({statusAs: () => once({ok: true})});
    else if (how === '연결 없음') server.slow({statusAs: () => once({od: {connected: false}, gd: {connected: false}})}); // 묻고 나서 연결함
    else server.gate = (url, body) => body?.action === 'status' ? once(how === '안 옴' ? held.wait : 'cut') : null;
    expect(await page.evaluate(async () => (await import('/app/files-first.mjs')).askStatusAhead(window.KPTURuntime))).toBe(true);
    await expect.poll(() => asks).toBe(1);
    await openScreen(page, 'files');
    for (const name of ['od', 'gd']) await expect(page.locator(`#filesRoot [data-fx-tree] [data-fx-box="${name}"]`)).toBeVisible();
    await expect(page.locator('#filesRoot [data-fx-tree]')).toContainText('원 폴더 1');
    held.go();
    expect(asks).toBe(2);
    expect(errors).toEqual([]);
  });
}

for (const width of [1280, 412]) test(`드라이브: 새로 물은 답도 옛 판의 모양이면 빈 나무 대신 실패 한 줄과 [다시], 누르면 나무를 그린다 ${width}`, async ({page}) => {
  const {server, errors} = await start(page, width);
  let old = true; server.slow({statusAs: () => old ? {ok: true} : null});
  await openScreen(page, 'files');
  const again = page.locator('#filesRoot [data-fx-retry]').first();
  await expect(again).toBeVisible();
  await page.screenshot({path: `/tmp/files-old-status-${width}.png`});
  old = false; await again.click();
  await expect(page.locator('#filesRoot [data-fx-tree] [data-fx-box="od"]')).toBeVisible();
  await expect(page.locator('#filesRoot [data-fx-retry]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('드라이브: 먼저 물은 뒤 이 탭에서 연결을 끊으면 그 답을 쓰지 않고 새로 묻는다', async ({page}) => {
  const {server, errors} = await start(page, 1280);
  let asks = 0;
  server.slow({statusAs: () => asks++ ? {ok: true, od: {connected: false}, gd: {connected: true}} : null});
  expect(await page.evaluate(async () => (await import('/app/files-first.mjs')).askStatusAhead(window.KPTURuntime))).toBe(true);
  await expect.poll(() => asks).toBe(1);
  await expect.poll(() => server.pending).toBe(0);
  await page.evaluate(async () => { const m = await import('/app/diary-onedrive.js'); await m.odDisconnect(window.KPTURuntime); });
  await openScreen(page, 'files');
  await expect(page.locator('#filesRoot [data-fx-tree] [data-fx-box="gd"]')).toBeVisible();
  await expect(page.locator('#filesRoot [data-fx-tree] [data-fx-box="od"]')).toHaveCount(0);
  expect(asks).toBe(2);
  expect(errors).toEqual([]);
});

test('드라이브: 답 없는 내 PC 문은 첫 그림을 붙들지 않고, 늦게 답해도 다른 줄을 밀지 않는다', async ({browser}) => {
  const context = await browser.newContext({userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'}), page = await context.newPage();
  await page.addInitScript(() => {
    const ask = navigator.permissions.query.bind(navigator.permissions), real = window.fetch;
    navigator.permissions.query = q => q.name === 'loopback-network' ? Promise.resolve({state: 'granted'}) : ask(q);
    let open; const door = new Promise(go => { open = go; }); window.__DOOR__ = () => open();
    window.fetch = (url, o) => !String(url).startsWith('http://127.0.0.1:4762') ? real(url, o) : door.then(() => new Response(JSON.stringify(/hello/.test(url) ? {app: 'basket-pc', version: '0.9.9', door: 1, can: ['list']} : /drives/.test(url) ? {drives: [{path: 'C:\\', name: '가상 디스크'}]} : {}), {status: 200, headers: {'content-type': 'application/json'}}));
  });
  await start(page, 1280, {files: {files_two: {pc: {fold: false, wide: false}}}});
  await openScreen(page, 'files');
  await page.waitForFunction(() => document.querySelector('#filesView [data-fx-list] [data-fx-row]')?.getClientRects().length, null, {timeout: 1400});
  const at = () => page.evaluate(() => [...document.querySelectorAll('#filesView [data-fx-list] [data-fx-row], #filesView [data-fx-srcs] button, #appView [data-fx-srcs] button')].map(el => { const r = el.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; }));
  const before = await at();
  await page.evaluate(() => window.__DOOR__());
  await expect(page.locator('[data-fx-src="pc"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await at()).toEqual(before);
  await context.close();
});

test('드라이브: 연결 상태를 못 읽으면 처음 보일 때부터 실패 줄이고, 보인 뒤 또 묻지 않는다. [다시]로 이어진다', async ({page}) => {
  const status = a => a.path === '/functions/v1/cloud-files' && a.body?.action === 'status';
  const {server, errors} = await start(page, 1280);
  server.slow({statusAs: () => ({})});
  await openScreen(page, 'files');
  await expect(page.locator('#filesView [data-fx-list]').first()).toContainText('다시');
  await expect.poll(() => server.pending).toBe(0);
  expect(server.asked.filter(status).length).toBe(1);
  server.slow({statusAs: null});
  await page.locator('#filesView [data-fx-list] [data-fx-retry]').first().click();
  await expect(page.locator('#filesView [data-fx-list] [data-fx-row]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

// ── 미리 열기와 자료 전체(요청 4954, 12/31) ──
// 미리 열기는 첫 화면에 보이는 몫만 받아 그려 둔다. 자료 전체(켜기 한 번에 받는 양의 절반이 넘음)는 업무 자료에 들어갈 때, 또는 그 전에 자료가 바뀌었을 때 받는다.
const wholeAsks = server => server.asked.filter(a => isWhole({pathname: a.path, search: a.search})).length;
const firstAsks = server => server.asked.filter(a => isFirst({pathname: a.path, search: a.search})).length;
// 미리 열기 그 함수로 업무 자료만 연다(언제 여는지는 open-ahead.test.mjs).
const aheadLibrary = page => page.evaluate(async () => { const t = window.KPTURuntime.turns; t.ahead('library'); try { return (await window.KPTUViewLoader.ahead.load('library')).ok; } finally { t.ahead(null); } });
const quiet = server => expect.poll(() => server.pending === 0 && Date.now() - server.last > 500, {timeout: 10000}).toBe(true);
for (const width of [1280, 412]) test(`업무 자료: 미리 열기는 첫 몫만 받고, 누르면 답을 기다리지 않고 보이며 그때 전체를 받는다 ${width}`, async ({page}) => {
  const all = gate(), {server, errors} = await start(page, width);
  expect(await aheadLibrary(page)).toBe(true); await quiet(server);
  expect([firstAsks(server), wholeAsks(server)]).toEqual([2, 0]);
  server.gate = () => all.wait; // 이제부터 어떤 답도 오지 않는다
  await openScreen(page, 'library');
  await expect(folderRow(page, '가상 자료 폴더 1')).toBeVisible();
  await expect(page.locator('#libraryRecent .lu-recent-row')).toHaveCount(5);
  expect(await counts(page)).toEqual([]);
  const before = await rowsAt(page);
  all.go(); server.gate = null; await whole(page); await quiet(server);
  expect(await rowsAt(page)).toEqual(before);
  expect(wholeAsks(server)).toBe(10); // 자료 쪽 5 + 폴더 연결 쪽 5, 한 번씩
  // 나갔다 다시 들어오면 전체를 또 받지 않는다.
  await openScreen(page, 'home'); await openScreen(page, 'library'); await quiet(server);
  expect(wholeAsks(server)).toBe(10);
  expect(errors).toEqual([]);
});
test('업무 자료: 미리 연 뒤 다른 화면에서 자료가 바뀌면 그때 전체를 받아, 들어가면 새 자료가 바로 보인다', async ({page}) => {
  const {server, errors} = await start(page, 1280);
  expect(await aheadLibrary(page)).toBe(true); await quiet(server);
  const docs = server.tables.app_documents, now = new Date().toISOString();
  docs.unshift({...docs[0], id: 'd0000000-0000-4000-8000-00000000fffe', title: '방금 올린 자료', file_name: '방금 올린 자료.pdf', created_at: now, updated_at: now}); delete server.tables.linked;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:documents-changed')));
  await expect.poll(() => wholeAsks(server)).toBeGreaterThan(0); await quiet(server);
  const all = gate(); server.gate = () => all.wait;
  await openScreen(page, 'library');
  await expect(page.locator('#libraryRecent .lu-recent-row').first()).toContainText('방금 올린 자료');
  expect((await counts(page)).length).toBeGreaterThan(5);
  all.go(); expect(errors).toEqual([]);
});
test('업무 자료: 미리 열 때 첫 몫만으로 모양이 정해지지 않으면 전처럼 전체를 받아 둔다', async ({page}) => {
  const {server, errors} = await start(page, 1280, {group: 'project'});
  expect(await aheadLibrary(page)).toBe(true); await quiet(server);
  expect(wholeAsks(server)).toBe(10);
  await openScreen(page, 'library');
  expect((await counts(page)).length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
test('업무 자료: 미리 연 뒤 다른 화면에서 올린 자료 [보기]를 부르면 전체를 받아 그 줄로 간다', async ({page}) => {
  const {server, errors} = await start(page, 1280);
  expect(await aheadLibrary(page)).toBe(true); await quiet(server);
  const id = server.tables.app_documents[1].id;
  await page.evaluate(id => window.KPTULibrary.reveal(id), id); // 화면을 옮기지 않아도 기다림이 끝난다
  await expect.poll(() => wholeAsks(server)).toBe(10); await quiet(server);
  await openScreen(page, 'library');
  expect((await counts(page)).length).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});
// 전체 받기가 바로 실패해도 이미 보이던 폴더·최근 줄·묶기는 그대로이고 [다시]만 더 보인다.
for (const [name, width, two] of [['두 칸', 1280, true], ['한 칸', 1280, false], ['폰', 412, true]]) test(`업무 자료: 미리 연 뒤 전체 받기가 실패해도 보이던 목록과 묶기를 지키고 [다시]로 이어 받는다 ${name}`, async ({page}) => {
  const {server, errors} = await start(page, width, {two});
  expect(await aheadLibrary(page)).toBe(true); await quiet(server);
  const all = gate(); server.gate = () => all.wait;
  await openScreen(page, 'library');
  await expect(folderRow(page, '가상 자료 폴더 1')).toBeVisible();
  const words = () => page.evaluate(COUNT => [...document.querySelectorAll('#libraryRecent .lu-recent-row, #documentList .ft-folder, #documentList summary.lu-node-head, #documentList .lu-row')].filter(el => el.getClientRects().length)
    .map(el => { const copy = el.cloneNode(true); copy.querySelectorAll(COUNT).forEach(n => n.remove()); return copy.textContent.trim(); }), COUNT), group = () => page.locator('#libraryGroupBy').innerText();
  const before = await words(), grouped = await group();
  expect(before.length).toBeGreaterThan(15);
  server.gate = () => 'cut'; all.go();
  const again = list(page).locator('[data-lu-first-retry]');
  await expect(again).toBeVisible({timeout: 10000}); await quiet(server);
  expect(await words()).toEqual(before);
  expect(await group()).toBe(grouped);
  expect(await counts(page), '덜 온 수를 보이지 않는다').toEqual([]);
  await page.screenshot({path: `/tmp/library-failed-${width}-${two}.png`});
  server.gate = null; await again.click(); await whole(page);
  await expect(again).toHaveCount(0);
  expect(await words()).toEqual(before);
  expect(errors).toEqual([]);
});
test('업무 자료: 만들던 요약은 업무 자료를 열지 않아도 미리 열 때 이어지고, 자료 전체는 받지 않는다', async ({page}) => {
  const {server, errors} = await start(page, 1280), old = new Date(Date.now() - 3600000).toISOString();
  server.tables.app_document_briefs = [{id: 'e0000000-0000-4000-8000-0000000000aa', workspace_id: server.tables.app_documents[0].workspace_id, document_id: server.tables.app_documents[0].id, status: 'running', error_code: null, created_at: old, updated_at: old}];
  expect(await aheadLibrary(page)).toBe(true);
  await expect.poll(() => server.asked.filter(a => a.path === '/functions/v1/document-actions' && a.body?.action === 'brief-step').length).toBe(1);
  expect(wholeAsks(server)).toBe(0);
  expect(errors).toEqual([]);
});
