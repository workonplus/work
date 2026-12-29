#!/usr/bin/env node
// merge 줄(merge_group)에서 떨어진 화면 시험만 그 자리에서 한 번 더 (CI-줄한번더, 2026-12-29 사용자 결정).
//
// 왜: 줄의 전체 시험이 한 시험의 간헐 실패로 떨어지면 PR이 줄에서 빠지고 25~30분을 처음부터 다시 돌았다.
// 한 갈래에서 떨어진 시험이 MAX_RETRY개 이하면 그 시험만 한 번 더 돌린다. 모두 통과하면 갈래가 통과하고, 하나라도 또 떨어지면 갈래는 실패다.
// 덮지 않는다: 다시 돌려 통과한 시험은 RETRY_MARK 줄로 로그에 남기고, flaky-record.yml이 '흔들림' 이슈로 적는다(원인은 따로 고친다).
// PR 검사·main 전체·밤 정기·20번 되풀이 검사에는 쓰지 않는다. Playwright retries는 0 그대로.
//
//   node scripts/ci/e2e-retry.mjs plan  <result.json> <retry-plan.json> <grep.txt>   떨어진 시험 고르기(다시 돌릴 수 없으면 종료 코드 1)
//   node scripts/ci/e2e-retry.mjs check <retry-plan.json> <retry-result.json>        고른 시험이 그대로 돌아 모두 통과했나
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {grepFor} from './e2e-shard.mjs';

export const MAX_RETRY = 3;
export const RETRY_MARK = 'E2E_RETRY_PASSED ';

function specsOf(report) {
  const out = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs || []) out.push({id: spec.id, file: spec.file, line: spec.line, titles: [...titles, spec.title], statuses: (spec.tests || []).map(t => t.status), ran: (spec.tests || []).every(t => (t.results || []).length > 0)});
    for (const child of suite.suites || []) walk(child, [...titles, child.title]);
  };
  for (const suite of report.suites || []) walk(suite, [suite.title]);
  return out;
}

export function planRetry(result) {
  if (result.errors?.length) throw new Error('시험 밖 오류가 있어 다시 돌리지 않음');
  const specs = specsOf(result);
  if (specs.some(s => !s.ran || !s.statuses.length)) throw new Error('돌지 못한 시험이 있어 다시 돌리지 않음');
  const failed = specs.filter(s => s.statuses.some(x => x !== 'expected' && x !== 'skipped'));
  if (!failed.length) throw new Error('떨어진 시험을 찾지 못함');
  if (failed.length > MAX_RETRY) throw new Error(`떨어진 시험 ${failed.length}개(${MAX_RETRY}개 넘음): 간헐 실패로 보지 않음`);
  return {grep: grepFor(failed), failed: failed.map(s => ({id: s.id, file: s.file.replace(/^tests\/app-e2e\//, ''), line: s.line, title: s.titles.slice(1).join(' › ')}))};
}

export function checkRetry(plan, result) {
  if (result.errors?.length) return {ok: false, why: '시험 밖 오류'};
  const ran = specsOf(result), want = plan.failed.map(f => f.id).sort();
  if (JSON.stringify(ran.map(s => s.id).sort()) !== JSON.stringify(want)) return {ok: false, why: '고른 시험과 돈 시험이 다름'};
  const bad = ran.filter(s => !s.ran || !s.statuses.length || s.statuses.some(x => x !== 'expected'));
  return bad.length ? {ok: false, why: `다시 돌려도 떨어진 시험 ${bad.length}개`} : {ok: true, why: ''};
}

function main([mode, ...rest]) {
  const read = f => JSON.parse(readFileSync(f, 'utf8'));
  if (mode === 'plan') {
    const {grep, failed} = planRetry(read(rest[0]));
    writeFileSync(rest[1], JSON.stringify({failed}));
    writeFileSync(rest[2], grep);
    console.log(`떨어진 시험 ${failed.length}개를 한 번 더 돌림`);
    return;
  }
  if (mode === 'check') {
    const plan = read(rest[0]), out = checkRetry(plan, read(rest[1]));
    if (!out.ok) throw new Error(out.why);
    for (const {file, line, title} of plan.failed) console.log(RETRY_MARK + JSON.stringify({file, line, title}));
    return;
  }
  throw new Error('usage: e2e-retry.mjs plan <result.json> <plan.json> <grep.txt> | check <plan.json> <retry.json>');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`한 번 더 돌리기: ${e.message}`); process.exit(1); }
}
