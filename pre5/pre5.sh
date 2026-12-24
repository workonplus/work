#!/bin/bash
# 묶음 5 사전 검사 도우미: 화면 시험을 '돌리기만' 한다(고치지 않는다).
#   bash pre5.sh <도우미 번호>        다음 한 묶음(약 5분)을 돌리고 남은 수를 찍는다. ALL_DONE이 나올 때까지 되풀이.
#   bash pre5.sh <도우미 번호> push   RESULT.md를 만들어 wip/pre-5-speed-result-<번호> 가지에 올린다.
set -u
N=${1:?도우미 번호}; ACT=${2:-run}
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=${PRE5_REPO:-/home/claude/work}
PLAN=$HERE/PLAN.json
SHA=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$PLAN','utf8')).sha)")
RUN=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$PLAN','utf8')).run)")
WORK=/root/pre5work-$RUN; STATE=/root/pre5state-$RUN-$N; TOOLS=/root/pre5tools
mkdir -p "$STATE" "$TOOLS"
if [ ! -d "$TOOLS/node_modules/@playwright/test" ]; then (cd "$TOOLS" && npm init -y >/dev/null 2>&1 && npm i @playwright/test@1.63.0 acorn >/dev/null 2>&1) || { echo "SETUP_FAIL npm"; exit 2; }; fi
if [ ! -d "$WORK" ]; then
  git -C "$REPO" fetch -q origin "$SHA" 2>/dev/null || git -C "$REPO" fetch -q origin wip/pre-5-speed || { echo "SETUP_FAIL fetch"; exit 2; }
  git -C "$REPO" worktree add -q --detach "$WORK" "$SHA" || { echo "SETUP_FAIL worktree"; exit 2; }
  ln -s "$TOOLS/node_modules" "$WORK/node_modules"
fi
PORT=8141
export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers WEB2_TEST_ORIGIN=http://127.0.0.1:$PORT APP_E2E_ORIGIN=http://127.0.0.1:$PORT
cd "$WORK"
if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/app/"; then (nohup python3 tests/app-e2e/helpers/static-server.py $PORT >/tmp/pre5-http.log 2>&1 &); sleep 2; fi
curl -s -o /dev/null "http://127.0.0.1:$PORT/app/" || { echo "SETUP_FAIL server"; exit 2; }
if [ "$ACT" = push ]; then
  node "$HERE/pre5-run.mjs" summary "$PLAN" "$N" "$STATE" > "$STATE/RESULT.md" || exit 2
  OUT=/root/pre5out-$N; BR=wip/pre-5-speed-result-$N
  if [ ! -d "$OUT" ]; then
    if git -C "$REPO" fetch -q origin "$BR" 2>/dev/null; then git -C "$REPO" worktree add -q -B "$BR" "$OUT" FETCH_HEAD; else git -C "$REPO" worktree add -q -b "$BR" "$OUT" "$(git -C "$HERE" rev-parse HEAD)"; fi
  fi
  cp "$STATE/RESULT.md" "$OUT/RESULT.md"
  git -C "$OUT" add RESULT.md
  git -C "$OUT" -c user.name=mj880616 -c user.email=172895968+mj880616@users.noreply.github.com commit -q -m "묶음 5 사전 검사 결과 ($RUN, 도우미 $N)" || true
  git -C "$OUT" push -q origin "HEAD:refs/heads/$BR" && echo "PUSHED $BR $(git -C "$OUT" rev-parse --short HEAD)" || { echo "PUSH_FAIL"; exit 2; }
  head -12 "$STATE/RESULT.md"
  exit 0
fi
node "$HERE/pre5-run.mjs" batch "$PLAN" "$N" "$STATE"
