import { posix } from 'node:path';

// OPS-기능갈래미리보기: 미리보기 허용 목록·표시(검색 제외·띠·설치 앱 돌려보내기)의 순수 부분. 빌드 도구(acorn) 없이 읽힌다
// (tests/security/feature-branch-preview.test.mjs). 굽기는 scripts/build-previews.mjs.

export const LIST_PATH = '.github/feature-previews.json';
export const PREVIEW_DIR = 'app/preview';
export const BRANCH_PREFIX = 'preview/';
export const MAX_PREVIEWS = 4;
export const NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
export const GUARD_FILE = 'preview-guard.js';

/** 허용 목록 글자 → 이름 배열. 모양이 틀리면 던진다(목록 전체를 쓰지 않음). */
export function parsePreviewList(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.previews)) throw new Error('previews 배열이 없습니다.');
  const extra = Object.keys(data).filter(key => key !== 'previews');
  if (extra.length) throw new Error(`모르는 칸: ${extra.join(', ')}`);
  if (data.previews.length > MAX_PREVIEWS) throw new Error(`미리보기는 ${MAX_PREVIEWS}개까지입니다.`);
  const names = [];
  for (const entry of data.previews) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('항목 모양이 틀렸습니다.');
    const keys = Object.keys(entry);
    if (keys.length !== 1 || keys[0] !== 'name') throw new Error('항목에는 name 칸 하나만 둡니다.');
    if (typeof entry.name !== 'string' || !NAME_PATTERN.test(entry.name)) throw new Error(`이름 모양이 틀렸습니다: ${String(entry.name)}`);
    if (names.includes(entry.name)) throw new Error(`같은 이름이 두 번: ${entry.name}`);
    names.push(entry.name);
  }
  return names;
}

export const branchOf = name => `${BRANCH_PREFIX}${name}`;

const escapeHtml = value => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** 설치 앱(폰·윈도우 WebView)이 미리보기를 열면 운영 앱 첫 화면으로 돌려보낸다. 이름·주소를 담지 않는다(경로에서 계산). */
export const GUARD_SOURCE = `// 미리보기 전용(scripts/build-previews.mjs가 만듦, 저장소에 없음): 설치 앱(폰·윈도우) 안에서는 미리보기를 열지 않는다.
// 운영 앱 첫 화면(…/app/)으로 바꿔 열고, 남은 문서를 글자로 묶어 뒤따르는 스크립트가 돌지 않게 한다(origin-redirect.js와 같은 방식).
(function(){
  var ua=String(navigator.userAgent||'');
  if(!/\\bKPTU(?:Windows|Android)\\//.test(ua))return;
  var path=location.pathname,at=path.indexOf('/app/preview/');
  if(at<0)return;
  try{location.replace(path.slice(0,at+5))}catch(e){return}
  document.write('<plaintext hidden>');
})();
`;

export const ribbonHtml = name => `<div data-preview-ribbon role="note" style="position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;padding:0 8px;border-radius:0 0 6px 6px;background:#9a3412;color:#fff;font:600 11px/18px system-ui,sans-serif;opacity:.92">미리보기 · ${escapeHtml(name)}</div>`;

export const relativeTo = (file, target) => { const rel = posix.relative(posix.dirname(file), target); return rel.startsWith('.') ? rel : `./${rel}`; };

/** 미리보기 HTML 한 장: <head> 맨 앞에 검색 제외·설치 앱 돌려보내기, <body> 맨 앞에 띠. head가 없으면 문서 맨 앞(doctype 뒤)에 둔다. */
export function injectPreview(html, { name, guardSrc }) {
  const head = `<meta name="robots" content="noindex,nofollow"><script src="${guardSrc}"></script>`;
  let out;
  if (/<head(?:\s[^>]*)?>/i.test(html)) out = html.replace(/<head(?:\s[^>]*)?>/i, open => `${open}${head}`);
  else if (/^\s*<!doctype[^>]*>/i.test(html)) out = html.replace(/^\s*<!doctype[^>]*>/i, doctype => `${doctype}${head}`);
  else out = `${head}${html}`;
  if (/<body(?:\s[^>]*)?>/i.test(out)) out = out.replace(/<body(?:\s[^>]*)?>/i, open => `${open}${ribbonHtml(name)}`);
  return out;
}

