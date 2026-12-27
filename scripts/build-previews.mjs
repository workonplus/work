import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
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

import {
  LIST_PATH, PREVIEW_DIR, BRANCH_PREFIX, MAX_PREVIEWS, NAME_PATTERN, GUARD_FILE, GUARD_SOURCE,
  parsePreviewList, branchOf, ribbonHtml, injectPreview, relativeTo
} from './preview-model.mjs';

export { LIST_PATH, PREVIEW_DIR, BRANCH_PREFIX, MAX_PREVIEWS, NAME_PATTERN, GUARD_FILE, GUARD_SOURCE, parsePreviewList, branchOf, ribbonHtml, injectPreview };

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
