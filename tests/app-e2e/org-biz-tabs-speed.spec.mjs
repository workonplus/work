import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { installOrgBizServer } from '../../scripts/perf/org-biz-data.mjs';

// V93-PF1(요청 3880 "조직 사업 메뉴 로딩이 너무 느리다 / 세개 탭 모두 로딩 속도 획기적 개선"):
// [조직·사업] 세 탭(조직 관리·사업 관리·주간 보고)이 다시 느려지지 않게 시간 대신 정해진 값(같은 요청 두 번·요청 순서·그리기 횟수)을 지킨다.
// 자료는 실제 양을 흉내 낸 합성 자료(scripts/perf/org-biz-data.mjs — 가상조직·가상사업·가상회의, 보고 수백 개). 숫자를 재는 도구는
// scripts/perf/org-biz-tabs.spec.mjs(이 시험 묶음에 들지 않음).
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const go = (page, view) => page.evaluate(v => window.KPTURouter.go(v, { source: 'delegated' }), view);
const shown = (page, view) => page.waitForFunction(v => window.KPTURouter?.current === v && window.KPTUViewLoader?.isLoaded?.(v), view);
/** 한 탭을 여는 동안 보낸 자료 요청(GET, 주소 전체). */
function recorder(page) {
  let rows = null;
  page.on('request', r => { if (rows && r.method() === 'GET' && r.url().startsWith(SB + '/rest/')) rows.push(r.url()); });
  return { start: () => { rows = []; }, stop: () => { const out = rows; rows = null; return out; } };
}
const dupes = urls => [...urls.reduce((m, u) => m.set(u, (m.get(u) || 0) + 1), new Map())].filter(([, n]) => n > 1).map(([u]) => decodeURIComponent(new URL(u).pathname + new URL(u).search).slice(0, 160));

for (const width of [412, 1280]) test(`${width}: 조직 관리 첫 열기 — 같은 목록을 두 번 읽지 않고, 담당자 이름 읽기를 기다리지 않고 목록을 읽는다`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  const rec = recorder(page);
  // 담당자 이름(프로필) 읽기를 붙잡아 둔다: 목록 읽기가 이름 읽기 뒤에 줄 서 있으면 목록 요청이 오지 않아 아래 기다림이 끝나지 않는다.
  let releaseNames, listAsked;
  const names = new Promise(r => { releaseNames = r; }), list = new Promise(r => { listAsked = r; });
  await openHome(page, { beforeLoad: async () => {
    await installOrgBizServer(page, { latency: 0, fnLatency: 0 });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganizations' && /select=\*/.test(u.search), async route => { listAsked(); await route.fallback(); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_profiles' && u.searchParams.get('select') === 'user_id,display_name', async route => { await names; await route.fallback(); });
  } });
  rec.start();
  await go(page, 'team');
  await list; // 이름을 아직 못 받았어도 목록은 읽기 시작했다
  releaseNames();
  await shown(page, 'team');
  await expect(page.locator('#soOrganizationList .so-card[data-so-org]').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  // 조직 목록 화면이 읽는 자료(목록·담당자·이름·최근 기록·연결 기록). 운영자 전용 통화·텔레그램 보조 읽기(조직 상세가 따로 읽음)는 범위 밖.
  const urls = rec.stop().filter(u => /\/rest\/v1\/(app_suborganizations|app_suborganization_assignees|app_profiles|app_suborganization_updates|app_record_links)\?/.test(u));
  expect(dupes(urls), '같은 자료를 두 번 읽은 요청').toEqual([]);
  expect(errors).toEqual([]);
});

test('412: 사업 관리 첫 열기 — 입력 창 편집기는 화면이 보인 뒤에 붙고, 창을 열면 쓸 수 있다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 412, height: 900 });
  await openHome(page, { beforeLoad: async () => { await installOrgBizServer(page, { latency: 0, fnLatency: 0 }); } });
  // 화면이 보이는 순간(kptu:view-changed) 입력 창 편집기 자리가 이미 있었는지 적는다.
  await page.evaluate(() => { window.__editorsAtShow = null; window.addEventListener('kptu:view-changed', e => { if (e.detail?.view === 'meetings' && window.__editorsAtShow === null) window.__editorsAtShow = document.querySelectorAll('#meetingModal [data-record-doc]').length; }); });
  await go(page, 'meetings');
  await shown(page, 'meetings');
  expect(await page.evaluate(() => window.__editorsAtShow), '첫 그림 전에 만든 입력 창 편집기 수').toBe(0);
  // 쉬는 틈에 붙는다(창을 열지 않아도).
  await expect(page.locator('#meetingModal [data-record-doc-ready]')).toHaveCount(2, { timeout: 15000 });
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) test(`${width}: 주간 보고 첫 열기 — 읽기가 하나 올 때마다 전체를 다시 그리지 않는다`, async ({ page }) => {
  test.setTimeout(90000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  // 주간 보고 읽기를 모두 붙잡았다가 한꺼번에 놓는다 — 놓은 뒤 각 응답은 따로따로 도착한다(옛 코드는 도착마다 주간 보고 전체를 다시 그림).
  let release; const gate = new Promise(r => { release = r; });
  let holding = false;
  await openHome(page, { beforeLoad: async () => {
    await installOrgBizServer(page, { latency: 0, fnLatency: 0 });
    await page.route(u => u.origin === SB && (u.pathname.startsWith('/rest/') || u.pathname.startsWith('/functions/')), async route => { if (holding) await gate; await route.fallback(); });
  } });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    // 주간 보고 전체 그림 = 본문 칸(journal-weekly.js renderWeekly)이 장(chapter)들을 통째로 갈아 끼운 횟수.
    window.__weeklyPaints = 0;
    const host = document.querySelector('#journalRoot [data-journal-weekly-root] [data-journal-weekly]');
    new MutationObserver(records => { for (const r of records) if ([...r.addedNodes].some(n => n.nodeType === 1 && n.matches('[data-journal-weekly-chapter]'))) window.__weeklyPaints++; }).observe(host, { childList: true });
  });
  holding = true;
  await go(page, 'weekly');
  await shown(page, 'weekly');
  await page.waitForTimeout(800); // 읽기 요청들이 다 나가 붙잡힐 때까지
  await page.evaluate(() => { window.__weeklyPaints = 0; });
  holding = false; release();
  await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  const paints = await page.evaluate(() => window.__weeklyPaints);
  // 놓은 뒤 응답 20여 개 + 그에 이어지는 읽기. 화면 그림 때 한 번씩 모아 그리므로 몇 번이면 끝난다(고친 뒤 6~7번, 옛 코드는 응답마다 한 번 — 28~34번).
  // 느린 시험 기계에서 응답이 더 많은 화면 그림에 흩어져도 넘지 않게 상한은 옛 값의 절반 아래로 둔다.
  expect(paints, '읽기를 놓은 뒤 주간 보고 전체를 다시 그린 횟수').toBeLessThanOrEqual(14);
  expect(errors).toEqual([]);
});
