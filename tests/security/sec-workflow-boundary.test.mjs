import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { withoutCheckoutRetry } from './helpers/checkout-retry.mjs';

const workflowsDir = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
const workflow = name => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// CI-기준사진갱신: 기준 사진 갱신 workflow만 PR 브랜치(기본 브랜치 거절·같은 저장소만)에 기준 사진 PNG를 커밋한다.
// 허용은 아래 정확한 commit 한 줄·push 한 줄뿐이고, 나머지 안전 규칙은 tests/security/visual-baseline-update-workflow.test.mjs가 지킨다.
const PR_BRANCH_PUSH = {
  'visual-baseline-update.yml': [
    'git commit -q -m "기준 사진 갱신: ${LABEL//,/, } (workflow 실행 #$RUN_NUMBER)"',
    'git push origin "HEAD:refs/heads/$HEAD_REF"',
  ],
};

test('workflow files contain no direct repository push path', () => {
  for (const name of readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name))) {
    let source = workflow(name);
    const allowed = PR_BRANCH_PUSH[name];
    if (allowed) {
      for (const line of allowed) {
        assert.equal(source.split(line).length - 1, 1, `${name}: ${line}`);
        source = source.replace(line, '');
      }
    }
    assert.doesNotMatch(source, /\bgit\s+push\b|\bgit\s+commit\b|createCommit|createOrUpdateFileContents/, name);
    if (!['basket-pc-release.yml', 'phone-app-release.yml', ...Object.keys(PR_BRANCH_PUSH)].includes(name)) assert.doesNotMatch(source, /^\s+contents:\s*write\s*$/m, name);
  }
});

test('Basket PC release workflow only runs for basket-pc-v tags or a manual run on main and keeps its write access to one job', () => {
  const source = withoutCheckoutRetry(workflow('basket-pc-release.yml'));
  // trigger: a tag push of the app's own tag pattern, or a manual run with one version input; nothing a pull request or a branch push could start
  assert.match(source, /^on:\n  push:\n    tags:\n      - 'basket-pc-v\*'\n  workflow_dispatch:\n    inputs:\n      version:\n(?:        .+\n)+\npermissions:/m);
  assert.doesNotMatch(source, /pull_request|schedule:|branches:|workflow_run/);
  const inputs = source.slice(source.indexOf('    inputs:\n'), source.indexOf('\npermissions:'));
  assert.equal([...inputs.matchAll(/^      (\w+):$/gm)].map(m => m[1]).join(','), 'version');
  // default permission is read; write permissions exist only in the release job
  assert.match(source, /^permissions:\n  contents: read\n/m);
  const writes = source.match(/^\s+contents:\s*write\s*$/gm) ?? [];
  assert.equal(writes.length, 1);
  // the read-only verify job checks the tag shape and main before anyone is asked to approve; release depends on it
  assert.match(source, /^  verify:\n(?:(?!^  release:)[\s\S])*?^  release:\n    needs: verify\n/m);
  const verifyJob = source.slice(source.indexOf('\n  verify:\n'), source.indexOf('\n  release:\n'));
  assert.doesNotMatch(verifyJob, /environment:|permissions:|write/);
  assert.match(source, /^  release:\n[\s\S]*?^    permissions:\n      contents: write\n      id-token: write\n      attestations: write\n/m);
  // reviewer approval, tag check, main check
  assert.match(source, /^    environment: basket-pc-release$/m);
  assert.match(source, /\^basket-pc-v\[0-9\]\{1,4\}\\\.\[0-9\]\{1,4\}\\\.\[0-9\]\{1,4\}\$/);
  assert.match(source, /git merge-base --is-ancestor "\$GITHUB_SHA" origin\/main/);
  // manual run: main only, version shape checked, existing tag refused before approval and again right before the tag is made
  assert.match(source, /\[ "\$GITHUB_REF" != "refs\/heads\/main" \]/);
  assert.match(source, /"\$INPUT_VERSION" =~ \^\[0-9\]\{1,4\}\\\.\[0-9\]\{1,4\}\\\.\[0-9\]\{1,4\}\$/);
  assert.match(source, /git ls-remote --tags origin "refs\/tags\/\$TAG"/);
  assert.match(verifyJob, /ls-remote/);
  // the tag is made only in the release job (after approval), only for a manual run, on the commit the verify job checked, through the REST API
  const releaseJob = source.slice(source.indexOf('\n  release:\n'));
  assert.match(releaseJob, /name: Create the tag[^\n]*\n\s+if: github\.event_name == 'workflow_dispatch'/);
  assert.match(releaseJob, /gh api -X POST "repos\/\$GITHUB_REPOSITORY\/git\/refs" -f "ref=refs\/tags\/\$TAG" -f "sha=\$RELEASE_SHA"/);
  assert.match(releaseJob, /ref: \$\{\{ needs\.verify\.outputs\.sha \}\}/);
  assert.doesNotMatch(verifyJob, /git\/refs|git tag|git push/);
  // the typed input is only read through an environment variable, never pasted into a script
  assert.equal([...source.matchAll(/inputs\.version/g)].length, 1);
  assert.match(source, /INPUT_VERSION: \$\{\{ inputs\.version \}\}/);
  // no secrets besides the run's own token, no production access, no repository push
  assert.doesNotMatch(source, /secrets\./);
  assert.doesNotMatch(source, /SUPABASE|CLOUDFLARE|production-edge/i);
  assert.equal([...source.matchAll(/\$\{\{\s*([^}]+?)\s*\}\}/g)].map(m => m[1]).join(','),
    'steps.check.outputs.tag,steps.check.outputs.version,steps.check.outputs.sha,inputs.version,needs.verify.outputs.tag,needs.verify.outputs.version,needs.verify.outputs.sha,needs.verify.outputs.sha,github.token,github.token');
  // every action pinned to a commit, the packaging tool pinned to a version
  for (const use of source.matchAll(/uses:\s*(\S+)/g)) assert.match(use[1], /@[0-9a-f]{40}$/, use[1]);
  assert.match(source, /dotnet tool install vpk --version \d+\.\d+\.\d+ /);
  // installer id differs from the data folder name, and releases are created as draft first, never as "latest"
  assert.match(source, /PACK_ID: BasketDropApp$/m);
  assert.match(source, /gh release create[\s\S]*--verify-tag --draft --latest=false/);
  // a release made by hand with the tag is hidden (pre-release) while it is filled, a published one that already has files is refused
  assert.match(source, /gh release edit "\$TAG" --prerelease --latest=false\n\s+gh release upload "\$TAG" releases\/\*/);
  assert.match(source, /already has files\. Use a new version number/);
  assert.match(source, /gh release edit "\$TAG" --draft=false --prerelease=false --latest=false/);
  assert.match(source, /actions\/attest-build-provenance@/);
});

// WEB1-페이지삭제 C1-b (docs/design/web1-removal-plan.md 3-나): Web1 publication gate, auto merge, metadata sync,
// file drop zone, editor auth check and the private-rail forum E2E are retired with Web1. They must not come back,
// and no workflow may declare the old required check names, so a ruleset that still lists them is noticed.
const RETIRED_WEB1_WORKFLOWS = [
  'publication-gate.yml', 'publication-auto-merge.yml', 'sync-public-page-meta.yml',
  'web1-editor-auth-check.yml', 'web1-file-dropzone.yml', 'private-rail-forum-state-e2e.yml'
];
const RETIRED_REQUIRED_CHECKS = ['publication-gate', 'dropzone'];
const NO_EDITED = ['loader-cache-check.yml', 'browser-storage-audit.yml'];

const jobBlocks = source => {
  const jobs = source.slice(source.indexOf('\njobs:\n'));
  return Object.fromEntries([...jobs.matchAll(/^  ([\w-]+):\n([\s\S]*?)(?=^  [\w-]+:\n|(?![\s\S]))/gm)].map(match => [match[1], match[2]]));
};

test('Web1 publication workflows are retired and their required check names are not declared anywhere', () => {
  const names = readdirSync(workflowsDir);
  for (const name of RETIRED_WEB1_WORKFLOWS) assert.ok(!names.includes(name), `${name} stays removed`);
  for (const name of names.filter(name => /\.ya?ml$/.test(name))) {
    const source = workflow(name);
    const declared = Object.keys(jobBlocks(source)).filter(job => RETIRED_REQUIRED_CHECKS.includes(job));
    assert.deepEqual(declared, [], name);
    assert.doesNotMatch(source, /publication-pr-policy|generate-public-pages|check-web1-file-dropzone|pull_request_target/, name);
  }
  // The recorded main ruleset keeps its protections but no longer waits for the retired checks.
  const ruleset = JSON.parse(readFileSync(new URL('../../docs/main-pr-gate-ruleset.json', import.meta.url), 'utf8'));
  assert.deepEqual(ruleset.rules.map(rule => rule.type), ['deletion', 'non_fast_forward', 'pull_request']);
  assert.equal(ruleset.enforcement, 'active');
  assert.deepEqual(ruleset.bypass_actors, []);
  assert.doesNotMatch(JSON.stringify(ruleset), /publication-gate|dropzone/);
});

test('gate-input workflows do not listen to PR edits', () => {
  for (const name of NO_EDITED) {
    const source = workflow(name);
    assert.doesNotMatch(source, /\bedited\b|changes\.base|github\.event\.action/, name);
  }
});

test('loader-cache and audit run on every main PR open, push and reopen', () => {
  for (const [name, job] of [['loader-cache-check.yml', 'loader-cache'], ['browser-storage-audit.yml', 'audit']]) {
    const source = workflow(name);
    assert.match(source, /pull_request:\n    branches: \[main\]\n(?!    types:)/, name);
    assert.doesNotMatch(source, /pull_request_target/, name);
    assert.doesNotMatch(jobBlocks(source)[job], /^    if:/m, name);
  }
});

test('browser-e2e reports on every main PR and decides from the change scope', () => {
  const source = workflow('app-e2e-check.yml');
  const on = source.slice(0, source.indexOf('\npermissions:'));
  const pullRequest = on.match(/^  pull_request:\n([\s\S]*?)(?=^  \S)/m)?.[1] ?? '';
  assert.match(pullRequest, /^    branches:\n      - main\n/m);
  assert.doesNotMatch(pullRequest, /paths/);
  // PR은 초안·준비됨 모두 관련 시험만, 전체는 merge 줄에서(CI-PR관련만, tests/security/ci-draft-e2e-skip.test.mjs·tests/ci-e2e-draft-plan.test.mjs).
  assert.match(pullRequest, /^    types: \[opened, synchronize, reopened, ready_for_review\]\n/m);
  assert.doesNotMatch(source, /pull_request_target|paths-ignore/);
  assert.match(on, /^  push:\n    branches:\n      - main\n    paths:\n/m);
  assert.match(on, /^  schedule:\n/m);
  assert.match(on, /^  workflow_dispatch:\n/m);
  // OPS-시험줄(S70-39): merge queue 묶음마다 같은 필수 검사 이름(browser-e2e)으로 전체 시험.
  assert.match(on, /^  merge_group:\n    types: \[checks_requested\]\n/m);

  const jobs = jobBlocks(source);
  // CI-사용지도(2026-12-09): 사용 지도를 합치는 usage-map job이 더해졌다(판정 browser-e2e의 needs에는 들어가지 않음, 아래).
  assert.deepEqual(Object.keys(jobs), ['changes', 'browser-e2e-shard', 'usage-map', 'startup-benchmark', 'browser-e2e']);
  const decide = jobs.changes;
  assert.doesNotMatch(decide, /^    if:/m);
  assert.match(decide, /if \[ "\$EVENT_NAME" != "pull_request" \]; then[\s\S]*?e2e=true/);
  assert.match(decide, /git diff --no-renames --name-only -z "\$BASE_SHA\.\.\.\$HEAD_SHA"/);
  // PR은 고친 파일 → 관련 시험(scripts/ci/e2e-select.mjs 한 곳). PR 밖(merge_group·push·schedule·수동)은 늘 전체.
  assert.match(decide, /node scripts\/ci\/e2e-select\.mjs \/tmp\/e2e-changed-files \/tmp\/e2e-select\.json/);
  assert.match(decide, /event \$EVENT_NAME: complete browser E2E"\n\s+\{\n\s+echo "e2e=true"; echo "full=true"; echo "shards=\[\$\(seq -s, 1 16\)\]"; echo "specs=tests\/app-e2e"/);
  assert.match(decide, /node scripts\/ci\/e2e-select\.mjs --plan \/tmp\/e2e-select\.json "\$GITHUB_OUTPUT"/);
  // PR 길(위 PR 밖 묶음의 exit 0 뒤)에는 전체로 가는 출력이 없다.
  const prPath = decide.slice(decide.indexOf('echo "usage=false"', decide.indexOf('complete browser E2E')));
  assert.match(prPath, /--plan/);
  assert.doesNotMatch(prPath, /full=true|specs=tests\/app-e2e/);
  for (const use of decide.matchAll(/uses: (\S+)/g)) assert.match(use[1], /@[0-9a-f]{40}$/);
  // 판정 job은 checkout(멈추면 한 번 다시 받는 단계까지 둘, checkout-retry.test.mjs)·setup-node와, PR에서 main이 남긴 사용 지도를 읽는 캐시 받기(restore만, 저장 없음)뿐(CI-사용지도).
  assert.deepEqual([...decide.matchAll(/uses: (\S+)@/g)].map(m => m[1]), ['actions/checkout', 'actions/checkout', 'actions/setup-node', 'actions/cache/restore']);
  assert.match(decide, /uses: actions\/cache\/restore@[0-9a-f]{40} # v[\d.]+\n\s+with:\n\s+path: \/tmp\/e2e-usage-map\n\s+key: e2e-usage-map-\$\{\{ github\.event\.pull_request\.base\.sha \}\}\n\s+restore-keys: e2e-usage-map-\n/);
  // 사용 지도 job: 판정과 따로(browser-e2e needs에 없음), 권한을 넓히지 않고, 모든 uses는 고정 SHA.
  const usageJob = jobs['usage-map'];
  assert.match(usageJob, /^    needs: \[changes, browser-e2e-shard\]\n    if: always\(\) && needs\.changes\.outputs\.usage == 'true' && needs\.browser-e2e-shard\.result == 'success'\n/m);
  assert.doesNotMatch(usageJob, /permissions:|secrets\.|GITHUB_TOKEN|github\.token/);
  for (const use of usageJob.matchAll(/uses: (\S+)/g)) assert.match(use[1], /@[0-9a-f]{40}$/);

  assert.match(jobs['browser-e2e-shard'], /^    needs: changes\n    if: needs\.changes\.outputs\.e2e == 'true'\n/m);
  // 시작 시간 측정은 전체일 때만(관련 시험만 도는 PR은 건너뛰고 merge queue에서 돈다).
  assert.match(jobs['startup-benchmark'], /^    needs: changes\n    if: needs\.changes\.outputs\.full == 'true'\n/m);

  const aggregate = jobs['browser-e2e'];
  assert.match(aggregate, /^    if: always\(\)\n    needs: \[changes, browser-e2e-shard, startup-benchmark\]\n/m);
  const order = ['"$CHANGES_RESULT" != "success"', '"$E2E_NEEDED" = "false"', '"$E2E_NEEDED" != "true"', 'test "$SHARD_RESULT" = "success"', 'if [ "$E2E_FULL" = "true" ]; then', 'test "$BENCHMARK_RESULT" = "success"', 'test "$BENCHMARK_RESULT" = "skipped"'];
  const positions = order.map(text => aggregate.indexOf(text));
  assert.ok(positions.every(position => position >= 0), 'aggregate checks decision, need and shard result');
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.doesNotMatch(aggregate, /continue-on-error|\|\| true/);

  for (const name of readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name))) {
    const declared = Object.keys(jobBlocks(workflow(name))).includes('browser-e2e');
    assert.equal(declared, name === 'app-e2e-check.yml', name);
    assert.doesNotMatch(workflow(name), /^    name: browser-e2e\s*$/m, name);
  }
});

test('Phone app release workflow only runs for phone-app-v tags or a manual run on main, signs only after approval and never prints the key', () => {
  const source = workflow('phone-app-release.yml');
  assert.match(source, /^on:\n  push:\n    tags:\n      - 'phone-app-v\*'\n  workflow_dispatch:\n    inputs:\n      version:\n(?:        .+\n)+\npermissions:/m);
  assert.doesNotMatch(source, /pull_request|schedule:|branches:|workflow_run/);
  const inputs = source.slice(source.indexOf('    inputs:\n'), source.indexOf('\npermissions:'));
  assert.equal([...inputs.matchAll(/^      (\w+):$/gm)].map(m => m[1]).join(','), 'version');
  assert.match(source, /^permissions:\n  contents: read\n/m);
  assert.equal((source.match(/^\s+contents:\s*write\s*$/gm) ?? []).length, 1);
  assert.match(source, /^  verify:\n(?:(?!^  release:)[\s\S])*?^  release:\n    needs: verify\n/m);
  const verifyJob = source.slice(source.indexOf('\n  verify:\n'), source.indexOf('\n  release:\n'));
  const releaseJob = source.slice(source.indexOf('\n  release:\n'));
  assert.doesNotMatch(verifyJob, /environment:|permissions:|write|secrets\./);
  assert.match(releaseJob, /^    environment: phone-app-release\n    permissions:\n      contents: write\n      id-token: write\n      attestations: write\n/m);
  // tag shape, main, versionName = tag version, all before approval
  assert.match(verifyJob, /\^phone-app-v\[0-9\]\{1,4\}\\\.\[0-9\]\{1,4\}\\\.\[0-9\]\{1,4\}\$/);
  assert.match(verifyJob, /git merge-base --is-ancestor "\$GITHUB_SHA" origin\/main/);
  assert.match(verifyJob, /\[ "\$GITHUB_REF" != "refs\/heads\/main" \]/);
  assert.match(verifyJob, /git ls-remote --tags origin "refs\/tags\/\$TAG"/);
  assert.match(verifyJob, /versionName/);
  assert.match(verifyJob, /\[ "\$NAME" != "\$VERSION" \]/);
  // the tag is made only after approval, only for a manual run, on the checked commit
  assert.match(releaseJob, /name: Create the tag[^\n]*\n\s+if: github\.event_name == 'workflow_dispatch'/);
  assert.match(releaseJob, /gh api -X POST "repos\/\$GITHUB_REPOSITORY\/git\/refs" -f "ref=refs\/tags\/\$TAG" -f "sha=\$RELEASE_SHA"/);
  assert.match(releaseJob, /ref: \$\{\{ needs\.verify\.outputs\.sha \}\}/);
  assert.equal([...source.matchAll(/inputs\.version/g)].length, 1);
  // only the four signing secrets, only in the signing step, passed by variable name; no production access
  const secrets = [...source.matchAll(/secrets\.(\w+)/g)].map(m => m[1]);
  assert.deepEqual(secrets, ['PHONE_APP_KEYSTORE_B64', 'PHONE_APP_KEYSTORE_PASSWORD', 'PHONE_APP_KEY_ALIAS', 'PHONE_APP_KEY_PASSWORD']);
  const signStep = releaseJob.slice(releaseJob.indexOf('- name: Sign the APK'), releaseJob.indexOf('- name: Record where'));
  assert.equal([...signStep.matchAll(/secrets\./g)].length, 4);
  assert.match(signStep, /--ks-pass env:PHONE_APP_KEYSTORE_PASSWORD --key-pass env:PHONE_APP_KEY_PASSWORD/);
  assert.match(signStep, /trap 'rm -f "\$ks"' EXIT/);
  assert.match(signStep, /\$RUNNER_TEMP\/phone-app\.keystore/);
  assert.doesNotMatch(source, /(?:echo|printf)[^\n]*\$(?:PHONE_APP_KEYSTORE_PASSWORD|PHONE_APP_KEY_PASSWORD|PHONE_APP_KEY_ALIAS)/);
  assert.doesNotMatch(source, /set -x|SUPABASE|CLOUDFLARE|production-edge/i);
  // the release build never reuses another run's Gradle cache
  assert.match(releaseJob, /cache-disabled: true/);
  // the published file name is what the app's update check expects
  assert.match(signStep, /--out "out\/web2-phone-\$VERSION\.apk"/);
  assert.match(releaseJob, /gh release create "\$TAG" out\/web2-phone-\*\.apk --verify-tag --draft --latest=false/);
  for (const use of source.matchAll(/uses:\s*(\S+)/g)) assert.match(use[1], /@[0-9a-f]{40}$/, use[1]);
});

// A tag push (for example basket-pc-v1.2.3) must start only the workflows meant for tags.
// `on.push` without branches, tags or tags-ignore also fires for every tag, so it is not allowed.
const pushBlock = source => {
  const on = source.match(/^on:\n((?:[ \t]+.*\n|[ \t]*\n|[ \t]*#.*\n)*)/m);
  if (!on) return null;
  const push = on[1].match(/^  push:[ \t]*\n((?:    .*\n|[ \t]*\n)*)/m);
  return push ? push[1] : null;
};

test('only the intended workflows start on a tag push', () => {
  const TAG_WORKFLOWS = ['basket-pc-release.yml', 'phone-app-release.yml'];
  const startsOnTag = [];
  for (const name of readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name)).sort()) {
    const source = workflow(name);
    assert.doesNotMatch(source, /^on:[ \t]*\[?[^\n]*\bpush\b/m, `${name}: use the block form of on.push`);
    const push = pushBlock(source);
    if (push === null) continue;
    const hasTags = /^    tags:/m.test(push);
    const ignoresTags = /^    tags-ignore:\n      - '\*\*'\n/m.test(push);
    const hasBranches = /^    branches(:|-ignore:)/m.test(push);
    // a push filter with branches (and no tags) never matches a tag push
    if (hasTags || (!hasBranches && !ignoresTags)) startsOnTag.push(name);
  }
  assert.deepEqual(startsOnTag, TAG_WORKFLOWS);
});

// OPS-기능갈래미리보기: 이 네 workflow는 모든 브랜치 push에 돌되 기능 갈래(preview/**)만 뺀다. branches-ignore만 두면 태그 push에는 돌지 않는다.
test('workflows that skip tag pushes still run on branch pushes, except feature-branch previews', () => {
  for (const name of ['authz-security-check.yml', 'build-android-app.yml', 'package-pyhwp.yml', 'runtime-recovery-e2e.yml']) {
    const push = pushBlock(workflow(name));
    assert.match(push, /^    branches-ignore:\n      - 'preview\/\*\*'\n    paths:/m, name);
    assert.doesNotMatch(push, /^    (?:branches|tags|tags-ignore):/m, name);
  }
});

test('Phone app release passes only the four Firebase app variables (APP-폰알림 N4), only to the release build step, never echoed', () => {
  const source = workflow('phone-app-release.yml');
  const vars = [...source.matchAll(/vars\.(\w+)/g)].map(m => m[1]);
  assert.deepEqual(vars, ['WEB2_FCM_PROJECT_ID', 'WEB2_FCM_APP_ID', 'WEB2_FCM_SENDER_ID', 'WEB2_FCM_API_KEY']);
  const releaseJob = source.slice(source.indexOf('\n  release:\n'));
  const buildStep = releaseJob.slice(releaseJob.indexOf('- name: Build release APK (unsigned)'), releaseJob.indexOf('- name: Sign the APK'));
  assert.equal([...buildStep.matchAll(/vars\./g)].length, 4);
  for (const name of vars) assert.match(buildStep, new RegExp(`^          ${name}: \\$\\{\\{ vars\\.${name} \\}\\}$`, 'm'));
  assert.doesNotMatch(source, /(?:echo|printf)[^\n]*WEB2_FCM_/);
  assert.doesNotMatch(source, /google-services/);
});

test('STAB-화면시험간헐: 여러 workers 화면 시험은 접속 대기 줄을 넓힌 정적 서버로 돈다(127.0.0.1에만 열고 읽기 전용)', () => {
  const e2e = workflow('app-e2e-check.yml');
  for (const job of ['browser-e2e-shard', 'startup-benchmark']) {
    const block = jobBlocks(e2e)[job];
    assert.match(block, /python3 tests\/app-e2e\/helpers\/static-server\.py 8123 /, job);
    assert.doesNotMatch(block, /python3 -m http\.server 8123/, job);
  }
  const server = readFileSync(new URL('../app-e2e/helpers/static-server.py', import.meta.url), 'utf8');
  assert.match(server, /request_queue_size = \d{3}/);
  assert.match(server, /Server\(\('127\.0\.0\.1', port\), handler\)/);
  // S55-15: 운영 Pages처럼 Access-Control-Allow-Origin: * 머리글 하나만 더한 표준 읽기 전용 처리기(바꾼 메서드는 end_headers 하나).
  assert.match(server, /class Handler\(http\.server\.SimpleHTTPRequestHandler\):/);
  assert.match(server, /functools\.partial\(Handler, directory='\.'\)/);
  assert.deepEqual([...server.matchAll(/^    def (\w+)/gm)].map(m => m[1]), ['end_headers']);
  assert.match(server, /self\.send_header\('Access-Control-Allow-Origin', '\*'\)/);
  assert.doesNotMatch(server, /do_POST|do_PUT|do_DELETE/);
});

test('S54-14 CI diet: nightly E2E skips unchanged commits without wider permissions, Deno binary is cached, Pages build check skips docs-only PRs', () => {
  const e2e = workflow('app-e2e-check.yml');
  // OPS-작업속도(S56-29): 시험 하나씩 16갈래에 차례로 나누고(scripts/ci/e2e-shard.mjs) 갈래마다 workers 2. 재시도는 붙이지 않는다.
  assert.match(e2e, /--config=scripts\/ci\/e2e-shard\.config\.mjs\n\s+--browser=chromium --workers=2 --fully-parallel --reporter=line,github,json\n/);
  // OPS-시험줄(S70-39): 갈래 수는 판정 job이 정한다(전체 16, 관련 시험만이면 그보다 적게).
  assert.match(e2e, /shardIndex: \$\{\{ fromJSON\(needs\.changes\.outputs\.shards\) \}\}/);
  const shard = jobBlocks(e2e)['browser-e2e-shard'];
  const planAt = shard.indexOf('node scripts/ci/e2e-shard.mjs plan /tmp/e2e-list.json "$SHARD_INDEX" "$SHARD_TOTAL"');
  const runAt = shard.indexOf('- name: Run browser regression suite (complete or related specs)');
  const verifyAt = shard.indexOf('node scripts/ci/e2e-shard.mjs verify /tmp/e2e-shard.json /tmp/e2e-result.json');
  assert.ok(planAt > 0 && planAt < runAt && runAt < verifyAt, 'plan → run → verify 순서');
  assert.match(shard, /npx playwright test \$E2E_SPECS --browser=chromium --list --reporter=json > \/tmp\/e2e-list\.json/);
  assert.match(shard, /E2E_SPECS: \$\{\{ needs\.changes\.outputs\.specs \}\}/);
  // STAB108b: 실제 시험 실행은 npx가 아니라 설치된 실행 파일을 바로 부른다(npx의 `sh -c` 한 줄 문자열이 131072바이트를 넘으면 시작 전에 죽음).
  const runStep = shard.slice(shard.indexOf('- name: Run browser regression suite (complete or related specs)'), shard.indexOf('node scripts/ci/e2e-shard.mjs verify'));
  assert.match(runStep, /\.\/node_modules\/\.bin\/playwright test \$E2E_SPECS/);
  assert.doesNotMatch(runStep.replace(/^\s*#.*$/gm, ''), /npx playwright/);
  assert.match(shard, /PLAYWRIGHT_JSON_OUTPUT_FILE: \/tmp\/e2e-result\.json/);
  // CI-줄한번더(2026-12-29 사용자 결정): 실패를 넘기는 곳은 merge 줄의 시험 실행 단계 하나뿐이다(판정은 tests/ci-e2e-retry.test.mjs).
  const queueOnly = "        continue-on-error: ${{ github.event_name == 'merge_group' }}\n";
  assert.equal(shard.split(queueOnly).length, 2);
  assert.doesNotMatch(withoutCheckoutRetry(shard.replace(queueOnly, '')), /--shard=|--grep-invert|continue-on-error/);
  assert.doesNotMatch(e2e, /--last-failed|--repeat-each|test\.skip|--grep-invert|--pass-with-no-tests/);
  assert.doesNotMatch(e2e, /--retries|actions: read/);
  assert.match(e2e, /^permissions:\n  contents: read\n/m);
  const decide = jobBlocks(e2e).changes;
  assert.match(decide, /if \[ "\$EVENT_NAME" = "schedule" \]; then[\s\S]*?event=schedule&status=success&branch=main[\s\S]*?"\$last_sha" = "\$HEAD_COMMIT"[\s\S]*?e2e=false[\s\S]*?GITHUB_STEP_SUMMARY[\s\S]*?exit 0[\s\S]*?e2e=true/);
  assert.doesNotMatch(decide, /GITHUB_TOKEN|secrets\./);

  const authz = workflow('authz-security-check.yml');
  assert.match(authz, /actions\/cache\/restore@[0-9a-f]{40} # v[\d.]+\n(?:.*\n)*?          key: deno-bin-\$\{\{ runner\.os \}\}-\$\{\{ runner\.arch \}\}-v2\.9\.6/);
  assert.match(authz, /deno-version: v2\.9\.6/);
  assert.match(authz, /actions\/cache\/save@[0-9a-f]{40}/);

  const pages = workflow('pages-build-check.yml');
  const build = jobBlocks(pages)['build-output'];
  assert.doesNotMatch(build, /^    if:/m, 'job name and verdict stay; steps are skipped instead');
  assert.match(build, /id: scope[\s\S]*?grep -zqvE '\^docs\/\|\\\.md\$'/);
  const after = build.slice(build.indexOf('id: scope'));
  const steps = after.split(/^      - /m).slice(2);
  assert.ok(steps.length >= 10);
  for (const step of steps) assert.match(step, /^        if: steps\.scope\.outputs\.needed == 'true'/m, step.split('\n')[0]);
  // personal-data scan in loader-cache-check must stay unconditional even for docs-only PRs
  assert.doesNotMatch(withoutCheckoutRetry(workflow('loader-cache-check.yml')), /steps\.scope|^        if:/m);
});

// STAB-authhandoff-시간: 실제 PostgreSQL 시험 묶음이 한 작업 5분 제한을 넘어 여러 PR에서 취소됐다.
// 제한 시간을 늘리거나 재시도로 넘기지 않고, 같은 파일 목록(package.json test)을 3묶음으로 나눠 돈다.
// CI-내려받기멈춤: job 제한 10분은 내려받기를 끊고 다시 받는 시간 때문이고, 시험 단계의 5분은 그대로다.
test('auth-handoff PostgreSQL suite runs in three shards under the unchanged 5-minute limit', () => {
  const job = jobBlocks(workflow('authz-security-check.yml'))['auth-handoff-postgres'];
  assert.match(job, /^    timeout-minutes: 10$/m, '내려받기 다시 받기까지 10분');
  assert.match(job, /^        timeout-minutes: 5\n        run: npm test$/m, 'time limit of the tests stays 5 minutes');
  assert.match(job, /^      fail-fast: false$/m);
  assert.match(job, /^        shard: \[1, 2, 3\]$/m);
  assert.match(job, /working-directory: tests\/auth-handoff\n        env:\n          NODE_OPTIONS: --test-shard=\$\{\{ matrix\.shard \}\}\/3\n        timeout-minutes: 5\n        run: npm test$/m);
  assert.doesNotMatch(withoutCheckoutRetry(job), /--retries|continue-on-error|--test-skip-pattern/);
});
