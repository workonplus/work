import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHash } from 'node:crypto';
import router, { resetManifestMemo } from '../../cloudflare/bokdoong-router.mjs';

async function request(url, { method = 'GET', upstream = new Response('ok'), headers = {} } = {}) {
  const calls = [];
  const fetchInits = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push(input);
    fetchInits.push(init);
    return upstream;
  };
  try {
    const response = await router.fetch(new Request(url, {
      method,
      headers: { Cookie: 'session=private', Authorization: 'Bearer private', ...headers }
    }));
    return { response, calls, fetchInits };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('bokdoong.com root goes to its own /work/app/ with 302, keeping ?query, and never reaches Pages', async () => {
  // BRAND-복둥닷컴 ③: bokdoong.com is the app. (It was the blog until then; the blog is on blog.bokdoong.com.)
  for (const [path, location] of [
    ['/', 'https://bokdoong.com/work/app/'],
    ['/?q=1', 'https://bokdoong.com/work/app/?q=1'],
    ['/?view=calendar&date=2026-10-29', 'https://bokdoong.com/work/app/?view=calendar&date=2026-10-29'],
    ['/work/app', 'https://bokdoong.com/work/app/'],
    ['/work/app?view=tasks', 'https://bokdoong.com/work/app/?view=tasks']
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const { response, calls } = await request(`https://bokdoong.com${path}`, { method });
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get('Location'), location, path);
      assert.equal(calls.length, 0, path);
    }
  }
  // Other paths stay closed.
  for (const path of ['/other/', '/work', '/personal/portal/', '/read-think-write/', '/robots.txt', '/about/']) {
    const unknown = await request(`https://bokdoong.com${path}`);
    assert.equal(unknown.response.status, 404, path);
    assert.equal(unknown.calls.length, 0, path);
  }
});


test('portal favicon requests serve the correct PNG and ICO assets with image MIME types', async () => {
  for (const [path, type] of [['/favicon.png', 'image/png'], ['/favicon.ico', 'image/x-icon']]) {
    const { response, calls } = await request(`https://bokdoong.com${path}?v=20260920`, {
      upstream: new Response('icon bytes', { headers: { 'Content-Type': 'application/octet-stream' } })
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), type);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `https://workonplus.github.io/work/personal/portal${path}?v=20260920`);
  }
});

test('portal icon files contain PNG and ICO image data', async () => {
  const png = await readFile(new URL('../../personal/portal/favicon.png', import.meta.url));
  const ico = await readFile(new URL('../../personal/portal/favicon.ico', import.meta.url));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.deepEqual(ico.subarray(0, 4), Buffer.from([0, 0, 1, 0]));
  assert.ok(ico.readUInt16LE(4) >= 3, 'ICO includes multiple icon sizes');
});

test('service roots stay on their vanity hosts and retain deployed base paths', async () => {
  for (const [host, path] of [
    ['work', '/work/']
  ]) {
    const { response, calls } = await request(`https://${host}.bokdoong.com/`);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), `https://${host}.bokdoong.com${path}`);
    assert.equal(calls.length, 0);
  }
});

test('only the selected GitHub Pages trees are proxied', async () => {
  const cases = [
    ['https://share.workonplus.com/work/share/share.css?v=1', 'https://workonplus.github.io/work/share/share.css?v=1'],
    ['https://bokdoong.com/work/app/sw.js?v=2', 'https://workonplus.github.io/work/app/sw.js?v=2'],
    ['https://work.bokdoong.com/work/about/index.html', 'https://workonplus.github.io/work/about/index.html']
  ];
  for (const [vanity, origin] of cases) {
    const { response, calls } = await request(vanity);
    assert.equal(response.status, 200);
    assert.equal(calls[0].url, origin);
  }
  const denied = await request('https://work.bokdoong.com/other/');
  assert.equal(denied.response.status, 404);
  assert.equal(denied.calls.length, 0);
});

test('unversioned proxied pages and assets bypass Cloudflare cache and revalidate browser caches', async () => {
  for (const url of [
    'https://share.workonplus.com/work/share/',
    'https://share.workonplus.com/work/share/share.css',
    'https://work.bokdoong.com/work/about/'
  ]) {
    const { response, calls } = await request(url, {
      upstream: new Response('current version', {
        headers: { 'Cache-Control': 'max-age=14400', ETag: '"current"' }
      })
    });
    assert.equal(calls.length, 1, url);
    assert.equal(calls[0].cache, 'no-store', url);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', url);
    assert.equal(response.headers.get('ETag'), '"current"', url);
    assert.equal(await response.text(), 'current version', url);
  }
});


const MANIFEST = 'https://workonplus.github.io/work/app/asset-manifest.json';
const sha256 = text => createHash('sha256').update(text).digest('hex');

// Router with a synthetic GitHub Pages (asset bytes + manifest) and a synthetic edge cache.
async function versioned(url, { body = 'current bytes', manifest, manifestStatus = 200, cache = new Map(), method = 'GET' } = {}) {
  resetManifestMemo();
  const calls = [];
  const originalFetch = globalThis.fetch, originalCaches = globalThis.caches;
  globalThis.caches = {
    default: {
      match: async key => cache.get(key.url)?.clone(),
      put: async (key, response) => { cache.set(key.url, response); }
    }
  };
  globalThis.fetch = async input => {
    calls.push(input);
    if (input.url.startsWith(MANIFEST + '?')) return new Response(JSON.stringify(manifest ?? {}), { status: manifestStatus });
    return new Response(body, { headers: { 'Cache-Control': 'max-age=600', ETag: '"pages"' } });
  };
  try {
    const response = await router.fetch(new Request(url, { method }));
    return { response, calls, cache };
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
}

test('desk versioned assets are immutable in browser and edge only when bytes match the manifest', async () => {
  for (const [url, path, version] of [
    ['https://bokdoong.com/work/app/app.js?v=58', 'app/app.js', '58'],
    // 12/28: .mjs가 빠져 있어 앱을 켤 때마다 모듈 80여 개를 다시 물었다.
    ['https://bokdoong.com/work/app/menu-model.mjs?v=58', 'app/menu-model.mjs', '58'],
    ['https://bokdoong.com/work/app/project-system-v3.css?v=29', 'app/project-system-v3.css', '29'],
    ['https://bokdoong.com/work/app/app-icon.svg?v=20260924-unicorn2', 'app/app-icon.svg', '20260924-unicorn2']
  ]) {
    const manifest = { assets: { [path]: { v: [version], sha256: sha256('current bytes') } } };
    const { response, calls, cache } = await versioned(url, { manifest });
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable', url);
    assert.equal(await response.text(), 'current bytes', url);
    assert.equal(calls.find(call => !call.url.startsWith(MANIFEST)).cache, 'no-store', url);
    assert.equal(cache.size, 1, url);
    // A later request is answered from the edge cache without reaching GitHub Pages.
    const again = await versioned(url, { manifest, cache });
    assert.equal(again.calls.length, 0, url);
    assert.equal(await again.response.text(), 'current bytes', url);
    assert.equal(again.response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable', url);
  }
});

test('old bytes served for a new ?v= during a deploy are neither pinned at the edge nor immutable', async () => {
  const url = 'https://bokdoong.com/work/app/project-system-v3.css?v=29';
  const cases = [
    ['bytes from the previous deploy', { body: 'old bytes', manifest: { assets: { 'app/project-system-v3.css': { v: ['29'], sha256: sha256('new bytes') } } } }],
    ['manifest from the previous deploy', { body: 'old bytes', manifest: { assets: { 'app/project-system-v3.css': { v: ['28'], sha256: sha256('old bytes') } } } }],
    ['asset missing from the manifest', { manifest: { assets: {} } }],
    ['manifest unavailable', { manifestStatus: 404 }],
    ['manifest malformed', { manifest: { nope: true } }]
  ];
  for (const [name, options] of cases) {
    const { response, cache } = await versioned(url, options);
    assert.equal(response.status, 200, name);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', name);
    assert.equal(response.headers.get('ETag'), '"pages"', name);
    assert.equal(cache.size, 0, name);
  }
});

test('one manifest fetch serves the burst of asset misses on a cold page load', async () => {
  resetManifestMemo();
  const manifest = { assets: { 'app/a.js': { v: ['1'], sha256: sha256('current bytes') }, 'app/b.js': { v: ['1'], sha256: sha256('current bytes') } } };
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    calls.push(input.url);
    return input.url.startsWith(MANIFEST + '?') ? new Response(JSON.stringify(manifest)) : new Response('current bytes');
  };
  try {
    for (const name of ['a', 'b']) {
      const response = await router.fetch(new Request(`https://bokdoong.com/work/app/${name}.js?v=1`));
      assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.filter(url => url.startsWith(MANIFEST)).length, 1);
});

test('service worker, HTML and HEAD requests are never immutable', async () => {
  const manifest = { assets: { 'app/sw.js': { v: ['2'], sha256: sha256('current bytes') }, 'app/app.js': { v: ['58'], sha256: sha256('current bytes') } } };
  for (const [url, method] of [
    ['https://bokdoong.com/work/app/sw.js?v=2', 'GET'],
    ['https://bokdoong.com/work/app/?v=58', 'GET'],
    ['https://bokdoong.com/work/app/app.js?v=58', 'HEAD']
  ]) {
    const { response, cache } = await versioned(url, { manifest, method });
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', url);
    assert.equal(cache.size, 0, url);
  }
});

// CI-버전자동화 3단계: the manifest exists only in the Pages build output, made from the same bytes it
// lists. scripts/build-pages-repo.test.mjs builds this repository and checks every listed asset
// against this router (scripts/check-pages-build.mjs (c)).
test('the manifest is not committed; the Pages build writes it next to the files it lists', async () => {
  await assert.rejects(readFile(new URL('../../app/asset-manifest.json', import.meta.url)), { code: 'ENOENT' });
  const build = await readFile(new URL('../../scripts/build-pages.mjs', import.meta.url), 'utf8');
  assert.match(build, /export const manifestPath = 'app\/asset-manifest\.json';/);
  assert.ok(MANIFEST.endsWith('/work/app/asset-manifest.json'));
});

test('failed versioned Web2 assets never receive immutable browser caching', async () => {
  for (const status of [404, 500]) {
    const { response } = await request('https://bokdoong.com/work/app/app.js?v=poison-check', {
      upstream: new Response('missing', { status, headers: { 'Cache-Control': 'max-age=31536000' } })
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate');
  }
});

test('range requests bypass the edge cache; conditional versioned requests get the verified body', async () => {
  const range = await request('https://bokdoong.com/work/app/app.js?v=86', {
    headers: { Range: 'bytes=0-3' },
    upstream: new Response('data', { status: 206, headers: { 'Content-Range': 'bytes 0-3/10' } })
  });
  assert.equal(range.calls[0].cache, 'no-store');
  assert.equal(range.calls.length, 1);
  assert.equal(range.response.headers.get('Cache-Control'), 'no-cache, must-revalidate');

  resetManifestMemo();
  const manifest = { assets: { 'app/app.js': { v: ['86'], sha256: sha256('current bytes') } } };
  const seen = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    seen.push(input);
    return input.url.startsWith(MANIFEST + '?') ? new Response(JSON.stringify(manifest)) : new Response('current bytes');
  };
  try {
    const response = await router.fetch(new Request('https://bokdoong.com/work/app/app.js?v=86', {
      headers: { 'If-None-Match': '"old"', 'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT' }
    }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    const asset = seen.find(call => !call.url.startsWith(MANIFEST));
    assert.equal(asset.headers.get('If-None-Match'), null);
    assert.equal(asset.headers.get('If-Modified-Since'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('conditional and range requests retain HTTP semantics while revalidating', async () => {
  const conditional = await request('https://share.workonplus.com/work/share/share.css', {
    headers: { 'If-None-Match': '"old"' },
    upstream: new Response(null, { status: 304, headers: { ETag: '"current"' } })
  });
  assert.equal(conditional.calls[0].headers.get('If-None-Match'), '"old"');
  assert.equal(conditional.calls[0].cache, 'no-store');
  assert.equal(conditional.response.status, 304);
  assert.equal(conditional.response.headers.get('Cache-Control'), 'no-cache, must-revalidate');

  const partial = await request('https://bokdoong.com/work/app/app.js', {
    headers: { Range: 'bytes=0-3' },
    upstream: new Response('data', { status: 206, headers: { 'Content-Range': 'bytes 0-3/10' } })
  });
  assert.equal(partial.calls[0].headers.get('Range'), 'bytes=0-3');
  assert.equal(partial.response.status, 206);
  assert.equal(partial.response.headers.get('Content-Range'), 'bytes 0-3/10');
  assert.equal(partial.response.headers.get('Cache-Control'), 'no-cache, must-revalidate');
});

test('bokdoong.com keeps authenticated app assets; desk still sends public pages to work origin', async () => {
  const app = await request('https://bokdoong.com/work/app/auth-service.js');
  assert.equal(app.response.status, 200);
  assert.equal(app.calls[0].url, 'https://workonplus.github.io/work/app/auth-service.js');

  const appWithoutSlash = await request('https://bokdoong.com/work/app');
  assert.equal(appWithoutSlash.response.headers.get('Location'), 'https://bokdoong.com/work/app/');
  assert.equal(appWithoutSlash.calls.length, 0);

  const publicPage = await request('https://desk.bokdoong.com/work/p/?slug=example');
  assert.equal(publicPage.response.status, 302);
  assert.equal(publicPage.response.headers.get('Location'), 'https://work.bokdoong.com/work/p/?slug=example');
  assert.equal(publicPage.calls.length, 0);
});

test('upstream directory redirects keep the requested hostname', async () => {
  const upstream = new Response(null, {
    status: 301,
    headers: { Location: 'https://workonplus.github.io/work/about/' }
  });
  const { response } = await request('https://work.bokdoong.com/work/about', { upstream });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), 'https://work.bokdoong.com/work/about/');
});

test('unknown hosts and non-static methods do not reach GitHub Pages', async () => {
  for (const [url, method, status] of [
    ['https://wrong.bokdoong.com/work/', 'GET', 404],
    ['https://work.bokdoong.com/work/', 'POST', 405]
  ]) {
    const { response, calls } = await request(url, { method });
    assert.equal(response.status, status);
    assert.equal(calls.length, 0);
  }
});

test('read is neither routed to the shared Worker nor proxied by it', async () => {
  const config = await readFile(new URL('../../cloudflare/wrangler.toml', import.meta.url), 'utf8');
  const routes = [...config.matchAll(/^pattern = "([^"]+)"$/gm)].map((match) => match[1]);
  assert.deepEqual(routes, [
    'bokdoong.com', 'work.bokdoong.com', 'desk.bokdoong.com', 'arsenal.bokdoong.com',
    'nojoplus.com', 'www.nojoplus.com', 'workonplus.com', 'www.workonplus.com', 'share.workonplus.com',
    'blog.bokdoong.com', 'share.bokdoong.com'
  ]);
  for (const path of ['/', '/favicon.ico', '/read-think-write/records/?tab=recent']) {
    const { response, calls } = await request(`https://read.bokdoong.com${path}`);
    assert.equal(response.status, 404);
    assert.equal(calls.length, 0);
  }
});

test('Arsenal favicon requests do not return 404 or reach unrelated origins', async () => {
  const url = 'https://arsenal.bokdoong.com/favicon.ico';
  const { response, calls } = await request(url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/svg+xml; charset=utf-8');
  const svg = await response.text();
  assert.match(svg, /<svg\b/);
  assert.match(svg, /fill="#a5232a"/);
  assert.match(svg, />A<\/text>/);
  assert.equal(calls.length, 0);

  const head = await request(url, { method: 'HEAD' });
  assert.equal(head.response.status, 200);
  assert.equal(await head.response.text(), '');
  assert.equal(head.calls.length, 0);
});

test('each browser clears its HTTP cache once per epoch on its next Web2 page load', async () => {
  const page = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const first = await request('https://bokdoong.com/work/app/', { upstream: page() });
  assert.equal(first.response.headers.get('Clear-Site-Data'), '"cache"');
  const cookie = first.response.headers.get('Set-Cookie');
  assert.match(cookie, /^kptu_cache_epoch=[\w-]+; Path=\/work\/app\/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax$/);
  // The cookie (like every cookie) is not forwarded to GitHub Pages.
  assert.equal(first.calls[0].headers.get('Cookie'), null);

  const value = cookie.split(';')[0];
  const later = await request('https://bokdoong.com/work/app/login/', { upstream: page(), headers: { Cookie: `other=1; ${value}` } });
  assert.equal(later.response.headers.get('Clear-Site-Data'), null);
  assert.equal(later.response.headers.get('Set-Cookie'), null);

  const oldEpoch = await request('https://bokdoong.com/work/app/', { upstream: page(), headers: { Cookie: 'kptu_cache_epoch=1999-01-01' } });
  assert.equal(oldEpoch.response.headers.get('Clear-Site-Data'), '"cache"');
});

test('cache clearing is limited to successful Web2 pages', async () => {
  const html = (status = 200) => new Response('<!doctype html>', { status, headers: { 'Content-Type': 'text/html' } });
  for (const [url, upstream] of [
    ['https://work.bokdoong.com/work/', html()],
    ['https://bokdoong.com/work/app/missing/', html(404)],
    ['https://bokdoong.com/work/app/auth-service.js', new Response('js', { headers: { 'Content-Type': 'text/javascript' } })]
  ]) {
    const { response } = await request(url, { upstream });
    assert.equal(response.headers.get('Clear-Site-Data'), null, url);
    assert.equal(response.headers.get('Set-Cookie'), null, url);
  }
});

// BUG-배포캐시-후속 안 A: GitHub Pages keeps HTML up to 10 minutes (max-age=600) in its CDN, so the
// Worker adds a 15-second value to desk HTML requests (page loads and version-notice.js checks).
async function atTime(now, url, options) {
  const originalNow = Date.now;
  Date.now = () => now;
  try {
    return await request(url, options);
  } finally {
    Date.now = originalNow;
  }
}

const deskPage = () => new Response('<!doctype html>', {
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'max-age=600', ETag: '"pages"' }
});

test('desk HTML and the version check skip the GitHub Pages copy with a 15-second value', async () => {
  const start = 1_800_000_000_000; // a multiple of 15 seconds
  const bucket = start / 15000;
  for (const [url, origin] of [
    ['https://bokdoong.com/work/app/', `https://workonplus.github.io/work/app/?__fresh=${bucket}`],
    // app/version-notice.js fetches ./index.html next to app.js.
    ['https://bokdoong.com/work/app/index.html', `https://workonplus.github.io/work/app/index.html?__fresh=${bucket}`],
    ['https://bokdoong.com/work/app/login/', `https://workonplus.github.io/work/app/login/?__fresh=${bucket}`],
    ['https://bokdoong.com/work/app/?route=calendar', `https://workonplus.github.io/work/app/?route=calendar&__fresh=${bucket}`]
  ]) {
    const { response, calls } = await atTime(start, url, { upstream: deskPage() });
    assert.equal(calls.length, 1, url);
    assert.equal(calls[0].url, origin, url);
    assert.equal(calls[0].cache, 'no-store', url);
    // Response cache rules are unchanged.
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', url);
    assert.equal(response.headers.get('ETag'), '"pages"', url);
  }

  const url = 'https://bokdoong.com/work/app/index.html';
  const sameWindow = await atTime(start + 14999, url, { upstream: deskPage() });
  assert.equal(sameWindow.calls[0].url, `https://workonplus.github.io/work/app/index.html?__fresh=${bucket}`);
  const nextWindow = await atTime(start + 15000, url, { upstream: deskPage() });
  assert.equal(nextWindow.calls[0].url, `https://workonplus.github.io/work/app/index.html?__fresh=${bucket + 1}`);
});

test('assets, share/about pages and the favicon are forwarded without the freshness value', async () => {
  for (const [url, origin] of [
    ['https://bokdoong.com/work/app/app.js?v=abc', 'https://workonplus.github.io/work/app/app.js?v=abc'],
    ['https://bokdoong.com/work/app/project-system-v3.css?v=29', 'https://workonplus.github.io/work/app/project-system-v3.css?v=29'],
    ['https://bokdoong.com/work/app/sw.js', 'https://workonplus.github.io/work/app/sw.js'],
    ['https://bokdoong.com/work/app/auth-service.js', 'https://workonplus.github.io/work/app/auth-service.js'],
    ['https://bokdoong.com/work/app/?v=58', 'https://workonplus.github.io/work/app/?v=58'],
    ['https://share.workonplus.com/work/share/', 'https://workonplus.github.io/work/share/'],
    ['https://work.bokdoong.com/work/about/index.html', 'https://workonplus.github.io/work/about/index.html'],
    ['https://bokdoong.com/favicon.png', 'https://workonplus.github.io/work/personal/portal/favicon.png']
  ]) {
    const { calls } = await request(url);
    assert.equal(calls[0].url, origin, url);
    assert.doesNotMatch(calls[0].url, /__fresh/, url);
  }
});

test('versioned asset edge cache keys and immutable rules are unaffected by the freshness value', async () => {
  const url = 'https://bokdoong.com/work/app/app.js?v=58';
  const manifest = { assets: { 'app/app.js': { v: ['58'], sha256: sha256('current bytes') } } };
  const { response, calls, cache } = await versioned(url, { manifest });
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.deepEqual([...cache.keys()], [url]);
  assert.doesNotMatch(calls.find(call => !call.url.startsWith(MANIFEST)).url, /__fresh/);
});

test('the freshness value never leaks into redirects shown to the visitor', async () => {
  const start = 1_800_000_000_000;
  const upstream = new Response(null, {
    status: 301,
    headers: { Location: `https://workonplus.github.io/work/app/login/?__fresh=${start / 15000}` }
  });
  const { response, calls } = await atTime(start, 'https://bokdoong.com/work/app/index.html', { upstream });
  assert.match(calls[0].url, /__fresh=/);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), 'https://bokdoong.com/work/app/login/');

  const withQuery = await atTime(start, 'https://bokdoong.com/work/app/?route=a', {
    upstream: new Response(null, { status: 302, headers: { Location: `/work/app/next/?route=a&__fresh=${start / 15000}` } })
  });
  assert.equal(withQuery.response.headers.get('Location'), 'https://bokdoong.com/work/app/next/?route=a');
});

test('Clear-Site-Data still applies once per epoch to desk pages fetched with the freshness value', async () => {
  const { response, calls } = await request('https://bokdoong.com/work/app/', { upstream: deskPage() });
  assert.match(calls[0].url, /\?__fresh=\d+$/);
  assert.equal(response.headers.get('Clear-Site-Data'), '"cache"');
  assert.equal(calls[0].headers.get('Cookie'), null);
});

// SHARE-미리보기제목: link-preview cards show the share page's title. Fake titles only.
const SHARE_HTML = (await readFile(new URL('../../share/index.html', import.meta.url), 'utf8'));
const { workonShareCard } = await import('../../cloudflare/workon-face.mjs');
const WORKON_CARD = workonShareCard(SHARE_HTML); // share.workonplus.com의 카드 그림·주소는 WORK ON+ 것(이슈 5561)
const SHARE_TOKEN = '3c'.repeat(32);
const SHARE_READ = 'https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/share-page-read';
const TELEGRAM = 'TelegramBot (like TwitterBot)';
const BROWSER = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36';

async function shareRequest(url, { ua = TELEGRAM, read = () => Response.json({ ok: true, page: { title: '가짜 제목', blocks: [{ type: 'summary', text: '본문 비밀' }] } }), method = 'GET', headers = {} } = {}) {
  const pages = [];
  const reads = [];
  const logged = [];
  const originalFetch = globalThis.fetch;
  const originalConsole = {};
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    originalConsole[name] = console[name];
    console[name] = (...args) => logged.push(args.join(' '));
  }
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    if (req.url.startsWith('https://xmlkxfjeagycwttklxjw.supabase.co/')) {
      const bodyText = await req.text();
      reads.push({ url: req.url, method: req.method, type: req.headers.get('Content-Type'), body: bodyText, signal: req.signal, headers: [...req.headers.keys()] });
      return read(req, bodyText);
    }
    pages.push(req);
    return new Response(SHARE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"pages"', 'Content-Length': String(Buffer.byteLength(SHARE_HTML)) } });
  };
  try {
    const response = await router.fetch(new Request(url, { method, headers: { 'User-Agent': ua, ...headers } }));
    const text = method === 'HEAD' ? '' : await response.text();
    return { response, text, pages, reads, logged };
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(console, originalConsole);
  }
}
const ogTitle = html => /<meta property="og:title" content="([^"]*)">/.exec(html)?.[1];

test('a preview bot opening a valid ?t= share link gets the page title only, escaped, with no-store', async () => {
  const { response, text, pages, reads, logged } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, {
    read: () => Response.json({ ok: true, page: { title: '가짜 <b>"제목"</b> & \'따옴표\' $& $1', blocks: [{ type: 'summary', text: '본문 비밀' }] } })
  });
  assert.equal(response.status, 200);
  const safe = '가짜 &lt;b&gt;&quot;제목&quot;&lt;/b&gt; &amp; &#39;따옴표&#39; $&amp; $1';
  assert.equal(ogTitle(text), safe);
  assert.match(text, new RegExp(`<meta name="twitter:title" content="${safe.replace(/[$&]/g, '\\$&')}">`));
  assert.ok(text.includes(`<title>${safe} · 공유 페이지</title>`));
  assert.ok(!text.includes('<b>'));
  // Only the title: no blocks, the shared description stays, the shared og:url is dropped, the token is never echoed.
  assert.ok(!text.includes('본문 비밀'));
  assert.ok(!/<meta [^>]*description/.test(text), 'no description meta at all (no fixed sentence, nothing invented)');
  assert.ok(!text.includes('og:url'));
  assert.ok(!text.includes(SHARE_TOKEN));
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(response.headers.get('ETag'), null);
  assert.equal(response.headers.get('Content-Length'), null);
  // The token goes to share-page-read in a POST body only; GitHub Pages never sees it.
  assert.equal(reads.length, 1);
  assert.equal(reads[0].url, SHARE_READ);
  assert.equal(reads[0].method, 'POST');
  assert.equal(reads[0].type, 'application/json');
  assert.deepEqual(JSON.parse(reads[0].body), { token: SHARE_TOKEN, preview: true });
  assert.deepEqual(reads[0].headers.sort(), ['content-type', 'x-region']);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].url, 'https://workonplus.github.io/work/share/');
  assert.equal(pages[0].headers.get('Cookie'), null);
  assert.deepEqual(logged, []);
});

test('invalid, expired, off, draft or failing lookups all give the unchanged shared card', async () => {
  const replies = [
    () => Response.json({ error: 'not_found' }, { status: 404 }),
    () => Response.json({ error: 'unavailable' }, { status: 503 }),
    () => new Response('not json', { status: 200 }),
    () => Response.json({ ok: true, page: { title: '', blocks: [] } }),
    () => Response.json({ ok: true, page: { title: 12, blocks: [] } }),
    () => Response.json({ ok: true, page: { title: ' \n\t ', blocks: [] } }),
    () => Response.json({ ok: false, page: { title: '가짜 제목' } }),
    () => new Response(null, { status: 302, headers: { Location: 'https://example.org/' } }),
    () => { throw new TypeError('network down'); }
  ];
  for (const read of replies) {
    const { response, text, logged } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { read });
    assert.equal(response.status, 200);
    assert.equal(text, WORKON_CARD);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(logged, []);
  }
});

test('a title is flattened to one line and cut to 80 characters before it goes into the card', async () => {
  const cases = [['줄\n바꿈\u0000  끝', '줄 바꿈 끝'], ['가'.repeat(200), '가'.repeat(79) + '…'], ['가'.repeat(80), '가'.repeat(80)]];
  for (const [title, expected] of cases) {
    const { text } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { read: () => Response.json({ ok: true, page: { title, blocks: [] } }) });
    assert.equal(ogTitle(text), expected);
  }
});

test('a slow lookup is cut off at the time limit and the shared card is served', async () => {
  const { SHARE_TITLE_TIMEOUT_MS } = await import('../../cloudflare/bokdoong-router.mjs');
  assert.ok(SHARE_TITLE_TIMEOUT_MS > 2134 && SHARE_TITLE_TIMEOUT_MS <= 5000, 'longer than the measured first call, still short for a collector');
  let aborted = false;
  const started = Date.now();
  const { response, text } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, {
    read: req => new Promise(resolve => {
      req.signal.addEventListener('abort', () => { aborted = true; });
      setTimeout(() => resolve(Response.json({ ok: true, page: { title: '늦은 가짜 제목', blocks: [] } })), 10000).unref();
    })
  });
  const elapsed = Date.now() - started;
  assert.equal(response.status, 200);
  assert.equal(text, WORKON_CARD);
  assert.ok(elapsed >= SHARE_TITLE_TIMEOUT_MS - 50 && elapsed < SHARE_TITLE_TIMEOUT_MS + 1000, `elapsed ${elapsed}`);
  assert.ok(aborted, 'the lookup request is aborted');
});

// 공유 링크 첫 카드: 쉬던 함수가 깨어나며 첫 답이 2,134ms 걸린 날(잰 값)에도 제목이 카드에 들어가야 한다.
test('the first lookup after the function slept (2134 ms measured) still puts the title on every kind of card', async () => {
  const read = () => new Promise(resolve => setTimeout(() => resolve(Response.json({ ok: true, page: { title: '늦게 깬 제목' } })), 2134));
  for (const url of [`https://share.bokdoong.com/work/share/?t=${SHARE_TOKEN}`, 'https://bokdoong.com/s/abc-abcdefgh']) {
    const { text, reads } = await shareRequest(url, { read });
    assert.equal(ogTitle(text), '늦게 깬 제목', url);
    assert.equal(reads.length, 1, 'one lookup, no retry');
  }
  const blog = await shareRequest(`https://blog.bokdoong.com/post/${'a'.repeat(10)}`, { read });
  assert.ok(blog.text.includes('<title>늦게 깬 제목</title>'));
  assert.equal(blog.reads.length, 1);
});

test('closed and unknown links are answered at once with the same card, not at the time limit', async () => {
  const seen = [];
  for (const token of ['1'.repeat(64), '2'.repeat(64)]) {
    const started = Date.now();
    const { response, text, reads } = await shareRequest(`https://share.bokdoong.com/work/share/?t=${token}`, { read: () => Response.json({ error: 'not_found' }, { status: 404 }) });
    assert.ok(Date.now() - started < 1000);
    assert.equal(reads.length, 1);
    seen.push([response.status, text, [...response.headers].sort().join()]);
  }
  assert.deepEqual(seen[0], seen[1]);
});

test('people opening a share link get the static page without any lookup, and the token never reaches Pages', async () => {
  for (const ua of [BROWSER, '', 'Googlebot/2.1 (+http://www.google.com/bot.html)']) {
    const { response, text, pages, reads } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua });
    assert.equal(response.status, 200);
    assert.equal(text, SHARE_HTML);
    assert.equal(reads.length, 0);
    assert.equal(pages[0].url, 'https://workonplus.github.io/work/share/');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
  // Old #t= links: the browser sends no token at all; unchanged behaviour and caching.
  const old = await shareRequest('https://share.workonplus.com/work/share/', { ua: BROWSER });
  assert.equal(old.reads.length, 0);
  assert.equal(old.text, SHARE_HTML);
  assert.equal(old.response.headers.get('Cache-Control'), 'no-cache, must-revalidate');
});

test('bots get the shared card without a lookup for malformed values, other paths and hosts', async () => {
  for (const url of [
    'https://share.workonplus.com/work/share/',
    'https://share.workonplus.com/work/share/?t=short',
    `https://share.workonplus.com/work/share/?t=${'A'.repeat(64)}`,
    `https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}&t=${SHARE_TOKEN}`,
    `https://share.workonplus.com/work/share/?x=${SHARE_TOKEN}`,
    `https://share.workonplus.com/work/share/index.html?t=${SHARE_TOKEN}`,
    `https://work.bokdoong.com/work/p/?t=${SHARE_TOKEN}`
  ]) {
    const { reads, pages } = await shareRequest(url);
    assert.equal(reads.length, 0, url);
    if (new URL(url).pathname === '/work/share/') assert.equal(pages[0].url, 'https://workonplus.github.io/work/share/', url);
  }
  const head = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { method: 'HEAD' });
  assert.equal(head.reads.length, 0);
  assert.ok(!head.pages[0].url.includes(SHARE_TOKEN));
  // desk is not the share host: it sends Web1 paths to work as before, without a lookup.
  const desk = await shareRequest(`https://desk.bokdoong.com/work/share/?t=${SHARE_TOKEN}`);
  assert.equal(desk.response.status, 302);
  assert.equal(desk.reads.length, 0);
});

test('a share link without the trailing slash keeps its value on the redirect', async () => {
  const { response, reads, pages } = await shareRequest(`https://share.workonplus.com/work/share?t=${SHARE_TOKEN}`);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), `https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`);
  assert.equal(reads.length, 0);
  assert.equal(pages.length, 0);
});

test('Workers Logs are off so request URLs carrying link values are not stored', async () => {
  const config = await readFile(new URL('../../cloudflare/wrangler.toml', import.meta.url), 'utf8');
  assert.match(config, /^\[observability\]\nenabled = false$/m);
  assert.match(config, /^\[observability\.logs\]\nenabled = false\ninvocation_logs = false$/m);
  const source = await readFile(new URL('../../cloudflare/bokdoong-router.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /console\./);
});


// DOMAIN-주소이전 ①-E5·D1, S68-01: the Web2 serving rules (checked on bokdoong.com, the address in use).
test('bokdoong.com serves Web2 under /work/app/ without forwarding credentials', async () => {
  for (const [url, origin] of [
    ['https://bokdoong.com/work/app/auth-service.js', 'https://workonplus.github.io/work/app/auth-service.js'],
    ['https://bokdoong.com/work/app/sw.js', 'https://workonplus.github.io/work/app/sw.js'],
    ['https://bokdoong.com/work/app/onedrive-return.html', null],
    ['https://bokdoong.com/work/app/login/confirmed.html', null]
  ]) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 200, url);
    assert.equal(calls.length, 1, url);
    if (origin) assert.equal(calls[0].url, origin, url);
    assert.ok(calls[0].url.startsWith('https://workonplus.github.io/work/app/'), url);
    assert.equal(calls[0].headers.get('Cookie'), null, url);
    assert.equal(calls[0].headers.get('Authorization'), null, url);
  }
});

test('Web2 redirects: slash added, Web1 paths on bokdoong.com go to work', async () => {
  const appWithoutSlash = await request('https://bokdoong.com/work/app?view=calendar');
  assert.equal(appWithoutSlash.response.status, 302);
  assert.equal(appWithoutSlash.response.headers.get('Location'), 'https://bokdoong.com/work/app/?view=calendar');
  assert.equal(appWithoutSlash.calls.length, 0);

  for (const path of ['/work/p/?slug=example', '/work/share/', '/work/press/', '/work/']) {
    const { response, calls } = await request(`https://bokdoong.com${path}`);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('Location'), `https://work.bokdoong.com${path}`, path);
    assert.equal(calls.length, 0, path);
  }
});

test('Web2 HTML gets the 15-second freshness value and keeps no-cache', async () => {
  const start = 1_800_000_000_000;
  const bucket = start / 15000;
  for (const [url, origin] of [
    ['https://bokdoong.com/work/app/', `https://workonplus.github.io/work/app/?__fresh=${bucket}`],
    ['https://bokdoong.com/work/app/index.html', `https://workonplus.github.io/work/app/index.html?__fresh=${bucket}`],
    ['https://bokdoong.com/work/app/?view=calendar', `https://workonplus.github.io/work/app/?view=calendar&__fresh=${bucket}`]
  ]) {
    const { response, calls } = await atTime(start, url, { upstream: deskPage() });
    assert.equal(calls[0].url, origin, url);
    assert.equal(calls[0].cache, 'no-store', url);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', url);
  }
  // The favicon is not Web2 HTML: no freshness value.
  const icon = await atTime(start, 'https://bokdoong.com/favicon.ico', { upstream: deskPage() });
  assert.equal(icon.calls[0].url, 'https://workonplus.github.io/work/personal/portal/favicon.ico');
});

test('Web2 versioned assets are immutable only when bytes match the manifest', async () => {
  const url = 'https://bokdoong.com/work/app/app.js?v=58';
  const good = { assets: { 'app/app.js': { v: ['58'], sha256: sha256('current bytes') } } };
  const ok = await versioned(url, { manifest: good });
  assert.equal(ok.response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.deepEqual([...ok.cache.keys()], [url]);
  assert.doesNotMatch(ok.calls.find(call => !call.url.startsWith(MANIFEST)).url, /__fresh/);

  const stale = await versioned(url, { manifest: { assets: { 'app/app.js': { v: ['58'], sha256: sha256('other') } } } });
  assert.equal(stale.response.headers.get('Cache-Control'), 'no-cache, must-revalidate');
  assert.equal(stale.cache.size, 0);

  // desk no longer serves Web2 assets: it redirects, so nothing is fetched or stored at the edge for it.
  const cache = new Map();
  const desk = await versioned('https://desk.bokdoong.com/work/app/app.js?v=58', { manifest: good, cache });
  assert.equal(desk.response.status, 302);
  assert.equal(desk.response.headers.get('Location'), 'https://bokdoong.com/work/app/app.js?v=58');
  assert.equal(desk.calls.length, 0);
  assert.equal(cache.size, 0);

  // sw.js and the portal favicon are never pinned.
  for (const other of ['https://bokdoong.com/work/app/sw.js?v=2', 'https://bokdoong.com/favicon.png?v=20260920']) {
    const { response, cache: none } = await versioned(other, { manifest: good });
    assert.notEqual(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable', other);
    assert.equal(none.size, 0, other);
  }
});

test('Web2 pages clear the browser cache once per epoch; a redirect never does', async () => {
  const page = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const first = await request('https://bokdoong.com/work/app/', { upstream: page() });
  assert.equal(first.response.headers.get('Clear-Site-Data'), '"cache"');
  const cookie = first.response.headers.get('Set-Cookie');
  assert.match(cookie, /^kptu_cache_epoch=[\w-]+; Path=\/work\/app\/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax$/);
  const later = await request('https://bokdoong.com/work/app/', { upstream: page(), headers: { Cookie: cookie.split(';')[0] } });
  assert.equal(later.response.headers.get('Clear-Site-Data'), null);
  const root = await request('https://bokdoong.com/?view=basket', { upstream: page() });
  assert.equal(root.response.status, 302);
  assert.equal(root.calls.length, 0);
  assert.equal(root.response.headers.get('Clear-Site-Data'), null);
  assert.equal(root.response.headers.get('Set-Cookie'), null);
});

test('Web2 upstream redirects stay on the visited host without the freshness value', async () => {
  const start = 1_800_000_000_000;
  const upstream = new Response(null, {
    status: 301,
    headers: { Location: `https://workonplus.github.io/work/app/login/?__fresh=${start / 15000}` }
  });
  const { response } = await atTime(start, 'https://bokdoong.com/work/app/index.html', { upstream });
  assert.equal(response.headers.get('Location'), 'https://bokdoong.com/work/app/login/');
});

// DOMAIN-주소이전 ①-D1 (docs/design/domain-move.md 1.1): desk and work send Web2 visitors to bokdoong.com.
test('desk / and /work/app/** go to the same path and ?query on bokdoong.com with 302', async () => {
  for (const [url, location] of [
    ['https://desk.bokdoong.com/', 'https://bokdoong.com/work/app/'],
    ['https://desk.bokdoong.com/?view=basket', 'https://bokdoong.com/work/app/?view=basket'],
    ['https://desk.bokdoong.com/work/app', 'https://bokdoong.com/work/app/'],
    ['https://desk.bokdoong.com/work/app?view=calendar', 'https://bokdoong.com/work/app/?view=calendar'],
    ['https://desk.bokdoong.com/work/app/', 'https://bokdoong.com/work/app/'],
    ['https://desk.bokdoong.com/work/app/?view=library&drive=connected', 'https://bokdoong.com/work/app/?view=library&drive=connected'],
    ['https://desk.bokdoong.com/work/app/?view=calendar&google=connected&native=android', 'https://bokdoong.com/work/app/?view=calendar&google=connected&native=android'],
    ['https://desk.bokdoong.com/work/app/native-callback.html?native=android', 'https://bokdoong.com/work/app/native-callback.html?native=android'],
    ['https://desk.bokdoong.com/work/app/onedrive-return.html?code=abc&state=xyz', 'https://bokdoong.com/work/app/onedrive-return.html?code=abc&state=xyz'],
    ['https://desk.bokdoong.com/work/app/login/', 'https://bokdoong.com/work/app/login/'],
    ['https://desk.bokdoong.com/work/app/app.js?v=58', 'https://bokdoong.com/work/app/app.js?v=58'],
    ['https://DESK.bokdoong.com/work/app/sw.js', 'https://bokdoong.com/work/app/sw.js'],
    ['https://desk.bokdoong.com/work/app/a%20b/?q=%ED%95%9C', 'https://bokdoong.com/work/app/a%20b/?q=%ED%95%9C']
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const { response, calls } = await request(url, { method });
      assert.equal(response.status, 302, url);
      assert.equal(response.headers.get('Location'), location, url);
      assert.equal(response.headers.get('Set-Cookie'), null, url);
      assert.equal(calls.length, 0, url);
    }
  }
  // The #fragment is never sent to the server; the browser carries it over the redirect.
  const hash = await request('https://desk.bokdoong.com/work/app/#access_token=synthetic');
  assert.equal(hash.response.headers.get('Location'), 'https://bokdoong.com/work/app/');
  // http is upgraded on desk first, then the https request is redirected.
  const http = await request('http://desk.bokdoong.com/work/app/?view=notes');
  assert.equal(http.response.status, 301);
  assert.equal(http.response.headers.get('Location'), 'https://desk.bokdoong.com/work/app/?view=notes');
  // Other desk paths are unchanged: Web1 goes to work, anything else is 404.
  const other = await request('https://desk.bokdoong.com/other/');
  assert.equal(other.response.status, 404);
  assert.equal(other.calls.length, 0);
});

test('work /work/app/** goes to bokdoong.com; Web1 is closed and the share page stays', async () => {
  for (const [url, location] of [
    ['https://work.bokdoong.com/work/app', 'https://bokdoong.com/work/app/'],
    ['https://work.bokdoong.com/work/app/', 'https://bokdoong.com/work/app/'],
    ['https://work.bokdoong.com/work/app/?view=calendar&google=connected', 'https://bokdoong.com/work/app/?view=calendar&google=connected'],
    ['https://work.bokdoong.com/work/app/login/', 'https://bokdoong.com/work/app/login/']
  ]) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 302, url);
    assert.equal(response.headers.get('Location'), location, url);
    assert.equal(calls.length, 0, url);
  }
  // Not Web2: /work/apps/ and /work/application were Web1 paths on work; they get the closed notice now.
  for (const path of ['/work/apps/', '/work/application']) {
    const { response, calls } = await request(`https://work.bokdoong.com${path}`);
    assert.equal(response.status, 410, path);
    assert.equal(calls.length, 0, path);
  }
  const workRoot = await request('https://work.bokdoong.com/');
  assert.equal(workRoot.response.headers.get('Location'), 'https://work.bokdoong.com/work/');
  const share = await request('https://share.workonplus.com/work/share/');
  assert.equal(share.response.status, 200);
  assert.equal(share.calls[0].url, 'https://workonplus.github.io/work/share/');
});

// WEB1-페이지삭제 D1 (docs/design/web1-removal-plan.md 0절 4번): Web1 on work.bokdoong.com shows one line, 410, no-index,
// and never reaches GitHub Pages. The share page, favicon.svg, about/, personal/ and /work/app/** are kept.
test('Web1 paths on work get the one-line closed notice with 410 and no-index, nothing is fetched', async () => {
  for (const path of [
    '/work/', '/work', '/work/index.html', '/work/press/', '/work/press/archive.json', '/work/p/?slug=example',
    '/work/p/gimpo-publicization-press-1008/', '/work/2in1/', '/work/workforce/', '/work/rail-council/',
    '/work/private-rail/', '/work/private-rail/forum-0929/', '/work/public-policy/', '/work/sanbyeol/',
    '/work/review/', '/work/workspace/', '/work/s/', '/work/assets/web1-design-lite.css', '/work/sharex/',
    '/work/aboutx', '/work/personalx/', '/work/404.html'
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const { response, calls } = await request(`https://work.bokdoong.com${path}`, { method });
      assert.equal(response.status, 410, path);
      assert.equal(calls.length, 0, path);
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive', path);
      assert.equal(response.headers.get('Cache-Control'), 'no-store', path);
      assert.match(response.headers.get('Content-Type'), /^text\/html; charset=utf-8$/, path);
      const text = await response.text();
      if (method === 'HEAD') { assert.equal(text, '', path); continue; }
      assert.match(text, /<p>더 이상 운영하지 않는 페이지입니다\.<\/p>/, path);
      assert.match(text, /<meta name="robots" content="noindex, nofollow">/, path);
    }
  }
  // The other hosts send /work/ paths to work as before, where the notice is shown.
  for (const host of ['bokdoong.com', 'desk.bokdoong.com']) {
    const { response, calls } = await request(`https://${host}/work/press/`);
    assert.equal(response.status, 302, host);
    assert.equal(response.headers.get('Location'), 'https://work.bokdoong.com/work/press/', host);
    assert.equal(calls.length, 0, host);
  }
});

test('the kept work paths still reach GitHub Pages after Web1 is closed', async () => {
  for (const path of [
    '/work/favicon.svg', '/work/about/',
    '/work/about/privacy/', '/work/about/terms/', '/work/about/logo-120.png', '/work/personal/portal/favicon.png'
  ]) {
    const { response, calls } = await request(`https://work.bokdoong.com${path}`);
    assert.equal(response.status, 200, path);
    assert.equal(calls.length, 1, path);
    assert.equal(calls[0].url, `https://workonplus.github.io${path}`, path);
  }
  // BLOG 주소 ②: the share page itself moved to its own host (301, nothing fetched on the old host).
  for (const path of ['/work/share/', '/work/share/share.css', '/work/share/frame.html']) {
    const { response, calls } = await request(`https://work.bokdoong.com${path}`);
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get('Location'), `https://share.bokdoong.com${path}`, path);
    assert.equal(calls.length, 0, path);
  }
  const shareNoSlash = await request(`https://share.workonplus.com/work/share?s=abc`);
  assert.equal(shareNoSlash.response.status, 301);
  // Other hosts are untouched by the notice.
  const web2 = await request('https://bokdoong.com/work/app/auth-service.js');
  assert.equal(web2.response.status, 200);
});

// DOMAIN-아스날주소 (주소 이전 ②-D1): every arsenal.bokdoong.com address goes to the Web2 아스날 menu.
const ARSENAL_MENU = 'https://bokdoong.com/work/app/?view=arsenal';
test('every arsenal.bokdoong.com address goes to the Web2 아스날 menu with 302, nothing is fetched', async () => {
  for (const url of [
    'https://arsenal.bokdoong.com/',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/index.html',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/matches.js',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/app.js',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/favicon.svg?v=20260920',
    'https://arsenal.bokdoong.com/work/app/',
    'https://arsenal.bokdoong.com/work/',
    'https://arsenal.bokdoong.com/anything/else',
    'https://ARSENAL.bokdoong.com/'
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const { response, calls } = await request(url, { method });
      assert.equal(response.status, 302, `${method} ${url}`);
      assert.equal(response.headers.get('Location'), ARSENAL_MENU, `${method} ${url}`);
      assert.equal(response.headers.get('Cache-Control'), 'no-store', `${method} ${url}`);
      assert.equal(calls.length, 0, `${method} ${url}`);
    }
  }
});

test('the old ?query never reaches Web2: it cannot choose another view or add values', async () => {
  for (const url of [
    'https://arsenal.bokdoong.com/?view=calendar',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/?season=2025-26&view=ledger&project=x',
    'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/?return=https://example.com/'
  ]) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 302, url);
    assert.equal(response.headers.get('Location'), ARSENAL_MENU, url);
    assert.equal(calls.length, 0, url);
  }
});

test('arsenal keeps http→https, the method rule and the favicon; the Web2 login gate is untouched', async () => {
  const insecure = await request('http://arsenal.bokdoong.com/work/personal/arsenal-match-archive/');
  assert.equal(insecure.response.status, 301);
  assert.equal(insecure.response.headers.get('Location'), 'https://arsenal.bokdoong.com/work/personal/arsenal-match-archive/');
  const post = await request('https://arsenal.bokdoong.com/', { method: 'POST' });
  assert.equal(post.response.status, 405);
  assert.equal(post.calls.length, 0);
  const icon = await request('https://arsenal.bokdoong.com/favicon.ico');
  assert.equal(icon.response.status, 200);
  assert.equal(icon.calls.length, 0);
  // One step: the target is the app itself, the ordinary Web2 page with the Web2 rules (no session check skipped or added here).
  const app = await request(ARSENAL_MENU);
  assert.equal(app.response.status, 200);
  assert.equal(app.calls.length, 1);
  assert.match(app.calls[0].url, /^https:\/\/workonplus\.github\.io\/work\/app\/\?view=arsenal&__fresh=\d+$/);
});

// SHARE-보관함·HTML공유: bokdoong.com/s/<name>-<8 letters>.
const SLUG = 'minja-rail-k7q2m9xa';
test('a person opening bokdoong.com/s/<short address> is sent to the share page on its own host, nothing is looked up', async () => {
  const { response, reads, pages } = await shareRequest(`https://bokdoong.com/s/${SLUG}`, { ua: 'Mozilla/5.0 (Linux; Android 14) SamsungBrowser/26.0' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), `https://share.bokdoong.com/work/share/?s=${SLUG}`);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(reads.length, 0); assert.equal(pages.length, 0);
});
test('a preview bot on bokdoong.com/s/ gets the shared card with the page title (title only, by short address)', async () => {
  const { response, text, reads, pages } = await shareRequest(`https://bokdoong.com/s/${SLUG}`, {
    read: () => Response.json({ ok: true, page: { title: '민자철도 <현황>' } }) });
  assert.equal(response.status, 200);
  assert.equal(ogTitle(text), '민자철도 &lt;현황&gt;');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(JSON.parse(reads[0].body), { slug: SLUG, preview: true });
  assert.equal(pages[0].url, 'https://workonplus.github.io/work/share/');
  assert.ok(!text.includes(SLUG));
});
test('a preview bot on work /work/share/?s= also gets the title; malformed short addresses are 404 or the plain card', async () => {
  const work = await shareRequest(`https://share.workonplus.com/work/share/?s=${SLUG}`, { read: () => Response.json({ ok: true, page: { title: '제목' } }) });
  assert.equal(ogTitle(work.text), '제목');
  assert.deepEqual(JSON.parse(work.reads[0].body), { slug: SLUG, preview: true });
  assert.equal(work.pages[0].url, 'https://workonplus.github.io/work/share/');
  for (const bad of ['minja-rail', 'minja-rail-k7q2', 'MINJA-rail-k7q2m9xa', 'minja-rail-k7q2m9x0', 'a-k7q2m9xa', 'x--y-k7q2m9xa', `${SLUG}/x`]) {
    const r = await shareRequest(`https://bokdoong.com/s/${bad}`);
    assert.equal(r.response.status, 404, bad); assert.equal(r.reads.length, 0, bad);
  }
  assert.equal((await shareRequest(`https://bokdoong.com/s/${SLUG}?x=1`)).response.status, 404);
  const plain = await shareRequest('https://share.workonplus.com/work/share/?s=minja-rail-k7q2');
  assert.equal(plain.reads.length, 0); assert.equal(ogTitle(plain.text), '공유 페이지');
});

// LIB-편집열기느림: GitHub Pages gives every file a new ETag on each deploy, so the ~14MB HWP editor was fetched again
// after every deploy. Its build files have a content hash in the name, so only those may be kept by the browser.
test('HWP editor build files with a content hash in the name are kept; everything around them still revalidates', async () => {
  const base = 'https://bokdoong.com/work/app/hwp-lab/rhwp-0.8.7/studio/';
  for (const name of ['assets/rhwp_bg-BkVWMBaR.wasm', 'assets/index-oVYSsgk_.js', 'assets/index-Dy0DTkWY.css', 'assets/canvaskit-renderer-C4Jx6T-v.js']) {
    const ok = await request(base + name, { upstream: new Response('bytes', { headers: { ETag: '"deploy-1"' } }) });
    assert.equal(ok.response.status, 200, name);
    assert.equal(ok.calls[0].cache, 'no-store', name);
    assert.equal(ok.response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable', name);
    const same = await request(base + name, { headers: { 'If-None-Match': '"deploy-1"' }, upstream: new Response(null, { status: 304, headers: { ETag: '"deploy-1"' } }) });
    assert.equal(same.calls[0].headers.get('If-None-Match'), '"deploy-1"', name);
    assert.equal(same.response.status, 304, name);
    assert.equal(same.response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable', name);
  }
  const kept = [
    [base + 'index.html', 200, 'GET'],
    [base + 'fonts/NotoSerifKR-Regular.woff2', 200, 'GET'],
    [base + 'images/icon_small_ko.svg', 200, 'GET'],
    [base + 'theme-init.js', 200, 'GET'],
    ['https://bokdoong.com/work/app/hwp-lab/studio-guard.js', 200, 'GET'],
    ['https://bokdoong.com/work/app/hwp-lab/rhwp-0.8.7/sdk/index.js', 200, 'GET'],
    [base + 'assets/rhwp_bg-BkVWMBaR.wasm?x=1', 200, 'GET'],
    [base + 'assets/rhwp_bg-BkVWMBaR.wasm', 404, 'GET'],
    [base + 'assets/rhwp_bg-BkVWMBaR.wasm', 200, 'HEAD'],
    [base + 'assets/rhwp_bg.wasm', 200, 'GET'],
    ['https://bokdoong.com/work/app/hwp-lab/rhwp-next/studio/assets/index-oVYSsgk_.js', 200, 'GET'],
    ['https://bokdoong.com/work/app/assets/index-oVYSsgk_.js', 200, 'GET']
  ];
  for (const [url, status, method] of kept) {
    const { response } = await request(url, { method, upstream: new Response(method === 'HEAD' ? null : 'x', { status }) });
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', `${method} ${status} ${url}`);
  }
  // desk only redirects to bokdoong.com, so nothing there is kept either.
  const desk = await request('https://desk.bokdoong.com/work/app/hwp-lab/rhwp-0.8.7/studio/assets/rhwp_bg-BkVWMBaR.wasm');
  assert.equal(desk.response.status, 302);
  assert.equal(desk.calls.length, 0);
});

test('every HWP editor build file has a hashed name the keep rule matches; fonts and pages do not', async () => {
  const { readdir } = await import('node:fs/promises');
  const { editorHashedAsset } = await import('../../cloudflare/bokdoong-router.mjs');
  const pin = JSON.parse(await readFile(new URL('../../scripts/hwp-lab/rhwp-pin.json', import.meta.url), 'utf8'));
  const dir = `app/hwp-lab/rhwp-${pin.version}/studio/`;
  const at = path => new URL(`https://bokdoong.com/work/${dir}${path}`);
  const assets = await readdir(new URL(`../../${dir}assets/`, import.meta.url));
  assert.ok(assets.some(name => name.endsWith('.wasm')), 'the engine is in assets/');
  for (const name of assets) assert.equal(editorHashedAsset('bokdoong.com', at(`assets/${name}`)), true, name);
  for (const folder of ['fonts', 'images']) {
    for (const name of await readdir(new URL(`../../${dir}${folder}/`, import.meta.url))) {
      assert.equal(editorHashedAsset('bokdoong.com', at(`${folder}/${name}`)), false, `${folder}/${name}`);
    }
  }
  assert.equal(editorHashedAsset('bokdoong.com', at('index.html')), false);
});

// DOMAIN-nojoplus 1단계 → DOMAIN-workonplus PR-B → BRAND-복둥닷컴 ③: the app is on bokdoong.com. nojoplus.com / and /work/app/** answer one
// notice page (no Pages fetch, no automatic move) whose button keeps the path and ?query on bokdoong.com.
test('nojoplus.com root and /work/app/** answer the moved notice with a link that keeps path and ?query', async () => {
  for (const [path, href] of [
    ['/', 'https://workonplus.com/work/app/'],
    ['/?view=calendar', 'https://workonplus.com/work/app/?view=calendar'],
    ['/work/app', 'https://workonplus.com/work/app/'],
    ['/work/app?view=tasks', 'https://workonplus.com/work/app/?view=tasks'],
    ['/work/app/', 'https://workonplus.com/work/app/'],
    ['/work/app/?view=calendar&day=2026-11-01', 'https://workonplus.com/work/app/?view=calendar&amp;day=2026-11-01'],
    ['/work/app/login/?return=x', 'https://workonplus.com/work/app/login/?return=x'],
    ['/work/app/app.js?v=abc', 'https://workonplus.com/work/app/app.js?v=abc']
  ]) {
    const { response, calls } = await request(`https://nojoplus.com${path}`);
    assert.equal(response.status, 200, path);
    assert.equal(calls.length, 0, path);
    assert.equal(response.headers.get('Location'), null, path);
    assert.match(response.headers.get('Content-Type'), /^text\/html/, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store', path);
    assert.match(response.headers.get('X-Robots-Tag'), /noindex/, path);
    assert.match(response.headers.get('Content-Security-Policy'), /default-src 'none'/, path);
    assert.equal(response.headers.get('Set-Cookie'), null, path);
    const html = await response.text();
    assert.ok(html.includes('<title>WORK ON+에서 이어서 쓰세요</title>'), path);
    assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'), path);
    assert.doesNotMatch(html, /복둥닷컴|bokdoong/, path);
    assert.ok(html.includes('노동조합+는 노조 집행부·조합원 공간 중심으로 바꾸어 다시 출시할 예정'), path);
    assert.ok(html.includes(`<a class="go" href="${href}">WORK ON+ 열기</a>`), path);
    assert.equal((html.match(/<a /g) || []).length, 1, 'one link only');
    assert.doesNotMatch(html, /<script|http-equiv="refresh"/i, 'no automatic move');
  }
  const head = await request('https://nojoplus.com/work/app/', { method: 'HEAD' });
  assert.equal(head.response.status, 200);
  assert.equal(head.calls.length, 0);
  assert.equal(await head.response.text(), '');
});

test('the moved notice link is escaped and cannot leave workonplus.com', async () => {
  const { response } = await request('https://nojoplus.com/work/app/?a="><script>x</script>&b=\'');
  const html = await response.text();
  assert.doesNotMatch(html, /<script/i);
  const href = html.match(/<a class="go" href="([^"]*)"/)[1].replace(/&amp;/g, '&');
  assert.equal(new URL(href).origin, 'https://workonplus.com');
  assert.ok(new URL(href).pathname.startsWith('/work/app/'));
  // Paths outside /work/app/ never get the notice (and so never a link): // and ../ are not app paths.
  for (const path of ['//evil.example/work/app/', '/work/app/../../x']) {
    const r = await request(`https://nojoplus.com${path}`);
    assert.equal(r.response.status, 404, path);
    assert.equal(r.calls.length, 0, path);
  }
});

test('www.nojoplus.com still goes to nojoplus.com first (then the notice), and bokdoong.com never gets the notice', async () => {
  const www = await request('https://www.nojoplus.com/work/app/?view=calendar');
  assert.equal(www.response.status, 301);
  assert.equal(www.response.headers.get('Location'), 'https://nojoplus.com/work/app/?view=calendar');
  for (const url of ['https://bokdoong.com/work/app/']) {
    const { response, calls } = await request(url, {
      upstream: new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    });
    assert.equal(response.status, 200, url);
    assert.equal(calls.length, 1, url);
    assert.equal(await response.text(), '<!doctype html>', url);
  }
});

test('nojoplus.com favicon, short share address and about pages', async () => {
  const icon = await request('https://nojoplus.com/favicon.png', { upstream: new Response('png') });
  assert.equal(icon.calls[0].url, 'https://workonplus.github.io/work/personal/portal/favicon.png');
  assert.equal(icon.response.headers.get('Content-Type'), 'image/png');

  const slug = 'meeting-notes-abcdefgh';
  const short = await request(`https://nojoplus.com/s/${slug}`);
  assert.equal(short.response.status, 302);
  assert.equal(short.response.headers.get('Location'), `https://share.bokdoong.com/work/share/?s=${slug}`);
  assert.equal(short.calls.length, 0);

  for (const path of ['/work/about/', '/work/about/privacy/', '/work/about/about.css']) {
    const { response, calls } = await request(`https://nojoplus.com${path}`);
    assert.equal(response.status, 200, path);
    assert.equal(calls[0].url, `https://workonplus.github.io${path}`, path);
  }
  const noSlash = await request('https://nojoplus.com/work/about', {
    upstream: new Response(null, { status: 301, headers: { Location: 'https://workonplus.github.io/work/about/' } })
  });
  assert.equal(noSlash.response.headers.get('Location'), 'https://nojoplus.com/work/about/');
});

test('nojoplus.com sends other /work/ paths (share page, Web1) to work.bokdoong.com and 404s the rest', async () => {
  for (const path of ['/work/share/', '/work/press/', '/work/', '/work/aboutx/']) {
    const { response, calls } = await request(`https://nojoplus.com${path}`);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('Location'), `https://work.bokdoong.com${path}`, path);
    assert.equal(calls.length, 0, path);
  }
  for (const path of ['/robots.txt', '/about/', '/read-think-write/']) {
    const { response, calls } = await request(`https://nojoplus.com${path}`);
    assert.equal(response.status, 404, path);
    assert.equal(calls.length, 0, path);
  }
  const post = await request('https://nojoplus.com/work/app/', { method: 'POST' });
  assert.equal(post.response.status, 405);
  assert.equal(post.calls.length, 0);
});

test('www.nojoplus.com goes to the same path and ?query on nojoplus.com with 301 (http too)', async () => {
  for (const [url, location] of [
    ['https://www.nojoplus.com/', 'https://nojoplus.com/'],
    ['http://www.nojoplus.com/work/app/?view=calendar', 'https://nojoplus.com/work/app/?view=calendar'],
    ['https://WWW.nojoplus.com/work/about/', 'https://nojoplus.com/work/about/']
  ]) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 301, url);
    assert.equal(response.headers.get('Location'), location, url);
    assert.equal(calls.length, 0, url);
  }
});

test('old hosts still send Web2 visitors to bokdoong.com in one step (the app itself)', async () => {
  for (const [url, location] of [
    ['https://desk.bokdoong.com/', 'https://bokdoong.com/work/app/'],
    ['https://work.bokdoong.com/work/app/?view=calendar', 'https://bokdoong.com/work/app/?view=calendar'],
    ['https://arsenal.bokdoong.com/', 'https://bokdoong.com/work/app/?view=arsenal']
  ]) {
    const { response } = await request(url);
    assert.equal(response.status, 302, url);
    assert.equal(response.headers.get('Location'), location, url);
    const app = await request(location);
    assert.equal(app.response.status, 200, location);
    assert.equal(app.calls.length, 1, location);
  }
  for (const url of ['https://nojoplus.com.evil.example/work/app/', 'https://xnojoplus.com/work/app/', 'https://app.nojoplus.com/work/app/']) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 404, url);
    assert.equal(calls.length, 0, url);
  }
});

// BRAND-복둥닷컴 ③ (docs/design/domain-bokdoong.md): the app moved from workonplus.com to bokdoong.com.
const HTML_PAGE = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
const PHONE_APP = `${WEBVIEW} KPTUAndroid/0.5.70 KPTUVoice`;
const upstreamPage = calls => calls.filter(call => !call.url.startsWith(MANIFEST)).map(call => call.url.replace(/[?&]__fresh=\d+$/, ''));

test('bokdoong.com serves Web2 from the same Pages tree without credentials, with the Web2 headers', async () => {
  const { response, calls } = await request('https://bokdoong.com/work/app/?view=calendar', { upstream: HTML_PAGE() });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith('https://workonplus.github.io/work/app/?view=calendar&__fresh='));
  assert.equal(calls[0].headers.get('Cookie'), null);
  assert.equal(calls[0].headers.get('Authorization'), null);
  assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate');
  assert.ok(response.headers.get('Content-Security-Policy-Report-Only'));
  assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.match(response.headers.get('Set-Cookie') || '', /kptu_cache_epoch=/);
});

test('bokdoong.com serves the registered return pages and the phone app sign-in page itself (no further move)', async () => {
  for (const path of ['/work/app/onedrive-return.html?code=c&state=s', '/work/app/oauth-consent/?authorization_id=a', '/work/app/native-callback.html?native=android',
    '/work/app/native-callback.html?native=android-play&code=c', '/work/app/?view=calendar&google=error&reason=not_finished&native=android',
    '/work/app/?view=library&drive=error&reason=not_finished', '/work/app/login/?return=x', '/work/app/save/?url=x']) {
    const { response, calls } = await request(`https://bokdoong.com${path}`, { upstream: HTML_PAGE() });
    assert.equal(response.status, 200, path);
    assert.deepEqual(upstreamPage(calls), [`https://workonplus.github.io${path}`], path);
  }
});

test('bokdoong.com favicon, short share address, about pages and the Web1 move to work', async () => {
  const icon = await request('https://bokdoong.com/favicon.png', { upstream: new Response('png') });
  assert.equal(icon.calls[0].url, 'https://workonplus.github.io/work/personal/portal/favicon.png');
  const short = await request(`https://bokdoong.com/s/${SLUG}`);
  assert.equal(short.response.status, 302);
  assert.equal(short.response.headers.get('Location'), `https://share.bokdoong.com/work/share/?s=${SLUG}`);
  assert.equal(short.calls.length, 0);
  assert.equal((await request('https://bokdoong.com/s/x')).response.status, 404);
  for (const path of ['/work/about/', '/work/about/privacy/', '/work/about/terms/']) {
    const { response, calls } = await request(`https://bokdoong.com${path}`);
    assert.equal(response.status, 200, path);
    assert.equal(calls[0].url, `https://workonplus.github.io${path}`, path);
  }
  const noSlash = await request('https://bokdoong.com/work/about', {
    upstream: new Response(null, { status: 301, headers: { Location: 'https://workonplus.github.io/work/about/' } })
  });
  assert.equal(noSlash.response.headers.get('Location'), 'https://bokdoong.com/work/about/');
  for (const path of ['/work/share/', '/work/press/', '/work/', '/work/blog/']) {
    const { response, calls } = await request(`https://bokdoong.com${path}`);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('Location'), `https://work.bokdoong.com${path}`, path);
    assert.equal(calls.length, 0, path);
  }
  assert.equal((await request('https://bokdoong.com/work/app/', { method: 'POST' })).response.status, 405);
});

test('workonplus.com serves the app to every browser under the name WORK ON+ (이슈 5561): same Pages files, cache, CSP and security headers as bokdoong.com', async () => {
  const source = '<!doctype html><html><head><title>복둥닷컴</title><link rel="icon" href="./app-icon.svg?v=0123456789"><link rel="manifest" href="./windows-manifest.json?v=a"></head><body><img src="./app-icon.svg?v=0123456789"><span>복둥닷컴은</span><script src="./app.js?v=abc"></script></body></html>';
  const page = () => new Response(source, { headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"x"', 'Last-Modified': 'Fri, 01 Jan 2027 00:00:00 GMT' } });
  for (const path of ['/work/app/', '/work/app/?view=calendar&day=2027-01-02', '/work/app/index.html', '/work/app/login/?return=x', '/work/app/save/?url=x', '/work/app/?google=error&reason=not_finished&view=calendar', '/work/app/?view=library&drive=error']) {
    for (const ua of ['', BROWSER, WEBVIEW, `${WEBVIEW} KPTUAndroid/0.5.72 KPTUVoice`, `${WEBVIEW} KPTUWindows/1.0.0`]) {
      const headers = { 'User-Agent': ua, 'If-None-Match': '"x"', 'If-Modified-Since': 'Fri, 01 Jan 2027 00:00:00 GMT' };
      const { response, calls } = await request(`https://workonplus.com${path}`, { upstream: page(), headers });
      const same = await request(`https://bokdoong.com${path}`, { upstream: page(), headers: { 'User-Agent': ua } });
      assert.equal(response.status, 200, path);
      assert.equal(calls.length, 1, path);
      assert.equal(new URL(calls[0].url).pathname, path.split('?')[0], path);
      assert.equal(calls[0].headers.get('If-None-Match'), null, 'never a 304 that would keep the other name');
      for (const name of ['Cache-Control', 'Content-Type', 'Content-Security-Policy', 'Content-Security-Policy-Report-Only', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Clear-Site-Data', 'Set-Cookie', 'X-Robots-Tag'])
        assert.equal(response.headers.get(name), same.response.headers.get(name), `${path} ${name}`);
      assert.equal(response.headers.get('ETag'), null);
      const html = await response.text();
      assert.doesNotMatch(html, /복둥닷컴|bokdoong/, path);
      assert.ok(html.includes('<title>WORK ON+</title>') && html.includes('<span>WORK ON+는</span>') && html.includes('"./icons/workon/app-icon.svg"') && html.includes('src="./app.js?v=abc"'), path);
      assert.equal(await same.response.text(), source, 'bokdoong.com is byte for byte as before');
      assert.equal(same.response.headers.get('ETag'), '"x"');
    }
  }
  for (const [from, to] of [['/?view=calendar', '/work/app/?view=calendar'], ['/work/app?view=tasks', '/work/app/?view=tasks'], ['/', '/work/app/']]) {
    const { response, calls } = await request(`https://workonplus.com${from}`, { headers: { 'User-Agent': BROWSER } });
    assert.equal(response.status, 302, from);
    assert.equal(response.headers.get('Location'), `https://workonplus.com${to}`, from);
    assert.equal(calls.length, 0, from);
  }
});

// The installed phone app up to 0.5.70 starts on workonplus.com and turns bokdoong.com app addresses back into workonplus.com
// itself (android-app ShellRules.movedToHome), so any move here would lock it out or go round and round.
test('the old phone app keeps getting the app on workonplus.com, on every address it opens, and is never sent to bokdoong.com', async () => {
  for (const ua of [PHONE_APP, `${WEBVIEW} KPTUAndroid/0.5.17`, `${WEBVIEW} KPTUAndroid/0.6.0 WorkOnPlay/1`]) {
    for (const path of ['/work/app/', '/work/app/?view=calendar', '/work/app/?handoff=sealed&reason=x', '/work/app/?google=finish&reason=ticket', '/work/app/?google=error&reason=x',
      '/work/app/?drive=error', '/work/app/login/', '/work/app/index.html', '/work/app/native-callback.html?native=android', '/work/app/onedrive-return.html?code=c&state=s',
      '/work/app/oauth-consent/?authorization_id=a', '/work/app/app.js', '/work/app/save/']) {
      const { response, calls } = await request(`https://workonplus.com${path}`, { upstream: HTML_PAGE(), headers: { 'User-Agent': ua } });
      assert.equal(response.status, 200, path);
      assert.deepEqual(upstreamPage(calls), [`https://workonplus.github.io${path}`], path);
      assert.equal(calls[0].headers.get('User-Agent'), null, path);
    }
    for (const [path, location] of [['/', 'https://workonplus.com/work/app/'], ['/?view=tasks', 'https://workonplus.com/work/app/?view=tasks'], ['/work/app', 'https://workonplus.com/work/app/']]) {
      const { response } = await request(`https://workonplus.com${path}`, { headers: { 'User-Agent': ua } });
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get('Location'), location, path);
    }
  }
  // Same Web2 rules as before for it: cache, CSP and security headers.
  const page = await request('https://workonplus.com/work/app/', { upstream: HTML_PAGE(), headers: { 'User-Agent': PHONE_APP } });
  assert.equal(page.response.headers.get('Cache-Control'), 'no-cache, must-revalidate');
  assert.equal(page.response.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.ok(page.response.headers.get('Content-Security-Policy-Report-Only'));
  // The mark opens nothing else: other hosts and the notice on nojoplus.com are the same with it.
  const nojo = await request('https://nojoplus.com/work/app/', { headers: { 'User-Agent': PHONE_APP } });
  assert.equal(nojo.calls.length, 0);
  assert.equal((await request('https://blog.bokdoong.com/work/app/', { headers: { 'User-Agent': PHONE_APP } })).response.status, 404);
  assert.equal((await request('https://share.bokdoong.com/work/app/', { headers: { 'User-Agent': PHONE_APP } })).response.status, 404);
});

test('workonplus.com sends registered return addresses to the same address on bokdoong.com with 302', async () => {
  for (const [path, location] of [
    ['/work/app/onedrive-return.html?code=c&state=s', 'https://bokdoong.com/work/app/onedrive-return.html?code=c&state=s'],
    ['/work/app/oauth-consent/?authorization_id=a', 'https://bokdoong.com/work/app/oauth-consent/?authorization_id=a'],
    ['/work/app/oauth-consent', 'https://bokdoong.com/work/app/oauth-consent']
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const { response, calls } = await request(`https://workonplus.com${path}`, { method, headers: { 'User-Agent': BROWSER } });
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get('Location'), location, path);
      assert.equal(response.headers.get('Cache-Control'), 'no-store', path);
      assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer', path);
      assert.equal(calls.length, 0, path);
    }
    // The address it goes to answers there: no second move.
    const next = await request(location.replace(/oauth-consent$/, 'oauth-consent/'), { upstream: HTML_PAGE() });
    assert.equal(next.response.status, 200, location);
  }
  // 이슈 5561: a Google connection that began here finishes here (the sign-in is on this address), with the #fragment untouched.
  for (const path of ['/work/app/?view=calendar&google=error&reason=not_finished', '/work/app/?view=calendar&google=error&reason=not_finished&native=android', '/work/app/?view=library&drive=error&reason=not_finished', '/work/app/?google=denied&native=android']) {
    const { response, calls } = await request(`https://workonplus.com${path}`, { upstream: HTML_PAGE(), headers: { 'User-Agent': BROWSER } });
    assert.equal(response.status, 200, path);
    assert.equal(calls.length, 1, path);
  }
});

test('workonplus.com still answers the phone app sign-in return page to a browser, and the files of a tab that is already open', async () => {
  for (const path of ['/work/app/native-callback.html?native=android', '/work/app/native-callback.html?native=android-play&code=c&lr=x', '/work/app/origin-redirect.js?v=abc',
    '/work/app/native-auth-bridge.js?v=abc', '/work/app/calendar.js?v=abc', '/work/app/sw.js', '/work/app/icons/app-icon-512.png', '/work/app/html-frame-host.html',
    '/work/app/hwp-lab/rhwp-0.8.7/studio/index.html', '/work/app/hwp-lab/warm.html']) {
    const { response, calls } = await request(`https://workonplus.com${path}`, { upstream: HTML_PAGE(), headers: { 'User-Agent': BROWSER } });
    assert.equal(response.status, 200, path);
    assert.equal(new URL(upstreamPage(calls)[0]).pathname, path.split('?')[0], path);
    assert.equal(calls.length, path.includes('?v=') ? calls.length : 1, path);
    assert.equal(calls[0].headers.get('Cookie'), null, path);
    assert.equal(calls[0].headers.get('Authorization'), null, path);
  }
  // The preview picture of share cards already sent (work.bokdoong.com/work/app/icons/…) reaches the icon in one step.
  const og = await request('https://work.bokdoong.com/work/app/icons/app-icon-512.png');
  assert.equal(og.response.status, 302);
  assert.equal(og.response.headers.get('Location'), 'https://bokdoong.com/work/app/icons/app-icon-512.png');
});

test('the notice link never carries a sealed sign-in value and cannot leave workonplus.com', async () => {
  for (const host of ['nojoplus.com']) {
    const { response } = await request(`https://${host}/work/app/?handoff=sealed-value&view=home`);
    const html = await response.text();
    assert.ok(!html.includes('sealed-value'), host);
    assert.ok(html.includes('href="https://workonplus.com/work/app/?view=home"'), host);
  }
  const { response } = await request('https://nojoplus.com/work/app/?a="><script>x</script>');
  const html = await response.text();
  assert.doesNotMatch(html, /<script/i);
  const href = html.match(/<a class="go" href="([^"]*)"/)[1].replace(/&amp;/g, '&');
  assert.equal(new URL(href).origin, 'https://workonplus.com');
  for (const path of ['//evil.example/work/app/', '/work/app/../../x']) {
    const r = await request(`https://workonplus.com${path}`);
    assert.equal(r.response.status, 404, path);
    assert.equal(r.calls.length, 0, path);
  }
});

test('workonplus.com keeps the favicon, /s/ short addresses, about pages and the Web1 move; refuses POST', async () => {
  // 기본 탭 아이콘 주소도 WORK ON+ 그림(PNG) 하나. 있는 파일인지는 tests/workon-face.test.mjs.
  for (const path of ['/favicon.png', '/favicon.ico']) {
    const icon = await request(`https://workonplus.com${path}`, { upstream: new Response('png', { headers: { 'Content-Type': 'application/octet-stream' } }) });
    assert.equal(icon.calls[0].url, 'https://workonplus.github.io/work/app/icons/workon/app-icon-48.png');
    assert.equal(icon.response.headers.get('Content-Type'), 'image/png');
  }
  const short = await request(`https://workonplus.com/s/${SLUG}`);
  assert.equal(short.response.status, 302);
  assert.equal(short.response.headers.get('Location'), `https://share.workonplus.com/work/share/?s=${SLUG}`);
  assert.equal((await request('https://workonplus.com/s/x')).response.status, 404);
  for (const path of ['/work/about/', '/work/about/privacy/', '/work/about/delete-account/']) {
    const { response, calls } = await request(`https://workonplus.com${path}`);
    assert.equal(response.status, 200, path);
    assert.equal(calls[0].url, `https://workonplus.github.io${path}`, path);
  }
  for (const path of ['/work/share/', '/work/press/', '/work/']) {
    const { response, calls } = await request(`https://workonplus.com${path}`);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('Location'), `https://work.bokdoong.com${path}`, path);
    assert.equal(calls.length, 0, path);
  }
  for (const path of ['/robots.txt', '/about/', '/post/abcdef0123']) assert.equal((await request(`https://workonplus.com${path}`)).response.status, 404, path);
  assert.equal((await request('https://workonplus.com/work/app/', { method: 'POST' })).response.status, 405);
});

test('www.workonplus.com goes to the same path and ?query on workonplus.com with 301 (http too)', async () => {
  for (const [url, location] of [
    ['https://www.workonplus.com/', 'https://workonplus.com/'],
    ['http://www.workonplus.com/work/app/?view=calendar', 'https://workonplus.com/work/app/?view=calendar'],
    ['https://WWW.workonplus.com/work/about/', 'https://workonplus.com/work/about/']
  ]) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 301, url);
    assert.equal(response.headers.get('Location'), location, url);
    assert.equal(calls.length, 0, url);
  }
  const http = await request('http://workonplus.com/work/app/?view=tasks');
  assert.equal(http.response.status, 301);
  assert.equal(http.response.headers.get('Location'), 'https://workonplus.com/work/app/?view=tasks');
});

test('workonplus.com look-alike hosts are not served', async () => {
  for (const url of ['https://workonplus.com.evil.example/work/app/', 'https://xworkonplus.com/work/app/',
    'https://app.workonplus.com/work/app/', 'https://www.www.workonplus.com/work/app/']) {
    const { response, calls } = await request(url);
    assert.equal(response.status, 404, url);
    assert.equal(calls.length, 0, url);
  }
});

// BLOG ②-b (docs/design/blog.md 5절·9절), BRAND-복둥닷컴 ③: the blog is on blog.bokdoong.com; its old addresses go there.
const BLOG_HTML = () => new Response('<!doctype html><title>블로그</title>', { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'x=1', ETag: '"a"' } });
test('blog: the addresses already sent on bokdoong.com go to the same address on blog.bokdoong.com with 302', async () => {
  for (const path of ['/board/0123456789', '/board/0123456789?page=2', '/post/abcdef0123', '/post/abcdef0123?fb=1', '/post/abcdef0123/preview-image']) {
    for (const ua of [BROWSER, TELEGRAM, PHONE_APP]) {
      for (const method of ['GET', 'HEAD']) {
        const { response, calls } = await request(`https://bokdoong.com${path}`, { method, headers: { 'User-Agent': ua } });
        assert.equal(response.status, 302, path);
        assert.equal(response.headers.get('Location'), `https://blog.bokdoong.com${path}`, path);
        assert.equal(response.headers.get('Cache-Control'), 'no-store', path);
        assert.match(response.headers.get('X-Robots-Tag'), /noindex/, path);
        assert.equal(calls.length, 0, path);
      }
    }
  }
  // Wrong key shapes are not blog addresses, and no other host sends anyone to the blog.
  for (const path of ['/board/', '/board/ABCDEF0123', '/board/012345678', '/board/01234567890', '/post/0123456789/', '/post/zzzzzzzzzz', '/board/0123456789/x', '/boards/0123456789',
    '/board/0123456789/preview-image', '/post//evil.example']) {
    const { response, calls } = await request(`https://bokdoong.com${path}`);
    assert.equal(response.status, 404, path);
    assert.equal(calls.length, 0, path);
  }
  for (const host of ['workonplus.com', 'nojoplus.com', 'desk.bokdoong.com', 'work.bokdoong.com', 'share.bokdoong.com']) {
    assert.equal((await request(`https://${host}/post/abcdef0123`)).response.status, 404, host);
  }
});
test('blog: the request never forwards cookies, authorization or the incoming ?query to Pages for the page', async () => {
  const { calls, fetchInits } = await request('https://blog.bokdoong.com/board/0123456789?page=2', { upstream: BLOG_HTML() });
  assert.equal(new URL(calls[0].url).search, '');
  assert.equal(calls[0].headers.get('Cookie'), null);
  assert.equal(calls[0].headers.get('Authorization'), null);
  assert.equal(fetchInits[0], undefined);
});
test('blog: wrong key shapes are not the blog', async () => {
  for (const path of ['/board/', '/board/ABCDEF0123', '/board/012345678', '/board/01234567890', '/post/0123456789/', '/post/zzzzzzzzzz', '/board/0123456789/x', '/boards/0123456789']) {
    const { response, calls } = await request(`https://blog.bokdoong.com${path}`, { upstream: BLOG_HTML() });
    assert.equal(response.status, 404, path);
    assert.equal(calls.length, 0, path);
  }
});
test('blog: its own files are served on blog.bokdoong.com only, with the same hardening', async () => {
  for (const path of ['/work/blog/blog.js', '/work/blog/blog.css', '/work/app/sr-render.mjs', '/work/app/ed-doc.css']) {
    const { response, calls } = await request(`https://blog.bokdoong.com${path}?v=abcdef`, { upstream: new Response('x', { headers: { 'Content-Type': 'text/javascript', 'Set-Cookie': 'a=b' } }) });
    assert.equal(response.status, 200, path);
    assert.equal(calls[0].url, `https://workonplus.github.io${path}?v=abcdef`, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, must-revalidate', path);
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive', path);
    assert.equal(response.headers.get('Set-Cookie'), null, path);
  }
  for (const host of ['bokdoong.com', 'workonplus.com', 'nojoplus.com', 'work.bokdoong.com', 'desk.bokdoong.com']) {
    const other = await request(`https://${host}/work/blog/blog.js`, { upstream: BLOG_HTML() });
    assert.notEqual(other.response.status, 200, host);
    assert.equal(other.calls.length, 0, host);
    assert.notEqual(other.response.headers.get('Content-Security-Policy'), "frame-ancestors 'none'", host);
  }
});
// BRAND-복둥닷컴 ③ (docs/design/domain-bokdoong.md): the blog's own host answers the blog and nothing else.
test('blog.bokdoong.com: /, /board/<key>, /post/<key> and its files are the blog; every other address is 404', async () => {
  for (const path of ['/', '/?utm=x', '/board/0123456789', '/board/0123456789?page=2', '/post/abcdef0123', '/post/abcdef0123?fb=1']) {
    for (const method of ['GET', 'HEAD']) {
      const { response, calls } = await request(`https://blog.bokdoong.com${path}`, { method, upstream: BLOG_HTML() });
      assert.equal(response.status, 200, path);
      assert.deepEqual(calls.map(call => call.url), ['https://workonplus.github.io/work/blog/index.html'], path);
      assert.equal(calls[0].headers.get('Cookie'), null, path);
      assert.equal(response.headers.get('Cache-Control'), 'no-store', path);
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive', path);
      assert.equal(response.headers.get('Content-Security-Policy'), "frame-ancestors 'none'", path);
      assert.equal(response.headers.get('Set-Cookie'), null, path);
    }
  }
  const { BLOG_FILES } = await import('../../cloudflare/bokdoong-router.mjs');
  for (const path of BLOG_FILES) {
    const { response, calls } = await request(`https://blog.bokdoong.com${path}`, { upstream: new Response('x') });
    assert.equal(response.status, 200, path);
    assert.equal(new URL(calls[0].url).pathname, path);
  }
  // The app, its sign-in pages, the share page, short addresses, about and Web1 are not on this host.
  for (const path of ['/work/app/', '/work/app', '/work/app/app.js', '/work/app/login/', '/work/app/native-callback.html', '/work/app/onedrive-return.html',
    '/work/share/', '/work/about/', '/work/', '/work/blog/', '/favicon.ico', `/s/${SLUG}`, '/cc-board', '/board/', '/post/ABCDEF0123', '/post/abcdef0123/x',
    '/work/app/?google=error&native=android']) {
    const { response, calls } = await request(`https://blog.bokdoong.com${path}`, { upstream: BLOG_HTML() });
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('Location'), null, path);
    assert.equal(calls.length, 0, path);
  }
  const http = await request('http://blog.bokdoong.com/post/abcdef0123');
  assert.equal(http.response.status, 301);
  assert.equal(http.response.headers.get('Location'), 'https://blog.bokdoong.com/post/abcdef0123');
  assert.equal((await request('https://blog.bokdoong.com/', { method: 'POST' })).response.status, 405);
});
test('blog.bokdoong.com: a preview bot gets the card with the new address; look-alike hosts are not served', async () => {
  const page = () => new Response('<!doctype html><html><head><title>블로그</title></head></html>', { headers: { 'Content-Type': 'text/html' } });
  const { text } = await shareRequest('https://blog.bokdoong.com/post/abcdef0123', { page,
    read: () => Response.json({ ok: true, page: { title: '제목', image: true } }) });
  assert.ok(text.includes('<meta property="og:url" content="https://blog.bokdoong.com/post/abcdef0123">'));
  assert.ok(text.includes('<meta property="og:image" content="https://blog.bokdoong.com/post/abcdef0123/preview-image">'));
  for (const host of ['blog.bokdoong.com.evil.example', 'xblog.bokdoong.com', 'www.blog.bokdoong.com', 'blog.workonplus.com',
    'share.bokdoong.com.evil.example', 'xshare.bokdoong.com', 'www.share.bokdoong.com', 'share.nojoplus.com', 'app.bokdoong.com', 'bokdoong.com.evil.example']) {
    for (const path of ['/', '/work/share/', '/work/app/']) {
      const { response, calls } = await request(`https://${host}${path}`);
      assert.equal(response.status, 404, host + path);
      assert.equal(calls.length, 0, host + path);
    }
  }
});
// BRAND-복둥닷컴 ③: the share page's second host has exactly the same allow list as share.workonplus.com.
test('share.bokdoong.com answers the share page and its files like share.workonplus.com, and nothing else', async () => {
  const { SHARE_APP_FILES } = await import('../../cloudflare/bokdoong-router.mjs');
  for (const path of ['/work/share/', '/work/share/share.js', '/work/share/frame.html', '/work/favicon.svg', ...SHARE_APP_FILES,
    '/', '/work/share?t=x', '/work/app/', '/work/app/app.js', '/work/app/login/', '/work/about/', '/work/', `/s/${SLUG}`, '/favicon.ico']) {
    const seen = {};
    for (const host of ['share.workonplus.com', 'share.bokdoong.com']) {
      const { response, calls } = await request(`https://${host}${path}`, { upstream: new Response('x') });
      // 탭 아이콘만 주소의 이름을 따른다(이슈 5561): share.workonplus.com은 WORK ON+의 그림.
      seen[host] = [response.status, (response.headers.get('Location') || '').replace(host, 'HOST'), response.headers.get('Cache-Control'),
        calls.map(call => call.url.replace('/work/app/icons/workon/app-icon.svg', '/work/favicon.svg')).join()];
    }
    assert.deepEqual(seen['share.bokdoong.com'], seen['share.workonplus.com'], path);
  }
  assert.equal((await request('https://share.bokdoong.com/work/share/')).response.status, 200);
  assert.equal((await request('https://share.bokdoong.com/work/app/app.js')).response.status, 404);
  const card = await shareRequest(`https://share.bokdoong.com/work/share/?s=${SLUG}`, { read: () => Response.json({ ok: true, page: { title: '제목', image: true } }) });
  assert.equal(ogTitle(card.text), '제목');
  assert.ok(card.text.includes(`content="https://share.bokdoong.com/work/share/preview-image?s=${SLUG}"`));
});
test('blog: the served file list matches the page import graph exactly (no drift, nothing extra)', async () => {
  const { BLOG_FILES } = await import('../../cloudflare/bokdoong-router.mjs');
  const { readFileSync } = await import('node:fs');
  const path = await import('node:path');
  const seen = new Set();
  const walk = f => {
    if (seen.has(f)) return;
    seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:import|export)[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const r = m[1] || m[2] || m[3];
      if (r.startsWith('.')) walk(path.normalize(path.join(path.dirname(f), r.split('?')[0])));
    }
  };
  walk('blog/blog.js');
  const css = ['app/theme-tokens.css', 'app/sr-blocks.css', 'app/ed-doc.css', 'blog/blog.css'];
  const html = readFileSync('blog/index.html', 'utf8');
  for (const c of css) assert.ok(html.includes(path.relative('blog', c)), c);
  const want = new Set([...seen, ...css, 'blog/index.html', 'favicon.svg'].map(f => '/work/' + f));
  assert.deepEqual([...BLOG_FILES].sort(), [...want].sort());
});

// S86-09: the card shows the title, the first words and the first photo; Telegram and KakaoTalk (and the other preview fetchers) alike.
const KAKAO = 'facebookexternalhit/1.1;kakaotalk-scrap/1.0; (+https://devtalk.kakao.com/t/scrap/33984)';
const PREVIEW_UAS = [
  TELEGRAM, KAKAO, 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Twitterbot/1.0',
  'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  'Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)', 'WhatsApp/2.23.20.0', 'Mozilla/5.0 (compatible; LinkedInBot/1.0)',
  'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/538.1 (KHTML, like Gecko) Pinterestbot/1.0'
];
const PEOPLE_UAS = [BROWSER, '', 'Googlebot/2.1 (+http://www.google.com/bot.html)',
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36 KAKAOTALK 10.4.0',
  'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 Line/13.1.0 Chrome/120 Mobile Safari/537.36'];
const metaOf = (html, key) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(html)?.[1];
const fullInfo = { ok: true, page: { title: '가짜 제목', description: '가짜 첫 문장입니다.', image: true } };

test('every preview fetcher (Telegram, KakaoTalk, Facebook, X, Slack, Discord, Naver, …) gets title, first sentence and photo; people and search bots do not', async () => {
  for (const ua of PREVIEW_UAS) {
    const { response, text, reads } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua, read: () => Response.json(fullInfo) });
    assert.equal(response.status, 200, ua);
    assert.equal(reads.length, 1, ua);
    assert.equal(ogTitle(text), '가짜 제목', ua);
    assert.equal(metaOf(text, 'og:description'), '가짜 첫 문장입니다.', ua);
    assert.equal(metaOf(text, 'twitter:description'), '가짜 첫 문장입니다.', ua);
    assert.equal(metaOf(text, 'og:image'), `https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`, ua);
    assert.equal(metaOf(text, 'twitter:image'), metaOf(text, 'og:image'), ua);
    assert.equal(metaOf(text, 'twitter:card'), 'summary_large_image', ua);
    assert.equal(metaOf(text, 'og:image:width'), undefined, ua);
    assert.equal(response.headers.get('Cache-Control'), 'no-store', ua);
  }
  for (const ua of PEOPLE_UAS) {
    const { reads, text } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua });
    assert.equal(reads.length, 0, ua);
    assert.equal(text, SHARE_HTML, ua);
  }
});

test('a card without photo or first sentence keeps the shared icon and plain card; nothing is invented', async () => {
  const { text, response } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua: KAKAO,
    read: () => Response.json({ ok: true, page: { title: '제목만' } }) });
  assert.equal(response.status, 200);
  assert.equal(ogTitle(text), '제목만');
  assert.equal(metaOf(text, 'og:description'), undefined);
  assert.equal(metaOf(text, 'og:image'), 'https://workonplus.com/work/app/icons/workon/app-icon-512.png');
  assert.equal(metaOf(text, 'og:image:width'), '512');
  assert.equal(metaOf(text, 'twitter:card'), 'summary');
  assert.ok(!text.includes('preview-image'));
});

test('the first sentence is escaped, one line and at most about 120 characters; the lookup shape has no link value in the address', async () => {
  const { text, reads } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua: KAKAO,
    read: () => Response.json({ ok: true, page: { title: 't', description: '"><script>x</script>\n줄\u0000바꿈 ' + '가'.repeat(300), image: false } }) });
  const d = metaOf(text, 'og:description');
  assert.ok(!text.includes('<script>'));
  assert.ok(!d.includes('\n') && !d.includes('"'));
  assert.ok(Array.from(d.replace(/&[a-z#0-9]+;/g, 'x')).length <= 121, d.length);
  assert.ok(d.endsWith('…'));
  assert.equal(metaOf(text, 'og:image'), 'https://workonplus.com/work/app/icons/workon/app-icon-512.png');
  assert.ok(!reads[0].url.includes(SHARE_TOKEN));
});

test('a short address (bokdoong.com/s/…) card points the photo at the short address; the token or address never appears elsewhere', async () => {
  const { text, reads } = await shareRequest(`https://bokdoong.com/s/${SLUG}`, { ua: KAKAO, read: () => Response.json(fullInfo) });
  assert.equal(metaOf(text, 'og:image'), `https://share.bokdoong.com/work/share/preview-image?s=${SLUG}`);
  assert.deepEqual(JSON.parse(reads[0].body), { slug: SLUG, preview: true });
  assert.equal(text.split(SLUG).length - 1, 2, 'only in og:image and twitter:image');
});

test('preview lookup failing gives the plain card for every fetcher (a missing link looks like a link without text)', async () => {
  for (const ua of [TELEGRAM, KAKAO]) {
    for (const read of [() => Response.json({ error: 'not_found' }, { status: 404 }), () => { throw new TypeError('down'); }, () => Response.json({ ok: true, page: { title: ' ', image: true } })]) {
      const { text } = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua, read });
      assert.equal(text, WORKON_CARD);
    }
  }
});

test('the card photo: only for a well-formed link value, as the picture bytes of the first photo, cached for minutes', async () => {
  const PIC = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  for (const ua of [KAKAO, TELEGRAM, BROWSER]) {
    const { response, reads, pages, logged } = await shareRequest(`https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`, { ua,
      read: () => new Response(PIC, { headers: { 'Content-Type': 'image/png' } }) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
    assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
    assert.equal(response.headers.get('Content-Length'), String(PIC.length));
    assert.deepEqual(JSON.parse(reads[0].body), { token: SHARE_TOKEN, image: true });
    assert.equal(reads[0].url, SHARE_READ);
    assert.ok(!reads[0].url.includes(SHARE_TOKEN));
    assert.equal(pages.length, 0, 'GitHub Pages never sees it');
    assert.deepEqual(logged, []);
  }
  const head = await shareRequest(`https://share.workonplus.com/work/share/preview-image?s=${SLUG}`, { method: 'HEAD', read: () => new Response(PIC, { headers: { 'Content-Type': 'image/jpeg' } }) });
  assert.equal(head.response.status, 200);
  assert.equal(head.response.headers.get('Content-Length'), String(PIC.length));
  assert.equal(head.text, '');
  assert.deepEqual(JSON.parse(head.reads[0].body), { slug: SLUG, image: true });
});

test('the card photo is the same 404 for no/malformed link value, unknown/off/expired links, odd answers and slow lookups; no lookup without a value', async () => {
  for (const url of ['https://share.workonplus.com/work/share/preview-image', 'https://share.workonplus.com/work/share/preview-image?t=short',
    `https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}&t=${SHARE_TOKEN}`, `https://share.workonplus.com/work/share/preview-image?x=${SHARE_TOKEN}`,
    'https://share.workonplus.com/work/share/preview-image?s=minja-rail-k7q2']) {
    const { response, reads } = await shareRequest(url);
    assert.equal(response.status, 404, url);
    assert.equal(reads.length, 0, url);
  }
  const bodies = [];
  const odd = [
    () => Response.json({ error: 'not_found' }, { status: 404 }),
    () => Response.json({ error: 'unavailable' }, { status: 503 }),
    () => new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
    () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
    () => new Response(new Uint8Array(1500001), { headers: { 'Content-Type': 'image/jpeg' } }),
    () => new Response(new Uint8Array(0), { headers: { 'Content-Type': 'image/jpeg' } }),
    () => new Response(null, { status: 302, headers: { Location: 'https://example.org/x.png' } }),
    () => { throw new TypeError('down'); }
  ];
  for (const read of odd) {
    const { response, text } = await shareRequest(`https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`, { read });
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    bodies.push(text);
  }
  assert.equal(new Set(bodies).size, 1, 'every failure reads the same, so existence cannot be told');
  const { SHARE_IMAGE_TIMEOUT_MS } = await import('../../cloudflare/bokdoong-router.mjs');
  assert.ok(SHARE_IMAGE_TIMEOUT_MS > 0 && SHARE_IMAGE_TIMEOUT_MS <= 5000);
});

test('the card photo route answers on work only and takes no other method', async () => {
  const post = await shareRequest(`https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`, { method: 'POST' });
  assert.notEqual(post.response.status, 200); assert.equal(post.reads.length, 0);
  const desk = await shareRequest(`https://desk.bokdoong.com/work/share/preview-image?t=${SHARE_TOKEN}`);
  assert.notEqual(desk.response.status, 200); assert.equal(desk.reads.length, 0);
});

// BLOG-미리보기 (#3717): a link-preview bot on blog.bokdoong.com/post/<key> gets og tags for that one post; people and hidden posts get the page unchanged.
const BLOG_KEY = 'abcdef0123';
const BLOG_PAGE_HTML = '<!doctype html><html><head><title>블로그</title></head><body></body></html>';
async function blogPreviewRequest(path, { ua = TELEGRAM, read = () => Response.json({ ok: true, page: { title: '가짜 <글> "제목"', description: '첫 문장입니다.', image: true } }), method = 'GET' } = {}) {
  const reads = [], pages = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    if (req.url.startsWith('https://xmlkxfjeagycwttklxjw.supabase.co/')) { reads.push(JSON.parse(await req.text())); return read(req); }
    pages.push(req.url);
    return new Response(BLOG_PAGE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': String(Buffer.byteLength(BLOG_PAGE_HTML)) } });
  };
  try {
    const response = await router.fetch(new Request(`https://blog.bokdoong.com${path}`, { method, headers: { 'User-Agent': ua } }));
    return { response, text: await response.text(), reads, pages };
  } finally { globalThis.fetch = originalFetch; }
}
test('blog preview: a bot on /post/<key> gets title, description and first photo address, escaped; the lookup is a POST body', async () => {
  for (const ua of [TELEGRAM, 'kakaotalk-scrap/1.0']) {
    const { response, text, reads, pages } = await blogPreviewRequest(`/post/${BLOG_KEY}`, { ua });
    assert.equal(response.status, 200);
    assert.ok(text.includes('<meta property="og:title" content="가짜 &lt;글&gt; &quot;제목&quot;">'));
    assert.ok(text.includes('<title>가짜 &lt;글&gt; &quot;제목&quot;</title>'));
    assert.ok(text.includes('<meta property="og:description" content="첫 문장입니다.">'));
    assert.ok(text.includes(`<meta property="og:image" content="https://blog.bokdoong.com/post/${BLOG_KEY}/preview-image">`));
    assert.ok(text.includes('summary_large_image'));
    assert.deepEqual(reads, [{ blog: 'post', post: BLOG_KEY, preview: true }]);
    assert.deepEqual(pages, ['https://workonplus.github.io/work/blog/index.html']);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
    assert.equal(response.headers.get('Content-Length'), null);
  }
});
test('blog preview: without a photo the card is a plain summary; people and non-post addresses never ask the server', async () => {
  const noPhoto = await blogPreviewRequest(`/post/${BLOG_KEY}`, { read: () => Response.json({ ok: true, page: { title: '제목만' } }) });
  assert.ok(!noPhoto.text.includes('og:image'));
  assert.ok(noPhoto.text.includes('content="summary"'));
  for (const [path, ua] of [[`/post/${BLOG_KEY}`, BROWSER], ['/', TELEGRAM], ['/board/0123456789', TELEGRAM], [`/post/${BLOG_KEY}?x=1`, TELEGRAM]]) {
    const { text, reads } = await blogPreviewRequest(path, { ua });
    assert.equal(reads.length, 0, path);
    assert.equal(text, BLOG_PAGE_HTML, path);
  }
  const head = await blogPreviewRequest(`/post/${BLOG_KEY}`, { method: 'HEAD' });
  assert.equal(head.reads.length, 0);
});
test('blog preview: unknown, hidden or failing lookups give the page unchanged (a card never tells whether a post exists)', async () => {
  for (const read of [() => Response.json({ error: 'not_found' }, { status: 404 }), () => Response.json({ error: 'unavailable' }, { status: 503 }),
    () => Response.json({ ok: true, page: { title: ' ' } }), () => { throw new TypeError('down'); }]) {
    const { response, text } = await blogPreviewRequest(`/post/${BLOG_KEY}`, { read });
    assert.equal(response.status, 200);
    assert.equal(text, BLOG_PAGE_HTML);
  }
});
test('blog preview image: /post/<key>/preview-image relays the first photo bytes, else the same 404', async () => {
  const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const ok = await (async () => {
    const reads = [], originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => { const req = new Request(input, init); reads.push(JSON.parse(await req.text())); return new Response(PNG, { headers: { 'Content-Type': 'image/png' } }); };
    try { const r = await router.fetch(new Request(`https://blog.bokdoong.com/post/${BLOG_KEY}/preview-image`, { headers: { 'User-Agent': TELEGRAM } })); return { r, reads, bytes: new Uint8Array(await r.arrayBuffer()) }; }
    finally { globalThis.fetch = originalFetch; }
  })();
  assert.equal(ok.r.status, 200);
  assert.equal(ok.r.headers.get('Content-Type'), 'image/png');
  assert.deepEqual([...ok.bytes], [...PNG]);
  assert.deepEqual(ok.reads, [{ blog: 'post', post: BLOG_KEY, image: true }]);
  for (const path of ['/post/ABCDEF0123/preview-image', `/post/${BLOG_KEY}/preview-image?x=1`]) {
    const { response } = await request(`https://blog.bokdoong.com${path}`, { upstream: BLOG_HTML() });
    assert.notEqual(response.status, 200, path);
  }
  const miss = await request(`https://blog.bokdoong.com/post/${BLOG_KEY}/preview-image`, { upstream: Response.json({ error: 'not_found' }, { status: 404 }) });
  assert.equal(miss.response.status, 404);
});

// SHR1(#3717): 텔레그램 수집기는 유럽에서 링크를 가져간다. Worker도 그 가까이에서 돌고, 머리가 없으면 share-page-read도
// 부른 쪽 가까운 지역(유럽)에서 돌아 서울 DB를 여러 번 오가며 2초 상한을 넘겨 일반 카드가 나간다. 모든 Worker 조회는 DB와 같은 지역에서 돌게 묻는다.
test('every share-page-read lookup from the Worker pins the function to the database region (x-region: ap-northeast-2)', async () => {
  const cases = [
    `https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`,
    `https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`,
    'https://blog.bokdoong.com/post/abcdef0123',
    'https://blog.bokdoong.com/post/abcdef0123/preview-image'
  ];
  for (const url of cases) {
    const regions = [];
    const { reads } = await shareRequest(url, {
      read: (req) => { regions.push(req.headers.get('x-region')); return Response.json({ error: 'not_found' }, { status: 404 }); }
    });
    assert.equal(reads.length, 1, url);
    assert.deepEqual(regions, ['ap-northeast-2'], url);
    assert.deepEqual(reads[0].headers.sort(), ['content-type', 'x-region'], url);
  }
});

// BLOG 주소 ①(docs/design/blog.md 6-4 ①, 요청 #3650): share.workonplus.com answers the share page only (a different origin
// from the app). work.bokdoong.com keeps answering the same page until the 301 step.
test('share.workonplus.com serves the share page, its app files and favicon.svg from Pages without credentials', async () => {
  for (const [url, pagesUrl] of [
    ['https://share.workonplus.com/work/share/', 'https://workonplus.github.io/work/share/'],
    ['https://share.workonplus.com/work/share/share.css', 'https://workonplus.github.io/work/share/share.css'],
    ['https://share.workonplus.com/work/share/frame.html', 'https://workonplus.github.io/work/share/frame.html'],
    ['https://share.workonplus.com/work/favicon.svg', 'https://workonplus.github.io/work/app/icons/workon/app-icon.svg'],
    ...['/work/app/theme-tokens.css', '/work/app/ed-render.mjs', '/work/app/share-pages-model.mjs'].map(path => [`https://share.workonplus.com${path}`, `https://workonplus.github.io${path}`])
  ]) {
    const { response, calls, fetchInits } = await request(url);
    assert.equal(response.status, 200, url);
    assert.equal(calls.length, 1, url);
    const sent = calls[0] instanceof Request ? calls[0] : new Request(calls[0], fetchInits[0]);
    assert.equal(sent.url, pagesUrl, url);
    assert.equal(sent.headers.get('Cookie'), null, url);
    assert.equal(sent.headers.get('Authorization'), null, url);
  }
});

test('share.workonplus.com answers nothing of the app, about, short addresses or old Web1 paths', async () => {
  for (const path of ['/work/app/', '/work/app', '/work/app/?view=calendar', '/work/app/app.js', '/work/app/index.html',
    '/work/about/', '/work/personal/', '/work/press/', '/s/minja-rail-k7q2m9xa', '/favicon.ico', '/favicon.png', '/board/x', '/post/x']) {
    const { response, calls } = await request(`https://share.workonplus.com${path}`);
    assert.equal(response.status, 404, path);
    assert.equal(calls.length, 0, path);
    assert.equal(response.headers.get('Location'), null, path);
  }
  const root = await request('https://share.workonplus.com/');
  assert.equal(root.response.status, 302);
  assert.equal(root.response.headers.get('Location'), 'https://share.workonplus.com/work/share/');
  assert.equal(root.calls.length, 0);
});

test('share links on share.workonplus.com: people get the static page, preview bots get the card with the photo on the same host', async () => {
  const people = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { ua: BROWSER });
  assert.equal(people.response.status, 200);
  assert.equal(people.reads.length, 0);
  assert.equal(people.pages.length, 1);
  assert.equal(new URL(people.pages[0].url).search, '');
  assert.equal(people.response.headers.get('Cache-Control'), 'no-store');

  const bot = await shareRequest(`https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`, { read: () => Response.json(fullInfo) });
  assert.equal(bot.response.status, 200);
  assert.equal(ogTitle(bot.text), '가짜 제목');
  assert.equal(metaOf(bot.text, 'og:image'), `https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`);
  // the first host keeps its own picture address
  const old = await shareRequest(`https://work.bokdoong.com/work/share/?t=${SHARE_TOKEN}`, { read: () => Response.json(fullInfo) });
  assert.equal(metaOf(old.text, 'og:image'), `https://work.bokdoong.com/work/share/preview-image?t=${SHARE_TOKEN}`);

  const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const image = await shareRequest(`https://share.workonplus.com/work/share/preview-image?t=${SHARE_TOKEN}`, {
    read: () => new Response(PICTURE, { headers: { 'Content-Type': 'image/jpeg' } }) });
  assert.equal(image.response.status, 200);
  assert.equal(image.response.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(image.pages.length, 0);
  assert.deepEqual(JSON.parse(image.reads[0].body), { token: SHARE_TOKEN, image: true });

  const slash = await shareRequest(`https://share.workonplus.com/work/share?t=${SHARE_TOKEN}`);
  assert.equal(slash.response.status, 301);
  assert.equal(slash.response.headers.get('Location'), `https://share.workonplus.com/work/share/?t=${SHARE_TOKEN}`);
  assert.equal(slash.reads.length + slash.pages.length, 0);
});

// BLOG 주소 ②(요청 #3650), BRAND-복둥닷컴 ③: links are made on share.bokdoong.com; old work.bokdoong.com share links move there with 301
// (same path and ?query), while link-preview bots keep getting the card and its picture on the old address.
test('old share links: people go to share.bokdoong.com with 301 (same path and value), nothing is looked up or fetched', async () => {
  for (const [from, to] of [
    [`https://work.bokdoong.com/work/share/?t=${SHARE_TOKEN}`, `https://share.bokdoong.com/work/share/?t=${SHARE_TOKEN}`],
    [`https://work.bokdoong.com/work/share?t=${SHARE_TOKEN}`, `https://share.bokdoong.com/work/share/?t=${SHARE_TOKEN}`],
    [`https://work.bokdoong.com/work/share/?s=${SLUG}`, `https://share.bokdoong.com/work/share/?s=${SLUG}`],
    ['https://work.bokdoong.com/work/share/', 'https://share.bokdoong.com/work/share/'],
    ['https://work.bokdoong.com/work/share', 'https://share.bokdoong.com/work/share/'],
  ]) {
    const { response, reads, pages } = await shareRequest(from, { ua: BROWSER });
    assert.equal(response.status, 301, from);
    assert.equal(response.headers.get('Location'), to, from);
    assert.equal(response.headers.get('Cache-Control'), 'no-store', from);
    assert.equal(reads.length + pages.length, 0, from);
  }
});

test('old share links: preview bots still get the card on the old address; the picture stays there too', async () => {
  const bot = await shareRequest(`https://work.bokdoong.com/work/share/?t=${SHARE_TOKEN}`, { read: () => Response.json(fullInfo) });
  assert.equal(bot.response.status, 200);
  assert.equal(ogTitle(bot.text), '가짜 제목');
  assert.equal(metaOf(bot.text, 'og:image'), `https://work.bokdoong.com/work/share/preview-image?t=${SHARE_TOKEN}`);
  const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const image = await shareRequest(`https://work.bokdoong.com/work/share/preview-image?t=${SHARE_TOKEN}`, {
    read: () => new Response(PICTURE, { headers: { 'Content-Type': 'image/jpeg' } }) });
  assert.equal(image.response.status, 200);
  // a bot on an address with no link value is moved like a person
  const plain = await shareRequest('https://work.bokdoong.com/work/share/');
  assert.equal(plain.response.status, 301);
});

test('short addresses: people go to the share page on share.bokdoong.com; the bot card photo points there too', async () => {
  for (const [host, share] of [['bokdoong.com', 'share.bokdoong.com'], ['nojoplus.com', 'share.bokdoong.com'], ['workonplus.com', 'share.workonplus.com']]) {
    const people = await shareRequest(`https://${host}/s/${SLUG}`, { ua: BROWSER });
    assert.equal(people.response.status, 302, host);
    assert.equal(people.response.headers.get('Location'), `https://${share}/work/share/?s=${SLUG}`, host);
  }
  const bot = await shareRequest(`https://bokdoong.com/s/${SLUG}`, { read: () => Response.json(fullInfo) });
  assert.equal(metaOf(bot.text, 'og:image'), `https://share.bokdoong.com/work/share/preview-image?s=${SLUG}`);
});
