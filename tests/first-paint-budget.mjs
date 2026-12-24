// 앱 점검 06(이슈 #4488, docs/design/app-audit/06-첫화면-무게문지기.md 가): 첫 화면 무게 문지기.
// 첫 화면이 보이기 전에 브라우저가 받아 실행해야 하는 JS(정적 가져오기 사슬)의 파일 수·크기를 묶음별로 세어 기준표와 견준다.
// 늘면 실패하고(새로 딸려 온 파일과 '부르는 파일 → 불리는 파일' 줄을 보여 준다), 줄면 기준표를 줄인다(tests/patch-patterns.mjs와 같은 방식).
// 도구 없이 소스만 읽는다(node 기본 기능). 브라우저로 잰 값은 perf-baseline.yml(scripts/perf/first-load.spec.mjs)이 따로 맡는다.
// 묶음(뿌리):
//  boot — 앱 바탕: loader-v2.js가 첫 화면을 부르기 전(requestedViewLoadStart 표시 앞)에 import()하는 파일들.
//  home — 홈: view-loader.js 미리 받기 목록(warmModules)의 홈 뿌리.
//  그 밖 화면 — 같은 목록의 뿌리(노트·일정·할 일·업무 자료). 화면을 더하려면 VIEWS에 이름만 더한다.
// 크기는 저장소 파일 바이트(줄 끝은 LF로 맞춰 셈 — 받는 기계와 상관없이 같은 값).
import {readFileSync, existsSync} from 'node:fs';
import {posix} from 'node:path';
import {fileURLToPath} from 'node:url';

const APP = new URL('../app/', import.meta.url);
const BASELINE = fileURLToPath(new URL('./first-paint-budget-baseline.json', import.meta.url));
export const VIEWS = ['home', 'basket', 'calendar', 'tasks', 'library'];
const BOOT_END = "startup?.mark('requestedViewLoadStart'";
const VENDORED = /(^|\/)(vendor|editor-lib|pdf-lib|markdown-lib)\/|-\d+\.\d+(\.\d+)?\//;

const cache = new Map();
export const readApp = file => { if (!cache.has(file)) { const url = new URL(file, APP); cache.set(file, existsSync(url) ? readFileSync(url, 'utf8') : null); } return cache.get(file); };
const defaultRead = readApp;
// 정적 import / export … from(상대 경로만, 주석 줄 제외). 부르는 파일 자리에서 푼다.
export function staticImports(file, read = defaultRead) {
  const text = read(file);
  if (text == null) return [];
  const out = [];
  for (const m of text.matchAll(/^[ \t]*(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.\.?\/[^'"]+)['"]/gm)) {
    const target = posix.normalize(posix.join(posix.dirname(file), m[1].split(/[?#]/)[0]));
    if (!VENDORED.test(target) && read(target) != null) out.push(target);
  }
  return out;
}
// 뿌리에서 닿는 정적 사슬(뿌리 포함). via: 파일 → 처음 그 파일을 부른 파일(가까운 길).
export function chainOf(roots, read = defaultRead) {
  const via = new Map(roots.map(r => [r, null])), queue = [...roots];
  while (queue.length) { const file = queue.shift(); for (const dep of staticImports(file, read)) if (!via.has(dep)) { via.set(dep, file); queue.push(dep); } }
  return via;
}
export const sizeOf = (file, read = defaultRead) => Buffer.byteLength((read(file) ?? '').replace(/\r\n/g, '\n'));
export function rootsOf(read = defaultRead) {
  const loader = read('loader-v2.js'), views = read('view-loader.js');
  const end = loader.indexOf(BOOT_END);
  if (end < 0) throw new Error('loader-v2.js에서 첫 화면 부르기 자리(requestedViewLoadStart)를 찾지 못함 — 문지기의 BOOT_END를 맞춘다');
  const boot = ['loader-v2.js', ...new Set([...loader.slice(0, end).matchAll(/import\('\.\/([^'?]+)[^']*'\)/g)].map(m => m[1]))];
  const out = {boot};
  for (const view of VIEWS) {
    const m = new RegExp(`\\b${view}:/\\*static-chain\\*/\\[([^\\]]*)\\]`).exec(views.slice(views.indexOf('const warmModules=')));
    if (!m) throw new Error(`view-loader.js warmModules에 ${view} 뿌리가 없음`);
    out[view] = [...m[1].matchAll(/'\.\/([^'?]+)[^']*'/g)].map(x => x[1]);
  }
  return out;
}
// 묶음별 {files, kb, list}. boot 말고는 '앱 바탕 + 그 화면'의 합집합(그 화면으로 시작할 때 보이기 전에 받는 것).
export function measure(read = defaultRead) {
  const roots = rootsOf(read), out = {}, boot = chainOf(roots.boot, read);
  for (const [name, list] of Object.entries(roots)) {
    const via = name === 'boot' ? boot : new Map([...boot, ...[...chainOf(list, read)].filter(([f]) => !boot.has(f))]);
    const files = [...via.keys()].sort();
    out[name] = {files: files.length, kb: Math.ceil(files.reduce((n, f) => n + sizeOf(f, read), 0) / 1024), list: files, via};
  }
  return out;
}
// 그 파일이 어느 줄로 딸려 왔는지: 뿌리 → … → 파일.
export function pathTo(via, file) { const path = []; for (let f = file; f != null; f = via.get(f)) path.unshift(f); return path.join(' → '); }
// 크기는 작은 글자 고침(주석 한 줄)마다 깨지지 않게 SLACK_KB까지 봐준다. 파일 수는 그대로.
export const SLACK_KB = 8;
export function compare(now, baseline) {
  const errors = [], reduced = [];
  for (const [name, b] of Object.entries(baseline)) {
    const n = now[name];
    if (!n) { errors.push(`${name}: 문지기가 세지 못함(뿌리가 없어짐) — 기준표에서 그 줄을 지우거나 VIEWS를 맞춘다`); continue; }
    const known = new Set(b.list || []), added = n.list.filter(f => !known.has(f));
    if (n.files > b.files) errors.push(`${name}: 첫 화면 전 JS ${n.files}개(허용 ${b.files}개). 새로 딸려 온 파일:\n` + added.map(f => `    ${f} (${Math.ceil(sizeOf(f) / 1024)}KB) ← ${pathTo(n.via, f)}`).join('\n')
      + '\n  눌러야 쓰는 것은 쓸 때 import()로 부르고, 함수 하나 때문이면 그 함수만 가벼운 파일로 옮긴다(docs/design/app-audit/06-첫화면-무게문지기.md).');
    if (n.kb > b.kb + SLACK_KB) errors.push(`${name}: 첫 화면 전 JS ${n.kb}KB(허용 ${b.kb}KB + 여유 ${SLACK_KB}KB)` + (added.length ? '' : ' — 파일 수는 그대로인데 사슬 안 파일이 커졌다. 첫 화면에 쓰지 않는 것은 다른 파일로 뺀다.'));
    if (n.files < b.files || n.kb < b.kb - SLACK_KB) reduced.push(`${name}: ${b.files}개·${b.kb}KB → ${n.files}개·${n.kb}KB`);
  }
  return {errors, reduced};
}
export const baselineOf = now => Object.fromEntries(Object.entries(now).map(([name, n]) => [name, {files: n.files, kb: n.kb, list: n.list}]));
export const checkBaseline = () => compare(measure(), JSON.parse(readFileSync(BASELINE, 'utf8')));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const now = measure();
  if (process.argv.includes('--print')) { console.log(JSON.stringify(baselineOf(now), null, 1)); process.exit(0); }
  if (process.argv.includes('--sum')) { for (const [name, n] of Object.entries(now)) console.log(`${name}\t${n.files}개\t${n.kb}KB`); process.exit(0); }
  const {errors, reduced} = compare(now, JSON.parse(readFileSync(BASELINE, 'utf8')));
  for (const r of reduced) console.log('기준표를 줄여 주세요(node tests/first-paint-budget.mjs --print > tests/first-paint-budget-baseline.json): ' + r);
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('first-paint-budget: 첫 화면 무게가 늘지 않음');
}
