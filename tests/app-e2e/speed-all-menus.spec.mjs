import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS, REAL_COUNTS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, serialDepth, homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { trackAsks, askClock, asksSince } from './helpers/ask-log.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// SPEEDNAV(요청 #4488): '운영과 비슷한' 자료 양(노트 13쪽·자료 3쪽·연결 4쪽, 원드라이브·드라이브 연결됨)에서 메뉴 이동이 지킬 것.
// 시간 대신 기계 빠르기와 상관없는 것(앞뒤로 기다리는 단계 수·차례·기다림 표시)으로 판정한다. 재는 도구는 speed-all-menus.mjs, 표는 docs/design/speed-home-nav.md.
// 지연: 표 읽기는 짧게(시험 시간), 사진 주소·드라이브 맞추기는 길게 두어 '늦은 것이 화면을 막지 않음'을 본다.
const DELAYS = {...REAL_DELAYS, calendarEvents: 300, calendarStatus: 200, tasks: 300, edge: 150, rest: 150, photoLibrary: 300, photoMonths: 300, cloudList: 400, photoSync: 3000, photoUrls: 4000};
async function start(page, width) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  await trackAsks(page);
  await installSpeedServer(page, {real: true, delays: DELAYS, features: ['outside', 'files', 'life', 'weekly_report']}); // OPS-생활주간운영자만(요청 4882번): 주간 보고·생활은 그 키가 있는 계정만
  const log = trackRequests(page);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  return {log, errors};
}
const rest = (reqs, table) => reqs.filter(r => r.kind === 'rest' && new URL(r.url).pathname.endsWith('/' + table));
const action = r => { try { return JSON.parse(r.body || '{}').action || ''; } catch { return ''; } };
// NFT1(요청 4855번): 노트 목록은 글 없는 가벼운 줄(1,000개씩 나란히)로 먼저 읽고, 글은 id 묶음(100개씩)으로 뒤에서 받는다 — 셋 다 센다.
const bodyRead = r => /select=id,updated_at,raw_text,doc/.test(decodeURIComponent(r.url));
const noteReads = reqs => reqs.filter(r => { const u = decodeURIComponent(r.url); return /kind=eq\.note&select=id,title,/.test(u) || bodyRead(r) || (/app_record_links/.test(r.url) && /note_id=in\.\(b0/.test(u)); });

for (const width of [412, 1280]) {
  test(`노트: 글 13쪽과 연결을 앞뒤 네 단계 안에 받고, 다시 들어오면 기다림 표시 없이 목록이 바로 보인다 ${width}`, async ({ page }) => {
    const {log, errors} = await start(page, width);
    const asked = await askClock(page);
    log.mark('note'); await openScreen(page, 'note');
    expect(await screenShown(page, 'note', {timeout: 20000})).not.toBeNull();
    // 글은 화면이 뜬 뒤에도 뒤에서 받는다 — 다 받을 때까지 기다려 글 13쪽 전부를 센다.
    await expect.poll(() => { const got = log.since('note').filter(bodyRead); return got.length >= Math.ceil(REAL_COUNTS.notes / 100) && got.every(r => r.end !== Infinity); }, {timeout: 20000}).toBe(true);
    await page.waitForTimeout(300);
    const reads = noteReads(log.since('note'));
    expect(rest(reads.filter(bodyRead), 'app_notes').length).toBeGreaterThanOrEqual(Math.ceil(REAL_COUNTS.notes / 100));
    // 직렬 단계는 앱이 물은 때로 잰다(helpers/ask-log.mjs — 읽기 차례표가 여섯 개씩 보내므로 망 요청 시각으로는 잴 수 없다).
    expect(serialDepth(noteReads(await asksSince(page, asked)))).toBeLessThanOrEqual(4); // 고치기 전: 글 5단 + 연결 4단
    await openScreen(page, 'calendar'); await screenShown(page, 'calendar');
    await page.waitForTimeout(800);
    log.mark('again'); await openScreen(page, 'note');
    await expect.poll(() => rest(log.since('again'), 'app_notes').length).toBeGreaterThan(0);
    // 새로 읽는 동안에도 목록은 그대로 있고 '읽는 중' 표시(맨 위 가는 줄 포함)가 없다.
    expect(await page.evaluate(() => { const v = document.querySelector('#basketView [data-note-host]'); return {rows: v.querySelectorAll('[data-nx-folder],[data-nx-note]').length, waits: [...v.querySelectorAll('kptu-wait')].filter(e => e.getClientRects().length).length}; })).toMatchObject({waits: 0, rows: expect.any(Number)});
    expect(await page.locator('#basketView [data-nx-folder], #basketView [data-nx-note]').count()).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });

  test(`사진을 떠나면 사진 주소 요청을 거두고, 맞추기·미리 받기는 새 화면이 다 읽은 뒤에 간다 ${width}`, async ({ page }) => {
    const {log, errors} = await start(page, width);
    await openScreen(page, 'photos'); await screenShown(page, 'photos');
    const urls = () => log.all.filter(r => action(r) === 'photo-urls');
    await expect.poll(() => urls().filter(r => r.end === Infinity).length).toBeGreaterThan(0);
    const open = urls().filter(r => r.end === Infinity);
    const asked = await askClock(page);
    log.mark('library'); await openScreen(page, 'library');
    await expect.poll(() => open.filter(r => r.end === Infinity).length, {timeout: 2500}).toBe(0); // 답은 4초 — 끝까지 기다리지 않고 거뒀다
    expect(await screenShown(page, 'library', {timeout: 20000})).not.toBeNull();
    const reqs = log.since('library'), docs = reqs.filter(r => /app_documents|app_library_folder_items/.test(r.url));
    const lastDoc = Math.max(...docs.map(r => r.end));
    for (const r of reqs.filter(r => ['sync', 'photo-urls'].includes(action(r)))) expect(r.start).toBeGreaterThanOrEqual(lastDoc);
    // 직렬 단계는 앱이 물은 때로 잰다(helpers/ask-log.mjs).
    expect(serialDepth((await asksSince(page, asked)).filter(r => /app_documents|app_library_folder_items/.test(r.url)))).toBeLessThanOrEqual(2); // 고치기 전: 자료 3쪽·연결 4쪽을 한 쪽씩(4단)
    expect(errors).toEqual([]);
  });

  test(`드라이브: 전체 맞추기가 도는 동안 '읽는 중'을 띄우지 않고, 다시 들어오면 목록이 바로 있다 ${width}`, async ({ page }) => {
    const {log, errors} = await start(page, width);
    await openScreen(page, 'files');
    const rows = page.locator('#filesView [data-fx-list] [data-fx-row], #filesView [data-fx-tree] [data-fx-node], #filesView .ft-row');
    await expect.poll(() => rows.count(), {timeout: 20000}).toBeGreaterThan(3);
    await expect.poll(() => log.all.filter(r => /cloud-files/.test(r.url) && action(r) === 'sync' && r.end === Infinity).length, {timeout: 20000}).toBe(1); // 맞추기 6초 도는 중
    expect(await screenShown(page, 'files', {timeout: 500, every: true})).not.toBeNull();
    await openScreen(page, 'calendar'); await screenShown(page, 'calendar');
    const before = await page.evaluate(() => document.querySelectorAll('#filesView .ft-row, #filesView [data-fx-row]').length);
    await openScreen(page, 'files');
    expect(await page.evaluate(() => document.querySelectorAll('#filesView .ft-row, #filesView [data-fx-row]').length)).toBe(before);
    expect(errors).toEqual([]);
  });
}

test('주간 보고를 보고 홈으로 와도 홈은 지난번 내용으로 바로 보인다', async ({ page }) => {
  const {errors} = await start(page, 1280);
  await openScreen(page, 'weekly'); expect(await screenShown(page, 'weekly', {timeout: 20000})).not.toBeNull();
  await openScreen(page, 'calendar'); await screenShown(page, 'calendar');
  await openScreen(page, 'home');
  const now = await page.evaluate(() => ({events: document.querySelectorAll('#homeView [data-journal-schedule] .journal-events li').length, tasks: document.querySelectorAll('#homeView [data-journal-tasks] .journal-items li').length,
    waits: [...document.querySelectorAll('#homeView [data-journal-schedule] kptu-wait, #homeView [data-journal-tasks] kptu-wait')].filter(e => e.getClientRects().length).length}));
  expect(now.events).toBeGreaterThan(0); expect(now.tasks).toBeGreaterThan(0); expect(now.waits).toBe(0);
  expect(errors).toEqual([]);
});
