import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { budgetTables } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 나가는 데이터 04(요청 #4954): 업무 자료·사업 관리가 목록 한 벌을 함께 쓰고, 다시 들어오면 바뀐 것만 받는다(app/report-list-read.js·list-sync.mjs).
// 다른 기기의 바뀜은 가짜 서버의 줄을 직접 고쳐 흉내 낸다. 보는 것: 요청, 보이는 줄, 순서·찾기·펼친 것·내린 자리, 기다림 없음.
const QUICK = {calendarEvents: 20, calendarStatus: 20, tasks: 20, edge: 20, rest: 20, auth: 10, photoUrls: 20, photoSync: 20, photoLibrary: 20, photoMonths: 20, cloudList: 20};
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function tablesOf(ws, user) {
  const all = budgetTables(ws, user), today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), base = Date.parse(today + 'T09:00:00+09:00');
  return {...all, app_notes: all.app_notes.slice(0, 5), app_documents: all.app_documents.slice(0, 60).map(d => ({...d, category: '기타'})), app_library_folders: all.app_library_folders.slice(0, 3),
    app_library_folder_items: all.app_documents.slice(0, 60).map((d, i) => ({document_id: d.id, workspace_id: ws, folder_id: all.app_library_folders[0].id, sort_order: null})), app_note_folders: all.app_note_folders.slice(0, 3), app_record_links: [],
    app_meetings: all.app_meetings.slice(0, 40).map((m, i) => ({...m, title: `가상 보고 ${i + 1}`, series_name: `가상 보고 ${i + 1}`, meeting_at: new Date(base + (40 - i) * 60000).toISOString()}))};
}
async function open(page, width) {
  test.setTimeout(120000);
  await page.setViewportSize({width, height: 900});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const server = await installSpeedServer(page, {real: true, delays: QUICK, realFor: tablesOf, marks: true});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  const log = []; server.gate = url => { log.push(decodeURIComponent(url.pathname + url.search)); };
  // 부른 때부터 700ms 동안 새 요청이 없어야 한다(화면은 보였는데 방금 보낸 요청이 아직 서버에 안 닿은 순간을 '끝났다'로 보지 않게).
  const settled = () => { const from = Date.now(); return expect.poll(() => server.pending === 0 && Date.now() - Math.max(from, server.last) > 700, {timeout: 30000}).toBe(true); };
  const go = async view => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 30000}), view).not.toBeNull(); };
  // 목록 전부 읽기(id로 좁히지 않은 첫 쪽)만 센다.
  const whole = table => log.filter(p => p.startsWith(`/rest/v1/${table}?`) && /limit=1000&offset=0$/.test(p) && !/id=(in|gte|lt)\./.test(p) && /&order=(document_date|meeting_at)/.test(p)).length;
  const wait = () => page.waitForTimeout(2100); // 방금 물은 판(2초)을 넘긴다
  return {server, log, settled, go, whole, wait, errors};
}
const reports = page => page.locator('#meetingList [data-mrd-meeting], #meetingList .mcol-cards [data-meeting-round]').evaluateAll(els => [...new Set(els.map(e => e.dataset.mrdMeeting || e.dataset.meetingRound))]);
const documentRow = (page, n) => page.locator(`#documentList [data-lu-document="${id('d', n)}"]`).first();

for (const width of [412, 1280]) {
  test(`${width}: 업무 자료 → 사업 관리: 자료는 한 번만 받고, 자료 판이 늦어도 화면이 기다리지 않는다`, async ({ page }) => {
    const t = await open(page, width);
    await t.go('library'); await t.settled(); expect(t.whole('app_documents')).toBe(1); await t.wait();
    let release; const held = new Promise(r => { release = r; }), log = t.server.gate;
    t.server.gate = (url, body) => { log(url); return /app_list_stamp/.test(url.pathname) && body.p_lists.includes('documents') ? held : null; };
    t.server.tables.app_documents.pop(); // 그 사이 다른 기기에서 하나 지움
    await t.go('meetings'); expect((await reports(page)).length).toBeGreaterThan(20);
    release(); await t.settled(); expect(t.whole('app_documents')).toBe(1); expect(t.whole('app_meetings')).toBe(1);
    expect(t.errors).toEqual([]);
  });

  test(`${width}: 사업 관리에 다시 들어오면 판만 묻고, 다른 기기에서 고침·지움·새 보고가 순서대로 보이며 내린 자리는 그대로`, async ({ page }) => {
    const t = await open(page, width);
    await t.go('library'); await t.go('meetings'); await t.settled(); const before = await reports(page); expect(before.length).toBeGreaterThan(20);
    if (width > 1000) await page.locator(`#meetingList .mcol-cards [data-meeting-round="${before[7]}"]`).first().click(); // PC: 고른 보고
    await t.settled(); await t.wait();
    await t.go('home'); await t.settled(); t.log.length = 0; t.server.take();
    await page.evaluate(() => { const el = document.querySelector('#meetingList'); window.__first = el.firstElementChild; });
    await t.go('meetings'); await expect.poll(() => t.log.some(p => /app_list_stamp/.test(p))).toBe(true); await t.settled();
    const lists = t.log.filter(p => /app_list_stamp|_mark|app_record_links\?.*source_meeting_id=not/.test(p)); expect(lists).toEqual(['/rest/v1/rpc/app_list_stamp']);
    expect(await reports(page)).toEqual(before); expect(await page.evaluate(() => window.__first === document.querySelector('#meetingList').firstElementChild), '바뀐 것이 없으면 다시 그리지 않는다').toBe(true);
    // 다른 기기: 이름 고침(고친 시각은 그대로) · 지움 · 새 보고(맨 위)
    await t.wait(); await t.go('home'); await t.settled(); const rows = t.server.tables.app_meetings;
    rows[2].title = rows[2].series_name = '다른 기기에서 고친 이름'; const gone = rows.splice(5, 1)[0].id;
    rows.push({...rows[0], id: id('9', 1), title: '새로 온 보고', series_name: '새로 온 보고', meeting_at: new Date(Date.parse(rows[0].meeting_at) + 60000).toISOString()});
    let release; const held = new Promise(r => { release = r; }), log = t.server.gate; t.server.gate = url => { log(url); return /app_list_stamp/.test(url.pathname) ? held : null; };
    await t.go('meetings'); expect(await reports(page), '답이 오기 전에는 보던 목록').toEqual(before);
    const spot = at => page.evaluate(at => { const box = document.querySelector('#meetingList .mcol-cards'), el = box && box.scrollHeight > box.clientHeight ? box : document.scrollingElement; if (at != null) el.scrollTop = at; return Math.round(el.scrollTop); }, at);
    const top = await spot(300); expect(top).toBeGreaterThan(100); release();
    await expect.poll(() => reports(page)).toEqual([id('9', 1), ...before.filter(x => x !== gone)]);
    await expect(page.locator('#meetingList')).toContainText('다른 기기에서 고친 이름');
    expect(Math.abs(await spot() - top)).toBeLessThan(80);
    if (width > 1000) await expect(page.locator('#meetingList .mcol-cards .on, #meetingList .mcol-cards [aria-current="true"], #meetingList .mcol-cards [aria-pressed="true"]').first()).toHaveAttribute('data-meeting-round', before[7]);
    // 되살림
    await t.settled(); await t.wait(); await t.go('home'); await t.settled(); rows.push({...rows[4], id: gone, title: '되살린 보고', series_name: '되살린 보고'}); await t.go('meetings');
    await expect(page.locator('#meetingList')).toContainText('되살린 보고'); expect(t.whole('app_meetings')).toBe(0); expect(t.errors).toEqual([]);
  });

  test(`${width}: 업무 자료에 다시 들어오면 그 자료만 받고, 망이 끊기면 보던 목록 그대로였다가 다음에 맞춰진다`, async ({ page }) => {
    const t = await open(page, width);
    await t.go('library'); await t.settled(); const openAll = () => page.evaluate(() => document.querySelectorAll('#documentList details').forEach(d => { d.open = true; }));
    await openAll(); await expect(documentRow(page, 3)).toBeVisible(); await t.wait(); await t.go('home'); await t.settled(); t.log.length = 0;
    const rows = t.server.tables.app_documents; rows[3].title = '다른 기기에서 고친 자료'; const gone = rows.splice(6, 1)[0].id;
    const log = t.server.gate; t.server.gate = url => { log(url); return /app_list_stamp/.test(url.pathname) ? 'cut' : null; };
    await t.go('library'); await t.settled();
    await openAll(); await expect(documentRow(page, 3)).toContainText('가상 자료 4');
    t.server.gate = log; await t.go('home'); await t.wait(); await t.go('library'); await t.settled(); await openAll();
    await expect(documentRow(page, 3)).toContainText('다른 기기에서 고친 자료'); await expect(page.locator(`#documentList [data-lu-document="${gone}"]`)).toHaveCount(0);
    expect(t.whole('app_documents')).toBe(0); expect(t.log.filter(p => /app_documents\?.*id=in\./.test(p) && /_mark/.test(p))).toHaveLength(1); expect(t.errors.filter(e => !/fetch|network/i.test(e))).toEqual([]);
  });
}
