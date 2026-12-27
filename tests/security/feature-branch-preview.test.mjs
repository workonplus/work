import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import router from '../../cloudflare/bokdoong-router.mjs';
import { WEB2_ENFORCE_CSP, web2CspPage } from '../../cloudflare/web2-csp.mjs';
import { parsePreviewList, injectPreview, GUARD_SOURCE, LIST_PATH, MAX_PREVIEWS, branchOf } from '../../scripts/preview-model.mjs';

// OPS-기능갈래미리보기: 허용 목록 갈래만 굽기, 미리보기 표시(noindex·띠·설치 앱 돌려보내기), 서비스 워커 범위, 로그인 뿌리, Worker 보호 헤더.
const root = resolve(import.meta.dirname, '../..');
const read = path => readFileSync(resolve(root, path), 'utf8');


test('main의 허용 목록은 모양이 맞고 한도 안이다(넣고 빼기는 CC가 작은 PR로)', () => {
  const names = parsePreviewList(read(LIST_PATH));
  assert.ok(Array.isArray(names) && names.length <= MAX_PREVIEWS);
});

test('허용 목록 모양: 이름 규칙·중복·개수·모르는 칸을 거절한다', () => {
  assert.deepEqual(parsePreviewList('{"previews":[{"name":"closet-seam"},{"name":"webzine"}]}'), ['closet-seam', 'webzine']);
  for (const bad of [
    '{"previews":[{"name":"../x"}]}', '{"previews":[{"name":"Closet"}]}', '{"previews":[{"name":"-a"}]}',
    '{"previews":[{"name":"a/b"}]}', '{"previews":[{"name":"a"},{"name":"a"}]}', '{"previews":[{"name":"a","branch":"main"}]}',
    '{"previews":{}}', '{"previews":[],"x":1}', '[]',
    JSON.stringify({ previews: Array.from({ length: MAX_PREVIEWS + 1 }, (_, i) => ({ name: `p${i}` })) })
  ]) assert.throws(() => parsePreviewList(bad), bad);
  assert.equal(branchOf('closet-seam'), 'preview/closet-seam');
});

test('띠 이름은 글자로만 들어가고, head 없는 HTML도 검색 제외가 붙는다', () => {
  assert.match(injectPreview('<!doctype html><p>x</p>', { name: 'a', guardSrc: './preview-guard.js' }), /^<!doctype html><meta name="robots"/);
  assert.match(injectPreview('<p>x</p>', { name: 'a', guardSrc: './g.js' }), /^<meta name="robots"/);
});

test('설치 앱 돌려보내기: 폰·윈도우 앱이면 운영 첫 화면으로, 브라우저면 그대로', () => {
  for (const [ua, expected] of [['Mozilla/5.0 KPTUAndroid/0.5.60', '/work/app/'], ['KPTUWindows/1.0', '/work/app/'], ['Mozilla/5.0 Chrome', null]]) {
    let replaced = null, written = '';
    vm.runInNewContext(GUARD_SOURCE, {
      navigator: { userAgent: ua },
      location: { pathname: '/work/app/preview/a/login/', replace: to => { replaced = to; } },
      document: { write: text => { written += text; } }
    });
    assert.equal(replaced, expected, ua);
    assert.equal(written ? 'stop' : null, expected ? 'stop' : null, ua);
  }
});

test('로그인 뿌리: 미리보기에서는 미리보기 폴더, 운영은 그대로', () => {
  const source = read('app/auth-service.js');
  const rootOf = pathname => {
    const window = { KPTURuntime: { config: { url: 'https://example.test', key: 'synthetic' }, session: { write() {} } } };
    vm.runInNewContext(source, { window, location: { origin: 'https://workonplus.com', pathname }, URL, fetch: async () => ({}) });
    return window.KPTUAuth;
  };
  assert.equal(rootOf('/work/app/').APP_ROOT, 'https://workonplus.com/work/app/');
  assert.equal(rootOf('/work/app/login/').APP_ROOT, 'https://workonplus.com/work/app/');
  assert.equal(rootOf('/app/index.html').APP_ROOT, 'https://workonplus.com/app/');
  const preview = rootOf('/work/app/preview/closet-seam/login/');
  assert.equal(preview.APP_ROOT, 'https://workonplus.com/work/app/preview/closet-seam/');
  assert.equal(preview.loginUrl('https://workonplus.com/work/app/preview/closet-seam/?view=x').startsWith('https://workonplus.com/work/app/preview/closet-seam/login/?return='), true);
  // 미리보기 로그인은 미리보기 밖(운영)으로 돌려보내지 않는다.
  assert.equal(preview.safeReturn('https://workonplus.com/work/app/?view=x'), 'https://workonplus.com/work/app/preview/closet-seam/');
  // 이름 모양이 아니면 운영 뿌리.
  assert.equal(rootOf('/work/app/preview/../x/').APP_ROOT, 'https://workonplus.com/work/app/');
});

async function request(url, upstream) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => upstream;
  try { return await router.fetch(new Request(url)); } finally { globalThis.fetch = original; }
}
const html = () => new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

test('Worker: 미리보기 첫 화면·로그인은 운영과 같은 CSP, 미리보기 전부 검색 제외, 운영 화면은 검색 제외 없음', async () => {
  for (const path of ['/work/app/preview/a/', '/work/app/preview/a/index.html', '/work/app/preview/closet-seam/login/', '/work/app/preview/closet-seam/login/index.html']) {
    assert.equal(web2CspPage(path), true, path);
    const response = await request(`https://workonplus.com${path}`, html());
    assert.equal(response.headers.get('Content-Security-Policy'), WEB2_ENFORCE_CSP, path);
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow', path);
    assert.ok(response.headers.get('X-Frame-Options'), path);
  }
  for (const path of ['/work/app/preview/A/', '/work/app/preview/a/b/', '/work/app/preview/', '/work/app/preview/a/my-work.html']) assert.equal(web2CspPage(path), false, path);
  const js = await request('https://workonplus.com/work/app/preview/a/app.js', new Response('x', { headers: { 'Content-Type': 'text/javascript' } }));
  assert.equal(js.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const prod = await request('https://workonplus.com/work/app/', html());
  assert.equal(prod.headers.get('X-Robots-Tag'), null);
});

test('workflow: 운영 검사 뒤·올리기 전에 미리보기를 더하고, 갈래 push는 main의 Pages 배포만 시작한다', () => {
  const pages = read('.github/workflows/pages-deploy.yml');
  const order = ['node scripts/check-girok-words.mjs', 'node scripts/build-previews.mjs .github/feature-previews.json "$RUNNER_TEMP/pages-out" --face=girok', 'actions/upload-pages-artifact@']
    .map(text => pages.indexOf(text));
  assert.ok(order.every(i => i >= 0) && order[0] < order[1] && order[1] < order[2], `${order}`);
  const rebuild = read('.github/workflows/preview-rebuild.yml');
  assert.match(rebuild, /^on:\n  push:\n    branches: \['preview\/\*\*'\]\n\npermissions:\n  contents: read\n/m);
  assert.doesNotMatch(rebuild, /pull_request|workflow_run|secrets\.|contents: write|pages: write|id-token|checkout/);
  assert.match(rebuild, /contents\/\.github\/feature-previews\.json\?ref=main/);
  assert.match(rebuild, /gh workflow run pages-deploy\.yml --repo "\$GITHUB_REPOSITORY" --ref main/);
  assert.equal([...rebuild.matchAll(/github\.ref_name/g)].length, 1);
  assert.match(rebuild, /REF_NAME: \$\{\{ github\.ref_name \}\}/);
});

test('기능 갈래 push는 미리보기 다시 굽기만 깨운다(다른 workflow는 main·태그·PR에서만, 또는 preview/**를 뺌)', async () => {
  const { readdirSync } = await import('node:fs');
  const dir = resolve(root, '.github/workflows');
  const wakes = [];
  for (const name of readdirSync(dir).filter(n => /\.ya?ml$/.test(n)).sort()) {
    const source = readFileSync(resolve(dir, name), 'utf8').replace(/\r\n/g, '\n');
    const on = source.match(/^on:\n((?:[ \t]+.*\n|[ \t]*\n|[ \t]*#.*\n)*)/m)?.[1] || '';
    const push = on.match(/^  push:[ \t]*\n((?:    .*\n|[ \t]*\n)*)/m)?.[1];
    if (push === undefined) continue;
    const branches = push.match(/^    branches: \[([^\]]*)\]/m)?.[1] ?? push.match(/^    branches:\n((?:      - .*\n)+)/m)?.[1];
    if (branches !== undefined) { if (/preview|\*/.test(branches.replace(/'main'|main/g, ''))) wakes.push(name); continue; }
    if (/^    branches-ignore:\n      - 'preview\/\*\*'\n/m.test(push)) continue;
    if (/^    tags:/m.test(push) && !/^    branches/m.test(push)) continue;
    wakes.push(name);
  }
  assert.deepEqual(wakes, ['preview-rebuild.yml']);
});
