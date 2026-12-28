// SEC-Web2CSP 1단계(보고만 하기): 운영 Worker(cloudflare/bokdoong-router.mjs)가 Web2 첫 화면·로그인 화면에 붙이는
// Content-Security-Policy-Report-Only 헤더(cloudflare/web2-csp.mjs)와, OPS1(#3646) 2단계의 막는 헤더(WEB2_ENFORCE_CSP)를
// 시험 서버 응답에도 똑같이 붙이고, 로그인 → 13개 메뉴를 한 바퀴 여는 동안 CSP 위반(securitypolicyviolation)이 0개인지 본다. 가짜 서버(filter-chip-fixture)만 쓴다.
// 파일 이름은 시험 고르기(scripts/ci/e2e-select.mjs) 대응을 바꾸지 않으려고 그대로 둔다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {baseState, mockApp, signIn} from './helpers/filter-chip-fixture.mjs';
import {start as startFiles, openFiles, treeGo, enterRow} from './helpers/files-server.mjs';
import {WEB2_ENFORCE_CSP, WEB2_ENFORCE_CSP_NEXT, WEB2_REFERRER_POLICY, web2Csp, web2CspPage} from '../../cloudflare/web2-csp.mjs';

// 운영과 같은 정책이되, 보고 받는 주소만 시험 서버로 바꾼다(위반을 일부러 일으키는 시험이 운영 Edge로 보고를 보내지 않게).
const WEB2_CSP = web2Csp(`${appOrigin}/__csp-report-test`);

// HOME-업무일지홈: 업무일지는 홈(home)이라 따로 열지 않는다.
const VIEWS = ['home', 'calendar', 'tasks', 'diary', 'photos', 'basket', 'library', 'meetings', 'team', 'telegram', 'calls', 'hwp', 'arsenal', 'files', 'habits', 'plants', 'wardrobe', 'review', 'reading', 'outside'];
// 운영 Worker가 정책을 붙이는 주소(web2CspPage)를 시험 서버 경로(/app/…)로 옮긴 것.
const cspPage = pathname => web2CspPage('/work' + pathname);

async function withReportOnlyCsp(page, enforce = WEB2_ENFORCE_CSP) {
  const violations = [], served = [];
  await page.exposeFunction('__kptuCspViolation', v => violations.push(v));
  await page.addInitScript(() => {
    addEventListener('securitypolicyviolation', e => {
      window.__kptuCspViolation?.({page: location.pathname || location.href, directive: e.effectiveDirective || e.violatedDirective,
        blocked: e.blockedURI, source: e.sourceFile ? `${e.sourceFile}:${e.lineNumber}` : '', sample: e.sample || '', disposition: e.disposition});
    }, true);
  });
  await page.route(url => url.origin === appOrigin && cspPage(url.pathname), async route => {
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

// 로그인 상태로 열리는 작은 화면 넷도 같은 정책을 받는다: 하던 일을 그대로 하고 위반이 없다.
test('작은 화면 넷(저장 창·연결 동의·폰 앱 복귀·원드라이브 복귀): 정책을 붙여도 그대로 동작하고 위반 0개', async ({page}) => {
  const {violations, served} = await boot(page, 1280, 900);
  const saved = [];
  await page.route('**/rest/v1/app_reading_items**', route => {
    if (route.request().method() !== 'POST') return route.fulfill({status: 200, contentType: 'application/json', body: '[]'});
    const body = route.request().postDataJSON(); saved.push(body.url);
    return route.fulfill({status: 201, contentType: 'application/json', body: JSON.stringify([{id: 'a6900000-0000-4000-8000-000000000009', ...body}])});
  });
  await page.goto(appOrigin + '/app/save/?u=' + encodeURIComponent('https://news.example.com/csp') + '&t=x');
  await page.locator('[data-sv-act="save"]').click();
  await expect(page.locator('[data-sv-msg]')).toHaveText('저장됨 ✓');
  expect(saved).toEqual(['https://news.example.com/csp']);
  await page.goto(appOrigin + '/app/oauth-consent/');
  await expect(page.locator('#mcCard')).toContainText('요청');
  // 열리자마자 스스로 넘어가는 화면이라 이동을 시작만 하고 도착한 곳을 본다.
  await page.evaluate(url => { location.href = url; }, appOrigin + '/app/onedrive-return.html?error=access_denied');
  await page.waitForURL(url => url.pathname === '/app/' && url.searchParams.get('view') === 'diary');
  await expect(page.locator('#appView')).toBeVisible();
  // 폰 앱으로 돌아가는 화면은 곧 앱 주소(intent:)를 부르므로 맨 끝에 연다.
  await page.goto(appOrigin + '/app/native-callback.html?native=android&code=' + 'a'.repeat(36));
  await expect(page.locator('#backToApp')).toBeVisible();
  expect(served).toEqual(expect.arrayContaining(['/app/save/', '/app/oauth-consent/', '/app/native-callback.html', '/app/onedrive-return.html']));
  expect(violations).toEqual([]);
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

// #3646 CSP 다음 판 준비: 다음에 켤 막는 정책(연결·영상/소리·칸막이까지 막기)을 시험 서버에 미리 붙여
// 같은 한 바퀴를 돈다. 운영 Worker는 아직 이들을 막지 않는다(cloudflare/web2-csp.mjs).
test('다음 막는 정책(준비)을 붙이고도 로그인과 메뉴 한 바퀴에 CSP 위반 0개, 정책 밖 연결은 실제로 막힌다', async ({page}) => {
  test.setTimeout(900000);
  const watch = await boot(page, 412, 915, WEB2_ENFORCE_CSP_NEXT);
  await walk(page, watch);
  const blocked = await page.evaluate(() => fetch('https://csp-check.invalid/x').then(() => 'sent', () => 'blocked'));
  expect(blocked).toBe('blocked');
  await expect.poll(() => watch.violations.filter(v => v.disposition === 'enforce' && v.directive === 'connect-src').length).toBeGreaterThan(0);
  await expect(page.locator('#appView')).toBeVisible();
});

// #3646 CSP 2-2단계(켬): 바깥 스타일·글꼴·form 보내기는 실제로 막히고, 그림·연결·칸막이는 보고만 한다(기사 사진·원드라이브·HTML 보기가 끊기지 않게).
test('막는 장치 확인: 바깥 스타일·글꼴·form은 막히고, 그림·연결·칸막이는 보고만 한다', async ({page}) => {
  const {violations} = await boot(page, 412, 915);
  await page.route('https://csp-check.invalid/**', route => route.fulfill({status: 200, headers: {'access-control-allow-origin': '*'},
    contentType: route.request().resourceType() === 'image' ? 'image/svg+xml' : 'text/plain', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'}));
  const result = await page.evaluate(async () => {
    const at = path => `https://csp-check.invalid/${path}`;
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = at('a.css'); document.head.append(link);
    const frame = document.createElement('iframe'); frame.src = at('frame'); document.body.append(frame);
    const font = new FontFace('CspCheck', `url(${at('f.woff2')})`).load().then(() => 'loaded', () => 'blocked');
    const hole = document.createElement('iframe'); hole.name = 'csp-hole'; document.body.append(hole); // form 답은 이 칸으로(첫 화면은 움직이지 않음)
    const form = document.createElement('form'); form.method = 'post'; form.target = 'csp-hole'; form.action = at('form'); document.body.append(form); form.submit();
    const img = new Promise(resolve => { const el = new Image(); el.onload = () => resolve('shown'); el.onerror = () => resolve('blocked'); el.src = at('news.svg'); });
    const sent = fetch(at('data')).then(() => 'sent', () => 'blocked');
    return {font: await font, img: await img, sent: await sent};
  });
  expect(result).toEqual({font: 'blocked', img: 'shown', sent: 'sent'});
  const by = kind => [...new Set(violations.filter(v => v.disposition === kind).map(v => v.directive))].sort();
  await expect.poll(() => by('enforce')).toEqual(['font-src', 'form-action', 'style-src-elem']);
  await expect.poll(() => by('report')).toEqual(expect.arrayContaining(['connect-src', 'frame-src', 'img-src']));
  await expect(page.locator('#appView')).toBeVisible();
});

// 켠 정책으로 [파일] 미리보기의 PDF·한글·사진·동영상이 모두 보이고 위반이 없다(보고 전용 정책 전체의 위반도 0).
test('막는 정책을 붙이고도 PDF·한글·사진·동영상 미리보기가 그대로 보이고 CSP 위반 0개', async ({page}) => {
  const {violations, served} = await withReportOnlyCsp(page);
  const {server} = await startFiles(page, 1440);
  const like = server.items.find(i => i.item_id === 'OD!11');
  server.items.push({...like, item_id: 'OD!40', name: '가짜 영상.mp4', mime: 'video/mp4'},
    {...like, item_id: 'OD!41', name: '가짜 공문.hwp', mime: null});
  await openFiles(page, 1440);
  expect(served).toContain('/app/');
  await treeGo(page, 'od');
  const root = page.locator('#filesRoot'), prev = root.locator('[data-fx-prev]'), row = key => root.locator(`[data-fx-row="${key}"]`);
  await enterRow(page, row('od:OD!1'));
  await row('od:OD!11').click();
  await expect(prev.locator('canvas.fx-page')).toHaveCount(1);
  await row('od:OD!41').click();
  await expect.poll(() => prev.locator('img').evaluateAll(list => list.some(el => el.src.startsWith('blob:') && el.naturalWidth > 0))).toBe(true);
  await row('od:OD!40').click();
  await expect(prev.locator('video[data-fx-media]')).toHaveAttribute('src', /^blob:/);
  await treeGo(page, 'od');
  await enterRow(page, row('od:OD!2'));
  await root.locator('[data-fx-list] [data-fx-photos]').click();
  await row('od:OD!20').click();
  await expect(prev.locator('.fx-pv-imgbox')).toHaveAttribute('data-img-state', 'shown');
  expect(violations).toEqual([]);
});
