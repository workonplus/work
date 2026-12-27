📱 폰 가능 (앱 코드·SQL 파일·시험. DB 적용은 CC — 작업 세션은 하지 않는다)

# [나가는 데이터 03] 목록 판 견주기 틀 + 폴더 목록 (요청 #4954)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, **migration 번호**.
> 설계: `egress-plan.md` 4.1절(S1). 기준 커밋 `77a157618`. 앞 PR: 00(재는 틀).
> 이 PR이 04·05·06의 바탕이다. DB 함수는 여기서 한 번에 만든다(뒤 PR은 DB 변경 없음).

## 요청(일상어 요약)

화면에 들어올 때마다 목록 전체를 다시 받는다. 서버에 "바뀐 것 있어?"만 묻고, 없으면 가진 것을 쓰고, 있으면 바뀐 줄만 받게 한다. 같은 목록은 앱 안에 한 벌만 둔다. 이번에는 노트 폴더와 자료실 폴더·연결 줄에 먼저 쓴다.

## 시작

- 00이 main에 들어간 뒤 최신 `main`에서 새 가지.
- 영역: 폴더·목록. 같은 영역의 다른 작업과 겹치지 않게 CC가 줄 세운다.

## 원인 (코드로 확인)

- 노트 폴더: `app/note-folders-data.js:15-29` `readNoteFolders`가 폴더 전부를 11칸(`app/view-first-reads.mjs:5-8`)으로 받는다. 부르는 파일 14개가 저마다 따로 받는다(노트 화면, 식물·옷장, 고르기 창, 전체 검색, 가족 메모 보내기 등). 이슈 실측: 하루 127요청·5.4만 줄.
- 자료실 폴더·연결 줄: `app/library-folder-data.js:10-11`, `:38-40`. 부르는 파일 6개.
- 앱의 GET은 요청이 오가는 동안만 합쳐진다(`app/runtime-client.js:308-326`). 끝나면 다음 물음은 새로 받는다.

## 만들 것

### 1) DB 함수 (migration 하나, 함수만)

**줄 지문** — 표마다 `public.list_mark(표 줄) returns text`

- 대상: `app_note_folders`, `app_library_folders`, `app_library_folder_items`, `app_documents`, `app_meetings`, `app_notes`, `app_record_links`, `app_spaces`, `app_suborganizations`.
- 값: 그 줄의 **모든 칸**을 글자로 이은 것의 `md5` 앞 16자.
  - 큰 칸은 내용 대신 저장 크기(`pg_column_size`): `app_notes.doc`, `app_notes.raw_text`(단, `kind = 'basket'`이면 내용), `app_documents.extracted_text`, `app_meetings.transcript_text`.
  - 빈 값(null)과 빈 글자가 같은 지문이 되지 않게 `row(...)::text`처럼 구분되는 모양으로 잇는다.
- PostgREST에서 계산 칸으로 고른다: `…&select=id,name,list_mark`.

**목록 판** — `public.app_list_stamp(p_lists text[]) returns jsonb`

- 답: `{"note_folders": {"n": 412, "x": "-81234…", "b": {"0": "…", "a": "…"}}, …}`
  - `n` 줄 수, `x` 지문의 XOR(64비트, 글자로), `b` 열쇠(id) 첫 글자별 XOR(빈 칸은 뺌).
  - 지문 → 수: `('x' || list_mark)::bit(64)::bigint`, 합치기: `bit_xor`.
- 목록 이름과 조건(함수 안에 고정, 동적 SQL 금지)

  | 이름 | 표 | 조건 | 열쇠 |
  | --- | --- | --- | --- |
  | `note_folders` | `app_note_folders` | 내 작업공간 | `id` |
  | `library_folders` | `app_library_folders` | 내 작업공간 | `id` |
  | `library_items` | `app_library_folder_items` | 내 작업공간 | `document_id` |
  | `documents` | `app_documents` | 내 작업공간 | `id` |
  | `meetings` | `app_meetings` | 내 작업공간 | `id` |
  | `notes` | `app_notes` | 내 작업공간, `kind = 'note'` | `id` |
  | `updates` | `app_notes` | 내 작업공간, `kind = 'basket'` | `id` |
  | `note_links` | `app_record_links` | 내 작업공간, `note_id is not null` | `id` |
  | `spaces` | `app_spaces` | 내 작업공간 | `id` |
  | `suborgs` | `app_suborganizations` | 내 작업공간 | `id` |

- 내 작업공간 = `app_workspace_members`에서 `user_id = auth.uid()`·`role = 'owner'`인 줄 하나. 클라이언트가 작업공간을 넘기지 않는다.
- 모르는 이름은 답에서 뺀다(오류 아님).

**공통**: `language sql`, `stable`, `security invoker`, `set search_path = ''`. PUBLIC·anon 실행권 회수 → `authenticated`에만 부여(같은 파일, 회수가 먼저). 정책·표 권한·표·색인 변경 없음. RLS가 그대로 걸려 남의 줄·휴지통 줄은 지문에도 판에도 없다. 짝 파일 5개와 `docs/migration-history.md` 한 줄.

### 2) 앱 저장소 — 새 `app/list-sync.mjs`

- 목록 정의 한 곳: 이름 → {표, 조건, 고를 칸, 순서, 쪽 크기, 열쇠 칸}. 이름은 위 표와 같다.
- 목록마다 탭 메모리에 `줄 Map(열쇠 → 줄)`, `n`, `x`, `b`. 주인(사람:작업공간)이 바뀌면 모두 버린다(`kptu:session-changed`). 기기 저장 금지.
- `read(name, {rt})`
  1. 처음: 전부 읽기(지금 주소 + `,list_mark`, `page-reads.mjs` `readPages`).
  2. 다음부터: `rpc/app_list_stamp`. `n`·`x`가 같으면 끝.
  3. 다르면: `b`가 다른 칸만 열쇠 범위(`id=gte.…&id=lt.…`)로 `select=열쇠,list_mark`를 읽어 견준다 → 지문이 다르거나 새로 생긴 줄만 `열쇠=in.(…)`로 읽는다(100개씩) → 서버에 없는 줄은 버린다.
  4. 다시 센 `n`·`x`가 2의 답과 같으면 끝. 다르면 2부터 한 번 더, 그래도 다르면 전부 다시 읽는다.
- 돌려주는 값: 지금 읽기 함수와 같은 모양의 **새 배열과 줄 복사본**(`list_mark` 칸은 뺀다). 순서는 지금 주소의 `order`와 같게 앱에서 맞춘다(시각은 숫자로 견준다 — 소수 자리 수가 줄마다 다르다).
- 같은 때 여러 곳이 부르면 요청 하나를 같이 기다린다. 여러 목록의 판은 한 요청으로 묶는다(같은 순간에 물은 이름을 모아 한 번).
- 방금(2초 안) 확인한 판은 다시 묻지 않는다. 다만 이 탭이 **무엇이든 저장했으면**(`kptu:api-saved`) 다음 읽기는 반드시 다시 묻는다.
- **예전 길로 물러서기**: 첫 읽기 줄에 `list_mark`(글자)가 없거나, 그 칸을 고르는 읽기가 거절되거나(400·42703·PGRST204), 판 함수가 없거나(404) 모양이 다르면 → 그 목록은 이번 접속 동안 저장소를 쓰지 않고 **지금 코드 그대로**(매번 전부 읽기) 간다. 기존 화면 시험의 가짜 서버가 그대로 통과해야 한다.
- 읽기 실패(네트워크)는 지금처럼 던진다(화면이 '최신 아님'을 그리는 지금 길 그대로).
- 시험용 창: 목록별 요청 수·마지막 판을 읽는 함수(DOM·전역 저장 없음).

### 3) 처음 쓰는 곳 (읽기 함수 **뒤**에 둔다 — 부르는 화면 파일은 고치지 않는다)

- `app/note-folders-data.js` `readNoteFolders`: 저장소로 읽는다. 돌려주는 모양 `{ready, folders}`·표 없음 처리·칸 줄여 다시 읽기(`FIELDS_TRIES`)는 그대로. 이 파일의 쓰기 함수(만들기·고치기·지우기·색·정렬·속성·표 설정·업무 폴더 고치기)는 끝나면 저장소에 '바뀜'을 알린다.
- `app/library-folder-data.js` `readLibraryFolders`·`readLibraryFolderItems`: 같은 방식.
- `app/view-first-reads.mjs`: 미리 보내는 주소(`noteFoldersPath`)가 저장소의 첫 읽기 주소와 **글자 그대로 같게** 한 곳에서 만든다(다르면 미리 보낸 답을 못 받는다, `runtime-client.js:275-294`).

### 4) 문서

- 새 `docs/design/list-sync.md`: 약속(판·지문·물러서기), 새 목록을 올리는 법, '재발 방지 점검' 절(`docs/design/regression-checklist.md`).

## 하지 않을 것

- 화면 파일(`basket-notes.js`, `library-upload.js`, `life-*.js` 등) 고치기. 필요하면 범위 밖 발견사항으로.
- 쓰기 길, 판 확인(`updated_at`), 편집 창 로직.
- 일정 시간 동안 안 읽기(판을 묻지 않고 믿는 시간은 2초뿐).
- 자료·사업 보고·노트·업데이트 목록 옮기기(04~06).

## 겹치는 파일·PR

- `app/note-folders-data.js`, `app/library-folder-data.js`, `app/view-first-reads.mjs`: 열린 PR 없음.
- #4974·#4978은 `app/loader-v2.js`를 고친다. 이 PR은 `loader-v2.js`를 고치지 않는다.

## 완료 기준(자동 시험)

1. 새 `tests/list-sync.test.mjs`(가짜 서버가 요청을 센다)
   - 처음: 전부 읽기 한 번. 둘째 읽기, 바뀐 것 없음: **판 요청 하나뿐**.
   - 한 줄 바뀜 / 한 줄 사라짐(휴지통) / 한 줄 생김: 판 + 그 칸의 지문 + 그 줄만. 돌려준 목록이 서버와 같다.
   - 고친 시각은 그대로인데 다른 칸만 바뀐 줄도 잡는다.
   - 견주는 사이 또 바뀜: 한 번 더 → 그래도 다르면 전부.
   - `list_mark` 없는 서버·판 함수 없는 서버: 지금과 같은 요청(전부 읽기)과 같은 답.
   - 같은 때 세 곳이 읽음: 요청은 한 벌. 저장 신호 뒤 읽기: 판을 다시 묻는다.
   - 주인이 바뀜: 앞 사람 줄이 남지 않는다.
   - 돌려준 줄을 고쳐도 다음 읽기 답이 상하지 않는다. 순서가 지금 주소의 순서와 같다.
2. 새 DB 시험 `tests/auth-handoff/list-marks-db.test.mjs`(진짜 PostgreSQL, `package.json` 등록)
   - 칸 하나만 바꿔도 그 줄 지문과 목록 판이 달라진다(모든 대상 표).
   - 휴지통에 넣으면 판에서 빠지고, 되살리면 돌아온다.
   - 남의 작업공간 사람은 0줄. anon 실행 거절.
   - **표의 모든 칸이 지문에 들어 있거나 '큰 칸' 목록에 있다**(나중에 칸을 더하고 지문을 안 고치면 이 시험이 실패).
   - 적용 → 두 번째 적용 거절 → 되돌리기 → 다시 적용.
3. 정적 시험: `list-sync.mjs`의 목록 이름이 migration의 이름 안에 있다.
4. `tests/fixtures/egress-budget.json`의 `second_ratio`에 `app_note_folders`, `app_library_folders`, `app_library_folder_items` = `0.05`. 가짜 서버(`speed-server.mjs` real)에 지문·판 흉내를 더한다. **고치기 전 실패·고친 뒤 통과.**
5. 기존 화면 시험 통과(가짜 서버를 고치지 않은 채). 바꾼 동작 시험은 로컬 `--repeat-each=5`.

## 배포·되돌리기 (CC)

- 순서: **DB 먼저**(없는 칸을 고르는 읽기는 400으로 로그에 남는다) → Pages. 거꾸로여도 화면은 예전 길로 돈다.
- 되돌리기: Pages를 되돌린다 → 그다음 rollback SQL(함수 지우기).

일상어 3줄(DB): 무엇이 바뀌나 — 목록이 바뀌었는지 알려 주는 읽기 함수가 생긴다(표·자료는 그대로). 잘못되면 — 화면이 예전처럼 전부 읽는다(느려질 뿐 틀리지 않음). 되돌리는 법 — 함수만 지운다.

## 보고에 넣을 것

- 예산 시험의 전후 바이트(첫 방문 / 둘째 방문)와 요청 수.
- PostgREST 계산 칸이 저장 답(`return=representation`)에도 붙는지 — 로컬에서 못 보면 '못 봄'으로.

## 크기

큼.
