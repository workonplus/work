// SEC-Web2CSP: Web2 첫 화면·로그인 화면과 작은 화면 넷(저장 창·동의·폰 앱 복귀·원드라이브 복귀)의 CSP와 referrer 정책.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import router from '../cloudflare/bokdoong-router.mjs';
import {WEB2_CSP, WEB2_ENFORCE_CSP, WEB2_ENFORCE_DIRECTIVES, WEB2_ENFORCE_CSP_NEXT, WEB2_ENFORCE_NEXT_DIRECTIVES, WEB2_REFERRER_POLICY, WEB2_REPORTING_ENDPOINTS, CSP_REPORT_URL, CSP_REPORT_GROUP, THEME_BOOTSTRAP_HASH, web2Csp, web2CspPage} from '../cloudflare/web2-csp.mjs';

const PAGES = ['app/index.html', 'app/login/index.html', 'app/oauth-consent/index.html'];
const directive = name => WEB2_CSP.split('; ').find(part => part.startsWith(name + ' '))?.split(' ').slice(1) || null;

for (const path of PAGES) {
  const html = readFileSync(path, 'utf8');
  test(`${path}: 인라인 스크립트는 테마 첫 줄 하나뿐이고 정책의 해시와 같다`, () => {
    const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(([, attrs]) => !/\bsrc=/.test(attrs));
    assert.equal(inline.length, 1);
    assert.match(inline[0][1], /data-kptu-theme-bootstrap/);
    const hash = `'sha256-${createHash('sha256').update(inline[0][2]).digest('base64')}'`;
    assert.equal(hash, THEME_BOOTSTRAP_HASH);
    assert.ok(directive('script-src').includes(hash));
  });
  test(`${path}: <style>·on…=·style= 없음, referrer meta 있음, meta CSP 없음(헤더로만)`, () => {
    assert.doesNotMatch(html, /<style[\s>]/i);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
    assert.doesNotMatch(html, /\sstyle\s*=/i);
    assert.match(html, /<meta name="referrer" content="strict-origin-when-cross-origin">/);
    assert.ok(html.indexOf('name="referrer"') < html.indexOf('rel="stylesheet"'));
    assert.doesNotMatch(html, /http-equiv="Content-Security-Policy/i);
  });
}

// 정책을 받는 작은 화면: 인라인 스크립트(테마 첫 줄 말고)와 on…= 속성이 없어야 정책을 붙여도 그대로 돈다.
for (const path of ['app/save/index.html', 'app/native-callback.html', 'app/onedrive-return.html']) {
  test(`${path}: 인라인 스크립트·on…=·<style> 없음(스크립트는 파일로만)`, () => {
    const html = readFileSync(path, 'utf8');
    for (const [, attrs] of html.matchAll(/<script\b([^>]*)>/g)) assert.match(attrs, /\bsrc="\.{1,2}\/[a-z-]+\.js"/);
    assert.doesNotMatch(html, /<style[\s>]|\son[a-z]+\s*=/i);
  });
}

test('정책: 스크립트는 eval·인라인 없이, 플러그인·base 바꾸기·남의 화면 안 넣기 막음', () => {
  const script = directive('script-src');
  assert.ok(script.includes("'self'"));
  for (const bad of ["'unsafe-inline'", "'unsafe-eval'", 'https:', '*', 'data:', 'blob:']) assert.ok(!script.includes(bad), bad);
  assert.deepEqual(directive('script-src-attr'), ["'none'"]);
  assert.deepEqual(directive('object-src'), ["'none'"]);
  assert.deepEqual(directive('base-uri'), ["'self'"]);
  assert.deepEqual(directive('frame-ancestors'), ["'self'"]);
  assert.ok(directive('connect-src').includes('https://xmlkxfjeagycwttklxjw.supabase.co'));
  // 넓은 와일드카드(모든 https)는 쓰지 않는다.
  for (const part of WEB2_CSP.split('; ')) assert.ok(!part.split(' ').slice(1).some(v => v === 'https:' || v === '*'), part);
  assert.equal(WEB2_REFERRER_POLICY, 'strict-origin-when-cross-origin');
});

// OPS1(#3646) CSP 2단계 준비: 지운 Web1 게시판 원문 읽기 주소와 쓰지 않는 실시간(wss:)은 정책에 없다(넓히지 않고 좁히기만).
test('정책: 옛 Web1 게시판 원문 주소·wss: 없음, 앱 코드도 그 주소를 부르지 않는다', () => {
  const connect = directive('connect-src');
  assert.ok(!connect.includes('https://raw.githubusercontent.com'));
  assert.ok(!connect.some(v => v.startsWith('wss:')));
  for (const file of ['app/index.html', 'app/app.js', 'app/loader-v2.js']) assert.doesNotMatch(readFileSync(file, 'utf8'), /raw\.githubusercontent\.com/);
});

// #3646 CSP 다음 판 준비: 지금 막는 것 + 연결·영상·칸막이. Worker는 아직 붙이지 않는다. 값은 1단계와 한 글자도 다르지 않다.
test('다음 막는 정책(준비): 지금 것 + 연결·영상·칸막이, img-src·default-src는 아직 없음, Worker는 아직 안 씀', () => {
  const next = WEB2_ENFORCE_CSP_NEXT.split('; '), names = next.map(part => part.split(' ')[0]);
  assert.deepEqual(names, [...WEB2_ENFORCE_NEXT_DIRECTIVES]);
  assert.deepEqual(names, [...WEB2_ENFORCE_DIRECTIVES, 'connect-src', 'media-src', 'frame-src']);
  for (const part of next) assert.ok(WEB2_CSP.split('; ').includes(part), part);
  assert.ok(!names.includes('img-src') && !names.includes('default-src'), '기사 사진(읽을 거리 원문)은 보고만');
  assert.ok(!/report-(uri|to)/.test(WEB2_ENFORCE_CSP_NEXT));
  assert.doesNotMatch(readFileSync('cloudflare/bokdoong-router.mjs', 'utf8'), /WEB2_ENFORCE_CSP_NEXT/);
  // 읽을 거리 원문의 기사 사진은 기사 사이트 주소에서 바로 온다 — img-src를 넣기 전에 정할 것.
  assert.match(readFileSync('app/now-detail.js', 'utf8'), /<img class="nd-img" data-nd-img src="\$\{esc\(b\.src\)\}"/);
});

// OPS1(#3646) 2단계: 막는 정책의 지시어 목록을 고정한다. 값은 보고 전용 정책과 한 글자도 다르지 않고, 넓히는 값이 없다.
test('막는 정책: 스크립트 쪽 + 스타일·글꼴·manifest·form, 1단계 값 그대로, 보고 지시어 없음', () => {
  const enforce = WEB2_ENFORCE_CSP.split('; ');
  assert.deepEqual(enforce.map(part => part.split(' ')[0]), [...WEB2_ENFORCE_DIRECTIVES]);
  assert.deepEqual(WEB2_ENFORCE_DIRECTIVES, ['script-src', 'script-src-attr', 'worker-src', 'object-src', 'base-uri', 'frame-ancestors',
    'style-src', 'font-src', 'manifest-src', 'form-action']);
  for (const part of enforce) assert.ok(WEB2_CSP.split('; ').includes(part), part);
  assert.ok(!/report-(uri|to)/.test(WEB2_ENFORCE_CSP));
  for (const bad of ["'unsafe-inline'", "'unsafe-eval'", 'https:', '*', 'data:']) assert.ok(!enforce[0].split(' ').includes(bad), bad);
  for (const part of ["frame-ancestors 'self'", "object-src 'none'", "script-src-attr 'none'", "form-action 'self'", "manifest-src 'self'", "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"]) assert.ok(enforce.includes(part), part);
  // 그림·연결·영상·칸막이는 보고만: default-src(또는 frame-src를 대신하는 child-src)가 끼면 이들이 막히므로 함께 없어야 한다.
  for (const name of ['default-src', 'child-src', 'img-src', 'connect-src', 'media-src', 'frame-src']) assert.ok(!enforce.some(part => part.startsWith(name + ' ')), name);
});

// 사진 장소별 보기(이슈 5455번): 구글 지도에 필요한 주소만 정확히 연다. 구글 안내의 넓은 줄(*.googleapis.com·*.gstatic.com)이나 eval은 쓰지 않는다.
test('정책: 구글 지도 주소는 정확한 네 곳뿐, 그 밖의 구글 넓은 줄 없음', () => {
  const at = host => WEB2_CSP.split('; ').filter(part => part.split(' ').includes(host)).map(part => part.split(' ')[0]);
  assert.deepEqual(at('https://maps.googleapis.com'), ['script-src', 'img-src', 'connect-src']);
  assert.deepEqual(at('https://maps.gstatic.com'), ['img-src']);
  assert.deepEqual(at('https://fonts.googleapis.com'), ['style-src']); assert.deepEqual(at('https://fonts.gstatic.com'), ['font-src']);
  assert.doesNotMatch(WEB2_CSP, /\*\.(?:googleapis|gstatic|google|ggpht|googleusercontent)\.com/);
  assert.deepEqual([...WEB2_CSP.matchAll(/https:\/\/[\w.-]*(?:googleapis|gstatic)\.com/g)].map(m => m[0]).filter((v, i, a) => a.indexOf(v) === i).sort(), ['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://maps.googleapis.com', 'https://maps.gstatic.com', 'https://www.googleapis.com']);
});

// SEC-Web2CSP I-5 보고 받는 곳: 보고 전용 정책에 report-to(새 방식)·report-uri(옛 방식)가 붙고, 둘 다 Edge csp-report 하나를 가리킨다.
test('정책: report-to·report-uri가 Edge csp-report를 가리키고, 여전히 보고 전용(막는 정책에는 없음)', () => {
  assert.equal(CSP_REPORT_URL, 'https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/csp-report');
  assert.deepEqual(directive('report-to'), [CSP_REPORT_GROUP]);
  assert.deepEqual(directive('report-uri'), [CSP_REPORT_URL]);
  assert.equal(WEB2_REPORTING_ENDPOINTS, `${CSP_REPORT_GROUP}="${CSP_REPORT_URL}"`);
  assert.match(CSP_REPORT_GROUP, /^[a-z0-9-]+$/);
  // 보고 주소만 바꾼 정책은 나머지 지시어가 같다(E2E는 시험 서버 주소로 바꿔 쓴다).
  const other = web2Csp('http://127.0.0.1:1/__csp-report');
  assert.equal(other.replace('http://127.0.0.1:1/__csp-report', CSP_REPORT_URL), WEB2_CSP);
  assert.equal(WEB2_CSP.split('; ').filter(p => p.startsWith('report-')).length, 2);
  assert.ok(WEB2_CSP.endsWith(`report-to ${CSP_REPORT_GROUP}`));
});

async function request(url, upstream) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => upstream;
  try { return await router.fetch(new Request(url)); } finally { globalThis.fetch = original; }
}
const page = (status = 200) => new Response(status === 304 ? null : '<!doctype html>', {status, headers: status === 304 ? {} : {'Content-Type': 'text/html; charset=utf-8'}});

test('Worker: workonplus.com의 Web2 첫 화면·로그인 화면·작은 화면 넷에만 CSP와 Referrer-Policy를 붙인다', async () => {
  for (const url of ['https://workonplus.com/work/app/', 'https://workonplus.com/work/app/index.html', 'https://workonplus.com/work/app/login/', 'https://workonplus.com/work/app/login/index.html', 'https://workonplus.com/work/app/?view=calendar',
    'https://workonplus.com/work/app/save/?u=https%3A%2F%2Fnews.example.com%2F', 'https://workonplus.com/work/app/save/index.html', 'https://workonplus.com/work/app/oauth-consent/?authorization_id=x', 'https://workonplus.com/work/app/oauth-consent/index.html',
    'https://workonplus.com/work/app/native-callback.html?native=android', 'https://workonplus.com/work/app/onedrive-return.html']) {
    for (const status of [200, 304]) {
      const response = await request(url, page(status));
      assert.equal(response.headers.get('Content-Security-Policy-Report-Only'), WEB2_CSP, `${url} ${status}`);
      assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
      assert.equal(response.headers.get('Reporting-Endpoints'), WEB2_REPORTING_ENDPOINTS, `${url} ${status}`);
      // OPS1 2단계: 이 두 화면의 막는 CSP는 WEB2_ENFORCE_CSP(frame-ancestors 포함). 그림·연결·영상·칸막이는 계속 보고만.
      assert.equal(response.headers.get('Content-Security-Policy'), WEB2_ENFORCE_CSP, `${url} ${status}`);
    }
  }
});

test('Worker: 다른 화면·파일·공유 페이지·오류 응답에는 붙이지 않는다', async () => {
  for (const [url, upstream] of [
    ['https://workonplus.com/work/app/html-frame-host.html', page()],
    ['https://workonplus.com/work/app/save/missing.html', page(404)],
    ['https://workonplus.com/work/app/hwp-lab/rhwp-0.8.7/studio/index.html', page()],
    ['https://workonplus.com/work/app/app.js', new Response('js', {headers: {'Content-Type': 'text/javascript'}})],
    ['https://workonplus.com/work/app/login/missing/', page(404)],
    ['https://work.bokdoong.com/work/share/', page()],
    ['https://work.bokdoong.com/work/', page()]
  ]) {
    const response = await request(url, upstream);
    assert.equal(response.headers.get('Content-Security-Policy-Report-Only'), null, url);
    assert.equal(response.headers.get('Reporting-Endpoints'), null, url);
  }
  assert.equal(web2CspPage('/work/app/login'), false);
  assert.equal(web2CspPage('/work/app/login/'), true);
});

// SEC-보안헤더: Web2 모든 응답에 끼워 넣기 금지(frame-ancestors·X-Frame-Options)와 형식 추측 금지(nosniff).
test('Worker: workonplus.com의 Web2 응답 전부에 frame-ancestors·X-Frame-Options·nosniff를 붙인다', async () => {
  for (const [url, upstream] of [
    ['https://workonplus.com/work/app/', page()],
    ['https://workonplus.com/work/app/?view=calendar', page(304)],
    ['https://workonplus.com/work/app/login/', page()],
    ['https://workonplus.com/work/app/html-frame-host.html', page()],
    ['https://workonplus.com/work/app/hwp-lab/rhwp-0.8.7/studio/index.html', page()],
    ['https://workonplus.com/work/app/app.js', new Response('js', {headers: {'Content-Type': 'text/javascript'}})],
    ['https://workonplus.com/work/app/login/missing/', page(404)]
  ]) {
    const response = await request(url, upstream);
    const cspPage = url.endsWith('/work/app/') || url.endsWith('/work/app/?view=calendar') || url.endsWith('/work/app/login/');
    assert.equal(response.headers.get('Content-Security-Policy'), cspPage ? WEB2_ENFORCE_CSP : "frame-ancestors 'self'", url);
    assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN', url);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff', url);
  }
  // 첫 화면은 막는 헤더(WEB2_ENFORCE_CSP)와 보고 전용 CSP가 함께 붙는다.
  const home = await request('https://workonplus.com/work/app/', page());
  assert.equal(home.headers.get('Content-Security-Policy-Report-Only'), WEB2_CSP);
});

test('Worker: Web2 밖(공유 페이지·Web1)에는 이번 헤더를 붙이지 않는다', async () => {
  for (const url of ['https://work.bokdoong.com/work/share/', 'https://work.bokdoong.com/work/']) {
    const response = await request(url, page());
    assert.equal(response.headers.get('X-Frame-Options'), null, url);
    assert.equal(response.headers.get('Content-Security-Policy'), null, url);
  }
});

test('Worker: 저장해 둔 판(edge cache)을 돌려줄 때도 같은 헤더를 붙인다', async () => {
  const stored = new Response('js', {headers: {'Content-Type': 'text/javascript', 'Cache-Control': 'public, max-age=31536000, immutable'}});
  const original = globalThis.caches;
  globalThis.caches = {default: {match: async () => stored.clone(), put: async () => {}}};
  try {
    const response = await request('https://workonplus.com/work/app/app.js?v=abc', new Response('never'));
    assert.equal(await response.text(), 'js');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  } finally { globalThis.caches = original; }
});

test('Cloudflare 방문 통계: 스크립트 주소·보내는 곳만 좁게 열고, 막는 정책에도 스크립트가 들어간다(2026-12-18 사용자 결정)', async () => {
  const m = await import('../cloudflare/web2-csp.mjs');
  const get = (csp, name) => csp.split('; ').find(d => d.startsWith(name + ' ')) || '';
  assert.ok(get(m.WEB2_CSP, 'script-src').split(' ').includes('https://static.cloudflareinsights.com'));
  assert.ok(get(m.WEB2_ENFORCE_CSP, 'script-src').split(' ').includes('https://static.cloudflareinsights.com'));
  assert.ok(get(m.WEB2_CSP, 'connect-src').split(' ').includes('https://cloudflareinsights.com'));
  assert.ok(!/\*\.cloudflareinsights|'unsafe-inline'|'unsafe-eval'/.test(get(m.WEB2_ENFORCE_CSP, 'script-src')));
});
