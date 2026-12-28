import { test, expect } from '@playwright/test';
import { openWeeklyTab, openDayHome, expectWeeklyTab } from './helpers/weekly-tab.mjs';
import { openHome } from './helpers/home-entry.mjs';

// PERF-첫로딩 P2(docs/design/first-load.md 6절): 홈 [주간 정리]·한글 파일 상자 모듈(journal-weekly-kit.js)은
// 홈 첫 화면이 보이기 전에는 받지 않는다. 하루 화면이면 보인 뒤 쉬는 틈에 받아 두고, 아직 안 왔을 때 [주간 정리]를 처음 누르면
// 기다림 표시 → 오면 그 자리에 그린다. 받기에 실패하면 [다시 시도]로 다시 부른다. 사용자 결정: 첫 클릭이 0.5초쯤 늦어도 된다.
const KIT = /\/app\/journal-weekly-kit\.js(\?|$)/;
const DEFERRED = /\/app\/(journal-weekly-kit|journal-hwpx|journal-weekly|weekly-flow-cells)\.js(\?|$)/;

function watchScripts(page) {
  const seen = [];
  page.on('request', request => {
    if (DEFERRED.test(request.url())) seen.push({ url: new URL(request.url()).pathname, ready: false });
  });
  return seen;
}
const weekly = page => page.locator('#journalRoot [data-journal-weekly]');
const chapters = page => page.locator('#journalRoot [data-journal-weekly-chapter] > h4');

test('홈 첫 화면이 보이기 전에는 주간 정리 모듈을 받지 않고, 보인 뒤 쉬는 틈에 받아 두어 첫 클릭에 바로 그린다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let readyAt = 0;
  const before = [];
  await page.exposeFunction('__kitReady', () => { readyAt = Date.now(); });
  page.on('request', request => { if (DEFERRED.test(request.url()) && !readyAt) before.push(new URL(request.url()).pathname); });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('#appView')?.classList.contains('kptu-ui-ready') && !window.__kitMarked) { window.__kitMarked = true; window.__kitReady(); }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
  });
  const kit = page.waitForRequest(KIT);
  await openHome(page);
  await expect(page.locator('#journalRoot [data-journal-day]')).toBeVisible();
  await kit; // 보인 뒤 쉬는 틈에 받는다
  expect(readyAt).toBeGreaterThan(0);
  expect(before).toEqual([]);
  await page.waitForFunction(() => !!document.querySelector('#journalRoot') && window.KPTUJournal);
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveText(['1. 요청사항', '2. 기본․영역․의제 사업', '3. 투쟁 사업장 현황', '4. 산하조직 현황', '5. 주요 일정']);
  await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toHaveText('주간 보고 · 10.5~10.11');
  await expect(page.locator('#journalRoot [data-weekly-flow-confirm] [data-hwpx-draft-get]')).toBeVisible();
  await openDayHome(page);
  await expect(page.locator('#journalRoot [data-journal-day]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('[주간 정리] 첫 클릭 때 모듈이 아직 오는 중이면 기다림 표시 → 오면 그 자리에 그린다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(KIT, async route => { await held; await route.continue(); });
  await openHome(page);
  await expect(page.locator('#journalRoot [data-journal-day]')).toBeVisible();
  await openWeeklyTab(page);
  await expectWeeklyTab(page);
  await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toHaveText('주간 보고 · 10.5~10.11');
  await expect(weekly(page).locator('[data-journal-kit-wait] [data-wait]')).toBeVisible();
  await expect(chapters(page)).toHaveCount(0);
  release();
  await expect(chapters(page)).toHaveCount(5);
  await expect(weekly(page).locator('[data-journal-kit-wait]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('[주간 정리] 모듈 받기에 실패하면 안내와 [다시], 누르면 다시 열어(주소 그대로) 주간 정리를 그린다', async ({ page }) => {
  let fail = true;
  await page.route(KIT, route => (fail ? route.abort() : route.continue()));
  await openHome(page);
  await expect(page.locator('#journalRoot [data-journal-day]')).toBeVisible();
  await openWeeklyTab(page);
  const retry = weekly(page).locator('[data-journal-kit-retry]');
  await expect(retry).toBeVisible();
  await expect(weekly(page).locator('[data-wait-fail]')).toBeVisible();
  await expect(page).toHaveURL(/[?&]view=weekly(?:&|$)/); // NAV-조직사업합침: [조직·사업] › [주간 보고]
  fail = false;
  await retry.click();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 }); // openHome과 같은 첫 화면 기다림
  await expectWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
});

test('주소가 [주간 보고](?view=weekly)면 새로고침 뒤에도 바로 그 화면을 그린다', async ({ page }) => {
  const seen = watchScripts(page);
  await openHome(page);
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  await expect(page).toHaveURL(/[?&]view=weekly(?:&|$)/); // NAV-조직사업합침: [조직·사업] › [주간 보고]
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 }); // openHome과 같은 첫 화면 기다림
  await expectWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  expect(seen.length).toBeGreaterThan(0);
});

// PERF-첫로딩 요청 합치기(S48-59, docs/design/first-load.md 14절): [주간 정리]에만 쓰는 읽기는 하루 화면에서 보내지 않고,
// [주간 정리]를 처음 열 때 보낸다(묶음 프로그램은 전처럼 쉬는 틈에 미리 받는다).
const WEEK_ONLY = [
  /app_weekly_org_summaries/, /app_weekly_exec_requests/,
  /app_profiles\?.*select=weekly_schedule_memory/, /app_profiles\?.*select=ledger_calendar/,
  /app_documents\?.*or=\(and\(created_at/, /app_share_pages\?/, // 요청 4823 ②: 자료실 새 자료·공유 페이지는 주간 보고만 쓴다
];
test('하루 화면은 [주간 정리] 전용 자료를 읽지 않고, [주간 정리]를 열 때 읽어 채운다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const weekOnly = [], events = [];
  page.on('request', request => {
    const url = decodeURIComponent(request.url());
    if (request.method() === 'GET' && WEEK_ONLY.some(re => re.test(url))) weekOnly.push(url);
    // FW111-4a: 홈 숫자(다가오는 것)가 오늘부터 이틀 창을 한 번 읽는다 — 이 시험이 지키는 '주 단위 일정 읽기'가 아니므로 센 것에서 뺀다.
    if (/google-calendar\?action=events/.test(url)) { const q = new URL(url).searchParams; if (Date.parse(q.get('timeMax')) - Date.parse(q.get('timeMin')) !== 2 * 86400000) events.push(url); }
  });
  const kit = page.waitForRequest(KIT);
  await openHome(page);
  await expect(page.locator('#journalRoot [data-journal-day]')).toBeVisible();
  await kit;
  await page.waitForFunction(() => window.KPTUJournal);
  await page.waitForTimeout(1500); // 쉬는 틈 읽기까지 기다린다
  expect(weekOnly).toEqual([]);
  const dayEvents = events.length;
  expect(dayEvents).toBe(1); // 그 주 일정만(5. 주요 일정 두 주는 [주간 정리] 몫)
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  await expect.poll(() => weekOnly.filter(u => /app_weekly_exec_requests/.test(u)).length).toBeGreaterThan(0);
  // WEEK-일요일시작: [하루] 주(일~토)와 [주간 정리] 주(월~일)가 달라, 열 때 그 주(월~일) 일정 한 번 + 5. 주요 일정 두 주 한 번.
  await expect.poll(() => events.length).toBe(dayEvents + 2);
  // S62-27(JOURNAL-다음주준비삭제): [주간 정리] 맨 위 '다음 주 준비' 칸은 없다(숨김 아님 — 칸 자체가 없음).
  await expect(page.locator('#journalRoot [data-journal-next-week], #journalRoot .journal-next-week')).toHaveCount(0);
  // 하루로 돌아갔다 다시 열어도 같은 주는 업무일지가 다시 읽지 않는다(미룬 읽기는 한 번). 임원 요청 표는 한글 파일 상자도 제 몫으로 읽으므로 뺀다.
  const mine = () => weekOnly.filter(u => /app_weekly_org_summaries|select=weekly_schedule_memory|select=ledger_calendar/.test(u)).length;
  await page.waitForTimeout(1000);
  const after = mine(), eventsAfter = events.length;
  await openDayHome(page);
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  await page.waitForTimeout(800);
  expect(mine()).toBe(after);
  // WEEK-일요일시작: 모드를 바꾸면 그 모드의 주로 다시 읽으므로 일정은 [하루](일~토) 1 + [주간 정리](월~일) 1 + 두 주 1 = 3번 더(기억·조직 요약은 다시 읽지 않음, 위 mine()).
  await expect.poll(() => events.length).toBe(eventsAfter + 3);
  expect(errors).toEqual([]);
});

// S62-27(JOURNAL-다음주준비삭제): 폰 412·폴드 880·PC 1280에서 [주간 정리] 맨 위에 '다음 주 준비' 칸이 없다. 화면 사진은 PR 확인용.
for (const width of [412, 880, 1280]) test(`[주간 정리] 맨 위에 다음 주 준비 칸이 없다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await page.waitForFunction(() => !!document.querySelector('#journalRoot') && window.KPTUJournal);
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  await expect(page.locator('#journalRoot [data-journal-next-week], #journalRoot .journal-next-week, #journalRoot [data-journal-next-make]')).toHaveCount(0);
  await expect(page.getByText('다음 주 준비')).toHaveCount(0);
  await page.screenshot({ path: `docs/design/screens/s62-27/weekly-${width}.png` });
  expect(errors).toEqual([]);
});

// STAB-흔들림공통 1130: [주간 정리]를 연 직후, 그 주 업무일지 줄을 아직 받는 중에 [하루]로 돌아가도(바쁜 CI·느린 망) 쪽만 바꾼다.
// 전에는 줄 읽기가 끝난('ok') 때만 쪽만 바꿔, 받는 중이면 처음 열기로 떨어져 방문에 한 번인 주간보고 기억을 다시 읽었다(위 시험이 바쁠 때만 2번으로 흔들린 원인).
test('[주간 정리] 줄을 받는 중에 [하루]로 갔다 다시 와도 방문 몫(주간보고 기억)은 다시 읽지 않는다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const memory = [];
  page.on('request', request => { if (request.method() === 'GET' && /app_profiles\?.*select=weekly_schedule_memory/.test(decodeURIComponent(request.url()))) memory.push(request.url()); });
  await openHome(page);
  await expect(page.locator('#journalRoot [data-journal-day]')).toBeVisible();
  await page.waitForFunction(() => window.KPTUJournal);
  // 이제부터 그 주 오늘 한 일 줄(DAY-합치기: 일기) 읽기는 시험이 놓아 줄 때까지 답하지 않는다.
  let release; const held = new Promise(r => { release = r; });
  let heldReads = 0;
  await page.route(u => u.pathname === '/rest/v1/app_notes' && u.searchParams.get('kind') === 'eq.diary' && String(u.searchParams.get('journal_day') || '').startsWith('gte.'), async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    heldReads++; await held; return route.fallback();
  });
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  await expect.poll(() => memory.length).toBe(1);
  await expect.poll(() => heldReads).toBeGreaterThan(0); // 줄을 아직 받는 중(기억보다 뒤에 나갈 수 있다 — 읽기 차례표)
  await openDayHome(page);
  await openWeeklyTab(page);
  await expect(chapters(page)).toHaveCount(5);
  release();
  await expect(page.locator('#journalRoot [data-journal-weekly-retry]')).toHaveCount(0);
  await page.waitForTimeout(800); // 늦게 붙는 읽기가 없는지 보는 창(다시 읽으면 이 사이에 나간다)
  expect(memory.length).toBe(1);
  expect(errors).toEqual([]);
});
