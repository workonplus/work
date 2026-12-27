// 흔들림 꼴 정적 검사(이슈 #3383, docs/design/flaky-tests/01): 흔들리는 화면 시험이 되풀이해 쓰던 모양이 새로 들어오는 것을 막는다.
// 틀은 tests/patch-patterns.mjs와 같다: 지금 있는 것은 파일별 개수 기준표(flaky-patterns-baseline.json)로 두고, 늘면 실패·줄면 기준표를 줄인다.
// 한 줄 끄기 주석은 두지 않는다. 범위: tests/app-e2e/*.spec.mjs 와 tests/app-e2e/helpers/**.
// 쓰는 법: node tests/flaky-patterns.mjs            기준표와 견주기
//          node tests/flaky-patterns.mjs --print    지금 수를 기준표 모양으로 찍기(줄인 뒤: --print > tests/flaky-patterns-baseline.json)
//          node tests/flaky-patterns.mjs --print-all  넓은 규칙까지 꼴별 합계 · --lines <꼴> 그 꼴의 자리(파일:줄)
import {readFileSync, readdirSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('./app-e2e/', import.meta.url));
const BASELINE = fileURLToPath(new URL('./flaky-patterns-baseline.json', import.meta.url));

// 막는 꼴 → 실패 때 알려 줄 말
export const ADVICE = {
  actInRetry: '되풀이(toPass) 안에서 누르지 않는다. 반쯤 된 뒤 같은 동작을 되풀이하면 상태가 꼬인다. 앱이 닫거나 무시하는 것이면 앱을 고친다',
  serverPollThenAct: '가짜 서버가 받은 것이 아니라 화면이 끝난 것(줄 사라짐·글자 바뀜)을 기다린 뒤 누른다',
  serverAfterAct: '누른 직후 서버 기록을 한 번만 읽지 않는다. expect.poll로 기다린다',
  realTime: '실제로 걸린 시간을 재지 않는다. 답을 붙잡았다 정한 순서로 놓는다',
  toastOnce: '#toast는 다음 알림이 덮는다. 뜬 알림을 모아 두고 그 안에서 찾는다',
  nowBranch: '그려지기 전의 count()·isVisible()로 길을 가르지 않는다. 그려진 것을 기다린 뒤 가른다',
  boxDeref: '다시 그리는 순간 boundingBox()는 null이다. helpers/laid-out.mjs의 laidOutBox로 잰다',
  pollDeref: 'poll 안에서 null을 역참조하면 다시 해 보지 않고 바로 실패한다. null이면 다시 재게 한다',
  fixedWait: '시간을 기다리지 않는다. 바뀔 상태를 기다린다',
  networkIdle: '뒤에서 도는 읽기가 있으면 끝나지 않는다. 화면에 나올 것을 기다린다',
  longTimeout: '원인 대신 대기를 늘리지 않는다(AGENTS.md 9절)',
};
export const KINDS = Object.keys(ADVICE);

// 주석은 빈칸으로(줄 번호 유지). code는 글자열·정규식 속까지 빈칸으로 바꾼 것(괄호 짝 맞추기용).
// '**/rest/**' 같은 주소 글자열이 주석 시작·끝으로 읽히지 않게 글자 단위로 읽는다.
export function readSource(text) {
  const s = String(text ?? ''), n = s.length, src = s.split(''), code = s.split('');
  const blank = (arr, a, b) => { for (let k = a; k < b; k++) if (arr[k] !== '\n') arr[k] = ' '; };
  const braces = []; // 템플릿 ${ } 안이면 'tpl'
  let i = 0, last = '', word = '';
  const template = from => { // from: 글자 시작. 템플릿 글 끝(`) 또는 ${ 뒤 자리를 돌려준다
    let k = from;
    while (k < n) {
      if (s[k] === '\\') { k += 2; continue; }
      if (s[k] === '`') { blank(code, from, k); last = '`'; word = ''; return k + 1; }
      if (s[k] === '$' && s[k + 1] === '{') { blank(code, from, k); braces.push('tpl'); last = '{'; word = ''; return k + 2; }
      k++;
    }
    blank(code, from, n); return n;
  };
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && d === '/') { let k = s.indexOf('\n', i); if (k < 0) k = n; blank(src, i, k); blank(code, i, k); i = k; continue; }
    if (c === '/' && d === '*') { let k = s.indexOf('*/', i + 2); k = k < 0 ? n : k + 2; blank(src, i, k); blank(code, i, k); i = k; continue; }
    if (c === "'" || c === '"') {
      let k = i + 1; while (k < n && s[k] !== c && s[k] !== '\n') k += s[k] === '\\' ? 2 : 1;
      blank(code, i + 1, Math.min(k, n)); i = k + 1; last = c; word = ''; continue;
    }
    if (c === '`') { i = template(i + 1); continue; }
    if (c === '/' && (!last || /[(,=:[!&|?{};+\-*%<>~^]/.test(last) || /^(return|typeof|case|in|of|await|void|yield|delete)$/.test(word))) {
      let k = i + 1, set = false;
      while (k < n && s[k] !== '\n' && (set || s[k] !== '/')) { if (s[k] === '\\') k++; else if (s[k] === '[') set = true; else if (s[k] === ']') set = false; k++; }
      blank(code, i + 1, Math.min(k, n)); i = k + 1; last = '/x'; word = ''; continue;
    }
    if (c === '{') braces.push('{');
    if (c === '}' && braces.pop() === 'tpl') { i = template(i + 1); continue; }
    if (/[\w$]/.test(c)) { const m = /^[\w$]+/.exec(s.slice(i, i + 200))[0]; word = m; last = 'w'; i += m.length; continue; }
    last = c; word = ''; i++;
  }
  return {src: src.join(''), code: code.join('')};
}
const closeOf = (code, open) => { let depth = 0; for (let k = open; k < code.length; k++) { if ('([{'.includes(code[k])) depth++; else if (')]}'.includes(code[k]) && --depth === 0) return k; } return -1; };

const SERVER = '(?:s|f|st|srv|server|state|fake|mock|db|store|calls|requests|reqs|writes|patches|posts|puts|deletes|uploads|saved|sent|log|logs|hits|asked|rows)';
const SERVER_EXPECT = String.raw`(?<![\w.])expect\(\s*(?:\[\s*)?${SERVER}\b(?:\.[\w$]+|\[[^\]]*\]|\((?:[^()]|\([^()]*\))*\))*\s*(?:,[^)]*)?\)\s*\.\s*(?:not\s*\.\s*)?to[A-Z]\w+\(`;
const ACT = /\.(click|tap|dblclick|press|type|fill|check|dispatchEvent|hover)\(|\b(swipe|hold|holdTouch|touchTap|tapAt|drag\w*|both)\(/;
const ACT_STATEMENT = /^await\s+(?!expect\b)[^;]*\.(click|tap|dblclick|press|type|fill|check|uncheck|selectOption|dispatchEvent|dragTo|setInputFiles)\(|^await\s+(?:page\.)?(?:keyboard|mouse|touchscreen)\.|^await\s+(?:tap|touchTap|swipe|hold\w*|drag\w*|keys|press\w*)\(/;
const each = (src, re) => [...src.matchAll(re)].map(m => m.index);

const RULES = {
  actInRetry: ({src, code}) => each(code, /(?<![\w.])expect\s*\(/g).filter(at => {
    const end = closeOf(code, code.indexOf('(', at));
    return end > 0 && /^\s*\.\s*toPass\s*\(/.test(code.slice(end + 1, end + 40)) && ACT.test(src.slice(at, end));
  }),
  serverPollThenAct: ({src}) => each(src, new RegExp(String.raw`await\s+expect\.poll\(\s*(?:async\s*)?\(\s*\)\s*=>\s*${SERVER}\b[^;]*?\)\s*\.\s*(?:not\s*\.\s*)?to[A-Z]\w+\([^;]*?\)\s*;\s*await\s+(?!expect\b)[^;]*?\.(?:click|tap|dblclick|press|fill|check|dispatchEvent)\(`, 'g')),
  serverAfterAct: ({src}) => each(src, new RegExp(SERVER_EXPECT, 'g')).filter(at => {
    const prev = src.slice(Math.max(0, at - 400), at).split(/;|\n/).map(x => x.trim()).filter(Boolean).at(-1) || '';
    return ACT_STATEMENT.test(prev);
  }),
  realTime: ({src}) => each(src, /expect\(\s*(?:Date\.now\(\)|performance\.now\(\)|\w*(?:[Ee]lapsed|[Ss]ecs|[Dd]uration|[Tt]ook|[Gg]ap|Ms)\w*)\s*(?:-[^)]*)?\)\s*\.\s*toBe(?:Less|Greater)Than/g),
  toastOnce: ({src}) => each(src, /expect\(\s*(?:page|p|tp|mp)\.locator\(\s*['"`]#toast['"`]\s*\)\s*\)\s*\.\s*(?:toContainText|toHaveText)\(/g),
  nowBranch: ({src}) => each(src, /\bif\s*\(\s*!?\s*\(?\s*await\s+[^;{}]*?\.(?:count|isVisible|isHidden|isEnabled|isChecked)\(\)/g),
  boxDeref: ({src}) => each(src, /\(\s*await\s+[^;{}]*?\.boundingBox\(\)\s*\)\s*\.\s*(?:x|y|width|height)\b/g),
  pollDeref: ({src}) => each(src, /expect\.poll\(\s*async\s*\(\s*\)\s*=>[^;]{0,200}?\(\s*await\s+[^;()]*?\.boundingBox\(\)\s*\)\s*\./g),
  fixedWait: ({code}) => each(code, /\.waitForTimeout\(/g),
  networkIdle: ({src}) => each(src, /['"`]networkidle['"`]/g),
  longTimeout: ({code}) => each(code, /\btest\.(?:setTimeout|slow)\(|\btimeout\s*:\s*(?:1[5-9]|[2-9]\d|\d{3,})_?\d{3}\b/g),
};
// 넓은 규칙: 막지 않고 --print-all로만 센다(04에서 줄여 갈 목록).
const WIDE = {
  serverOnce: ({src}) => each(src, new RegExp(SERVER_EXPECT, 'g')),
  rawBox: ({code}) => each(code, /\.boundingBox\(\)/g),
  boxVarDeref: ({src}) => [...src.matchAll(/\b(?:const|let)\s+(?:\{[^}]*\}|(\w+))\s*=\s*await\s+[^;\n]*?\.boundingBox\(\)/g)].filter(m => {
    if (!m[1]) return true; // 구조 분해는 null이면 바로 던진다
    const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 600), use = rest.search(new RegExp(`\\b${m[1]}\\.(?:x|y|width|height)\\b`));
    return use >= 0 && !new RegExp(`expect\\(\\s*${m[1]}\\s*\\)\\s*\\.\\s*(?:not\\.toBeNull|toBeTruthy|toBeDefined)|if\\s*\\(\\s*!\\s*${m[1]}\\b|${m[1]}\\s*\\?\\.|${m[1]}\\s*&&`).test(rest.slice(0, use));
  }).map(m => m.index),
};
const BOX_KINDS = new Set(['boxDeref', 'pollDeref', 'rawBox', 'boxVarDeref']);

// 꼴 → 줄 번호 목록. laid-out.mjs는 재기 도움 함수 자신이라 재기 규칙에서 뺀다.
export function findPatterns(name, text, rules = RULES) {
  const read = readSource(text), out = {};
  for (const [kind, rule] of Object.entries(rules)) {
    const hits = BOX_KINDS.has(kind) && /(^|\/)laid-out\.mjs$/.test(name) ? [] : rule(read);
    out[kind] = hits.map(at => read.src.slice(0, at).split('\n').length);
  }
  return out;
}
export const countPatterns = (name, text) => Object.fromEntries(Object.entries(findPatterns(name, text)).map(([k, v]) => [k, v.length]));

function targets(root) {
  return readdirSync(root, {recursive: true}).map(p => String(p).split('\\').join('/')).filter(p => /^[^/]+\.spec\.mjs$/.test(p) || /^helpers\/.*\.mjs$/.test(p)).sort();
}
export function scanTests(root = ROOT, rules = RULES) {
  const out = {};
  for (const file of targets(root)) {
    const hits = findPatterns(relative(root, join(root, file)).split('\\').join('/'), readFileSync(join(root, file), 'utf8'), rules);
    const some = Object.entries(hits).filter(([, v]) => v.length);
    if (some.length) out[file] = Object.fromEntries(some);
  }
  return out;
}
const toCounts = found => Object.fromEntries(Object.entries(found).map(([f, k]) => [f, Object.fromEntries(Object.entries(k).map(([n, v]) => [n, v.length]))]));

// 기준표보다 늘면 오류(기준표에 없는 새 파일은 0부터), 줄면 '기준표를 줄여 주세요' 알림.
export function comparePatterns(counts, baseline, where = {}) {
  const errors = [], reduced = [];
  for (const [file, c] of Object.entries(counts)) for (const k of KINDS) {
    const allowed = baseline[file]?.[k] || 0;
    if ((c[k] || 0) > allowed) errors.push(`${file}: ${k} ${c[k]}곳(허용 ${allowed}${where[file]?.[k] ? `, 줄 ${where[file][k].join('·')}` : ''}) — ${ADVICE[k]}`);
  }
  for (const [file, b] of Object.entries(baseline)) for (const k of KINDS) {
    const now = counts[file]?.[k] || 0;
    if ((b[k] || 0) > now) reduced.push(`${file}: ${k} ${b[k]} → ${now}`);
  }
  return {errors, reduced};
}
export function checkBaseline() {
  const found = scanTests();
  return comparePatterns(toCounts(found), JSON.parse(readFileSync(BASELINE, 'utf8')), found);
}
// 파일 하나가 한 줄 — 여러 PR이 함께 줄여도 덜 부딪친다.
const printBaseline = counts => '{\n' + Object.entries(counts).map(([f, k]) => `${JSON.stringify(f)}: ${JSON.stringify(k)}`).join(',\n') + '\n}';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = process.argv[2], all = {...RULES, ...WIDE};
  if (arg === '--print') console.log(printBaseline(toCounts(scanTests())));
  else if (arg === '--print-all') {
    const found = Object.values(scanTests(ROOT, all));
    for (const k of Object.keys(all)) console.log(`${k.padEnd(18)}${String(found.reduce((n, f) => n + (f[k]?.length || 0), 0)).padStart(6)}곳 / ${found.filter(f => f[k]).length}파일${KINDS.includes(k) ? '' : ' (막지 않음)'}`);
  } else if (arg === '--lines') {
    for (const [f, k] of Object.entries(scanTests(ROOT, all))) for (const line of k[process.argv[3]] || []) console.log(`${f}:${line}`);
  } else {
    const {errors, reduced} = checkBaseline();
    for (const r of reduced) console.log('기준표를 줄여 주세요: ' + r);
    if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
    console.log('flaky-patterns: 새 흔들림 꼴 없음');
  }
}
