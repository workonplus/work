// SEC-Web2CSP 1단계(보고만 하기): 운영 Worker(cloudflare/bokdoong-router.mjs)가 Web2 첫 화면·로그인 화면에 붙이는
// Content-Security-Policy-Report-Only 헤더(cloudflare/web2-csp.mjs)와, OPS1(#3646) 2단계 첫 판의 막는 헤더(스크립트 쪽, WEB2_ENFORCE_CSP)를
// 시험 서버 응답에도 똑같이 붙이고, 로그인 → 13개 메뉴를 한 바퀴 여는 동안 CSP 위반(securitypolicyviolation)이 0개인지 본다. 가짜 서버(filter-chip-fixture)만 쓴다.
// 파일 이름은 시험 고르기(scripts/ci/e2e-select.mjs) 대응을 바꾸지 않으려고 그대로 둔다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {baseState, mockApp, signIn} from './helpers/filter-chip-fixture.mjs';
import {WEB2_ENFORCE_CSP, WEB2_ENFORCE_CSP_NEXT, WEB2_REFERRER_POLICY, web2Csp} from '../../cloudflare/web2-csp.mjs';

// 운영과 같은 정책이되, 보고 받는 주소만 시험 서버로 바꾼다(위반을 일부러 일으키는 시험이 운영 Edge로 보고를 보내지 않게).
const WEB2_CSP = web2Csp(`${appOrigin}/__csp-report-test`);

// HOME-업무일지홈: 업무일지는 홈(home)이라 따로 열지 않는다.
const VIEWS = ['home', 'calendar', 'tasks', 'diary', 'photos', 'basket', 'library', 'meetings', 'team', 'telegram', 'calls', 'hwp', 'arsenal', 'files', 'habits', 'plants', 'wardrobe', 'review', 'reading', 'outside'];
// 운영 Worker가 정책을 붙이는 주소(web2CspPage)를 시험 서버 경로(/app/…)로 옮긴 것.
const PAGES = new Set(['/app/', '/app/index.html', '/app/login/', '/app/login/index.html']);

async function withReportOnlyCsp(page, enforce = WEB2_ENFORCE_CSP) {
  const violations = [], served = [];
  await page.exposeFunction('__kptuCspViolation', v => violations.push(v));
  await page.addInitScript(() => {
    addEventListener('securitypolicyviolation', e => {
      window.__kptuCspViolation?.({page: location.pathname || location.href, directive: e.effectiveDirective || e.violatedDirective,
        blocked: e.blockedURI, source: e.sourceFile ? `${e.sourceFile}:${e.lineNumber}` : '', sample: e.sample || '', disposition: e.disposition});
    }, true);
  });
  await page.route(url => url.origin === appOrigin && PAGES.has(url.pathname), async route => {
    const response = await route.fetch();
    served.push(new URL(route.request().url()).pathname);
    await route.fulfill({response, headers: {...response.headers(), 'content-security-policy': enforce,
      'content-security-policy-report-only': WEB2_CSP, 'referrer-policy': WEB2_REFERRER_POLICY}});
  });
  return {violations, served};
}

async function boot(page, width, height, enforce = WEB2_ENFORCE_CSP) {
  await page.setViewportSize({width, height});
  const watch = await withReportOnlyCsp(page, enforce);
  const state = baseState(); state.meetings = []; state.meetingWrites = []; state.downloads = []; state.deletes = [];
  await mockApp(page, state);
  await signIn(page);
  return watch;
}

test('보고 장치 확인: 정책 밖 주소는 위반으로 잡히되 막히지는 않는다(Report-Only)', async ({page}) => {
  const {violations, served} = await boot(page, 412, 915);
  expect(served).toEqual(expect.arrayContaining(['/app/', '/app/login/']));
  expect(violations).toEqual([]);
  await page.evaluate(() => { const img = new Image(); img.src = 'https://csp-check.invalid/x.png'; });
  await expect.poll(() => violations.filter(v => v.blocked.startsWith('https://csp-check.invalid')).length).toBe(1);
  expect(violations[0]).toMatchObject({directive: 'img-src', disposition: 'report'});
  // 보고만 하므로 화면은 그대로 동작한다.
  await expect(page.locator('#appView')).toBeVisible();
});

// OPS1 2단계 첫 판: 스크립트 쪽은 실제로 막힌다(끼워 넣은 인라인 스크립트·on…= 속성이 돌지 않음). 화면은 그대로 동작한다.
test('막는 장치 확인: 정책 밖 인라인 스크립트는 막히고(enforce) 화면은 그대로', async ({page}) => {
  const {violations} = await boot(page, 412, 915);
  expect(violations).toEqual([]);
  await page.evaluate(() => {
    const s = document.createElement('script'); s.textContent = 'window.__cspInlineRan = true;'; document.head.append(s);
    const b = document.createElement('img'); b.setAttribute('onerror', 'window.__cspAttrRan = true'); b.src = 'data:,x'; document.body.append(b);
  });
  await expect.poll(() => violations.filter(v => v.disposition === 'enforce').map(v => v.directive).sort()).toEqual(['script-src-attr', 'script-src-elem']);
  expect(await page.evaluate(() => [window.__cspInlineRan === true, window.__cspAttrRan === true])).toEqual([false, false]);
  await expect(page.locator('#appView')).toBeVisible();
});

async function walk(page, watch) {
  const {violations, served} = watch;
  expect(served).toEqual(expect.arrayContaining(['/app/', '/app/login/']));
  const opened = [], missed = [];
  for (const view of VIEWS) {
    try {
      // 라우터는 세션 확인 뒤 loader가 불러온다. 다 뜬 뒤에 메뉴를 연다.
      await page.waitForFunction(() => !!window.KPTURouter?.go && !!document.querySelector('#appView.kptu-ui-ready'), null, {timeout: 15000});
      await page.evaluate(v => window.KPTURouter.go(v), view);
      await page.waitForFunction(v => window.KPTURouter?.current === v && window.KPTUViewLoader?.isLoaded?.(v) !== false
        && !!document.querySelector('#appView .view-panel:not(.hidden)'), view, {timeout: 15000});
      await page.waitForTimeout(1200);
      opened.push(view);
    } catch (error) {
      missed.push(`${view}: ${page.url()} ${String(error?.message || error).split('\n')[0].slice(0, 120)}`);
    }
  }
  const lines = violations.map(v => `${v.page} ${v.directive} ${v.blocked} ${v.source} ${v.sample}`.trim());
  // 한 번에 둘 다 보이게: 열리지 않은 메뉴와 CSP 위반(막는 정책·보고 전용 정책 모두).
  expect({missed, violations: lines}).toEqual({missed: [], violations: []});
  expect(opened).toEqual(VIEWS);
}

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}px: 로그인과 ${VIEWS.length}개 메뉴를 한 바퀴 여는 동안 CSP 위반 0개`, async ({page}) => {
    test.setTimeout(900000);
    await walk(page, await boot(page, width, height));
  });
}

// #3646 CSP 2-2단계 준비: 다음에 켤 막는 정책(스타일·연결·영상·글꼴·칸막이·manifest·form까지 막기)을 시험 서버에 미리 붙여
// 같은 한 바퀴를 돈다. 위반 0이고 메뉴가 모두 열려야 켤 수 있다. 운영 Worker는 아직 지금 정책을 붙인다(cloudflare/web2-csp.mjs).
test('다음 막는 정책(준비)을 붙이고도 로그인과 메뉴 한 바퀴에 CSP 위반 0개, 정책 밖 연결은 실제로 막힌다', async ({page}) => {
  test.setTimeout(900000);
  const watch = await boot(page, 412, 915, WEB2_ENFORCE_CSP_NEXT);
  await walk(page, watch);
  const blocked = await page.evaluate(() => fetch('https://csp-check.invalid/x').then(() => 'sent', () => 'blocked'));
  expect(blocked).toBe('blocked');
  await expect.poll(() => watch.violations.filter(v => v.disposition === 'enforce' && v.directive === 'connect-src').length).toBeGreaterThan(0);
  await expect(page.locator('#appView')).toBeVisible();
});
