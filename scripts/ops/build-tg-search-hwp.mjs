// 앱 스크립트에서 쓰는 한글 문서 글자 읽기(docs/ops/tg-search-hwp.gs)를 서버와 같은 원본(supabase/functions/_shared/hwp-text.mjs)에서 만든다.
// 손으로 고치지 않는다: 원본을 고친 뒤 node scripts/ops/build-tg-search-hwp.mjs. tests/security/tg-search-gas.test.mjs가 어긋남을 본다.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export function build() {
  let src = readFileSync(new URL('../../supabase/functions/_shared/hwp-text.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const cut = (from, to) => { const a = src.indexOf(from), b = to ? src.indexOf(to, a) : src.length; if (a < 0 || b < 0) throw new Error(`hwp-text.mjs 모양이 바뀜: ${from}`); src = src.slice(0, a) + src.slice(b); };
  cut('// --- 흘려서 풀기(HWPX zip 항목', '// --- HWP 레코드');       // 앱 스크립트에는 DecompressionStream이 없다. HWPX의 압축은 Utilities.unzip이 푼다
  cut('/** zip 목차에서 Contents/sectionN.xml 항목들. */', '');
  src = src.replace(/^export /gm, '').replace('async function hwpSection', 'function hwpSection').replace('async function hwpRead', 'function hwpRead').replace('await hwpSection', 'hwpSection');
  if (/\b(async|await|import|export)\b/.test(src.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ''))) throw new Error('앱 스크립트에서 쓸 수 없는 문법이 남음');
  return `// 만든 파일 — 손으로 고치지 않는다(scripts/ops/build-tg-search-hwp.mjs). tg-search.gs와 같은 프로젝트에 둔다. 외부 라이브러리·네트워크 없음.
var tgSearchHwp = (function () {
// 앱 스크립트에는 TextDecoder가 없어 여기서 쓰는 두 가지만 둔다.
function TextDecoder(kind) { this.wide = kind === 'utf-16le'; }
TextDecoder.prototype.decode = function (b) { let out = ''; for (let i = 0; i < b.length; i += this.wide ? 2 : 1) out += String.fromCharCode(this.wide ? b[i] | (b[i + 1] << 8) : b[i]); return out; };
${src.trim()}
return {
  /** 한글 문서 바이트 → 앞부분 글자. 본문을 못 읽으면 미리보기 글자, 그것도 없으면 ''. */
  read(bytes, max) { try { const r = hwpRead(bytes, {maxChars: max}); if (r.text.trim()) return r.text; } catch (e) { /* 아래 미리보기로 */ } return hwpPreview(bytes); },
  /** HWPX 한 구역의 XML → 글자. */
  xml(text) { return text.split('</hp:p>').map(hwpxParaText).filter(l => l.trim()).join('\\n'); },
};
})();
`;
}
const out = new URL('../../docs/ops/tg-search-hwp.gs', import.meta.url);
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) writeFileSync(out, build());
