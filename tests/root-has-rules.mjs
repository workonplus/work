// 앱 점검 05(이슈 #4488, docs/design/app-audit/05-화면전환-모양계산.md): html·body에서 시작하는 :has(…) 고르개를 센다.
// 이런 고르개는 '지금 어느 화면이 보이나·자판이 떴나·창이 열렸나'를 CSS가 문서 전체를 뒤져 알아내는 꼴이라,
// 화면을 옮길 때마다 모양 계산 값이 커진다. 상태는 그 상태의 주인이 html에 표시(class·data-*)로 붙이고 CSS는 표시만 본다.
// 세는 것: 쉼표로 나눈 고르개 하나하나 가운데, 첫 덩어리가 html 또는 body이고 그 덩어리에 :has( 가 붙은 것.
// 기준표(root-has-rules-baseline.json)보다 늘면 실패, 줄면 기준표를 줄인다(tests/patch-patterns.mjs와 같은 방식).
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../app/', import.meta.url));
const BASELINE = fileURLToPath(new URL('./root-has-rules-baseline.json', import.meta.url));
const SKIP_DIR = /^(vendor|legacy|node_modules|editor-lib|pdf-lib|markdown-lib)$|-\d+\.\d+(\.\d+)?$/;

// 괄호 밖 쉼표에서만 나눈다.
export function splitSelectors(text) {
  const out = []; let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map(s => s.trim()).filter(Boolean);
}
// 첫 덩어리(공백·>·+·~ 앞까지, 괄호 안은 건너뜀).
function firstCompound(sel) {
  let depth = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && /[\s>+~]/.test(c)) return sel.slice(0, i);
  }
  return sel;
}
export function rootHasSelectors(css) {
  const src = String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, ''), found = [];
  for (const m of src.matchAll(/([^{}]+)\{/g)) {
    const head = m[1].trim();
    if (!head || head.startsWith('@')) continue;
    for (const sel of splitSelectors(head)) { const first = firstCompound(sel); if (/^(html|body)(?![\w-])/.test(first) && first.includes(':has(')) found.push(sel); }
  }
  return found;
}
function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name), st = statSync(p);
    if (st.isDirectory()) { if (!SKIP_DIR.test(name)) walk(p, files); continue; }
    if (name.endsWith('.css') && !/\.min\./.test(name)) files.push(p);
  }
  return files;
}
export function scanApp(root = ROOT) {
  const counts = {};
  for (const file of walk(root)) { const n = rootHasSelectors(readFileSync(file, 'utf8')).length; if (n) counts[relative(root, file).split('\\').join('/')] = n; }
  return counts;
}
export function compare(counts, baseline) {
  const errors = [], reduced = [];
  for (const [file, n] of Object.entries(counts)) if (n > (baseline[file] || 0)) errors.push(`${file}: html·body :has 고르개 ${n}개(허용 ${baseline[file] || 0}) — 상태의 주인이 html에 표시를 붙이고 CSS는 그 표시만 본다(docs/design/app-audit/05-화면전환-모양계산.md)`);
  for (const [file, n] of Object.entries(baseline)) if (n > (counts[file] || 0)) reduced.push(`${file}: ${n} → ${counts[file] || 0}`);
  return {errors, reduced};
}
export const checkBaseline = () => compare(scanApp(), JSON.parse(readFileSync(BASELINE, 'utf8')));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--print')) { console.log(JSON.stringify(scanApp(), null, 1)); process.exit(0); }
  if (process.argv.includes('--list')) { for (const file of walk(ROOT)) for (const s of rootHasSelectors(readFileSync(file, 'utf8'))) console.log(relative(ROOT, file) + '\t' + s); process.exit(0); }
  const {errors, reduced} = checkBaseline();
  for (const r of reduced) console.log('기준표를 줄여 주세요: ' + r);
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('root-has-rules: html·body :has 고르개가 늘지 않음');
}

// ---- 요소 하나가 바뀔 때 다시 셈하는 범위(CC149, 화면 안 누름 반응) ----
// 브라우저는 :has(…)가 걸린 요소가 조금만 바뀌어도 ':has 뒤에 오는 끝 덩어리'에 맞을 수 있는 모든 자손의 모양을 다시 센다. 끝이 *·흔한 태그·[type]이면
// 온 문서(여러 화면을 다녀온 앱은 요소 1만 4천 개)가 걸려, 메뉴 하나 여는 데 폰에서 0.5초를 썼다. 끝 덩어리는 반드시 id·클래스·드문 속성으로 좁힌다.
const COMMON = /^(\*|div|span|button|label|input|select|textarea|p|a|b|i|small|strong|ul|ol|li|svg|path|section|article|h[1-6]|\[type\b.*|\[hidden\b.*|\[class\b.*|\[style\b.*)$/;
const compounds = sel => { const out = []; let depth = 0, cur = ''; for (const c of sel) { if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--; if (!depth && /[\s>+~]/.test(c)) { if (cur) out.push(cur); cur = ''; } else cur += c; } if (cur) out.push(cur); return out; };
// 괄호째 덜어 내기: 이름들(:has·:not …)의 괄호 묶음을 통째로 뺀다.
function without(text, names) {
  let out = '';
  for (let i = 0; i < text.length;) {
    const m = new RegExp(`^:(${names})\\(`).exec(text.slice(i));
    if (!m) { out += text[i++]; continue; }
    let depth = 0; do { if (text[i] === '(') depth++; else if (text[i] === ')') depth--; i++; } while (depth && i < text.length || text[i - 1] !== ')');
  }
  return out;
}
const inner = text => { const at = /:(is|where)\(/.exec(text); if (!at) return null; let depth = 0, i = at.index + at[0].length - 1; const from = i + 1; do { if (text[i] === '(') depth++; else if (text[i] === ')') depth--; i++; } while (depth); return text.slice(from, i - 1); };
// 끝 덩어리가 무엇으로 좁혀지는가: id > 클래스 > 속성 > 태그 > *.
function narrowest(compound) {
  const bare = without(compound, 'has|not').replace(/::[\w-]+(\([^)]*\))?/g, ''), own = without(bare, 'is|where').replace(/:[\w-]+(\([^)]*\))?/g, '');
  const hit = /#[\w-]+/.exec(own) || /\.[\w-]+/.exec(own); if (hit) return [hit[0]];
  const list = own.trim() ? null : inner(bare); if (list && !/^:not\(/.test(list)) return splitSelectors(list).flatMap(one => narrowest(compounds(one).at(-1) || '*'));
  return [(/\[[^\]]+\]/.exec(own) || /^[a-z][\w-]*/i.exec(own) || ['*'])[0]];
}
export function broadHasSelectors(css) {
  const src = String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, ''), found = [];
  for (const m of src.matchAll(/([^{}]+)\{/g)) {
    const head = m[1].trim(); if (!head || head.startsWith('@') || !head.includes(':has(')) continue;
    for (const sel of splitSelectors(head)) {
      const parts = compounds(sel), at = parts.findIndex(c => c.includes(':has('));
      if (at < 0 || at === parts.length - 1) continue; // 자기 모양만 바꾸는 :has는 자손을 다시 세지 않는다
      if (narrowest(parts.at(-1)).some(x => COMMON.test(x))) found.push(sel);
    }
  }
  return found;
}
// html·body에서 시작하는 :has는 문서가 바뀔 때마다 온 문서를 뒤진다. 셋 중 하나로 그 물음을 피한다:
// ① html의 화면 이름표로 그 화면일 때만 묻기 ② 바로 아래 자식만 보기(:has(> …)) ③ 끝 요소가 보일 때만 맞는 고르개.
export const rootHasGuarded = sel => /^html:where\(\[data-kptu-view=/.test(sel) || /^(html|body):has\(\s*>/.test(sel) || /:where\(:not\((\.hidden,\[hidden\]|\[hidden\])\)\)$/.test(sel);
export const appCss = (root = ROOT) => walk(root).map(file => [relative(root, file).split('\\').join('/'), readFileSync(file, 'utf8')]);
