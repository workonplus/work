import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import {
  buildPreview, addPreviews, GUARD_SOURCE
} from './build-previews.mjs';

// OPS-기능갈래미리보기: 미리보기 굽기(acorn이 필요해 pages-build-check의 빌드 스크립트 시험에서 돈다). 목록·표시·Worker·로그인은 tests/security/feature-branch-preview.test.mjs.
const root = resolve(import.meta.dirname, '..');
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
