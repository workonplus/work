// ORGMOVE2 (저장소 단체 이전 마무리): 저장소가 workonplus/work로 옮겨졌다. 옛 저장소 주인 이름(옛 저장소 이름·옛 Pages 주소)이
// 지금 쓰는 코드·설정·운영 문서에 다시 생기지 않는지 본다. 남겨 두는 곳은 아래 예외 표 하나에만 이유와 함께 적는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const OLD = 'mj' + '880616';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'test-results', 'playwright-report', '.gradle', 'build', 'bin', 'obj']);
const TEXT = /\.(?:m?js|cjs|ts|tsx|json|ya?ml|md|html|css|txt|toml|sh|py|kt|kts|cs|csproj|xml|sql|svg|webmanifest)$/i;

// 파일 통째로 남겨 두는 곳(앞부분 일치). 이유를 함께 둔다.
const KEEP_FILES = [
  // 지난 기록: 그때의 PR·실행 주소와 상태를 그대로 남긴다(역사 기록은 바꾸지 않는다).
  ['docs/', '지난 기록 문서'],
  ['app/release-notes/', '지난 업데이트 기록'],
  // 폰 앱은 옛 주인을 뺐다. 시험만 '옛 주소를 받지 않는다'를 보려고 이름을 쓴다.
  ['android-app/app/src/test/', '폰 앱이 옛 주소를 거절하는지 보는 시험'],
  // PC 도우미는 옛 주인 받기를 다음 판에서 뺀다(기기들이 새 판을 받은 뒤).
  ['basket-pc/src/BasketDrop.Core/UpdatePolicy.cs', 'PC 도우미 옛 주인 받기 — 다음 판'],
  ['basket-pc/tests/', 'PC 도우미 옛 주인 받기 시험 — 다음 판'],
  ['basket-pc/README.md', 'PC 도우미 옛 주인 받기 설명 — 다음 판'],
];
// 지금 쓰는 운영 문서는 docs/ 예외 안에 있어도 깨끗해야 한다.
const MUST_BE_CLEAN_DOCS = ['docs/command-center-ops.md', 'docs/ops-db-workflow.md', 'docs/visual-baseline.md', 'docs/design/cc-board-worker.md', 'docs/ops/session-brief.md'];
// 어느 파일에 있어도 괜찮은 글자: 사용자 GitHub 계정의 noreply 메일(커밋 작성자), 다른 저장소(읽생기).
const ALLOWED_TEXT = [/\d+\+mj880616@users\.noreply\.github\.com/g, /mj880616(?:\/|\.github\.io\/)read-think-write/g];

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path, out);
    else if (TEXT.test(name) && st.size < 3_000_000) out.push(relative(ROOT, path).split(sep).join('/'));
  }
  return out;
}

function leftovers(file) {
  const bad = [];
  readFileSync(join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
    let rest = line;
    for (const re of ALLOWED_TEXT) rest = rest.replace(re, '');
    if (rest.includes(OLD)) bad.push(`${file}:${i + 1}`);
  });
  return bad;
}

const FILES = walk(ROOT, []);
const kept = file => !MUST_BE_CLEAN_DOCS.includes(file) && KEEP_FILES.some(([prefix]) => file === prefix || file.startsWith(prefix));

test('파일을 충분히 읽었다', () => {
  assert.ok(FILES.length > 500, String(FILES.length));
  for (const must of ['cloudflare/bokdoong-router.mjs', 'app/origin-redirect.js', '.github/workflows/pages-deploy.yml', 'AGENTS.md']) assert.ok(FILES.includes(must), must);
});

test('예외 표 밖의 코드·설정·운영 문서에 옛 저장소 주인 이름이 남지 않는다', () => {
  const bad = FILES.filter(file => !kept(file) && file !== 'tests/security/orgmove-old-repo-leftover.test.mjs').flatMap(leftovers);
  assert.deepEqual(bad, []);
});

test('지금 쓰는 운영 문서는 예외 없이 깨끗하다', () => {
  assert.deepEqual(MUST_BE_CLEAN_DOCS.flatMap(leftovers), []);
});

test('대문 Worker·웹 허용 출처·OIDC 저장소는 새 값 하나만 쓴다', () => {
  const read = file => readFileSync(join(ROOT, file), 'utf8');
  assert.match(read('cloudflare/bokdoong-router.mjs'), /const PAGES_ORIGIN = 'https:\/\/workonplus\.github\.io';/);
  assert.doesNotMatch(read('cloudflare/bokdoong-router.mjs'), /PAGES_ORIGIN_OLD|pagesFetch/);
  assert.match(read('supabase/functions/release-notes-sync/handler.mjs'), /export const REPOSITORY = 'workonplus\/work';/);
  assert.doesNotMatch(read('supabase/functions/release-notes-sync/handler.mjs'), /ALLOWED_WORKFLOWS|REPOSITORY_NEW/);
  assert.match(read('app/origin-redirect.js'), /var FROM_HOSTS=\['workonplus\.github\.io'\];/);
});

test('예외 표의 각 칸이 실제로 있는 파일·폴더를 가리킨다(지운 뒤 남은 예외 없음)', () => {
  for (const [prefix] of KEEP_FILES) assert.ok(FILES.some(file => file === prefix || file.startsWith(prefix)), prefix);
});
