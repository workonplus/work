📱 폰 가능 (앱 코드·시험. DB·Edge 변경 없음 — 03의 DB 함수를 쓴다)

# [나가는 데이터 04] 자료·사업 보고 목록을 한 벌로, 바뀐 줄만 (요청 #4954)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지.
> 설계: `egress-plan.md` 2.4절·4.1절. 기준 커밋 `77a157618`. **앞 PR: 03(목록 판 견주기 틀, DB 적용까지 끝난 뒤).**

## 요청(일상어 요약)

자료실과 사업 보고 화면이 자료 목록 전체를 따로따로, 들어올 때마다·고칠 때마다 다시 받는다. 두 화면이 한 벌을 같이 쓰고, 바뀐 줄만 받게 한다. 보이는 것은 달라지지 않는다.

## 시작

- 03이 main에 들어가고 DB 적용이 끝난 뒤 최신 `main`에서 새 가지.
- 영역: 폴더·목록(03과 같은 줄).

## 원인 (코드로 확인)

- 자료 목록 읽기는 `app/report-list-read.js:30-36` `readDocuments` 하나다. 자료 전부를 24칸(`:12`)으로 1,000줄씩.
- 부르는 곳
  - `app/team.js`: 사업 보고 화면 처음(`:154-161`), `reload`(`:629`), `__KPTU_RELOAD_MEETINGS__`(`:630` — 회의·자료 둘 다 전부), `kptu:documents-changed`(`:855`).
  - `app/library-upload.js`: `luLoadDocuments`(`:923`) — 화면 열기(`:1031`), 올린 뒤(`:553`, `:765`), 자동 정리 뒤(`:2380`), 드라이브 자동 등록 뒤(`:2392`).
- 사업 보고 목록 `readMeetings`(`report-list-read.js:49-52`)도 전 줄. 시각을 직접 고르지 않은 줄은 회의록 전문을 더 받는다(`:38-47`).
- 사업 나무: `app/project-catalog.js:32`(`select=*`), `app/team.js:142`·`:145`·`:159`·`:629`(화면마다 `app_spaces` 전부), 홈은 들어올 때마다 강제로 다시(`app/journal.js:1243`).
- 이슈 실측: 자료 목록 하루 51요청·4만 줄.

## 고칠 것

1. `readDocuments` → 03의 저장소 목록 `documents`로 읽는다.
   - 돌려주는 모양·순서(`document_date` 내림차순, 빈 값 뒤 → `created_at` 내림차순 → `id`)는 그대로.
   - 칸이 거절되면 `select=*`로 다시 읽는 지금 길은 '예전 길'로 남긴다.
2. `readMeetings` → 목록 `meetings`.
   - 회의록 전문 붙이기(`addTimeText`)는 **지문이 바뀐 줄만** 다시 받는다(줄 id → {지문, 전문 앞부분}을 탭 메모리에). 붙이는 값·판정(`storedTimeIsSet`)은 그대로.
   - 전문을 '앞부분만' 받게 줄이는 일은 09에서 한다. 여기서는 되풀이만 없앤다.
3. 사업 나무 → 목록 `spaces`.
   - 새 `readSpaces(api, workspaceId)`를 `report-list-read.js`에 두고, `team.js`의 네 곳과 `project-catalog.js`의 `fetchSpaces`가 그것을 쓴다.
   - `project-catalog.js`의 주인 거르기(`owner_id`)는 받은 줄에서 한다.
   - `force:true`(홈)는 '판을 다시 묻기'가 된다. 판이 같으면 줄을 다시 받지 않는다.
4. 두 화면이 같은 줄 객체를 나눠 갖지 않는다(저장소가 복사본을 준다). `team.js`·`library-upload.js`의 다시 읽기 부름은 그대로 두고, 그 부름이 싸지는지만 본다. `team.js`에서 고치는 것은 3의 네 곳뿐이다.

## 하지 않을 것

- 목록 칸 줄이기, 화면 그리기·거르기·순서 규칙, 올리기·고치기 저장 길.
- `team.js:128-133` `loadAll`(부르는 곳 없음) 지우기 — 범위 밖 발견사항으로만 적는다.
- 자료 고치기 저장 답의 `select=*`(09).

## 겹치는 파일·PR

- `app/report-list-read.js`, `app/project-catalog.js`, `app/team.js`(네 줄): 열린 PR 가운데 고치는 것 없음.
- `app/library-upload.js`는 고치지 않는다.

## 완료 기준(자동 시험)

1. 단위 시험(가짜 서버가 요청을 센다)
   - 자료실과 사업 보고가 같은 때 읽음: 자료 전부 읽기는 **한 번**.
   - 자료 하나를 고친 뒤 두 화면이 다시 읽음: 판 + 지문 한 칸 + 그 줄 하나. 자료 전부 읽기 0번(**고치기 전 2번**).
   - 회의 하나가 바뀜: 그 줄의 전문만 다시.
   - 사업 나무 `force` 읽기, 바뀐 것 없음: 판 요청 하나.
   - 지문 없는 서버: 지금과 같은 요청·같은 답.
2. `tests/fixtures/egress-budget.json` `second_ratio`에 `app_documents`, `app_meetings`, `app_spaces` = `0.05`(고치기 전 실패·고친 뒤 통과).
3. 자료실·사업 보고·사업영역 화면의 기존 시험 통과. 정적 문지기: `app_documents`·`app_meetings` 전 줄 읽기가 `report-list-read.js` 밖에 새로 생기지 않음.
4. 바꾼 동작 시험은 로컬 `--repeat-each=5`.

## 배포 (CC)

- Pages 배포만. 되돌리기: 이 PR을 되돌린다.

## 보고에 넣을 것

- 예산 시험 전후(자료·회의·사업 나무의 첫 방문 / 둘째 방문 바이트).
- 범위 밖 발견사항: `loadAll`, 그 밖에 자료 전부를 따로 읽는 곳이 보이면 위치.

## 크기

보통.
