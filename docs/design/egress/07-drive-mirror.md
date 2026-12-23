📱 폰 가능 (코드·SQL 파일·시험. DB 적용과 Edge 배포는 CC — 작업 세션은 하지 않는다)

# [나가는 데이터 07] 자료실↔드라이브 맞추기: 어긋난 줄만 받기 (요청 #4954)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, **migration 번호**, 사용자 결정 ①의 답(3분 간격을 넣을지).
> 설계: `egress-plan.md` 2.6절·4.3절. 기준 커밋 `77a157618`.

## 요청(일상어 요약)

자료실 폴더를 드라이브와 같게 맞출 때마다 서버가 자료 전부와 폴더 연결 전부를 읽는다. 자리가 어긋난 자료만 읽게 한다. 맞추는 규칙과 결과는 그대로다.

## 시작

- 최신 `main`에서 새 가지. 영역: 자료실 서버. 01·03과 파일이 겹치지 않아 함께 돌 수 있다.

## 원인 (코드로 확인)

- `supabase/functions/workspace-drive/index.ts:106-109`: 자료실 폴더 전부·연결 줄 전부(`document_id,folder_id,moved_at`)·파일 있는 자료 전부(`id,file_id`)를 1,000줄씩.
- 쓰는 곳 `supabase/functions/_shared/library-mirror.mjs`: 폴더 `:247`, 연결 줄 `:334`, 자료 `:337`. 자료마다 '지금 드라이브 폴더'와 '가야 할 폴더'를 견줘(`:338-345`) 다를 때만 옮긴다. 보통 0~몇 개다.
- 휴지통 폴더 단계도 자료 전부를 다시 훑는다(`:362-367`).
- 부르는 때(`app/drive-follow.mjs:25-45`, `:63-80`): 자료실 표가 바뀌는 저장마다, 남았으면 8번까지, 밀리면 1분 뒤. 그리고 자료실에 들어올 때마다 한 번(`app/library-drive-line.js:100-103`).
- 이슈 실측: 하루 92번 × 읽기 2개·17만 줄.

## 고칠 것

### 1) DB 함수 (migration 하나, 함수만)

`public.app_library_mirror_todo(p_workspace uuid, p_library text, p_where jsonb, p_pairs jsonb, p_gone_files text[]) returns jsonb`

- `language sql`(또는 plpgsql), `stable`, **`security invoker`**, `set search_path = ''`. PUBLIC·anon·service_role 회수, `authenticated`에만 실행권. 서버 함수는 지금처럼 **로그인한 본인 토큰**으로 부른다(`index.ts:75-80` `userRest`) — service_role에 자료실 표 권한을 주지 않는다.
- `p_workspace`가 부른 사람의 owner 작업공간이 아니면 빈 답.
- 인자
  - `p_where`: {드라이브 파일 id: 지금 든 드라이브 폴더 id} — 서버 함수가 드라이브에서 읽은 자료실 나무 안 파일.
  - `p_pairs`: {자료실 폴더 id: 짝 드라이브 폴더 id} — 서버 함수가 이번에 맞춘 짝(`pair`).
  - `p_library`: 자료실 드라이브 폴더 id.
  - `p_gone_files`: 휴지통 폴더의 짝 안에 지금 든 파일 id.
- 답 `{"todo": [...], "live": [...]}`
  - `todo`: 파일이 `p_where`에 있고, (연결 줄이 없거나 그 폴더가 보이는 폴더이고), 가야 할 폴더(연결 줄이 없으면 `p_library`, 있으면 `p_pairs`의 짝)가 **없거나 지금 폴더와 다른** 자료만: `{d: 자료 id, f: 파일 id, folder: 자료실 폴더 id|null, moved_at}`.
  - `live`: `p_gone_files` 가운데 살아 있는 자료(연결 줄이 없거나 폴더가 보임)의 파일 id.
  - '보이는 폴더' = 부른 사람이 읽을 수 있는 `app_library_folders` 줄(휴지통 숨김 정책 그대로).
- 판정은 `library-mirror.mjs:338-345`·`:362-367`과 같아야 한다.
- 인자가 크다(파일 1,000개면 약 90KB). 2,000개를 넘으면 서버 함수가 나눠 부른다.
- 짝 파일 5개, `docs/migration-history.md` 한 줄.

### 2) 서버 함수

- `workspace-drive/index.ts` `libraryDb`: `todo(where, pairs, libraryId, goneFiles)`를 더한다(`rpc/app_library_mirror_todo`). 함수가 없으면(404) `null`.
- `library-mirror.mjs` 2단계(자료): `db.todo`가 있고 `null`이 아니면 그 답의 줄에만 지금 규칙을 적용한다 — 짝 없음은 대기로 세기, 남의 파일 건너뛰기, 드라이브에서 사람이 옮긴 것 건너뛰기(`followTarget`), 옮기기. `null`이면 지금 길(`db.items()`·`db.documents()`)로.
- 휴지통 폴더 단계는 `live` 답을 쓴다.
- 숫자 답(`files_moved`·`pending`·`left`·`drive_wins` 등)이 지금 길과 같아야 한다.
- 폴더 읽기(`db.folders()`)·잠금·1단계(폴더 맞추기)는 그대로.

### 3) 화면 (사용자 결정 ①이 '바꾼다'일 때만)

- `app/library-drive-line.js` `entered()`: 이 탭이 3분 안에 맞추기를 부탁했고 그 뒤 자료실 표를 바꾼 저장이 없으면 건너뛴다. [다시]와 저장 직후 부탁은 지금처럼 바로.
- 간격 값은 `app/library-drive-auto.mjs:13` `GAP_MS`와 같은 3분(값을 한 곳에서 가져다 쓴다).
- 이 부분이 들어가면 `app/release-notes/`에 한 줄: 드라이브에서 직접 바꾼 폴더 이름·자리는 자료실에 다시 들어올 때 반영되고, 금방 다시 들어오면 조금 뒤에 반영된다.

## 만든 모양 (2026-12-24, 위 초안과 다른 점)

- `p_where`는 {파일: 폴더}가 아니라 **{드라이브 폴더 id: [파일 id, …]}**. 폴더 id를 파일마다 되풀이하지 않아 보내는 글자가 절반쯤이다.
- `p_pairs`에는 보이는 폴더를 **모두** 넣고 짝을 못 맞춘 폴더는 `null`. 그래야 '짝 없는 폴더'(대기로 셈)와 '안 보이는 폴더'(그대로 둠)를 가른다.
- 주인이 아니거나 인자가 틀리면 빈 답이 아니라 **오류**. 빈 답은 '지킬 자료 없음'으로 읽혀 폴더가 드라이브 휴지통으로 갈 수 있다. 답에 받은 수(`asked`·`asked_gone`)를 함께 주고, 보낸 수와 다르면 서버 함수가 멈춘다.
- `live`는 지금 이 순간 읽히는 폴더의 자료도 산 것으로 본다(맞추는 사이 되살린 폴더 — 옛 길보다 더 지키는 쪽).
- 드라이브 목록을 끝까지 못 읽은 부름(쪽 끊김·읽기 실패·깨진 답)에서는 폴더를 드라이브 휴지통에 보내지 않는다(옛 길·새 길 모두, 다음 부름에서 다시). 살아 있는 폴더 쪽 목록이 모자라면 자료도 옮기지 않고(대기로 셈), 목록이 잘린 부모 안에는 새 짝 폴더를 만들지 않는다. 휴지통 폴더 쪽만 실패하면 자료는 옮긴다(드라이브에서 아주 지워진 옛 짝 하나가 옮기기를 영영 막지 않게).
- 새 길은 자료를 옮기기 바로 앞과 폴더를 휴지통에 보내기 바로 앞에 **그것만 다시 묻는다**(자료 하나에 답 약 0.3KB). 맞추는 사이 앱에서 옮기거나 지운 자료를 옛 자리로 보내지 않게. 어긋난 것이 없으면 다시 묻지 않는다.
- 3)의 화면 3분 간격은 사용자 결정 ①의 답이 없어 넣지 않았다.

## 하지 않을 것

- 맞추는 규칙 바꾸기, 맞춘 시각을 따로 저장하기, 표·정책·권한 변경.
- 드라이브 자동 등록(`library-files` `drive-auto`) — 11에서 한다.

## 겹치는 파일·PR

- `supabase/functions/workspace-drive/index.ts`, `_shared/library-mirror.mjs`, `app/library-drive-line.js`: 열린 PR 없음.
- `_shared/library-mirror.mjs`는 `library-files`도 쓴다(`withMirrorLock`·`followTarget`). 그 함수들은 고치지 않는다. 고치면 `library-files`도 함께 배포해야 하므로 멈추고 CC에 알린다.

## 완료 기준(자동 시험)

1. `tests/library-drive-mirror.test.mjs`: 기존 판 전부를 **옛 길(`todo` 없음)과 새 길(`todo` 있음) 둘 다**로 돌려 숫자 답과 드라이브에 보낸 요청이 같다.
2. 새 DB 시험 `tests/auth-handoff/library-mirror-todo-db.test.mjs`(진짜 PostgreSQL): 지어낸 폴더·자료·연결 줄 여러 판(폴더 밖 자료, 휴지통 폴더, 짝 없는 폴더, 나무 밖 파일, 휴지통 자료)에서 함수 답이 `library-mirror.mjs`의 판정과 같다. 남의 작업공간·anon·service_role 거절. 적용 → 두 번째 적용 거절 → 되돌리기 → 다시 적용.
3. 바이트 시험: 자료 1,000·연결 줄 1,000·폴더 40, 어긋난 것 0일 때 한 번 부름이 DB에서 받는 바이트 — **고치기 전 약 230KB → 고친 뒤 폴더 줄 + 1KB 이하**. 어긋난 것 3개일 때 그 3줄만.
4. (3분 간격을 넣으면) `tests/app-e2e/` 자료실 시험에: 3분 안에 다시 들어오면 맞추기 요청 0, 저장하면 바로 1, [다시]는 바로 1.

## 배포·되돌리기 (CC)

1. DB: 시험 적용 → 적용 → 사후 확인. 옛 서버 함수는 그대로 돈다.
2. Edge `workspace-drive`(`verify_jwt` 그대로). 배포 전 운영 소스 SHA를 적어 둔다.
3. 되돌리기: Edge를 앞 SHA로 → rollback SQL. 함수를 먼저 지워도 서버 함수는 옛 길로 간다.

일상어 3줄(DB): 무엇이 바뀌나 — 드라이브와 자리가 어긋난 자료만 골라 주는 읽기 함수가 생긴다(표·자료는 그대로). 잘못되면 — 자료가 드라이브에서 안 옮겨지거나 잘못 옮겨질 수 있어, 적용 전 대조 시험으로 막고 Edge를 앞 판으로 돌린다. 되돌리는 법 — 함수만 지운다.

## 보고에 넣을 것

- 한 번 부름의 DB 읽기 바이트 전후.
- 대조 시험 판 수와 결과.

## 크기

보통.
