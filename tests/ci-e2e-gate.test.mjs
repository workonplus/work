// 필수 검사 browser-e2e(와 되풀이 검사 spec-repeat-20)의 판정 칸을 workflow 글에서 그대로 꺼내 bash로 돌려 본다(CC152-A, 요청 #3691).
// 지키는 것: 고르기(changes)·갈래(browser-e2e-shard)·시작 시간 측정(startup-benchmark) 가운데 하나라도 실패·취소·건너뜀·빈값이면
// 판정이 통과하지 못한다. 통과는 '필요 없음'과 '필요한 칸이 모두 success' 둘뿐이다. 글 순서만 보는 시험(sec-workflow-boundary)과 달리 실제로 돌린다.
// matrix 갈래 가운데 하나라도 실패·취소면 GitHub가 needs.<job>.result를 failure·cancelled로 주므로, 여기서는 그 값들을 모두 넣어 본다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

// job 이름과 단계 이름으로 그 단계의 run 글을 꺼낸다(들여쓰기를 뗌).
function gateScript(file, job, step) {
  const text = readFileSync(file, 'utf8');
  const jobAt = text.indexOf(`\n  ${job}:\n`);
  assert.ok(jobAt > 0, `${file}: job ${job}`);
  const rest = text.slice(jobAt + 1);
  const next = rest.slice(1).search(/\n  [A-Za-z0-9_-]+:\n/);
  const body = next < 0 ? rest : rest.slice(0, next + 1);
  const stepAt = body.indexOf(`- name: ${step}\n`);
  assert.ok(stepAt > 0, `${file}: step ${step}`);
  const m = body.slice(stepAt).match(/\n( +)run: \|\n((?:\1  .*\n|\n)+)/);
  assert.ok(m, `${file}: run 글`);
  const pad = m[1].length + 2;
  return {script: m[2].split('\n').map(l => l.slice(pad)).join('\n'), job: body};
}
// GitHub의 기본 run 껍질(bash -e)과 같게 돌린다. 통과 = 종료 코드 0.
const passes = (script, env) => spawnSync('bash', ['-e', '-c', script], {env: {PATH: process.env.PATH, ...env}, encoding: 'utf8'}).status === 0;
const RESULTS = ['success', 'failure', 'cancelled', 'skipped', ''];

const e2e = gateScript('.github/workflows/app-e2e-check.yml', 'browser-e2e', 'Check decision and shard results');

test('browser-e2e 판정: 모든 조합을 돌려 통과는 "필요 없음"과 "필요한 칸이 모두 success"뿐', () => {
  let n = 0;
  for (const CHANGES_RESULT of RESULTS) for (const E2E_NEEDED of ['true', 'false', '', 'maybe']) for (const E2E_FULL of ['true', 'false', ''])
    for (const SHARD_RESULT of RESULTS) for (const BENCHMARK_RESULT of RESULTS) {
      const env = {CHANGES_RESULT, E2E_NEEDED, E2E_FULL, SHARD_RESULT, BENCHMARK_RESULT};
      const want = CHANGES_RESULT === 'success' && (
        E2E_NEEDED === 'false'
        || (E2E_NEEDED === 'true' && SHARD_RESULT === 'success' && (E2E_FULL === 'true' ? BENCHMARK_RESULT === 'success' : BENCHMARK_RESULT === 'skipped')));
      assert.equal(passes(e2e.script, env), want, JSON.stringify(env));
      n += 1;
    }
  assert.equal(n, 5 * 4 * 3 * 5 * 5);
});

test('browser-e2e 판정: 갈래가 실패·취소·건너뜀·빈값이면 통과하지 못한다(전체·관련 시험만 모두)', () => {
  for (const SHARD_RESULT of ['failure', 'cancelled', 'skipped', '']) {
    assert.equal(passes(e2e.script, {CHANGES_RESULT: 'success', E2E_NEEDED: 'true', E2E_FULL: 'true', SHARD_RESULT, BENCHMARK_RESULT: 'success'}), false, `전체 ${SHARD_RESULT}`);
    assert.equal(passes(e2e.script, {CHANGES_RESULT: 'success', E2E_NEEDED: 'true', E2E_FULL: 'false', SHARD_RESULT, BENCHMARK_RESULT: 'skipped'}), false, `관련 ${SHARD_RESULT}`);
  }
  // 고르기가 실패·취소면 갈래 결과와 상관없이 통과하지 못한다(갈래가 안 돌아 누락된 경우).
  for (const CHANGES_RESULT of ['failure', 'cancelled', 'skipped', '']) {
    assert.equal(passes(e2e.script, {CHANGES_RESULT, E2E_NEEDED: 'false', E2E_FULL: 'false', SHARD_RESULT: 'skipped', BENCHMARK_RESULT: 'skipped'}), false, CHANGES_RESULT);
  }
});

test('browser-e2e 판정 칸: 이름·늘 돌기·세 칸을 모두 기다림, 갈래는 한 칸이 떨어져도 나머지가 끝까지 돌고 실패를 넘기지 않는다', () => {
  assert.match(e2e.job, /^  browser-e2e:\n    if: always\(\)\n    needs: \[changes, browser-e2e-shard, startup-benchmark\]\n/);
  assert.doesNotMatch(e2e.job, /continue-on-error/);
  for (const [k, v] of [['CHANGES_RESULT', 'needs.changes.result'], ['E2E_NEEDED', 'needs.changes.outputs.e2e'], ['E2E_FULL', 'needs.changes.outputs.full'],
    ['SHARD_RESULT', 'needs.browser-e2e-shard.result'], ['BENCHMARK_RESULT', 'needs.startup-benchmark.result']]) {
    assert.ok(e2e.job.includes(`${k}: \${{ ${v} }}`), k);
  }
  const wf = readFileSync('.github/workflows/app-e2e-check.yml', 'utf8');
  const shard = wf.slice(wf.indexOf('\n  browser-e2e-shard:\n'), wf.indexOf('\n  usage-map:\n'));
  assert.match(shard, /fail-fast: false/);
  // job 단위 실패 넘기기는 없다. 단계 단위는 merge 줄의 '떨어진 시험만 한 번 더'(바로 뒤 단계가 판정)와 checkout 다시 받기 둘뿐.
  const lenient = [...shard.matchAll(/^( +)continue-on-error: (.*)$/gm)];
  assert.deepEqual(lenient.map(m => m[2]), ['true', "${{ github.event_name == 'merge_group' }}"]);
  for (const m of lenient) assert.ok(m[1].length >= 8, '단계 안쪽(들여쓰기 8칸 이상)만');
  assert.doesNotMatch(shard, /max-parallel/);
});

const repeat = gateScript('.github/workflows/spec-repeat-check.yml', 'spec-repeat-20', 'Check repeat results');

test('spec-repeat-20 판정: 통과는 "대상 없음"과 "모든 칸 success"뿐(묶은 칸·동시 칸 제한과 무관)', () => {
  for (const PLAN_RESULT of RESULTS) for (const REPEAT_COUNT of ['0', '1', '12', '256', '']) for (const REPEAT_RESULT of RESULTS) {
    const want = PLAN_RESULT === 'success' && (REPEAT_COUNT === '0' || REPEAT_RESULT === 'success');
    assert.equal(passes(repeat.script, {PLAN_RESULT, REPEAT_COUNT, REPEAT_RESULT}), want, JSON.stringify({PLAN_RESULT, REPEAT_COUNT, REPEAT_RESULT}));
  }
  assert.match(repeat.job, /needs: \[plan, spec-repeat\]/);
  const wf = readFileSync('.github/workflows/spec-repeat-check.yml', 'utf8');
  assert.match(wf, /fail-fast: false/);
  assert.match(wf, /--repeat-each=20 --retries=0/);
});
