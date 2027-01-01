import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {serveWorkerSites} from './helpers/worker-site.mjs';

// 이슈 5561: 실제 주소로 열어 본다(진짜 Worker를 지나 저장소 파일). workonplus.com은 화면 전체가 WORK ON+, bokdoong.com은 운영자의 앱 그대로.
// 전체 기능이 없는 사람이 bokdoong.com에 로그인하면 안내 한 장. 서버(Supabase)는 모두 흉내 내고 값은 지어낸 것이다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', OLD = 'https://workonplus.com/work/app/', NEW = 'https://bokdoong.com/work/app/';
test.use({serviceWorkers: 'block'}); // 서비스 워커는 위 가짜 주소를 지나지 않고 진짜 주소를 부른다
const FULL = ['calls', 'full_app', 'life', 'files'];
const shot = (page, name) => process.env.SHOT_DIR ? page.screenshot({path: `${process.env.SHOT_DIR}/${name}.png`}) : null;
const ready = page => expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
// 화면에 보이거나 읽어 주는 글: 보이는 글자 + 제목·이름표·도움말·칸 안내.
const spoken = page => page.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')].flatMap(el => ['aria-label', 'title', 'placeholder', 'alt'].map(n => el.getAttribute(n) || ''))].join('\n'));

/** 흉내 서버를 붙이고, 같은 로그인으로 그 주소를 연다. */
async function visit(page, href, {width = 1280, features = []} = {}) {
  await page.setViewportSize({width, height: width < 760 ? 844 : 900});
  if (!features.length) asUser(page);
  await openHome(page, {features});
  const session = await page.evaluate(() => window.KPTURuntime.session.read()), hosts = ['workonplus.com', 'bokdoong.com'];
  await serveWorkerSites(page);
  await page.addInitScript(hosts => {
    if (!hosts.includes(location.hostname)) return;
    // 첫 글자부터 본다: 문서가 만들어지는 동안 운영자 이름이 한 번이라도 그려지면 적는다.
    window.__names = new Set();
    new MutationObserver(() => { const text = document.title + ' ' + (document.body?.innerText || ''); for (const n of ['복둥닷컴', 'WORK ON+']) if (text.includes(n)) window.__names.add(n); }).observe(document, {subtree: true, childList: true, characterData: true});
  }, hosts);
  // 두 주소에 같은 사람으로 로그인해 둔다(앱의 세션 쓰는 길 그대로).
  await page.route(url => url.pathname === '/work/app/__start__', route => route.fulfill({contentType: 'text/html', body: '<!doctype html><script src="./runtime-client.js"></script>'}));
  for (const host of hosts) { await page.goto(`https://${host}/work/app/__start__`); await page.evaluate(value => window.KPTURuntime.session.write(value), session); }
  await page.goto(href);
}

for (const width of [412, 690, 1280]) test(`workonplus.com ${width}: 첫 그림부터 메뉴·설정까지 WORK ON+ 이름과 아이콘뿐`, async ({page}) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await visit(page, OLD, {width}); await ready(page);
  expect(new URL(page.url()).hostname).toBe('workonplus.com');
  await expect(page).toHaveTitle(/WORK ON\+/);
  await expect(page.locator('#backupAsk p')).toContainText('WORK ON+에 쓴 기록을');
  await shot(page, `face-home-${width}`);
  const icons = await page.evaluate(() => [...document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],.brand-icon,.head-mark>img,.sidebar-brand>img')].map(el => el.getAttribute('href') || el.getAttribute('src')));
  expect(icons.length).toBeGreaterThan(3); for (const src of icons) expect(src).toMatch(/icons\/workon\/app-icon/);
  for (const [view, opts] of [['basket', {sub: 'note'}], ['calendar'], ['tasks'], ['library'], ['team'], ['profile'], ['profile', {sub: 'backup'}], ['settings'], ['whatsnew'], ['home']]) {
    // 답을 기다리는 약속을 evaluate에 맡기면 브라우저가 그 약속을 치워 드물게 '화면이 새로 열림' 오류로 끝난다(화면은 그대로였다). 시작만 시키고 끝난 표시를 본다.
    await page.evaluate(([v, o]) => { window.__went = ''; void window.KPTUViewLoader.load(v).then(() => { window.KPTURouter.go(v, o || {}); window.__went = v; }); }, [view, opts]);
    await expect.poll(() => page.evaluate(() => window.__went)).toBe(view);
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe(view);
    expect(await spoken(page), view).not.toMatch(/복둥|bokdoong/);
    if (view === 'settings') await expect(page.locator('#settingsView').getByText('앱 아이콘')).toHaveCount(0);
  }
  expect(await page.evaluate(() => [...window.__names])).toEqual(['WORK ON+']);
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  expect([manifest.name, manifest.short_name]).toEqual(['WORK ON+', 'WORK ON+']);
  expect(errors).toEqual([]);
});

test('workonplus.com 업데이트: 받은 소식이 모두 옛 이름 글이면 빈 화면이 아니라 한 줄 안내', async ({page}) => {
  await visit(page, OLD, {width: 412}); await ready(page);
  await page.route(SB + '/rest/v1/rpc/app_update_news_page', route => route.fulfill({json: {items: [{id: 'n1', title: '복둥닷컴 새 소식', lines: ['가상 줄'], sent_at: '2026-12-30T00:00:00Z'}], more: false}}));
  await page.evaluate(() => { void window.KPTUViewLoader.load('whatsnew').then(() => window.KPTURouter.go('whatsnew')); });
  await expect(page.locator('#whatsnewView [data-wait-empty]')).toHaveText('소식이 없어요');
  await expect(page.locator('#whatsnewView .un-item')).toHaveCount(0);
});

test('workonplus.com 로그인 화면: 이름과 소개·처리방침 연결, 구글 로그인 뒤 돌아올 주소가 모두 이 주소', async ({page}) => {
  await page.setViewportSize({width: 412, height: 844});
  await serveWorkerSites(page);
  await page.route(SB + '/**', route => route.fulfill({json: {}}));
  await page.goto(OLD + '?view=tasks');
  await expect(page).toHaveURL(/workonplus\.com\/work\/app\/login\//);
  await expect(page.locator('.login-wordmark')).toHaveText('WORK ON+');
  expect(await spoken(page)).not.toMatch(/복둥|bokdoong/);
  const links = await page.locator('.login-legal a').evaluateAll(list => list.map(a => a.href));
  expect(links).toEqual(['https://workonplus.com/work/about/', 'https://workonplus.com/work/about/privacy/']);
  const back = await page.evaluate(async () => new URL(new URL(await window.KPTUAuth.googleStart(new URL('../?view=tasks', location.href).href)).searchParams.get('redirect_to')));
  expect(new URL(String(back)).origin + new URL(String(back)).pathname).toBe(OLD);
  await shot(page, 'face-login-412');
  await page.goto(links[1]); expect(await spoken(page)).not.toMatch(/복둥|(?<!work\.)bokdoong/);
});

test('운영자가 workonplus.com에 들어와도 막지 않는다(안내 없음)', async ({page}) => {
  await visit(page, OLD + '?view=calendar', {features: FULL}); await ready(page);
  await expect(page.locator('#calendarView')).toBeVisible();
  await expect(page.locator('.other-address')).toHaveCount(0); await expect(page.locator('#backupAsk')).toHaveCount(0);
});

for (const width of [412, 690, 1280]) test(`bokdoong.com에 전체 기능 없는 사람 ${width}: 안내 한 장, 같은 화면의 WORK ON+ 단추`, async ({page}) => {
  await visit(page, NEW + '?view=calendar&handoff=synthetic-sealed-value-000', {width});
  const card = page.locator('.other-address'); await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('이 주소는 쓰지 않아요');
  await expect(card).toContainText('WORK ON+에서 이어서 쓰세요');
  await expect(card.getByRole('link')).toHaveAttribute('href', OLD + '?view=calendar');
  await expect(page.locator('#appView')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await shot(page, `other-address-${width}`);
  await card.getByRole('link').click(); await ready(page);
  expect(new URL(page.url()).hostname).toBe('workonplus.com'); await expect(page.locator('#calendarView')).toBeVisible();
});

test('bokdoong.com의 운영자·기능 목록을 못 읽은 사람: 지금처럼 앱이 열리고 이름도 그대로', async ({page}) => {
  const got = []; page.on('request', r => { if (/other-address|backup-ask\.|icons\/workon/.test(r.url())) got.push(r.url()); });
  await visit(page, NEW, {features: FULL}); await ready(page);
  await expect(page).toHaveTitle(/복둥닷컴/); await expect(page.locator('.other-address')).toHaveCount(0);
  await page.route(SB + '/rest/v1/rpc/app_my_features*', route => route.fulfill({status: 500, json: {}}));
  await page.reload(); await ready(page); await expect(page.locator('.other-address')).toHaveCount(0);
  expect(await spoken(page)).not.toContain('WORK ON+');
  expect(got).toEqual([]);
});
