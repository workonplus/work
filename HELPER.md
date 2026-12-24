# pre-9c 화면 시험 도우미가 따르는 방법 (시험 커밋 4c9a1766c2f1fb735920c0f5e54c1c68feb0d8c2)

`<ID>`와 맡은 조각은 예약 작업 지시문에 적혀 있다. 지시문의 "지킬 것"이 이 글보다 우선이다.

준비(저장소 폴더 /home/claude/work 에서, GitHub는 `env -u GH_TOKEN gh api …` REST만):
1. `git fetch --unshallow origin || git fetch origin` (옛 커밋을 읽는 시험이 있어 이력이 모두 있어야 한다) → `git fetch origin wip/pre-9c-agreements cc-batch-141-2` → `git checkout --detach 4c9a1766c2f1fb735920c0f5e54c1c68feb0d8c2`
2. `mkdir -p /tmp/pw /tmp/e2e && cd /tmp/pw && npm init -y >/dev/null && npm i @playwright/test@1.63.0 acorn` → 저장소에서 `ln -s /tmp/pw/node_modules node_modules; echo node_modules >> .git/info/exclude` (커밋 금지. `playwright install`은 하지 않는다 — 브라우저는 `/opt/pw-browsers`에 있다)
3. 매 명령 앞에 `export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers WEB2_TEST_ORIGIN=http://127.0.0.1:8123 APP_E2E_ORIGIN=http://127.0.0.1:8123`
4. 정적 서버: 저장소 루트에서 `(python3 tests/app-e2e/helpers/static-server.py 8123 >/tmp/e2e/http.log 2>&1 &)`. 명령마다 먼저 `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8123/app/`가 200인지 보고, 아니면 다시 띄운다.
5. 실행기를 꺼낸다: `git fetch origin wip/pre-9c-agreements-tools && git show origin/wip/pre-9c-agreements-tools:run.mjs > /tmp/e2e/run.mjs`

(실행기는 이 가지의 `run.mjs`다 — `git show origin/wip/pre-9c-agreements-tools:run.mjs > /tmp/e2e/run.mjs`로 꺼낸다.)

돌리기(저장소 루트에서): 조각마다 묶음 7개로 나눠 한 명령에 한 묶음씩 돈다(묶음 하나 5~7분).
- `node /tmp/e2e/run.mjs <조각> <묶음 1~7> 7` 을 묶음 1부터 7까지 차례로. 첫 실행은 시험 목록을 뽑느라 1분쯤 더 걸린다. '실패(시간 넘김…)'가 나오면 그 묶음을 한 번만 다시 돌리고, 또 넘기면 RESULT.md에 '못 돎'으로 적는다(이것은 시험 재시도가 아니라 명령이 10분을 넘겨 끊긴 경우만이다).
- 일곱 묶음이 끝나면 `node /tmp/e2e/run.mjs <조각> report 7` → 출력 전체를 RESULT.md에 옮긴다. '안 돈 것'·'덧붙은 것'이 0이어야 그 조각을 다 돈 것이다.
- 조각 차례: 지시문에 적힌 맡은 조각 차례대로. 한 조각이 끝날 때마다 RESULT.md를 고쳐 결과 가지에 올린다(중간 저장).
- 떨어진 시험이 있으면 **바탕에서도 떨어지는지** 본다: 모든 조각을 돈 뒤, `git worktree add --detach /tmp/base origin/cc-batch-141-2` 로 바탕을 따로 꺼내고 `ln -s /tmp/pw/node_modules /tmp/base/node_modules`, 그 폴더에서 정적 서버를 **다른 포트 8124**로 띄워(`cd /tmp/base && (python3 tests/app-e2e/helpers/static-server.py 8124 >/tmp/e2e/http-base.log 2>&1 &)`), `cd /tmp/base && WEB2_TEST_ORIGIN=http://127.0.0.1:8124 APP_E2E_ORIGIN=http://127.0.0.1:8124 ./node_modules/.bin/playwright test <떨어진 시험이 든 파일들> --browser=chromium --workers=2 --reporter=line` 로 떨어진 시험이 든 **파일만** 돈다(이때 우리 가지 쪽 시험은 돌리지 않는다). 바탕에 없는 파일(우리 가지가 새로 넣은 시험)은 '바탕에 없음'으로 적는다. 그리고 우리 가지에서도 그 파일들만 한 번 더 따로 돌려(`--workers=2 --reporter=line`) 다시 떨어지는지(늘 떨어짐 / 가끔 떨어짐) 적는다.

RESULT.md 모양(가짜 이름·시험 제목·오류 첫 줄만, 80줄 안):
```
# pre-9c 화면 시험 결과 <ID> (커밋 4c9a1766, 조각 <맡은 조각>)
| 조각 | 맡은 시험 | 통과 | 건너뜀 | 떨어짐 | 안 돈 것 | 걸린 시간 |
…
## 떨어진 시험
- 조각 n | 파일 › 제목 | 오류 첫 줄 | 바탕에서도 떨어짐: 예/아니오/바탕에 없음 | 따로 다시 돌리면: 통과/떨어짐
## 못 돈 것·이상한 점
```
올리기: 결과 가지는 시험 커밋 위가 아니라 **빈 뿌리**로 만든다 — `git worktree add --detach /tmp/result && cd /tmp/result && git checkout --orphan wip/pre-9c-agreements-result-<ID> && git rm -rfq . ; cp <RESULT.md> . && git add RESULT.md && git -c user.name=mj880616 -c user.email=172895968+mj880616@users.noreply.github.com commit -m "pre-9c 화면 시험 결과 <ID>" && git push origin HEAD:refs/heads/wip/pre-9c-agreements-result-<ID>`. 고칠 때는 같은 가지에 커밋을 더해 다시 push한다(force 금지). push가 거절되면 add_repo(owner=workonplus, repo=work, access=push)를 먼저 부른다.
