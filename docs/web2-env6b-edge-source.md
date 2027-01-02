# ENV-6b: 원본 없는 Edge Function 원본 확보 · 계정-1 사후 검증

- 작업일: 2026-09-26
- 기준: `main` `9e273e2` (#320 포함)
- 세션: 로컬. production은 조회·내려받기만 했다. Supabase MCP read-only `execute_sql`(SELECT), `supabase functions list`, `supabase functions download --use-api`(Docker 없이 서버에서 풀어 받기). 배포·삭제·DB 쓰기 없음.
- 앞 작업: [계정-1 · ENV-6 조사 문서](web2-account1-env6-investigation.md). 함수 판정표는 그 문서 3.3절.

## 1. 계정-1 사후 검증 (읽기 전용)

사용자가 1~6단계를 실행한 뒤 로컬에서 다시 조회했다. 조사 문서 "사후 확인 2"의 기대값과 모두 같다.

| 항목 | 기대 | 조회 결과 |
| --- | --- | --- |
| 전체 계정 | 1 | 1 |
| 9/21 이전 가입 계정 | 1 | 1 |
| Web2 구성원 | 1(owner) | 1(owner) |
| 프로필 | 1 | 1 |
| 쪽지 | 0 | 0 |
| 할 일 | 58 | 58(모두 본인 담당, 담당자 없는 할 일 0) |
| 접근 요청 | 0 | 0 |
| Google 캘린더 연결 | 1(본인) | 1(본인) |
| Google 연결 시도 흔적 | | 1(본인, 만료된 것) |

### 1.1 할 일 화면 57건 vs DB 58건

- DB 58건: 완료 56 + 미완료 2.
  - 미완료 ①: 프로젝트 할 일(프로젝트 연결됨, 기한 9/28).
  - 미완료 ②: 회의 후속 할 일(기한 9/12). **계정-1 A단계에서 삭제된 계정 B → 본인으로 담당자를 옮긴 그 1건이다.** A단계의 수정은 `updated_at`을 바꾸지 않아 수정 시각이 9/12 그대로다.
- 할 일 화면(`app/task-layout.js` `render()`)은 `workspace_id` = 본인 작업공간, `assignee_id` = 본인인 할 일을 **전부** 불러온다. 상태·출처·기한으로 거르는 조건이 없고, 미완료/완료만 나눈다(`group()`). 표 권한(RLS `task12a_owner_all`)도 작업공간 owner에게 전부 허용한다.
- 따라서 현재 DB 상태로 화면을 새로 열면 미완료 2 + 완료 56 = 58건이 나와야 한다.
- 57건이 보인 이유(추정, 조회로 확인할 수 있는 범위): 화면을 본 시점에 회의 후속 할 일의 담당자가 아직 계정 B였다(A단계 전), 또는 A단계 뒤 화면을 새로 불러오지 않았다. A단계 전에는 본인 담당이 57건(완료 56 + 미완료 1)으로 화면 숫자와 정확히 같다.
- 확인 방법: 할 일 화면을 새로 고쳐 미완료가 2건인지 본다. 2건이 아니면 다시 조사한다(고치지 않았다).
- 이 할 일들은 결정사항(기존 할 일 58건 보관 없이 삭제, 21·29)에 따라 없어질 예정이다.

## 2. 원본 확보

### 2.1 방법

- 17개 모두 `supabase functions download <이름> --project-ref <ref> --use-api`로 받았다. 받은 원본 17개와 SHA-256은 사용자 PC(저장소 밖)에도 보관했다.
- 제품별 저장소: Web1·Web2 함수는 이 저장소 `supabase/functions/<이름>/index.ts`, 읽생기 함수 3개는 read-think-write 저장소 같은 경로.
- 커밋 전 검사: 키·토큰·비밀번호 형식(JWT, API 키, 개인 키, 이메일, 전화번호, 긴 16진수·base64 문자열, `password`·`secret`·`token`·`MASTER` 대입)을 검색하고 17개 파일을 모두 눈으로 읽었다. 환경변수(`Deno.env.get`)로 읽는 키는 문제없다.
- 저장소에 넣은 파일은 내려받은 파일과 같은 바이트다(아래 SHA-256).

### 2.2 verify_jwt 기록 (다음 배포 때 값을 바꾸지 않기 위한 기준)

원본 없던 17개만 담은 당시 기록이다. **production 함수 전체의 현재 값은 5절 표가 기준이다.**

저장소에는 `config.toml`이 없다. 기존처럼 문서에 함수별 현재 값을 적는다. 배포할 때는 이 값을 그대로 유지한다: `false`면 `--no-verify-jwt`를 붙이고, `true`면 붙이지 않는다. 시각은 KST, 2026-09-26 `functions list` 기준.

| 이름 | 제품 | 버전 | 마지막 배포 | verify_jwt | 저장소 | SHA-256(앞 16자) |
| --- | --- | --- | --- | --- | --- | --- |
| `auth-handoff` | Web2 | v3 | 09-12 09:13 | false | work, 커밋 | `10b516c07eb7ddf2` |
| `pc0914-checklist` | Web1 공개 페이지 | v4 | 09-11 15:41 | false | work, 커밋 | `bac2bd124c046ce7` |
| `wedding-mc-shared` | 개인 공개 페이지 | v2 | 09-13 22:25 | false | work, 커밋 | `9ed02871a1a8171c` |
| `kptu-board-probe` | 시험용 | v2 | 09-18 22:00 | false | work, 커밋 | `d97b1b9737b6c8fe` |
| `push-notifications` | Web2(제거된 알림) | v4 | 09-25 08:38 | true | work, 커밋 | `d255848a733c1dc7` |
| `rail-1007-page` | Web1 공개 페이지 초기 시도 | v3 | 09-13 05:41 | false | work, 커밋 | `dcc913989474cee6` |
| `rail-1007-page-v2` | Web1 공개 페이지 초기 시도 | v3 | 09-13 05:42 | false | work, 커밋 | `942e4bd15e8e4501` |
| `pc0914-storage-test` | 시험용 | v5 | 09-18 09:05 | true | work, 커밋 | `392ec62968f3f33f` |
| `pc-file-test` | 시험용 | v3 | 09-18 09:05 | true | work, 커밋 | `392ec62968f3f33f` |
| `rail-1007-plan` | Web1 공개 페이지 | v6 | 09-13 06:27 | false | **커밋 안 함**(2.3) | `7fcaa7bf0d0ebd79` |
| `rail-declaration-comments` | Web1 공개 페이지 | v3 | 09-11 03:57 | false | **커밋 안 함**(2.3) | `1ffde26513400685` |
| `rail-declaration-content` | Web1 공개 페이지 | v4 | 09-11 04:10 | false | **커밋 안 함**(2.3) | `8f367208f1886ede` |
| `press-conference-files` | Web1 공개 페이지 | v4 | 09-14 08:49 | false | **커밋 안 함**(2.3) | `b6b47dc408fa5117` |
| `joint-struggle-files` | Web1 공개 페이지 | v3 | 09-12 23:08 | false | **커밋 안 함**(2.3) | `ac2cea90ef3c123b` |
| `rtw-beta-status` | 읽생기 | v1 | 09-21 13:35 | false | read-think-write, 커밋 | `a95ecbe3f936a503` |
| `rtw-owner-claim` | 읽생기(옛 버전) | v3 | 09-18 21:57 | false | read-think-write, 커밋 | `74fcc8598ef940b1` |
| `rtw-owner-setup` | 읽생기(옛 버전) | v4 | 09-17 20:44 | false | read-think-write, 커밋 | `8834e58cde6cdb8b` |

- `pc0914-storage-test`와 `pc-file-test`는 내용이 같은 종료 응답(410)이다.
- `push-notifications`·`rtw-owner-setup`도 종료 응답(410)만 돌려주는 코드다.

### 2.3 커밋하지 않은 파일 (코드에 비밀값이 박혀 있음)

값은 적지 않는다. 위치만 적는다. 원본은 사용자 PC 보관본에만 있다.

| 함수 | 위치 | 내용 | 비고 |
| --- | --- | --- | --- |
| `rail-1007-plan` | `index.ts` 13행 `MASTER` | 편집 비밀번호(평문, 4자리) | 아래 두 함수와 같은 값 |
| `rail-declaration-comments` | `index.ts` 12행 `MASTER_PASSWORD` | 관리자 비밀번호(평문, 4자리) | 모든 댓글 수정·삭제 가능 |
| `rail-declaration-content` | `index.ts` 3행 `MASTER_HASH` | 편집 비밀번호의 SHA-256 | 4자리라 해시만으로 바로 역산 가능 |
| `joint-struggle-files` | `index.ts` 5행 `PAGE_KEY`, 4행 `TARGET_FOLDER_ID` | 업로드 키, Google Drive 폴더 ID | 업로드 키는 공개 페이지 `workforce/joint-struggle-0921/index.html`에도 이미 들어 있음 |
| `press-conference-files` | `index.ts` 4행 `KEY` | 업로드 키 | 공개 파일 `assets/press-0914-tools.js`에도 이미 들어 있음 |

## 3. 판정 확정

기준(사용자 결정): Web1에서 쓰는 것은 유지, Web2 찌꺼기는 삭제. `wedding-mc-shared` 유지, `kptu-board-probe` 삭제. 공개 페이지 함수 6개는 Web1 공개 페이지라 유지.

### 3.1 삭제 목록 (8개, 삭제는 ENV-6c)

| 함수 | 근거 |
| --- | --- |
| `push-notifications` | Web2 알림 기능 제거(#272) 뒤 남은 종료 응답 함수. 앱 코드 호출 없음 |
| `rtw-owner-claim` | 읽생기 옛 소유자 확인. `rtw-claim-personal-owner`로 대체, 읽생기 코드 호출 없음 |
| `rtw-owner-setup` | 읽생기 옛 초기 설정. 이미 종료 응답만 돌려줌, 호출 없음 |
| `rail-1007-page` | 10/7 대의원 페이지 초기 시도. 지금 페이지는 저장소 `rail-council/2026-1007-delegates/` + `rail-1007-plan` 사용 |
| `rail-1007-page-v2` | 위 초기 시도의 덧씌우기 판. `rail-1007-page`만 부름 |
| `pc0914-storage-test` | 저장소 시험용. 이미 종료 응답 |
| `pc-file-test` | 파일 시험용. 이미 종료 응답 |
| `kptu-board-probe` | 게시판 수집 시험용(사용자 결정: 삭제) |

호출처 검색(두 저장소 원격 `main`, `docs/` 제외, 함수 이름 문자열 전체 검색):

- `push-notifications`: 앱 코드 없음. 테스트 모의 응답 2곳(`tests/app-e2e/accessibility-ux.spec.mjs`, `design-system.spec.mjs`)과 "알림 파일이 없어야 한다" CI 검사(`push-notifications-ui`)만 있다. 함수를 지워도 영향 없음.
- `kptu-board-probe`: 시험 페이지 `kptu-probe/index.html`만 부른다. 함수를 지우면 이 페이지가 동작하지 않는다(3.3).
- 나머지 6개: 두 저장소 어디에도 없음. `rail-1007-page-v2` → `rail-1007-page` 호출은 함수끼리이며 둘 다 삭제 목록.

### 3.2 유지 목록 (9개)

| 함수 | 근거 |
| --- | --- |
| `auth-handoff` | Web2 안드로이드 앱 로그인 전달에 지금 쓰임(`app/auth-handoff-client.js`, `app/native-auth-bridge.js`). 찌꺼기 아님 |
| `rtw-beta-status` | 읽생기 `src/api.js`가 매일 부름 |
| `rail-1007-plan` | 옛 공개 페이지 |
| `rail-declaration-comments` | 옛 공개 페이지 |
| `rail-declaration-content` | 옛 공개 페이지 |
| `pc0914-checklist` | 옛 공개 페이지 |
| `press-conference-files` | 옛 공개 페이지 |
| `joint-struggle-files` | 옛 공개 페이지 |
| `wedding-mc-shared` | 사용자 결정: 유지 → **2026-10-29 00:37 KST 운영에서 삭제**(5.2) |

### 3.3 삭제 때 함께 볼 것 (ENV-6c)

- 절차는 조사 문서 3.5절: 함수 이름을 지정한 `supabase functions delete <이름>`, 로컬 세션 manual mode, 또는 사용자가 Supabase 대시보드에서 직접. 삭제 후 요청하면 404인지 확인.
- 되돌리기: 이 저장소·read-think-write에 커밋한 원본으로 같은 이름, 2.2의 verify_jwt 값 그대로 재배포.
- `kptu-probe/` 시험 페이지와 `.github/workflows/kptu-board-probe.yml`(함수를 부르지 않고 직접 게시판을 읽는 수동 실행 작업): 사용자 결정으로 삭제(ENV-6c PR에서 제거).

## 4. 발견사항 (기록만, 고치지 않음)

1. 원본 없던 공개 페이지 함수 6개는 모두 verify_jwt=false이고, 로그인 대신 Origin 확인·4자리 비밀번호·공개 업로드 키로 막는다. Origin은 브라우저 밖에서 쉽게 꾸밀 수 있다. 3개 함수의 비밀번호가 같은 4자리 값이며 시도 횟수 제한이 없다.
2. `rtw-owner-claim`이 9/17~18에 약 1,540회(하루 최대 1,275회) 호출됐다. 코드는 로그인 사용자 확인 후 소유자 여부만 돌려주는 가벼운 함수라, 당시 읽생기 화면의 반복 호출로 보인다(추정). 9/18 22:17 이후 0회.
3. `auth-handoff`: 봉인 키를 service role 키에서 만든다. 봉인 토큰은 5분 동안 몇 번이든 쓸 수 있다(1회용 확인 없음). CORS가 모든 Origin 허용. 조사 문서 3.4의 보안 검토 권장과 같다.

## 5. production 함수 전체 verify_jwt (ENV-7, 배포 때 기준표)

- 조회: 2026-09-26, 로컬 세션, `npx.cmd supabase functions list --project-ref <ref> -o json`(조회만). 모두 `ACTIVE`.
- 기록 합계 **32개**: verify_jwt `true` **8개**, `false` **24개**(2026-10-10 사용자 basket-files v1 최초 배포 보고 반영; 이번 세션 운영 조회 없음). "production 함수는 모두 false"가 아니다.
- **2026-12-17**: 옛 Web1 함수 8개(14·16~22행)를 운영에서 지웠다(`functions list`에서 사라짐 확인). 위 합계를 이 표 기준으로 다시 세면 **24개**(true 8, false 16)다. 행은 기록으로 남기고 상태만 '삭제(2026-12-17)'로 적었다. 다시 배포할 원본은 저장소에 두지 않는다(`tests/security/web1-edge-removed.test.mjs`).
- 배포할 때 대상 함수의 값을 이 표와 직전 `functions list`로 확인하고 그대로 유지한다. `false`면 `--no-verify-jwt`를 붙이고, `true`면 붙이지 않는다. 배포 뒤 값이 바뀌면 이 표를 같은 PR에서 고친다.
- `false`인 Web2 함수는 함수 코드에서 로그인 사용자를 확인한다. `false`인 Web1 공개 페이지 함수는 로그인 없이 비밀번호·Origin 확인으로 막는다(결정사항, 4절 1번).
- DRV-요약 PR 1(#401 merge `85195bc`)의 `drive-summary`는 **배포 완료**다. 2026-10-03 12:27 KST에 v1, `verify_jwt=false`로 배포됐으며 아래 31행과 production 31개 합계에 포함한다(사용자 제공 배포·사후 점검 기록; 이 PR 2 세션의 production 조회 없음). 예약 호출은 JWT 없이 비밀 헤더를 쓰므로 `verify_jwt=false`를 선택한다. 함수 내부에서 사용자 JWT를 Auth 서버로 검증하고 `kptu-work` 소유자 역할을 확인하거나, `x-drive-summary-cron-secret`을 `DRIVE_SUMMARY_CRON_SECRET`과 SHA-256 고정 길이 비교한다. 비밀값 미설정·불일치·비소유자는 거절한다.

| # | 이름 | 제품 | 버전 | 마지막 배포(KST) | verify_jwt | 원본 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `auth-handoff` | Web2(안드로이드 로그인 전달) | v3 | 09-12 09:13 | false | work |
| 2 | `document-actions` | Web2(자료실 동작·바구니 첨부 자료실 등록·HWP 편집 열기·덮어쓰기·주간보고 개발 후보 요청함 전달 `dev-inbox`) | 운영 배포됨(10/31, 버전 번호 미확인) | 2026-10-31 11:00 또는 11:02 시작 (승인형 run #166·#167 중 하나) | **true** | **S70 배포 전**(LIB-묶음삭제: 새 action `delete-many` — 로그인·부른 사람 owner 작업공간(서버가 auth 사용자로 찾음)의 자료만, 한 요청 50개까지·서버 안 6개씩 함께, 자료마다 `delete`와 같은 검사·순서. `delete`·`delete-many` 모두 [드라이브에서 가져오기]·'드라이브 정리 대기'에서 연결만 한 원본(classification_note 표식)은 자료 행만 지우고 Drive 파일은 손대지 않음(`reason: linked_original`). DB·비밀값 변경 없음, verify_jwt=true 그대로). **S59-23 배포 전**(CAL-일정첨부 6번 '사업 보고로 넘기기': 새 action `link-event-photo` — 로그인·사업 보고(휴지통 아님)가 부른 사람 owner 작업공간 것인지 확인 → 부른 사람 **자기 Google 캘린더 연결**(`app_google_calendar_connections` 그 사람 행, 읽기만·행에 다시 쓰지 않음, 새 공용 `_shared/google-calendar-token.ts`)으로 그 일정을 다시 읽어 그 Drive 파일이 사진 첨부인지 → 그 파일이 작업공간 '자료실 › 일정 첨부' 폴더 원본인지(`_shared/event-attach-file.ts`, 읽기만) 확인 뒤 같은 Drive 원본을 가리키는 자료 행 하나를 그 사업 보고에 잇는다(`registerDriveDocument` 재사용, 올리기·복사 없음). `delete`는 '일정 첨부' 폴더 원본이면 자료 행만 지우고 Drive 원본은 둔다(`reason: event_attachment`, 확인 못 하면 `EVENT_ORIGIN_UNKNOWN`으로 아무것도 안 바꿈). DB·비밀값·Google 요청 범위 변경 없음, verify_jwt=true 그대로). **S56-45 배포 전**(FILE-첨부삭제 ② #2328: `trash-file`·`restore-file`에 target='task' — 로그인 토큰(owner RLS)으로 그 할 일 첨부 줄(`app_task_attachments`)이 지금 붙어 있는지 확인한 뒤에만 Drive 휴지통에 넣고 꺼냄. 떼기·다시 붙이기는 google-tasks. DB·비밀값 변경 없음, verify_jwt=true 그대로). **S56-38 배포 전**(FILE-첨부삭제 #2321: `trash-file`·`restore-file` — 로그인 토큰(owner RLS)으로 노트를 다시 읽어 그 첨부가 붙어 있는지 확인 → updated_at 맞을 때만 떼기 → 같은 작업공간 다른 줄이 쓰지 않을 때만 부른 사람 owner 작업공간 Drive 토큰으로 내 파일을 휴지통(trashed=true, 영구 삭제 없음). 되돌리기는 휴지통에서 꺼내 다시 붙임. DB·비밀값 변경 없음, verify_jwt=true 그대로). **S52-26 배포 전**(FILES-자료실로보내기 PR ②: `register-drive-file` — 로그인·부른 사람 owner 작업공간 하나·그 작업공간 [파일] 색인(`app_cloud_items` gd·파일·휴지통 아님)·그 작업공간 Drive 연결로 원본 재확인(내 소유·휴지통 아님) 뒤 같은 Drive 원본을 가리키는 자료 행 하나, 사본 없음. DB·비밀값 변경 없음, verify_jwt=true 그대로). **S48-49 배포 전**(PR #1793: `dev-inbox` — 로그인·owner·운영자 기능 `dev_inbox`·그 주 행 answer='yes' 재확인 뒤 'Web2 요청함' 문서 끝에 한 덩어리. 새 비밀값 `WEB2_DEV_INBOX_DOC_ID`(문서 id, 저장소에 쓰지 않음, 없으면 `not_ready`). DB `20261103100000_dev_inbox_feature` 적용 뒤 배포, verify_jwt=true 그대로). **10/31 배포**(ATT-이름고치기 서버 #1601: 첨부 이름 바꾸기). 승인형 run #166(41157976447)·#167(41158126837) 모두 success, 실행 시점 main `b220fb24`(#1601 merge). 같은 시각 `ai-assist`와 둘이 배포됐고, 어느 run이 어느 함수인지·이전 운영 소스 SHA는 run summary에만 있어 API로 못 읽음(미확인). **운영 소스 `f4bd56a`**(LIB-스캔글자읽기 #1101, 직전 운영 소스 `64986f3`(PRESS 서버 #1098, run #52); 되돌리기 ref `64986f3`; run #54 success, verify_jwt 값 변경 없음). 이전 기록: **운영 소스 `afd50774`**(#1013 merge, 검색 ② 첨부 안 글자 읽기 포함; 승인형 workflow run #42 success, verify_jwt 값 변경 없음). 되돌리기 ref는 배포 전 운영 소스 SHA를 기록하지 못해 미확인(10/22 자료실 AI 분류 배포 `ec715971`이 직전 후보이나 확인 안 함). 이하는 v8 시점 기록: work (`74c6fe700c33e81b54e86b80129a4a9c59a79a2c`, #554 main, `hwp-open`·`hwp-overwrite` 포함). v7→v8·JWT 유지·비로그인 POST 401·OPTIONS 200 성공(사용자 실행 보고, 같은 날 폰 확인 완료). 배포 전 운영 v7 출처 `85320da`(#546 main). 되돌리기 ref `85320da4909cd4bdabfe8a6764e52e0f942b03f0` |
| 3 | `document-ai-index` | 지움(부르는 곳 0, 원본 삭제 2026-12-28, 운영 삭제 2026-12-29 사용자 결정, 원본은 git `46d213461`) | v3 | 09-16 15:44 | **true** | 저장소 원본 없음(git 기록에 남음) |
| 4 | `event-media` | 지움(부르는 곳 0, 원본 삭제 2026-12-28, 운영 삭제 2026-12-29 사용자 결정, 원본은 git `46d213461`) | v5 | 09-25 20:58 | false | 저장소 원본 없음(git 기록에 남음) |
| 5 | `google-calendar` | Web2 | v15 | 10-01 | false | work |
| 6 | `google-tasks` | Web2 | v14 | 10-01 | false | work. **S56-45 배포 전**(FILE-첨부삭제 ② #2328: `reattach` — 로그인·owner·그 Google 할 일(Google이 답함)·그 작업공간 Drive 연결이 가진 내 파일(ownedByMe·폴더 아님)인지 재확인 뒤 Drive 값(이름·종류·크기)으로 할 일 첨부 줄 하나와 메모 줄. 올리기·지우기 없음. DB·비밀값 변경 없음, verify_jwt=false 그대로(함수 코드 인증)) |
| 7 | `library-files` | Web2 | v13 | 09-26 07:09 | false | work |
| 8 | `meeting-ai-draft` | Web2 | 운영 중(버전은 functions list) | 2026-11-04 재배포(승인형 workflow, CC 확인, 시각은 run 목록; 이전 기록 v7·09-25 20:58) | **true** | work |
| 9 | `meeting-ai-ingest` | 지움(부르는 곳 0, 원본 삭제 2026-12-28, 운영 삭제 2026-12-29 사용자 결정, 원본은 git `46d213461`) | v7 | 09-21 04:50 | **true** | 저장소 원본 없음(git 기록에 남음) |
| 10 | `meeting-files` | Web2 | v7 | 09-26 01:58 | false | work |
| 11 | `page-ai-draft` | 지움(부르는 곳 0, 원본 삭제 2026-12-28, 운영 삭제 2026-12-29 사용자 결정, 원본은 git `46d213461`) | v5 | 09-25 20:58 | **true** | 저장소 원본 없음(git 기록에 남음) |
| 12 | `team-ai` | Web2(은퇴. 원본 삭제 SEC-정리묶음 2026-10-30, 운영 삭제는 사용자 대시보드) | v5 | 09-22 07:34 | false | 저장소 원본 없음(git 기록에 남음) |
| 13 | `workspace-drive` | Web2 | v6 | 09-26 01:58 | false | work |
| 14 | `public-page-edit` | Web1 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 15 | `public-policy-drive` | Web1 | 운영 배포됨(10/31, 버전 번호 미확인) | 2026-10-31 15:38 시작 (승인형 run #171) | false | work — **10/31 배포**: run #171(41177475247, 15:38, main `44705934`=#1622 S46-24 ② Drive 연결: 사진 출처용 drive 권한 요청·받은 권한 확인) success. 이전 운영 소스 SHA는 run summary에만 있어 API로 못 읽음(미확인). |
| 16 | `pc0921-board` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 17 | `pc0914-checklist` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 18 | `joint-struggle-files` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 19 | `press-conference-files` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 20 | `rail-1007-plan` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 21 | `rail-declaration-comments` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 22 | `rail-declaration-content` | Web1 공개 페이지 | 삭제(2026-12-17) | — | — | 운영에서 지움(요청 #3646 ③). 원본 폴더도 저장소에서 뺌 |
| 24 | `rtw-ai-read` | 읽생기 | v7 | 09-21 04:41 | **true** | read-think-write |
| 25 | `rtw-beta-status` | 읽생기 | v1 | 09-21 13:35 | false | read-think-write |
| 26 | `rtw-claim-personal-owner` | 읽생기 | v2 | 09-18 23:23 | false | read-think-write |
| 27 | `rtw-delete-account` | 읽생기 | v4 | 09-26 12:24 | **true** | read-think-write |
| 28 | `rtw-personal-write` | 읽생기 | v2 | 09-18 23:29 | false | read-think-write |
| 29 | `rtw-recommend` | 읽생기 | v8 | 09-21 04:41 | false | read-think-write |
| 30 | `rtw-url-import` | 읽생기 | v8 | 09-21 04:36 | **true** | read-think-write |
| 31 | `drive-summary` | Web2(Drive 읽기용 사본, 배포됨) | v8 이후 갱신(버전 번호 미확인) | 2026-10-24 10:02 시작 (승인형 run #55) | false | **운영 소스 `f4bd56a`**(LIB-스캔글자읽기 #1101; 되돌리기 ref `12acfbf8`; run #55 success, verify_jwt 값 변경 없음). 이전 기록: **운영 소스 `12acfbf8`**(#1028 merge, LIB-글자채우기야간 `text_backfill`; run #45 success, verify_jwt 값 변경 없음). 직전 운영 소스는 10/22 배포 `65c9a96c`(#926)로 추정(그 사이 다른 배포 기록은 못 찾았으나 확인하지 않음). 이하는 v8 시점 기록: work (`0013c56160a62cf45dbd941462f54210104cd105`, #540 main, 사진 글자 Drive 사본 투영 포함). v7→v8·JWT 유지·POST401·OPTIONS204 성공(사용자 실행 보고). 되돌리기 ref `39f1dfec9cd978f9ea5e7c94bca120fb16a0a84e`(v7 소스, #507). v2 출처 미기록 |
| 32 | `basket-files` | Web2(바구니 첨부·사진 글자 읽기·메모 삭제 시 첨부 휴지통·일기 사진 보기) | v5 | 2026-10-18 (승인 버튼) | false | **배포 전**(요청 #4187 식물 기록 영상: `action=photo`가 영상 첨부의 Drive 썸네일도 주고, 새 `action=media`가 영상 첨부 원본을 흘려보냄 — 로그인·owner·그 노트 첨부 확인은 photo와 같음. DB·비밀값 변경 없음, verify_jwt=false 그대로). work (`bd7a19d0bee95c25906bc41e04144d8e5bdef255`, #641 main, owner 전용 `action=photo` 추가). v4→v5·JWT 유지, 비로그인 POST 401·OPTIONS 200(사용자 실행 보고). 되돌리기 ref `34874eff5eb3a83db94cdec5001bcec4ea4b1f9b`(v4 소스, #543) |
| 33 | `share-page-read` | Web1 공유 페이지 읽기(SHARE-현장공유) | 운영 배포됨(버전 번호 미확인) | 2026-10-23 11:02 시작 (승인형 run #44) | false | **운영 소스 `ab008dd4`**(ED-② 공유 사진, 사진 주소 응답 추가; run #44 success, 되돌리기 ref `778cbf4`, verify_jwt 값 변경 없음). work (PR 1 서버)  **BLOG ①(S70-36) 블로그 길 추가 대기**: `{blog:home·board·post}` 요청, 허용 출처 `https://bokdoong.com` 추가, 블로그 세 표·`app_operator_feature_workspace('blog')` 읽기(DB `20261125113100_blog_tables` 적용 뒤 배포, verify_jwt=false 유지, 되돌리기 ref = 배포 직전 운영 SHA를 CC가 기록) |
| 34 | `ai-assist` | Web2 서버 AI 도우미(AI-서버연동, S1은 연결 요약만) | 운영 배포됨(10/31, 버전 번호 미확인) | 2026-10-31 13:13 시작 (승인형 run #169) | **true** | **10/31 배포**: ① run #166 또는 #167(11:00·11:02, main `b220fb24`=#1601, AI 이름 추천) ② run #169(41167680736, 13:13, main `97acca47`; WEEKLY-자료날짜 #1612 merge 직후) 모두 success. 함수·ref 대응과 되돌리기 ref는 run summary에만 있어 API로 못 읽음(미확인). 10/30 배포는 원장 10/30 운영 적용 기록. **운영 소스 `64986f3`**(PRESS 서버 #1098 AI 분류 지침 한 줄; 되돌리기 ref `daed2e7b`; run #53 success, verify_jwt 값 변경 없음). 이전 기록: **운영 소스 `129d200b`**(#1048 주요 일정 제목 다듬기 `schedule_titles`; run #48 success, 되돌리기 ref `a9506005`, verify_jwt 값 변경 없음). 배포 이력(승인형 workflow): 10/22 `eed5df4f`(조직 요약) → `989a9528`(run #41) → 10/23 `a9506005`(run #46, 자료실 AI 분류 보완) → `129d200b`. work (S1 코드·시험) |
| 35 | `share-page-media` | Web2 공유 페이지 사진 올리기·보기 주소·지우기·페이지 완전 삭제(`purge_page`, SHARE-페이지삭제)(ED-통합편집기 ②) | 운영 배포됨(버전 번호 미확인) | 2026-10-23 17:21 시작 (승인형 run #47) | **true** | **운영 소스 `77a83215`**(#1044 사진 같이 지우기; run #47 success, 되돌리기 ref `ab008dd4`). 첫 배포는 10/23 10:35 시작 run #43(ref `ab008dd4`, `first_deploy=true`·verify_jwt=true). verify_jwt 값 변경 없음. work (코드·시험) |
| 36 | `collector-feed` | Web2 수집 받기(CALL-통화메뉴·TG-소식메뉴 2단계, 앱 스크립트가 통화 분석·텔레그램 묶음을 보냄. 읽기 action `context`: 담당조직·프로젝트 이름 목록만, CALL-맥락문서. `archive`는 닫음 — 열쇠 확인 뒤 410 `ARCHIVE_CLOSED`, 요청 #5420) | 운영 중(버전은 functions list) | 2026-11-04 배포(승인형 workflow, CC 확인, 시각은 run 목록) | false | work (코드·시험, 2026-11-04 운영 배포됨) |
| 37 | `onedrive-photos` | Web2 일기 원드라이브 연결·폴더 지정·사진 읽기·사진 지우기(휴지통 이동)(JOURNAL-일기원드라이브, Files.ReadWrite, 고른 폴더 안 사진만) | 운영 배포됨(10/31, 버전 번호 미확인) | 2026-10-31 14:54 시작 (승인형 run #170) | **true** | **10/31 배포**: run #168(41164885048, 12:33, main `cd63516d`=#1607 PHOTO-폴더스위치 ①) → run #170(41174442001, 14:54, main `04153011`=#1619 PHOTO-폴더스위치 B) 모두 success. 이전 운영 소스 SHA는 run summary에만 있어 API로 못 읽음(미확인). 10/28~10/30 배포는 원장 운영 적용 기록. work (코드·시험, 운영 배포됨) |
| 38 | `meeting-transcribe` | Web2 회의 녹음 파일 → 전사 글(Gemini, MTG-녹음초안 2단계. 녹음은 Drive '자료실/회의 녹음'(자료실 드라이브 폴더 바로 아래, S71-02 — 예전 '회의자료/회의 녹음'은 읽기만)에 올리고, 전사 글은 화면에만 돌려줌. MTG-노트북녹음: 노트북 [녹음]·폰 앱 1분 조각 받기·구간 합치기 `rec_*`. REC-서버정리 S49-2: 서버 정리 `job_start`·`job_read`·`job_list`·`job_opened`·`job_retry`는 로그인 owner만, 다음 단계 `job_tick`은 서버 키 HMAC만(게이트는 anon 열쇠로 지남, verify_jwt 그대로 true). S61-5 REC-전사삭제: 전사·정리 시작 입구는 410 `transcribe_off`, 녹음은 `rec_save`로 자료실 '회의 녹음' 폴더에) | 운영 중(버전은 functions list) | 2026-11-04 배포(승인형 workflow, CC 확인, 시각은 run 목록) | **true** | work (코드·시험, 2026-11-04 운영 배포됨) |
| 39 | `gdrive-photos` | Web2 사진 출처 구글 드라이브(S46-24, 사용자 G1 drive 읽기·쓰기): 폴더 목록·켜기/끄기·사진 목록·썸네일·원본/동영상 중계·이름 바꾸기·옮기기·휴지통으로(영구 삭제 없음)·폴더 만들기·이름·휴지통으로. 운영자 작업공간 owner + `gdrive_photos` + Drive 연결 주인만 | 운영 배포됨(10/31 첫 배포, 버전 번호 미확인) | 2026-10-31 15:41 시작 (승인형 run #172, 첫 배포) | **true** | **10/31 첫 배포**: run #172(41177649459, 15:41, main `c10b621b`=#1623 merge) success. 첫 배포라 이전 버전 없음(되돌리기 = 화면이 부르지 않는 상태 유지, 필요하면 사용자 대시보드 판단). 버전 번호·HTTP 검사 결과는 run summary에만 있음. work (코드·시험, 운영 배포됨) |
| 40 | `outside-feed` | Web2 바깥 성명 수집(OUTSIDE-바깥성명 ③, 하루 3번 GitHub 예약이 단체 성명 게시판·외국 매체 RSS를 읽기만 함. 화면 입구 `catalog`·`expand`는 로그인 owner만) | 운영 중(버전은 functions list) | 2026-11-04 배포(승인형 workflow, CC 확인, 시각은 run 목록) | false | work (코드·시험, 2026-11-04 운영 배포됨) |
| 41 | `phone-push` | Web2 폰 알림(APP-폰알림 N3, FCM으로 웹2 폰 앱에 보냄. 사용자 입구 `register`·`unregister`·`devices`·`test`와 알림 줄·최근 알림용 `notices`·`opened`·`recent`(UI-앱안알림 4·5)는 로그인 owner만, 예약 입구 `run`은 GitHub 예약 비밀 헤더만) | 운영 중(버전은 functions list) | 2026-11-23 16:46 시작 승인형 workflow run 45133531632, ref `c4aa8874`(첫 배포 2026-11-01 12:09, 성공 13번; 2026-11-25 S70-50 실행 로그 대조) | false | work (코드·시험, 운영 배포됨) |
| 42 | `news-feed` | Web2 뉴스 클리핑 수집(NEWS-클리핑 B, 하루 3번 GitHub 예약이 켠 매체 RSS·구글 뉴스 검색 RSS·채널 기사 원문을 읽기만 함. 화면 입구 `catalog`·`fill_now`·`open`·`translate`는 로그인 owner만) | 운영 중(버전은 functions list) | 2026-11-04 배포(승인형 workflow, CC 확인, 시각은 run 목록) | false | work (코드·시험, 2026-11-04 운영 배포됨) |
| 43 | `cloud-files` | Web2 파일 탐색기(FILES-클라우드탐색기 ③, 원드라이브·구글 드라이브 내 드라이브 목록 색인 맞추기·썸네일·원본 중계·오피스/구글 문서 PDF 미리보기·열기 주소. S48-45 쓰기: 이름·새 폴더·같은 클라우드 옮기기·그 클라우드 휴지통·원드라이브↔구글 1개 200MB 옮기기, 모두 `confirm:true`). 운영자 작업공간 owner + `files` + (구글) Drive 연결 주인 / (원드라이브) 그 작업공간 연결만 | 운영 중(버전은 functions list) | 2026-11-04 배포(승인형 workflow, CC 확인, 시각은 run 목록) | **true** | work (코드·시험, 2026-11-04 운영 배포됨) |
| 44 | `note-import` | Web2 노트 '주소로 가져오기' 읽기 입구(NOTE-읽생기아이디어-남은것 ④ 주소로 가져오기 1단계, 로그인한 작업공간 owner가 준 https 주소 하나를 읽어 제목·사이트·저자·날짜·본문 글자만 돌려줌. 읽기 전용 — 노트 표에 쓰지 않음, AI 호출 없음) | 운영 중(버전은 functions list) | 2026-11-24 15:00 시작 승인형 workflow run 45337250059, ref `87805d3e`(첫 배포 2026-11-11 10:34, 성공 12번; 2026-11-25 S70-50 실행 로그 대조) | **true** | work (코드·시험, 운영 배포됨) |
| 45 | `release-notes-sync` | Web2 개발 기록 서버 표 채우기(UPDATE-운영자전용기록업데이트소식 PR1: main의 Pages 배포 workflow가 묶은 기록을 POST, 함수 코드가 GitHub Actions OIDC 토큰의 서명·저장소·main·workflow 파일을 확인한 뒤 service_role로 `app_release_notes_put`) | 운영 중(버전은 functions list) | 2026-11-21 10:27 시작 승인형 workflow run 44850324311, ref `68c94384`(첫 배포 2026-11-15 20:40, 성공 2번; 2026-11-25 S70-50 실행 로그 대조) | false | work (코드·시험, 운영 배포됨) |
| 46 | `record-backup` | Web2 '내 기록 백업'(PRIVACY-백업안내, 시안 #2677): 로그인한 owner의 기록을 사용자 토큰으로 읽어(owner RLS 그대로) 그 작업공간 구글 드라이브 '노조+ 백업/날짜' 폴더에 csv·읽기용 문서로 저장, 최근 4주만 남김. 서버에 사본 없음 | 운영 중(버전은 functions list) | 2026-11-25 05:55 시작 승인형 workflow run 45485777538, ref `eb4fe8f8`(첫 배포 2026-11-18 18:07, 성공 10번; 2026-11-25 S70-50 실행 로그 대조) | **true** | work (코드·시험, 운영 배포됨) |
| 47 | `mcp-read` | Web2 Claude 읽기 연결 입구(MCP-Claude읽기 M-4, 설계 `docs/design/mcp-claude-read.md` 4.4·5절): claude.ai 원격 MCP 커넥터가 Supabase OAuth 위임 열쇠로 부르는 읽기 전용 입구. 열쇠 없는 호출엔 401 + `resource_metadata`, 도구 7개는 같은 열쇠로 DB 읽기 함수 `app_mcp_*`만 부름(서버 키 안 읽음). 텔레그램 수집함 도구 `tg_search`·`tg_get`은 내림(요청 #5420) | 운영 중(버전은 functions list) · **배포 필요**(S70-56 열쇠 확인을 `/auth/v1/oauth/userinfo`로 바꾼 코드가 main에 들어간 뒤 재배포, 되돌리기 ref `68c94384`) | 2026-11-21 10:19 시작 승인형 workflow run 44849477279, ref `68c94384`(첫 배포 2026-11-20 09:19, 성공 2번; 2026-11-25 S70-50 실행 로그 대조) | false | work (코드·시험, 운영 배포됨 · S70-56 판 배포 전) |
| 48 | `account-delete` | Web2 내 프로필 [계정 삭제](S69 STORE-계정삭제, 구글 플레이 '앱 안 계정 삭제'): 로그인한 본인 열쇠로 DB `app_account_delete_check`·`app_account_delete('삭제')`만 부름(무엇을 지울지는 DB가 auth.uid()로 정함, 화면이 보낸 id 없음). 서버 키는 DB가 돌려준 사진 파일 경로(`share-page-media`·`team-event-media`, 모양 다시 확인)를 버킷에서 지우는 데만. 끝나면 그 사람 모든 로그인 끊기(`/auth/v1/logout?scope=global`, 본인 열쇠). Auth 계정은 지우지 않음 | 운영 중(버전은 functions list) | 2026-11-24 13:16 시작 승인형 workflow run 45325260547, ref `1c3b7b32`(첫 배포 2026-11-24 13:16, 성공 1번; 2026-11-25 S70-50 실행 로그 대조) | **true** | work (코드·시험, 운영 배포됨) |
| 49 | `csp-report` | Web2 화면 보안 규칙(CSP) 위반 보고 받는 곳(SEC-Web2CSP I-5, 2026-11-25 사용자 결정: 막는 단계 전 2주 숫자로 보기): 첫 화면·로그인 화면의 보고 전용 CSP가 `report-to`·`report-uri`로 보낸 위반에서 지시어·막힌 주소 출처(origin)·개수만 골라 service_role로 `app_csp_report_add`에 넘김(날짜는 DB가 서울 날짜로). 쿼리·경로·토큰·사용자 id·문서 주소·코드 조각은 남기지 않음. 16KB·보고 20개·초당 30번 상한, Web2 허용 출처 문서의 보고만 셈 | 배포 대기 | 없음(첫 배포 전) | false | work (코드·시험, 배포 대기) |
| 50 | `arsenal-photo` | Web2 아스날 화면 바깥 사진 중계(사용자 요청 2026-12-04): 로그인한 운영자 작업공간 owner(+ 서버 허용 표 기능 키 `arsenal`)가 준 https 사진 주소 하나를 서버가 대신 받아 이미지 바이트만 돌려줌(저장 없음). 주소 모양·이름 풀이·리다이렉트 재검사는 note-import와 같은 `guard.ts`, 읽기는 공용 `feed-fetch.ts`. 8MB·8초·분당 60번·동시 4(사용자)·12(전체), 사진 5종(jpeg·png·webp·gif·avif)만 | 배포 대기 | 없음(첫 배포 전) | **true** | work (코드·시험, 배포 대기) |
| 51 | `tg-send` | Web2 텔레그램 보내기(TGSEND PR3, 요청 #4380, 설계 `docs/design/tg-send.md` 8절): Claude 연결 위임 길 `mcp-find`·`mcp-prepare`·`mcp-confirm`(옛 `mcp-send`는 TGSEND2 PR7에서 닫음 — 410 `USE_PREPARE`. 위임 열쇠 + OAuth userinfo + 같은 열쇠 DB 문지기 뒤에만 서버 키·텔레그램, 첨부는 그 뒤에만 본인 드라이브 연결로 읽기 — TGSEND2-FILE)와 화면 길 `status`·`login-*`·`disconnect`·`app-confirm`·`app-file`·`app-find`·`app-find-groups`(일반 로그인 + 위임 열쇠 401 + `app_tg_send_login_check`. 단체방은 TGSEND2 PR5 — 화면 [보내기]로만). GramJS `npm:telegram@2.26.22`(Node 판, 2.26.21은 브라우저 판이라 연결 안 됨 — TGSEND-CONN). 비밀값 `TG_API_ID`·`TG_API_HASH`·`TG_SEND_SESSION_KEY`(없으면 TG_NOT_READY) | 배포 대기 | — | false | work — **첫 배포**: `first_deploy=true`, `verify_jwt=false`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → `mcp-read`를 직전 ref로 되돌리면 이 함수를 부르는 곳이 없어짐(화면은 PR4 전까지 안 부름) |
| 52 | `photo-looks-drive` | Web2 폰 앱 사진 '뜻 숫자 묶음' 드라이브 보관(DBSIZE125 PR-B 1단계, 요청 #3646, 조사 `docs/qa/db-size-20261217.md` 8절 A, 사용자 결정 12/17 '보이는 앱 폴더'): 로그인한 owner의 작업공간 드라이브 연결로 내 드라이브 '사진 뜻 숫자' 폴더(앱 표식)에 조각 파일을 넣고(`put`)·목록(`list`)·읽기(`get`). 조각 머리만 확인, DB 쓰기 없음, 새 Google 권한·비밀값 없음 | 배포 대기 | 없음(첫 배포 전) | **true** | work — **첫 배포**: `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → 폰 앱이 이 함수를 못 부르면 DB 길(옛 방식)로 돌아가므로 그대로 두거나, 사용자가 대시보드에서 삭제 판단 |
| 53 | `wardrobe-sheet` | Web2 옷장 시트 가져오기(요청 #4756, 설계 `docs/design/wardrobe-sheet.md`): 로그인한 owner의 작업공간 드라이브 연결로 본인 소유 시트의 탭 '전체목록'과 그림 폴더 목록, 옷 노트에 적힌 폴더 밖 사진의 내용 지문을 읽고(`pick`·`read`, 요청 4857번), 옷 노트에 적힌 그림(옷 그림·사진·입은 그림·기준 몸)만 줄여서 보여 줌(`picture`). 읽기 전용(드라이브 GET만), DB 쓰기·새 Google 권한·비밀값 없음 | 배포 대기 | 없음(첫 배포 전) | **true** | work — **첫 배포**: `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → 옷장 ⋯ [시트 연결]을 쓰지 않으면 부르는 곳이 없으므로 그대로 두거나, 사용자가 대시보드에서 삭제 판단 |
| 54 | `weather-feed` | Web2 옷장 오늘 날씨(요청 #4756, 설계 `docs/design/wardrobe-weather.md`): 로그인한 owner의 옷장 지역(DB 함수 `app_weather_today`가 정함, 요청 값 안 읽음)의 사흘 예보를 격자마다 하루 한 번 Open-Meteo에서 받아 `app_weather_days`에 저장. 목록에 있는 격자의 위도·경도만 바깥으로 나감, 새 비밀값·Google 권한 없음 | 배포 대기 | 없음(첫 배포 전) | **true** | work — **첫 배포**: DB `20261220003000_weather_days` 적용 뒤 `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → 배포 전이거나 멈추면 화면이 계절로 고르므로 그대로 두거나, 사용자가 대시보드에서 함수 삭제 판단 |
| 55 | `plant-info` | Web2 식물 정보 채우기(요청 4910번, 설계 `docs/design/plant-info.md`): 로그인한 owner가 준 식물 이름(+학명)만으로 AI(ai-assist와 같은 공용 OpenAI 길·같은 열쇠 `WEB2_OPENAI_API_KEY`·모델 `WEB2_AI_MODEL`, 웹 검색 도구를 쓸 수 있으면 씀)에 한 번 물어 검사한 칸 JSON(학명·과·원산지·생활형·크기·서울 겨울나기·견디는 기온·한 해·번식·이야기)을 돌려줌. DB는 로그인 토큰으로만(owner 확인·AI 사용량 읽기·더하기·월 한도 함수), 노트 표는 읽지도 쓰지도 않음. 하루 횟수(모든 AI 합계 80)·월 상한·사람별 한도는 ai-assist와 같은 기준. 새 비밀값·DB·RLS 변경 없음 | 배포 대기 | 없음(첫 배포 전) | **true** | work — **첫 배포**: `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → 화면이 이 함수를 부르지 않으면(식물 화면 갈래 merge 전) 그대로 두거나, 사용자가 대시보드에서 함수 삭제 판단 |
| 56 | `tg-bot` | Web2 텔레그램 봇(TGBOT PR3, 설계 `docs/design/tg-bot-commands.md` 4·5·10절): 웹훅 `POST tg-bot`(텔레그램 비밀 머리글 `X-Telegram-Bot-Api-Secret-Token`을 같은 시간 비교, 틀리면 401. 그 뒤로는 늘 200 — 1:1 방 + 보낸 이 = 방 = 묶인 값일 때만 처리, 받은 묶음 번호·메시지 번호마다 한 번), 예약 `action=tick`(머리글 `X-Tg-Bot-Tick` — Edge 비밀값과 같거나, 금고 값 `web2_tgb_tick`의 지문(`app_cron_keys`, `_shared/cron-key.ts`)과 맞을 때만), 처음 한 번 하는 등록 `action=setup`(같은 공유 비밀값 — 텔레그램에 웹훅(받는 종류 셋·밀린 것 버리기·비밀 머리글)과 명령 목록을 등록, 틀리거나 실패하면 같은 401), 화면 길 `status`·`oauth-start`·`pair-code`·`disconnect`(일반 로그인 + 위임 열쇠 401 + DB의 주인·봇 줄 확인), 되돌아오기 `GET action=oauth-callback`(state 한 번 쓰기 + PKCE + 사람 확인). 기록은 봇 연결의 위임 열쇠로 기존 읽기 함수와 `app_mcp_write`만 부르고, 서버 키는 봇 상태용 서버 전용 DB 함수(`app_tg_bot_*`)와 문지기(`tgb_google_gate`) 통과 뒤 구글 연결 읽기에만 쓴다. 갱신 열쇠는 AES-256-GCM 암호문만 저장(접근 열쇠는 저장 안 함). 비밀값 `TG_BOT_TOKEN`·`TG_BOT_WEBHOOK_SECRET`·`TG_BOT_SESSION_KEY`(`TG_SEND_SESSION_KEY`와 다른 값)·`TG_BOT_TICK_SECRET`·`TG_BOT_OAUTH_CLIENT_ID`(·`_SECRET`)·`TG_BOT_USERNAME`·`TG_BOT_APP_URL`(없으면 웹훅은 아무 일도 안 하고 화면 길은 NOT_READY) | 배포 대기(CC 보안 검토 전) | — | false | work — **첫 배포**: `first_deploy=true`, `verify_jwt=false`, `expect_unauth_401=true`(머리글 없는 POST는 401). 순서: DB(2) → 설정 화면(4) → 이 함수. 되돌리기: 이전 버전 없음 → 텔레그램 웹훅 등록을 지우고 봇 연결 줄(`app_mcp_clients`의 봇 줄)을 끈 상태로 둠 |
| 57 | `photo-places` | Web2 사진 장소별 보기(이슈 #5455, 설계 `docs/design/photo-more-features.md` 4절): `config`(로그인한 운영자에게만 지도 그리기용 브라우저 열쇠) · `name`(장소 칸 이름 — DB `app_photo_place_names_take`가 한 번 20칸·하루 200칸을 먼저 센 뒤 구글 Geocoding v4에 칸 가운데만 묻고 `app_photo_place_names_put`으로 넣음). DB는 로그인 토큰으로만(서버 키 없음), 서버 허용 표 `full_app` 확인. 비밀값 `MAPS_BROWSER_KEY`·`MAPS_GEOCODE_KEY`(없으면 '아직 켜지 않음'으로 답), 설정값 `MAPS_MAP_ID`(없어도 됨) | 배포 대기 | 없음(첫 배포 전) | **true** | work — **첫 배포**: DB `20270125000000_photo_place_names` 적용 뒤 `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → 화면이 못 부르면 장소 목록(이름 없이)만 보이므로 그대로 두거나, 사용자가 대시보드에서 삭제 판단 |
| 58 | `store-copy` | Web2 작은 사진 사본을 Cloudflare 저장에도 두기(이슈 #5560, 설계 `docs/design/big-data-off-supabase.md` 7~9절): 로그인한 owner의 작은 사진 표(`app_photo_thumbs`)를 **그 사람 로그인으로** 읽어(RLS 그대로) Worker `bokdoong-store`에 보냄(`sync`)·숫자 대조(`check`)·모자란 것 채우기(`fill`). 전체 기능 작업공간만, 위임 열쇠 401. DB 쓰기 없음. 새 비밀값 `STORE_INGEST_SECRET`(없으면 `{off:true}`) | 배포 대기 | 없음(첫 배포 전) | **true** | work — **첫 배포**: `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true`. 되돌리기: 이전 버전 없음 → 비밀값을 지우면 꺼짐, 화면은 이 함수가 없어도 전과 같음 |

`arsenal-photo`(50행)는 **배포 대기**다(사용자 요청 2026-12-04). 로그인한 운영자 화면만 부르므로 `verify_jwt=true`. 함수 코드가 다시 Auth 확인 → owner 정확히 1 → `app_operator_feature_workspace('arsenal')`가 그 작업공간인지 확인한다. 새 비밀값·DB·RLS·CSP 변경 없음. 첫 배포는 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`. 이전 버전이 없으므로 되돌리기는 화면이 아직 이 함수를 쓰지 않는 상태 유지, 필요 시 대시보드에서 함수 삭제 판단.

`csp-report`(49행)는 **배포 대기**다(SEC-Web2CSP I-5). 부르는 쪽은 브라우저의 CSP 보고 장치뿐이고 보고에는 로그인 토큰이 붙지 않으므로 `verify_jwt=false`를 선택한다. 새 비밀값은 없다. 함수 코드가 방법(POST만, OPTIONS는 204)·형식(`application/reports+json`·`application/csp-report`·`application/json`만, 그 밖 415)·크기(16KB 넘으면 413)·초당 횟수(함수 한 벌에 30번, 넘으면 429)·모양(400)·보고한 문서의 출처(`_shared/web-cors.ts` 허용 출처만, 밖이면 세지 않고 204)를 확인한다. DB 함수 `app_csp_report_add`(migration `20261125220000_csp_reports`)는 service_role만 부르고 지시어 목록·출처 모양·하루 300줄 상한(넘으면 그 지시어의 `other`로 합침)을 다시 검사한다. 순서: DB `20261125220000_csp_reports` 적용 → 첫 배포(`first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=false` — 로그인 검사 함수가 아니므로 비로그인 POST는 401이 아니라 415) → Cloudflare Worker 배포(이때부터 브라우저가 보고를 보냄). 이전 버전이 없으므로 되돌리기는 Worker를 이전 커밋으로 재배포(보고를 보내지 않음), 필요 시 사용자가 대시보드에서 함수 삭제 판단.

`mcp-read`(47행)는 **운영 배포됨**이다(마지막 2026-11-21 10:19 시작 승인형 workflow run 44849477279, ref `68c94384`(첫 배포 2026-11-20 09:19, 성공 2번; 2026-11-25 S70-50 실행 로그 대조))(S67-22, MCP-Claude읽기 M-4). `verify_jwt=false`를 고른 이유: MCP 로그인은 열쇠 없는 첫 호출에 함수가 직접 `401` + `WWW-Authenticate: Bearer resource_metadata=…`를 돌려줘야 시작되고, 보호 자원 정보 문서(`GET …/.well-known/oauth-protected-resource`)는 로그인 전에 읽혀야 하기 때문이다(관문이 먼저 막으면 이 헤더가 없다). 대신 함수 코드가 인증한다: 열쇠에 `client_id`가 있어야 함 → Auth OAuth 서버로 열쇠 확인(`GET /auth/v1/oauth/userinfo`, `sub` 일치. S70-56에서 `/auth/v1/user`에서 바꿈 — Supabase Auth 수정 #2898 뒤엔 위임 열쇠로 `/user`가 403이 되므로. 이 판은 **아직 배포 전**, 재배포는 CC가 승인형 workflow로 `verify_jwt=false` 유지·`expect_unauth_401=true`, 되돌리기 ref `68c94384`)(일반 Web2 로그인 열쇠는 거절, 이 입구는 위임 열쇠만 받으므로 M-2 위임 열쇠 검사 대상에서 뺌) → 같은 열쇠로 `POST /rest/v1/rpc/app_mcp_*`만 → DB 문지기(`private.app_mcp_gate`)가 허용 클라이언트·작업공간 소유자·스위치·끊기 시각·상한을 다시 확인. 서버 키·새 비밀값 없음(`SUPABASE_URL`·`SUPABASE_ANON_KEY`만). 순서: DB M-3 적용 → 첫 배포(`first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=true`, OPTIONS 204) → M-6 Auth OAuth 서버·클라이언트. 이전 버전이 없으므로 되돌리기는 클라이언트를 등록하지 않은 상태 유지, 필요 시 사용자가 대시보드에서 함수 삭제 판단.

`release-notes-sync`(45행)는 **운영 배포됨**이다(마지막 2026-11-21 10:27 시작 승인형 workflow run 44850324311, ref `68c94384`(첫 배포 2026-11-15 20:40, 성공 2번; 2026-11-25 S70-50 실행 로그 대조))(S62-19 UPDATE-운영자전용기록업데이트소식 PR1). 부르는 쪽은 `.github/workflows/pages-deploy.yml` 하나뿐이고 사용자 로그인이 없으므로 `verify_jwt=false`를 선택한다. 새 비밀값은 없다: 함수 코드가 GitHub Actions OIDC 토큰(발급자 `token.actions.githubusercontent.com`, 대상 `web2-release-notes-sync`)을 GitHub 공개 키로 RS256 서명 확인하고 저장소 `mj880616/work`·`refs/heads/main`·workflow 파일 `pages-deploy.yml@refs/heads/main`·이벤트 push|workflow_dispatch가 모두 맞을 때만 받는다. 토큰이 없거나 틀리면 401, 모양이 틀리면 400. 저장 커밋은 몸통이 아니라 토큰의 `sha`를 쓴다. 화면은 이 함수를 부르지 않는다(운영자 읽기는 DB 함수 `app_release_notes_read`). 순서: DB `20261115190000_release_notes_store` 적용 → 첫 배포(`first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=true`) → PR merge(Pages 배포가 처음으로 채움). 이전 버전이 없으므로 되돌리기는 workflow의 보내기 단계를 끄는 것(실패해도 Pages 배포는 계속), 필요 시 사용자가 대시보드에서 함수 삭제 판단.

`note-import`(44행)는 **운영 배포됨**이다(마지막 2026-11-24 15:00 시작 승인형 workflow run 45337250059, ref `87805d3e`(첫 배포 2026-11-11 10:34, 성공 12번; 2026-11-25 S70-50 실행 로그 대조))(NOTE-읽생기아이디어-남은것 ④ 주소로 가져오기 1단계 서버, 설계 `docs/design/note-import-by-url.md`, 사용자 2026-11-11 결정: https만·새 함수·하루 횟수는 `fetch_n` 함께 씀·AI 읽기는 범위 밖). 새 노트 창에서 로그인한 사람만 부르고 예약 호출이 없으므로 `verify_jwt=true`를 선택한다(게이트가 로그인 없는 요청을 먼저 401로 막음). 함수 코드도 다시 Auth 서버로 로그인을 확인하고 본인 `app_workspace_members` 행이 `owner`인 작업공간이 정확히 하나일 때만 받는다. 작업공간은 서버가 정하고, 몸통은 `{url}` 하나뿐이다(작업공간·사용자 값이 섞이면 400). 사진 받기 모드(2026-12-03 노트 사진 주소 붙여넣기, 사용자 B안)는 몸통이 `{url, as:"image"}` 둘뿐이며(다른 키는 400) 같은 주소 규칙·이름 풀이 확인·리다이렉트 재검사를 지나 사진 바이트(JPEG·PNG·GIF·WEBP만, SVG 거절, 8MB까지)를 base64로 돌려준다. 저장은 화면이 기존 노트 사진 길로 한다. verify_jwt=true 그대로. 운영자 전용 기능이 아니다(작업공간 owner 누구나 자기 것으로).
읽는 주소는 `_shared/news-url.ts`의 열린 주소 규칙(https·기본 포트·숫자 IP·localhost·내부 이름·Supabase 호스트·아이디/비밀번호 금지)을 그대로 쓰고, 요청을 보내기 직전마다 이름을 풀어 풀린 주소가 하나라도 사설·루프백·링크로컬·메타데이터·예약 대역이면 보내지 않는다(`_shared/address-guard.ts`, 리다이렉트 단계 포함). 공용 읽기(`_shared/feed-fetch.ts`)의 상한(리다이렉트 3번·응답 2MB·요청 10초)에 — 직접 저장 한 쪽은 robots 안 봄(S68-23, 11/22 사용자 결정: `skipRobots: true`는 이 함수만, 수집 함수는 robots.txt 먼저 그대로) — 가져오기 전체 25초·글자 판(html·xhtml·text)만·본문 2만 자·하루 60번(`app_news_days.fetch_n`, 뉴스 기사 열기와 함께 셈)을 더한다. 서비스 역할 키는 owner 확인 읽기와 하루 횟수 한 칸에만 쓴다(노트·문서 표에 닿지 않음). 새 비밀값·DB 변경 없음.
첫 배포는 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`로 한다. 이전 버전이 없으므로 되돌리기는 화면(다음 PR)이 아직 이 함수를 쓰지 않는 상태 유지, 필요하면 사용자가 대시보드에서 삭제를 판단한다. 배포 뒤 확인할 것: 런타임의 이름 풀이(`Deno.resolveDns`)가 되는지 — 안 되면 함수가 확인 없이 읽지 않고 503 `LOOKUP_UNAVAILABLE`을 돌려준다(닫힌 쪽 실패, 로그 코드만. 설계 메모 9절).

`cloud-files`(43행)는 **2026-11-04 운영 배포됨**(승인형 workflow, 위 표)이다. 아래는 첫 배포 전 설계 기록이다(S48-12b, `docs/design/files-explorer.md` 3·4·5절). 로그인한 운영자 작업공간 owner만 부르고 예약 호출은 아직 없으므로(밤 갱신은 ⑧에서 따로 판단) `verify_jwt=true`. 함수 코드가 다시 Auth 확인 → owner 행 정확히 1개 → 로그인 토큰으로 `app_my_features()`에 `files` → (구글) `app_operator_feature_workspace('files')`가 그 작업공간이고 Drive 연결 작업공간(kptu-work)과 같은지 / (원드라이브) 그 작업공간의 `app_onedrive_connections` 행과 범위(Files.ReadWrite, `.All` 섞이면 거절)를 확인한다. 새 비밀값·새 OAuth 범위 없음(원드라이브는 기존 `ONEDRIVE_CLIENT_ID`·`ONEDRIVE_CLIENT_SECRET`·`ONEDRIVE_TENANT`, 구글은 `public_policy_drive_config`). 서버 키는 새 색인 표 `app_cloud_items`·`app_cloud_sync`·`app_cloud_stars`(migration `20261102160000`) 읽기·쓰기, 연결 토큰 읽기와 원드라이브 새 갱신 토큰 저장에만 쓴다. 영구 삭제·휴지통 비우기·공유 링크·권한 만들기는 함수에 없다(시험이 문자열로 막음). 쓰기(S48-45 ⑤·⑦)는 같은 문을 지난 뒤 `confirm:true`와 그 작업공간 색인 안(휴지통 아님) 항목일 때만 하고, 휴지통은 원드라이브 `DELETE /me/drive/items/{id}`(원드라이브 휴지통)·구글 `trashed:true`로만 보낸다(구글 DELETE는 영구 삭제라 보내지 않음, 시험이 막음). 클라우드 사이 옮기기는 원본을 받는 대로 이어 올리기로 보내고 크기·해시를 맞춘 뒤에만 원본을 휴지통으로 보낸다. 새 비밀값·새 OAuth 범위 없음. 첫 배포는 DB `20261102160000` 적용 뒤 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`. 이전 버전이 없으므로 되돌리기는 화면(④)이 아직 부르지 않는 상태 유지, 필요 시 대시보드에서 함수 삭제 판단.

`cloud-files` 올리기·별표(S49-33, FILES-통합 2-④, `docs/design/files-unified-plan.md` O절): 인증 경계·`verify_jwt=true`·운영자 기능 검사는 그대로(같은 사용자 문). 새 동작 `upload_open`·`upload_resume`·`upload_progress`·`upload_done`·`star`는 모두 `confirm:true`. `upload_open`은 받을 폴더(색인 안)·이름 규칙·크기(200MB 넘으면 `big:true`, 2GB까지)를 본 뒤 작업표 `app_cloud_jobs`에 기기 줄(`origin='device'`) 하나를 만들고 받을 클라우드의 이어 올리기 자리를 연다. 자리 주소는 `app_cloud_job_uploads`(service role만)에 두고 그 한 건 응답에만 싣는다(`job_list` 등 다른 응답에는 없음, 시험). 구글 자리는 요청 `Origin`이 Web2 주소 4곳(`_shared/web-cors.ts`)일 때만 그 Origin으로 열고(브라우저 조각 CORS), 다른 Origin이면 403. 파일 바이트는 Edge를 거치지 않는다(브라우저가 자리로 직접). `upload_done`은 화면이 준 id를 믿지 않고 클라우드에 다시 물어 받을 폴더·크기·만든 시각이 맞을 때만 색인에 넣는다. 서버 이어 실행·예약은 기기 줄을 잇지 않는다. `star`는 색인 안 항목의 별표 표(`app_cloud_stars`, service role만 씀)를 켜고 끈다. 새 표·새 권한·새 비밀값 없음(DB migration 없음).

`cloud-files` 구글 휴지통 영구 삭제(FILES-휴지통영구삭제, 사용자 결정 2026-11-28 "1 서버에 길을 둬요"): 인증 경계·`verify_jwt=true`는 그대로(같은 사용자 문, 새 함수 없음). 새 동작 `purge`는 `confirm:true`, `source:'gd'`만, 1~100개. 화면이 보낸 id를 믿지 않고 줄마다 그 작업공간 연결 토큰으로 구글에 `id,trashed,ownedByMe,driveId,capabilities(canDelete)`를 다시 물어 휴지통에 있는 내 파일·내 드라이브(공유 드라이브 아님)·지울 수 있음일 때만 `DELETE /files/{id}`(영구 삭제)를 보낸다. 아니면 그 줄만 실패(`not_in_trash`·`cannot_delete`). 기존 `drive` 범위 그대로(새 OAuth 범위·새 비밀값·DB 변경 없음). 휴지통 비우기(`emptyTrash`)·원드라이브 영구 삭제는 여전히 없다(시험이 문자열로 막음). 로그는 단계 이름·상태 숫자만(파일 이름·id 없음). 위 첫 배포 설계 기록의 '영구 삭제는 함수에 없다'는 이 결정으로 구글 휴지통 안 파일에 한해 바뀌었다.

`cloud-files` 원드라이브 원본 직접 받기 주소(요청 #4954): 인증 경계·`verify_jwt=true`는 그대로(같은 사용자 문). 새 동작 `media-url`은 `media`와 같은 확인(로그인 → owner 행 → 그 작업공간 원드라이브 연결 → 색인 안 파일)을 지난 뒤, Microsoft가 그 파일 하나에 준 짧게 사는 사전 인증 주소만 그 응답 하나에 싣는다(원본 바이트는 Edge를 거치지 않음). 접근·갱신 토큰은 싣지 않고 주소는 로그·DB에 남기지 않는다. 주소 호스트는 화면 CSP `ONEDRIVE_MEDIA`와 같은 묶음만(`DIRECT_HOSTS`, 시험이 맞춰 봄). 구글 드라이브는 같은 종류의 주소가 없어 415(`direct_unsupported`)이고 `media` 중계 그대로다. `media`의 원드라이브 길은 옛 폰 앱이 다 바뀔 때까지 남긴다. 새 OAuth 범위·새 비밀값·DB 변경 없음. 항목 정보에 받기 주소가 빠져 오면 같은 파일의 `/content`가 302로 주는 주소를 같은 검사 뒤 쓴다(`onedrive-photos/graph.ts` `directAddress`, `onedrive-photos`의 `media-url`·사진 정보 고치기와 공용 — 이 파일이 바뀌면 두 함수를 함께 배포). 접근 토큰은 Graph에만 보내고, 로그에는 까닭 이름과 호스트 끝 두 마디만 남긴다.

`cloud-files` 서버 예약 입구(S49-32, FILES-통합 2-②b, `docs/design/files-unified-plan.md` M절): `verify_jwt=true`는 그대로다. GitHub 예약(`.github/workflows/cloud-files-jobs-cron.yml`, 5분마다, 저장소 변수 `CLOUD_FILES_CRON_ENABLED=true`일 때만)이 프로젝트 anon(legacy JWT) 열쇠(GitHub 비밀값 `CLOUD_FILES_GATEWAY_KEY`)로 게이트만 지나고, 함수 코드가 `x-cloud-files-cron-secret` 머리를 새 비밀값 `CLOUD_FILES_CRON_SECRET`(32자 이상, GitHub·Supabase Edge 두 곳 같은 값)과 SHA-256 고정 길이로 비교한다. 이 입구는 사용자 문보다 먼저 가르고, 할 수 있는 일은 서버가 정한 운영자 작업공간(`app_operator_feature_workspace('files')`)의 멈춘 `origin='cloud'` 전송 줄(기다림·보내는 중)을 다음 실행 한 번으로 깨우는 것 하나다. 몸통은 빈 `{}`만, 작업 열쇠(`x-cloud-job-tick`)나 다른 기능의 예약 열쇠가 함께 오면 401. 비밀값 미등록이면 늘 401(입구가 닫힌 상태).

`news-feed`(42행)는 **2026-11-04 운영 배포됨**(승인형 workflow, 위 표)이다. 아래는 배포 전 설계 기록이다(NEWS-클리핑 B, `docs/design/news-clipping.md`). 예약 호출(`.github/workflows/news-feed.yml`, 서울 08·13·18시 22분)은 사용자 로그인이 없으므로 `verify_jwt=false`를 선택한다. 예약 입구(`run_plan`·`run`)는 함수 코드가 `x-news-feed-cron-secret` 헤더를 새 비밀값 `NEWS_FEED_CRON_SECRET`(32자 이상)과 SHA-256 고정 길이로 비교한다. 화면 입구는 Auth 서버로 로그인을 확인하고 본인 `app_workspace_members` 행이 `owner`인 작업공간 하나만 받으며, 몸통은 기사 id뿐(주소 안 받음)이다. 열쇠가 없거나, 두 입구의 열쇠가 함께 오거나, 다른 기능의 비밀 헤더가 붙으면 401이다. 자동으로 읽는 주소는 `_shared/news-catalog.ts` 허용 호스트뿐이고, 채널 기사 원문은 `_shared/feed-fetch.ts`의 열린 주소 규칙(https·기본 포트·IP·내부 이름·Supabase 호스트 금지, 리다이렉트마다 다시 검사, robots 먼저)으로만 읽는다.
`news-feed` 원문 robots(S68-25, 2026-11-22 사용자 결정): 기사 원문 한 쪽(원문 미리 저장·대기 기사·다시 읽기·`open`·`save_url`)은 robots.txt를 보지 않는다(공용 읽기 `skipRobots: true`). 매체 피드(RSS) 읽기는 robots 확인 그대로. 간격·읽는 수 상한·크기·시간 상한·열린 주소 규칙·리다이렉트 재검사·정직한 User-Agent·유료벽·봇 확인 안 넘기는 그대로, verify_jwt(false)·입구 인증 변화 없음.
`news-feed` 본문 번역(`translate`, S52-12 NEWS-원문먼저번역 ②): 비밀값 `GOOGLE_TRANSLATE_API_KEY`(사용자가 대시보드에서 등록, 값은 어디에도 기록 안 함)가 있으면 Google Cloud Translation v2(`translation.googleapis.com`, 열쇠는 `x-goog-api-key` 헤더로만)로 번역하고, 없거나 실패하면 기존 AI 번역(`WEB2_OPENAI_API_KEY`)으로 돌아간다. 입구·로그인·owner·하루 한도·저장 칸·verify_jwt(false)는 그대로다.

`meeting-transcribe`(38행)는 **2026-11-04 운영 배포됨**(승인형 workflow, 위 표)이다. 아래는 첫 배포 전 설계 기록이다(MTG-녹음초안 2단계, PR B). 사업 보고 › [회의] 입력 창에서 로그인한 소유자만 부르고 예약 호출이 없으므로 `verify_jwt=true`를 선택한다. 함수 코드도 Auth 서버로 로그인을 다시 확인하고 본인 `app_workspace_members` 행이 `owner`인 작업공간만 받는다.
서버 키는 작업 표 `app_meeting_transcribe_jobs`(migration `20261029071500`, service_role은 정한 칸만 넣기·고치기, 지우기 없음)·Drive 연결 설정 읽기·사용량 기록(`app_ai_external_usage` 넣기)에만 쓴다. 회의 읽기·회의자료 링크 행 넣기·이번 달 사용량 읽기는 호출한 사람의 토큰(소유자 RLS)으로 한다. 전사 글은 저장하지 않는다.
Gemini 열쇠는 새 비밀값 `GEMINI_API_KEY`(사용자가 대시보드에서 등록)만 읽는다. 없으면 `준비 중`(503 `not_ready`)으로 답하고 아무것도 올리지 않는다.
첫 배포는 DB 적용 뒤 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`로 한다. 이전 버전이 없으므로 되돌리기는 화면(PR C)이 아직 부르지 않는 상태 유지, 필요하면 사용자가 대시보드에서 삭제를 판단한다.
MTG-노트북녹음 1단계(설계 `docs/design/laptop-recording.md`)는 같은 함수에 `rec_start`·`rec_piece`·`rec_finish`·`rec_pending`을 더한다. 인증 경계·verify_jwt(true)는 그대로이고, 서버 키는 새 녹음 구간 표 `app_meeting_recordings`(migration `20261029200000`, service_role은 정한 칸만 넣기·고치기, 지우기 없음)와 위 전사 작업 표 넣기(기존 칸 권한)에만 더 쓴다. 조각·합친 녹음은 사용자 Drive '웹2/회의자료/회의 녹음'(조각은 그 아래 '녹음 조각', 합친 뒤 휴지통)에만 둔다. 다시 배포는 그 DB 적용 뒤 `verify_jwt=keep`으로 하고, 되돌리기는 이전 운영 소스 SHA로 재배포한다.

`gdrive-photos`(39행)는 **2026-10-31 첫 배포됨**(승인형 run #172, 위 표)이다. 아래는 첫 배포 전 설계 기록이다(S46-24, `docs/design/photo-gdrive-permission.md` 0·6절). 로그인한 운영자 작업공간 owner만 부르므로 `verify_jwt=true`. 함수 코드가 다시 Auth 확인 → owner → 로그인 토큰으로 `app_my_features()`에 `gdrive_photos` → 그 작업공간이 Drive 연결 작업공간인지 확인한다. 새 비밀값 없음(Drive 토큰은 service role로 `public_policy_drive_config`에서 읽음). 첫 배포는 DB `20261031120000` 적용·`public-policy-drive` 배포 뒤 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`. 이전 버전이 없으므로 되돌리기는 화면(④)이 아직 부르지 않는 상태 유지, 필요 시 대시보드에서 함수 삭제 판단.

`share-page-read`(33행)는 **2026-10-23 기준 운영 배포됨**(위 표 갱신; 아래 문단은 배포 전 설계 기록이며 합계 32개 계산에는 이번 갱신에서 반영하지 않았다 — 운영 조회 없음, 재계산 미확인). 링크를 받은 사람은 로그인하지 않으므로 `verify_jwt=false`를 선택한다(2026-10-20 사용자 결정 S1: 읽기는 Web1 새 주소 + 긴 링크 값).
인증 대신 함수 코드가 링크 값(16진수 64자)의 sha256 지문으로 링크 행 하나를 찾고, 꺼짐·기한·게시 상태를 확인한 뒤 그 페이지의 제목·블록만 돌려준다. 그 밖은 모두 같은 404다.
서버 키는 함수 안에서만 쓰며 DB에서 service_role은 링크 지문·기한·끔과 페이지 id·제목·블록·상태 칸만 SELECT할 수 있다(링크 원문·workspace·쓰기 불가, migration `20261020005000`).
CORS는 `https://work.bokdoong.com`만, 응답은 `no-store`·`noindex`. 첫 배포는 DB 적용 뒤 `first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=false`(공개 읽기라 비로그인 POST 401 검사 대상 아님)로 한다.

`share-page-media`(35행)는 **2026-10-23 기준 운영 배포됨**(위 표 갱신; 아래는 배포 전 설계 기록, 합계 32개 재계산은 미확인)(ED-통합편집기 ②, `docs/design/unified-editor.md` 5절). 신규 함수라 첫 배포는 `first_deploy=true`·`verify_jwt=true`다.
로그인한 소유자만 부르므로 `verify_jwt=true`를 선택하고, 코드에서도 Auth 서버로 로그인을 다시 확인한다. 소유 확인과 사진 기록 읽기·쓰기는 호출자의 로그인 토큰으로 DB가 한다(owner RLS, migration `20261023110000`). 서버 키는 비공개 버킷 `share-page-media`의 저장·삭제·짧은 주소 발급에만 쓴다.
JPEG만(3MB 이하), 머리 구간에 EXIF·XMP·IPTC가 있으면 거절한다. 되돌리기: 화면이 이 함수를 쓰지 않는 상태 유지(화면 PR은 마지막 단계), 필요 시 사용자가 대시보드에서 삭제를 판단한다(자동 삭제 없음). 배포 순서: DB(`20261023110000`) → 대시보드에서 비공개 버킷 생성(정책 없음) → `share-page-media`(first_deploy) → `share-page-read`(사진 주소 추가, 되돌리기 = 이전 SHA 재배포) → 화면 merge.

`ai-assist`(34행)는 **운영 배포됨**(위 표 갱신: S1 이후 2026-10-22~23 여러 번 재배포; 아래는 첫 배포 전 설계 기록, 합계 32개 재계산은 미확인)(AI-서버연동 S1, `docs/design/ai-server.md` 결정 D1~D13).
화면에서 로그인한 소유자만 부르고 예약 호출이 없으므로 `verify_jwt=true`를 선택한다. 함수 코드도 Auth 서버로 로그인을 다시 확인하고, 본인 `app_workspace_members` 행이 `owner`인 작업공간 하나만 쓴다(`private.app_is_workspace_owner`와 같은 기준, 화면이 보낸 작업공간 값은 받지 않음).
서버 관리자 키를 쓰지 않고 재료·사용 기록을 호출한 사람의 로그인 토큰으로 읽고 써서 기존 소유자 RLS가 그대로 걸린다. OpenAI 열쇠는 새 이름 `WEB2_OPENAI_API_KEY`만 읽는다(옛 `OPENAI_API_KEY`는 읽지 않음).
첫 배포는 S2(열쇠 등록) 뒤 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`로 한다. 이전 버전이 없으므로 되돌리기는 화면(S4)이 아직 부르지 않는 상태 유지, 필요하면 사용자가 대시보드에서 삭제를 판단한다.

`collector-feed`(36행)는 **2026-11-04 운영 배포됨**(승인형 workflow, 위 표)이다. 아래는 배포 전 설계 기록이다(CALL-통화메뉴·TG-소식메뉴 2단계, `docs/design/call-telegram-feed.md` 4.4절). 부르는 쪽은 사용자 계정의 Google 앱 스크립트라 사용자 로그인(JWT)이 없으므로 `verify_jwt=false`를 선택한다.
대신 함수 코드가 `x-collector-feed-secret` 헤더를 새 비밀값 `COLLECTOR_FEED_SECRET`(32자 이상)과 SHA-256 고정 길이로 비교한다(`drive-summary` heartbeat와 같은 방식, 비밀값은 따로). 비밀값 미설정·짧음·불일치, `Authorization` 헤더(사용자 JWT), 예약·heartbeat 비밀 헤더가 붙은 요청은 모두 401이다.
업무공간은 서버가 `kptu-work`로 정하고 요청 값은 받지 않는다. DB는 service role로 쓰되 migration `20261024140000_call_tg_feed`의 칸별 grant 안(소식 줄 넣기·중복 확인 세 칸 읽기, 하루 숫자 읽기·넣기·숫자 칸 고치기)만 쓴다.
첫 배포는 DB 적용(run #65) 뒤 `first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=true`(비밀 헤더 없는 POST는 401)로 한다. 되돌리기: 비밀값을 지우면 입구가 바로 닫힌다. 화면·앱 스크립트가 아직 이 함수를 쓰지 않으므로 그동안 영향은 없다. 함수 삭제는 사용자가 대시보드에서 판단한다(자동 삭제 없음).

`onedrive-photos`(37행)는 **운영 배포됨**(2026-10-31, 위 표)이다. 아래는 배포 전 설계 기록이다(JOURNAL-일기원드라이브, `docs/design/diary-onedrive.md` 10절: 2026-10-27 결정으로 읽기 전용에서 Files.ReadWrite·사진 지우기로 바뀜). 로그인한 소유자만 부르는 함수라 `verify_jwt=true`를 선택한다(화면은 로그인 토큰을 붙여 부르고, 사진은 받은 바이트를 화면에서 그림으로 바꿔 보여 주므로 로그인 없는 주소가 필요 없다).
함수 코드도 Auth `getUser` + 작업공간 owner 확인을 다시 하고, 갱신 토큰은 service role로만 읽고 쓰며 응답에 싣지 않는다. 비밀값 `ONEDRIVE_CLIENT_ID`·`ONEDRIVE_CLIENT_SECRET`·`ONEDRIVE_REDIRECT_URI`가 없으면 `status`만 `configured:false`로 답하고 나머지는 424로 멈춘다.
첫 배포는 DB 적용(`20261026140000_diary_onedrive_db`) 뒤 `first_deploy=true`·`verify_jwt=true`·`expect_unauth_401=true`로 한다. 비밀값 등록은 배포와 별개이며 사용자가 대시보드에서 직접 넣는다. 되돌리기: 화면이 아직 이 함수를 쓰지 않는 상태 유지, 필요하면 사용자가 대시보드에서 함수 삭제를 판단한다(자동 삭제 없음). 비밀값을 지우면 입구가 바로 닫힌다.
2026-12-23(요청 #4954): 새 동작 `photo-months`(달별 사진 장수, 색인만 읽고 Microsoft를 부르지 않음)를 더하고, 사진 목록·장수 읽기를 DB 함수(`20261223170000_onedrive_index_reads`, service_role만)로 바꿨다. 인증 경계(`verify_jwt=true`·`getUser`·소유자 확인)는 그대로다. DB 적용 뒤 배포하고, 함수가 없으면 옛 읽기 길로 간다.

`outside-feed`(40행)는 **2026-11-04 운영 배포됨**(승인형 workflow, 위 표)이다. 아래는 배포 전 설계 기록이다(OUTSIDE-바깥성명 ③, `docs/design/outside-statements.md` 3.2~3.4·6절). 예약 호출(`.github/workflows/outside-feed.yml`, 서울 08·13·18시 7분)은 사용자 로그인이 없으므로 `verify_jwt=false`를 선택한다.
예약 입구(`run_plan`·`run`)는 함수 코드가 `x-outside-feed-cron-secret` 헤더를 새 비밀값 `OUTSIDE_FEED_CRON_SECRET`(32자 이상)과 SHA-256 고정 길이로 비교한다. 화면 입구(`catalog`·`expand`)는 Auth 서버로 로그인을 확인하고 본인 `app_workspace_members` 행이 `owner`인 작업공간 하나만 받는다. 열쇠가 없거나, 두 입구의 열쇠가 함께 오거나, 다른 기능의 비밀 헤더가 붙으면 401이다.
읽는 주소는 `supabase/functions/_shared/outside-catalog.ts` 고정 목록의 허용 호스트뿐이다(요청은 단체 키만 보냄, 리다이렉트도 같은 호스트만, GET·2MB·10초, robots.txt 확인). DB는 service role로 migration `20261031230000_outside_statements`의 네 표 안에서만 쓰고, 외국 글 본문·전문 번역은 저장하지 않는다.
첫 배포는 `first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=true`(열쇠 없는 POST는 401)로 한다. 이전 버전이 없으므로 되돌리기는 예약 workflow를 끄고(화면이 아직 이 함수를 쓰지 않음) 필요하면 사용자가 대시보드에서 삭제를 판단한다. 비밀값을 지우면 예약 입구가 바로 닫힌다.

`phone-push`(41행)는 **운영 배포됨**이다(마지막 2026-11-23 16:46 시작 승인형 workflow run 45133531632, ref `c4aa8874`(첫 배포 2026-11-01 12:09, 성공 13번; 2026-11-25 S70-50 실행 로그 대조))(APP-폰알림 N3, `docs/design/phone-notifications.md` 4.2절, 사용자 2026-11-01 01:04 결정). 예약 호출(`.github/workflows/phone-push-schedule.yml`, 15분·08:0x·18:2x·금 15:2x, 저장소 변수 `PHONE_PUSH_ENABLED=true`일 때만)은 사용자 로그인이 없으므로 `verify_jwt=false`를 선택한다.
예약 입구(`run`, `slot=quarter|morning|evening`(금요일 `friday`는 S62-27에서 지움))는 함수 코드가 `x-phone-push-cron-secret` 헤더를 새 비밀값 `PHONE_PUSH_CRON_SECRET`(32자 이상)과 SHA-256 고정 길이로 비교한다. 받을 작업공간은 서버가 정한다(몸통은 빈 `{}`만). 사용자 입구는 Auth 서버로 로그인을 확인하고 본인 `app_workspace_members` 행이 `owner`인 작업공간 하나만 받는다(화면이 보낸 사용자·작업공간 id는 받지 않음). 열쇠가 없거나, 두 입구의 열쇠가 함께 오거나, 다른 기능의 비밀 헤더가 붙으면 401이다.
DB는 service role로 migration `20261101010000_phone_push`의 두 표(`app_push_devices`·`app_push_log`) 안에서만 쓰고, 기기 토큰은 응답·로그에 싣지 않는다(화면에는 끝 6자리). 보내기는 `_shared/fcm-send.ts`(FCM HTTP v1, 비밀값 `FCM_SERVICE_ACCOUNT_JSON`, 보내는 곳은 구글 OAuth·FCM 고정 주소 둘뿐)이며 비밀값이 없으면 시험 알림은 424로 멈춘다. N3의 예약 입구는 30일 지난 기록 정리와 받을 작업공간 수 세기만 하고 보내지 않는다(종류 판단은 N5).
첫 배포는 DB 적용 뒤 `first_deploy=true`·`verify_jwt=false`·`expect_unauth_401=true`(열쇠 없는 POST는 401)로 한다. 이전 버전이 없으므로 되돌리기는 예약 변수를 끄고(화면·앱이 아직 이 함수를 쓰지 않음) 필요하면 사용자가 대시보드에서 삭제를 판단한다. 비밀값을 지우면 예약 입구·보내기가 바로 닫힌다.

`basket-files`는 2026-10-10 사용자 승인형 #475 신규 배포 경로로 최초 배포 완료했다.
version 1, verify_jwt=false, 비로그인 POST 401, OPTIONS 200, source b466910.
코드에서 로그인 JWT를 Auth getUser로 검증하고 본인 owner workspace만 허용한다.
사용자 실행 보고 기준이며 이번 화면 PR에서 운영 조회·배포·workflow 실행은 없다.
기존 운영 31개와 별도로 신규 1개를 기록했다. 기존 함수의 시점별 실측 수치는 유지한다.

2026-10-14 사용자 승인형 workflow로 `basket-files` v2→v3, `drive-summary` v7→v8을 같은 ref `0013c56`에서 배포했다. 두 함수 모두 verify_jwt=false를 유지했다. 같은 날 DB migration `20261013034836_basket_photo_ocr_db`가 먼저 apply됐다. 위 두 행은 사용자 실행 보고 기준이며, 이를 반영한 OCR-켜기 PR 세션에서는 운영 조회·배포·workflow 실행을 하지 않았다.

같은 날 사용자 승인형 workflow로 `basket-files` v3→v4를 ref `34874ef`(#543 merge, 메모 삭제 시 첨부 Drive 휴지통 `note-delete`)에서 배포했다. verify_jwt=false를 유지했고 되돌리기 ref는 `0013c56`(v3 소스)이다. 사용자 실행·폰 확인 보고 기준이며, 이를 반영한 BASKET-할일출처 PR 세션(Claude Code 웹)에서는 운영 조회·배포·workflow 실행을 하지 않았다.

2026-10-15 사용자 승인형 workflow로 `document-actions` v6→v7을 ref `85320da`(#546 merge, 바구니 첨부를 같은 Drive 원본 참조로 자료실에 등록하는 `register-basket-attachment`)에서 배포했다. verify_jwt=true를 유지했고 비로그인 POST 401, OPTIONS 200을 확인했다. 배포 전 운영 v6은 2026-10-02 00:56 UTC 배포본이며 출처 SHA 기록이 없어 #393 merge `323ae3b`로 추정한다. 되돌리기 ref도 그 추정값이다. 사용자 실행·폰 확인 보고 기준이며, 이를 반영한 UI-바구니버튼정리 PR 세션(Claude Code 웹)에서는 운영 조회·배포·workflow 실행을 하지 않았다.

같은 날 사용자 승인형 workflow로 `document-actions` v7→v8을 ref `74c6fe700c33e81b54e86b80129a4a9c59a79a2c`(#554 merge, HWP-편집기 2단계 `hwp-open`·`hwp-overwrite`)에서 배포했다. verify_jwt=true를 유지했고 비로그인 POST 401, OPTIONS 200을 확인했다. 배포 전 운영 v7 출처는 `85320da`이며 되돌리기 ref는 `85320da4909cd4bdabfe8a6764e52e0f942b03f0`이다. 사용자 실행·폰 확인 보고 기준이며, 이를 반영한 HWP-편집기메뉴 PR 세션(Claude Code 웹)에서는 운영 조회·배포·workflow 실행을 하지 않았다.

### 5.1 ENV-6c 삭제 결과 확인

- ENV-6c 삭제 대상 8개(`push-notifications`·`rtw-owner-claim`·`rtw-owner-setup`·`rail-1007-page`·`rail-1007-page-v2`·`pc0914-storage-test`·`pc-file-test`·`kptu-board-probe`)는 목록에 **없다**.
- 남은 함수는 **30개**(삭제 전 38개 − 8개).
- 3.2 유지 목록 9개는 모두 있고, 버전·배포 시각이 2.2와 같다(삭제 작업 중 바뀌지 않음).
- 원장 ENV-7 행의 "true 10개 포함"(삭제 전 기준 메모)과 계산이 1개 다르다: 지금 true 8개 + 삭제된 true 3개(`push-notifications`·`pc0914-storage-test`·`pc-file-test`) = 11개. 당시 목록 원본이 없어 어느 쪽이 맞는지 확인할 수 없다(추정: 메모 때 셈 차이). 현재 값은 이 표가 기준이다.
- 삭제된 8개의 원본은 되돌리기용으로 저장소에 남아 있다(work 6개 `supabase/functions/`, read-think-write 2개). 되돌릴 때는 2.2의 값으로 재배포한다.

### 5.2 `wedding-mc-shared` 삭제 (2026-10-29)

- 2026-10-29 00:37 KST, 사용자 지시로 커맨드센터가 Supabase 대시보드에서 Edge `wedding-mc-shared`를 삭제했다(SEC-공개저장소점검 2차, 화면 `wedding/` 삭제 #1412 뒤 부르는 곳 없음).
- 5절 표에서 23번 행을 뺐다(다른 행 번호는 그대로 둠). 원본 폴더 `supabase/functions/wedding-mc-shared/`도 같은 원장 롤업 PR에서 지웠다. 되돌릴 원본은 git 기록(main `2a74bde7` 이전 커밋)에 남아 있고, 되살릴 때는 2.2의 verify_jwt=false로 재배포한다.
- DB 표 `wedding_mc_shared`는 데이터 보존 원칙에 따라 그대로 둔다(정리 여부는 별도 판단).

### 5.3 저장소 원본 대조 (2026-10-30, SEC-정리묶음)

- 이 세션은 운영 조회 없이 저장소 `supabase/functions/` 폴더 목록과 위 표만 맞춰 봤다(`_shared` 제외).
- 이번에 원본을 지운 폴더: `kptu-board-probe`·`pc-file-test`·`pc0914-storage-test`·`rail-1007-page`·`rail-1007-page-v2`(운영은 ENV-6c에서 이미 삭제, 5.1) · `team-ai`(위 12행, 운영 삭제 대기). 되살릴 원본은 git 기록에 남고, 되살릴 때는 2.2의 verify_jwt 값으로 재배포한다.
- 저장소에 원본이 있으나 위 표에 행이 없는 함수: `push-notifications` 1개. 운영에서는 ENV-6c로 삭제됐다(5.1). 410만 답하는 껍데기이며, 첫 배포 표 행으로 잘못 쓰이지 않게 표에 넣지 않는다. 원본 정리는 별도 판단.
- 표에 있으나 이 저장소에 원본이 없는 함수: 읽생기 7개(24~30행, read-think-write 저장소), Web1 공개 페이지 5개(18~22행, 사용자 PC 보관 2.3). 의도된 상태다.
- 그 밖의 표 행 24개는 저장소 폴더 24개(`push-notifications` 빼고 전부)와 이름이 1:1로 맞는다. verify_jwt 값은 이번에 바꾸지 않았다(운영 조회 없음, 값 근거는 각 행 기록).
