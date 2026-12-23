import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { budgetTables } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 나가는 데이터 05(요청 #4954): 노트 화면·노트 고르기 창이 노트 목록 한 벌을 함께 쓰고, 다시 읽을 때는 바뀐 줄만 받는다(app/basket-data.js readNoteList·list-sync.mjs).
// 다른 기기의 바뀜은 가짜 서버의 줄을 직접 고쳐 흉내 낸다. 보는 것: 요청, 보이는 줄, 펼친 것·내린 자리·찾는 말·초점, 기다림 없음, 연 노트의 글.
const QUICK = {calendarEvents: 20, calendarStatus: 20, tasks: 20, edge: 20, rest: 20, auth: 10, photoUrls: 20, photoSync: 20, photoLibrary: 20, photoMonths: 20, cloudList: 20};
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, F = id('f', 0);
const later = n => new Date(Date.now() + n * 60000).toISOString();
function tablesOf(ws, user) {
  const all = budgetTables(ws, user), folders = all.app_note_folders.slice(0, 3).map(f => ({...f, note_sort: null, props_def: null, table_view: null}));
  return {...all, app_note_folders: folders, app_record_links: [], app_documents: [], app_library_folder_items: [],
    app_notes: all.app_notes.filter(n => n.kind === 'note').slice(0, 60).map((n, i) => ({...n, attachments: [], props: {}, raw_text: `첫 줄 ${i + 1}\n가운데 줄\n마지막 줄 ${i + 1}`, metadata: {folder_id: folders[i < 45 ? 0 : 1].id, folder: folders[i < 45 ? 0 : 1].name}}))};
}
async function start(page, width) {
  test.setTimeout(120000);
  await page.setViewportSize({width, height: 800});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const server = await installSpeedServer(page, {real: true, delays: QUICK, realFor: tablesOf, marks: true});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  const log = [], record = (url, body) => { log.push(decodeURIComponent(url.pathname + url.search) + (body?.p_lists ? ' ' + body.p_lists : '')); };
  server.gate = (url, body) => { record(url, body); return null; };
  const settled = () => { const from = Date.now(); return expect.poll(() => server.pending === 0 && Date.now() - Math.max(from, server.last) > 700, {timeout: 30000}).toBe(true); };
  const go = async view => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 30000}), view).not.toBeNull(); };
  // 노트 판 답만 붙잡는다. 돌려준 함수를 부르면 풀린다.
  const hold = () => { let open; const held = new Promise(r => { open = r; }); server.gate = (url, body) => { record(url, body); return /app_list_stamp/.test(url.pathname) && body.p_lists.includes('notes') ? held : null; }; return () => { open(); server.gate = (url, body) => { record(url, body); return null; }; }; };
  const whole = () => log.filter(p => p.startsWith('/rest/v1/app_notes?') && /kind=eq\.note/.test(p) && /limit=1000&offset=/.test(p) && !/id=(in|gte|lt)\./.test(p)).length;
  const row = n => server.tables.app_notes.find(x => x.id === id('b', n));
  return {server, log, errors, settled, go, hold, whole, row, wait: () => page.waitForTimeout(2100)};
}
const line = (page, n) => page.locator(`#basketView [data-note-rows] [data-nx-note="${id('b', n)}"]:visible, #basketView [data-nx-tree] [data-nx-note="${id('b', n)}"]:visible`).first();
const lines = page => page.locator('#basketView [data-note-rows] [data-nx-note]').evaluateAll(els => els.filter(e => e.getClientRects().length).map(e => e.dataset.nxNote));
const enter = async page => { await page.locator(`#basketView [data-nx-folder="${F}"]:visible .ft-main`).first().click(); await expect(line(page, 2)).toBeVisible(); };
// 다른 기기: 이름 고침(고친 시각 그대로) · 휴지통 · 같은 길이로 글 고침 · 새 노트(맨 위)
function otherDevice(t) {
  t.row(2).title = '다른 기기에서 고친 이름'; Object.assign(t.row(3), {raw_text: t.row(3).raw_text.replace('가운데', '바뀐말'), updated_at: later(1)});
  const rows = t.server.tables.app_notes; rows.splice(rows.indexOf(t.row(4)), 1);
  rows.push({...t.row(2), id: id('b', 900), title: '새로 온 노트', updated_at: later(2)});
  rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id));
}

for (const width of [412, 1280]) {
  test(`${width}: 노트 화면에 다시 들어오면 판만 묻고, 다른 기기의 바뀜은 그 줄만 받아 보던 자리 그대로 맞춘다. 연 노트는 새 글`, async ({ page }) => {
    const t = await start(page, width);
    await t.go('note'); await t.settled(); expect(t.whole()).toBe(2); await enter(page); await t.settled(); await t.wait(); await t.go('home'); await t.settled(); t.log.length = 0;
    const seen = await lines(page).catch(() => []); await page.evaluate(n => { window.__row = document.querySelector(`#basketView [data-note-rows] [data-nx-note="${n}"]`); }, id('b', 2));
    await t.go('note'); await t.settled(); expect(t.whole()).toBe(0); expect(t.log.filter(p => /app_list_stamp/.test(p) && /notes/.test(p))).toHaveLength(1); expect(t.log.filter(p => /kind=eq\.note&(id=|.*_mark)/.test(p))).toEqual([]);
    expect(await page.evaluate(() => !!window.__row && window.__row.isConnected), '바뀐 것이 없으면 다시 그리지 않는다').toBe(true); expect(seen).toEqual([]);
    await t.wait(); await t.go('home'); await t.settled(); t.log.length = 0; otherDevice(t);
    const release = t.hold(), was = await (async () => { await t.go('note'); return lines(page); })(); expect(was).toContain(id('b', 4)); await expect(line(page, 2)).toContainText('가상 노트 3');
    const spot = to => page.evaluate(to => { const el = [...document.querySelectorAll('#basketView [data-note-rows], #basketView [data-note-rows] *')].find(e => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || document.scrollingElement; if (to != null) el.scrollTop = to; return Math.round(el.scrollTop); }, to);
    const top = await spot(240); expect(top).toBeGreaterThan(100); release();
    await expect(line(page, 900)).toBeVisible(); await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); await expect(page.locator(`#basketView [data-note-rows] [data-nx-note="${id('b', 4)}"]`)).toHaveCount(0);
    expect(Math.abs(await spot() - top)).toBeLessThan(80); await t.settled(); expect(t.whole()).toBe(0);
    await line(page, 3).click(); await expect(page.locator('#basketView [data-basket-read-text]')).toContainText('바뀐말'); expect(t.errors).toEqual([]);
  });

  test(`${width}: 노트 고르기 창을 먼저 연 뒤 노트 화면을 처음 열면 판이 늦어도 바로 보이고, 답이 오면 맞춰진다`, async ({ page }) => {
    const t = await start(page, width);
    await page.evaluate(() => { void import('/app/basket-data.js').then(m => m.readNoteList(window.KPTURuntime)).then(() => { window.__read = true; }); });
    await expect.poll(() => page.evaluate(() => window.__read)).toBe(true); await t.settled(); await t.wait(); expect(t.whole()).toBe(2); otherDevice(t);
    const release = t.hold(); await t.go('note'); await enter(page); await expect(line(page, 2)).toContainText('가상 노트 3'); expect(await lines(page)).toContain(id('b', 4));
    release(); await expect(line(page, 900)).toBeVisible(); await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); expect(await lines(page)).not.toContain(id('b', 4)); // 들어간 폴더 그대로
    await t.settled(); expect(t.whole()).toBe(2); await line(page, 3).click(); await expect(page.locator('#basketView [data-basket-read-text]')).toContainText('바뀐말'); expect(t.errors).toEqual([]);
  });

  test(`${width}: 판이 오기 전에 연 노트도 새 글로 열리고, 목록이 맞춰져도 연 노트는 그대로`, async ({ page }) => {
    const t = await start(page, width);
    await page.evaluate(() => { void import('/app/basket-data.js').then(m => m.readNoteList(window.KPTURuntime)).then(() => { window.__read = true; }); });
    await expect.poll(() => page.evaluate(() => window.__read)).toBe(true); await t.settled(); await t.wait(); otherDevice(t);
    const release = t.hold(); await t.go('note'); await enter(page); await line(page, 3).click();
    const text = page.locator('#basketView [data-basket-read-text]'); await expect(text).toContainText('바뀐말'); release(); await t.settled();
    await expect(text).toContainText('바뀐말'); await page.goBack(); await expect(line(page, 900)).toBeVisible();
    await expect(line(page, 2)).toContainText('다른 기기에서 고친 이름'); expect(t.errors).toEqual([]);
  });

  test(`${width}: 줄을 끄는 중이거나 노트를 고치는 중에는 답이 와도 다시 그리지 않고, 끝난 뒤 맞춰진다`, async ({ page }) => {
    const t = await start(page, width);
    await page.evaluate(() => { void import('/app/basket-data.js').then(m => m.readNoteList(window.KPTURuntime)).then(() => { window.__read = true; }); });
    await expect.poll(() => page.evaluate(() => window.__read)).toBe(true); await t.settled(); await t.wait(); otherDevice(t);
    const release = t.hold(); await t.go('note'); await enter(page);
    const drag = on => page.evaluate(on => document.querySelector('#basketView [data-note-list]').parentElement.classList.toggle('re-active', on), on); // 공용 끌기 부품이 끄는 동안 붙이는 표시
    await drag(true); release(); await t.settled(); await expect(line(page, 2)).toContainText('가상 노트 3'); await expect(line(page, 4)).toBeVisible();
    await line(page, 0).click(); await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', {name: '수정', exact: true}).click(); const title = page.locator('#basketView [data-note-title-input]'); await title.fill('고치던 제목'); await drag(false); await page.waitForTimeout(900);
    await expect(title).toHaveValue('고치던 제목'); expect(t.errors).toEqual([]);
  });

  test(`${width}: 노트 고르기 창: 다시 열면 바로 보이고, 펼친 폴더·찾는 말·초점을 지킨 채 맞춰지며, 고른 노트의 마지막 두 줄은 새 글`, async ({ page }) => {
    const t = await start(page, width);
    await page.evaluate(() => { void import('/app/note-pick.js').then(({createNoteTarget}) => {
      const box = document.createElement('div'); box.id = 'pickHost'; box.style.cssText = 'position:fixed;left:20px;top:80px;z-index:50;background:#fff'; const target = createNoteTarget({rt: window.KPTURuntime});
      box.append(target.button, target.info, target.tail); document.body.append(box); }); });
    const pick = page.locator('[data-note-pick]'), at = n => pick.locator(`.nbb-pick-list [data-np-note="${id('b', n)}"]`), button = page.locator('#pickHost [data-edw-target]');
    await button.click(); await expect(at(2).first()).toBeVisible(); await t.settled(); expect(t.whole()).toBe(2); expect(t.log.filter(p => /app_notes\?/.test(p) && /raw_text/.test(p))).toEqual([]);
    await page.keyboard.press('Escape'); await expect(pick).toHaveCount(0); await t.wait(); otherDevice(t);
    const release = t.hold(); await button.click(); await expect(at(2).first()).toContainText('가상 노트 3'); await pick.locator(`[data-np-folder="${F}"]`).click(); await at(20).first().focus();
    release(); await expect(at(900).first()).toBeVisible(); await expect(at(2).first()).toContainText('다른 기기에서 고친 이름'); await expect(at(4)).toHaveCount(0); await expect(at(20).first()).toBeFocused();
    const find = pick.locator('[data-np-find]'); await find.fill('마지막 줄 21'); await expect(at(20)).toHaveCount(1); await expect(pick.locator('[data-np-note]')).toHaveCount(1); // 글 속에만 있는 말
    await find.fill('없는 말'); await expect(pick).toContainText('맞는 노트 없음'); await find.fill('가상 노트 4'); await at(3).first().click();
    await expect(page.locator('#pickHost [data-edw-target-tail] > div')).toHaveText(['… 바뀐말 줄', '마지막 줄 4']); expect(t.whole()).toBe(2); expect(t.errors).toEqual([]);
  });
}
