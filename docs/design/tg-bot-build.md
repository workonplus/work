# 텔레그램 봇 만들기 약속 (TGBOT-build)

여러 PR을 나란히 만들기 위한 공통 약속이다. 무엇을 만드는지는 [tg-bot-commands.md](tg-bot-commands.md)가 원본이고, 이 문서는 **파일 주인·모양·번호**만 정한다. 이 약속을 바꿔야 하면 자기 PR 글 '약속 바꿈'에 적고 가장 작게 바꾼다.

> **설계 2판 10절(보안 검토 반영)이 이 약속보다 우선한다.** 연결 종류는 `bot`, 도구는 서버 허용 목록, [되돌리기]는 봇 전용 좁은 길(`tgb_undo`, 2-db), 할 일·일정은 문지기 확인 도구(`tgb_google_gate`, 2-db)를 먼저 통과, 고르기 전 글은 `app_tg_bot_expect`에 10분, 봇이 보낸 메시지 → 기록은 `app_tg_bot_messages`(2-db).

## 1. 파일 주인

| 갈래 | 주인 파일 | DB 번호 |
| --- | --- | --- |
| `side/tg-bot-1-parser` | `_shared/tg-bot/commands.mjs`(명령·날짜·이름 맞추기), `tests/tg-bot-commands.test.mjs` | 없음 |
| `side/tg-bot-2-db` | migration + 짝 5개, DB 시험 | `20261226000000` |
| `side/tg-bot-3-core` | `supabase/functions/tg-bot/*`, `_shared/tg-bot/core.mjs`(문지기·보내기·단추·기다리는 답), `features/records.mjs`, `docs/web2-env6b-edge-source.md` 5절 줄 | 없음 |
| `side/tg-bot-4-settings` | 앱 설정 줄·동의 화면(`app/oauth-consent`, `app/mcp-read-model.mjs`) | 없음 |
| `side/tg-bot-5-google` | `features/google.mjs`, `_shared/tg-bot/google-api.mjs` | 없음 |
| `side/tg-bot-6-alerts` | `features/alerts.mjs`, `_shared/tg-bot/alert-engine.mjs` | `20261226010000` |
| `side/tg-bot-7-browse` | `features/browse.mjs`, `_shared/tg-bot/files.mjs` | `20261226020000` |
| `side/tg-bot-8-capture` | `features/capture.mjs` | `20261226030000` |
| `side/tg-bot-9-life` | `features/life.mjs` | `20261226040000` |
| `side/tg-bot-10-reports` | `features/reports.mjs` | `20261226050000` |

- 모두 `side/tg-bot-0-contract`에서 시작하고 PR 기준도 그 갈래다. 남의 주인 파일은 고치지 않는다. 필요하면 PR 글 '다른 갈래에 바라는 것'에 적는다.
- `_shared/tg-bot/registry.mjs`는 고치지 않는다.
- 단위 시험은 `tests/tg-bot-<이름>.test.mjs`. `.github/workflows/app-smoke-check.yml` 등록은 **core 갈래가 `tests/tg-bot-*.test.mjs` 묶음으로 한 번에** 한다. 셸 확장이 안 되면 파일 이름을 모두 미리 적는다.

## 2. DB 도구

- 봇은 이미 있는 읽기 도구와 `public.app_mcp_write(도구, 입력)` 한 입구만 부른다. 요청 전 함수(L1) 허용 목록은 넓히지 않는다.
- `20261226000000`이 `private.app_mcp_write_ext_tools()`·`app_mcp_write_ext()`를 **한 번만** 다시 만들어 아래 이름을 모두 고정 `case`로 잇는다. 함수마다 처음에는 `NOT_READY`를 올리는 자리만 만든다. 기능 migration은 **자기 함수만** `create or replace` 한다(이름 `private.app_mcp_w_<도구>(p_args jsonb) returns jsonb`, SECURITY INVOKER, `search_path ''`, 첫 줄 문지기).
- 읽기만 하는 봇 도구는 쓰기 상한(1분 10번·하루 100번)에 세지 않고 따로 센다. 봇 연결이 아닌 열쇠(`app_mcp_clients.kind <> 'bot'`)에는 `tgb_*`가 보이지도 불리지도 않는다.

| 갈래 | 도구(괄호 안은 읽기) |
| --- | --- |
| 2-db | (`tgb_names_find` 조직·사업·회의 이름 찾기), (`tgb_recent_targets` 최근 쓴 조직·사업·식물) |
| 6-alerts | (`tgb_alerts_get`), `tgb_alerts_set`, `tgb_alert_time_set`, (`tgb_alerts_due`), `tgb_alert_mark`, (`tgb_waiting_list`), `tgb_commitment_close`, (`tgb_meeting_brief`) |
| 7-browse | (`tgb_library_list`), (`tgb_library_find`), (`tgb_library_file`), `tgb_library_file_add`, (`tgb_note_folders`), (`tgb_notes_list`), (`tgb_note_open`) |
| 8-capture | `tgb_reading_add` |
| 9-life | (`tgb_habits_week`), `tgb_habit_set`, (`tgb_plants_list`), `tgb_plant_add`, `tgb_plant_record_add` |
| 10-reports | `tgb_report_add` |

표(모두 2-db가 만든다, 주인만·RLS 켬·위임 열쇠로 못 고침):
- `app_tg_bot_links`: 작업공간마다 한 줄. 텔레그램 사람 번호·방 번호, 켜짐, 암호문 갱신 열쇠, 끊은 시각.
- `app_tg_bot_updates`: 메시지 번호 유일 칸(두 번 처리 막기), 처리 상태, 시각. 본문 없음. 14일 뒤 지움.
- `app_tg_bot_buttons`: 단추 값(무작위 열쇠의 해시, 동작 이름, 자료 2 KB 이하, 만료, 쓴 시각). `app_tg_bot_expect`: 다음 글을 기다리는 상태 한 줄.

## 3. 기능 모듈 모양

```js
export const feature = Object.freeze({
  id: 'browse',
  commands: { '폴더': { help: '폴더 목록 보기', run: async (ctx, cmd) => reply } },
  actions:  { 'browse.open': async (ctx, data) => reply },
  answers:  { 'browse.open': (cmd, data) => true }, // 없어도 됨. 그 동작이 다음 글을 기다릴 때, 명령 이름과 같은 낱말 하나가 답인지
});
```

- `cmd` = `{ name, title, body, raw, messageId, replyTo, forwarded, files, date }`. `name`은 별칭을 푼 표준 이름. `files` = `[{ fileId, name, mime, size, kind: 'photo'|'document' }]`, `forwarded` = `{ from, at } | null`. 전달된 글에만 `links` = 글·사진 설명·미리보기에서 뽑은 주소 목록(http·https만, 20개·2,000자까지 — 저장할 때 `news-url.ts`로 다시 검사).
- `reply` = `{ text, buttons?, edit?, expect?, record?, document?, tasks? }`
  - `tasks` = `{ list: [{ id, item?, hm? }], numbered?, more?, latest? }`: 이 글에 보인 할 일(번호만). core가 메시지 자리표에 적어 뒤이어 친 `2번 금요일로`의 대상을 찾는다. `latest: false`면 답장으로만 찾는다(`tg-bot-commands.md` 2.7절)
  - `buttons`: 줄의 배열. 한 칸은 `{ label, action, data }` 또는 `{ label, url }`. core가 한 번 쓰는 열쇠로 바꾼다.
  - `edit: true`: 새 글 대신 누른 메시지를 바꾼다. 목록 넘기기가 쓴다. 이때 단추는 여러 번 쓸 수 있게 `reuse: true`를 칸에 적는다.
  - `expect`: `{ action, data }`. 10분 안의 다음 글을 `data.input`(`cmd` 모양)에 담아 그 동작으로 보낸다.
  - `record`: `{ kind, id, version, title, url, undo }`. core가 [열기]와 [되돌리기]를 붙인다.
  - `document`: `{ name, mime, bytes }`. 텔레그램 파일로 보낸다.
- `ctx`
  - `await ctx.tool(이름, 입력)` → `{ ok: true, data } | { ok: false, code }`. 예외를 던지지 않는다. `code`는 DB가 준 값 그대로(`LOCKED`·`CHANGED`·`AMBIGUOUS`·`RATE_LIMITED`·`NOT_ALLOWED`·`NOT_READY`·`UNKNOWN`). `UNKNOWN` = 저장됐는지 모름 → "확인 못 했어요".
  - `ctx.now()`, `ctx.appUrl(길)`, `ctx.file(fileId, 최대바이트)` → `{ ok, bytes, name, mime }`
  - `ctx.userId`·`ctx.workspaceId`: 문지기를 통과한 뒤의 값. `ctx.serviceFetch(길, 설정)`은 `google-api.mjs`·`files.mjs`만 쓴다(구글 열쇠 읽기와 드라이브). 기록 표를 읽고 쓰는 데 쓰지 않는다.
- 예약 실행: core가 `POST tg-bot?action=tick`을 공유 비밀값으로 확인한 뒤 `alert-engine.mjs`의 `runTick(ctx)`를 부른다. 돌려준 `reply` 배열을 보낸다.

## 4. 모두 지킬 것

- 로그에 본문·이름·파일 이름·토큰을 남기지 않는다. 텔레그램에 보내는 글은 HTML 꾸밈 없이 일반 글자로 보내고 4,096자를 넘으면 나눈다.
- 이름이 여럿이거나 없으면 만들지 않는다. 전달된 글과 명령 없는 글은 저장하기 전에 묻는다.
- AI를 부르지 않는다. 남에게 보내기·공유·완전 삭제는 만들지 않는다.
- 켜기 전 기능이라 업데이트 기록(`app/release-notes`)은 넣지 않는다.
- 시험 자료는 가짜 이름(가상지부·가상회의)만.
