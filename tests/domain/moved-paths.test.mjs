// BRAND-복둥닷컴 ③ '길 끝까지' 시험(docs/design/domain-bokdoong.md 2·3절): 앱을 bokdoong.com으로 옮긴 뒤에도 사람이 실제로 지나는 길이
// 끊기지 않는지, 화면·서버 코드가 만드는 주소를 그대로 받아 진짜 Worker로 끝까지 따라가 본다(주소 하나하나의 답은 bokdoong-router.test.mjs).
// 여기 값은 모두 가짜다. 네트워크는 쓰지 않는다.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import router from '../../cloudflare/bokdoong-router.mjs';
import {BLOG_ORIGIN} from '../../app/blog-app-model.mjs';
import {SHARE_ORIGIN} from '../../app/share-pages-model.mjs';
import {ALLOWED_ORIGINS as SHARE_READERS} from '../../supabase/functions/share-page-read/handler.ts';
import {WEB2_ORIGINS} from '../../supabase/functions/_shared/web-cors.ts';

const read = file => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const NEW = 'https://bokdoong.com', OLD = 'https://workonplus.com';
const BROWSER = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36';
const WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
// 이미 깔린 폰 앱: workonplus.com에서 시작한 첫 판(0.5.17)부터 마지막 판(0.5.72)까지, 플레이 판도.
const OLD_APPS = ['0.5.17', '0.5.70', '0.5.71', '0.5.72'].flatMap(v => [`${WEBVIEW} KPTUAndroid/${v} KPTUVoice`, `${WEBVIEW} KPTUAndroid/${v} WorkOnPlay/1`]);

// 0.5.72까지의 폰 앱이 화면 안에서 하는 일(android-app ShellRules.movedToHome): 다른 앱 주소를 만나면 스스로 workonplus.com으로 바꾼다.
function oldAppAddress(href) {
  const url = new URL(href);
  if (!['nojoplus.com', 'bokdoong.com', 'desk.bokdoong.com', 'work.bokdoong.com'].includes(url.hostname)) return href;
  const root = url.pathname === '/' && url.hostname !== 'work.bokdoong.com';
  if (!root && url.pathname !== '/work/app' && !url.pathname.startsWith('/work/app/')) return href;
  return `${OLD}${root || url.pathname === '/work/app' ? '/work/app/' : url.pathname}${url.search}${url.hash}`;
}

/** 브라우저처럼 연다: 넘김을 끝까지 따라가고 # 뒤를 이어 준다. 같은 주소를 두 번 지나거나 다섯 번 넘게 넘으면 실패. */
async function open(href, {ua = BROWSER, oldApp = false} = {}) {
  const seen = [], pages = [];
  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = input.url || String(input);
    if (!url.includes('asset-manifest.json')) pages.push(url);
    return new Response('<!doctype html><title>page</title>', {headers: {'Content-Type': 'text/html; charset=utf-8'}});
  };
  try {
    for (let now = oldApp ? oldAppAddress(href) : href; ;) {
      assert.ok(!seen.includes(now), `끝없이 돎: ${[...seen, now].join(' → ')}`);
      seen.push(now);
      assert.ok(seen.length <= 5, `너무 많이 넘음: ${seen.join(' → ')}`);
      const response = await router.fetch(new Request(now, {headers: {'User-Agent': ua}}));
      const location = response.headers.get('Location');
      if (!location) {
        const html = await response.text();
        return {url: now, status: response.status, hops: seen.length - 1, seen, pages, notice: /class="go" href="([^"]*)"/.exec(html)?.[1].replaceAll('&amp;', '&') || null};
      }
      const next = new URL(location, now);
      if (!next.hash && !location.includes('#')) next.hash = new URL(now).hash;
      now = oldApp ? oldAppAddress(next.href) : next.href;
    }
  } finally { globalThis.fetch = original; }
}
const isApp = (at, url, hops) => {
  assert.equal(at.status, 200, at.seen.join(' → '));
  assert.equal(at.notice, null, `안내가 아니라 앱: ${at.url}`);
  assert.equal(at.pages.length, 1, at.url);
  assert.equal(at.url, url);
  if (hops !== undefined) assert.equal(at.hops, hops, at.seen.join(' → '));
};

/** 화면의 로그인 코드(app/auth-service.js)를 그 주소에서 돌려, 구글 로그인 뒤 돌아올 주소와 로그인 화면 주소를 얻는다. */
async function signIn(origin, {returnTo, platform = ''} = {}) {
  const window = {KPTURuntime: {config: {url: 'https://auth.example.test', key: 'synthetic'}, login: {begin: async () => ({id: 'synthetic-id', challenge: 'synthetic-challenge'})}}};
  const location = {origin, pathname: '/work/app/', href: returnTo || `${origin}/work/app/`};
  vm.runInContext(read('app/auth-service.js'), vm.createContext({window, location, URL}));
  window.KPTUAuth.nativePlatform = platform;
  const start = new URL(await window.KPTUAuth.googleStart(location.href));
  const back = new URL(start.searchParams.get('redirect_to'));
  back.searchParams.set('code', 'synthetic-code-0123456789'); // 로그인 서버가 붙이는 값
  return {back: back.href, login: window.KPTUAuth.loginUrl(location.href)};
}

test('로그인(브라우저): 새 주소에서 시작해 새 주소로 돌아오고, 코드와 번호가 그대로 남는다', async () => {
  for (const path of ['/work/app/', '/work/app/?view=calendar&day=2027-01-02', '/work/app/save/?url=x']) {
    const {back, login} = await signIn(NEW, {returnTo: NEW + path});
    isApp(await open(login), login, 0);
    isApp(await open(back), back, 0);
    const got = new URL(back);
    assert.equal(got.origin, NEW);
    assert.ok(got.pathname.startsWith('/work/app/'), 'Supabase 돌아올 주소는 늘 /work/app/ 아래');
    assert.equal(got.searchParams.get('lr'), 'synthetic-id');
    assert.equal(got.searchParams.get('code'), 'synthetic-code-0123456789');
  }
});

test('로그인(workonplus.com, 이슈 5561): 이 주소에서 시작해 이 주소로 돌아오고 bokdoong.com을 지나지 않는다', async () => {
  for (const path of ['/work/app/', '/work/app/?view=tasks', '/work/app/save/?url=x']) {
    const {back, login} = await signIn(OLD, {returnTo: OLD + path});
    assert.ok(back.includes('code=') && back.includes('lr='));
    for (const href of [login, back]) { isApp(await open(href), href, 0); assert.equal(new URL(href).origin, OLD); }
  }
});

test('로그인(깔린 옛 폰 앱): 앱 안은 옛 주소 그대로, 폰 브라우저에서 돌아온 화면과 그 스크립트도 옛 주소에서 바로 열린다', async () => {
  for (const [i, ua] of OLD_APPS.entries()) {
    const platform = ua.includes('WorkOnPlay') ? 'android-play' : 'android';
    const {back, login} = await signIn(OLD, {platform});
    isApp(await open(login, {ua, oldApp: true}), login, 0);
    // 구글 로그인은 폰의 브라우저에서 열린다: 앱 표시가 없다.
    const url = new URL(back);
    assert.equal(url.origin + url.pathname, `${OLD}/work/app/native-callback.html`);
    assert.equal(url.searchParams.get('native'), platform);
    isApp(await open(back), back, 0);
    if (i) continue;
    const scripts = [...read('app/native-callback.html').matchAll(/<script src="([^"]+)"/g)].map(m => new URL(m[1], back).href);
    assert.ok(scripts.length >= 2);
    for (const script of scripts) isApp(await open(script), script, 0);
  }
  // 앱으로 돌아온 뒤 앱이 여는 주소(kptuwork://auth → 시작 주소 + 정해진 두 칸)
  for (const ua of OLD_APPS) isApp(await open(`${OLD}/work/app/?handoff=synthetic-code-0123456789&reason=synthetic-id`, {ua, oldApp: true}), `${OLD}/work/app/?handoff=synthetic-code-0123456789&reason=synthetic-id`, 0);
});

test('깔린 옛 폰 앱: 어떤 앱 주소로 들어와도 옛 주소의 앱이 열리고 맴돌지 않으며, 서버가 옛 주소의 저장을 받는다', async () => {
  for (const ua of OLD_APPS) {
    for (const host of ['workonplus.com', 'www.workonplus.com', 'nojoplus.com', 'bokdoong.com', 'desk.bokdoong.com']) {
      isApp(await open(`https://${host}/`, {ua, oldApp: true}), `${OLD}/work/app/`);
      isApp(await open(`https://${host}/work/app/?view=tasks`, {ua, oldApp: true}), `${OLD}/work/app/?view=tasks`);
    }
    isApp(await open('https://work.bokdoong.com/work/app/?view=note', {ua, oldApp: true}), `${OLD}/work/app/?view=note`);
  }
  assert.ok(WEB2_ORIGINS.has(OLD) && WEB2_ORIGINS.has(NEW));
});

test('Claude 연결 동의: Site URL이 옛 값이어도 새 값이어도 새 주소의 동의 화면에 닿고, 로그인하고 와도 요청 번호가 남는다', async () => {
  const consent = `${NEW}/work/app/oauth-consent/?authorization_id=synthetic-request`;
  isApp(await open(consent), consent, 0);
  isApp(await open(consent.replace(NEW, OLD)), consent, 1);
  const {back, login} = await signIn(NEW, {returnTo: consent});
  assert.equal(new URL(login).searchParams.get('return'), consent);
  isApp(await open(login), login, 0);
  isApp(await open(back), back, 0);
  assert.equal(new URL(back).pathname, '/work/app/oauth-consent/');
  assert.equal(new URL(back).searchParams.get('authorization_id'), 'synthetic-request');
});

test('구글 연결: 시작한 주소로 # 뒤 마무리 표까지 돌아온다 — bokdoong.com은 그 주소, workonplus.com은 workonplus.com(이슈 5561)', async () => {
  const drive = read('supabase/functions/public-policy-drive/index.ts');
  const appUrl = /const APP_URL = '([^']+)';/.exec(drive)[1];
  assert.equal(appUrl, `${NEW}/work/app/`);
  assert.match(drive, /const WORKON_ORIGIN = 'https:\/\/workonplus\.com';\nconst WORKON_APP_URL = `\$\{WORKON_ORIGIN\}\/work\/app\/`;/);
  for (const base of [appUrl, `${OLD}/work/app/`]) for (const query of ['view=calendar&google=error&reason=not_finished', 'view=calendar&google=denied', 'view=calendar&google=connected', 'view=library&drive=error&reason=not_finished', 'view=library&drive=connected']) {
    for (const native of ['', '&native=android']) {
      const href = `${base}?${query}${native}#gfin=${'s'.repeat(48)}`;
      isApp(await open(href), href, 0);
    }
  }
  // 마무리(finish)는 연결을 시작한 화면이 부른다.
  const allowed = /const ALLOWED_ORIGINS = new Set\(\[([\s\S]*?)\]\)/.exec(drive)[1];
  for (const origin of [NEW, OLD]) assert.ok(allowed.includes(`'${origin}'`), origin);
});

test('원드라이브 연결: 등록된 돌아올 주소는 하나이고, 시작한 주소의 앱으로 이어진다(이슈 5561: 꼬리 won)', async () => {
  const {odAuthUrlBack} = await import('../../app/diary-onedrive.js');
  const run = href => { let to = ''; const at = new URL(href); vm.runInNewContext(read('app/onedrive-return.js'), {location: {search: at.search, replace: next => { to = new URL(next, at).href; }}, URLSearchParams}); return to; };
  for (const [host, origin, back, tail, view] of [['bokdoong.com', NEW, 'photos', '~photos', 'photos'], ['bokdoong.com', NEW, 'diary', '', 'diary'], ['workonplus.com', OLD, 'photos', '~wonphotos', 'photos'], ['workonplus.com', OLD, 'diary', '~won', 'diary']]) {
    const state = new URL(odAuthUrlBack('https://login.microsoftonline.com/x?state=synthetic', back, host)).searchParams.get('state');
    assert.equal(state, 'synthetic' + tail);
    const page = `${NEW}/work/app/onedrive-return.html?code=synthetic-code&state=${encodeURIComponent(state)}`;
    for (const registered of [NEW, OLD, 'https://desk.bokdoong.com']) {
      const at = await open(page.replace(NEW, registered));
      isApp(at, page);
      const done = run(at.url);
      assert.equal(done, `${origin}/work/app/?view=${view}#onedrive_code=synthetic-code&onedrive_state=synthetic`);
      isApp(await open(done), done, 0);
    }
  }
});

test('공유 링크: 지금까지 나간 모든 모양이 값 그대로 공유 화면에 닿고, 그 주소의 읽기를 서버가 받는다', async () => {
  const token = 'a1'.repeat(32), slug = 'probe-check-abcdefgh';
  for (const href of [
    `${SHARE_ORIGIN}/work/share/?t=${token}`, `https://share.workonplus.com/work/share/?t=${token}`, `https://work.bokdoong.com/work/share/?t=${token}`, `https://work.bokdoong.com/work/share?t=${token}`,
    `${SHARE_ORIGIN}/work/share/?s=${slug}`, `https://share.workonplus.com/work/share/?s=${slug}`, `https://work.bokdoong.com/work/share/?s=${slug}`,
    ...['bokdoong.com', 'workonplus.com', 'nojoplus.com', 'www.workonplus.com', 'www.nojoplus.com'].map(host => `https://${host}/s/${slug}`),
    `https://workonplus.com/work/share/?s=${slug}`, `https://bokdoong.com/work/share/?t=${token}`
  ]) {
    for (const ua of [BROWSER, OLD_APPS.at(-1)]) {
      const at = await open(href, {ua}), url = new URL(at.url);
      assert.equal(at.status, 200, href);
      assert.equal(at.notice, null, href);
      assert.ok(at.hops <= 2, at.seen.join(' → '));
      assert.equal(url.pathname, '/work/share/', href);
      assert.ok([token, slug].includes(url.searchParams.get('t') || url.searchParams.get('s')), href);
      assert.ok(SHARE_READERS.has(url.origin), url.origin);
      assert.ok(!WEB2_ORIGINS.has(url.origin), '공유 화면은 앱과 다른 출처');
    }
  }
});

test('블로그 링크: 옛 주소로 나간 글·게시판이 새 블로그 주소에서 열린다', async () => {
  for (const path of ['/post/0123456789', '/board/0123456789?page=2']) {
    for (const origin of [NEW, BLOG_ORIGIN]) {
      const at = await open(origin + path);
      assert.equal(at.status, 200, path);
      assert.equal(at.url, BLOG_ORIGIN + path);
      assert.equal(at.hops, origin === NEW ? 1 : 0);
    }
  }
  assert.ok(SHARE_READERS.has(BLOG_ORIGIN));
});

test('옛 앱 주소(브라우저): nojoplus.com·www는 workonplus.com의 같은 화면에, 운영자 주소는 bokdoong.com에 닿고 맴돌지 않는다', async () => {
  const query = '?view=calendar&day=2027-01-02';
  for (const [host, to] of [['workonplus.com', OLD], ['www.workonplus.com', OLD], ['nojoplus.com', OLD], ['www.nojoplus.com', OLD], ['desk.bokdoong.com', NEW], ['bokdoong.com', NEW]]) {
    for (const path of ['/', '/work/app', '/work/app/']) {
      const at = await open(`https://${host}${path}${query}`);
      isApp(at.notice ? await open(at.notice) : at, `${to}/work/app/${query}`);
      assert.equal(Boolean(at.notice), /nojoplus/.test(host), host);
    }
  }
  isApp(await open('https://arsenal.bokdoong.com/'), `${NEW}/work/app/?view=arsenal`, 1);
});

test('운영자 주소에서 넘겨 보내는 안내의 단추(이슈 5561): 같은 화면으로, 폰 앱 안에서는 늘 브라우저로 나가는 www로 — 끝은 같은 앱', async () => {
  const {workonUrl} = await import('../../app/other-address-model.mjs');
  const from = `${NEW}/work/app/?view=note&handoff=sealed&code=c&lr=x&google=finish&reason=gfin#gfin=abc`;
  assert.equal(workonUrl(from), `${OLD}/work/app/?view=note`);
  assert.equal(workonUrl(from, {phone: true}), 'https://www.workonplus.com/work/app/?view=note');
  for (const phone of [false, true]) isApp(await open(workonUrl(from, {phone})), `${OLD}/work/app/?view=note`);
});

test('봇 [열기]: 서버 기본값이 새 주소의 앱이고 바로 열린다', async () => {
  const bases = [read('supabase/functions/tg-bot/index.ts'), read('supabase/functions/_shared/tg-bot/core.mjs')].map(code => /appUrl[^\n]*?\|\| ["'](https:[^"']+)["']/.exec(code)[1]);
  for (const base of bases) { assert.equal(base, `${NEW}/work/app/`); isApp(await open(`${base}?view=tasks`), `${base}?view=tasks`, 0); }
});
