# '한 줄' 기록을 새로 만들지 않기 (2026-12-29 사용자 결정, 요청 #5412)

사업 기록 한 줄과 사업 보고의 '한 줄 업데이트'를 **새로 만드는 길**을 없앤다. 이미 쓴 기록은 지우지 않고 전처럼 보인다. 사업 보고 쓰기는 그대로다.

## 부르는 곳(전수 확인)

| 길 | 있던 곳 | 지금 |
| --- | --- | --- |
| 업데이트에서 사업을 고르면 저절로 한 줄 | `app/update-places.js` `addBusinessRecord`(글 저장·파일만 저장 두 곳) | 없앰. 업데이트와 사업 연결은 그대로 |
| 사업 보고 '2) 주요 사업·회의결과'의 [+ 쓰기]·[+ 다른 사업에 쓰기] | `app/biz-detail-window.js` | 없앰. 줄 메뉴(수정·빼기·기록 열기·삭제)는 그대로 |
| 위 둘이 부르던 저장 함수 | `app/business-now-data.js` `saveBusinessRecord` | 없앰 |
| 사업 보고 [한 줄 업데이트] 창 | `app/report-oneline.js`·`report-oneline-model.mjs`, `app/team.js` `openOnelineEntry`(12/15부터 부르는 단추 없음) | 파일·함수·모양 모두 없앰 |
| AI 연결 `business_record_add` | `mcp-read` → DB `web2_business_record_add` | 도구 없앰. 옛 이름(`web2_` 붙은 것도)으로 부르면 `CLOSED`로 답하고 저장하지 않음 |
| 텔레그램 봇 `사업 이름` + 다음 줄 내용, `사업` 뒤 고르고 쓰기, 옛 단추 | `_shared/tg-bot/features/records.mjs` | 저장하지 않고 `보고`를 알려 줌. `사업 이름`(진행 상황 보기)은 그대로 |
| 그 밖(소식·일기 기억할 일·원장·주간보고) | 표의 출처 이름(`feed`·`memorable`)만 있고 부르는 화면 없음 | — |

읽는 곳(사업요약표·주요 사업 창·돌아보기·그날 줄·원장 자동 기록·AI 연결 `project_status`·`record_get`·백업·휴지통)은 바꾸지 않았다.

## 서버도 거절(`20270116000000_no_one_line`)

- `app_mcp_write`에서 `web2_business_record_add` 갈래를 뺀다(`NOT_ALLOWED`). 앞 판은 `20270110001000`의 본문이고 다른 갈래는 그대로다.
- `app_business_records`의 넣기 권한을 로그인 사용자에게서 거둔다. 읽기·고치기·휴지통은 그대로.
- `app_meetings`에 칸 `oneline`을 새로 넣거나 다른 칸을 `oneline`으로 바꾸면 거절한다(`REPORT_ONELINE_CLOSED`). 이미 `oneline`인 보고는 고치고 지우고 되살릴 수 있다.
- 쓰기 기록 표의 도구 이름 검사 목록·문지기 목록의 옛 이름은 둔다(지난 기록이 그 이름을 쓴다).

## 차례

어느 쪽이 먼저여도 깨지지 않는다.

- 웹이 먼저: 새 화면은 만드는 길이 없을 뿐, 서버는 전과 같다.
- DB가 먼저(옛 화면·옛 Edge가 남은 동안): 업데이트 저장은 그대로 되고 덤이던 한 줄만 조용히 안 생긴다(옛 코드가 실패를 던지지 않음). 옛 [+ 쓰기]는 '저장하지 못했어요', 옛 봇·AI 연결은 '이 연결로는 할 수 없어요'.

`app_mcp_write`를 다시 만드는 다음 migration은 이 파일의 본문을 원문으로 삼는다.

## 재발 방지 점검 (docs/design/regression-checklist.md)

- 5 깜박임: 주요 사업 창의 빈 줄 높이를 자리 줄과 같게 둠(`biz-week-no-shift.spec.mjs`).
- 7 저장: 업데이트 저장 요청이 셋에서 둘로 줄고 결과는 같음(`update-window.test.mjs`).
- 8 휴지통: 이미 쓴 줄의 삭제·되돌리기 그대로(`biz-detail-row-delete.spec.mjs`, `mcp-claude-write-db.test.mjs`).
- 12 화면 말: 봇·AI 연결의 거절 글은 무엇이 없어졌고 저장하지 않았음을 적는다.
- 13 확인 공백: 실제 AI 대화·텔레그램에서의 답은 사람 확인.
