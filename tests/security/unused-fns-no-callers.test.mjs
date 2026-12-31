// 앱 점검 09 접근 회수(20261227110000_unused_fns_close)의 전제: 실행권을 거두는 함수 12개를 부르는 곳이 저장소 어디에도 없다.
// 앱(닿는 파일)·서버 함수·scripts·workflow·폰 앱·PC 도우미·Worker·공유·블로그를 이름으로 훑는다. 누가 다시 부르기 시작하면 여기서 걸린다
// (그때는 부르지 말거나, 그 함수를 회수 목록에서 빼는 DB 변경을 따로 낸다). 이름 목록은 적용 SQL에서 읽어 한 곳만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sql = readFileSync(join(root, 'supabase/migrations/20261227110000_unused_fns_close.sql'), 'utf8');
const NAMES = [...sql.matchAll(/^revoke execute on function public\.(\w+)\(/gm)].map(m => m[1]);
const DIRS = ['app', 'supabase/functions', 'scripts', '.github', 'android-app', 'basket-pc', 'cloudflare', 'share', 'blog', 'personal'];
const TEXT = /\.(m?js|cjs|ts|tsx|html|json|ya?ml|kt|kts|java|xml|gradle|cs|csproj|py|sh|sql|toml)$/;
const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'bin', 'obj']);
// 닿지 않는 옛 계산 파일(원장 DB 함수 시험만 씀, tests/unreached-app-files-baseline.json에 까닭과 함께 있음)과 설명 글.
const ALLOWED = new Set(['app/ledger-import-model.mjs', 'app/ledger-candidate-model.mjs']);

function walk(dir, out = []) {
  let names; try { names = readdirSync(dir); } catch { return out; }
  for (const name of names) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out); else if (TEXT.test(name)) out.push(full);
  }
  return out;
}

test('거둘 함수 이름 12개를 적용 SQL에서 읽는다', () => {
  assert.equal(NAMES.length, 12);
  assert.equal(new Set(NAMES).size, 12);
});

test('앱·서버 함수·scripts·workflow·폰 앱·PC 도우미·Worker 어디에도 이 12개를 부르는 곳이 없다', () => {
  const found = [];
  for (const dir of DIRS) for (const file of walk(join(root, dir))) {
    const rel = relative(root, file).split('\\').join('/');
    if (ALLOWED.has(rel)) continue;
    const src = readFileSync(file, 'utf8');
    for (const name of NAMES) if (src.includes(name)) found.push(`${rel}: ${name}`);
  }
  assert.deepEqual(found, [], '실행권을 거두는 함수를 부르는 곳이 생겼다');
});

test('닿지 않는 옛 계산 파일 둘은 여전히 닿지 않는 파일 기준표에 있다(닿게 되면 위 예외가 틀린다)', () => {
  const baseline = JSON.parse(readFileSync(join(root, 'tests/unreached-app-files-baseline.json'), 'utf8')).files;
  for (const file of ALLOWED) assert.ok(file in baseline, file);
});

// 20270103000000_event_body_fn_close: 같은 까닭으로 실행권을 거두는 함수 하나. 적용 기록 파일(scripts/sql)에만 이름이 있다.
test('app_update_event_body를 부르는 곳이 앱·서버 함수·scripts·workflow·폰 앱·PC 도우미·Worker 어디에도 없다', () => {
  const found = DIRS.flatMap(dir => walk(join(root, dir))).map(file => relative(root, file).split('\\').join('/'))
    .filter(rel => !rel.startsWith('scripts/sql/') && readFileSync(join(root, rel), 'utf8').includes('app_update_event_body'));
  assert.deepEqual(found, []);
});

// 20270202000000_tg_unused_fns_close(요청 #5420): 텔레그램 목록·대화 사본 읽기를 없앤 뒤 부르는 곳이 없는 함수 10개. 이름은 적용 SQL에서 읽는다.
test('텔레그램 목록·수집함 읽기 함수 10개를 부르는 곳이 어디에도 없다', () => {
  const close = readFileSync(join(root, 'supabase/migrations/20270202000000_tg_unused_fns_close.sql'), 'utf8');
  const names = [...close.matchAll(/^revoke all on function public\.(\w+)\(/gm)].map(m => m[1]);
  assert.equal(new Set(names).size, 10);
  const word = new RegExp(`\\b(${names.join('|')})\\b`);
  const found = DIRS.flatMap(dir => walk(join(root, dir))).filter(file => word.test(readFileSync(file, 'utf8'))).map(file => relative(root, file).split('\\').join('/'));
  assert.deepEqual(found, []);
});
