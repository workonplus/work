// 비밀값을 쓰는 운영 workflow(예약·손 실행·배포)는 main에서만 돈다.
// 공개 금지 낱말 검사는 PR에서 돌아야 하므로 예외이고, 검사기를 main에서 꺼내 쓴다.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const dir = new URL('../../.github/workflows/', import.meta.url);
const read = name => readFileSync(new URL(name, dir), 'utf8').replace(/\r\n/g, '\n');
const files = readdirSync(dir).filter(name => /\.ya?ml$/.test(name));
const MAIN = "github.ref == 'refs/heads/main'";
// job 이름 → 본문. jobs: 아래 두 칸 들여쓴 이름만 센다.
function jobsOf(text) {
  const body = text.slice(text.indexOf('\njobs:\n') + 7), out = {};
  for (const part of body.split(/\n(?=  [A-Za-z0-9_-]+:\n)/)) { const m = /^\n?  ([A-Za-z0-9_-]+):\n/.exec(part); if (m) out[m[1]] = part; }
  return out;
}
const usesSecret = job => /\$\{\{[^}]*\bsecrets\.(?!GITHUB_TOKEN\b)/.test(job);
const jobIf = job => /\n    if: (.*)/.exec(job)?.[1] || '';
// 환경(environment)이 걸린 job은 환경이 가지를 보고, 스크립트·앞 job이 main인지 따로 확인한다(각 workflow의 시험이 지킨다).
const gated = job => /\n    environment: \S/.test(job);

test('비밀값을 쓰는 job은 환경이 걸려 있거나 main에서만 돈다', () => {
  const seen = [];
  for (const name of files) {
    if (name === 'public-words-check.yml') continue;
    for (const [id, job] of Object.entries(jobsOf(read(name)))) {
      if (!usesSecret(job)) continue;
      seen.push(name);
      if (gated(job)) continue;
      // '||'로 다른 가지를 함께 받지 않게: main 조건은 괄호 밖 && 줄에 있어야 한다.
      const top = jobIf(job).replace(/\([^()]*\)/g, '()');
      assert.ok(top.split('&&').map(s => s.trim()).includes(MAIN) && !top.includes('||'), `${name} › ${id}: ${jobIf(job) || '(if 없음)'}`);
    }
  }
  for (const must of ['cloudflare-worker-deploy.yml', 'cloud-files-jobs-cron.yml', 'drive-summary-refresh.yml', 'library-prev-prune.yml', 'phone-push-schedule.yml', 'news-feed.yml', 'news-backfill.yml', 'outside-feed.yml']) assert.ok(seen.includes(must), must);
});

test('Worker 배포: 내려받은 코드에 GitHub 열쇠를 남기지 않는다', () => {
  const text = read('cloudflare-worker-deploy.yml');
  assert.equal(text.match(/uses: actions\/checkout@/g).length, text.match(/persist-credentials: false/g).length);
});

test('낱말 검사: 비밀값을 받는 단계는 main에서 꺼낸 검사기만 돌리고, PR 가지 코드보다 먼저 돈다', () => {
  const text = read('public-words-check.yml');
  const steps = text.slice(text.indexOf('    steps:\n')).split(/\n(?=      - )/);
  const secret = steps.filter(s => s.includes('secrets.'));
  assert.equal(secret.length, 1);
  assert.match(secret[0], /git worktree add [^\n]*"\$CHECKER" "\$PR_BASE"/);
  assert.match(secret[0], /checkout --quiet "\$PR_BASE" -- scripts\/check-public-words\.mjs scripts\/public-words-allow\.json/);
  assert.deepEqual(secret[0].match(/\bnode \S+/g), ['node "$CHECKER/scripts/check-public-words.mjs"']);
  const at = steps.indexOf(secret[0]);
  assert.ok(steps.slice(0, at).every(s => !/\brun:/.test(s)), '앞 단계는 내려받기·Node 준비뿐');
  assert.doesNotMatch(text, /pull_request_target/);
});
