import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname, posix } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildPages, readTree, manifestPath } from './build-pages.mjs';
import { FACE_IDS } from './brand-face.mjs';

// OPS-기능갈래미리보기(docs/command-center-ops.md '기능 갈래·미리보기' 절):
// 눈으로 보며 여러 번 다듬는 큰 기능은 기능 갈래(가지 이름 preview/<이름>)에서 만들고, 그 갈래의 앱(app/)을
// 운영과 같은 주소 아래 app/preview/<이름>/에 함께 굽는다. 같은 주소(origin)라 로그인 돌아올 주소·Edge 허용 출처를
// 넓히지 않는다. 굽는 갈래는 main의 허용 목록(.github/feature-previews.json, CC만 고침)에 적힌 이름뿐이다.
// 빌드는 main의 이 스크립트·build-pages.mjs로 한다(갈래가 빌드 스크립트를 바꿔도 쓰지 않는다). 갈래에서 가져오는 것은 app/ 파일 내용뿐이다.
// 미리보기 화면에는 검색 제외(noindex)·맨 위 '미리보기 · <이름>' 띠·설치 앱 돌려보내기(preview-guard.js)를 넣는다.
// 미리보기 하나가 실패해도 운영 배포는 막지 않는다(그 미리보기만 빠지고 이유를 남긴다).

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

const relativeTo = (file, target) => { const rel = posix.relative(posix.dirname(file), target); return rel.startsWith('.') ? rel : `./${rel}`; };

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

/**
 * 갈래 app/ 트리(키 'app/…') → 배포물에 더할 파일 { 'app/preview/<이름>/…': 내용 }.
 * main과 같은 빌드(buildPages)로 ?v=를 붙이고, 자산 목록(asset-manifest)은 빼고(운영 Worker는 main 목록만 본다), 경로를 옮긴 뒤 HTML에 표시를 넣는다.
 */
export function buildPreview(tree, name, { face } = {}) {
  if (!NAME_PATTERN.test(name)) throw new Error(`이름 모양이 틀렸습니다: ${name}`);
  const input = {};
  for (const [file, value] of Object.entries(tree)) {
    // app/ 밖과 갈래 안의 미리보기 폴더(겹쳐 굽기)는 쓰지 않는다.
    if (!file.startsWith('app/') || file.startsWith(`${PREVIEW_DIR}/`)) continue;
    input[file] = value;
  }
  if (typeof input['app/index.html'] !== 'string') throw new Error('app/index.html이 없습니다.');
  const built = buildPages(input, { face });
  delete built[manifestPath];
  const base = `${PREVIEW_DIR}/${name}/`;
  const guardPath = `${base}${GUARD_FILE}`;
  const out = {};
  for (const [file, value] of Object.entries(built)) {
    const target = `${base}${file.slice('app/'.length)}`;
    if (target === guardPath) continue;
    out[target] = /\.html$/i.test(file) && typeof value === 'string'
      ? injectPreview(value, { name, guardSrc: relativeTo(target, guardPath) })
      : value;
  }
  out[guardPath] = GUARD_SOURCE;
  return out;
}

const git = (cwd, args, options = {}) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], ...options });

/** 원격 갈래의 최신 커밋에서 app/만 임시 폴더로 꺼내 읽는다. 링크(symlink)는 readTree가 읽지 않는다. */
export function readBranchApp(repoDir, name) {
  const branch = branchOf(name);
  const ref = `refs/remotes/preview-build/${name}`;
  git(repoDir, ['fetch', '--no-tags', '--depth=1', 'origin', `+refs/heads/${branch}:${ref}`]);
  const sha = git(repoDir, ['rev-parse', '--verify', `${ref}^{commit}`]).toString().trim();
  const work = mkdtempSync(join(tmpdir(), 'preview-'));
  try {
    const tar = join(work, 'app.tar');
    writeFileSync(tar, git(repoDir, ['archive', '--format=tar', sha, '--', 'app'], { maxBuffer: 1024 * 1024 * 1024 }));
    const tree = join(work, 'tree');
    mkdirSync(tree);
    execFileSync('tar', ['-xf', tar, '-C', tree, '--no-same-owner', '--no-same-permissions'], { stdio: ['ignore', 'pipe', 'pipe'] });
    return { sha, tree: readTree(tree) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** 배포물 폴더(outputDir)에 허용 목록의 미리보기를 더한다. 실패는 미리보기마다 건너뛰고 결과 줄을 돌려준다. */
export function addPreviews({ repoDir, listText, outputDir, face, readBranch = readBranchApp }) {
  const lines = [];
  let names;
  try { names = parsePreviewList(listText); }
  catch (error) { return [`허용 목록을 읽지 못해 미리보기를 굽지 않음: ${error.message}`]; }
  if (!names.length) return ['허용 목록이 비어 있음: 미리보기 없음'];
  if (existsSync(join(outputDir, PREVIEW_DIR))) return [`배포물에 이미 ${PREVIEW_DIR}/가 있어 미리보기를 굽지 않음`];
  for (const name of names) {
    try {
      const { sha, tree } = readBranch(repoDir, name);
      const files = buildPreview(tree, name, { face });
      for (const [file, value] of Object.entries(files)) {
        const target = join(outputDir, file);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, value);
      }
      lines.push(`미리보기 ${name}: ${branchOf(name)} ${sha.slice(0, 12)} → ${PREVIEW_DIR}/${name}/ (파일 ${Object.keys(files).length}개)`);
    } catch (error) {
      rmSync(join(outputDir, PREVIEW_DIR, name), { recursive: true, force: true });
      lines.push(`미리보기 ${name}: 건너뜀(${String(error.message).split('\n')[0]})`);
    }
  }
  return lines;
}

function main() {
  const args = process.argv.slice(2);
  const faceArgs = args.filter(arg => arg.startsWith('--face='));
  const [listFile, outputDir, ...rest] = args.filter(arg => !arg.startsWith('--face='));
  const face = faceArgs.length ? faceArgs.at(-1).slice('--face='.length) : undefined;
  if (!listFile || !outputDir || rest.length || faceArgs.length > 1 || (face !== undefined && !FACE_IDS.includes(face))) {
    throw new Error(`사용법: node scripts/build-previews.mjs <허용 목록> <배포물 폴더> [--face=${FACE_IDS.join('|')}]`);
  }
  const listText = existsSync(listFile) ? readFileSync(listFile, 'utf8') : '{"previews":[]}';
  const lines = addPreviews({ repoDir: process.cwd(), listText, outputDir: resolve(outputDir), face });
  for (const line of lines) console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### 기능 갈래 미리보기\n${lines.map(line => `- ${line}`).join('\n')}\n`, { flag: 'a' });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // 미리보기는 운영 배포를 막지 않는다: 여기까지 온 오류도 알리기만 하고 0으로 끝낸다(운영 검사는 이 단계 앞에서 이미 끝남).
  try { main(); } catch (error) { console.error(`미리보기를 굽지 못했습니다: ${error.message}`); }
}
