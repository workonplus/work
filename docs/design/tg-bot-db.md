# 텔레그램 봇 DB 바탕 (TGBOT-2-db)

📱 폰 가능 — DB 설계와 Edge(core)가 부를 함수 약속. 적용은 커맨드센터가 승인형 DB workflow로 한다(AGENTS.md 6·7절).

- migration: `supabase/migrations/20261226000000_tg_bot_db.sql` + 짝 5개(`docs/20261226000000_tg_bot_db.*`)
- 원본 설계: [tg-bot-commands.md](tg-bot-commands.md), 나란히 만드는 약속: [tg-bot-build.md](tg-bot-build.md) 2절
- 이 문서의 이름은 모두 가짜다.

> **5판(2026-12-24, 모은 갈래 `side/tg-bot-db-all`)**: 4판에서 달라진 것 — 자동 잠금된 연결은 `link_find`가 `LOCKED`(번호는 남겨 둠, 칸 `locked_at`), `app_tg_bot_status()` 답에 `locked`, `tgb_undo`가 습관·식물 기록도 되돌림(생활 migration이 채움), 봇 하루 읽기 상한 300.
> 4판(2026-12-24 07:45, 확정 — 로컬 PostgreSQL 시험 통과한 모양)**: 3판에서 달라진 것 — `tgb_google_gate`가 `{op}`와 `{mode, what, action}` 둘 다 받음, `tgb_undo`가 `day` 칸을 받고 `habit`·`plant_record`는 `NOT_READY`, `message_find` 답에 `created_at`·`now`, 단추 동작 이름에 점 셋까지.
> 3판(2026-12-24 07:20) — 보안 검토와 다른 갈래 PR(#5066~#5069)에 맞췄다. 맨 아래 '바뀐 이름'을 먼저 볼 것. 2판에서 달라진 것: `tgb_google_gate` 입력은 `{op}`, `tgb_undo`가 `report`도 받음, 봇 줄 스위치는 SQL로만(연결·끊기 함수가 켜고 끄지 않음), 기록 종류 `google_task`·`google_event` → `google` 하나.

## 0. 한눈에

| 누가 | 무엇으로 | 부르는 것 |
| --- | --- | --- |
| core(Edge `tg-bot`), 위임 열쇠를 얻기 전 | 서버 키(`service_role`) | 3절의 `public.app_tg_bot_*` 함수만. **표를 직접 읽고 쓰지 않는다**(봇 표에는 `service_role` 권한도 없다) |
| core·기능 모듈, 위임 열쇠를 얻은 뒤 | 봇 연결의 위임 열쇠 | 기존 읽기 도구 `public.app_mcp_*`, 쓰기 입구 `public.app_mcp_write(도구, 입력)` |
| 앱 설정 화면(또는 화면의 일반 로그인 열쇠를 그대로 넘겨받은 Edge) | 일반 로그인(위임 열쇠 거절) | 4절 `public.app_tg_bot_status()`·`app_tg_bot_code_start(종류)`·`app_tg_bot_unlink()` |

- 서버 키 함수가 다루는 것: 묶인 번호 찾기, 중복 막기, 단추, 기다리는 답, 잠깐 맡는 글, 봇이 보낸 메시지 표, 갱신 열쇠 줄. **기록 표는 서버 키로 읽거나 쓰지 않는다.**
- 갱신 열쇠는 Edge가 잠근 암호문만, 따로 둔 표(`app_tg_bot_keys`: RLS 켬·정책 없음·API 역할 권한 없음)에 둔다. 암호문을 돌려주는 함수는 서버 키 전용 `app_tg_bot_key_take` 하나뿐이다. 접근 열쇠는 저장하지 않는다.

## 1. 봇 연결 줄 (`app_mcp_clients.kind = 'bot'`)

- `kind`에 `bot`을 더한다. 봇 줄도 **SQL로만** 넣는다(자동 등록 없음): `client_key = 'tgbot'`, `kind = 'bot'`, `enabled = false`, 읽기 영역 6칸 `true`(사용자 결정 D-B4), `write_on = false`, `photo_on = false`(제약). 작업공간마다 봇 줄은 하나.
- **봇 줄과 스위치는 SQL로만**: 줄 넣기와 `enabled`·`write_on` 켜기는 운영에서 SQL로 한다(초기값 둘 다 꺼짐 — 끊기가 실제로 도는 것을 확인한 뒤 켠다). `redirect_uri`는 Auth에 등록한 값과 글자까지 같아야 한다(값은 파일에 쓰지 않는다). `app_tg_bot_link_save`·`app_tg_bot_unlink`는 이 스위치를 켜거나 끄지 않는다.
- **운영자 작업공간 전용(서버 판정)**: 봇은 운영자 기능 표에 `tg_bot` 줄이 있는 작업공간에서만 움직인다(줄은 SQL로만, `app_my_features()`가 돌려주므로 화면도 이 값으로 메뉴를 정한다). 읽기·쓰기 문지기는 봇 연결에 이 줄을 요구하고(`NOT_ALLOWED`), 3·4절 함수는 `tg_bot` 줄과 봇 연결 줄이 둘 다 있어야 한다(없으면 `OFF`·`NOT_ALLOWED`·`available: false`). 줄을 지우면 곧바로 멈춘다.
- 이 migration은 그 이름을 받을 수 있게만 한다: 기준은 `20261225020000_slim_users_ai_off`가 넓힌 24개(`ai_on`·`full_app` 포함) → 25개. 그래서 그 migration **뒤에** 적용한다.
- 끊기: `app_tg_bot_unlink()`(끊은 시각 + 열쇠·짝·단추·기다리는 답·맡은 글 비움) 또는 설정 화면의 기존 [이 연결 끊기](`revoked_before`). 어느 쪽이든 위임 열쇠는 문지기에서 `DISCONNECTED`, 3절 함수는 `OFF`.

### 문지기: 봇 연결이 부를 수 있는 도구(서버가 강제)

| 묶음 | 봇 연결에 열림 | 봇 연결에 닫힘(`NOT_ALLOWED`) |
| --- | --- | --- |
| 읽기 도구(`app_mcp_gate`) | 기존 읽기 도구 21개 모두(영역 스위치·운영자 기능·앱 잠금 그대로) + 읽기 `tgb_*` | — |
| 쓰기 도구(`app_mcp_write_gate`) | `web2_record_get`, `web2_note_create`, `web2_note_edit`, `web2_update_create`, `web2_update_edit`, `web2_trash`, `web2_work_line_add`, `web2_org_record_add`, `web2_org_record_edit`, `web2_business_record_add`, `web2_business_record_edit`, `web2_attach_file`, `web2_attach_drive_file`, `web2_family_line_set` + 쓰기 `tgb_*` | `web2_ledger_add`, `web2_ledger_supersede`, `web2_call_edit`, 텔레그램 보내기 아홉(`web2_tg_*`), 사진 도구 |

- 봇이 아닌 연결(일반·사진)에는 `tgb_*`가 모두 `NOT_ALLOWED`이고 `app_mcp_write_tools()` 답의 `tgb`도 거짓이다.
- `tgb_commitment_close`(지난 약속 [지킴]·[됐어]의 봇 판)는 자리만 있고 **서버 스위치로 닫혀 있다**: 문지기가 운영자 기능 표의 `tgb_commitment_close` 줄을 요구하는데, 지금은 그 이름을 표가 받지 않으므로 누구에게도 열리지 않는다(`NOT_ALLOWED`). 열려면 CC·사용자 확인 뒤 이름을 더하는 migration과 줄 넣기가 따로 필요하다.
  - **2026-12-24 사용자 결정으로 연다**: `20261226060000_tgb_commitment_close_open`이 그 줄을 뺀다(아래 13절). 바탕 migration 글자는 그대로 두고 뒤 migration이 함수를 다시 만든다.
- 상한(연결마다 따로 — 사실: `20261217180000`부터 `(작업공간, client_key)` 기록만 센다. 봇은 Claude 몫을 깎지 않는다)
  - 쓰기: 1분 10번·하루 100번(모든 연결 같음). `tgb_google_gate`의 쓰기도 여기에 든다.
  - 읽기: 일반 연결 1분 20번·하루 300번 그대로, **봇 연결은 1분 60번·하루 300번**(하루 몫은 일반 연결과 같다). 읽기 `tgb_*`·`tgb_google_gate`의 읽기가 여기에 든다. 예약은 Edge가 `app_tg_bot_alerts_wake()` 목록(깰 시각이 된 사람)만 돌려 알림이 쓰는 읽기는 하루 40번 안팎이다(전체를 5분마다 돌리면 288번이라 처음에는 3,000으로 제안했었다). 1분 60번은 목록 넘기기 한 번에 읽기 1~2번이 들어서다.

### 기능 갈래가 쓸 문지기 (6~10번 작업자)

- 쓰기 `tgb_*` 함수 첫 줄: `v_ws := private.app_mcp_write_gate('tgb_…');`
- 읽기 `tgb_*` 함수 첫 줄: `v_ws := private.app_mcp_tgb_read_gate('tgb_…');` (`returns uuid` = 작업공간)
- **읽기 도구 이름으로 `app_mcp_write_gate`를 불러도 된다** — 안에서 이름으로 갈라 읽기 문지기로 넘긴다(읽기 기록·읽기 상한, 쓰기 스위치와 무관). 그러니 모두 `app_mcp_write_gate`로 써도 맞다.
- 쓰기 도구는 저장 뒤 `private.app_mcp_write_note(ws, 도구, 종류, 대상 id, 날짜, 동작, 이전 값, 글자 수 전, 글자 수 후, 판)`. 기록 표가 받는 값:
  - 도구: 2절의 `tgb_*` 모두
  - 종류: 기존 열 개 + `alert`·`commitment`·`document`·`reading`·`habit`·`plant`·`plant_record`·`report`·`google`
  - 동작: 기존 열두 개(`read`·`create`·`edit`·`trash`·`append`·`attach`·`supersede`·`find`·`send`·`prepare`·`confirm`·`cancel`) + `set`·`mark`·`close`·`add`·`undo`
- `[되돌리기]`가 되게 하려면 만들기 기록을 `동작 = 'create'`, `대상 id`, `판(after_version)`으로 남긴다(2절 `tgb_undo`).

## 2. `tgb_*` 도구 (입구 `public.app_mcp_write('tgb_…', 입력)`, 답 `{"result": {...}}`)

`private.app_mcp_write_ext_tools()`·`app_mcp_write_ext()`를 이번 한 번만 다시 만들어 아래 26개를 고정 `case`로 잇는다. 2-db가 만든 넷을 뺀 22개는 문지기를 지난 뒤 `NOT_READY`(SQLSTATE `PT503`)를 올리는 자리다. 기능 갈래는 자기 함수 `private.app_mcp_w_<도구>(p_args jsonb) returns jsonb`(INVOKER, `search_path ''`)만 `create or replace` 한다 — **이름은 도구 이름을 그대로 붙인 것으로 확정**(예: `private.app_mcp_w_tgb_reading_add(jsonb)`, `private.app_mcp_w_tgb_report_add(jsonb)`, `private.app_mcp_w_tgb_alert_time_set(jsonb)`). 자리 함수 원문에는 `NOT_READY` 글자가 들어 있다.

| 갈래 | 읽기 | 쓰기 |
| --- | --- | --- |
| 2-db(구현함) | `tgb_names_find`, `tgb_recent_targets` | `tgb_undo`, `tgb_google_gate`(읽기·쓰기 둘 다) |
| 6-alerts | `tgb_alerts_get`, `tgb_alerts_due`, `tgb_waiting_list`, `tgb_meeting_brief` | `tgb_alerts_set`, `tgb_alert_time_set`, `tgb_alert_mark`, `tgb_commitment_close`(바탕·알림까지는 닫힘, 060000에서 열림) |
| 7-browse | `tgb_library_list`, `tgb_library_find`, `tgb_library_file`, `tgb_note_folders`, `tgb_notes_list`, `tgb_note_open` | `tgb_library_file_add` |
| 8-capture | — | `tgb_reading_add` |
| 9-life | `tgb_habits_week`, `tgb_plants_list` | `tgb_habit_set`, `tgb_plant_add`, `tgb_plant_record_add` |
| 10-reports | — | `tgb_report_add` |

### `tgb_names_find` (읽기)
입력 `{"kind": "org"|"business"|"meeting", "query": "가상지부", "limit": 6}`(`limit` 1~10, 기본 6) → `{"result": {"ok": true, "kind": "org", "exact": [{"id","name"}], "near": [{"id","name"}], "more": false}}`. `exact` = 빈칸·대소문자 무시하고 같은 이름, `near` = 낱말이 든 이름(이름순). 회의는 칸마다 `day`(한국 날짜)가 더 있고 최근 것부터. 휴지통에 든 것은 뺀다. 새로 만들지 않는다.

### `tgb_recent_targets` (읽기)
입력 `{"limit": 6}` → `{"result": {"ok": true, "orgs": [{"id","name"}], "businesses": [{"id","name"}], "plants": [{"id","name"}]}}` — 가장 최근에 기록한 순서. 식물 = 생활 › 식물 폴더(와 그 아래 폴더)의 노트, 잠근 폴더는 뺀다.

### `tgb_undo` (쓰기 — 사용자 결정: 방금 만든 것만·10분)
입력 `{"kind": "note"|"update"|"org_record"|"business_record"|"report", "id": "<만든 기록 id>", "version": "<선택>", "day": "<선택>"}` → `{"result": {"ok": true, "kind", "id", "action": "undo"}}`
- **이 연결이** 10분 안에 `create`로 남긴 기록만(호출 기록의 종류·대상 id·`after_version`으로 찾음). 없거나 10분이 지났거나 다른 연결·앱이 만든 것이면 `NOT_FOUND`.
- 만든 뒤 고쳤으면(지금 `updated_at`이 기록의 `after_version`과 다르면) `CHANGED`. 두 번째 되돌리기도 `CHANGED`. 휴지통으로 보낸다(삭제를 가로채는 트리거 길 — 완전 삭제 아님, 앱 휴지통에서 되살릴 수 있음). `report` = `app_meetings` 한 건.
- `version`·`day`는 받기만 한다(판은 서버의 호출 기록으로 본다 — 봇이 준 값을 믿지 않는다).
- **습관·식물(`habit`·`plant_record`)**: 바탕 판에서는 `NOT_READY`이고, 생활 migration(`20261226040000`)이 같은 서명으로 다시 만들어 채운다(바탕 원문 해시 확인 뒤, rollback은 바탕 원문으로). 생활 기능(`life`)이 켜진 작업공간만.
  - 습관 '했음'(했다·근력·음주): 입력 `{kind:'habit', id:<습관 id>, day:'YYYY-MM-DD'}`. 봇이 **방금 새로 체크한 줄**(기록 동작 `set`)만 — 앱에서 체크를 푸는 것과 같이 그 날짜 줄을 지운다(이 표에는 휴지통이 없다). 앱이 먼저 체크해 둔 날, [더하기]·[바꾸기]로 고친 줄은 되돌리지 않는다.
  - 습관 기록 줄(거리·식사): 입력 `{kind:'habit', id:<기록 줄 id>}`. 봇이 방금 더한 줄(`create`·`add`)을 휴지통으로(`deleted_at`).
  - 식물 기록 줄: 입력 `{kind:'plant_record', id:<기록 줄 id>}`. 봇이 방금 만든 줄(`create`)을 휴지통으로. 같은 날 줄에 붙여 쓴 것(`append`)은 되돌리지 않는다.
  - 공통: 이 연결이 남긴 기록만·10분·그 뒤 바뀌었으면 `CHANGED`, 없으면 `NOT_FOUND`.
- 고치기·붙이기·휴지통의 되돌리기는 봇에 없다(앱에서). `reply.record.undo = {tool: 'tgb_undo', args: {kind, id}}`. 되돌리게 하려면 만들기 기록을 `write_note(…, 종류, 대상 id, …, 'create', …, after_version = 그 줄의 updated_at)`으로 남긴다.

### `tgb_google_gate` (할 일·일정 길의 문지기 — 5-google·core)
구글 열쇠를 서버 키로 읽기 **전에** 봇 위임 열쇠로 부른다. 통과해야만 서버 키를 쓴다.
입력 `{"op": "read"|"write"}` 또는 `{"mode": "read"|"write", "what": "task"|"event", "action": "create"|"edit"|"undo"}`(`what`·`action`은 선택, 읽기에는 `action` 없음) → `{"result": {"ok": true, "op", "user_id": "<열쇠의 사용자>", "workspace_id"}}`
- `read`: 읽기 기록(도구 이름 `tgb_google_read`)·읽기 상한. `write`: 봇 쓰기 목록·쓰기 스위치·쓰기 상한·쓰기 기록(종류 `google`, 동작 = `action` 또는 `edit`, 내용 없음).
- 봇 연결이 아니면 입력을 보기 전에 `NOT_ALLOWED`. 사용자는 이 답의 `user_id`(Auth가 확인한 열쇠의 주인)만 쓴다. 지우기 동작은 없다.

## 3. core가 부르는 서버 전용 함수 (`service_role`만)

모두 `public` 스키마, `SECURITY DEFINER`, `search_path ''`. `POST /rest/v1/rpc/<이름>` + 서버 키. 입력 모양이 틀리면 `BAD_INPUT`(`22023`) 예외, 그 밖은 **`status` 값**으로 답한다.

- `…_hash` = 무작위 값의 SHA-256 소문자 16진수 64자. 원문은 DB에 넣지 않는다.
- `…_ct` = 암호문, 16~8,000자, `^[A-Za-z0-9+/=_.:-]+$`.
- `p_workspace_id`는 `link_find`가 준 값만. 함수마다 그 작업공간 연결이 지금 켜져 있는지 다시 본다(아니면 `OFF`).

### 3.1 동의·짝짓기
| 함수 | 언제 | 답 |
| --- | --- | --- |
| `app_tg_bot_code_take(p_kind text, p_code_hash text)` | `p_kind` `'oauth'`: 되돌아올 주소에서 `state` 확인. (`'pair'`는 아래 `pair_claim`이 한다) | `{"status":"ok","user_id","workspace_id"}`(한 번만) · `{"status":"NONE"}` |
| `app_tg_bot_link_save(p_user_id uuid, p_client_id text, p_refresh_ct text)` | 코드를 열쇠로 바꾼 직후. `p_user_id`는 받은 위임 열쇠를 Auth로 확인한 사용자 — `code_take`가 준 `user_id`와 같은지 core가 먼저 본다 | `{"status":"ok","workspace_id"}` · `{"status":"NOT_ALLOWED"}`(주인 작업공간이 하나가 아님·봇 줄 없음) |
| `app_tg_bot_pair_claim(p_code_hash text, p_tg_user_id bigint, p_tg_chat_id bigint)` | 봇 방에서 `/start <코드>` | `{"status":"ok","workspace_id"}` · `{"status":"NONE"}`(없음·10분 지남·이미 씀·동의 전) · `{"status":"TAKEN"}`(그 텔레그램 사람이 다른 작업공간에 묶임) |

- 코드 만들기는 4절 `app_tg_bot_code_start`(일반 로그인만)이다. **서버 키로는 코드를 만들 수 없다.**
- `link_save`는 열쇠 줄을 새로 쓰고(판 1부터) 텔레그램 번호를 비운다(다시 짝짓기). 봇 줄의 스위치는 건드리지 않는다.

### 3.2 메시지마다
| 함수 | 답 |
| --- | --- |
| `app_tg_bot_link_find(p_tg_user_id bigint, p_tg_chat_id bigint)` | `{"status":"ok","workspace_id","user_id"}` · `{"status":"NONE"}` · `{"status":"OFF"}`(끊음·스위치 끔·기능 줄 없음) · `{"status":"LOCKED"}`(30일 직접 안 써서 저절로 잠김 — 등록된 그 사람·그 방일 때만, 작업공간·사용자 값 없음. Edge가 '앱에서 다시 연결' 안내만 보낸다) — 암호문은 주지 않는다 |
| `app_tg_bot_update_claim(p_workspace_id uuid, p_update_id bigint, p_direct boolean)` | `{"status":"ok"}` · `{"status":"DUPLICATE"}` · `{"status":"OFF"}`. `p_direct` 참 = 사용자가 직접 보낸 글·단추(마지막 직접 사용 시각을 적는다). 예약은 이 함수를 부르지 않는다 |
| `app_tg_bot_update_done(p_workspace_id uuid, p_update_id bigint, p_status text)` | `p_status` `done`·`failed`·`ignored` → `{"status":"ok"}` · `{"status":"NONE"}` |
| `app_tg_bot_create_claim(p_workspace_id uuid, p_message_id bigint)` | 그 메시지로 기록을 **만들기 직전**. `{"status":"ok"}` · `{"status":"DUPLICATE"}`(이미 만들었거나 만드는 중 — 다시 만들지 않는다) · `{"status":"OFF"}` |
| `app_tg_bot_create_release(p_workspace_id uuid, p_message_id bigint)` | 만들기가 **분명히 실패**했을 때만(도구가 거절 코드를 줌). `UNKNOWN`이면 부르지 않는다 → `{"status":"ok"}` |
| `app_tg_bot_links_active()` | 예약용. `[{"workspace_id","user_id","tg_chat_id"}]`(켜짐·짝지음·열쇠 있음, 최대 500) |

- 차례: 비밀 머리글(core) → 방 종류 1:1·보낸 이 = 방(core) → `link_find` → `update_claim` → 열쇠 → 처리 → `update_done`.
- 고친 글(`edited_message`)은 `update_id`가 새로 오지만 `message_id`가 같으므로 `create_claim`이 `DUPLICATE`를 준다(고친 글이 새 기록을 만들지 않는다).

### 3.3 갱신 열쇠 (잡기 → 저장)
| 함수 | 답 |
| --- | --- |
| `app_tg_bot_key_take(p_workspace_id uuid)` | `{"status":"ok","refresh_ct":"…","lock":"<uuid>"}` · `{"status":"BUSY"}`(다른 요청이 잡고 있음 — 0.3초쯤 뒤 다시, 30초 넘게 잡힌 것은 풀림) · `{"status":"OFF"}` |
| `app_tg_bot_key_save(p_workspace_id uuid, p_lock uuid, p_refresh_ct text)` | 새 갱신 열쇠 암호문을 넣고 놓는다. `{"status":"ok"}` · `{"status":"LOST"}`(잡은 것이 풀렸거나 남이 잡음 — 저장 안 됨) |
| `app_tg_bot_key_release(p_workspace_id uuid, p_lock uuid)` | 갱신을 못 했을 때(잠깐의 통신 실패) 값은 그대로 두고 놓는다. `{"status":"ok"}` |
| `app_tg_bot_key_broken(p_workspace_id uuid)` | Auth가 갱신 열쇠를 거절했을 때. 열쇠 줄을 비우고 '다시 연결' 상태로. `{"status":"ok"}` |

- 한 번에 하나만 갱신한다: `key_take`가 줄을 잡고(30초), `key_save`가 새 값을 넣으며 놓는다. 접근 열쇠는 요청 안에서만 쓰고 저장하지 않는다.
- **자동 잠금(사용자 결정)**: 사용자가 직접 보낸 글·단추(`update_claim`의 `p_direct = true`)가 30일 없으면 청소가 열쇠 줄을 비운다. 예약 알림과 그 열쇠 갱신은 '쓴 것'으로 세지 않는다. 잠기면 열쇠 줄·단추·기다리는 답·맡은 글을 비우고 텔레그램 번호만 남겨 `locked_at`을 적는다: `link_find`는 `LOCKED`, 다른 서버 함수는 `OFF`, `links_active`에서 빠져 알림도 멈춘다. 앱에서 다시 연결(동의 → 짝짓기)하면 풀린다. 기록은 지우지 않는다. 끊기(`unlink`)는 잠긴 연결의 번호도 비운다(그 뒤에는 `NONE`). 갱신 열쇠 거절(`key_broken`)은 잠금이 아니라 고장이라 번호를 비운다.

### 3.4 단추
| 함수 | 답 |
| --- | --- |
| `app_tg_bot_buttons_make(p_workspace_id uuid, p_buttons jsonb)` | 배열 1~40칸 `{"key_hash","action","data":{…},"reuse":false,"ttl_seconds":600}` → `{"status":"ok","count":n}` · `{"status":"OFF"}` |
| `app_tg_bot_button_use(p_tg_user_id bigint, p_tg_chat_id bigint, p_key_hash text)` | `{"status":"ok","workspace_id","user_id","action","data","reuse"}` · `{"status":"USED"}` · `{"status":"EXPIRED"}` · `{"status":"NONE"}`(없음·남의 단추·모르는 사람) · `{"status":"OFF"}` |

- `button_use`가 **누른 사람·방·만료를 한 번에** 본다: 누른 사람 번호와 방 번호가 그 단추 작업공간의 등록 값과 같아야 한다. 목록 넘기기(`reuse`) 단추도 같은 확인을 한다.
- `callback_data`에는 뜻 없는 무작위 값만 싣는다(기록 번호·이름 없음). `action` = `^[a-z][a-z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*){0,3}$`(예: `google.task.done`) 64자까지, `data` = JSON 객체 2,048바이트까지, `ttl_seconds` 기본 600·1~86,400.
- 한 번 쓰는 단추는 한 문장 갱신으로 잡아 두 번 눌러도 한 번만 `ok`.

### 3.5 기다리는 답·잠깐 맡는 글
| 함수 | 답 |
| --- | --- |
| `app_tg_bot_expect_set(p_workspace_id uuid, p_action text, p_data jsonb, p_ttl_seconds integer)` | 작업공간마다 한 줄(덮어씀). `p_ttl_seconds` null = 600, 1~600 → `{"status":"ok"}` · `{"status":"OFF"}` |
| `app_tg_bot_expect_take(p_workspace_id uuid)` | `{"status":"ok","action","data"}`(지우며 줌) · `{"status":"NONE"}` · `{"status":"OFF"}` |
| `app_tg_bot_expect_clear(p_workspace_id uuid)` | `{"status":"ok"}` |
| `app_tg_bot_hold_put(p_workspace_id uuid, p_body jsonb)` | 고르기 전 글·파일 번호(`cmd` 모양, 64 KB까지)를 10분 맡긴다 → `{"status":"ok","hold_id":"<uuid>"}` · `{"status":"OFF"}` |
| `app_tg_bot_hold_take(p_workspace_id uuid, p_hold_id uuid, p_keep boolean)` | `{"status":"ok","body":{…}}`(`p_keep` 거짓이면 지우며 줌) · `{"status":"NONE"}`(없음·10분 지남) · `{"status":"OFF"}` |

- 단추·기다리는 답의 `data`에는 `hold_id`만 싣고 글은 맡긴 표에 둔다. 작업공간마다 맡긴 글은 20개까지(넘으면 오래된 것부터 지움). 10분 지난 것은 5분마다 도는 청소가 지운다.

### 3.6 봇이 보낸 메시지 → 기록 (답장 대상 찾기)
| 함수 | 답 |
| --- | --- |
| `app_tg_bot_message_save(p_workspace_id uuid, p_message_id bigint, p_record jsonb)` | 봇이 "만들었어요"를 보낸 뒤. `p_record` = `{"kind","id","version"}` 같은 번호만(1 KB까지, 제목·본문 없음) → `{"status":"ok"}` · `{"status":"OFF"}` |
| `app_tg_bot_message_find(p_workspace_id uuid, p_message_id bigint)` | 답장(`reply_to_message.message_id`)의 대상 → `{"status":"ok","record":{…},"created_at":"…","now":"…"}`(둘 다 서버 시각 — 10분은 이 둘로 잰다) · `{"status":"NONE"}` · `{"status":"OFF"}` |

- 답장 대상은 이 표로만 정한다(답장 글의 내용으로 찾지 않는다). 30일 뒤 지운다.
- 할 일이 보인 봇 메시지는 `{"kind":"task_list","tasks":[{"id","item"?,"hm"?}],"numbered","more"}`로 적는다(2026-12-28, `tg-bot-commands.md` 2.7절). 번호 0은 봇 메시지가 아니라 '가장 최근 할 일 목록' 자리다: `{"kind":"task_latest","any":메시지 번호,"numbered":메시지 번호 또는 null}`. DB는 바뀌지 않았다(함수가 0 이상을 받는다).

## 4. 일반 로그인으로 부르는 함수 (위임 열쇠 거절, `authenticated`)

화면이 바로 부르거나, Edge의 화면용 길(`status`·`oauth-start`·`pair-code`·`disconnect`)이 **화면에서 받은 일반 로그인 열쇠를 그대로 실어** 부른다(서버 키 아님).

| 함수 | 답 |
| --- | --- |
| `public.app_tg_bot_status()` | `{"available":true,"state":"off"|"linked"|"ready"|"broken","locked":false,"client_id":"…","enabled":true,"linked_at","paired_at"}`(`locked` 참 = 30일 자동 잠금으로 `broken`이 된 것) · 봇 줄이 없으면 `{"available":false,"state":"off"}` |
| `public.app_tg_bot_code_start(p_kind text)` | `p_kind` `'oauth'`(동의 시작의 `state`) 또는 `'pair'`(짝짓기 코드). `{"status":"ok","code":"<32자>","expires_in":600}` · `{"status":"NOT_ALLOWED"}`(봇 줄 없음) · `{"status":"NOT_LINKED"}`(`pair`인데 동의 전). 같은 종류의 앞 코드는 버려진다. 한 번만 쓰이고 10분 뒤 만료 |
| `public.app_tg_bot_unlink()` | `{"ok":true,"state":"off"}` — 열쇠 줄·텔레그램 번호·코드·단추·기다리는 답·맡은 글을 비우고 봇 줄에 끊은 시각을 찍는다(그 전에 받은 위임 열쇠는 문지기가 거절). 여러 번 불러도 됨 |

- `state`: `off` 연결 없음·끊음 / `linked` 동의 끝·짝짓기 전 / `ready` 쓰는 중 / `broken` 열쇠가 못 쓰게 됨(갱신 거절·30일 자동 잠금) → 다시 연결.
- 암호문·코드 해시·텔레그램 번호는 어떤 답에도 없다.

## 5. 표

모두 RLS 켬. **어느 API 역할(`anon`·`authenticated`·`service_role`)에도 넣기·고치기·지우기 권한이 없다** — 3·4절 함수만 고친다(위임 열쇠로 못 고침).

| 표 | 읽기 | 칸 | 지우는 때 |
| --- | --- | --- | --- |
| `app_tg_bot_links` | 주인(번호 칸 제외) | `workspace_id`(PK), `user_id`, `tg_user_id`(유일), `tg_chat_id`, `enabled`, `linked_at`, `paired_at`, `disconnected_at`, `broken_at`, `last_direct_at`, `locked_at`, `updated_at` | 작업공간과 함께 |
| `app_tg_bot_keys` | 없음(정책 없음) | `workspace_id`(PK), `refresh_ct`, `version`, `lock_token`, `lock_until`, `updated_at` | 끊기·고장·30일 자동 잠금 |
| `app_tg_bot_codes` | 없음 | `code_hash`(PK), `kind`(`oauth`·`pair`), `workspace_id`, `user_id`, `expires_at` | 쓰면 바로, 10분 뒤 |
| `app_tg_bot_updates` | 주인 | `update_id`(PK), `workspace_id`, `status`, `created_at`, `done_at` — 본문 없음 | 14일 |
| `app_tg_bot_creates` | 없음 | `workspace_id`+`message_id`(PK), `created_at` | 14일 |
| `app_tg_bot_buttons` | 없음 | `key_hash`(PK), `workspace_id`, `action`, `data`(2 KB), `reuse`, `expires_at`, `used_at`, `created_at` | 만료 뒤 |
| `app_tg_bot_expect` | 없음 | `workspace_id`(PK), `action`, `data`, `expires_at` | 만료 뒤 |
| `app_tg_bot_holds` | 없음 | `id`(PK), `workspace_id`, `body`(64 KB), `expires_at` | 10분 |
| `app_tg_bot_messages` | 없음 | `workspace_id`+`message_id`(PK), `record`(1 KB), `created_at` | 30일 |

- 청소: 예약 `web2_tg_bot_cleanup`(5분마다)이 `private.app_tg_bot_cleanup()`을 부른다.

## 6. 보호 장치 점검

- 봇 열쇠로 되는 일은 문지기의 허용 목록이 정한다(보내기·원장 쓰기·통화 고치기·사진 도구는 닫힘).
- 서버 키 함수는 기록 표를 읽거나 쓰지 않는다. 코드 만들기·끊기·상태는 일반 로그인만.
- 끊기 한 번으로 위임 열쇠·`link_find`·단추·기다리는 답·맡은 글·예약 알림이 모두 멈춘다.
- 요청 전 함수(L1) 허용 목록·기존 정책·기존 표 권한은 바꾸지 않는다. 새 `anon`·`PUBLIC` 권한 없음.
- 기록 표·호출 기록에는 본문·이름이 없다.

## 7. 재발 방지 점검

- 화면 없음(DB만) — 화면 글자·모양 항목 해당 없음.
- 저장 실패를 성공으로 알리지 않기: 모든 함수가 `status`로 분명히 답한다.
- 두 번 처리 막기: `update_id` 유일 칸, 메시지 번호마다 만들기 한 번, 한 번 쓰는 단추·코드, 갱신 열쇠 잡기.

## 바뀐 이름 (06:49 1판·06:58 2판을 본 작업자용)

| 1판 | 2판 |
| --- | --- |
| `link_save(p_user_id, p_client_id, p_refresh_ct, p_start_hash)` | `link_save(p_user_id, p_client_id, p_refresh_ct)` — 시작 코드는 따로(`code_start('pair')` → `pair_claim`) |
| `link_claim(p_start_hash, …)` | `pair_claim(p_code_hash, …)` |
| `link_find` 답의 `refresh_ct`·`refresh_version` | 없음 → `key_take` / `key_save` / `key_release` |
| `refresh_save` | `key_save` |
| `link_off` | `key_broken` |
| `update_claim(p_workspace_id, p_update_id)` | 셋째 인자 `p_direct boolean` 더함 |
| `button_use(p_workspace_id, p_key_hash)` | `button_use(p_tg_user_id, p_tg_chat_id, p_key_hash)` |
| `ttl_seconds` 최대 604,800 | 최대 86,400 |
| (없음) | `code_take`, `create_claim`·`create_release`, `hold_put`·`hold_take`, `message_save`·`message_find`, `tgb_undo`, `tgb_google_gate`, `app_tg_bot_code_start` |
| 칸 `chat_bound_at`·`unlinked_at` | `paired_at`·`disconnected_at`(Edge 초안 이름에 맞춤) |
| 기록 종류 `library_file` | `document` |
| `tgb_google_gate` 입력 | `{op}`와 `{mode, what, action}` 둘 다 받음(4판) |
| 기록 종류 `google_task`·`google_event`(2판) | `google` |
| `tgb_undo {kind, id}` | 그대로 + `kind: 'report'`, 선택 칸 `version`·`day`. `habit`·`plant_record`는 생활 migration이 채움(5판) |
| `link_find`의 자동 잠금 답 `NONE`(4판) | `LOCKED`(5판) |
| `link_save`·`unlink`가 봇 줄 스위치를 켜고 끔(1·2판) | 켜고 끄지 않음 — SQL로만 |

## 13. 지난 약속 [지킴]·[됐어] 봇 단추 열기 (`20261226060000_tgb_commitment_close_open`, 2026-12-24 사용자 결정)

- **여는 조건: `tg_bot` 키 하나.** 별도 기능 이름(`tgb_commitment_close`)은 만들지 않는다. 까닭: 이 도구는 봇 연결(`kind 'bot'`, 줄·켜기·쓰기 스위치 모두 SQL로만)만 쓰고, 봇 연결은 `tg_bot` 키가 있는 작업공간에서만 문지기를 지난다 — 이미 운영자 작업공간 하나로 묶여 있다. 새 이름을 더하려면 기능 이름 제약을 통째로 다시 만들어야 해서(25개를 하나도 빼지 않기) 다른 migration과 엇갈릴 위험만 는다.
- **바꾸는 것 넷**(모두 앞 글자 md5를 확인한 뒤 다시 만들고, rollback은 앞 글자 그대로 되돌린다):
  1. `private.app_mcp_write_gate`: `tgb_commitment_close`만 따로 막던 줄을 뺀다. 봇 도구는 봇 연결만·봇 연결은 봇 목록만·상한은 그대로다.
  2. `app_tg_bot_alert_state.promise_close_on`: 처음 값과 있는 줄을 켜짐으로. 이 칸은 **끄는 스위치**로 남는다 — API 역할은 여전히 못 고치고, SQL로 `false`를 넣은 작업공간만 `CLOSED`.
  3. `tgb_alerts_due`·`tgb_waiting_list`: 설정 줄이 없을 때 `can_close`를 켜짐으로.
  4. `tgb_commitment_close`: 줄이 없으면 열림 + 되돌리기.
- **`tgb_commitment_close {id, to}`**: `to`는 `fulfilled`·`cancelled`·`undo`.
  - 닫기: `public.app_ledger_commitment_close(id, to)`만 부른다(주인만·기다리는 약속만·대체 아닌 것만, 옛 줄은 대체됨 + 상태만 바꾼 새 줄). 답의 `id`가 새 약속 id다.
  - 되돌리기(`to='undo'`, `id` = 닫을 때 받은 새 약속 id): 이 봇 연결이 10분 안에 닫은 기록(`app_mcp_write_log`의 `close` 줄)이 있고 아직 되돌리지 않았을 때만 `public.app_ledger_commitment_close_undo(id)`를 부른다(새 약속은 폐기, 옛 약속은 기다림으로). 앱·다른 연결이 닫은 것, 10분 지난 것, 두 번째 누름은 `NOT_FOUND`.
  - 거절 코드: 남의 것·없는 것 `NOT_FOUND`, 이미 닫힘·그사이 앱에서 바뀜 `CHANGED`, 꺼 둔 작업공간 `CLOSED`, 봇이 아닌 연결 `NOT_ALLOWED`. 원장 표를 이 함수가 직접 고치지 않고, 지우기는 없다.
  - 닫기·되돌리기 모두 쓰기 기록에 남고 쓰기 상한(분 10·하루 100)에 센다.
- **되돌리기 차례**: 이 파일 → 알림(`20261226010000`) → 바탕(`20261226000000`). 알림·바탕 rollback은 이 기록이 있으면 멈춘다(바탕의 '뒤 migration' 범위를 `<= 20261226060000`으로 넓혔다).
- **앞 파일 사후 확인과의 관계**: 알림 사후 확인의 'switch column default off' 한 항목은 이 파일을 적용한 뒤에는 '아니오'가 된다(일부러 바꾼 것). 알림 사후 확인은 알림을 적용한 바로 뒤에만 돌린다.
- 시험: `tests/auth-handoff/tg-bot-commitment-close-db.test.mjs`(원장 틀과 닫기·되돌리기 함수는 저장소 원문), `tests/auth-handoff/tg-bot-db-all.test.mjs`(여덟 통째 적용·거꾸로 되돌리기), `tests/tg-bot-alerts.test.mjs`(단추).

## 14. 일정 전 한 장 읽기 (`20261229080000_tgb_event_sheet`, 이슈 #4696, 2026-12-25 사용자 결정)

- 새 도구 이름을 만들지 않고 읽기 도구 `tgb_meeting_brief`에 입력 모양 하나를 더한다: `{"sheet": true, "title": "…", "orgs": ["<담당조직 id>"]}`(`orgs`는 일정에 붙인 조직, 선택·10개까지). 앞 모양 `{title, since?, limit?}`의 답은 그대로다. 문지기·도구 목록·기록 표 제약을 다시 만들지 않는다.
- 답: `{ok, sheet: true, found, match: "attached"|"title"|"none"|"many", orgs: [이름], past: [{kind, title, date, precision, turn, call, internal, check}], promises: [{title, who, due, times, call, internal, check}], promise_count, evidence: [{title, date, precision, source, call, internal, check}], task_ids, task_words}`. `match`가 `none`·`many`면 `orgs`까지만 준다. 붙인 조직이 여럿이면 `past`·`promises`·`evidence` 줄마다 `org`(조직 이름)와, 할 일을 가를 `task_orgs`(할 일 번호 → 조직 이름들)·`word_orgs`(찾는 이름 → 조직 이름들)를 더 준다.
- 조직 판정은 앱과 같다(`app/record-window-model.mjs`의 `linkedOrgs`·`titleOrg`): 붙인 조직이 먼저, 없으면 제목에서 하나만 맞을 때. 둘이면 `many`. 앱과 다른 점 하나: 붙인 조직이 모두 지워져 하나도 안 남은 일정은 제목 판정으로 넘어간다.
- `promises`는 **말한 기한**(`due`)이 지난 것만이다. 저절로 붙은 확인일(`auto`)만 지난 약속은 없다. 기한은 약속 이력 한 장과 같은 함수 `private.app_ledger_promise_due`(`20261229070000_ledger_promise_history`)로 보고, 2주 미룬 동안(확인일이 오늘이거나 앞날)에는 주지 않는다. 앞 약속은 50번까지만 거슬러 간다.
- 기록은 그 조직에 이은 것, 조직 연결이 하나도 없으면 매달린 사건(`belongs_to`)의 조직을 따른 것. 폐기·대체된 기록은 뺀다.
- 고르기 함수 `private.app_mcp_tgb_event_sheet`는 SECURITY INVOKER·STABLE이다. 봇 연결의 위임 열쇠와 주인만 정책으로만 읽고 `service_role`·`anon`은 부를 수 없다.
- **적용 차례**: `20261229070000_ledger_promise_history` 뒤(그 기록이나 함수가 없으면 사전 확인과 적용이 멈춘다).
- 되돌리기 차례: 이 파일 → (`20261229070000`) · `20261226060000` → `20261226010000` → `20261226000000`.
