// 2026-12-17: 옛 Web1 공개 페이지 Edge 함수 8개를 운영에서 지웠다(요청 #3646 ③).
// 원본 폴더가 저장소에 남아 있으면 다시 배포할 길이 생기므로, 없음을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const REMOVED = [
  'public-page-edit', 'pc0921-board', 'pc0914-checklist', 'joint-struggle-files',
  'press-conference-files', 'rail-1007-plan', 'rail-declaration-comments', 'rail-declaration-content',
];

test('지운 옛 Web1 Edge 함수 폴더는 저장소에 없다', () => {
  for (const name of REMOVED) assert.equal(existsSync(join(ROOT, 'supabase/functions', name)), false, name);
});

// 2026-12-28: 화면·앱·예약 어디에서도 부르지 않는 옛 함수 4개의 원본을 뺐다. 이름을 부르는 코드도 다시 생기지 않게 지킨다.
const UNUSED = ['event-media', 'page-ai-draft', 'document-ai-index', 'meeting-ai-ingest'];
test('부르는 곳이 없던 옛 Edge 함수: 원본 폴더도, 부르는 주소도 저장소에 없다', () => {
  for (const name of UNUSED) assert.equal(existsSync(join(ROOT, 'supabase/functions', name)), false, name);
  const walk = dir => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(d => (d.name === 'node_modules' ? [] : d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
  const files = ['app', 'share', 'blog', 'cloudflare', 'scripts/ops', 'android-app/app/src/main', 'basket-pc/src', 'supabase/functions', '.github/workflows'].flatMap(walk).filter(f => /\.(m?js|ts|html|kt|cs|yml|gs)$/.test(f));
  assert.ok(files.length > 500, String(files.length));
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    for (const name of UNUSED) assert.doesNotMatch(src, new RegExp(`functions(?:/v1)?/${name}\\b|invoke\\(['"]${name}['"]`), f);
  }
});
