import { test, expect } from '@playwright/test';
import { installPressServer, GROUP } from './helpers/first-press-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen } from './helpers/speed-measure.mjs';
import { trackSteps, stepsUntil } from './helpers/press-steps.mjs';
import { noAhead } from './helpers/no-ahead.mjs';
import { photoAnswer } from './helpers/speed-real-data.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// CC151-I(12/29 '주간 보고 빼고 나머지는 1초 안'): 조직·사진·업무 자료·사업을 처음 눌러 내용이 보일 때까지 '앞 답을 받아야 다음을 묻는' 단계 수가 다시 늘지 않게 지킨다.
// 답은 읽기 0.3초·원드라이브 0.6초로 늦추지만 판정은 시간이 아니라 단계 수다(helpers/press-steps.mjs). 재기 표는 docs/design/speed-home-nav.md 9절.
// 미리 열기는 켜 둔 채 기다리지 않고(화면 18곳을 도는 데 오래 걸림) 앱이 쓰는 그 두 함수를 화면마다 바로 부른다. 언제·어떤 화면을 여는지는 open-ahead.test.mjs·speed-switch.spec.mjs가 본다.
test.beforeEach(async ({page}) => { await noAhead(page); await trackSteps(page); });
async function start(page, width, options) {
  const errors = []; page.on('pageerror', e => { if (!/serviceWorker/.test(e.message)) errors.push(e.message); });
  await page.setViewportSize({width, height: 900});
  const server = await installPressServer(page, options);
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page); await quiet(server);
  return {server, errors};
}
const quiet = server => expect.poll(() => server.pending === 0 && Date.now() - server.last > 500, {timeout: 12000}).toBe(true);
const ahead = (page, view) => page.evaluate(async view => {
  await window.KPTUViewLoader.ahead.load(view);
  const m = await import('/app/open-ahead.mjs'); await m.firstReads?.(window, view);
}, view);
// 화면마다 '내용이 보임'. 화면 안에서 돈다.
const SHOWN = {
  // 넓은 화면은 오른쪽 상세의 기록과 쟁의 단계까지, 폰은 목록의 단계 꼬리표까지.
  team: width => !!document.querySelector('#soOrganizationList .so-stage-tag')?.getClientRects().length && (width < 761 || /가상 기록 0/.test(document.querySelector('#wdUpdates')?.innerText || '') && !!document.querySelector('#wdStage select')),
  // 화면 안 칸이 모두 그림까지.
  photos: () => { const cells = [...document.querySelectorAll('#photosView [data-photos-list] .diary-photo')].filter(c => { const r = c.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0; }); return cells.length > 8 && cells.every(c => c.dataset.state === 'shown'); },
  library: () => { const list = document.querySelector('#documentList'); return !!list?.getClientRects().length && /사업영역 없음\s*2301/.test(list.innerText) && !document.querySelector('[data-opening-view]'); },
  // 보고 목록과, 양식 자리(첫 칸)대로 묶인 이번 주 요약표.
  meetings: group => { const box = document.querySelector('#bizWeekBox'); return /가상 회의 0/.test(document.querySelector('#meetingList')?.innerText || '') && !!box?.getClientRects().length && box.innerText.includes(group) && /지금 글 0/.test(box.innerText); },
};
const arg = (view, width) => view === 'meetings' ? GROUP : width;
const press = (page, view, width) => stepsUntil(page, () => openScreen(page, view), SHOWN[view], arg(view, width));

// 미리 연 뒤 처음 누름. 고치기 전: 조직 2, 사진 2, 업무 자료 0, 사업 5.
const LIMIT = {team: 0, photos: 0, library: 0, meetings: 1};
for (const width of [1280, 412]) for (const view of Object.keys(LIMIT)) {
  test(`미리 연 화면을 처음 누르면 ${view}: 내용까지 ${LIMIT[view]}단계 ${width}`, async ({page}) => {
    const {server, errors} = await start(page, width);
    await ahead(page, view); await quiet(server); server.slow();
    const got = await press(page, view, width);
    console.log(`FIRST_PRESS ${width} ahead ${view} ${JSON.stringify(got)}`);
    expect(got.steps).toBeLessThanOrEqual(LIMIT[view]);
    expect(errors).toEqual([]);
  });
}

// 줄의 점(최근 기록 며칠 전)은 새로 읽어 칠한다. 고치기 전: 새 목록 답을 기다린 뒤에야 물어 2단계.
test('조직 줄의 점은 목록을 새로 읽는 것과 함께 묻는다(1단계)', async ({page}) => {
  const {server} = await start(page, 412);
  await ahead(page, 'calendar'); await quiet(server); await ahead(page, 'team'); await quiet(server); server.slow(); // 앱의 차례대로 달력을 먼저 열면 조직 목록 부품도 함께 뜬다
  const got = await stepsUntil(page, () => openScreen(page, 'team'), () => { const dots = [...document.querySelectorAll('#soOrganizationList [data-so-dot]')]; return dots.length > 0 && dots.every(d => d.dataset.soRecency); });
  expect(got.steps).toBe(1);
});

// 미리 열기 전에(앱을 켜자마자·데이터 아끼기) 바로 누름(고치기 전: 조직 3, 사진 2, 업무 자료 2, 사업 6 넘음). 여러 쪽짜리 목록(자료 2,301개·폴더 연결 3,400개)은 쪽을 함께 묻는다.
const COLD = {team: 2, photos: 2, library: 1, meetings: 3};
for (const width of [1280, 412]) for (const view of Object.keys(COLD)) {
  test(`미리 열지 않은 화면을 처음 누르면 ${view}: 내용까지 ${COLD[view]}단계 ${width}`, async ({page}) => {
    const {server} = await start(page, width);
    server.slow();
    const got = await press(page, view, width);
    console.log(`FIRST_PRESS ${width} cold ${view} ${JSON.stringify(got)}`);
    expect(got.steps).toBeLessThanOrEqual(COLD[view]);
  });
}

// 미리 받은 것은 '먼저 보일 것'일 뿐이다: 들어오면 새로 읽어 바뀐 것으로 고치고, 못 읽으면 말한다.
test('조직: 미리 받은 뒤 다른 기기에서 고친 기록은 들어온 뒤 저절로 새 글로 바뀐다', async ({page}) => {
  const {server} = await start(page, 1280);
  await ahead(page, 'team'); await quiet(server);
  const row = server.tables.app_suborganization_updates.find(u => u.raw_text === '가상 기록 0');
  row.raw_text = '다른 기기에서 고친 기록'; server.slow();
  await openScreen(page, 'team');
  await expect(page.locator('#wdUpdates')).toContainText('다른 기기에서 고친 기록');
  await expect(page.locator('#wdUpdates').getByText('가상 기록 0', {exact: true})).toHaveCount(0);
});
test('조직: 미리 받은 뒤 저장이 있었으면 옛 상세를 먼저 보이지 않는다(다른 화면의 POST 읽기로는 버리지 않는다)', async ({page}) => {
  const {server} = await start(page, 1280);
  await ahead(page, 'team'); await quiet(server); server.slow();
  const saved = path => page.evaluate(path => window.dispatchEvent(new CustomEvent('kptu:api-saved', {detail: {path, method: 'POST'}})), path);
  await saved('/rest/v1/rpc/app_ties_read'); await saved('/rest/v1/rpc/app_cloud_list_page');
  await saved('/rest/v1/app_suborganization_updates?id=eq.x');
  const got = await press(page, 'team', 1280);
  expect(got.steps).toBe(1);
});
const shot = {id: 'PNEW', name: 'p.jpg', approx: false, kind: 'photo', screenshot: false, duration_ms: null};
test('사진: 들어와서 새로 읽지 못하면 미리 받은 사진을 두고 그렇다고 말한다', async ({page}) => {
  const {server, errors} = await start(page, 1280);
  await ahead(page, 'photos'); await quiet(server); server.slow();
  server.gate = (url, body) => body?.action === 'library' ? 'cut' : null; // 망이 끊긴 것처럼
  await openScreen(page, 'photos');
  await expect(page.locator('#photosView')).toContainText('새로 받지 못했어요');
  await expect(page.locator('#photosView [data-diary-photo="od:P0000"]')).toBeVisible();
  expect(errors).toEqual([]);
});
for (const width of [1280, 412]) test(`사진: 미리 받은 뒤 바뀐 것은 그 칸만 더하고 빼며, 그린 칸과 보던 자리는 그대로다 ${width}`, async ({page}) => {
  let release = null; const held = new Promise(go => { release = go; });
  let fresh = false;
  const {server, errors} = await start(page, width, {reply: async (url, body, method, delays) => {
    if (body?.action !== 'library' || body.cursor || !fresh) return undefined;
    await held;
    const [, got] = photoAnswer(body, delays), kept = got.items.filter(p => p.id !== 'P0003');
    return {...got, items: [{...shot, taken_at: new Date().toISOString(), day: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)}, ...kept]};
  }});
  await ahead(page, 'photos'); await quiet(server); server.slow(); fresh = true;
  await openScreen(page, 'photos');
  const cell = id => page.locator(`#photosView [data-photos-list] [data-diary-photo="od:${id}"]`);
  await expect(cell('P0239')).toHaveCount(1); // 둘째 쪽까지 이어 받음
  await cell('P0100').evaluate(el => { el.scrollIntoView({block: 'center'}); el.dataset.sameCell = '1'; });
  const top = () => cell('P0100').evaluate(el => Math.round(el.getBoundingClientRect().top)), before = await top();
  release();
  await expect(cell('PNEW')).toHaveCount(1);
  await expect(cell('P0003')).toHaveCount(0);
  await expect(cell('P0239')).toHaveCount(1); // 옛 쪽을 버리고 다시 받지 않는다
  expect(await cell('P0100').getAttribute('data-same-cell')).toBe('1'); // 그린 칸 그대로
  expect(Math.abs(await top() - before)).toBeLessThanOrEqual(2);
  const ids = await page.locator('#photosView [data-photos-list] [data-diary-photo]').evaluateAll(list => list.map(e => e.dataset.diaryPhoto));
  expect(new Set(ids).size).toBe(ids.length);
  expect(errors).toEqual([]);
});
