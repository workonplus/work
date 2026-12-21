import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import vm from 'node:vm';
import router from '../../cloudflare/bokdoong-router.mjs';
import { WEB2_ENFORCE_CSP, web2CspPage } from '../../cloudflare/web2-csp.mjs';
import {
  parsePreviewList, buildPreview, addPreviews, injectPreview, GUARD_SOURCE, LIST_PATH, MAX_PREVIEWS, branchOf
} from '../../scripts/build-previews.mjs';

// OPS-기능갈래미리보기: 허용 목록 갈래만 굽기, 미리보기 표시(noindex·띠·설치 앱 돌려보내기), 서비스 워커 범위, 로그인 뿌리, Worker 보호 헤더.
const root = resolve(import.meta.dirname, '../..');
const read = path => readFileSync(resolve(root, path), 'utf8');

const tree = () => ({
  'app/index.html': '<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<script src="./pwa.js"></script>\n<script type="module" src="./app.js"></script>\n</head>\n<body class="x">\n<main></main>\n</body>\n</html>\n',
  'app/login/index.html': '<!doctype html><html><head><script src="../auth-service.js"></script></head><body><p>로그인</p></body></html>',
  'app/app.js': "import './b.js';\n",
  'app/b.js': 'export const b = 1;\n',
  'app/auth-service.js': '// a\n',
  'app/pwa.js': read('app/pwa.js'),
  'app/sw.js': read('app/sw.js'),
  'app/release-notes/20261221-0000-x.json': '{}',
  'app/preview/other/index.html': '<html></html>',
  'docs/secret-plan.md': 'x',
  'scripts/build-pages.mjs': 'evil'
});

test('main의 허용 목록은 처음엔 빈 목록이고 모양이 맞다', () => {
  assert.deepEqual(parsePreviewList(read(LIST_PATH)), []);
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

test('미리보기 빌드: app/만 굽고 app/preview/<이름>/로 옮기며 ?v=·검색 제외·띠·돌려보내기를 넣는다', () => {
  const out = buildPreview(tree(), 'closet-seam');
  const keys = Object.keys(out);
  assert.ok(keys.every(key => key.startsWith('app/preview/closet-seam/')), keys.join());
  assert.ok(!keys.some(key => key.includes('docs/') || key.includes('scripts/') || key.includes('release-notes') || key.includes('asset-manifest') || key.includes('/preview/other/')));
  const index = out['app/preview/closet-seam/index.html'];
  assert.match(index, /<head>\s*<meta name="robots" content="noindex,nofollow"><script src="\.\/preview-guard\.js"><\/script>/);
  assert.match(index, /<body class="x"><div data-preview-ribbon role="note"[^>]*pointer-events:none[^>]*>미리보기 · closet-seam<\/div>/);
  assert.match(index, /src="\.\/app\.js\?v=[0-9a-f]{10}"/);
  const login = out['app/preview/closet-seam/login/index.html'];
  assert.match(login, /<meta name="robots" content="noindex,nofollow"><script src="\.\.\/preview-guard\.js"><\/script>/);
  assert.match(login, /미리보기 · closet-seam/);
  assert.equal(out['app/preview/closet-seam/preview-guard.js'], GUARD_SOURCE);
  // 갈래 안 같은 이름 파일은 빌드가 만든 것으로 바뀐다.
  const t = tree(); t['app/preview-guard.js'] = 'alert(1)';
  assert.equal(buildPreview(t, 'a')['app/preview/a/preview-guard.js'], GUARD_SOURCE);
  assert.throws(() => buildPreview(tree(), '../x'));
});

test('띠 이름은 글자로만 들어가고, head 없는 HTML도 검색 제외가 붙는다', () => {
  assert.match(injectPreview('<!doctype html><p>x</p>', { name: 'a', guardSrc: './preview-guard.js' }), /^<!doctype html><meta name="robots"/);
  assert.match(injectPreview('<p>x</p>', { name: 'a', guardSrc: './g.js' }), /^<meta name="robots"/);
});

test('서비스 워커: 미리보기는 자기 폴더 범위로만 등록한다(운영 /work/app/ 범위와 섞이지 않음)', () => {
  const pwa = buildPreview(tree(), 'a')['app/preview/a/pwa.js'];
  assert.match(pwa, /register\('\.\/sw\.js(?:\?v=[0-9a-f]{10})?',\{scope:'\.\/'\}\)/);
  assert.doesNotMatch(pwa, /\/work\/app\//);
  // 상대 주소는 미리보기 페이지 주소 기준으로 풀린다.
  const page = 'https://workonplus.com/work/app/preview/a/';
  assert.equal(new URL('./sw.js', page).pathname, '/work/app/preview/a/sw.js');
  assert.equal(new URL('./', page).pathname, '/work/app/preview/a/');
  assert.doesNotMatch(read('app/sw.js'), /\/work\/app\//);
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

test('허용 목록 갈래만 굽고, 실패한 미리보기는 빠지며 운영 배포를 막지 않는다', () => {
  const out = mkdtempSync(join(tmpdir(), 'preview-out-'));
  try {
    const asked = [];
    const readBranch = (_, name) => {
      asked.push(name);
      if (name === 'broken') throw new Error('갈래 없음');
      return { sha: 'a'.repeat(40), tree: tree() };
    };
    const lines = addPreviews({ repoDir: root, listText: '{"previews":[{"name":"ok"},{"name":"broken"}]}', outputDir: out, readBranch });
    assert.deepEqual(asked, ['ok', 'broken']);
    assert.ok(existsSync(join(out, 'app/preview/ok/index.html')));
    assert.ok(!existsSync(join(out, 'app/preview/broken')));
    assert.match(lines.join('\n'), /broken: 건너뜀/);
    // 목록이 틀리면 어떤 갈래도 읽지 않는다.
    const none = [];
    const bad = addPreviews({ repoDir: root, listText: '{"previews":[{"name":"x","branch":"main"}]}', outputDir: out, readBranch: (_, n) => { none.push(n); return {}; } });
    assert.deepEqual(none, []);
    assert.match(bad[0], /허용 목록을 읽지 못해/);
  } finally { rmSync(out, { recursive: true, force: true }); }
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
