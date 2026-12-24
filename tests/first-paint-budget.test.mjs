// 앱 점검 06 가(이슈 #4488): 첫 화면 무게 문지기. 셈·견주기는 tests/first-paint-budget.mjs, 기준표는 first-paint-budget-baseline.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {measure, compare, baselineOf, chainOf, staticImports, checkBaseline, rootsOf, readApp as real, VIEWS, SLACK_KB} from './first-paint-budget.mjs';

test('첫 화면 전 JS(앱 바탕·홈·주요 화면)가 기준표보다 늘지 않았다', () => {
  const {errors, reduced} = checkBaseline();
  assert.deepEqual(errors, [], '\n' + errors.join('\n'));
  // 줄었으면 기준표도 줄인다(다시 늘 자리를 남기지 않는다).
  assert.deepEqual(reduced, [], '기준표를 줄여 주세요(node tests/first-paint-budget.mjs --print > tests/first-paint-budget-baseline.json):\n' + reduced.join('\n'));
});

test('뿌리: 앱 바탕은 loader-v2.js가 첫 화면 전에 부르는 파일, 화면은 view-loader.js 미리 받기 뿌리', () => {
  const roots = rootsOf();
  for (const file of ['loader-v2.js', 'runtime-client.js', 'app-router.js', 'team.js', 'topbar-actions.js', 'view-prefs.js', 'view-loader.js']) assert.ok(roots.boot.includes(file), file);
  // 첫 화면 뒤에 부르는 것은 앱 바탕이 아니다.
  for (const file of ['version-notice.js', 'notice-lines.js', 'record-backup.js']) assert.ok(!roots.boot.includes(file), file);
  assert.deepEqual(roots.home, ['journal.js']);
  for (const view of VIEWS) assert.ok(roots[view].length, view);
});

test('정적 사슬 셈: 주석 줄·import()는 세지 않고 export … from은 센다', () => {
  const files = {'a.js': "import './b.js';\n// import './no.js';\nexport {x} from './c.mjs';\nconst later = () => import('./lazy.js');\nimport {\n  y,\n} from './sub/d.js';", 'b.js': '', 'c.mjs': "import './b.js';", 'lazy.js': '', 'no.js': '', 'sub/d.js': "import '../e.js';", 'e.js': ''};
  const read = f => files[f] ?? null;
  assert.deepEqual(staticImports('a.js', read), ['b.js', 'c.mjs', 'sub/d.js']);
  assert.deepEqual([...chainOf(['a.js'], read).keys()].sort(), ['a.js', 'b.js', 'c.mjs', 'e.js', 'sub/d.js']);
});

// 시험의 시험: 무거운 줄 하나를 일부러 더하면 실패하고, 딸려 온 파일과 줄을 보여 준다.
test('홈 사슬에 무거운 줄 하나를 더하면 실패하고 그 줄을 보여 준다', () => {
  const base = baselineOf(measure());
  const heavy = 'hwp-lab.js';
  assert.ok(!base.home.list.includes(heavy), '시험용 무거운 파일이 이미 홈 사슬에 있음 — 다른 파일로 바꾼다');
  const read = file => (file === 'journal.js' ? `import './${heavy}';\n` + real(file) : real(file));
  const {errors} = compare(measure(read), base);
  const text = errors.join('\n');
  assert.match(text, /home: 첫 화면 전 JS \d+개\(허용 \d+개\)/);
  assert.match(text, new RegExp(`${heavy.replace('.', '\\.')} \\(\\d+KB\\) ← journal\\.js → ${heavy.replace('.', '\\.')}`));
  assert.ok(!/^boot:/m.test(text), '앱 바탕은 그대로');
});

test('앱 바탕에 줄을 더하면 모든 화면 묶음이 함께 실패한다(앱 바탕은 모든 화면에 붙는다)', () => {
  const base = baselineOf(measure());
  const heavy = 'hwp-lab.js';
  const read = file => (file === 'view-prefs.js' ? `import './${heavy}';\n` + real(file) : real(file));
  const {errors} = compare(measure(read), base);
  for (const name of ['boot', ...VIEWS]) assert.ok(errors.some(e => e.startsWith(name + ': 첫 화면 전 JS') && e.includes('개(허용')), name);
});

test('파일 수는 그대로인데 크기만 커져도(여유를 넘으면) 실패한다', () => {
  const base = baselineOf(measure());
  const pad = '\n// ' + 'x'.repeat((SLACK_KB + 2) * 1024);
  const grown = compare(measure(file => (file === 'journal.js' ? real(file) + pad : real(file))), base);
  assert.ok(grown.errors.some(e => /^home: 첫 화면 전 JS \d+KB/.test(e)));
  const small = compare(measure(file => (file === 'journal.js' ? real(file) + '\n// 한 줄' : real(file))), base);
  assert.deepEqual(small.errors, []);
});

test('줄면 기준표를 줄이라고 알린다', () => {
  const base = baselineOf(measure());
  base.home.files += 3; base.home.kb += 40;
  const {errors, reduced} = compare(measure(), base);
  assert.deepEqual(errors, []);
  assert.equal(reduced.length, 1);
});
