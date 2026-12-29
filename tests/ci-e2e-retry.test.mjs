// CI-줄한번더(2026-12-29 사용자 결정): merge 줄에서 떨어진 시험만 한 번 더 — 고르기·판정·기록·workflow 경계.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAX_RETRY, RETRY_MARK, planRetry, checkRetry} from '../scripts/ci/e2e-retry.mjs';
import {RETRY_STEP, parseRetried, retriedShard} from '../scripts/ci/e2e-flaky.mjs';

const spec = (id, status, results = [{}]) => ({id, title: `시험 ${id}`, file: 'a.spec.mjs', line: 10, tests: [{status, results}]});
const report = (...specs) => ({errors: [], suites: [{title: 'a.spec.mjs', specs: [], suites: [{title: '묶음', specs}]}]});

test('떨어진 시험만 고르고 통과·건너뜀은 고르지 않는다', () => {
  const plan = planRetry(report(spec('1', 'expected'), spec('2', 'unexpected'), spec('3', 'skipped')));
  assert.deepEqual(plan.failed, [{id: '2', file: 'a.spec.mjs', line: 10, title: '묶음 › 시험 2'}]);
  const re = new RegExp(plan.grep.slice(1, -1));
  assert.ok(re.test(' a.spec.mjs 묶음 시험 2'));
  assert.ok(!re.test(' a.spec.mjs 묶음 시험 1'));
});
test('많이 떨어졌거나, 돌지 못한 시험·시험 밖 오류가 있거나, 떨어진 것이 없으면 다시 돌리지 않는다', () => {
  assert.throws(() => planRetry(report(...Array.from({length: MAX_RETRY + 1}, (_, i) => spec(String(i), 'unexpected')))));
  assert.throws(() => planRetry(report(spec('1', 'unexpected'), spec('2', 'skipped', []))));
  assert.throws(() => planRetry({...report(spec('1', 'unexpected')), errors: [{message: 'x'}]}));
  assert.throws(() => planRetry(report(spec('1', 'expected'))));
});
test('다시 돌린 시험이 그대로 모두 통과해야만 통과다', () => {
  const plan = planRetry(report(spec('1', 'unexpected'), spec('2', 'unexpected')));
  assert.equal(checkRetry(plan, report(spec('1', 'expected'), spec('2', 'expected'))).ok, true);
  assert.equal(checkRetry(plan, report(spec('1', 'expected'), spec('2', 'unexpected'))).ok, false);
  assert.equal(checkRetry(plan, report(spec('1', 'expected'), spec('2', 'skipped'))).ok, false);
  assert.equal(checkRetry(plan, report(spec('1', 'expected'))).ok, false);
  assert.equal(checkRetry(plan, {suites: []}).ok, false);
});
test('통과한 시험은 로그 줄에서 흔들림 기록으로 읽힌다', () => {
  const line = RETRY_MARK + JSON.stringify({file: 'a.spec.mjs', line: 10, title: '묶음 › 시험 2'});
  assert.deepEqual(parseRetried(`2026-12-29T00:00:00.1Z ${line}\n다른 줄\n${RETRY_MARK}{깨짐`), [{file: 'a.spec.mjs', line: 10, title: '묶음 › 시험 2'}]);
  const job = conclusion => ({name: 'browser-e2e-shard (3/16)', steps: [{name: RETRY_STEP, conclusion}]});
  assert.equal(retriedShard(job('success')), true);
  assert.equal(retriedShard(job('skipped')), false);
});
test('workflow: 실패를 넘기는 것은 merge 줄뿐이고, 맡은 시험 확인과 한 번 더 돌리기가 판정한다', () => {
  const wf = readFileSync(new URL('../.github/workflows/app-e2e-check.yml', import.meta.url), 'utf8');
  const suite = wf.indexOf('id: suite'), verify = wf.indexOf('e2e-shard.mjs verify'), again = wf.indexOf(`- name: ${RETRY_STEP}`);
  assert.ok(suite > 0 && suite < verify && verify < again);
  assert.match(wf, /id: suite\n(?:\s+#.*\n)*\s+continue-on-error: \$\{\{ github\.event_name == 'merge_group' \}\}/);
  assert.match(wf.slice(again), /^.*\n\s+if: github\.event_name == 'merge_group' && steps\.suite\.outcome == 'failure'/);
  assert.match(readFileSync(new URL('../.github/workflows/flaky-record.yml', import.meta.url), 'utf8'), /workflow_run\.event == 'merge_group'/);
});
