# AI 연결: 한 줄 더하기 = 그날 일기의 '오늘 한 일' (사용자 결정 2026-12-29)

앞 설계는 `mcp-claude-write.md`(도구·문지기·기록)와 `day-merge.md`(홈 '오늘 한 일' = 그날 일기)다. ★DB 적용 CC★ `20270110001000_mcp_day_line_to_diary`, ★Edge CC★ `mcp-read`·`tg-bot`(앞뒤 상관없음). 2026-12-12부터 홈 '오늘 한 일'의 원본은 그날 일기인데(`app/journal-data.js`, `20261213020000`), `web2_work_line_add`는 옛 kind `work` 행에 적어 홈에 보이지 않았다.

- **적는 곳**: 그날 일기 글 맨 끝. 모양은 홈의 줄 더하기(`app/day-lines-model.mjs` `plainApply`·`docAppend`)와 글자 하나까지 같다(DB 시험이 앱 함수 결과와 견줌). 일기가 없으면 새 일기, 사진만 있으면 그 줄이 글이 되고, 서식 글은 뒤에 본문 문단 하나. 있던 글·서식·사진은 다시 만들지 않는다.
- **동시에**: 행을 잠그고 읽어 더한다. 같은 때 다른 기기가 그날 일기를 먼저 만들면(하루 1행) 다시 읽어 그 뒤에 붙인다. 판(`updated_at`)이 바뀌므로 옛 판을 든 홈·일기 화면의 저장은 지금 규칙대로 다시 읽고 합친다.
- **두 번 보냄**: 10분 안에 이 도구가 같은 날 더한 같은 줄이 아직 글에 있으면 더하지 않고 `already: true`(기록은 `read` 1행). 그 뒤 같은 줄은 새 줄로 더한다.
- **상한**: 줄 300자, 일기 글 20,000자(`BAD_INPUT_DAY_FULL` → 화면 코드 `DAY_FULL`). 하루 50줄은 옛 행의 규칙이라 없다.
- **읽기**: `record_get` kind `work`는 그날 일기의 줄(코드 이름 `work`는 도구 약속이라 그대로). `day_list`·`day_get`은 옛 행을 읽지 않고 `work_line_count`·`work_lines`를 뺐다(일기 본문에 같은 줄이 있다).
- **되돌리기**: 기록 종류는 그대로 `work`. 대상이 일기면 더하기 전 글·서식으로(새로 만든 날은 행을 지우되 그사이 사진이 붙었으면 글만 비움), 옛 행이면 지금처럼. 옛 행의 줄이 이미 일기로 옮겨졌으면 `CHANGED`로 거절한다.
- **옛 행**: 지우지도 고치지도 않는다. 옛 자리에 남아 홈에 안 보이는 줄의 개수는 `docs/design/sql/20270110001000_old_day_lines.count.sql`(내용 없음). 일기로 옮길지는 사용자에게 따로 묻는다.

## 재발 방지 점검 (docs/design/regression-checklist.md)

- 7 저장: RC7-07(판 비교) — 행을 잠그고 판을 바꾼다. 저장한 것이 화면에 보임 — `home-ai-day-line.spec.mjs`(폰 412·PC 1280).
- 8 휴지통·지우기: 되돌리기만 지운다(그 줄이 만든 일기 행, 사진이 붙었으면 남김).
- 12 화면 말: 도구 설명 '오늘 한 일'(`mcp-write.test.mjs`).
- 13 확인 공백: 실제 AI 대화에서 적고 홈에 보이는지는 사람 확인.

## 다른 DB 변경과의 차례

- '업무 자료 올리기'(`20270110000000_mcp_library_add`, #5396)와 겹치는 함수가 없다. 그쪽은 `app_mcp_write_ext_tools`·`app_mcp_write_ext`·`app_mcp_write_undo_ext`, 여기는 `app_mcp_write`·`app_mcp_write_undo`·`app_mcp_day_list`·`app_mcp_day_get`을 다시 만든다. 어느 쪽이 먼저 들어가도 된다.
- 뒤에 이 넷을 다시 만드는 migration은 `20270110001000`의 본문을 원문으로 삼는다.
