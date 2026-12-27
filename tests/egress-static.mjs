// 나가는 데이터 정적 문지기(요청 #4954, docs/design/egress-budget.md): 서버에서 통째로 받는 읽기가 새로 늘지 않게 센다.
//  star = `select=*`가 든 줄 수, body = 여러 줄 읽기인데 큰 글 칸(raw_text·doc·extracted_text·transcript_text)을 고르는 줄 수. 파일별로 기준선과 견준다.
//  한 건 읽기(주소에 id=eq.)는 body에서 뺀다. 주석 줄은 세지 않는다. 글자만 보는 검사라 주소를 변수로 나눠 만든 읽기는 못 볼 수 있다(그 몫은 바이트 예산 시험이 본다).
import {readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const SKIP = /^(vendor|legacy|node_modules|release-notes|editor-lib|pdf-lib|markdown-lib)$|-\d+\.\d+(\.\d+)?$/; // 외부 라이브러리·운영에서 안 쓰는 폴더(patch-patterns.mjs와 같은 범위)
const BIG = /(^|[,(])(raw_text|doc|extracted_text|transcript_text)(?=$|[,)])/;
const comment = line => /^\s*(\/\/|\*|\/\*)/.test(line);
export function countText(text) {
  let star = 0, body = 0;
  for (const line of text.split('\n')) {
    if (comment(line)) continue;
    if (/select=\*/.test(line)) star++;
    if ([...line.matchAll(/select=([^&'"`\s]+)/g)].some(m => BIG.test(m[1])) && !/[?&]id=eq\./.test(line)) body++;
  }
  return {star, body};
}
export function scanApp(root = fileURLToPath(new URL('../app/', import.meta.url))) {
  const out = {};
  const walk = (dir, prefix) => { for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { if (!SKIP.test(name)) walk(full, `${prefix}${name}/`); continue; }
    if (!/\.m?js$/.test(name) || /\.min\.m?js$/.test(name)) continue;
    const got = countText(readFileSync(full, 'utf8'));
    if (got.star || got.body) out[`${prefix}${name}`] = got;
  } };
  walk(root, 'app/');
  return out;
}
export function compareCounts(now, base) {
  const grown = [], reduced = [];
  for (const file of new Set([...Object.keys(now), ...Object.keys(base)])) for (const key of ['star', 'body']) {
    const a = now[file]?.[key] || 0, b = base[file]?.[key] || 0;
    if (a > b) grown.push(`${file} ${key}: ${b} → ${a}`); else if (a < b) reduced.push(`${file} ${key}: ${b} → ${a}`);
  }
  return {grown, reduced};
}
// 기준선 다시 쓰기(줄었을 때만): node tests/egress-static.mjs --write
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--write'))
  writeFileSync(new URL('./fixtures/egress-static-baseline.json', import.meta.url), JSON.stringify(scanApp(), null, 1) + '\n');
