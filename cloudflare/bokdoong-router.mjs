import { ccBoardResponse, ccBoardRoute } from './cc-board.mjs';
import { WEB2_CSP, WEB2_ENFORCE_CSP, WEB2_REFERRER_POLICY, WEB2_REPORTING_ENDPOINTS, WEB2_SECURITY_HEADERS, web2CspPage } from './web2-csp.mjs';

// ORGMOVE2: the repository lives in the workonplus organization; Pages answers only on this one address.
const PAGES_ORIGIN = 'https://workonplus.github.io';
const SERVICES = Object.freeze({
  'work.bokdoong.com': { root: '/work/', prefix: '/work/' },
  // Redirect-only since DOMAIN-주소이전 ①-D1: movesToWeb2() sends / and /work/app/** to the app on bokdoong.com.
  'desk.bokdoong.com': { root: '/work/app/', prefix: '/work/app/' },
  // Redirect-only since DOMAIN-아스날주소 (주소 이전 ②-D1): arsenalRedirect() sends every path to the Web2 아스날 menu.
  'arsenal.bokdoong.com': {
    root: '/work/personal/arsenal-match-archive/',
    prefix: '/work/personal/arsenal-match-archive/'
  },
  // BLOG 주소 ①(docs/design/blog.md 6-4 ①, 요청 #3650): the new share address. Only the share page, the few app files it
  // draws with and favicon.svg are answered here (allowedPath); everything else is 404. It is a different origin from the
  // app, so a fault in the page that draws shared writing never reaches the app's sign-in. Links already sent keep opening here.
  'share.workonplus.com': { root: '/work/share/', prefix: '/work/share/' },
  // BRAND-복둥닷컴 ③(docs/design/domain-bokdoong.md): new links are made here. Same allow list, same rules.
  'share.bokdoong.com': { root: '/work/share/', prefix: '/work/share/' }
});

// BRAND-복둥닷컴 ③ (docs/design/domain-bokdoong.md, 사용자 결정 2026-12-29): the app is 복둥닷컴 on bokdoong.com. Web2
// (/work/app/**) is served there with the Web2 rules (HTML freshness, verified immutable ?v= assets, once-per-epoch cache
// clearing, CSP and security headers). desk.bokdoong.com (/ and /work/app/**), work.bokdoong.com/work/app/** and arsenal go
// there in one step with 302 (same path and ?query; the browser keeps the #fragment). The blog that used to be on
// bokdoong.com is on blog.bokdoong.com. Web1 on work is closed (web1Closed()).
// Undo: deploy the previous Worker version (workonplus.com is the app again and bokdoong.com the blog).
const WEB2_HOST = 'bokdoong.com';
const WEB2_ORIGIN = `https://${WEB2_HOST}`;
const WEB2_PREFIX = '/work/app/';
// OPS-기능갈래미리보기: 기능 갈래 미리보기가 구워지는 자리(scripts/build-previews.mjs PREVIEW_DIR).
const PREVIEW_PREFIX = '/work/app/preview/';

// Older app addresses. Every Web2 host also serves about/ and /s/ short addresses itself; www hosts go to their bare host (301).
const NEW_HOST = 'nojoplus.com';
const WORKON_HOST = 'workonplus.com';
const WWW_HOSTS = Object.freeze({ 'www.nojoplus.com': NEW_HOST, 'www.workonplus.com': WORKON_HOST });
const WEB2_HOSTS = Object.freeze(new Set([WEB2_HOST, NEW_HOST, WORKON_HOST]));
const NEW_HOST_KEPT = Object.freeze(['/work/about']);

// The moved notice: one page with one button to the same path and ?query on bokdoong.com. Nothing is fetched from GitHub Pages
// and nothing moves on its own.
//  - nojoplus.com (DOMAIN-workonplus PR-B): / and everything under /work/app/ (pages and files).
//  - workonplus.com (BRAND-복둥닷컴 ③): / and the app's pages (movedPage()). Three groups stay out of it:
//    1. The installed phone app. Versions up to 0.5.72 at least open workonplus.com, and turn every bokdoong.com app address back into the
//       same address on workonplus.com by themselves, so a redirect would go round and round and a notice would shut people out.
//       Requests that carry the app's own User-Agent mark get the app exactly as before, on every path. No version is compared:
//       newer apps open bokdoong.com and do not come here, and a wrong guess about a version would lock a phone out. The mark
//       decides only which public static files are sent; sign-in and data rules live in Supabase and do not look at it.
//    2. Registered return addresses (WORKON_FORWARD and a Google connection return): 302 to the same address on bokdoong.com.
//       The 302 keeps the #fragment, which holds the one-time value that finishes a Google connection (a notice would lose it).
//    3. Files, and native-callback.html (the phone app's sign-in opens it in the phone's browser, without the app's mark). A tab
//       opened before the move keeps loading its screens and saving; the notice appears when it is opened again.
const MOVED_HOSTS = Object.freeze(new Set([NEW_HOST, WORKON_HOST]));
const WORKON_FORWARD = Object.freeze(['/work/app/onedrive-return.html', '/work/app/oauth-consent']);
const CONNECT_RETURN = Object.freeze(['connected', 'error', 'denied']);
const PHONE_APP = /\bKPTUAndroid\/\d{1,4}\.\d{1,4}\.\d{1,4}\b/;

export function phoneApp(request) {
  return PHONE_APP.test(request.headers.get('User-Agent') || '');
}

export function workonForward(host, incoming) {
  if (host !== WORKON_HOST) return false;
  const path = incoming.pathname;
  if (WORKON_FORWARD.some(kept => path === kept || path.startsWith(`${kept}/`))) return true;
  return (path === '/' || path === '/work/app' || path === WEB2_PREFIX)
    && ['google', 'drive'].some(name => CONNECT_RETURN.includes(incoming.searchParams.get(name)));
}

// The addresses a person opens: the app's first page, login/, save/, previews (folders and their index.html). The HWP editor's
// pages are frames of an open tab, not addresses.
function movedPage(path) {
  if (path === '/' || path === '/work/app') return true;
  if (!path.startsWith(WEB2_PREFIX) || path.startsWith('/work/app/hwp-lab/')) return false;
  const last = path.slice(path.lastIndexOf('/') + 1);
  return !last.includes('.') || last === 'index.html';
}

// BLOG ②-b (docs/design/blog.md 5절): the owner's personal blog. Only three addresses draw it: / (boards), /board/<key> and
// /post/<key> (key = 10 lowercase hex). All three answer the same static page (blog/index.html, which asks the share-page-read
// blog path); the address bar stays. The page's own files (blog/ and the few shared app files it imports, listed exactly below
// and pinned by tests/domain/bokdoong-router.test.mjs) are served from Pages.
// BRAND-복둥닷컴 ③: it lives on blog.bokdoong.com, which answers nothing else (its own origin, never the app's). The addresses
// already sent, bokdoong.com/board/<key>, /post/<key> and /post/<key>/preview-image, go to the same address there (blogMove).
export const BLOG_HOST = 'blog.bokdoong.com';
const BLOG_PAGE = '/work/blog/index.html';
const BLOG_KEY_PATH = /^\/(?:board|post)\/[0-9a-f]{10}$/;
export const BLOG_FILES = Object.freeze([
  '/work/blog/index.html', '/work/blog/blog.js', '/work/blog/blog.css', '/work/blog/blog-model.mjs', '/work/favicon.svg',
  '/work/app/theme-tokens.css', '/work/app/sr-blocks.css', '/work/app/ed-doc.css', '/work/app/sr-render.mjs',
  '/work/app/share-pages-model.mjs', '/work/app/ed-schema.mjs', '/work/app/ed-render.mjs', '/work/app/video-embed.mjs'
]);
const BLOG_HEADERS = Object.freeze([
  ['X-Robots-Tag', 'noindex, nofollow, noarchive'], ['Referrer-Policy', 'no-referrer'], ['X-Content-Type-Options', 'nosniff'],
  ['Content-Security-Policy', "frame-ancestors 'none'"], ['Cross-Origin-Resource-Policy', 'same-origin']
]);

export function blogRoute(host, path) {
  if (host !== BLOG_HOST) return null;
  if (path === '/' || BLOG_KEY_PATH.test(path)) return { page: true, upstream: BLOG_PAGE };
  if (BLOG_FILES.includes(path)) return { page: path === BLOG_PAGE, upstream: path };
  return null;
}

// BLOG-미리보기: a post address (/post/<key>) asked by a link-preview bot (Telegram, KakaoTalk, …) gets the same static page
// with og tags for that one post (title, first words, first photo) from share-page-read {blog:'post', post, preview:true}.
// The server applies the same "visible post" check as the blog page, so a hidden/taken-down/unknown post gets the page unchanged.
const BLOG_POST_ONLY = /^\/post\/([0-9a-f]{10})$/;
const BLOG_IMAGE_ONLY = /^\/post\/([0-9a-f]{10})\/preview-image$/;

// 302, not 301: a browser never forgets a 301, and these paths live on the app's own address now.
export function blogMove(host, incoming) {
  if (host !== WEB2_HOST || !(BLOG_KEY_PATH.test(incoming.pathname) || BLOG_IMAGE_ONLY.test(incoming.pathname))) return null;
  return `https://${BLOG_HOST}${incoming.pathname}${incoming.search}`;
}

async function blogResponse(request, route, incoming, previewKey = null) {
  // The page is one static file: no ?query reaches Pages for it. Its scripts and styles keep their ?v= (content hash).
  const originUrl = new URL(route.upstream, PAGES_ORIGIN);
  if (!route.page || route.upstream !== BLOG_PAGE) originUrl.search = incoming.search;
  const pending = fetch(new Request(originUrl, { method: request.method, headers: { Accept: request.headers.get('Accept') || '*/*' }, redirect: 'manual', cache: 'no-store' }));
  const [upstream, info] = await Promise.all([pending, previewKey ? shareInfo({ blog: 'post', post: previewKey }) : null]);
  const headers = new Headers(upstream.headers);
  headers.set('Cache-Control', route.page ? 'no-store' : 'no-cache, must-revalidate');
  headers.delete('Set-Cookie');
  headers.delete('Location');
  for (const [name, value] of BLOG_HEADERS) headers.set(name, value);
  if (route.page) {
    // The address (/board/<key>) is not a file: a missing page file is 404, never a redirect to the app.
    headers.set('Content-Type', 'text/html; charset=utf-8');
  }
  if (info && upstream.status === 200) {
    const html = await upstream.text();
    for (const name of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified']) headers.delete(name);
    return new Response(withBlogPreview(html, info, previewKey), { status: 200, headers });
  }
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status === 200 ? 200 : 404, headers });
}

export function movedNotice(host, path) {
  if (host === WORKON_HOST) return movedPage(path);
  return MOVED_HOSTS.has(host) && (path === '/' || isWeb2Route(path));
}

// One-time sign-in values are never carried by the notice link: ?handoff= (the old phone app's sealed value) and ?code=&lr= (a sign-in
// that was started on the old address in a browser tab). Only the address that started them can finish them, so on bokdoong.com they
// would just show a failed sign-in. Registered return addresses (workonForward) keep every value.
const SIGN_IN_VALUES = Object.freeze(['handoff', 'code', 'lr']);
export function movedTarget(incoming, { keepSignIn = false } = {}) {
  const target = new URL(WEB2_ORIGIN);
  target.pathname = incoming.pathname.startsWith(WEB2_PREFIX) ? incoming.pathname : WEB2_PREFIX;
  target.search = incoming.search;
  if (!keepSignIn) for (const name of SIGN_IN_VALUES) target.searchParams.delete(name);
  return target.href;
}

const MOVED_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// The app's name as people see it. The original is app/brand/faces.mjs NAME; tests/brand-server-name.test.mjs pins this copy to it.
export const APP_NAME = '복둥닷컴';

const MOVED_TEXT = Object.freeze({
  [NEW_HOST]: {
    title: `${APP_NAME}으로 옮겼어요`,
    lines: [`이 앱은 개인용 웹 앱 ${APP_NAME}으로 바뀌어 bokdoong.com에서 계속 쓸 수 있어요. 기록은 그대로이고, 새 주소에서 한 번만 다시 로그인하면 돼요.`,
      '노동조합+는 노조 집행부·조합원 공간 중심으로 바꾸어 다시 출시할 예정이에요.']
  },
  [WORKON_HOST]: {
    title: '주소가 bokdoong.com으로 바뀌었어요',
    lines: [`WORK ON+는 이름이 ${APP_NAME}으로 바뀌어 이제 bokdoong.com에서 써요. 기록은 그대로이고, 새 주소에서 한 번만 다시 로그인하면 돼요.`,
      '폰 앱을 쓰고 있다면 앱을 새 판으로 올려 주세요.']
  }
});

export function movedNoticeHtml(href, host = NEW_HOST) {
  const link = escapeHtml(href);
  const text = MOVED_TEXT[host] || MOVED_TEXT[NEW_HOST];
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta name="robots" content="noindex, nofollow"><meta name="color-scheme" content="light dark">'
    + `<title>${escapeHtml(text.title)}</title><style>`
    + ':root{--bg:#f4f4f2;--card:#fff;--ink:#2b2f33;--sub:#5d646b;--line:#dcdcd8;--btn:#3d4a57;--btn-ink:#fff}'
    + '@media (prefers-color-scheme:dark){:root{--bg:#1d2024;--card:#262a2f;--ink:#e3e5e7;--sub:#a3a9af;--line:#3a3f45;--btn:#4f6072;--btn-ink:#f2f4f6}}'
    + '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 system-ui,-apple-system,"Segoe UI","Noto Sans KR",sans-serif}'
    + 'main{max-width:420px;margin:0 auto;padding:40px 16px}'
    + '.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:18px 16px}'
    + 'h1{font-size:17px;margin:0 0 8px}p{margin:0 0 6px;color:var(--sub)}'
    + 'a.go{display:inline-block;margin-top:10px;padding:7px 14px;border-radius:6px;background:var(--btn);color:var(--btn-ink);text-decoration:none;font-size:14px}'
    + 'a.go:focus-visible{outline:2px solid var(--ink);outline-offset:2px}'
    + '</style></head><body><main><div class="card">'
    + `<h1>${escapeHtml(text.title)}</h1>`
    + text.lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')
    + `<a class="go" href="${link}">bokdoong.com으로 가기</a>`
    + '</div></main></body></html>';
}

function movedNoticeResponse(incoming, host, method) {
  return new Response(method === 'HEAD' ? null : movedNoticeHtml(movedTarget(incoming), host), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Content-Security-Policy': MOVED_CSP,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function web2Host(host) {
  return WEB2_HOSTS.has(host);
}

function web2Path(host, path) {
  return web2Host(host) && path.startsWith(WEB2_PREFIX);
}

function newHostKept(host, path) {
  return web2Host(host) && NEW_HOST_KEPT.some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}

function isWeb2Route(path) {
  return path === '/work/app' || path.startsWith(WEB2_PREFIX);
}

// BUG-공유링크멈춤: the share page (work.bokdoong.com/work/share/) draws with a few files of app/ (styles and the block
// drawing modules). A browser may not load a module script that was redirected to another host, so a 302 on these
// files left the page on "불러오는 중…" forever. They are answered here, from Pages, on the share page's own host.
// Exactly these files; every other /work/app/ address on this host still goes to the Web2 host. Pinned by
// tests/domain/bokdoong-router.test.mjs and tests/share-asset-closure.test.mjs (the list must cover what share.js imports).
export const SHARE_APP_FILES = Object.freeze([
  '/work/app/theme-tokens.css', '/work/app/sr-blocks.css', '/work/app/ed-doc.css', '/work/app/sr-render.mjs',
  '/work/app/share-pages-model.mjs', '/work/app/ed-schema.mjs', '/work/app/ed-render.mjs', '/work/app/video-embed.mjs',
  '/work/app/share-marks.mjs', '/work/app/mark-wrap.mjs', '/work/app/text-highlights-model.mjs'
]);

// The hosts that answer the share page (/work/share/**). Links are made on SHARE_NEW_HOST (BRAND-복둥닷컴 ③); links already sent on
// SHARE_KEPT_HOST keep opening there. On the first host (work.bokdoong.com) people are sent with 301 to the same path and ?query
// on SHARE_NEW_HOST (oldShareMove), while link-preview bots still get the card and its picture there.
export const SHARE_NEW_HOST = 'share.bokdoong.com';
export const SHARE_KEPT_HOST = 'share.workonplus.com';
export const SHARE_OLD_HOST = 'work.bokdoong.com';
const SHARE_PAGE_HOSTS = Object.freeze(new Set([SHARE_NEW_HOST, SHARE_KEPT_HOST]));
export const SHARE_HOSTS = Object.freeze(new Set([SHARE_OLD_HOST, ...SHARE_PAGE_HOSTS]));

// Old share address → the same path and ?query on the new share host (301), for everything under /work/share except the card
// picture. "/work/share" without the slash goes straight to "/work/share/" (GitHub Pages would drop the link value).
export function oldShareMove(host, url) {
  if (host !== SHARE_OLD_HOST) return null;
  if (url.pathname !== '/work/share' && !url.pathname.startsWith('/work/share/')) return null;
  if (url.pathname === SHARE_IMAGE_PATH) return null;
  const target = new URL(url.pathname === '/work/share' ? SHARE_PAGE : url.pathname, `https://${SHARE_NEW_HOST}`);
  target.search = url.search;
  return target.href;
}

export function shareAppFile(host, path) {
  return SHARE_HOSTS.has(host) && SHARE_APP_FILES.includes(path);
}

function movesToWeb2(host, path) {
  if (web2Host(host)) return path === '/' || path === '/work/app';
  if (host === 'desk.bokdoong.com') return path === '/' || isWeb2Route(path);
  if (host === 'work.bokdoong.com') return isWeb2Route(path) && !shareAppFile(host, path);
  return false;
}

// Same path (/ and /work/app become /work/app/) and the same ?query on bokdoong.com. The old phone app stays on workonplus.com.
function web2Redirect(incoming, host) {
  const target = new URL(host === WORKON_HOST ? `https://${WORKON_HOST}` : WEB2_ORIGIN);
  target.pathname = incoming.pathname.startsWith(WEB2_PREFIX) ? incoming.pathname : WEB2_PREFIX;
  target.search = incoming.search;
  return Response.redirect(target.href, 302);
}

// DOMAIN-아스날주소 (주소 이전 ②-D1): every arsenal.bokdoong.com address (/, the old archive page and its files) goes
// with 302 to the Web2 아스날 menu, bokdoong.com/work/app/?view=arsenal. The old archive had one page and no per-match
// addresses or ?query meaning, so there is no closer screen to map to and the old ?query is dropped (it must not choose a
// different Web2 view). The browser keeps the #fragment. Web2 handles sign-in as for any address: a visitor without a
// session goes through the Web2 login screen and comes back to this menu. The favicon above stays until C1.
const ARSENAL_HOST = 'arsenal.bokdoong.com';
const ARSENAL_TARGET = `${WEB2_ORIGIN}${WEB2_PREFIX}?view=arsenal`;

function arsenalRedirect() {
  return new Response(null, { status: 302, headers: { Location: ARSENAL_TARGET, 'Cache-Control': 'no-store' } });
}

// WEB1-페이지삭제 D1 (docs/design/web1-removal-plan.md 0절 4번·4절): Web1 is closed. On work.bokdoong.com every /work/
// path except the kept ones gets one line, "더 이상 운영하지 않는 페이지입니다", with 410 and no-index, and nothing is
// fetched from GitHub Pages. Kept: the share page and favicon.svg it uses, about/ (the Google sign-in consent screen
// links there), personal/ (its own C1), and /work/app/** (already sent to bokdoong.com by movesToWeb2()).
// tests/domain/bokdoong-router.test.mjs pins the kept list. Undo: deploy the previous Worker version.
const WEB1_KEPT = Object.freeze(['/work/share', '/work/about', '/work/personal', '/work/app']);
const WEB1_CLOSED_HTML = '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow">'
  + '<title>운영 종료</title></head><body><p>더 이상 운영하지 않는 페이지입니다.</p></body></html>';

export function web1Closed(host, path) {
  if (host !== 'work.bokdoong.com' || (path !== '/work' && !path.startsWith('/work/'))) return false;
  if (path === '/work/favicon.svg') return false;
  return !WEB1_KEPT.some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}

function web1ClosedResponse(method) {
  return new Response(method === 'HEAD' ? null : WEB1_CLOSED_HTML, {
    status: 410,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive'
    }
  });
}

function allowedPath(host, path) {
  if (host === BLOG_HOST) return false;
  if (SHARE_PAGE_HOSTS.has(host)) {
    return path.startsWith(SERVICES[host].prefix) || SHARE_APP_FILES.includes(path) || path === '/work/favicon.svg';
  }
  if (web2Host(host)) {
    return path === '/favicon.png' || path === '/favicon.ico' || path.startsWith(WEB2_PREFIX) || newHostKept(host, path);
  }
  return Boolean(SERVICES[host] && path.startsWith(SERVICES[host].prefix));
}

function upstreamPath(host, path) {
  if (web2Host(host) && (path === '/favicon.png' || path === '/favicon.ico')) return `/work/personal/portal${path}`;
  return path;
}

// Expected ?v= and SHA-256 per Web2 asset, written into the Pages build output by scripts/build-pages.mjs.
// Fetched fresh from GitHub Pages; reused for a short time so a cold page load fetches it once.
const MANIFEST_URL = `${PAGES_ORIGIN}/work/app/asset-manifest.json`;
const MANIFEST_REUSE_MS = 30000;
let manifestMemo = null;

function loadManifest(now = Date.now()) {
  if (manifestMemo && now - manifestMemo.at < MANIFEST_REUSE_MS) return manifestMemo.promise;
  const promise = fetch(new Request(`${MANIFEST_URL}?t=${now}`, { cache: 'no-store', redirect: 'manual' }))
    .then(response => (response.status === 200 ? response.json() : null))
    .then(data => (data && typeof data.assets === 'object' ? data.assets : null))
    .catch(() => null);
  manifestMemo = { at: now, promise };
  return promise;
}

async function matchesManifest(pathname, version, bytes) {
  const assets = await loadManifest();
  const entry = assets?.[pathname.replace(/^\/work\//, '')];
  if (!entry || !Array.isArray(entry.v) || !entry.v.includes(version)) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === entry.sha256;
}

// LIB-편집열기느림: the HWP editor (app/hwp-lab/rhwp-<version>/, scripts/hwp-lab/rhwp-pin.json) is about 14MB, and
// GitHub Pages gives every file a new ETag on each deploy, so under no-cache every deploy made the next [수정] fetch
// all of it again. Its build files carry a content hash in the name (index-oVYSsgk_.js, rhwp_bg-BkVWMBaR.wasm): a
// name never gets other bytes, so a successful answer for such a name may be kept. HTML, fonts, images and the
// pages around the editor have no hash in the name and keep no-cache. tests/domain/bokdoong-router.test.mjs pins it.
const EDITOR_HASHED_ASSET = /^\/work\/app\/hwp-lab\/rhwp-\d+\.\d+\.\d+\/studio\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(?:js|css|wasm)$/;

export function editorHashedAsset(host, url) {
  return web2Host(host) && !url.search && EDITOR_HASHED_ASSET.test(url.pathname);
}

// Browsers that already hold old bytes as immutable never ask again. Each browser gets one
// Clear-Site-Data: "cache" on its next Web2 page load per epoch; a cookie remembers it was done.
// Raise CACHE_EPOCH (and deploy) to flush every browser once more. The cookie is never forwarded.
const CACHE_EPOCH = '2026-10-17';
const EPOCH_COOKIE = 'kptu_cache_epoch';

function hasCurrentEpoch(request) {
  return (request.headers.get('Cookie') || '').split(';')
    .some(part => part.trim() === `${EPOCH_COOKIE}=${CACHE_EPOCH}`);
}

// GitHub Pages serves HTML with max-age=600 and its CDN may answer an unchanged URL with a copy up
// to 10 minutes old, so a fresh deploy would stay invisible to page loads and to app/version-notice.js
// (which fetches /work/app/index.html). For Web2 HTML only (bokdoong.com/work/app/), the Worker appends a value that changes
// every 15 seconds to the Pages URL (like ?t= for the manifest). The visitor's URL, the response
// headers and the edge cache key are unchanged; ?v= assets never get it.
const FRESH_PARAM = '__fresh';
const FRESH_WINDOW_MS = 15000;

function web2Document(host, url) {
  return web2Path(host, url.pathname)
    && !url.searchParams.has('v')
    && (url.pathname.endsWith('/') || /\.html$/i.test(url.pathname));
}

function withFreshness(search, now = Date.now()) {
  const value = `${FRESH_PARAM}=${Math.floor(now / FRESH_WINDOW_MS)}`;
  return search && search !== '?' ? `${search}&${value}` : `?${value}`;
}

function withoutFreshness(url) {
  if (url.searchParams.has(FRESH_PARAM)) url.searchParams.delete(FRESH_PARAM);
}

// SHARE-미리보기제목: link-preview bots (Telegram, KakaoTalk, …) do not run JS and never send what is after #, so a share
// link that should show its page title is /work/share/?t=<link value>. For that address only, and only when the
// request comes from a known preview bot, the Worker asks share-page-read (POST body, never the address) for the
// page and puts its title, HTML-escaped, into og:title/twitter:title/<title>. Nothing else from the page is used.
// Any other case (not a bot, malformed value, unknown/expired/off/draft link, error, slow lookup) gets the shared
// card unchanged, so a preview never tells whether a link exists. The link value is never sent to GitHub Pages,
// never logged (no console calls; Workers Logs are off in wrangler.toml) and these responses are never cached.
const SHARE_PAGE = '/work/share/';
const SHARE_READ_URL = 'https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/share-page-read';
// SHR1(#3717): Supabase runs an Edge Function in the region closest to its caller. Link-preview fetchers (Telegram's are in
// Europe) reach a Worker near them, so without this the function ran far from the database (ap-northeast-2) and its
// several database round trips passed the time limit: the card fell back to the shared one. The Worker (a server, no
// CORS) asks for the database's region on every lookup. Browsers are unchanged (a custom header would need a preflight).
const SHARE_READ_HEADERS = Object.freeze({ 'Content-Type': 'application/json', 'x-region': 'ap-northeast-2' });
const SHARE_TOKEN = /^[0-9a-f]{64}$/;
// SHARE-보관함·HTML공유: short address = name (a-z 0-9, single hyphens, 2-40) + "-" + 8 letters the DB made (no l·o·0·1).
// Sent as bokdoong.com/s/<it>; people are sent (302) to the share page on its own host (not the Web2 host), preview bots get the card here.
const SHARE_SLUG = /^(?=[a-z0-9-]{11,49}$)[a-z0-9]+(?:-[a-z0-9]+)*-[a-km-np-z2-9]{8}$/;
const SHORT_PREFIX = '/s/';
export function shortSlugOf(path) {
  if (!path.startsWith(SHORT_PREFIX)) return null;
  const slug = path.slice(SHORT_PREFIX.length).replace(/\/$/, '');
  return SHARE_SLUG.test(slug) && slug.slice(0, -9).length >= 2 ? slug : null;
}
// The lookup's time limit, one value for every card (?t=, ?s=, /s/<short>, board links, blog posts). Measured 2026-12-31:
// 2134 ms for the first call after the function had slept, then 305-379 ms. The old 2000 ms cut the first call off, so the
// first card was the shared one and the collector kept it. 4000 ms is that measured first call plus about 1.9 s for a slower
// wake-up. It is not longer because collectors give up too (their limits are not published as one number), and past that
// point no card at all would be shown. A "no" (closed, expired, unknown link) is still answered the moment it arrives.
export const SHARE_TITLE_TIMEOUT_MS = 4000;
export const SHARE_IMAGE_TIMEOUT_MS = 3500;
const SHARE_IMAGE_MAX_BYTES = 1500000;
const SHARE_IMAGE_PATH = '/work/share/preview-image';
const SHARE_DESC_MAX = 120;
const SHARE_READ_MAX_CHARS = 600000;
const SHARE_TITLE_MAX = 80;
// Link-preview fetchers only. Search engine crawlers are left out on purpose (the page is noindex).
const PREVIEW_BOT = /TelegramBot|kakaotalk-scrap|facebookexternalhit|Facebot|Twitterbot|Slackbot|Discordbot|WhatsApp|LinkedInBot|SkypeUriPreview|line-poker|Iframely|Embedly|redditbot|vkShare|Yeti|Pinterestbot|MattermostBot|Mastodon|Bluesky|Cardyb/i;

// Line breaks and other white space become one space, remaining control characters are dropped, and a long title is cut
// to SHARE_TITLE_MAX characters (by code point) with "…". Empty after cleaning = no title (the shared card).
export function cleanShareTitle(raw) {
  const flat = String(raw).replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim();
  if (!flat) return null;
  const chars = Array.from(flat);
  return chars.length > SHARE_TITLE_MAX ? chars.slice(0, SHARE_TITLE_MAX - 1).join('').trimEnd() + '…' : flat;
}

function shareTokenOf(url) {
  const values = url.searchParams.getAll('t');
  return values.length === 1 && SHARE_TOKEN.test(values[0]) ? values[0] : null;
}
// What the preview lookup asks for: {token} from ?t= or {slug} from ?s= (exactly one, well formed), else null.
function shareAskOf(url) {
  const token = shareTokenOf(url);
  if (token) return { token };
  const values = url.searchParams.getAll('s');
  if (url.searchParams.has('t') || values.length !== 1) return null;
  return shortSlugOf(SHORT_PREFIX + values[0]) ? { slug: values[0] } : null;
}

function previewBot(request) {
  return PREVIEW_BOT.test(request.headers.get('User-Agent') || '');
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

// Resolves to {title, description?, image?} or null; never rejects and never waits longer than SHARE_TITLE_TIMEOUT_MS.
// ask is {token} or {slug}; preview:true asks for the title, the first sentence(s) as plain text and whether a first photo
// exists (an HTML page can be 5MB, a note can hold many photos: neither is sent).
function shareInfo(ask, timeoutMs = SHARE_TITLE_TIMEOUT_MS) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs);
  });
  const lookup = (async () => {
    const response = await fetch(new Request(SHARE_READ_URL, {
      method: 'POST',
      headers: SHARE_READ_HEADERS,
      body: JSON.stringify({ ...ask, preview: true }),
      redirect: 'manual',
      signal: controller.signal
    }));
    if (response.status !== 200) return null;
    if (Number(response.headers.get('Content-Length')) > SHARE_READ_MAX_CHARS) return null;
    const text = await response.text();
    if (text.length > SHARE_READ_MAX_CHARS) return null;
    const data = JSON.parse(text);
    if (!data || data.ok !== true || !data.page || typeof data.page.title !== 'string') return null;
    const title = cleanShareTitle(data.page.title);
    if (!title) return null;
    return {
      title,
      description: typeof data.page.description === 'string' ? cleanShareDescription(data.page.description) : null,
      image: data.page.image === true
    };
  })().catch(() => null);
  return Promise.race([lookup, timeout]).finally(() => clearTimeout(timer));
}

// Same cleaning as the title, with the description's own length limit (about 120 characters, "…" when cut).
export function cleanShareDescription(raw) {
  const flat = String(raw).replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim();
  if (!flat) return null;
  const chars = Array.from(flat);
  return chars.length > SHARE_DESC_MAX ? chars.slice(0, SHARE_DESC_MAX - 1).join('').trimEnd() + '…' : flat;
}

// info = {title, description?, image?}; ask = {token}|{slug} decides the (token-checked) picture address.
export function withSharePreview(html, info, ask, host = 'work.bokdoong.com') {
  const safe = escapeHtml(info.title);
  // Replacement functions, so "$&" and similar in a title stay literal.
  let out = html
    .replace(/<meta property="og:title" content="[^"]*">/, () => `<meta property="og:title" content="${safe}">`)
    .replace(/<meta name="twitter:title" content="[^"]*">/, () => `<meta name="twitter:title" content="${safe}">`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${safe} · 공유 페이지</title>`)
    // The shared og:url would let a preview service merge every link into one card.
    .replace(/<meta property="og:url" content="[^"]*">\n?/, '');
  const extra = [];
  if (info.description) {
    const d = escapeHtml(info.description);
    extra.push(`<meta name="description" content="${d}">`, `<meta property="og:description" content="${d}">`, `<meta name="twitter:description" content="${d}">`);
  }
  if (info.image) {
    const query = ask.token ? `t=${ask.token}` : `s=${ask.slug}`;
    // The picture is answered on the share host the card was asked on (SHARE_HOSTS), never on another host.
    const src = escapeHtml(`https://${SHARE_HOSTS.has(host) ? host : 'work.bokdoong.com'}${SHARE_IMAGE_PATH}?${query}`);
    // The shared icon (512px) and its size are replaced; the real size is unknown, so none is claimed.
    out = out
      .replace(/<meta property="og:image" content="[^"]*">/, () => `<meta property="og:image" content="${src}">`)
      .replace(/<meta property="og:image:width" content="[^"]*">\n?/, '')
      .replace(/<meta property="og:image:height" content="[^"]*">\n?/, '')
      .replace(/<meta name="twitter:card" content="[^"]*">/, () => '<meta name="twitter:card" content="summary_large_image">');
    extra.push(`<meta name="twitter:image" content="${src}">`, `<meta property="og:image:alt" content="${safe}">`);
  }
  return extra.length ? out.replace('</head>', () => extra.join('\n') + '\n</head>') : out;
}

// The one photo for the card: the Worker asks share-page-read (image:true, POST body) and relays the bytes. Nothing else:
// no storage address, no file id. Resolves to {bytes, type} or null (any problem, slow lookup, too big, not a picture).
async function shareImage(ask, timeoutMs = SHARE_IMAGE_TIMEOUT_MS) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs);
  });
  const lookup = (async () => {
    const response = await fetch(new Request(SHARE_READ_URL, {
      method: 'POST',
      headers: SHARE_READ_HEADERS,
      body: JSON.stringify({ ...ask, image: true }),
      redirect: 'manual',
      signal: controller.signal
    }));
    if (response.status !== 200) return null;
    const type = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return null;
    if (Number(response.headers.get('Content-Length')) > SHARE_IMAGE_MAX_BYTES) return null;
    const bytes = await response.arrayBuffer();
    return bytes.byteLength > 0 && bytes.byteLength <= SHARE_IMAGE_MAX_BYTES ? { bytes, type } : null;
  })().catch(() => null);
  return Promise.race([lookup, timeout]).finally(() => clearTimeout(timer));
}

const SHARE_IMAGE_NOT_FOUND = () => new Response('Not found', { status: 404, headers: {
  'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' } });

// work.bokdoong.com/work/share/preview-image?t=…|?s=… : the card's photo. Without a well-formed link value nothing is
// looked up; with an unknown/off/expired/draft link or a page without a photo the answer is the same 404.
async function sharePreviewImage(request, incoming) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return SHARE_IMAGE_NOT_FOUND();
  const ask = shareAskOf(incoming);
  if (!ask) return SHARE_IMAGE_NOT_FOUND();
  const image = await shareImage(ask);
  if (!image) return SHARE_IMAGE_NOT_FOUND();
  return new Response(request.method === 'HEAD' ? null : image.bytes, { status: 200, headers: {
    'Content-Type': image.type, 'Content-Length': String(image.bytes.byteLength),
    'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' } });
}

async function sharePreview(originUrl, init, ask, host) {
  const [upstream, info] = await Promise.all([fetch(new Request(originUrl, init)), shareInfo(ask)]);
  const headers = new Headers(upstream.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('Referrer-Policy', 'no-referrer');
  if (upstream.status !== 200 || !/^text\/html\b/i.test(headers.get('Content-Type') || '')) {
    return new Response(upstream.body, { status: upstream.status, headers });
  }
  const html = await upstream.text();
  for (const name of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified']) headers.delete(name);
  return new Response(info ? withSharePreview(html, info, ask, host) : html, { status: 200, headers });
}

// info = {title, description?, image?}. The blog page has no card tags of its own, so they are added (HTML-escaped).
export function withBlogPreview(html, info, key) {
  const safe = escapeHtml(info.title);
  const page = `https://${BLOG_HOST}/post/${key}`;
  const tags = [
    '<meta property="og:type" content="article">', '<meta property="og:locale" content="ko_KR">',
    `<meta property="og:title" content="${safe}">`, `<meta name="twitter:title" content="${safe}">`,
    `<meta property="og:url" content="${page}">`
  ];
  if (info.description) {
    const d = escapeHtml(info.description);
    tags.push(`<meta name="description" content="${d}">`, `<meta property="og:description" content="${d}">`, `<meta name="twitter:description" content="${d}">`);
  }
  if (info.image) {
    const src = escapeHtml(`${page}/preview-image`);
    tags.push('<meta name="twitter:card" content="summary_large_image">', `<meta property="og:image" content="${src}">`,
      `<meta name="twitter:image" content="${src}">`, `<meta property="og:image:alt" content="${safe}">`);
  } else tags.push('<meta name="twitter:card" content="summary">');
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${safe}</title>`)
    .replace('</head>', () => tags.join('\n') + '\n</head>');
}

// blog.bokdoong.com/post/<key>/preview-image: the card's photo for one blog post. Same 404 for every "no".
async function blogPreviewImage(request, key) {
  const image = request.method === 'GET' || request.method === 'HEAD' ? await shareImage({ blog: 'post', post: key }) : null;
  if (!image) return SHARE_IMAGE_NOT_FOUND();
  return new Response(request.method === 'HEAD' ? null : image.bytes, { status: 200, headers: {
    'Content-Type': image.type, 'Content-Length': String(image.bytes.byteLength),
    'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' } });
}

export function resetManifestMemo() {
  manifestMemo = null;
}

export default {
  async fetch(request, env, context) {
    const incoming = new URL(request.url);
    const host = incoming.hostname.toLowerCase();
    const wwwTarget = Object.hasOwn(WWW_HOSTS, host) ? WWW_HOSTS[host] : null;
    if (!SERVICES[host] && !web2Host(host) && host !== BLOG_HOST && !wwwTarget) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    if (wwwTarget) {
      // Same path and ?query on the bare host in one step (http is upgraded at the same time); the browser keeps #.
      const target = new URL(incoming.pathname + incoming.search, `https://${wwwTarget}`);
      return Response.redirect(target.href, 301);
    }
    if (incoming.protocol !== 'https:') {
      incoming.protocol = 'https:';
      return Response.redirect(incoming.href, 301);
    }
    // CC-현황판주소(요청 #4218): work.bokdoong.com/cc-board — GitHub 공개 자료로 그리는 개발 현황판(cc-board.mjs, Pages로 가지 않음).
    const ccBoard = ccBoardRoute(host, incoming.pathname);
    if (ccBoard) return ccBoardResponse(request, ccBoard, env, context);
    if (incoming.pathname === '/favicon.ico' && host === ARSENAL_HOST) {
      const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#a5232a"/><text x="16" y="23" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="22" font-weight="700">A</text></svg>';
      return new Response(request.method === 'HEAD' ? null : icon, {
        headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
      });
    }
    if (host === ARSENAL_HOST) return arsenalRedirect();
    const oldPhoneApp = host === WORKON_HOST && phoneApp(request);
    if (!oldPhoneApp && workonForward(host, incoming)) {
      return new Response(null, { status: 302, headers: {
        Location: movedTarget(incoming, { keepSignIn: true }), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
    }
    const movedBlog = blogMove(host, incoming);
    if (movedBlog) {
      return new Response(null, { status: 302, headers: {
        Location: movedBlog, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
    }
    const blogImage = host === BLOG_HOST && !incoming.search ? BLOG_IMAGE_ONLY.exec(incoming.pathname) : null;
    if (blogImage) return blogPreviewImage(request, blogImage[1]);
    const blog = blogRoute(host, incoming.pathname);
    const blogBot = blog && request.method === 'GET' && !incoming.search && previewBot(request) ? BLOG_POST_ONLY.exec(incoming.pathname) : null;
    if (blog) return blogResponse(request, blog, incoming, blogBot ? blogBot[1] : null);
    if (!oldPhoneApp && movedNotice(host, incoming.pathname)) return movedNoticeResponse(incoming, host, request.method);
    if (movesToWeb2(host, incoming.pathname)) return web2Redirect(incoming, host);
    if (incoming.pathname === '/' && SERVICES[host]) {
      incoming.pathname = SERVICES[host].root;
      return Response.redirect(incoming.href, 302);
    }
    if ((web2Host(host) || host === 'desk.bokdoong.com') && incoming.pathname.startsWith('/work/') && !isWeb2Route(incoming.pathname)
      && !newHostKept(host, incoming.pathname)) {
      incoming.hostname = 'work.bokdoong.com';
      return Response.redirect(incoming.href, 302);
    }
    // SHARE-보관함·HTML공유: bokdoong.com/s/<short address>. A malformed one is 404 (nothing is looked up).
    if (web2Host(host) && incoming.pathname.startsWith(SHORT_PREFIX)) {
      const slug = shortSlugOf(incoming.pathname);
      if (!slug || incoming.search) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
      if (request.method === 'GET' && previewBot(request)) {
        return sharePreview(new URL(SHARE_PAGE, PAGES_ORIGIN), { method: 'GET', headers: { Accept: 'text/html' }, redirect: 'manual', cache: 'no-store' }, { slug }, SHARE_NEW_HOST);
      }
      return new Response(null, { status: 302, headers: {
        Location: `https://${SHARE_NEW_HOST}${SHARE_PAGE}?s=${slug}`,
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
    }
    if (SHARE_HOSTS.has(host) && incoming.pathname === SHARE_IMAGE_PATH) return sharePreviewImage(request, incoming);
    const moved = oldShareMove(host, incoming);
    const oldCard = moved && incoming.pathname === SHARE_PAGE && request.method === 'GET' && shareAskOf(incoming) && previewBot(request);
    if (moved && !oldCard) {
      return new Response(null, { status: 301, headers: { Location: moved, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
    }
    const sharePage = SHARE_HOSTS.has(host) && incoming.pathname === SHARE_PAGE;
    if (SHARE_HOSTS.has(host) && incoming.pathname === '/work/share' && (incoming.searchParams.has('t') || incoming.searchParams.has('s'))) {
      // GitHub Pages would add the slash but drop the link value (it is never sent there).
      incoming.pathname = SHARE_PAGE;
      return Response.redirect(incoming.href, 301);
    }
    if (web1Closed(host, incoming.pathname)) return web1ClosedResponse(request.method);
    if (!allowedPath(host, incoming.pathname)) return new Response('Not found', { status: 404 });

    const originUrl = new URL(upstreamPath(host, incoming.pathname), PAGES_ORIGIN);
    const freshDocument = web2Document(host, incoming);
    originUrl.search = freshDocument ? withFreshness(incoming.search) : incoming.search;
    const shareAsk = sharePage ? shareAskOf(incoming) : null;
    // The share page is one static file: nothing after ? is needed by Pages, and it may hold a link value.
    if (sharePage) originUrl.search = '';
    const headers = new Headers();
    for (const name of ['Accept', 'Accept-Language', 'If-None-Match', 'If-Modified-Since', 'Range']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const versionedAsset = web2Path(host, incoming.pathname)
      && incoming.searchParams.has('v')
      && !incoming.pathname.endsWith('/sw.js')
      && /\.(?:m?js|css|svg|png|ico|webp)$/i.test(incoming.pathname);
    const edgeCacheable = versionedAsset
      && request.method === 'GET'
      && !headers.has('Range');
    if (edgeCacheable) {
      // A browser holding an unverified no-cache copy revalidates; answer with the full,
      // verified body so it can be promoted to immutable instead of revalidating forever.
      headers.delete('If-None-Match');
      headers.delete('If-Modified-Since');
    }
    const edgeCache = edgeCacheable ? globalThis.caches?.default : undefined;
    const cacheKey = new Request(incoming.href);
    if (edgeCache) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        // 이 헤더를 붙이기 전에 저장된 판에도 같은 헤더를 붙여 돌려준다(저장본은 그대로).
        const hit = new Response(cached.body, cached);
        for (const [name, value] of WEB2_SECURITY_HEADERS) hit.headers.set(name, value);
        return hit;
      }
    }
    if (shareAsk && request.method === 'GET' && previewBot(request)) {
      // The bot gets the full page every time: no conditional or partial answers to rewrite.
      for (const name of ['If-None-Match', 'If-Modified-Since', 'Range']) headers.delete(name);
      return sharePreview(originUrl, { method: 'GET', headers, redirect: 'manual', cache: 'no-store' }, shareAsk, host);
    }
    const upstream = await fetch(new Request(originUrl, {
      method: request.method,
      headers,
      redirect: 'manual',
      cache: 'no-store'
    }));
    const responseHeaders = new Headers(upstream.headers);
    if (web2Host(host) && upstream.ok) {
      if (incoming.pathname === '/favicon.png') responseHeaders.set('Content-Type', 'image/png');
      if (incoming.pathname === '/favicon.ico') responseHeaders.set('Content-Type', 'image/x-icon');
    }
    // HTML, unversioned assets and unverified versioned assets must revalidate so deployments stay current.
    // A versioned Web2 asset is immutable in the browser and the edge only when its bytes match
    // app/asset-manifest.json for this exact ?v=; old bytes served while a deploy propagates are never pinned.
    let body = upstream.body;
    let immutableAsset = false;
    if (edgeCacheable && upstream.status === 200) {
      body = await upstream.arrayBuffer();
      immutableAsset = await matchesManifest(incoming.pathname, incoming.searchParams.get('v'), body);
    }
    // A 304 confirms the browser already holds this name's only bytes, so it may keep them too. Errors never are kept.
    const editorAsset = request.method === 'GET'
      && (upstream.status === 200 || upstream.status === 304)
      && editorHashedAsset(host, incoming);
    responseHeaders.set(
      'Cache-Control',
      immutableAsset || editorAsset ? 'public, max-age=31536000, immutable' : (sharePage && incoming.search ? 'no-store' : 'no-cache, must-revalidate')
    );
    const location = responseHeaders.get('Location');
    if (location) {
      const target = new URL(location, originUrl);
      // Only the Pages address is rewritten to this host; any other origin is passed as is (unchanged).
      if (target.origin === PAGES_ORIGIN && allowedPath(host, target.pathname)) {
        target.hostname = host;
        if (freshDocument) withoutFreshness(target);
        responseHeaders.set('Location', target.href);
      }
    }
    const webPage = web2Path(host, incoming.pathname)
      && request.method === 'GET'
      && upstream.status === 200
      && /^text\/html\b/i.test(responseHeaders.get('Content-Type') || '');
    if (webPage && !hasCurrentEpoch(request)) {
      responseHeaders.set('Clear-Site-Data', '"cache"');
      responseHeaders.append('Set-Cookie', `${EPOCH_COOKIE}=${CACHE_EPOCH}; Path=/work/app/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax`);
    }
    // SEC-보안헤더: bokdoong.com의 Web2 응답(화면·파일·오류 모두)에 끼워 넣기 금지·형식 추측 금지를 붙인다.
    if (web2Path(host, incoming.pathname)) {
      for (const [name, value] of WEB2_SECURITY_HEADERS) responseHeaders.set(name, value);
    }
    // OPS-기능갈래미리보기: 기능 갈래 미리보기(/work/app/preview/**)는 화면·파일 모두 검색 제외(HTML 안 noindex와 같은 뜻, 파일까지).
    if (web2Path(host, incoming.pathname) && incoming.pathname.startsWith(PREVIEW_PREFIX)) {
      responseHeaders.set('X-Robots-Tag', 'noindex, nofollow');
    }
    // SEC-Web2CSP: Web2 첫 화면·로그인 화면에만 보고 전용 CSP(정책 전체)와 Referrer-Policy. 304에도 붙여 저장된 헤더를 갱신한다.
    // OPS1(#3646) 2단계: 같은 두 화면의 막는 CSP는 WEB2_ENFORCE_CSP(스크립트·스타일·글꼴·form, frame-ancestors 포함)로 바꾼다(위 frame-ancestors 한 줄을 대신함).
    if (web2Path(host, incoming.pathname) && web2CspPage(incoming.pathname) && (upstream.status === 200 || upstream.status === 304)) {
      responseHeaders.set('Content-Security-Policy', WEB2_ENFORCE_CSP);
      responseHeaders.set('Content-Security-Policy-Report-Only', WEB2_CSP);
      // 보고 받는 곳(I-5): 보고 전용 정책의 report-to 이름이 가리키는 주소.
      responseHeaders.set('Reporting-Endpoints', WEB2_REPORTING_ENDPOINTS);
      responseHeaders.set('Referrer-Policy', WEB2_REFERRER_POLICY);
    }
    const response = new Response(body, { status: upstream.status, headers: responseHeaders });
    if (immutableAsset && edgeCache) {
      const stored = edgeCache.put(cacheKey, response.clone());
      if (context?.waitUntil) context.waitUntil(stored); else await stored;
    }
    return response;
  }
};
