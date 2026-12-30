// OPS-작업속도: 화면 시험을 시험 하나씩 갈래마다 나누는 계획(scripts/ci/e2e-shard.mjs)이 시험을 빠뜨리거나 겹치지 않는지 본다.
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {collectSpecs, partition, plan, verify, titlePattern, grepFor} from '../scripts/ci/e2e-shard.mjs';

const spec = (file, title, id) => ({title, id, file, line: 1, column: 1, tests: [{projectName: 'chromium'}]});
// heavy.spec.mjs 시험 10개가 앞쪽에 몰린 목록(옛 --shard에서 한 갈래에 몰리던 모양).
const report = {
  errors: [],
  suites: [
    {title: 'tests/app-e2e/a.spec.mjs', file: 'tests/app-e2e/a.spec.mjs', specs: [spec('tests/app-e2e/a.spec.mjs', 'a1', 'a1'), spec('tests/app-e2e/a.spec.mjs', 'a2', 'a2')]},
    {title: 'tests/app-e2e/heavy.spec.mjs', file: 'tests/app-e2e/heavy.spec.mjs',
      specs: Array.from({length: 10}, (_, i) => spec('tests/app-e2e/heavy.spec.mjs', `h${i}`, `h${i}`)),
      suites: [{title: '390px', specs: [spec('tests/app-e2e/heavy.spec.mjs', 'same (1+1)? [x]', 'hs')]}]},
    {title: 'tests/app-e2e/z.spec.mjs', file: 'tests/app-e2e/z.spec.mjs', specs: [spec('tests/app-e2e/z.spec.mjs', 'same (1+1)? [x]', 'z1')]},
  ],
};

test('collectSpecs: 파일 경로부터 묶음 제목까지 전체 제목', () => {
  const specs = collectSpecs(report);
  assert.equal(specs.length, 14);
  assert.deepEqual(specs.find(s => s.id === 'hs').titles, ['tests/app-e2e/heavy.spec.mjs', '390px', 'same (1+1)? [x]']);
});

test('partition: 모든 시험이 정확히 한 갈래에, 갈래 크기 차이 1 이하, 무거운 파일이 모든 갈래에 퍼짐', () => {
  for (const total of [1, 3, 4, 7, 24]) {
    const shards = partition(collectSpecs(report), total);
    const ids = shards.flatMap(s => s.specs.map(x => x.id));
    assert.equal(ids.length, 14);
    assert.equal(new Set(ids).size, 14);
    const sizes = shards.map(s => s.tests);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${total}: ${sizes}`);
  }
  const four = partition(collectSpecs(report), 4);
  for (const shard of four) assert.ok(shard.specs.some(s => s.file.endsWith('heavy.spec.mjs')));
});

test('plan: 갈래 계획을 모두 모으면 목록 전체와 같다', () => {
  const total = 5, ids = [];
  let tests = 0;
  for (let i = 1; i <= total; i++) { const p = plan(report, i, total); ids.push(...p.specIds); tests += p.tests; }
  assert.deepEqual(ids.sort(), collectSpecs(report).map(s => s.id).sort());
  assert.equal(tests, 14);
  assert.throws(() => plan(report, 0, 5), /bad shard index/);
  assert.throws(() => plan(report, 6, 5), /bad shard index/);
  assert.throws(() => plan({errors: [{message: 'x'}], suites: []}, 1, 1), /list errors/);
  assert.throws(() => plan({errors: [], suites: []}, 1, 1), /no tests/);
});

test('grep: 전체 제목이 정확히 같은 시험만 맞는다(다른 파일·앞뒤에 글이 더 붙은 제목은 아님)', () => {
  const specs = collectSpecs(report);
  const hs = specs.find(s => s.id === 'hs');
  const re = new RegExp(titlePattern(hs));
  assert.ok(re.test(' chromium tests/app-e2e/heavy.spec.mjs 390px same (1+1)? [x]'));
  assert.ok(!re.test(' chromium tests/app-e2e/z.spec.mjs same (1+1)? [x]'));
  assert.ok(!re.test(' chromium tests/app-e2e/heavy.spec.mjs 390px same (1+1)? [x] more'));
  assert.ok(!re.test(' chromium xtests/app-e2e/heavy.spec.mjs 390px same (1+1)? [x]'));
  const grep = grepFor([hs, specs[0]]);
  assert.match(grep, /^\/.*\/$/);
  const whole = new RegExp(grep.slice(1, -1));
  assert.ok(whole.test(' chromium tests/app-e2e/a.spec.mjs a1'));
  assert.ok(!whole.test(' chromium tests/app-e2e/a.spec.mjs a2'));
});

test('verify: 빠진 시험·덧붙은 시험·시험 수 차이를 잡는다', () => {
  const p = plan(report, 1, 2);
  const run = ids => ({suites: [{title: 'f', specs: ids.map(id => spec('f', id, id))}]});
  assert.equal(verify(p, run(p.specIds)).ok, true);
  const missing = verify(p, run(p.specIds.slice(1)));
  assert.equal(missing.ok, false);
  assert.match(missing.problems.join(), /돌지 않은 spec 1개/);
  const extra = verify(p, run([...p.specIds, 'other']));
  assert.match(extra.problems.join(), /맡지 않은 spec 1개/);
});

// OPS-CI속도(V88-C1): 시험 시간 기록으로 갈래를 고르게 나눠도, 모든 시험이 정확히 한 갈래에만 들어가고 빠지는 시험이 없어야 한다.
import {timingWeights, timingsOf, mergeTimings} from '../scripts/ci/e2e-shard.mjs';

const timings = {files: {'tests/app-e2e/heavy.spec.mjs': {tests: 11, seconds: 110}, 'tests/app-e2e/a.spec.mjs': {tests: 2, seconds: 2}}};

test('시간 기준 partition: 모든 시험이 정확히 한 갈래에, 무거운 시험이 한 갈래에 몰리지 않음', () => {
  const specs = collectSpecs(report);
  const weights = timingWeights(timings);
  for (const total of [1, 2, 3, 5, 14, 16, 30]) {
    const shards = partition(specs, total, weights);
    const ids = shards.flatMap(s => s.specs.map(x => x.id));
    assert.equal(ids.length, specs.length, `${total}: 시험 수`);
    assert.equal(new Set(ids).size, specs.length, `${total}: 겹침 없음`);
    assert.deepEqual([...ids].sort(), specs.map(s => s.id).sort(), `${total}: 빠짐 없음`);
    assert.equal(shards.reduce((n, s) => n + s.tests, 0), specs.reduce((n, s) => n + s.tests, 0));
  }
  // heavy 시험 11개(각 10초) vs 가벼운 3개: 2갈래면 무게 차이가 시험 하나 무게(10초) 이하
  const two = partition(specs, 2, weights);
  assert.ok(Math.abs(two[0].weight - two[1].weight) <= 10, `${two[0].weight} vs ${two[1].weight}`);
});

test('시간 기준 partition: 갈래마다 따로 계산해도 같은 결과(결정적)', () => {
  const specs = collectSpecs(report), weights = timingWeights(timings);
  const a = partition(specs, 4, weights), b = partition([...specs].reverse(), 4, weights);
  assert.deepEqual(a.map(s => s.specs.map(x => x.id).sort()), b.map(s => s.specs.map(x => x.id).sort()));
});

test('plan에 시간 기록을 넘겨도 갈래 계획을 모두 모으면 목록 전체와 같다 / 기록에 없는 파일은 전체 평균 무게', () => {
  const total = 5, ids = [];
  for (let i = 1; i <= total; i++) ids.push(...plan(report, i, total, timings).specIds);
  assert.deepEqual(ids.sort(), collectSpecs(report).map(s => s.id).sort());
  const w = timingWeights(timings);
  assert.ok(w.fallback > 0 && w.known);
  assert.equal(timingWeights({files: {}}).known, false);
});

test('timingsOf·mergeTimings: 통과한 시험만 파일별로 모은다', () => {
  const result = {suites: [{title: 'f', specs: [
    {file: 'f.spec.mjs', title: 'ok', tests: [{results: [{status: 'passed', duration: 2000}]}]},
    {file: 'f.spec.mjs', title: 'bad', tests: [{results: [{status: 'failed', duration: 9000}]}]},
  ]}]};
  const one = timingsOf(result);
  assert.deepEqual(one, {'f.spec.mjs': {tests: 1, seconds: 2}});
  assert.deepEqual(mergeTimings([one, one]), {files: {'f.spec.mjs': {tests: 2, seconds: 4}}});
});

test('시간 기록 파일(scripts/ci/e2e-timings.json): 모양이 맞고 시험 파일을 가리킨다', async () => {
  const {readFileSync, existsSync} = await import('node:fs');
  const data = JSON.parse(readFileSync('scripts/ci/e2e-timings.json', 'utf8'));
  const entries = Object.entries(data.files);
  assert.ok(entries.length > 100);
  for (const [file, v] of entries) {
    assert.match(file, /^tests\/app-e2e\/.+\.spec\.mjs$/);
    assert.ok(Number.isInteger(v.tests) && v.tests > 0 && v.seconds >= 0, file);
  }
  // 기록에 있는 파일 대부분은 아직 있어야 한다(옛 기록이 너무 낡았으면 새로 만든다).
  const alive = entries.filter(([file]) => existsSync(file)).length;
  assert.ok(alive / entries.length > 0.9, `살아 있는 파일 ${alive}/${entries.length}`);
  assert.equal(timingWeights(data).known, true);
});

test('grep: 틀과 파일 경로를 한 번만 적어도 시험마다 하나씩 이은 것과 똑같이 고르고 더 짧다', () => {
  const spec = (file, ...names) => ({id: file + names.join(), file, titles: [file, ...names], tests: 1});
  const all = [spec('a.spec.mjs', '묶음 (1)', '시험 a|b'), spec('a.spec.mjs', '시험 a'), spec('a.spec.mjs', '시험 a 더'), spec('b.spec.mjs', '시험 a'), spec('ba.spec.mjs', '시험 a')];
  for (const some of [[0, 1], [1, 3], [2, 4], [0, 1, 2, 3, 4]]) {
    const mine = some.map(i => all[i]), grep = grepFor(mine), re = new RegExp(grep.slice(1, -1)), old = new RegExp(mine.map(titlePattern).join('|'));
    const pick = r => all.filter(s => r.test(' chromium ' + s.titles.join(' '))).map(s => s.id);
    assert.deepEqual(pick(re), mine.map(s => s.id)); assert.deepEqual(pick(re), pick(old));
  }
  const many = Array.from({length: 900}, (_, i) => spec('a.spec.mjs', `가상 시험 ${i} ${'가'.repeat(20)}`));
  assert.ok(grepFor(many).length < many.map(titlePattern).join('|').length - 900 * 15);
});

test('갈래 실행: 고르는 글은 명령 인자가 아니라 파일로 넘긴다(인자 한도 131072바이트를 넘어도 돈다) · 파일이 없거나 꼴이 다르면 돌지 않는다', async () => {
  const flow = readFileSync('.github/workflows/app-e2e-check.yml', 'utf8');
  assert.doesNotMatch(flow, /--grep[ =]"?\$/);
  assert.equal(flow.match(/--config=scripts\/ci\/e2e-shard\.config\.mjs/g).length, 2);
  assert.equal(flow.match(/E2E_GREP_FILE: \/tmp\/e2e-(?:shard|retry)-grep\.txt/g).length, 2);
  const dir = mkdtempSync(join(tmpdir(), 'shard-')), file = join(dir, 'grep.txt'), old = process.env.E2E_GREP_FILE;
  const load = n => import(`../scripts/ci/e2e-shard.config.mjs?n=${n}`);
  try {
    delete process.env.E2E_GREP_FILE; await assert.rejects(load(1), /E2E_GREP_FILE/);
    process.env.E2E_GREP_FILE = file;
    writeFileSync(file, ''); await assert.rejects(load(2), /꼴이 아님/);
    const specs = Array.from({length: 2000}, (_, i) => ({id: `${i}`, file: 'a.spec.mjs', titles: ['a.spec.mjs', `가상 시험 ${i} ${'가'.repeat(30)}`], tests: 1}));
    const grep = grepFor(specs); assert.ok(Buffer.byteLength(grep) > 131072);
    writeFileSync(file, grep);
    const {default: config} = await load(3);
    assert.ok(config.grep.test(` chromium ${specs[1999].titles.join(' ')}`)); assert.ok(!config.grep.test(' chromium a.spec.mjs 가상 시험 1'));
    assert.deepEqual([config.testDir, config.outputDir], ['../..', '../../test-results']);
  } finally { if (old === undefined) delete process.env.E2E_GREP_FILE; else process.env.E2E_GREP_FILE = old; rmSync(dir, {recursive: true}); }
});
