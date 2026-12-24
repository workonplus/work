// 사용: node /tmp/e2e/run.mjs <조각 1~16> <묶음 1~K | report> [K=6]   (저장소 루트에서, 정적 서버 8123이 떠 있어야 한다)
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const m = await import(pathToFileURL(process.cwd() + '/scripts/ci/e2e-shard.mjs'));
const [shard, what, K = '6'] = process.argv.slice(2); const k = Number(K), n = Number(shard);
const LIST = '/tmp/e2e/list.json';
if (!existsSync(LIST)) { const r = spawnSync('npx', ['playwright', 'test', 'tests/app-e2e', '--browser=chromium', '--list', '--reporter=json'], {encoding: 'utf8', maxBuffer: 1 << 30}); writeFileSync(LIST, r.stdout); }
const report = JSON.parse(readFileSync(LIST, 'utf8')), timings = JSON.parse(readFileSync('scripts/ci/e2e-timings.json', 'utf8'));
const p = m.plan(report, n, 16, timings), ids = new Set(p.specIds), w = m.timingWeights(timings);
const specs = m.collectSpecs(report).filter(s => ids.has(s.id));
const total = specs.reduce((a, s) => a + m.specWeight(s, w), 0); const chunks = Array.from({length: k}, () => []); let acc = 0;
for (const s of specs) { chunks[Math.min(k - 1, Math.floor(acc / (total / k)))].push(s); acc += m.specWeight(s, w); }
const out = c => `/tmp/e2e/s${n}-c${c}.json`;
const walk = (suite, titles, cb) => { for (const sp of suite.specs || []) cb(sp, [...titles, sp.title]); for (const ch of suite.suites || []) walk(ch, [...titles, ch.title], cb); };
if (what === 'report') {
  const seen = new Set(), bad = []; let ok = 0, skipped = 0, flaky = 0;
  for (let c = 1; c <= k; c++) { if (!existsSync(out(c))) { console.log(`묶음 ${c} 결과 없음`); continue; }
    const r = JSON.parse(readFileSync(out(c), 'utf8')); if (r.errors?.length) console.log(`묶음 ${c} 오류`, JSON.stringify(r.errors).slice(0, 400));
    for (const s of r.suites || []) walk(s, [s.title], (sp, titles) => { seen.add(sp.id); for (const t of sp.tests || []) { if (t.status === 'expected') ok++; else if (t.status === 'skipped') skipped++; else { if (t.status === 'flaky') flaky++; bad.push(`${t.status} | ${titles.join(' › ')} | ${(t.results?.at(-1)?.error?.message || '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 2).join(' ⏎ ').slice(0, 260)}`); } } }); }
  const missing = [...ids].filter(x => !seen.has(x)).length, extra = [...seen].filter(x => !ids.has(x)).length;
  console.log(`조각 ${n}/16: 맡은 시험 ${p.tests}개(spec ${ids.size}) · 통과 ${ok} · 건너뜀 ${skipped} · 떨어짐 ${bad.length} · 안 돈 것 ${missing} · 덧붙은 것 ${extra}`);
  for (const b of bad) console.log('  ' + b);
} else {
  const c = Number(what); if (existsSync(out(c))) { console.log('이미 돌았음', out(c)); process.exit(0); }
  const t0 = Date.now();
  const r = spawnSync('./node_modules/.bin/playwright', ['test', 'tests/app-e2e', '--browser=chromium', '--workers=2', '--fully-parallel', '--reporter=json', '--grep', m.grepFor(chunks[c - 1])],
    {encoding: 'utf8', maxBuffer: 1 << 30, env: {...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: out(c) + '.tmp'}, timeout: 570000});
  if (r.error || !existsSync(out(c) + '.tmp')) { console.log('실패(시간 넘김 또는 실행 오류):', String(r.error || r.stderr).slice(0, 400)); process.exit(2); }
  writeFileSync(out(c), readFileSync(out(c) + '.tmp')); const st = JSON.parse(readFileSync(out(c), 'utf8')).stats;
  console.log(`조각 ${n} 묶음 ${c}/${k}: 시험 ${chunks[c - 1].reduce((a, s) => a + s.tests, 0)}개 · 통과 ${st.expected} · 떨어짐 ${st.unexpected} · 흔들림 ${st.flaky} · 건너뜀 ${st.skipped} · ${Math.round((Date.now() - t0) / 1000)}초`);
}
