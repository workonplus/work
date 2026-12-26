import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withoutCheckoutRetry } from './helpers/checkout-retry.mjs';

// CI-내려받기멈춤: actions/checkout 안의 git fetch가 아무 말 없이 멈추면(2026-12-25~26, 길게는 57분) 3분에 끊고 한 번만 다시 받는다.
// 코드를 내려받는 모든 job이 같은 모양이어야 한다(검사, 그리고 CC147부터 DB 적용·배포·릴리스·예약 운영 workflow). 새 workflow도 아래 두 단계를 그대로 쓴다.
//
//   - uses: actions/checkout@<SHA>
//     id: checkout
//     timeout-minutes: 3
//     continue-on-error: true
//     with: …
//   - name: Checkout again (first try hung or failed)
//     if: steps.checkout.outcome == 'failure'
//     uses: actions/checkout@<같은 SHA>
//     timeout-minutes: 3
//     with: …(첫 단계와 같게)
//
// 다시 받는 단계에는 continue-on-error가 없다: 두 번 다 못 받으면 job이 실패하고 뒤의 시험·적용·배포는 돌지 않는다.
const dir = new URL('../../.github/workflows/', import.meta.url);
const read = name => readFileSync(new URL(name, dir), 'utf8').replace(/\r\n/g, '\n');
const files = readdirSync(dir).filter(name => /\.ya?ml$/.test(name));

// 손으로만 돌리는 개발 도구(운영에 쓰지 않음)만 이 규칙에서 뺀다. 그 밖의 예외는 두지 않는다.
const DEV_TOOLS = ['perf-baseline.yml', 'photo-clip-build.yml', 'visual-baseline-update.yml'];
// push(main·태그)에서도 돌지만 검사가 아니라 배포·릴리스인 것. 아래 '운영 workflow' 규칙을 함께 지킨다.
const DEPLOY = ['basket-pc-release.yml', 'cloudflare-worker-deploy.yml', 'pages-deploy.yml', 'phone-app-release.yml'];
// 앞 단계가 실패해도 도는 단계는 운영 workflow에서 이것뿐이다: 기록 남기기·임시 파일 지우기만 하고 적용·배포·발송은 하지 않는다.
const AFTER_FAILURE = {
  'db-backup-daily.yml': ['Remove local backup files'],
  'db-migration-apply.yml': ['Keep the pre-apply snapshot'],
  'db-restore-test.yml': ['Remove local backup files'],
  'edge-function-deploy.yml': ['Report final metadata and outcome'],
  'stalled-scan.yml': ['Save read run logs'],
  'web2-one-shot-schema-authz.yml': ['Destroy temporary schema and local stack'],
};
const RETRY_NAME = 'Checkout again (first try hung or failed)';
const TRY_MINUTES = '3';
const MIN_JOB_MINUTES = 10; // 끊기 3분 + 다시 받기 3분 + 시험

// 줄 끝 설명(# …)과 빈 줄·주석 줄을 뺀 줄들.
const lines = source => source.split('\n').map(line => line.replace(/\s+#.*$/, '')).filter(line => line.trim() && !/^\s*#/.test(line));
const indent = line => line.length - line.trimStart().length;

function isCheck(source) {
  const all = lines(source);
  const at = all.findIndex(line => /^["']?on["']?:/.test(line));
  assert.notEqual(at, -1, 'on: 이 없음');
  const rest = all.slice(at + 1);
  const end = rest.findIndex(line => indent(line) === 0);
  const block = [all[at], ...rest.slice(0, end === -1 ? undefined : end).filter(line => indent(line) === 2)].join('\n');
  return /\b(?:pull_request|merge_group|push)\b/.test(block);
}

function jobsOf(source) {
  const all = lines(source);
  const jobs = [];
  for (const line of all.slice(all.indexOf('jobs:') + 1)) {
    if (indent(line) === 0) break;
    if (indent(line) === 2) jobs.push({ name: line.trim().replace(/:$/, ''), lines: [] });
    else jobs.at(-1).lines.push(line);
  }
  return jobs;
}

// 단계 하나를 { 열쇠: 값 }으로 읽는다. with처럼 아래로 이어지는 값은 줄을 그대로 잇는다.
function stepsOf(job) {
  const at = job.lines.indexOf('    steps:');
  if (at === -1) return [];
  const steps = [];
  let key;
  for (const line of job.lines.slice(at + 1)) {
    if (indent(line) < 6) break;
    const top = /^      (- | {2})([\w-]+):\s*(.*)$/.exec(line);
    if (top) {
      if (top[1] === '- ') steps.push({});
      key = top[2];
      steps.at(-1)[key] = top[3];
    } else if (steps.length && key) steps.at(-1)[key] += `\n${line}`;
  }
  return steps;
}

function problems(source) {
  const found = [];
  for (const job of jobsOf(source)) {
    const steps = stepsOf(job);
    const uses = steps.map((step, i) => [step, i]).filter(([step]) => /^actions\/checkout@/.test(step.uses ?? ''));
    const seen = job.lines.filter(line => /actions\/checkout@/.test(line)).length;
    if (seen !== uses.length) found.push(`${job.name}: checkout 단계를 읽지 못함(${uses.length}/${seen})`);
    if (!uses.length) continue;
    if (uses.length !== 2 || uses[1][1] !== uses[0][1] + 1) {
      found.push(`${job.name}: 내려받기와 바로 뒤 다시 받기, 두 단계여야 함`);
      continue;
    }
    const [first, again] = uses.map(([step]) => step);
    if (first.id !== 'checkout') found.push(`${job.name}: 첫 단계 id`);
    if (first['timeout-minutes'] !== TRY_MINUTES || again['timeout-minutes'] !== TRY_MINUTES) found.push(`${job.name}: 단계 제한 시간`);
    if (first['continue-on-error'] !== 'true') found.push(`${job.name}: 첫 단계 continue-on-error`);
    if ('continue-on-error' in again) found.push(`${job.name}: 다시 받기는 실패를 넘기면 안 됨`);
    if (again.name !== RETRY_NAME) found.push(`${job.name}: 다시 받기 이름`);
    if (again.if !== "steps.checkout.outcome == 'failure'") found.push(`${job.name}: 다시 받기 조건`);
    if (!/^actions\/checkout@[0-9a-f]{40}$/.test(first.uses) || first.uses !== again.uses) found.push(`${job.name}: 같은 커밋 SHA로 고정`);
    if (first.with !== again.with) found.push(`${job.name}: 두 단계의 with가 다름`);
    const limit = /^    timeout-minutes: (\d+)$/m.exec(job.lines.join('\n'))?.[1];
    if (limit && Number(limit) < MIN_JOB_MINUTES) found.push(`${job.name}: job 제한 ${limit}분은 다시 받기에 짧음(${MIN_JOB_MINUTES}분 이상)`);
  }
  return found;
}

// 운영 workflow(DB 적용·배포·릴리스·예약): 못 받은 코드로 뒤 단계가 돌 길이 없는지 더 본다.
function opsProblems(source, afterFailure = []) {
  const found = problems(source);
  const ran = [];
  for (const job of jobsOf(source)) {
    if (job.lines.some(line => /^    if:.*\b(?:always|failure|cancelled)\(/.test(line))) found.push(`${job.name}: 앞 job이 실패해도 도는 조건`);
    const steps = stepsOf(job);
    if (steps.some(step => /^actions\/checkout@/.test(step.uses ?? '')) && !/^actions\/checkout@/.test(steps[0].uses ?? '')) found.push(`${job.name}: 내려받기가 첫 단계가 아님`);
    if (steps[0]?.id === 'checkout' && 'if' in steps[0]) found.push(`${job.name}: 첫 내려받기에 조건이 있으면 건너뛰고 지나갈 수 있음`);
    for (const step of steps) if (/\b(?:always|failure|cancelled)\(/.test(step.if ?? '')) ran.push(step.name ?? step.uses);
  }
  if (ran.join('\n') !== afterFailure.join('\n')) found.push(`실패해도 도는 단계가 정해진 것과 다름: ${ran.join(', ')}`);
  if (/continue-on-error|steps\.checkout\b/.test(lines(withoutCheckoutRetry(source)).join('\n'))) found.push('내려받기 말고 실패를 넘기는 곳이 있음');
  return found;
}

test('코드를 내려받는 workflow는 모두 멈추면 끊고 한 번 다시 받는다', () => {
  let checks = 0;
  let ops = 0;
  for (const name of files) {
    const source = read(name);
    if (DEV_TOOLS.includes(name) || !source.includes('actions/checkout@')) continue;
    assert.deepEqual(problems(source), [], `${name} — 모양은 tests/security/checkout-retry.test.mjs 맨 위`);
    if (isCheck(source) && !DEPLOY.includes(name)) checks += 1;
    else {
      assert.deepEqual(opsProblems(source, AFTER_FAILURE[name]), [], `${name} — 두 번 다 못 받으면 뒤 단계가 돌면 안 됨`);
      ops += 1;
    }
  }
  assert.ok(checks >= 20, `본 검사 workflow ${checks}개 — 읽는 방법이 깨졌는지 확인`);
  assert.ok(ops >= 20, `본 운영 workflow ${ops}개 — 읽는 방법이 깨졌는지 확인`);
});

test('예외·목록에 적은 workflow는 실제로 있고, 예외는 손으로만 돌고 운영 비밀값·environment가 없다', () => {
  for (const name of [...DEPLOY, ...DEV_TOOLS, ...Object.keys(AFTER_FAILURE)]) assert.ok(files.includes(name), name);
  for (const name of DEV_TOOLS) {
    const source = lines(read(name)).join('\n');
    assert.equal(isCheck(source), false, name);
    assert.match(source, /^  workflow_dispatch:/m, name);
    assert.doesNotMatch(source, /^  (?:schedule|workflow_run):|secrets\.|environment:/m, name);
  }
});

test('운영 workflow에서 못 받은 코드로 넘어가는 길은 잡아낸다', () => {
  const db = read('db-migration-apply.yml');
  const allowed = AFTER_FAILURE['db-migration-apply.yml'];
  assert.deepEqual(opsProblems(db, allowed), []);
  const run = db.indexOf('\n  run:\n');
  const inRun = (from, to) => db.slice(0, run) + db.slice(run).replace(from, to);
  const again = inRun(/(outcome == 'failure'[\s\S]*?)needs\.plan\.outputs\.source_sha/, '$1github.sha');
  const broken = {
    '다시 받을 때 다른 ref': again,
    '다시 받을 때 깊이가 다름': inRun(/(outcome == 'failure'[\s\S]*?)(          persist-credentials: false\n)/, '$1          fetch-depth: 0\n$2'),
    '두 번째 실패를 넘김': inRun(/(outcome == 'failure'\n)/, '$1        continue-on-error: true\n'),
    '첫 내려받기를 건너뛸 수 있음': inRun('        id: checkout\n', "        id: checkout\n        if: inputs.mode != 'apply'\n"),
    '적용 단계가 실패해도 돎': inRun('      - name: Run only the approved DB mode\n', '      - name: Run only the approved DB mode\n        if: always()\n'),
    '적용 단계 실패를 넘김': inRun('      - name: Run only the approved DB mode\n', '      - name: Run only the approved DB mode\n        continue-on-error: true\n'),
    'plan이 실패해도 run이 돎': db.replace('    needs: plan\n', '    needs: plan\n    if: always()\n'),
    '내려받기 앞에 다른 단계': inRun('    steps:\n', '    steps:\n      - name: early\n        run: echo early\n'),
  };
  for (const [why, source] of Object.entries(broken)) {
    assert.notEqual(source, db, why);
    assert.notDeepEqual(opsProblems(source, allowed), [], why);
  }
});

test('어긋난 모양은 잡아낸다', () => {
  const good = read('public-words-check.yml');
  assert.deepEqual(problems(good), []);
  const retry = good.indexOf(RETRY_NAME);
  const broken = {
    '다시 받기 없음': good.replace(/      - name: Checkout again[\s\S]*?persist-credentials: false\n/, ''),
    '첫 단계 제한 없음': good.replace('        timeout-minutes: 3\n', ''),
    '첫 단계 실패를 안 넘김': good.replace('        continue-on-error: true\n', ''),
    '두 번째 실패를 넘김': good.replace(/(outcome == 'failure'\n)/, '$1        continue-on-error: true\n'),
    '늘 다시 받음': good.replace("steps.checkout.outcome == 'failure'", 'always()'),
    '설정이 다름': good.slice(0, retry) + good.slice(retry).replace('persist-credentials: false', 'persist-credentials: true'),
    'SHA가 다름': good.slice(0, retry) + good.slice(retry).replace(/checkout@[0-9a-f]{40}/, `checkout@${'0'.repeat(40)}`),
    '태그로 부름': good.replace(/checkout@[0-9a-f]{40}/g, 'checkout@v7'),
    'job 제한이 짧음': good.replace('    timeout-minutes: 10\n', '    timeout-minutes: 5\n'),
  };
  for (const [why, source] of Object.entries(broken)) {
    assert.notEqual(source, good, why);
    assert.notDeepEqual(problems(source), [], why);
  }
  assert.equal(isCheck('on: [push]\njobs:\n'), true);
  assert.equal(isCheck('on:\n  pull_request:\n    branches: [main]\njobs:\n'), true);
  assert.equal(isCheck('on:\n  workflow_dispatch:\n  schedule:\n    - cron: "0 0 * * *"\njobs:\n'), false);
});

test('다른 지킴 시험용 떼어 내기는 정해진 내려받기 모양만 뗀다', () => {
  const good = read('public-words-check.yml');
  assert.doesNotMatch(withoutCheckoutRetry(good), /continue-on-error|steps\.checkout|id: checkout/);
  assert.equal([...withoutCheckoutRetry(good).matchAll(/actions\/checkout@/g)].length, 1);
  // 두 단계의 설정이 다르면 떼지 않는다.
  const last = good.lastIndexOf('persist-credentials: false');
  assert.match(withoutCheckoutRetry(good.slice(0, last) + good.slice(last).replace('false', 'true')), /continue-on-error/);
  // 시험 단계나 다시 받는 단계에 붙은 continue-on-error는 남아서 걸린다.
  assert.match(withoutCheckoutRetry(good.replace('        run: node --test', '        continue-on-error: true\n        run: node --test')), /continue-on-error/);
  assert.match(withoutCheckoutRetry(good.replace(/(outcome == 'failure'\n)/, '$1        continue-on-error: true\n')), /continue-on-error/);
});
