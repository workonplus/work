// 사전 검사 도우미의 셈·실행(묶음 5 방이 만든 것을 모든 묶음에 쓰게 고침)(시험 내용·판정은 그대로, 재시도 없음). 저장소의 scripts/ci/e2e-shard.mjs 나누기를 그대로 쓴다.
import {readFileSync, writeFileSync, existsSync, appendFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const [, , act, planPath, who, state] = process.argv;
const PLAN = JSON.parse(readFileSync(planPath, 'utf8'));
const me = PLAN.helpers[who];
if (!me) { console.error(`PLAN.json에 도우미 ${who} 없음`); process.exit(2); }
const shard = await import(pathToFileURL(process.cwd() + '/scripts/ci/e2e-shard.mjs').href);
const PW = './node_modules/.bin/playwright';
const BATCH = PLAN.batch || 90, LIMIT = (PLAN.minutes || 8.5) * 60;
const listPath = `${state}/list.json`, donePath = `${state}/done.jsonl`;
function listing() {
  if (!existsSync(listPath)) {
    const r = spawnSync(PW, ['test', 'tests/app-e2e', '--browser=chromium', '--list', '--reporter=json'], {encoding: 'utf8', maxBuffer: 1 << 30});
    writeFileSync(listPath, r.stdout);
  }
  const report = JSON.parse(readFileSync(listPath, 'utf8'));
  if (report.errors?.length) { console.error('목록 오류', JSON.stringify(report.errors).slice(0, 2000)); process.exit(2); }
  return report;
}
// 내 몫: shards면 16조각 가운데 맡은 조각들(CI와 같은 나누기), files면 그 파일들의 시험을 차례로 of 갈래로 나눈 것 가운데 part.
function mine() {
  const report = listing();
  if (me.type === 'shards') {
    const timings = existsSync(shard.DEFAULT_TIMINGS_PATH) ? JSON.parse(readFileSync(shard.DEFAULT_TIMINGS_PATH, 'utf8')) : null;
    const parts = shard.partition(shard.collectSpecs(report), me.total, timings ? shard.timingWeights(timings) : null);
    return me.shards.flatMap(i => parts[i - 1].specs.map(s => ({...s, shard: i})));
  }
  const want = new Set(PLAN.files), specs = shard.collectSpecs(report).filter(s => want.has('tests/app-e2e/' + s.file) || want.has(s.file)).sort((a, b) => (a.file + a.id < b.file + b.id ? -1 : 1));
  return specs.filter((_, i) => i % me.of === me.part - 1);
}
const doneRows = () => (existsSync(donePath) ? readFileSync(donePath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
const clean = s => String(s || '').replace(/\u001b\[[0-9;]*m/g, '');
if (act === 'batch') {
  const all = mine(), done = new Set(doneRows().map(r => r.id)), left = all.filter(s => !done.has(s.id));
  if (!left.length) { console.log(`ALL_DONE ${all.length}/${all.length}`); process.exit(0); }
  const pick = []; let n = 0;
  for (const s of left) { if (n + s.tests > BATCH && pick.length) break; pick.push(s); n += s.tests; }
  const files = [...new Set(pick.map(s => 'tests/app-e2e/' + s.file.replace(/^tests\/app-e2e\//, '')))];
  const out = `${state}/last.json`;
  const r = spawnSync('timeout', ['-s', 'INT', '-k', '30', String(LIMIT), PW, 'test', ...files, '--browser=chromium', '--workers=2', '--fully-parallel', '--reporter=json', '--grep', shard.grepFor(pick)], {encoding: 'utf8', maxBuffer: 1 << 30, env: {...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: out}});
  let result = null; try { result = JSON.parse(readFileSync(out, 'utf8')); } catch {}
  let got = 0;
  if (result) {
    const byId = new Map(pick.map(s => [s.id, s]));
    const walk = suite => { for (const spec of suite.specs || []) { const p = byId.get(spec.id); if (!p) continue; const rs = (spec.tests || []).map(t => (t.results || []).at(-1)); const st = rs.map(x => x?.status || 'none'); if (st.some(x => x === 'interrupted' || x === 'none')) continue; const bad = rs.find(x => x && x.status !== 'passed' && x.status !== 'skipped'); appendFileSync(donePath, JSON.stringify({id: spec.id, file: spec.file, line: spec.line, title: spec.title, tests: p.tests, shard: p.shard || 0, status: bad ? bad.status : st.every(x => x === 'skipped') ? 'skipped' : 'passed', error: bad ? clean(bad.error?.message || bad.errors?.[0]?.message).split('\n').slice(0, 14).join('\n').slice(0, 1500) : ''}) + '\n'); got++; } for (const c of suite.suites || []) walk(c); };
    for (const s of result.suites || []) walk(s);
  }
  if (!got) { // 한 묶음이 통째로 못 끝났으면(멈춤) 첫 시험 하나를 '끝나지 않음'으로 적고 넘어간다 — 같은 자리에서 맴돌지 않게.
    const s = pick[0]; appendFileSync(donePath, JSON.stringify({id: s.id, file: s.file, line: 0, title: s.titles.at(-1), tests: s.tests, shard: s.shard || 0, status: 'stuck', error: clean(r.stderr).slice(-600)}) + '\n');
  }
  const rows = doneRows(), fail = rows.filter(x => !['passed', 'skipped'].includes(x.status)).length;
  console.log(`BATCH 끝: 이번 ${got}개 · 지금까지 ${rows.length}/${all.length} · 실패 ${fail} · 남음 ${all.length - rows.length}`);
} else if (act === 'summary') {
  const all = mine(), rows = doneRows(), by = k => rows.filter(x => x.status === k);
  const tests = l => l.reduce((a, x) => a + x.tests, 0);
  const bad = rows.filter(x => !['passed', 'skipped'].includes(x.status));
  let md = `# ${PLAN.run} 전체 화면 시험 결과 — 도우미 ${who}/${me.total}\n\n- 가지 SHA: ${PLAN.sha}\n- 맡은 것: ${me.type === 'shards' ? `전체 ${me.total}조각 가운데 ${me.shards.join('·')}번` : `고른 파일 ${PLAN.files.length}개의 ${me.part}/${me.of}`}\n- 맡은 시험 ${tests(all)}개 · 돈 것 ${tests(rows)}개 · 통과 ${tests(by('passed'))} · 건너뜀(시험이 스스로) ${tests(by('skipped'))} · 실패 ${tests(bad)} · 못 돈 것 ${tests(all) - tests(rows)}\n- 방법: workers=2, 재시도 없음, chromium\n`;
  if (me.type === 'shards') md += '\n| 조각 | 돈 것 | 실패 |\n|---|---:|---:|\n' + me.shards.map(i => `| ${i}/${me.total} | ${tests(rows.filter(x => x.shard === i))}/${tests(all.filter(x => x.shard === i))} | ${tests(bad.filter(x => x.shard === i))} |`).join('\n') + '\n';
  md += `\n## 실패 ${bad.length}건\n`;
  for (const x of bad) md += `\n### ${x.file}:${x.line} › ${x.title} (${x.status}${x.shard ? `, 조각 ${x.shard}` : ''})\n\n\`\`\`\n${x.error}\n\`\`\`\n`;
  console.log(md);
}
