import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { trackRequests, homeTodayShown, openScreen, screenShown } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { noAhead } from './helpers/no-ahead.mjs';
// 느린 화면 자체를 가볍게: 가진 것부터 그리고, 첫 그림에 필요 없는 읽기는 뒤로 보낸다. 시간 대신 '무엇을 붙든 동안 무엇이 보이나'로 판정한다.
const DELAYS = {...REAL_DELAYS, calendarEvents: 200, calendarStatus: 150, tasks: 200, edge: 100, rest: 60, photoUrls: 200, photoSync: 200, photoLibrary: 200, photoMonths: 200, cloudList: 200};
// ahead: false = 미리 열기를 끈다(데이터 아끼기 설정 — open-ahead.mjs). 요청 수를 세는 시험에서 다른 화면의 미리 읽기가 섞이지 않게.
// answers: 가짜 서버가 그 주소에 줄 답. prepare(server): 앱을 켜기 전에 가짜 서버 표를 고친다. width: 화면 폭(기본 PC 1280).
async function start(page, {ahead = true, answers = null, prepare = null, width = 1280} = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  if (!ahead) await noAhead(page);
  const server = await installSpeedServer(page, {real: true, delays: DELAYS, features: ['outside', 'files', 'life', 'weekly_report', 'full_app', 'calls', 'telegram'], answers});
  prepare?.(server);
  const log = trackRequests(page);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  return {server, log, errors};
}
// match(url, body)에 맞는 요청의 답을 release()까지 붙든다. held = 붙든 수.
function hold(server, match) {
  let open; const until = new Promise(done => { open = done; }), state = {held: 0, release: () => { server.gate = null; open(); }};
  server.gate = async (url, body) => { if (match(url, body)) { state.held++; await until; } };
  return state;
}

test('달력: 구글 답을 붙든 동안 홈이 받은 그 주 일정이 먼저 보이고, 상태와 일정을 함께 묻는다', async ({ page }) => {
  const {server, log, errors} = await start(page);
  const google = hold(server, url => url.pathname.endsWith('/google-calendar'));
  log.mark('calendar'); await openScreen(page, 'calendar');
  await expect(page.locator('#calendarView [data-google-event="e1"]').first()).toBeVisible();
  await expect.poll(() => google.held).toBe(2); // 상태 답을 기다렸다 일정을 묻지 않는다
  google.release();
  await expect.poll(() => log.since('calendar').filter(r => /google-calendar/.test(r.url)).every(r => r.end !== Infinity)).toBe(true);
  await expect(page.locator('#calendarView [data-google-event="e1"]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('조직: 연락 없는 조직 셈은 보이는 화면의 읽기가 끝난 뒤에 시작한다', async ({ page }) => {
  const {server, log, errors} = await start(page);
  const list = hold(server, url => url.pathname.endsWith('/app_suborganization_updates'));
  log.mark('team'); await openScreen(page, 'team');
  await expect(page.locator('#soOrganizationList [data-so-org]').first()).toBeVisible();
  await expect.poll(() => list.held).toBeGreaterThan(0);
  const people = () => log.since('team').filter(r => /app_org_key_people\?workspace_id/.test(r.url) && !/organization_id=eq/.test(r.url)).length;
  list.release();
  await expect.poll(people).toBe(1);
  const reqs = log.since('team'), first = reqs.find(r => /app_org_key_people\?workspace_id/.test(r.url) && !/organization_id=eq/.test(r.url));
  expect(first.start).toBeGreaterThanOrEqual(Math.max(...reqs.filter(r => /app_suborganization_updates\?organization_id=in/.test(r.url)).map(r => r.end))); // 붙든 답이 끝난 뒤에야 나갔다
  expect(errors).toEqual([]);
});

test('조직: 한 번 연 조직을 다시 누르면 서버 답을 붙들어도 바로 그 내용이고, 저장이 있었으면 옛 내용을 쓰지 않는다', async ({ page }) => {
  const {server, errors} = await start(page);
  await openScreen(page, 'team');
  // 줄은 이름으로 누른다(뒤에서 오는 셈으로 목록 차례가 바뀌어도 같은 조직을 누르게).
  const rows = page.locator('#soOrganizationList [data-so-org]'), title = page.locator('#wdTitle'), state = page.locator('#wdState');
  await expect(rows.nth(2)).toBeVisible();
  const [, first, second] = (await rows.locator('.kptu-list-name').allTextContents()).map(t => t.trim());
  const rowOf = name => rows.filter({has: page.getByText(name, {exact: true})});
  const open = async name => { await rowOf(name).click(); await expect(title).toHaveText(name); };
  await open(first); await expect(state).toHaveText(''); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible();
  await open(second); await expect(state).toHaveText(''); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible(); // 둘째 조직을 다 그린 뒤에
  const wait = hold(server, url => url.pathname.startsWith('/rest/v1/'));
  await open(first); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible();
  wait.release();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:api-saved', {detail: {path: '/rest/v1/app_suborganization_updates', method: 'POST'}})));
  const again = hold(server, url => url.pathname.startsWith('/rest/v1/'));
  await rowOf(second).click(); await expect(state.locator('kptu-wait')).toHaveCount(1); // 새로 읽는 중
  await expect(page.locator('#wdUpdates .wd-log-row')).toHaveCount(0);
  again.release(); await expect(page.locator('#wdUpdates .wd-log-row').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('저장한 글: 휴지통 건수 답을 붙들어도 목록이 보이고 휴지통 줄은 처음부터 있다', async ({ page }) => {
  const {server, errors} = await start(page);
  const trash = hold(server, (url, body) => url.pathname.endsWith('/rpc/app_trash_list') && body?.p_kind === 'reading');
  await openScreen(page, 'reading');
  expect(await screenShown(page, 'reading', {timeout: 3000})).not.toBeNull();
  expect(trash.held).toBe(1);
  await expect(page.locator('#readingView [data-rd-trash]')).toHaveCount(1);
  trash.release();
  expect(errors).toEqual([]);
});

// ---- 파일 · 업무 자료 · 사업 관리(12/28 속도 요청): 요청 수·직렬 단계 줄이기 ----
// 화면 하나를 처음 열어 조용해질 때까지(KPTURuntime.quiet = 화면 요청이 모두 끝남) 보낸 서버 요청. 홈이 조용해진 뒤에 누르고, 홈이 뒤에서 하는 일(사진 주소·회의 참여 목록)은 뺀다.
const HOME_BEHIND = /\/functions\/v1\/(onedrive-photos|meeting-transcribe|ai-assist)\b/;
async function openCold(page, log, view) {
  await page.evaluate(() => window.KPTURuntime.quiet());
  log.mark(view); await openScreen(page, view);
  expect(await screenShown(page, view, {timeout: 9000})).not.toBeNull();
  await page.evaluate(() => window.KPTURuntime.quiet());
  return log.since(view).filter(r => r.kind !== 'module' && !HOME_BEHIND.test(r.url));
}
const twice = reqs => { const seen = new Map(); for (const r of reqs) { const k = r.url + ' ' + r.body; seen.set(k, (seen.get(k) || 0) + 1); } return [...seen].filter(([, n]) => n > 1).map(([k]) => k); };
const bodyOf = r => { try { return JSON.parse(r.body || 'null') || {}; } catch { return {}; } };
// 요청 수 한도(12/28 속도 요청 — 다시 늘지 않게): 모든 메뉴 화면. [요청 수, 같은 읽기를 두 번 보낸 수]. 한도 = 이 PR 뒤 값(가짜 서버: 노트 1,250개·자료 2,300개·사진 600장).
// 늘었으면 새로 생긴 읽기가 첫 열기에 꼭 필요한지부터 본다(필요 없으면 뒤로 — {back:true}, 같은 표를 또 읽으면 합친다). 줄였으면 한도도 줄인다.
// SPEED_PRINT=1로 돌리면 판정하지 않고 값만 적는다(한도를 다시 잴 때).
// 노트(note)·주간 보고(weekly)는 이 PR에서 줄이지 못했다(다른 작업이 고치는 파일) — 지금 값을 한도로 두어 더 늘지만 않게 한다.
// 주간 보고는 홈이 뒤로 미뤄 읽는 재료와 겹치는 때에 따라 60~63개로 흔들려 여유를 둔다(줄이면 한도도 줄인다).
const LIMIT = {note: [55, 5], basket: [9, 0], calendar: [9, 0], tasks: [4, 0], diary: [5, 0], habits: [5, 0], wardrobe: [3, 0], plants: [1, 0], library: [18, 0], files: [8, 0], photos: [2, 0],
  team: [30, 0], meetings: [10, 0], weekly: [66, 10], outside: [12, 1], reading: [4, 0]};
for (const view of Object.keys(LIMIT)) test(`${view}: 처음 열어 조용해질 때까지 보낸 요청이 한도 안이고 같은 읽기가 늘지 않는다`, async ({ page }) => {
  const {log, errors} = await start(page, {ahead: false});
  const reqs = await openCold(page, log, view), again = twice(reqs);
  if (process.env.SPEED_PRINT) { console.log(`SPEED_PRINT ${view}: [${reqs.length}, ${again.length}]`); if (process.env.SPEED_PRINT === 'list') for (const r of reqs) console.log('   ' + decodeURIComponent(r.url).replace(/^https:\/\/[^/]+\/(rest|functions)\/v1\//, '').slice(0, 150) + ' ' + r.body.slice(0, 60)); return; }
  expect(reqs.length, reqs.map(r => r.url.slice(0, 160) + ' ' + r.body.slice(0, 80)).join('\n')).toBeLessThanOrEqual(LIMIT[view][0]);
  expect(again.length, again.join('\n')).toBeLessThanOrEqual(LIMIT[view][1]);
  expect(errors).toEqual([]);
});

test('파일: 연결 상태 답을 붙든 동안 폴더 색과 첫 목록을 이미 묻고, 보인 뒤 그 목록을 다시 묻지 않는다', async ({ page }) => {
  const {server, log, errors} = await start(page, {ahead: false});
  await page.evaluate(() => window.KPTURuntime.quiet());
  const status = hold(server, (url, body) => url.pathname.endsWith('/cloud-files') && body?.action === 'status');
  log.mark('files'); await openScreen(page, 'files');
  const sent = () => log.since('files');
  const roots = () => sent().filter(r => /rpc\/app_cloud_list_page$/.test(new URL(r.url).pathname) && bodyOf(r).p_source === 'od' && bodyOf(r).p_parent_id === null);
  const prefs = () => sent().filter(r => /\/app_folder_prefs\?/.test(r.url));
  await expect.poll(() => status.held).toBe(1);
  // 상태 답을 기다리는 동안 이미 받아 둔다(상태 답 뒤에 줄을 서지 않는다).
  await expect.poll(() => prefs().length === 1 && roots().length === 1 && [...prefs(), ...roots()].every(r => r.end !== Infinity)).toBe(true);
  status.release();
  expect(await screenShown(page, 'files', {timeout: 9000})).not.toBeNull();
  await expect(page.locator('#filesView [data-fx-list] [data-fx-row]').first()).toBeVisible();
  await page.evaluate(() => window.KPTURuntime.quiet());
  expect(roots().length).toBe(1); // 방금 받은 목록으로 그렸다 — '바뀐 것 있나'를 곧바로 또 묻지 않는다
  expect(prefs().length).toBe(1);
  expect(errors).toEqual([]);
});

test('파일: 다시 들어오면 폴더 색과 그 폴더 목록을 전처럼 새로 묻는다', async ({ page }) => {
  const {log, errors} = await start(page, {ahead: false});
  await openCold(page, log, 'files');
  await openCold(page, log, 'meetings');
  const again = await openCold(page, log, 'files');
  expect(again.filter(r => /\/app_folder_prefs\?/.test(r.url)).length).toBe(1);
  expect(again.filter(r => /rpc\/app_cloud_list_page$/.test(new URL(r.url).pathname) && bodyOf(r).p_stamp).length).toBe(1); // 가진 판을 대고 바뀐 것만 묻는다
  expect(errors).toEqual([]);
});

test('업무 자료: 휴지통 건수 답을 붙들어도 목록이 보이고 휴지통 줄은 처음부터 있다, 내 프로필 칸은 한 번에 읽는다', async ({ page }) => {
  const {server, log, errors} = await start(page, {ahead: false, answers: {'/rest/v1/rpc/app_trash_list': []}}); // 휴지통 종류를 아는 서버(운영과 같음): 빈 휴지통
  await page.evaluate(() => window.KPTURuntime.quiet());
  const trash = hold(server, (url, body) => url.pathname.endsWith('/rpc/app_trash_list') && body?.p_kind === 'document');
  log.mark('library'); await openScreen(page, 'library');
  expect(await screenShown(page, 'library', {timeout: 9000})).not.toBeNull();
  expect(trash.held).toBe(1);
  const row = page.locator('#libraryView [data-lu-trash]');
  await expect(row).toHaveCount(1);
  await expect(row).toHaveText('휴지통'); // 건수를 모르는 동안은 이름만
  const top = () => row.evaluate(el => Math.round(el.getBoundingClientRect().top)), before = await top();
  trash.release();
  await expect(row).toHaveText('휴지통0'); // 건수는 오는 대로 그 줄에
  await expect(row).toHaveCount(1);
  expect(await top()).toBe(before); // 줄 자리는 그대로
  const profile = log.since('library').filter(r => /\/app_profiles\?/.test(r.url)).map(r => new URL(r.url).searchParams.get('select'));
  expect(profile).toEqual(['library_view,document_categories,library_receive_folder,weekly_folder,weekly_team_folder']);
  expect(errors).toEqual([]);
});

// 폰 폭: 보고 줄 끝의 '회의자료 있음' 표시는 폰 목록에만 있다(PC 목록은 자료 목록을 쓰지 않는다 — [사진] 보기만).
test('사업 관리: 자료 목록 답을 붙든 동안 보고 줄이 보이고, 답이 오면 줄 끝 자료 표시가 붙는다', async ({ page }) => {
  // 이번 주 보고 세 줄(기본 보기 = 이번 주). 가짜 서버 기본 자료에는 보고가 없다.
  const at = new Date().toISOString(), meeting = i => ({workspace_id: 'speed-ws', id: `70000000-0000-4000-8000-00000000000${i}`, title: `가상 회의 ${i}`, series_name: `가상 정기회의 ${i}`, round_no: i, meeting_at: at, activity_kind: 'meeting',
    project_id: null, business_area_id: null, business_area_none: false, location: '', attendees: [], next_plan: '', result_status: null, finalized_at: null, created_by: 'speed-user', created_at: at, updated_at: at});
  const {server, log, errors} = await start(page, {ahead: false, width: 412, prepare: s => { s.tables.app_meetings = [1, 2, 3].map(meeting); }});
  await page.evaluate(() => window.KPTURuntime.quiet());
  const docs = hold(server, url => url.pathname.endsWith('/app_documents') && !url.searchParams.has('meeting_id')); // 목록 읽기만(보고 상세의 자료 읽기는 빼고)
  log.mark('meetings'); await openScreen(page, 'meetings');
  const row = page.locator('#meetingsView [data-mrd-meeting]').first();
  await expect(row).toBeVisible();
  expect(docs.held).toBeGreaterThan(0);
  await expect(row).not.toContainText('회의자료 있음');
  const id = await row.getAttribute('data-mrd-meeting'), names = await page.locator('#meetingsView [data-mrd-meeting] h3').allTextContents();
  server.tables.app_documents[0].meeting_id = id; // 붙든 답에 이 보고의 자료를 넣는다
  docs.release();
  await expect(page.locator(`#meetingsView [data-mrd-meeting="${id}"]`)).toContainText('회의자료 있음');
  expect(await page.locator('#meetingsView [data-mrd-meeting] h3').allTextContents()).toEqual(names); // 줄 차례·수는 그대로
  expect(errors).toEqual([]);
});
