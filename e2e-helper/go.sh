#!/bin/bash
# 전체 화면 시험 도우미: 돌리기만 한다(고치지 않는다).
#   bash go.sh <묶음> <k> <n>        다음 한 묶음(약 8분)을 돌리고 남은 수를 찍는다. ALL_DONE이 나올 때까지 되풀이.
#   bash go.sh <묶음> <k> <n> push   결과를 wip/<묶음>-result-<k> 가지의 RESULT.md로 올린다(중간에 올려도 됨).
set -u
B=${1:?묶음}; K=${2:?번호}; N=${3:?전체}; ACT=${4:-run}
HERE=$(cd "$(dirname "$0")" && pwd); REPO=${REPO:-$(git -C "$HERE" rev-parse --show-toplevel)}
ST=/root/e2eh/$B-$K; W=/root/e2eh/$B-work; T=/root/e2eh/tools; mkdir -p "$ST" "$T"
[ -d "$T/node_modules/@playwright/test" ] || (cd "$T" && npm init -y >/dev/null 2>&1 && npm i @playwright/test@1.63.0 acorn >/dev/null 2>&1) || { echo SETUP_FAIL npm; exit 2; }
if [ ! -d "$W" ]; then
  git -C "$REPO" fetch -q origin "wip/$B" && git -C "$REPO" worktree add -q --detach "$W" FETCH_HEAD || { echo SETUP_FAIL worktree; exit 2; }
  ln -s "$T/node_modules" "$W/node_modules"
fi
SHA=$(git -C "$W" rev-parse HEAD)
echo "{\"sha\":\"$SHA\",\"run\":\"$B\",\"batch\":${BATCH:-140},\"minutes\":8.5,\"helpers\":{\"$K\":{\"type\":\"shards\",\"total\":$N,\"shards\":[$K]}}}" > "$ST/PLAN.json"
P=8141; export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers WEB2_TEST_ORIGIN=http://127.0.0.1:$P APP_E2E_ORIGIN=http://127.0.0.1:$P
cd "$W"
if [ "$ACT" = push ]; then
  node "$HERE/run.mjs" summary "$ST/PLAN.json" "$K" "$ST" > "$ST/RESULT.md" || exit 2
  O=/root/e2eh/$B-$K-out; BR=wip/$B-result-$K
  [ -d "$O" ] || { mkdir -p "$O"; git -C "$REPO" worktree add -q --detach "$O" "$(git -C "$HERE" rev-parse HEAD)"; git -C "$REPO" fetch -q origin "$BR" 2>/dev/null && git -C "$O" checkout -q --detach FETCH_HEAD; }
  cp "$ST/RESULT.md" "$O/RESULT.md"; git -C "$O" add RESULT.md
  git -C "$O" -c user.name=mj880616 -c user.email=172895968+mj880616@users.noreply.github.com commit -q -m "$B 전체 화면 시험 결과 (도우미 $K/$N)"
  git -C "$O" push -q origin "HEAD:refs/heads/$BR" && echo "PUSHED $BR"; head -8 "$ST/RESULT.md"; exit 0
fi
curl -s -o /dev/null "http://127.0.0.1:$P/app/" || { (nohup python3 tests/app-e2e/helpers/static-server.py $P >/tmp/e2eh-http.log 2>&1 &); sleep 2; }
curl -s -o /dev/null "http://127.0.0.1:$P/app/" || { echo SETUP_FAIL server; exit 2; }
node "$HERE/run.mjs" batch "$ST/PLAN.json" "$K" "$ST"
