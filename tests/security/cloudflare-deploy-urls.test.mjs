import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');
const script = resolve(root, 'scripts/cloudflare-check-urls.mjs');
const workflow = readFileSync(resolve(root, '.github/workflows/cloudflare-worker-deploy.yml'), 'utf8');
const sources = ['index.html', 'app.js', 'loader-v2.js', 'pwa.js'];
// CI-버전자동화 3단계: the repository writes plain paths and the Pages build adds content hashes,
// so these fixtures stand in for a build output: the real app files with a ?v= added per asset.
const refs = [
  ['index.html', 'app.js', '0a1b2c3d4e'],
  ['app.js', 'loader-v2.js', '1b2c3d4e5f'],
  ['loader-v2.js', 'pwa.js', '2c3d4e5f60'],
  ['pwa.js', 'sw.js', '3d4e5f6071'],
  ['index.html', 'app-icon.svg', '4e5f607182'],
];
// BRAND-복둥닷컴 ③: the URLs are on bokdoong.com, the Web2 host in use (workonplus.com and nojoplus.com show the moved notice).
const base = 'https://bokdoong.com/work/app/';
const built = (file, content) => {
  for (const [owner, asset, version] of refs) {
    if (file !== owner) continue;
    assert.ok(content.includes(`./${asset}`), `${owner} references ${asset}`);
    content = content.replace(new RegExp(`\\./${asset.replaceAll('.', '\\.')}(?=['"])`, 'g'), `./${asset}?v=${version}`);
  }
  return content;
};

function run(dir, extra = []) {
  return spawnSync(process.execPath, [script, ...(dir === undefined ? [] : [dir]), ...extra], { cwd: root, encoding: 'utf8' });
}

function fixture(t, change = (file, content) => content) {
  const dir = mkdtempSync(resolve(tmpdir(), 'cloudflare-urls-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(resolve(dir, 'app'));
  for (const file of sources) {
    const content = built(file, readFileSync(resolve(root, 'app', file), 'utf8'));
    const changed = change(file, content);
    if (changed !== null) writeFileSync(resolve(dir, 'app', file), changed);
  }
  return dir;
}

test('extracts all five exact URLs from a build output of the current release chain', t => {
  const result = run(fixture(t));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(result.stdout.trim().split('\t'), refs.map(([, asset, version]) => `${base}${asset}?v=${version}`));
});

test('the repository checkout itself has no ?v= and is refused, so it cannot stand in for the build', () => {
  const result = run(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /FAIL.*app\.js\?v=/);
});

test('the Pages tree is a required single argument', t => {
  for (const args of [[undefined], [fixture(t), ['extra']], [fixture(t), ['--host']], [fixture(t), ['--host', 'work.bokdoong.com']], [fixture(t), ['--host', 'desk.bokdoong.com']],
    [fixture(t), ['--host', 'workonplus.com']], [fixture(t), ['--host', 'nojoplus.com']], [fixture(t), ['--host', 'blog.bokdoong.com']],
    [fixture(t), ['--host', 'evil.example']], [fixture(t), ['--host', 'bokdoong.com', 'extra']], ['--host', ['bokdoong.com']]]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
});

test('tracks other version spellings in their owning files', t => {
  const dir = fixture(t, (file, content) => {
    for (const [owner, asset, version] of refs) {
      if (file === owner) content = content.replaceAll(`${asset}?v=${version}`, `${asset}?v=next-release_9`);
    }
    return content;
  });
  const result = run(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split('\t'), refs.map(([, asset]) => `${base}${asset}?v=next-release_9`));
});

for (const file of sources) {
  test(`fails loudly with no partial output when app/${file} cannot be read`, t => {
    const result = run(fixture(t, (name, content) => name === file ? null : content));
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /FAIL/);
    assert.ok(result.stderr.includes(`app/${file}`));
  });
}

for (const [owner, asset, version] of refs) {
  for (const replacement of [`${asset}`, `${asset}?v=`, `${asset}?v=bad&value`]) {
    test(`fails loudly for ${owner}: ${replacement}`, t => {
      const result = run(fixture(t, (file, content) => file === owner
        ? content.replaceAll(`${asset}?v=${version}`, replacement) : content));
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /FAIL/);
      assert.ok(result.stderr.includes(asset));
    });
  }
}

test('rejects conflicting repeated icon references instead of picking a stale version', t => {
  const result = run(fixture(t, (file, content) => file === 'index.html'
    ? content.replace(`app-icon.svg?v=${refs[4][2]}`, 'app-icon.svg?v=conflicting') : content));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /FAIL.*app-icon\.svg/);
});

test('gets sw.js only from the service worker registration URL', t => {
  const result = run(fixture(t, (file, content) => file === 'pwa.js'
    ? content.replace(`register('./sw.js?v=${refs[3][2]}'`, "register('./other.js?v=unused'") + "\nconst unrelated='./sw.js?v=999';\n"
    : content));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /FAIL.*sw\.js/);
});

test('workflow consumes extracted URLs without fixed version addresses or a silent fallback', () => {
  assert.doesNotMatch(workflow, /https:\/\/(?:(?:desk\.)?bokdoong|workonplus)\.com\/work\/app\/(?:app\.js|loader-v2\.js|pwa\.js|sw\.js|app-icon\.svg)\?v=[^\s'"$]+/);
  assert.match(workflow, /asset_urls="\$\(node scripts\/cloudflare-check-urls\.mjs "\$PAGES_TREE"\)"/);
  assert.match(workflow, /PAGES_TREE: \$\{\{ steps\.pages\.outputs\.tree \}\}/);
  assert.match(workflow, /read -r APP_URL LOADER_URL PWA_URL SW_URL APP_ICON_URL <<< "\$asset_urls"/);
  for (const name of ['APP_URL', 'LOADER_URL', 'PWA_URL', 'SW_URL', 'APP_ICON_URL']) {
    assert.ok(workflow.includes(`check_200 "$${name}"`), `${name} retains its 200 check`);
  }
  assert.ok(workflow.includes('"$APP_URL" \\\n            "$LOADER_URL" \\\n            "$APP_ICON_URL"'), 'immutable URL list retains all three assets');
  assert.ok(workflow.includes('"$SW_URL" \\'), 'service worker retains no-cache check');
  for (const expected of [
    'cache-control: public, max-age=31536000, immutable',
    'cache-control: no-cache, must-revalidate',
    '"$missing_code" != "404"',
    'https://*"|$expected_code"',
    'local expected_code="${2:-200}"',
    "check_icon 'https://bokdoong.com/favicon.png' 'image/png'",
    "check_icon 'https://bokdoong.com/favicon.ico' 'image/x-icon'",
  ]) assert.ok(workflow.includes(expected), `preserves ${expected}`);
});

// BRAND-복둥닷컴 ③: Web2 is checked on bokdoong.com; `--host bokdoong.com` gives the same five URLs, the older hosts are refused.
test('--host bokdoong.com gives the same five URLs as the default', t => {
  const result = run(fixture(t), ['--host', 'bokdoong.com']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split('\t'),
    refs.map(([, asset, version]) => `https://bokdoong.com/work/app/${asset}?v=${version}`));
});

test('workflow checks Web2 on bokdoong.com and the 302 moves from desk, work and arsenal to it', () => {
  assert.doesNotMatch(workflow, /WEB2_[A-Z_]*URL|--host desk/);
  for (const line of ["check_redirect 'https://bokdoong.com/' 'https://bokdoong.com/work/app/'",
    "check_redirect 'https://bokdoong.com/?view=calendar' 'https://bokdoong.com/work/app/?view=calendar'",
    "check_200 'https://bokdoong.com/work/app/' 'text/html'", "check_200 'https://bokdoong.com/work/about/' 'text/html'",
    "check_200 'https://bokdoong.com/work/app/native-callback.html?native=android' 'text/html'", "check_200 'https://bokdoong.com/work/app/onedrive-return.html' 'text/html'",
    'https://bokdoong.com/work/app/__missing-cache-probe__.js?v=$GITHUB_SHA', 'editor_url="https://bokdoong.com/work/${editor_css[0]}"',
    "--write-out '%{http_code}|%{redirect_url}'", 'local status="${3:-302}"', 'if [[ "$result" == "$status|$expected" ]]; then']) assert.ok(workflow.includes(line), line);
  for (const host of ['workonplus.com', 'desk.bokdoong.com']) assert.ok(!workflow.includes(`https://${host}/work/app/__missing-cache-probe__`), host);
  for (const [from, to] of [
    ['https://desk.bokdoong.com/', 'https://bokdoong.com/work/app/'],
    ['https://desk.bokdoong.com/work/app/?view=library&drive=connected', 'https://bokdoong.com/work/app/?view=library&drive=connected'],
    ['https://desk.bokdoong.com/work/app/onedrive-return.html?probe=1', 'https://bokdoong.com/work/app/onedrive-return.html?probe=1'],
    ['https://work.bokdoong.com/work/app/?view=calendar', 'https://bokdoong.com/work/app/?view=calendar'],
    ['https://arsenal.bokdoong.com/', 'https://bokdoong.com/work/app/?view=arsenal']
  ]) assert.ok(workflow.includes(`check_redirect '${from}' '${to}'`), from);
});

test('workflow checks the blog on its own host and the old blog addresses that go there', () => {
  assert.ok(workflow.includes("check_blog_page 'https://blog.bokdoong.com/'"));
  assert.ok(!workflow.includes("check_blog_page 'https://bokdoong.com/'"), 'bokdoong.com is the app');
  assert.ok(workflow.includes("check_redirect 'https://bokdoong.com/board/0000000000?page=2' 'https://blog.bokdoong.com/board/0000000000?page=2'"));
  assert.ok(workflow.includes("check_redirect 'https://bokdoong.com/post/0000000000' 'https://blog.bokdoong.com/post/0000000000'"));
});

// DOMAIN-nojoplus: www 301 and about stay; the app addresses show the moved notice.
test('workflow checks the nojoplus.com moved notice, www.nojoplus.com 301 and about', () => {
  assert.ok(workflow.includes("check_redirect 'https://www.nojoplus.com/work/app/?view=calendar' 'https://nojoplus.com/work/app/?view=calendar' 301"));
  assert.ok(workflow.includes("check_moved_notice 'https://nojoplus.com/' 'https://bokdoong.com/work/app/'"));
  assert.ok(workflow.includes("check_moved_notice 'https://nojoplus.com/work/app/?view=calendar' 'https://bokdoong.com/work/app/?view=calendar'"));
  assert.ok(workflow.includes('local title="${3:-복둥닷컴으로 옮겼어요}"'));
  assert.ok(workflow.includes('grep -qF "<title>$title</title>" "$body"'));
  assert.ok(workflow.includes("check_200 'https://nojoplus.com/work/about/' 'text/html'"));
});

// BRAND-복둥닷컴 ③: workonplus.com shows its own notice; return addresses go on; the old phone app still gets the app.
test('workflow checks the workonplus.com moved notice, the forwarded returns and the app for the old phone app', () => {
  assert.ok(workflow.includes("moved_title='주소가 bokdoong.com으로 바뀌었어요'"));
  for (const line of ["check_moved_notice 'https://workonplus.com/' 'https://bokdoong.com/work/app/' \"$moved_title\"",
    "check_moved_notice 'https://workonplus.com/work/app/?view=calendar' 'https://bokdoong.com/work/app/?view=calendar' \"$moved_title\"",
    "check_redirect 'https://workonplus.com/work/app/onedrive-return.html?probe=1' 'https://bokdoong.com/work/app/onedrive-return.html?probe=1'",
    "check_redirect 'https://workonplus.com/work/app/?view=calendar&google=error&native=android' 'https://bokdoong.com/work/app/?view=calendar&google=error&native=android'",
    "check_200 'https://workonplus.com/work/app/native-callback.html?native=android' 'text/html'",
    "check_redirect 'https://www.workonplus.com/work/app/?view=calendar' 'https://workonplus.com/work/app/?view=calendar' 301",
    "check_200 'https://workonplus.com/work/about/' 'text/html'"]) assert.ok(workflow.includes(line), line);
  // The phone app's mark is on for its two checks only.
  const on = workflow.indexOf('USER_AGENT="$BROWSER_AGENT KPTUAndroid/0.5.70"'), off = workflow.indexOf('USER_AGENT="$BROWSER_AGENT"\n');
  assert.ok(on > 0 && off > on);
  assert.deepEqual(workflow.slice(on, off).match(/check_\w+ '[^']+'/g), ["check_redirect 'https://workonplus.com/'", "check_app_page 'https://workonplus.com/work/app/'"]);
});

// The app page and the notice are both 200, so the page itself is looked at.
test('workflow check_app_page accepts the app page as built and rejects the notice', async () => {
  const { movedNoticeHtml } = await import('../../cloudflare/bokdoong-router.mjs');
  const cond = /check_app_page\(\) \{[^]*?if (grep -qE '[^\n]*') <<< "\$body"; then/.exec(workflow)[1];
  const check = body => spawnSync('bash', ['-c', `${cond} <<< "$1"`, 'bash', body]).status;
  const page = readFileSync(resolve(root, 'app/index.html'), 'utf8');
  assert.equal(check(page), 0);
  assert.equal(check(page.replace('src="./app.js"', 'src="./app.js?v=0123456789"')), 0);
  assert.equal(check(movedNoticeHtml('https://bokdoong.com/work/app/', 'workonplus.com')), 1);
});

// WEB1-페이지삭제 D1: work.bokdoong.com answers Web1 paths with the 410 one-line notice; share·about·favicon.svg stay 200.
test('workflow checks the Web1 closed notice on work and keeps the share and about pages', () => {
  assert.ok(workflow.includes('check_https_upgrade work.bokdoong.com 410'));
  assert.ok(workflow.includes('if [[ "$code" == "410" ]]'));
  assert.ok(workflow.includes("grep -q '더 이상 운영하지 않는 페이지입니다'"));
  for (const url of ['https://work.bokdoong.com/', 'https://work.bokdoong.com/work/', 'https://work.bokdoong.com/work/press/',
    'https://work.bokdoong.com/work/p/', 'https://work.bokdoong.com/work/private-rail/']) {
    assert.ok(workflow.includes(`            ${url} \\\n`) || workflow.includes(`            ${url}\n`), url);
  }
  assert.ok(workflow.includes('check_web1_closed "$url"'));
  for (const kept of ["check_200 'https://share.workonplus.com/work/share/' 'text/html'", "check_200 'https://share.bokdoong.com/work/share/' 'text/html'",
    "check_redirect 'https://work.bokdoong.com/work/share/?s=probe-check-abcdefgh' 'https://share.bokdoong.com/work/share/?s=probe-check-abcdefgh' 301",
    "check_200 'https://work.bokdoong.com/work/about/' 'text/html'",
    "check_200 'https://work.bokdoong.com/work/favicon.svg'",
    'https://share.bokdoong.com/work/share/share.css \\']) assert.ok(workflow.includes(kept), kept);
  // Web1 files are not used as deploy probes any more (they are removed in C1-b).
  assert.doesNotMatch(workflow, /work\/assets\/|github\.io\/work\/ \\/);
});

// BLOG ②-b 뒤 점검: 운영 Pages 빌드는 blog.js 참조에 ?v=<해시 10자>를 붙인다. 워크플로의 실제 조건을 꺼내 소스 모양·빌드 모양·
// 다른 화면(앱 알림)에 돌려, 블로그 화면만 통과시키는 힘이 유지되는지 본다.
test('workflow check_blog_page accepts the blog page as built (hashed blog.js) and still rejects other pages', () => {
  const fn = workflow.slice(workflow.indexOf('check_blog_page() {'));
  const cond = fn.slice(fn.indexOf('if [[ "$code" == "200" ]]'), fn.indexOf('; then'));
  assert.ok(cond.includes('blMain') && cond.includes('bokdoong.com/work/app/'), 'the four conditions stay');
  const source = readFileSync(resolve(root, 'blog/index.html'), 'utf8');
  const built = source.replace('src="./blog.js"', 'src="./blog.js?v=0123456789"').replace('href="./blog.css"', 'href="./blog.css?v=abcdef0123"');
  assert.notEqual(built, source);
  const dir = mkdtempSync(resolve(tmpdir(), 'blog-check-'));
  const run = (name, body) => {
    const file = resolve(dir, name);
    writeFileSync(file, body);
    return spawnSync('bash', ['-c', `code=200; body="$1"; ${cond}; then exit 0; else exit 1; fi`, 'bash', file]).status;
  };
  try {
    assert.equal(run('source.html', source), 0, 'source shape');
    assert.equal(run('built.html', built), 0, 'built shape (?v= hash)');
    assert.equal(run('bad-hash.html', source.replace('src="./blog.js"', 'src="./blog.js?v=zz"')), 1, 'non-hex version is not accepted');
    assert.equal(run('other-script.html', built.replace('./blog.js?v=0123456789', './other.js')), 1, 'another script is not the blog page');
    assert.equal(run('no-main.html', built.replace('id="blMain"', 'id="x"')), 1, 'no blMain');
    assert.equal(run('notice.html', built.replace('<title>블로그</title>', '<title>주소가 bokdoong.com으로 바뀌었어요</title>')), 1, 'moved notice title');
    assert.equal(run('app.html', `${built}<a href="https://bokdoong.com/work/app/">`), 1, 'app link marks the notice');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
