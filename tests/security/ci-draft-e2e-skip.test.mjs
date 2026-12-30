// S54-01 CI-초안줄서기: 줄 뒤에 선 PR은 초안(draft)으로 두고, 초안일 때는 화면 시험(Playwright E2E) job만 건너뛴다.
// 초안을 풀면(ready_for_review) 다시 돌아 전체 검사가 된다. 빠른 검사(보안·lint·node 시험·build 등)는 초안이어도 돈다.
// CI-PR관련만(2026-12-18 사용자 결정): 앱 화면 시험(app-e2e-check)만은 초안이든 준비됨이든 똑같이 관련 시험을 돈다.
// 전체는 merge 줄(merge_group)에서 한 번. 판단은 e2e-select.mjs prPlan.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { withoutCheckoutRetry } from './helpers/checkout-retry.mjs';

const workflowsDir = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
const workflow = name => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const workflowNames = readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name)).sort();

const DRAFT = "github.event_name != 'pull_request' || github.event.pull_request.draft == false";
const TYPES = '    types: [opened, synchronize, reopened, ready_for_review]';

// 화면 시험 workflow와 초안이면 건너뛰는 job(job 이름은 바꾸지 않는다).
const E2E_JOBS = {
  'arsenal-archive-check.yml': ['archive'],
  'calendar-edit-move-e2e.yml': ['calendar-edit-move'],
  'profile-single-render-check.yml': ['browser'],
  'public-workspace-auth-e2e.yml': ['anonymous-auth-gate'],
  'router-ready-e2e.yml': ['router-ready'],
  // CI-흔들림막기 ①: 새·수정 시험 파일 20번 반복(결과 칸 spec-repeat-20은 대상이 없어도 건너뛰지 않고 성공).
  'spec-repeat-check.yml': ['spec-repeat', 'spec-repeat-20'],
  'runtime-recovery-e2e.yml': ['runtime-recovery'],
  'suborganization-filters-e2e.yml': ['assigned-organizations'],
  'team-member-overview-e2e.yml': ['e2e'],
};
// 브라우저를 쓰지만 초안이어도 도는 PR 검사: Pages 빌드 검사(빌드 결과 확인이 주 목적인 한 job).
// 반복 검사 plan: 반복 대상이 있으면 Playwright를 설치해 --list로 실제 시험 수만 센다(브라우저를 띄우지 않음, CI-반복갈래실제수).
const KEEP_ON_DRAFT = { 'pages-build-check.yml': ['build-output'], 'spec-repeat-check.yml': ['plan'] };
// 초안이어도 관련 시험을 도는 workflow: 브라우저 job 목록(초안 값은 아무 job도 읽지 않는다).
const PLANNED_ON_DRAFT = { 'app-e2e-check.yml': { browser: ['browser-e2e-shard', 'startup-benchmark'] } };

const jobBlocks = source => {
  const jobs = source.slice(source.indexOf('\njobs:\n'));
  return Object.fromEntries([...jobs.matchAll(/^  ([\w-]+):\n([\s\S]*?)(?=^  [\w-]+:\n|(?![\s\S]))/gm)].map(match => [match[1], match[2]]));
};
const onBlock = source => source.slice(0, source.indexOf('\njobs:\n'));
const pullRequestBlock = source => onBlock(source).match(/^  pull_request:\n([\s\S]*?)(?=^  \S|^\S|(?![\s\S]))/m)?.[1];
const usesBrowser = block => /setup-playwright|npx playwright/.test(block);
const jobIf = block => block.match(/^    if: (.+)$/m)?.[1];

test('every PR job that runs a browser is either skipped on draft or listed as kept on draft', () => {
  for (const name of workflowNames) {
    const source = workflow(name);
    if (pullRequestBlock(source) === undefined) continue;
    const browserJobs = Object.entries(jobBlocks(source)).filter(([, block]) => usesBrowser(block)).map(([job]) => job);
    const listed = [...(E2E_JOBS[name] ?? []).filter(job => usesBrowser(jobBlocks(source)[job] ?? '')), ...(KEEP_ON_DRAFT[name] ?? []), ...(PLANNED_ON_DRAFT[name]?.browser ?? [])];
    assert.deepEqual(browserJobs.sort(), [...new Set(listed)].sort(), `${name}: 브라우저 job 목록`);
  }
});

test('E2E workflows listen to ready_for_review and skip their browser jobs on draft PRs', () => {
  for (const [name, jobs] of Object.entries(E2E_JOBS)) {
    const source = workflow(name);
    const pullRequest = pullRequestBlock(source);
    assert.ok(pullRequest !== undefined, `${name}: pull_request trigger`);
    assert.ok(pullRequest.split('\n').includes(TYPES), `${name}: pull_request types`);
    assert.doesNotMatch(source, /pull_request_target/, name);
    const blocks = jobBlocks(source);
    for (const job of jobs) {
      assert.ok(blocks[job], `${name} keeps job ${job}`);
      const condition = jobIf(blocks[job]);
      assert.ok(condition, `${name}/${job} has a job condition`);
      assert.ok(condition === DRAFT || condition.endsWith(` && (${DRAFT})`), `${name}/${job}: ${condition}`);
    }
    // 같은 PR의 옛 실행 취소 설정은 그대로 둔다.
    assert.match(source, /^concurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}\n  cancel-in-progress: /m, name);
  }
});

test('app-e2e-check: 초안인지 보지 않고 판정 job(prPlan)을 따르며 결과 칸은 늘 돈다', () => {
  const source = workflow('app-e2e-check.yml');
  assert.ok(pullRequestBlock(source).split('\n').includes(TYPES));
  const blocks = jobBlocks(source);
  // CI-사용지도(2026-12-09): main 전체 실행에서만 도는 usage-map job(PR에서는 usage=false라 건너뜀, 판정과 무관).
  assert.deepEqual(Object.keys(blocks), ['changes', 'browser-e2e-shard', 'usage-map', 'startup-benchmark', 'browser-e2e']);
  assert.equal(jobIf(blocks.changes), undefined);
  assert.match(blocks.changes, /e2e-select\.mjs --plan \/tmp\/e2e-select\.json "\$GITHUB_OUTPUT"/);
  assert.equal(jobIf(blocks['browser-e2e-shard']), "needs.changes.outputs.e2e == 'true'");
  // OPS-시험줄(S70-39): 시작 시간 측정은 전체 시험일 때만 돈다(PR은 늘 full=false).
  assert.equal(jobIf(blocks['startup-benchmark']), "needs.changes.outputs.full == 'true'");
  assert.match(blocks['browser-e2e'], /needs: \[changes, browser-e2e-shard, startup-benchmark\]/);
  assert.match(blocks['browser-e2e'], /test "\$BENCHMARK_RESULT" = "success"/);
  assert.equal(jobIf(blocks['browser-e2e']), 'always()');
  for (const job of Object.keys(blocks)) {
    assert.doesNotMatch(blocks[job], /pull_request\.draft/, `app-e2e-check/${job}`);
  }
});

test('fast checks are not skipped on draft PRs', () => {
  for (const name of workflowNames) {
    const source = workflow(name);
    const skippedJobs = E2E_JOBS[name] ?? [];
    for (const [job, block] of Object.entries(jobBlocks(source))) {
      if (skippedJobs.includes(job)) continue;
      assert.doesNotMatch(block, /pull_request\.draft/, `${name}/${job} must run on draft PRs`);
    }
    if (!E2E_JOBS[name] && !PLANNED_ON_DRAFT[name]) assert.doesNotMatch(onBlock(source), /ready_for_review/, `${name}: only E2E workflows add ready_for_review`);
  }
  assert.equal(jobIf(jobBlocks(workflow('profile-single-render-check.yml')).structure), undefined);
});

// CI-흔들림막기 ①: 반복 검사 workflow의 모양. 계산(plan)은 초안에서도 돌고, 반복 칸은 초안이면 건너뛰며, 결과 칸은 대상이 없어도 성공한다.
test('spec-repeat-check plans on drafts, repeats 20 times without retries and reports one always-run result', () => {
  const source = workflow('spec-repeat-check.yml');
  const blocks = jobBlocks(source);
  assert.deepEqual(Object.keys(blocks), ['plan', 'spec-repeat', 'spec-repeat-20']);
  assert.equal(jobIf(blocks.plan), undefined);
  assert.equal(jobIf(blocks['spec-repeat']), `needs.plan.outputs.repeat_count != '0' && (${DRAFT})`);
  assert.equal(jobIf(blocks['spec-repeat-20']), `always() && (${DRAFT})`);
  assert.match(blocks['spec-repeat-20'], /needs: \[plan, spec-repeat\]/);
  assert.match(blocks['spec-repeat-20'], /대상 없음[\s\S]*exit 0/);
  assert.match(blocks['spec-repeat-20'], /test "\$REPEAT_RESULT" = "success"/);
  assert.match(blocks['spec-repeat'], /--repeat-each=20 --retries=0/);
  assert.match(blocks['spec-repeat'], /fail-fast: false/);
  // CC151-E: 큰 PR의 반복 칸이 동시 실행 자리를 다 차지하지 않게.
  assert.match(blocks['spec-repeat'], /max-parallel: 12/);
  // CI-반복갈래실제수: 갈래 수·시간 제한은 plan이 실제 시험 수(--list)로 정한다.
  assert.match(blocks.plan, /e2e-select\.mjs --repeat /);
  assert.match(blocks['spec-repeat'], /timeout-minutes: \$\{\{ matrix\.timeout \}\}/);
  // CI-반복좁히기(CIS1): plan이 시험 파일 diff로 고친 시험만 고르고, 반복 칸은 plan이 만든 filter(파일 또는 파일:줄)만 받는다.
  assert.match(blocks.plan, /git diff --no-renames -U0 "\$BASE_SHA\.\.\.\$HEAD_SHA" -- 'tests\/app-e2e\/\*\.spec\.mjs' > \/tmp\/e2e-spec-diff/);
  assert.match(blocks.plan, /--repeat \/tmp\/e2e-changed-files \/tmp\/e2e-repeat\.json \/tmp\/e2e-spec-diff/);
  assert.match(blocks['spec-repeat'], /FILTER: \$\{\{ matrix\.filter \}\}/);
  assert.match(blocks['spec-repeat'], /bad filter/);
  assert.match(source, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(withoutCheckoutRetry(source), /continue-on-error|issues: write|actions: read/);
});

// CI-흔들림막기 ②: 흔들림 기록 workflow는 workflow_run(main의 파일·main 코드)으로만 돌고, 이슈 쓰기는 이 workflow 하나, 재시도·건너뛰기는 쓰지 않는다.
test('flaky-record runs from main via workflow_run, writes only issues and never retries or skips tests', () => {
  const source = withoutCheckoutRetry(workflow('flaky-record.yml'));
  assert.match(source, /workflow_run:\n    workflows: \['App browser E2E check'\]\n    types: \[completed\]/);
  assert.doesNotMatch(source, /pull_request|pull_request_target|continue-on-error|--retries|test\.skip|--grep-invert/);
  assert.match(source, /^permissions:\n  contents: read\n  actions: read\n  issues: write\n/m);
  assert.match(source, /ref: main\n          persist-credentials: false/);
  assert.match(source, /run_attempt > 1/);
  assert.match(source, /e2e-flaky\.mjs --run/);
});
