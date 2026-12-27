// 앱 점검 08-다: 들머리(HTML 문서·서비스 워커)에서 닿지 않는 앱 JS가 늘지 않게 막는 정적 검사.
// 부르는 관계는 scripts/ci/e2e-select.mjs의 buildImporters(가져오기·import()·글자 경로·HTML·CSS @import)를 같이 쓴다 —
// 주석에 적힌 경로도 '부름'으로 치는 넉넉한 셈이라, 여기서 안 닿는 파일은 정말로 부르는 곳이 없다.
// 지금 안 닿는 파일은 기준표(unreached-app-files-baseline.json)에 까닭과 함께 적는다. 새로 생기면 실패, 닿게 되거나 지우면 기준표에서도 뺀다(줄이기만).
// 범위: app/ 아래 .js·.mjs. 외부 라이브러리 폴더(판 번호 폴더·vendor·*-lib)와 시험 전용 폴더는 뺀다.
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildImporters} from '../scripts/ci/e2e-select.mjs';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const BASELINE = fileURLToPath(new URL('./unreached-app-files-baseline.json', import.meta.url));
const SKIP_DIR = /^(vendor|node_modules|editor-lib|pdf-lib|markdown-lib)$|-\d+\.\d+(\.\d+)?$/;
const TEXT = /\.(m?js|css|html)$/i;

export function readAppFiles(root = REPO) {
  const files = new Map();
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { if (!SKIP_DIR.test(name)) walk(path); continue; }
      if (TEXT.test(name)) files.set(relative(root, path).split('\\').join('/'), readFileSync(path, 'utf8'));
    }
  };
  // blog/·share/는 앱 파일을 빌려 쓰는 다른 들머리라 함께 읽는다(안 닿는 목록에는 app/ 것만 낸다).
  for (const top of ['app', 'blog', 'share']) walk(join(root, top));
  return files;
}

// 들머리: 앱·블로그·공유 화면의 HTML 문서 전부와 서비스 워커.
export const isRoot = file => /\.html$/i.test(file) || file === 'app/sw.js';

export function unreachedFiles(files) {
  const importers = buildImporters(files);
  const calls = new Map();
  for (const [target, froms] of importers) for (const from of froms) {
    if (!calls.has(from)) calls.set(from, new Set());
    calls.get(from).add(target);
  }
  const seen = new Set([...files.keys()].filter(isRoot));
  const stack = [...seen];
  while (stack.length) for (const next of calls.get(stack.pop()) || []) if (!seen.has(next)) { seen.add(next); stack.push(next); }
  return [...files.keys()].filter(f => f.startsWith('app/') && /\.m?js$/i.test(f) && !seen.has(f)).sort();
}

export const readBaseline = () => JSON.parse(readFileSync(BASELINE, 'utf8'));

// 돌려주는 것: {added: 기준표에 없는데 안 닿는 파일, gone: 기준표에 있는데 이제 닿거나 없어진 파일}
export function compare(unreached, baseline) {
  const allowed = new Set(Object.keys(baseline.files || {}));
  const now = new Set(unreached);
  return {added: unreached.filter(f => !allowed.has(f)), gone: [...allowed].filter(f => !now.has(f)).sort()};
}

// ---- 앱 점검 08-다 ②: 어디서도 쓰지 않는 내보내기(파일별 개수) ----
// 저장소에 파서가 없으므로 이름은 정규식으로 뽑고 쓰임은 넉넉하게 친다: 그 이름이 낱말로 다른 앱 파일·HTML·시험·scripts·서버 함수·폰 앱·PC 도우미
// 어디에든 나오거나, 자기 파일 안에서 선언 말고 한 번 더 나오면 쓰는 것이다(주석은 뺀다). 시험만 쓰는 내보내기는 쓰는 것으로 본다(시험용 내보내기).
// 개수가 기준표(exports)보다 늘면 실패, 줄면 기준표도 줄인다. 외부 라이브러리·자료 폴더는 뺀다.
const EXPORT_SKIP = /^app\/(hwp-lab|arsenal|release-notes)\//;
const OTHER_DIRS = ['tests', 'scripts', 'cloudflare', 'supabase/functions', 'android-app', 'basket-pc'];
const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const words = text => { const count = new Map(); for (const m of text.matchAll(/[A-Za-z_$][\w$]*/g)) count.set(m[0], (count.get(m[0]) || 0) + 1); return count; };

export function exportNames(text) {
  const names = new Set();
  for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of text.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/).pop(); if (name) names.add(name); }
  return names;
}

export function readOtherTexts(root = REPO) {
  const out = [];
  const walk = dir => {
    let list; try { list = readdirSync(dir); } catch { return; }
    for (const name of list) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { if (name !== 'node_modules' && !name.endsWith('-snapshots')) walk(path); continue; }
      if (/\.(m?js|ts|html|kt|cs)$/.test(name)) out.push(readFileSync(path, 'utf8'));
    }
  };
  for (const dir of OTHER_DIRS) walk(join(root, dir));
  return out;
}

// files: Map<경로, 내용>(앱·블로그·공유), others: 그 밖 글 목록. 돌려주는 것: {파일: [안 쓰는 내보내기 이름…]}
export function unusedExports(files, others = []) {
  const counts = new Map(), outside = new Set();
  for (const [file, text] of files) {
    if (/\.m?js$/i.test(file)) counts.set(file, words(stripComments(text)));
    else if (/\.html$/i.test(file)) for (const w of words(text).keys()) outside.add(w);
  }
  for (const text of others) for (const w of words(text).keys()) outside.add(w);
  const usedBy = new Map(); // 낱말 → 그 낱말이 나오는 앱 JS 파일 수
  for (const count of counts.values()) for (const w of count.keys()) usedBy.set(w, (usedBy.get(w) || 0) + 1);
  const out = {};
  for (const [file, text] of files) {
    if (!file.startsWith('app/') || !/\.m?js$/i.test(file) || EXPORT_SKIP.test(file)) continue;
    const own = counts.get(file), unused = [];
    for (const name of exportNames(stripComments(text))) {
      if (outside.has(name) || (usedBy.get(name) || 0) > 1 || (own.get(name) || 0) > 1) continue;
      unused.push(name);
    }
    if (unused.length) out[file] = unused.sort();
  }
  return out;
}

// 돌려주는 것: {grew: 기준표보다 는 파일 줄, shrank: 기준표보다 준(또는 없어진) 파일 줄}
export function compareExports(unused, baseline) {
  const base = baseline.exports || {}, grew = [], shrank = [];
  for (const [file, names] of Object.entries(unused)) if (names.length > (base[file] || 0)) grew.push(`${file}: ${names.length}개(기준 ${base[file] || 0}) — ${names.join(', ')}`);
  for (const [file, n] of Object.entries(base)) if ((unused[file]?.length || 0) < n) shrank.push(`${file}: ${unused[file]?.length || 0}개(기준 ${n})`);
  return {grew, shrank};
}
