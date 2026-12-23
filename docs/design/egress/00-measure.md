📱 폰 가능 (시험·도구만. 앱 코드·DB·Edge 변경 없음)

# [나가는 데이터 00] 재는 틀: 바이트 예산 시험과 정적 문지기 (요청 #4954)

> 지시서 초안. CC가 채울 것: 요청 원문(채팅에서 그대로), 시작 가지 이름.
> 설계 전체: `egress-plan.md` 8절. 기준 커밋 `77a157618`.

## 요청(일상어 요약)

나가는 데이터를 줄이는 고침이 이어진다. 고친 뒤 다시 늘어나면 자동 검사가 잡도록, 앱이 서버에서 받는 양을 재는 시험을 먼저 만든다.

## 시작

- 최신 `main`에서 새 가지.
- 다른 PR을 기다리지 않는다. 뒤의 PR(01~11)이 이 틀에 자기 시험을 더한다.

## 지금 있는 것 (확인함)

- '운영과 비슷한 양' 가짜 서버: `tests/app-e2e/helpers/speed-server.mjs`(`installSpeedServer(page, {real:true})`)와 `speed-real-data.mjs`(노트 1,250·업데이트 140·자료 2,300·연결 줄 3,400·사진 600).
- 이 서버는 요청 **수**만 센다(`speed-server.mjs:38` `state.counts`). 답 **바이트**는 세지 않는다.
- 요청 수 시험의 본보기: `tests/app-e2e/home-request-count.spec.mjs`, `tests/app-e2e/photo-thumbs-cache.spec.mjs`(바이트도 셈).

## 만들 것

1. **답 바이트 세기** — `speed-server.mjs`
   - 답을 돌려줄 때 본문 바이트(`Buffer.byteLength`)를 주소 묶음별로 더한다: `state.bytes[묶음]`.
   - 묶음 = 표 이름(`/rest/v1/app_notes` → `app_notes`), 함수 이름(`rpc/…`, `functions/v1/…`). 같은 표라도 `kind=eq.note`와 `kind=eq.basket`은 나눈다.
   - 구간을 끊어 읽는 도우미: `take()` → 지금까지의 `{counts, bytes}`를 돌려주고 비운다.
   - 지연·답 내용은 바꾸지 않는다(기존 속도 시험이 그대로 통과해야 한다).

2. **가짜 자료를 실제 줄 크기에 가깝게** — `speed-real-data.mjs`
   - 자료 줄: 목록 24칸이 다 있고 줄당 약 0.9KB(설명·태그·분류 메모·옛 파일 기록에 지어낸 글).
   - 노트 줄: `metadata`·`attachments`·`props`에 지어낸 값(줄당 약 0.8KB), 글 `raw_text` 약 700자.
   - 업데이트 수를 140 → 1,200으로, 노트 폴더 12 → 400(JSON 칸 포함).
   - 모두 지어낸 값. 실제 이름·단체·업무 내용 금지.
   - 기존 시험이 개수에 기대고 있으면(REAL_COUNTS를 읽는 시험) 새 묶음을 따로 만든다(`budgetTables()`), 기존 것은 그대로 둔다.

3. **바이트 예산 화면 시험** — 새 `tests/app-e2e/egress-budget.spec.mjs`
   - 길: 홈 → 노트 → 자료실 → 사업 보고 → (첫 방문 끝, `take()`) → 홈 → 노트 → 자료실 → 사업 보고 → (둘째 방문 끝, `take()`).
   - 각 화면은 '다 그려졌다' 신호를 기다린다(기존 속도 시험 `speed-all-menus.mjs`의 기다림을 쓴다). 시간으로 기다리지 않는다.
   - 예산 파일 `tests/fixtures/egress-budget.json`:
     ```json
     {"first": {"total": 0, "app_documents": 0, "app_notes:note": 0, "app_notes:basket": 0, "app_note_folders": 0},
      "second_ratio": {}}
     ```
     - `first`: 첫 방문의 묶음별 상한(바이트). **이 PR에서는 지금 잰 값 × 1.1**로 채운다.
     - `second_ratio`: 둘째 방문 ÷ 첫 방문의 상한. **이 PR에서는 비워 둔다.** 목록 PR(03~06)이 자기 묶음을 `0.05`로 넣는다(고치기 전 실패·고친 뒤 통과).
   - 실패 글에는 묶음 이름, 잰 값, 상한만 적는다.
   - 폰 폭(412) 한 번만 돈다(양이 같으므로).

4. **정적 문지기** — 새 `tests/egress-static.test.mjs` + 기준선 `tests/fixtures/egress-static-baseline.json`
   - `app/`(legacy·외부 라이브러리 폴더 제외)에서 센다.
     - `select=*`가 든 줄 수(파일별)
     - 여러 줄 읽기(주소에 `id=eq.`가 없음)인데 `raw_text`·`doc`·`extracted_text`·`transcript_text` 가운데 하나를 고르는 줄 수(파일별)
   - 기준선보다 **늘면 실패**, 줄면 기준선을 같은 PR에서 낮춘다(글자 크기 기준선과 같은 방식).
   - 주석 줄은 세지 않는다.

5. **시험 고르기** — `scripts/ci/e2e-select.mjs` `SCREEN_SPECS`
   - 아래 파일을 고치면 `egress-budget.spec.mjs`가 돈다: `app/report-list-read.js`, `app/basket-data.js`, `app/note-folders-data.js`, `app/library-folder-data.js`, `app/view-first-reads.mjs`, `app/list-sync.mjs`(03에서 생김), `app/diary-onedrive.js`.
   - `tests/ci-e2e-select.test.mjs`에 그 경우의 시험을 넣는다.

6. **문서** — 새 `docs/design/egress-budget.md`(짧게): 재는 길, 예산 파일 뜻, 기준선 낮추는 법, 운영에서는 사용량 화면의 하루 막대로 잰다는 것.

## 하지 않을 것

- `app/` 코드 변경(특히 `runtime-client.js` — 첫 화면 사슬이라 전체 시험이 돈다).
- 기존 속도 시험의 단언 변경.
- 운영 접근.

## 겹치는 파일·PR

- `tests/app-e2e/helpers/speed-server.mjs`, `speed-real-data.mjs`: 열린 PR 가운데 고치는 것 없음(확인: #4985·#4974·#4978·#4993·#4952·#4234·#4316·#4162).

## 완료 기준

- `egress-budget.spec.mjs` 통과(지금 코드에서, 로컬 `--repeat-each=5`로 5/5).
- `egress-static.test.mjs` 통과.
- 기존 `speed-*.spec.mjs`, `home-request-count.spec.mjs` 그대로 통과.
- PR 본문에 **지금의 묶음별 첫 방문·둘째 방문 바이트 표**를 싣는다(뒤 PR의 '고치기 전' 값이 된다).

## 보고에 넣을 것

- 묶음별 바이트 표(첫 방문 / 둘째 방문 / 요청 수).
- 재다가 보인 이상한 읽기(범위 밖 발견사항으로).

## 크기

작음.
