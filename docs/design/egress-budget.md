# 나가는 데이터 재는 틀 (요청 #4954)

앱이 서버에서 받는 양이 고친 뒤 다시 늘지 않게 자동 시험 둘로 지킨다. 설계 전체는 `docs/design/egress/plan.md`(8절).

## 1. 바이트 예산 (화면 시험)

- 시험: `tests/app-e2e/egress-budget.spec.mjs`. 가짜 서버(`helpers/speed-server.mjs` `real:true`)에 양을 실제에 가깝게 키운 지어낸 자료(`speed-real-data.mjs` `budgetTables`)를 끼우고, 홈 → 노트 → 파일(업무 자료) → 사업 관리를 두 바퀴 돈다. 첫 바퀴에는 앱을 켤 때 받는 것도 들어간다.
- 재는 것: 답 **본문** 바이트(압축 전, 머리글 빼고)와 요청 수. 묶음은 표 이름·함수 이름이고 노트 표는 종류별로 나눈다(`app_notes:note`, `app_notes:basket`, 종류 없이 id로 읽으면 `app_notes:id`). 사업 보고 표는 목록(`app_meetings:list`)과 그 밖(홈의 이번 주 보고 등 `app_meetings`)으로 나눈다.
- 상한: `tests/fixtures/egress-budget.json`
  - `first`: 첫 바퀴 묶음별 상한(잰 값 × 1.1).
  - `second_ratio`: 둘째 바퀴 ÷ 첫 바퀴의 상한. 다시 들어올 때 통째로 받지 않게 고친 PR이 자기 표를 넣는다(예: `0.05`).
- 잰 값은 CI 기록의 `EGRESS_BUDGET` 줄에 나온다: 묶음마다 `[첫 바퀴 요청, 첫 바퀴 바이트, 둘째 요청, 둘째 바이트]`.
- 상한을 올릴 때는 PR 본문에 늘어난 까닭을 적는다. 줄었으면 같은 PR에서 낮춘다.

### 1-1. 켜기 예산 (2026-12-29)

- 하루 양은 '앱을 새로 켠 횟수 × 켤 때 받는 양'이 정한다(탭 메모리만 쓰므로 켤 때마다 목록을 처음부터 받는다). 위 시험은 미리 열기가 없던 때 만든 것이라, #5350의 '미리 열기'가 켜기 한 번의 양을 1.5MB → 9.7MB(압축 전, 운영만큼 무거운 가짜 자료)로 늘린 것을 잡지 못했다. 고친 뒤 짧게 켜면 2.5MB, 이어서 보고 있으면 9.4MB다.
- 시험: `tests/app-e2e/egress-start.spec.mjs`. 자료 `helpers/egress-data.mjs`(줄 수는 12/29 운영에서 개수만 잰 값, 글 길이는 어림)로 PC 폭에서 켜기(작은 화면 미리 열기까지) → 메뉴 20곳 한 바퀴. 둘째 바퀴는 위 1절 시험이 본다.
- 상한 `start`: `start` = 켜기, `start_and_round` = 켜기 + 첫 바퀴(잰 값 × 1.1). 자료 전체 읽기가 켜고 `BIG_STAY_MS` 안에 나가도 실패한다. 잰 값은 CI 기록의 `EGRESS_START` 줄.
- 규칙: 목록을 통째로 받는 화면은 `open-ahead.mjs` `BIG_VIEWS`에 넣는다(이어서 보고 있을 때만 맨 뒤에 미리 연다). 다른 화면의 목록 일부만 쓰는 화면은 그 줄만 받는다(예: 사업 화면의 자료 = 보고에 붙은 것만, `readReportDocuments`).

## 2. 정적 문지기 (단위 시험)

- 시험: `tests/egress-static.test.mjs`(세는 법 `tests/egress-static.mjs`). `app/`에서 파일별로 `select=*`가 든 줄(`star`)과 여러 줄 읽기인데 큰 글 칸을 고르는 줄(`body`)을 센다.
- 기준선 `tests/fixtures/egress-static-baseline.json`보다 늘면 실패한다. 줄었으면 `node tests/egress-static.mjs --write`로 같은 PR에서 낮춘다. 받는 양은 그대로인데 읽는 줄만 늘 때는 기준선을 손으로 올리고 까닭을 여기 적는다: `app/note-bodies.mjs` 1(2026-12-26) — 첫 나무 뒤 번호로 받던 제목 없는 노트 글 첫 100개를 목록과 함께 받는다. 받은 글은 다시 묻지 않아 바이트 예산(`egress-budget.spec.mjs`)은 늘지 않는다.

## 3. 운영에서 재기

가짜 자료로 잰 값은 '같은 길에서 전보다 줄었나'만 말해 준다. 실제 양은 Supabase 사용량 화면의 하루 막대로 본다(요청 로그는 오류만 남기므로 세지 않는다).

## 4. 옛 판과 견주기 (도구)

`tests/app-e2e/egress-bench.mjs`: 켜기 → 그대로 두기 → 한 바퀴 → 두 바퀴로 나눠 묶음·메뉴별 요청 수와 KB를 적는다. 옛 판은 `git worktree`로 띄우고 `--origin`만 바꾼다(가짜 서버·자료는 지금 것을 같이 쓴다).
가짜 서버가 주소의 조건을 무시하면 없는 문제가 크게 보인다(12/29: 할 일 화면 1.4MB·홈 조직 기록 170KB는 가짜 서버가 `cs.`·날짜 조건을 무시한 값이었다). 그래서 이 도구와 켜기 예산은 조건을 지키는 `helpers/rest-table.mjs`로 답한다.
