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
