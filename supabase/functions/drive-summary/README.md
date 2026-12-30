# DRV-요약 PR 1 · drive-summary

코드·테스트만. 배포·DB 쓰기·migration 없음. `app/**`, `.github/**`, 기존 함수 변경 없음. 새 앱 연결은 PR 2, 하루 1번 GitHub 예약 실행은 PR 3이다. Drive 장기기억 원장에 쓰지 않는다.

## 호출과 인증

- `POST /functions/v1/drive-summary`, 요청 본문·클라이언트 workspace/Drive ID는 사용하지 않는다.
- 사용자: `Authorization: Bearer <사용자 JWT>`를 `/auth/v1/user`로 검증한 뒤 서버가 slug `kptu-work`를 찾고 해당 작업공간의 `app_workspace_members.role = owner`만 허용한다. admin 등 다른 역할은 403, 비로그인은 401이다.
- 예약: `x-drive-summary-cron-secret` 헤더를 `DRIVE_SUMMARY_CRON_SECRET`과 SHA-256 고정 길이 버퍼 전체 XOR 비교한다. 미설정·빈값·틀린 값은 401이다. 헤더를 보내면 예약 경로만 검증하므로 잘못된 비밀값에서 JWT 경로로 fallback하지 않는다.
- `verify_jwt=false`: Supabase gateway가 JWT 없는 예약 요청을 함수 도달 전에 차단하지 않도록 한다. 함수 자체의 두 인증 경로는 항상 적용한다. OPTIONS는 데이터 접근 없는 CORS preflight이며 GET 등은 405다.
- 응답은 `ok`, `updated_at`(두 문서 상단과 같은 UTC ISO 시각), `documents.org/project` 링크만 제공한다. 실패는 안전한 단계 코드, `attempted_at`, `failure_recorded`, 이미 갱신한 문서 링크를 제공한다. 본문·외부 오류 원문·토큰은 반환하거나 기록하지 않는다.

## 읽기·문서 규칙

- 기간은 호출 시점 한국 날짜의 자정에서 28일을 뺀 시점부터 호출 시점까지다. 조직 `occurred_at`, 회의 `meeting_at`은 양 끝 포함, 진행 기록의 날짜 `effective_on`은 시작 날짜부터 오늘까지다. 주요 일정은 시작 경계 이후의 지난 일정과 모든 다가오는 일정이며 날짜 미정 일정은 제외한다. D-day는 한국 날짜 차이다.
- DB는 GET만 사용하고 `kptu-work`를 기준으로 범위를 제한한다. 작업공간 열이 없는 조직 기록·프로젝트 세부 표는 FK 명시 `!inner` 관계와 연결된 작업공간 조건으로 제한한다. 페이지별 안정된 정렬로 전체 행을 읽고 상한 초과는 실패한다.
- 조직은 앱의 13개 정의 및 미등록 이름 가나다순과 일치하는 테스트를 둔다. 현재 요약은 조직 '지금' 문단(`app_org_key_people_briefs.now_text`, 만든 지 30일 안)을 먼저, 없거나 오래되면 옛 `recent_month_summary`, 그것도 없으면 오래된 '지금' 문단(만든 날짜 함께)이다(ORGNOW ⑤, 규칙 한 곳 `core.mjs` `orgSummaryOf` — Claude 연결 `app_mcp_org_status`와 같은 규칙). 문단은 서버 전용 읽기 함수 `app_org_now_summaries`(이 작업공간의 조직 id·글·만든 시각만, `20270131002000`)로 읽는다 — 표에는 서버 키 권한이 없다. 함수가 없으면 옛 요약으로 돈다. `year_summary`·연혁·메모는 읽지 않는다.
- ORG-담당13기준: 조직 사본은 바구니 담당조직 목록과 같은 "내 담당 조직"(활성 + 소유자 담당 연결, 담당 0개·조회 실패면 활성 전체, 화면 원본 `app/my-organizations.js`)만 조직별 절로 싣는다. 다른 조직(담당 밖·비활성)의 최근 4주 기록은 버리지 않고 맨 끝 "그 외" 절 한 곳에 `시각 · 조직 이름 · 기록`으로 싣는다. 그 외 기록이 없으면 절도 없다.
- 프로젝트는 `app/project-catalog.js`와 같은 v2/management_version=2 및 하위 프로젝트 규칙으로 분류한다. 메타데이터는 분류용 두 scalar 키만 조회한다. 진행 기록은 summary/status_label/next_step, 단계는 workstream의 phase다. 미완료 할 일 수는 Google에 재조회하지 않은 `app_record_links`의 confirmed/미완료 상태 사본 기준이다. 자료는 개수만 제공한다.
- 회의는 이름·일시·회차·연결 프로젝트 이름만 포함한다. transcript_text·notes·decisions는 조회하지 않는다. 할 일 본문·자료 원문·메모·연혁도 조회하지 않는다.
- 기존 `public_policy_drive_config`의 Google 갱신 토큰을 쓴다. 새 OAuth 권한·scope 요청·토큰 저장을 추가하지 않는다. 기존 연결의 `drive.file`로 이 앱이 만든 파일만 다룬다.
- 내 Drive 최상위의 “노조+ 읽기용 사본” 폴더(옛 이름 “Web2 읽기용 사본”, 갱신 때 이름만 바꿈)와 Google 문서 2개는 `appProperties.kptu_summary=folder/org/project`, `kptu_workspace=kptu-work`로 찾는다. 문서는 그 폴더 안으로 제한한다. 중복 표시는 자동 선택하지 않고 실패한다. ID는 DB에 저장하지 않는다. HTML multipart를 Google 문서 MIME으로 생성하거나 같은 ID에 PATCH해 전체 내용을 교체한다.
- `permissions.create` 등 공유 생성·변경 호출은 없다. 폴더·기존 문서의 permissions를 읽고 anyone/domain이 있으면 내용 갱신을 거절한다. 업로드 직후와 완료 전에도 검사한다. 사용자의 개별 직접 공유를 변경하지 않는다. Drive UI의 “공유 → 일반 액세스: 제한됨”으로 폴더·두 문서를 확인하고, 로컬 사후 확인 시 permissions 목록에 anyone/domain이 없는지 재확인한다.
- 폴더 appProperties의 `last_success_at`은 두 문서 갱신·공유 검사 후에만 기록한다. 실패는 `last_failure_at`, `last_failure_summary`(안전한 단계 코드)에 기록하며 이전 성공/실패와 다른 속성은 보존한다. Drive 인증·발견 실패나 Drive 장애로 폴더 기록도 불가능하면 `failure_recorded=false`다. 두 문서 교체는 원자적이지 않아 부분 성공이 가능하지만 Web2 원본에는 영향이 없다.

## 검증

`node --test tests/security/drive-summary.test.mjs`

환경에서 파일 단위로만 출력되면 `node --test --test-isolation=none tests/security/drive-summary.test.mjs`로 개별 결과를 확인한다. HTTP는 전부 모의 응답이며 실제 Supabase·Google·production에 접근하지 않는다. 기존 Authorization security check의 `tests/security/*.test.mjs`에 자동 포함된다.

## 배포 계획 (실행 금지, Claude Code 로컬에서 별도 승인 후)

- 함수: `drive-summary`, `verify_jwt=false`.
- 기존 런타임 이름: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Google 연결 설정은 기존 DB 설정만 쓴다.
- 신규 비밀값 이름: `DRIVE_SUMMARY_CRON_SECRET` (PR 3 예약 호출 전에 필요). 미설정 상태에서도 소유자 JWT 경로는 가능하다. 값은 이 PR이나 웹 환경에 넣지 않는다.
- 사전 확인: 최신 main과 이 PR의 문서 충돌, 현재 함수 목록, 기존 Google `drive.file` 연결, FK/열/권한을 Claude Code 로컬의 읽기 전용 절차로 확인한다. 실제 API의 HTML→Google Docs 생성·같은 ID 전체 교체는 웹 모의 테스트로 입증하지 못한다.
- 명령안: `npx.cmd supabase functions deploy drive-summary --project-ref <ref> --no-verify-jwt --use-api`. 이 웹 작업에서 실행하지 않는다.
- 사후 확인: 비로그인 POST 401, 비소유자/틀린 비밀값 거절, 소유자 호출 1회로 폴더·문서 2개 및 상단 시각 확인, 재호출 시 같은 문서 ID와 전체 교체 확인, 폴더·두 문서의 공개 공유 없음 확인. 예약 비밀값 설정 뒤 올바른 예약 경로도 확인한다.
- 복구: Claude Code 로컬 별도 승인 후 대상 함수만 비활성화/삭제한다. 삭제 명령안은 `npx.cmd supabase functions delete drive-summary --project-ref <ref>`이다. 만들어진 읽기용 문서는 사용자가 Drive에서 삭제한다. DB 복구는 필요 없다.
- 남은 위험: 여러 호출이 동시에 최초 생성/교체하면 중복 파일 또는 오래된 사본으로 덮어쓰기가 가능하다. DB lock/write는 이 PR에서 금지되어 추가하지 않았다. PR 2 호출 몰아주기와 PR 3 실행 겹침 방지로 줄이고, 표시 중복은 이 함수가 실패로 보고한다. Drive 공유 변경과 읽기 검사 사이에도 외부 변경 경합은 가능하다.

## 바구니 절 (DRIVE-바구니원문제외, 2026-10-22 사용자 결정)

프로젝트 사본 끝의 바구니 절은 **건수 한 줄**뿐이다.

```
<h2>바구니</h2>
<p>바구니 미분류 메모 N건 (내용은 Web2 바구니에서 확인)</p>
```

- 이유: 바깥 AI에 분류를 맡기는 흐름을 더 쓰지 않는다(분류는 Web2 안 AI가 한다). 그래서 사본에 메모 원문·메모 ID·Web2 메모 링크·첨부 정보·사진 글자(OCR)·분류 안내/JSON 예시·담당조직·프로젝트 목록을 싣지 않는다. 이전의 BASKET-3 절(원문 포함, 메모 100건 상한, 분류 안내)은 없어졌다.
- N: 서버가 `kptu-work`·최근 4주(한국 자정 기준 28일, 양끝 포함)에서 `archived_at IS NULL`이고 확정/제안 연결이 없는 메모를 센 값이다(`ai_export_allowed`로 가르지 않음 — 2026-12-12 사용자 결정). 업무일지에 남긴 업데이트(`metadata.journal_at`, 화면 `app/update-journal.js`의 `noteJournalAt`과 같은 판정)는 미분류가 아니므로 센 값에서 빠진다. 4주 이전 미분류 건수는 더 싣지 않는다. 저장된 제안은 원문 버전 열이 없으므로 모두 유효하게 취급하며 화면 `noteState`와 같은 기준이다.
- 읽는 열: `app_notes`는 `id,workspace_id,occurred_at,archived_at,journal_at:metadata->journal_at` 다섯 값만 읽는다(`kind=eq.basket`). TRASH-다른삭제 5단계: 서버 키는 RLS를 건너뛰므로 노트 읽기에는 `deleted_at=is.null` 조건을 붙여 휴지통 노트를 뺀다(조건일 뿐 읽는 열은 그대로). DB 적용 전에는 `deleted_at` 칸이 없어 PostgREST가 `42703`으로 거절하므로, 그 거절이면 그 읽기 동안만 조건을 끄고 처음부터 다시 읽는다(다른 거절은 그대로 실패). 연결(`app_record_links`)은 거르지 않는다: 연결은 거른 노트 id로만 쓰여 휴지통 노트의 연결은 건수에 영향이 없다. `raw_text`·`attachments`·`created_at`·`updated_at`·`metadata` 나머지 키는 읽지 않고, 메모 ID별 본문 읽기(5건씩)도 없어졌다. `app_record_links`는 `id,workspace_id,note_id,status`. 목록 읽기와 마지막 재확인 두 번만 하며, 그 사이 메모·연결이 바뀌면 `DB_READ_FAILED`로 실패한다.
- 상한: 메모 건수 상한(100건)은 없어졌다. 프로젝트 문서 전체 HTML UTF-8 1 MiB 상한은 그대로다. 초과하면 사본 상단에 **대상 축소 필요**를 표시하고 `BASKET_OUTPUT_LIMIT` 실패·`last_failure_at/summary`를 기록하며 `last_success_at`은 유지한다. `BASKET_ATTACHMENT_INVALID`는 첨부를 더 읽지 않으므로 나오지 않는다.
- 담당조직 선택 규칙(`selectBasketOrganizations`)은 조직 사본이 그대로 쓴다. 프로젝트 분류(`project-catalog-model.mjs`)도 프로젝트 현황 절이 쓴다.
- 갱신 호출은 payload 없이 유지한다. 인증·Drive 폴더·공유 검사는 바뀌지 않았다.
- 배포: 같은 함수 재배포(`verify_jwt=false` 유지). 새 비밀값·DB 변경 없음. 재배포 전까지 운영 사본은 이전 형식(원문 포함)이다. 사본에 이미 올라간 원문은 재배포 뒤 다음 갱신 때 전체 교체로 사라진다(Drive 문서 버전 기록에는 이전 내용이 남을 수 있음).
- 되돌리기: 이전 운영 소스(main `089ac0b`)로 재배포.
- 이전 설계 기록: [검토 기록](../../../docs/basket-3-drive-copy.md)(역사 기록, 현재 동작이 아님).

화면 기준 모듈은 브라우저가 제공받는 `app/` 경로에 두고 Edge 사본은 `supabase/functions/drive-summary/` 안에 둔다. 운영 workflow는 `supabase/functions`만 격리 복사하므로 Edge에서 `app/`를 import하지 않는다. `scripts/check-drive-summary-isolation.mjs`가 같은 functions-only 복사를 만든 뒤 Deno 의존 그래프의 모든 로컬 경로·심볼릭 링크가 functions 내부인지 검사하고 check·bundle한다.

## ORG-사본자동갱신 (버튼 없는 자동 갱신)

서버 코드는 바꾸지 않았다(운영 v12 소스 `ee030ea`와 같음). 기존 두 인증 경로를 그대로 쓴다.

- **저장 뒤 자동 갱신(앱, 소유자 JWT 경로)**: `app/drive-summary.js`가 사본에 들어가는 것(조직 기록·요약, 프로젝트·진행·단계·일정, 회의 이름·일시, 할 일 연결, 프로젝트 자료, 바구니 메모)의 성공 저장을 받아 마지막 저장 3분 뒤(처음 저장부터 최대 10분) 본문 없는 POST 한 번을 보낸다. 화면 표시·버튼은 없다. 화면이 가려지거나 닫히면 기다리던 갱신을 keepalive 요청으로 바로 보낸다.
- **하루 2번 예약 갱신(cron 경로)**: `.github/workflows/drive-summary-refresh.yml`이 06:17·13:17 KST에 `scripts/ops/drive-summary-cron.mjs`로 `x-drive-summary-cron-secret` 헤더만 보낸다. GitHub 비밀값이 없으면 "비밀값 미등록", 서버 401이면 "비밀값 불일치"로 workflow가 실패한다. 네트워크·5xx만 1분 뒤 한 번 더 시도한다. 수동 실행(workflow_dispatch)도 같다.
- 비밀값 `DRIVE_SUMMARY_CRON_SECRET`은 같은 값을 GitHub 저장소 Actions 비밀값과 Supabase Edge Function 비밀값 두 곳에 사용자가 등록한다. 값은 저장소·PR·로그에 남기지 않는다. Supabase 쪽 비밀값을 바꾼 뒤에는 함수 재배포 없이 다음 호출부터 적용된다.
- 서버 쪽 묶기(변경 표시 + 예약 처리)는 고르지 않았다: 새 DB 표·트리거·migration(§6 정지)과 새 상태 저장소가 필요하고, 예약 간격(GitHub 최소 5분·지연)만큼 늦다. 앱 묶기 + 하루 2번 예약으로 같은 효과를 서버 변경 없이 얻는다.
- 동시 호출: 앱은 한 탭에서 한 번에 하나만 부르고 workflow는 `concurrency`로 겹치지 않는다. 앱과 예약이 우연히 겹치면 두 호출이 같은 문서를 차례로 전체 교체하므로 나중 것이 남는다(둘 다 최신 원본 기준). 기존 "남은 위험"(최초 생성 경합)은 문서가 이미 있어 해당하지 않는다.

### 설계 메모 (이번 범위 아님)

- **원장 요약 포함(S7 뒤)**: Web2 원장 표가 생기면 프로젝트 사본 끝(또는 세 번째 문서 `kptu_summary=ledger`)에 사용자가 확정한 항목만 싣는다(AI 후보 제외). 읽기는 지금처럼 `kptu-work` 범위 GET·열 허용 목록·상한 초과 시 진단 문서. 앱 쪽은 `SUMMARY_FIELDS`에 원장 표·열을 더하면 같은 묶기·예약을 그대로 쓴다. 예약 workflow는 바꿀 필요 없다.
- **OPS-수집점검 연결("마지막 수집 시각")**: 지금 앱은 사본 마지막 갱신 시각을 읽을 수 없다. 시각은 Drive 폴더 `appProperties.last_success_at`·`last_failure_at`·`last_failure_summary`에만 있고, Drive 토큰은 서버에만 있으며, 이 함수는 POST(전체 재생성)만 받고 GET은 405다. DB에는 시각을 저장하지 않는다. 다음 과제 추천안: 이 함수에 소유자 JWT 전용 읽기 동작(예: POST `?action=status` 또는 GET)을 더해 폴더 appProperties의 세 값만 돌려준다(문서 재생성·쓰기 없음, drive.file·공유 금지 검사 유지). Edge 재배포가 필요하다.

## OPS-수집점검 (소유자 전용 상태 읽기)

- `GET /functions/v1/drive-summary?action=status`. 소유자 JWT 경로만 받는다. 예약 비밀값 헤더가 있으면(값과 무관) 401이고, 비로그인 401·비소유자 403이다. 다른 GET은 지금처럼 405이며 I/O가 없다.
- 하는 일: 기존 `drive.file` 토큰으로 "노조+ 읽기용 사본" 폴더를 `appProperties`로 찾아 공유 검사(anyone/domain 거절) 뒤 폴더 속성 세 값만 돌려준다. 폴더가 없으면 만들지 않고 `state:'none'`이다. 문서 재생성·업로드·상태 기록·DB 쓰기는 없다. Web2 기록 표는 읽지 않는다(인증용 `app_workspaces`·`app_workspace_members`와 Drive 설정만).
- 응답: `{ok, checked_at, copy:{state, last_success_at, last_failure_at, last_failure_code}}`. 시각은 ISO 형식 검사, 코드는 `^[A-Z][A-Z0-9_]{0,63}$`(실패 시각이 있을 때만)를 통과한 값만 낸다. 폴더 이름·ID·문서 링크·다른 속성은 내지 않는다. 실패는 단계 코드만(`DRIVE_TOKEN_FAILED` 등), 실패 기록을 남기지 않는다.
- CORS `Access-Control-Allow-Methods`에 GET을 더했다. 배포 전 앱이 먼저 나가도 옛 함수는 preflight에서 GET을 허락하지 않거나 405를 주므로 홈 칸은 조용히 숨는다(옛 POST 재생성으로 잘못 가지 않게 POST가 아닌 GET을 골랐다).
- 화면: `app/collection-status.js`(홈 "마지막 수집 시각"). 텔레그램 수집·통화 전사는 바깥 프로그램이 만든 Drive 파일이라 `drive.file`로 못 읽으므로 "확인 불가"로만 표시한다. 권한을 넓히지 않는다.

## OPS-수집점검 2단계 (바깥 수집 점검 신호, heartbeat)

- `POST /functions/v1/drive-summary?action=heartbeat`. 통화 전사용 Google 앱 스크립트(사용자 계정, Drive 전체 접근)가 1시간마다 부른다. Web2는 `drive.file`로 바깥 프로그램 파일을 못 읽으므로 **반대 방향 신호**를 받는다. 권한은 넓히지 않는다.
- 인증: `x-collector-heartbeat-secret` 헤더를 새 비밀값 `COLLECTOR_HEARTBEAT_SECRET`과 기존 방식(SHA-256 고정 길이 전체 비교)으로 비교한다. 미설정·빈값·틀린 값 401. 예약 비밀값 헤더가 같이 오면 401, 사용자 JWT는 이 경로에서 받지 않는다. 반대로 이 헤더는 사본 재생성 POST·상태 읽기 GET에서 401이다(자격 섞임 방지). CORS 허용 헤더에 넣지 않는다(브라우저용 아님).
- 본문: 정확히 `{source:'telegram'|'transcript', last_at:ISO 시각, count?:0~100000 정수}`, 1 KiB 이하. 다른 키(파일 이름·ID·내용 등)가 있으면 400 `INVALID_BODY`. 시각은 2020년 이후·서버 시각보다 10분 넘게 미래면 거절.
- 하는 일은 하나: 기존 "노조+ 읽기용 사본" 폴더(공유 검사 통과)의 `appProperties`에 그 출처 키 3개(`collector_<source>_at`·`_count`·`_reported_at`)만 PATCH한다(Drive는 appProperties를 키별로 합친다 → 사본 상태 키는 건드리지 않음). 폴더가 없으면 만들지 않고 409 `COPY_FOLDER_MISSING`. DB 쓰기·문서 재생성·Web2 기록 읽기 없음(DB는 기존과 같은 Drive 연결 설정 읽기만). **새 표·migration 없음.**
- 상태 읽기 `GET ?action=status` 응답에 `collectors:{telegram, transcript}`(각 `{last_at, count, reported_at}` 또는 `null`)를 더했다. 저장값도 같은 형식 검사를 통과한 것만 낸다.
- 화면 기준: 텔레그램 26시간(업무방 매일 07:30 1회 수집)·통화 전사 72시간(통화 없는 날·주말) 넘으면 '조용함'(경고 아님, 2026-10-22 사용자 결정), 신호(`reported_at`)가 3시간 넘게 없으면 "점검 신호 끊김"(`app/collection-status.js`).
- 앱 스크립트 코드·설정 안내: `docs/ops/collector-heartbeat.gs`, `docs/ops/collector-heartbeat.md`.
- OPS-수집멈춤알림: 출처 `telegram_send`·`call_send`가 더해졌다. 보내기 스크립트(`docs/ops/collector-feed.gs`)가 자기 보내기 결과를 알린다. 이 두 출처만 `state`(`ok`·`test`·`limit_day`·`limit_ai`·`failing`·`broken` 중 하나, 자유 글 금지)를 꼭 보내고 `count`는 보내지 않는다. 앞의 두 출처(`telegram`·`transcript`)는 `state`를 보내면 400. 키 3개(`collector_<source>_at`·`_state`·`_reported_at`)만 PATCH하고 DB는 쓰지 않는다. 상태 읽기 `collectors`에 `telegram_send`·`call_send`(각 `{last_at, state, reported_at}` 또는 `null`)가 더해진다. 되돌리기: 이전 Edge 판을 다시 배포하면 새 출처 요청은 400이 되고 저장된 키는 읽히지 않는다(남아도 무해).
- (S7-d에서 해소) 사본 재생성의 `recordStatus`가 읽어 둔 폴더 속성 전체를 다시 보내던 것을, 자기 키(`last_success_at` 또는 `last_failure_*`)만 보내도록 고쳤다. 재생성 도중 들어온 신호·원장 내보내기 시각이 옛 값으로 덮이지 않는다. 남은 위험: 비밀값이 새면 가짜 시각을 쓸 수 있을 뿐(읽기·내용·다른 키 쓰기 불가) — 비밀값 교체로 막는다.

## S7-d 원장 매주 Drive 내보내기

설계: `docs/design/ledger-web2.md` 9절. 코드: `ledger-export.mjs`(읽기·JSON·읽기용 문서, 순수) + `core.mjs`(경로·Drive).

- `POST ?action=ledger_export`: **소유자 JWT만**. 예약 비밀값 헤더가 있으면 값과 무관하게 401. 원장 표(`app_ledger_*`)는 service_role 권한이 없으므로(의도) 호출자의 토큰 + `SUPABASE_ANON_KEY`로 읽는다(owner RLS 그대로). 기존 사본 표·Drive 설정 읽기는 지금처럼.
- 읽는 표 8개(열 허용 목록, 감사·후보 제외), 표당 2만 행 넘으면 `LEDGER_READ_LIMIT`(잘린 백업 없음). 표가 없으면 `LEDGER_NOT_READY`(409).
- 쓰는 것: 사본 폴더 아래 "원장 백업" 하위 폴더에 `원장-YYYY-MM-DD.json`(KST 날짜, 같은 날은 같은 ID에 덮어쓰기) → 사본 폴더에 Google 문서 "원장 (읽기용 사본)"(같은 ID 전체 교체) → 날짜 최근 8개 밖 JSON은 휴지통(`trashed=true`, 실패는 `trim_failed` 수만). 폴더·하위 폴더·두 파일 모두 공개 공유 검사.
- S2는 문서에 ID·기준일·제목만. 요지는 600자까지. 문서가 4 MiB를 넘으면 진단 문서 + `LEDGER_DOC_LIMIT`(백업 JSON은 이미 올라감).
- 결과: 폴더 `appProperties`의 `ledger_last_success_at`·`ledger_last_failure_at`·`ledger_last_failure_summary`만 PATCH(Drive가 다른 열쇠 보존). 사본 재생성·heartbeat도 각자 자기 키만 보낸다 — 세 경로가 서로의 키를 덮지 않는다.
- 경로 순서: POST는 heartbeat → (수집 비밀값 헤더면 401) → `ledger_export` → 사본 재생성. 수집 비밀값으로는 원장 내보내기도 401.
- 응답: `{ok, exported_at, counts, keep, trim_failed, documents:{ledger}}`. 실패는 단계 코드만.
- `GET ?action=ledger_status`: 소유자 JWT **또는** 예약 비밀값. 폴더 속성의 세 값만(`{ok, checked_at, ledger:{state, last_success_at, last_failure_at, last_failure_code}}`). 만들기·쓰기·원장 읽기 없음.
- 부르는 쪽: **없음**(2026-12-12 사용자 결정으로 Claude용 원장 Drive 사본을 없앴다. 옛 `app/ledger-export.js`와 매주 점검 `.github/workflows/ledger-export-check.yml`·`scripts/ops/ledger-export-check.mjs`를 지웠다 — Claude 연결 `mcp-read`가 원장을 직접 읽고, 원장 표 전부는 `record-backup`의 'ledger' 묶음에 들어 있다). 이 함수의 `ledger_export`·`ledger_status` 동작 정리(삭제)는 CC가 따로 한다.
- 시험: `node --test tests/security/drive-summary-ledger-export.test.mjs`(서버 동작이 남아 있는 동안).
- 배포: 같은 함수 재배포(verify_jwt=false 유지). 새 비밀값 없음(`SUPABASE_ANON_KEY`는 Edge 기본 제공). 되돌리기: 이전 운영 소스(main `9c0bbf9`, v14)로 재배포.

## LIB-글자채우기야간 — 지움 (S70-29, 2026-11-25)

사용자 결정 "ㅇㅇ 다 없애 1회용 기능"(`docs/design/one-time-features-audit.md` 14번)으로 밤 글자 읽기(`POST ?action=text_backfill`)·홈 알림 닫기(`POST ?action=text_backfill_dismiss`)·`GET ?action=status`의 `text_backfill` 칸·`text-backfill.mjs`·`.github/workflows/library-text-nightly.yml`·`scripts/ops/library-text-nightly.mjs`를 지웠다. 두 옛 주소는 사본 다시 만들기로 흐르지 않게 410 `GONE`으로 끊는다. 자료 글자는 지금처럼 화면 길(`app/document-text-read.js`)과 `document-actions` `document-text`가 읽는다. 사본 폴더에 남은 `text_backfill_*` 속성·`app_documents` 글자 칸은 그대로 둔다(데이터 보존).

## LIB-이전파일정리 · `POST ?action=library_prev_prune[&dry_run=1]`

크론 비밀값 헤더만 받는다(JWT 경로 없음, 헤더가 틀리면 401). 자료실에서 파일을 교체해 밀려난 이전 파일(`app_documents.previous_files`)이 교체한 지 30일이 지나고 [계속 보관]이 아니면 Drive **휴지통**으로 옮기고(`trashed=true`, 영구 삭제 없음, `_shared/drive-trash.ts`) 항목에 `pruned_at`·`prune_result`를 남긴다.
내 소유이고 저장된 자료실 폴더 바로 아래인 파일만 옮긴다. 그 밖은 Drive를 건드리지 않고 목록에서만 뺀다. 다른 자료·노트(휴지통 포함)·할 일 첨부가 같은 파일을 쓰면 건드리지 않는다. 할 일 첨부는 표에 서버 키 권한이 없어 함수 `app_task_attachment_refs`(`20270131003000`)로 묻고(`_shared/task-file-refs.mjs`), 함수가 없거나 거절되면 `REFERENCE_UNAVAILABLE`로 멈춘다(지우지 않음). 하룻밤 최대 50개. `dry_run=1`은 Drive 메타데이터만 읽고 아무것도 쓰지 않는다. 응답은 건수만(파일 이름·ID 없음). 설계: `docs/design/library-replace-file.md` 8절.

## AI-사용량줄 (`?action=ai_usage`)
- `POST ?action=ai_usage`: 수집 점검 신호와 같은 `x-collector-heartbeat-secret` 머리글만. 몸통(1KB 이하) `{ref, source: transcript|analysis, model, calls, input_tokens, audio_tokens, output_tokens}` — 숫자·모델 이름·보고 번호만. `app_ai_external_usage`에 한 행 넣기(같은 ref는 무시). Drive는 건드리지 않음.
- `GET ?action=ai_usage`: 소유자 JWT만. 소유자 토큰 + anon 키로 `app_ai_daily_usage`·`app_feed_days`·`app_news_days`(뉴스·사회운동 [번역], AI-비용보기 3단계)·`app_ai_external_usage`(1000행씩 차례로, 최대 20쪽)·`app_ai_cost_entries`를 읽어 이번 달 원(추정)·상한·잔액·보정 비율과 `forecast`(14일 평균·월말 예상·OpenAI 권장 자동 충전/잔액 기준·Gemini 한도 도달일/권장 한도, 설계 `docs/design/ai-cost-view.md` 4절)를 돌려줌. Gemini는 ref 앞머리로 `by_kind`(회의 `mtg-`·통화 전사 `call-`·통화 분석 `calla-`)를 나눔. OpenAI는 기능별 표 `app_ai_usage_events`(이번 달, 1000행씩 차례로)를 같은 단가로 셈해 `openai.by_feature`(기능 키 → 원)·`features_from`(첫 기록 날)을 더함(AI-비용보기 6단계, 그 표를 못 읽으면 둘 다 null이고 나머지 숫자는 그대로). POST는 `mtg-`·`mtgfail-` ref를 거절. Gemini 단가는 `_shared/ai-prices.mjs` 한 곳, OpenAI 기본 단가·상한은 `_shared/ai-model.ts`·ai-assist·collector-feed와 같은지 시험이 대조.
  - OpenAI 추정(요청 #5421 ②): 기능별 표를 모델별 단가(`_shared/ai-prices.mjs` `OPENAI_PRICES`)로 세고, 하루 표에 없는 호출도 더한다. 단가를 모르는 모델 이름은 `openai.unknown_models`.
  - OpenAI 실제 청구(요청 #5421 ③, `openai-costs.mjs`): 비밀값 **`WEB2_OPENAI_ADMIN_KEY`**(OpenAI 관리자 키, 이름만)가 있으면 `GET https://api.openai.com/v1/organization/costs`를 6시간에 한 번 읽어 `app_ai_cost_entries`(`bill`, 이번 달 1일)에 소유자 토큰으로 넣고 `openai.krw`를 실제로 바꾼다. `openai.actual_state`: `ok`·`waiting`·`no_key`·`rejected`·`unavailable`, `openai.actual_read_at`: 읽은 시각. `ok`가 아니면 추정만. 열쇠·OpenAI 답 원문은 로그·응답에 없다.

## [최신화] 지금 한 번 수집 (S52-46 FEED-최신화즉시수집, `collector-pull.mjs`)

- `POST ?action=collector_pull`, 몸통 `{"source":"telegram"|"call"}`만. 소유자 JWT만(cron·수집 비밀 머리글은 401). 작업공간·주소 값은 받지 않는다.
- 서버가 `app_operator_feature_workspace('telegram'|'calls')`가 로그인 본인 작업공간과 같을 때만 진행(아니면 403 `NOT_OPERATOR`).
- 횟수는 DB 함수 `app_feed_pull_take`(migration `20261108040000`)가 센다: 사람마다 하루 20번(두 출처 합계), 같은 출처 3분 간격. 넘으면 429 `PULL_COOLDOWN`(`wait_s`)·`PULL_DAILY_LIMIT`, 웹 앱을 부르지 않는다.
- 앱 스크립트 웹 앱(`COLLECTOR_PULL_URL`, `https://script.google.com/macros/s/…/exec` 모양만)에 `{secret: COLLECTOR_PULL_SECRET, source}`를 10초 제한으로 한 번 보낸다. 응답은 `{ok:true}`인지만 본다. 실패 502 `PULL_WAKE_FAILED`, 비밀값·주소 없음 503 `SERVER_CONFIG_MISSING`, 표 없음 503 `PULL_NOT_READY`.
- 성공 응답은 `{ok, source, requested_at, left}`뿐. 주소·비밀값·웹 앱 응답 원문은 응답·로그에 남지 않는다. DB 쓰기는 횟수 한 줄(service role)뿐, Drive는 건드리지 않는다.
- 시험: `tests/security/drive-summary-collector-pull.test.mjs`, 웹 앱 쪽 `tests/security/collector-feed-pull-gas.test.mjs`.

## 업무 자료 휴지통 30일 자동 비우기 (`document_trash_purge`)

`POST ?action=document_trash_purge[&dry_run=1]`, `x-drive-summary-cron-secret`만 받는다(TRASH-자료실자료 ④, 요청 #3636). 휴지통에 든 지 30일이 지난 업무 자료를 모든 작업공간에서 그 작업공간의 주인·Drive 연결로 영구 삭제한다(공용 `_shared/document-purge.ts`, Drive 원본은 Drive 휴지통으로). 하룻밤 최대 200개. 할 일 첨부로도 쓰는지 묻는 함수(`app_task_attachment_refs`)가 없거나 거절되면 그 자료는 지우지 않고 `failed`로 센다. `dry_run=1`은 개수만 센다. 답에는 개수와 단계 코드만 있다. 매일 `.github/workflows/library-prev-prune.yml`의 `document-trash`가 부른다.
