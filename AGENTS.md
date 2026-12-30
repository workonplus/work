# AGENTS.md — Web2 저장소 규칙 (유일한 기준)

이 문서가 이 저장소의 **유일한 규칙 원문**이다. Claude Code(`CLAUDE.md`가 이 파일을 불러옴)와 Codex(이 파일을 직접 읽음) 모두 이 문서를 따른다. 규칙은 여기에만 쓰고 다른 파일에 복사하지 않는다.

일할 때만 필요한 상세는 `docs/rules/`에 나눠 두었고(맨 아래 '상세 규칙 안내' 표), 그 파일들도 이 규칙 원문의 일부다 — 같은 문장을 두 곳에 두지 않는다.

운영 서비스 저장소이며 `main` 루트가 GitHub Pages로 공개 배포된다. 공개 저장소다.

## 1. 도구와 세션

| 도구·세션 | 위치 | 할 수 있는 일 | 하지 않는 일 |
| --- | --- | --- | --- |
| Claude Code 로컬 | 사용자 PC | 코드·문서·테스트, Supabase MCP(production 조회 전용), supabase CLI, gh. production 조회·Edge 배포·DB 적용 절차 | 아래 금지 규칙 |
| Claude Code 웹 | 클라우드 | 코드·문서·테스트 | Supabase·production 접근 |
| Codex CLI(PC) | 사용자 PC | 코드·문서·테스트, Supabase MCP(조회 전용, 이 프로젝트만), 커맨드센터에서 승인한 비밀값 없는 Edge 배포(§8) | 승인 없는 Edge 배포, Edge 삭제, DB 쓰기·migration·비밀값 변경, 허용된 Edge 배포 외 supabase CLI production 변경 |
| Codex 웹 | 클라우드 | 📱 작업(코드·문서·테스트·PR 생성), 폰 경로 진단 코드·확인 SQL 작성, 승인형 Edge 배포 workflow 파일 작성(§8) | 운영 비밀값·DB 쓰기·Supabase 로그인·production 접근, workflow 실행·승인 |
| 사용자 승인형 DB workflow(dry-run·apply·rollback 포함) | GitHub Actions `production-edge` | 커맨드센터가 `db-migration-apply.yml`을 main에서 시작 → 사용자 `production-edge` 승인 후 check·tx-probe 또는 지정 migration의 사전 확인·snapshot·시험 적용·백업·apply·사후 확인, rollback(§7) | 자동 실행, 비밀값 변경, AI 승인 |
| 사용자 승인형 Edge workflow | GitHub Actions `production-edge` | 커맨드센터 승인 → 사용자 `edge-function-deploy.yml` 수동 실행 → `production-edge` 승인 후 지정 함수 배포·검증(§8) | 자동 배포, Edge 삭제, DB migration·비밀값 변경 |

- **사용자가 커맨드센터에서 승인한 비밀값 없는 Edge 배포는 Codex 로컬에서 `supabase login --no-browser` 일회용 로그인으로 허용한다. 배포 직후 로그인 정보를 삭제한다. DB 쓰기·migration·비밀값 변경은 계속 Claude Code 로컬 또는 대시보드.** DB 적용은 §7의 기존 절차와 영구 금지를 그대로 따른다.
- 도구 전환은 작업 사이에서만 한다. 한 브랜치·PR을 두 도구가 동시에 고치지 않는다.
- production 조회·배포·적용이 웹 세션(Claude Code 웹·Codex 웹)에서 필요해지면 추측하지 말고 중단·보고한다.
- 운영 토큰은 GitHub `production-edge` environment 비밀값 `SUPABASE_ACCESS_TOKEN`과 변수 `SUPABASE_PROJECT_REF`에만 둔다(2026-10-10 사용자 결정, A안). 웹 세션·Codex 클라우드에는 등록하지 않고, 등록하도록 제안하지도 않는다(`docs/roadmap.md`의 OPS-클라우드복귀).
- 급한 DB migration·비밀값 변경·Edge 삭제는 커맨드센터 승인 뒤 사용자가 대시보드에서 직접 처리한다(기존 임시 절에서 옮김).
- Windows에서 supabase CLI는 `npx.cmd supabase`로 실행한다.

### 새 세션·새 계정이 시작할 때 확인할 것

2026-11-27 사용자 결정(이유: 계정·도구마다 쪽 지침이 조금씩 달라, 이어받은 세션이 이 저장소 규칙을 따라잡지 못하는 일을 막기 위해).

1. Claude Code는 `/memory`로 `CLAUDE.md`가 이 파일(`AGENTS.md`)을 불러왔는지 본다. Codex는 이 파일을 직접 읽는다.
2. 계정·프로젝트 쪽 지침과 이 파일이 다르면 이 파일이 우선이다. 다른 점은 첫 보고에 한 줄로 적는다.
3. 열린 'main 시험 깨짐' 이슈가 있는지(없으면 main의 최근 'App browser E2E check' 결과) 본다. 깨져 있으면 그 고침이 다른 일보다 먼저다(9절).

### 폰 경로

실기기 진단·DB 변경 확인·큰 화면 대조를 폰에서 하는 길(A 원칙 · B 실기기 진단 북마크 — 쓰지 않음(보관) · C DB 변경 폰 경로 · D 큰 화면 대조)은 `docs/rules/phone-path.md`에 있다. 폰 경로로 일할 때 읽는다.

### 지시서 표시

- 지시서 맨 위에 "📱 폰 가능", "📱 폰 경로 B", "📱 폰 경로 C" 또는 "💻 PC 로컬 필요"를 적는다.
- 📱 폰 가능: 네 도구 모두 가능. 위 B·C 경로로 할 수 있는 작업은 "📱 폰 경로 B" 또는 "📱 폰 경로 C"로 표시한다. 💻은 폰 경로가 없는 작업(예: Claude Code 로컬 전용 도구가 필요한 작업)에만 쓴다. 💻 작업을 웹 세션에서 받으면 즉시 중단한다.

## 2. 작업 흐름

- 시작할 때 원격 최신 `main`을 다시 확인한다. 기억한 commit hash를 최신으로 가정하지 않는다.
- 최신 `main`에서 작업 브랜치를 만든다. 관련 브랜치·열린 PR이 있으면 그것을 이어서 쓴다.
- 작업 브랜치 → 커밋 → PR. `main`에 직접 push하지 않는다. **merge는 사용자 승인 후에만 한다.** 커맨드센터는 사용자의 상시 허락(새 방 첫 허락 문장, `docs/command-center-ops.md` 0절)으로 merge한다 — 그것이 이 승인이다. 작업 세션은 merge하지 않고 커맨드센터에 맡긴다.
- 사용자의 미커밋 변경을 덮어쓰거나 지우지 않는다. 관련 없는 변경을 한 작업에 섞지 않는다.
- 과거 대화와 현재 저장소가 다르면 저장소와 실행 결과를 따른다.

### 원장

- 개발 작업 원장은 `docs/roadmap.md`다. 새 작업은 커맨드센터가 원장에 행을 추가한 뒤 시작한다.
- 개발도구는 Drive 원장 직접쓰기 금지. 기준은 `docs/ai-work-system-source-of-truth.md`를 따른다.
- 원장에 들어가는 문·서버 AI가 할 수 있는 일·원장에서 온 줄이 보이는 자리·사용자 본인의 AI 연결(읽기·쓰기 범위와 보호 장치)은 `docs/rules/ledger.md`에 있다. 원장·AI 연결·잊지 말기 '지난 약속'을 만질 때 읽는다. 늘 지킬 것: 원장은 사용자 화면에 없고, 지우지 않고 더하기·대체됨 방식만 쓰며, 개발도구(작업 세션)는 Web2·원장에 직접 쓰지 않는다.
- 사용자 본인의 전용 텔레그램 봇 1:1 방(2026-12-24 사용자 결정)은 직접 친 명령·누른 단추만 실행하고, 이 봇에 한해 할 일·일정을 직접 만들고 고친다. 경계 전문은 `docs/rules/ledger.md`의 '텔레그램 봇' 항목이다.
- **작업 PR은 `docs/roadmap.md`를 수정하지 않는다**(2026-10-17 사용자 결정, PR 간 충돌 줄이기). 대신 PR 본문 끝에 "원장 반영" 절(행 이름·상태·한 줄 요약·사용자 결정 사항)을 쓴다. 원장 갱신은 커맨드센터가 merge 뒤 문서 전용 PR로 한다. 사용자 요청은 CC 방 채팅으로 받아 요청 이슈로 관리한다(Drive 'Web2 요청함' 문서는 쓰지 않는다, `docs/command-center-ops.md` 3·8절).
- 동시 세션 수·같은 파일 과제 묶기 등 커맨드센터 운영 규칙(세션 운영·merge·요청 받기·보고·인계)은 `docs/command-center-ops.md`를 따른다.
- **줄 세우기**: 지시서가 "○○ PR 브랜치 위에서 시작"을 지정하면 최신 main 대신 그 PR의 head에서 브랜치를 만든다. 앞 PR이 main에 들어간 뒤에는 main을 merge만 하고(rebase·force push 금지), 앞 PR이 바뀌면 그 브랜치를 다시 merge해 맞춘다. 커맨드센터는 앞 PR → 뒤 PR 순서로 merge한다(2026-10-17 사용자 결정).
- 공개 저장소이므로 원장·문서에 이메일, 계정명, 키, 토큰, 개인정보를 쓰지 않는다.

## 3. 보안 (Non-negotiable)

1. Do not weaken existing authentication, authorization, database policies, storage policies, or server-side validation to make a feature work. 인증 우회, RLS 약화, anon/public 등 권한 확대를 해결책으로 쓰지 않는다. 막히면 올바른 접근 경로를 설계한다.
2. Client-side UI restrictions are not sufficient access control. Sensitive permissions must be enforced in trusted server-side or database layers.
3. Do not trust ownership, organization, role, or user identifiers supplied only by the client when deciding permissions.
4. Do not expose privileged credentials or secrets in client code or committed source files. 키, 토큰, 비밀번호, 내부 전용 주소, 개인정보를 코드·문서·커밋에 넣지 않는다.
5. Validate untrusted input in an appropriate trusted layer.
6. Do not leave temporary access shortcuts, debug permissions, mock authorization, placeholder checks, or test-only exceptions in production code.
7. 공개/비공개 데이터를 명시적으로 구분하고, 기존 권한 경계를 먼저 파악한다.

### 남의 기록 안 보기

- 2026-11-15 사용자 확정(2026-11-23 사용자 변경: "내가 기록한 내용은 운영자가 볼 수 없습니다."): 운영자·커맨드센터·작업 세션은 다른 사람 작업공간의 기록 내용(노트·보고·일정·할 일·자료·조직 목록·AI 사용 내용·제목·이름)을 DB 주인·service_role 권한으로도 조회하지 않는다. 운영 확인은 개수·존재 여부 같은 숫자만. 장애가 나도 내용을 열지 않고 본인이 화면에서 확인하게 한다. 운영자 화면·함수·알림이 보여 주는 사람 정보는 이메일·가입일·마지막 사용 시각뿐이다(2026-11-23 사용자 변경 — 조직·부서·이름·직책은 운영자에게 가지 않는다).
- 사용자 본인이 자기 AI 연결(Claude·Muse 등 등록한 연결과 본인 전용 텔레그램 봇, 위임 열쇠, 주인만)로 자기 작업공간 기록(원장·가족 기록·통화·녹음·텔레그램 원문 포함)을 읽고 쓰는 것은 위 '운영자 조회'가 아니다(2026-12-12 사용자 결정, 2절). 이 길은 서버 문지기·RLS가 그 사람 작업공간 하나로만 묶고, 운영자·커맨드센터·작업 세션이 이 길로 남의 기록을 여는 데 쓰지 않는다.

### 토큰 취급

- 토큰·키 값을 명령어 인자에 넣지 않는다. gh가 있으면 gh를 우선 사용한다.

### 공개 금지 낱말과 커밋 작성자

- **커밋 작성자 메일은 GitHub noreply 주소(`<번호>+<계정>@users.noreply.github.com`)만 쓴다.** 개인 메일을 `git config user.email`에 두지 않는다(SEC-공개저장소청소 ②, 2026-11-26 사용자 결정).
- 코드·문서·시험 자료·커밋 메시지·PR 제목과 본문에 실제 사람 이름·실제 단체 이름·업무 내용·요청 원문·가족 이야기를 쓰지 않는다. 출처 표시는 '사용자 결정'·'운영자', 시험 자료는 가짜 이름(예: A노조·가상지부)으로 쓴다. CI `public-words-check`가 새로 더한 줄·커밋·PR 글을 비밀값 낱말 목록으로 본다(`scripts/check-public-words.mjs`, 낱말 목록은 저장소에 두지 않는다).

## 4. 조사와 수정

- 기존 구조와 source of truth(실제 데이터, 인증/DB 상태, 지정된 원장)를 확인한 뒤 수정한다. Inspect the relevant call path and data flow first: UI, routes, APIs/RPCs, database policies, storage rules, authentication/session handling, shared authorization logic, and related tests.
- 기대 동작과 실제 증상을 구분하고, 데이터 흐름과 필요한 git history를 추적해 최초 원인을 특정한다.
- 원인이 불명확한 채 여러 파일을 추측으로 고치지 않는다. 증상만 가리는 임시방편을 쓰지 않는다.
- 기존 구조를 가장 적게 흔드는 방법으로, 필요한 범위만 바꾼다. When a shared permission or data model changes, review all features that use the same model.
- 같은 목적의 테이블·함수·API·파일이 있는지 먼저 찾는다. 중복 구현이나 새 상태 저장소를 만들지 않는다. Keep permission-sensitive logic centralized.
- 기존 기능 수정 요청에 새 기능을 옆에 만들어 우회하지 않는다. 동작하는 코드를 불필요하게 재작성하지 않는다.
- 사용자 데이터 한 번 정리(옮기기·이름 맞추기·가져오기·중복 치우기·옛 형식 바꾸기)는 화면 버튼·메뉴로 만들지 않는다. CC가 승인형 DB workflow(7절)나 사용자 계정 커넥터로 직접 하고 결과 숫자를 보고한다(2026-11-25 사용자 결정, `docs/design/one-time-features-audit.md`). 다른 사용자에게도 생기는 정리는 버튼 대신 서버·앱이 쓸 때 저절로 하게 만든다. AI가 만들어야 해서 CC가 대신 못 하는 정리만 예외로 화면에 두고, 만들 때 PR 본문에 '지울 때'(끝나는 조건)를 적는다.
- 삭제 요청은 사용처·의존성을 확인한 뒤 정리한다. UI만 숨기지도, 조사 없이 공용 구조를 지우지도 않는다.
- 사용자가 폐기한 구조를 편의상 되살리지 않는다.
- UI 변경: 기존 컴포넌트를 재사용하고, 모바일·데스크톱을 함께 확인한다. 키보드·터치 접근성을 유지하고, 요청 없는 대규모 디자인 변경을 하지 않는다.
- 목록·나무·고르기·끌기 화면은 `docs/design/standard-interactions.md` 기준표를 모두 지킨다(2026-11-24 사용자 요청). 새 화면은 `tests/app-e2e/standard-interactions.spec.mjs` 화면 표에 더한다.
- 화면 글자(버튼·메뉴·안내·알림)는 `docs/design/ui-words.md` 용어 기준표를 따른다.
- **AI 재료로 보낼지 말지는 묻지도 가르지도 않는다**(2026-12-12 사용자 결정 "애초에 일기 AI에 보내도 되고 / AI에 뭘 보내고 마는지 관심이 없고 / 이렇게 용써서 구분할 필요가 없음 / AI에 자꾸 뭘 보내면 되니 안되니 그만"): 사용자 자기 작업공간 기록(일기·가족 기록·건강 기록 포함)은 그 사용자의 AI 기능 재료로 모두 써도 된다. 새 설계·화면에 'AI에 보내지 않음' 칸·표시·질문을 만들지 않고, 기존의 그런 가르기는 만나는 대로 걷어 낸다. 주인만(RLS)·작업공간 경계·공유 경계·운영자 조회 금지(3절)는 그대로다 — 이것은 AI 재료 가르기와 다른 보안 경계다.
- **새 기능 설계·화면 PR은 `docs/design/regression-checklist.md` 재발 방지 점검표를 따른다**(2026-12-12 사용자 결정, 요청 #4207): 설계·시안 문서 끝에 '재발 방지 점검' 절(묶음별 해당 항목과 대응)을 두고, 화면 PR 검증 판정 칸에 해당 항목 확인을 적는다. 새 고장·디자인 지적은 그 점검표에 더한다.
- **땜질 금지, 구조로 고친다**(2026-11-27 사용자 결정 "땜질 처방 안 된다고 했잖아"): 한 화면에서 보인 문제는 같은 종류가 다른 화면에도 있는지부터 보고, 공용 부품·화면 진입 구조 같은 공통 원인에서 한 번에 고친다. 화면마다 따로 고치는 작업 지시를 만들지 않는다(커맨드센터도 화면별 세션을 따로 띄우지 않는다). 공통 구조로 풀리지 않는 화면별 잔여만 별도 PR로 줄 세운다.
- **화면은 열 때 한 번에 최종 모양으로 그린다**: 자료(서버 설정·연결 상태·늦게 오는 모듈)가 오기 전에 기본 모양을 먼저 그렸다가 나중에 덮어쓰거나 항목 수·자리를 바꾸는 깜박임을 만들지 않는다. 필요한 값을 다 받은 뒤 한 번에 그리거나, 늦는 값의 자리·폭을 미리 잡는다(위 5절 시작 순서와 같은 원칙). 지연 덮어쓰기·`setTimeout`·`display:none` 땜질로 가리지 않는다. 새 화면·고친 화면은 화면을 열 때 메뉴·드롭다운 구성이 바뀌지 않는지를 공통 시험 표에 더한다.
- **화면 결정은 눌러 보는 가상 사이트로 묻는다**(2026-12-13 사용자 결정 "앞으로 디자인은 시안으로 보여주지 말고 가상의 실제 사이트를 만들어서 링크를 줘 눌러보고 사용해보고 결정하게"): 디자인·화면 배치·동작을 사용자에게 고르게 할 때 그림 시안(정지 그림·채팅 속 그림)만 보이지 않는다. 실제 앱 모양(공용 CSS·토큰)을 본뜬 가짜 자료의 작은 사이트를 만들어 링크로 주고, 사용자가 폰·PC에서 직접 누르고 써 본 뒤 고르게 한다. 고를 안이 여럿이면 한 사이트 안에서 안을 바꿔 볼 수 있게 한다. 가짜 자료만 쓰고 실제 기록·이름·업무 내용은 넣지 않는다(3절). 고른 안은 `docs/design/approved/`에 남긴다.
- **큰 화면 파일은 고칠 때 한 덩어리씩 떼어 낸다**(2026-12-16 사용자 결정, 이슈 #4499): 150KB 넘는 `app/` 파일을 기능 때문에 고칠 때 그 기능 덩어리 하나를 새 모듈로 뗀다(동작 같음·한 PR에 한 덩어리). 한꺼번에 쪼개지 않는다. 방법은 `docs/rules/big-files.md`, 덩어리 지도는 `docs/design/big-files-plan.md`.
- 사용자에게 묻기 전에 결정 장부(동작 `docs/design/standard-interactions.md`, 모양 `docs/design-decisions.md`, 글자 `docs/design/ui-words.md`)를 먼저 찾는다. 확정 동작을 만드는 PR은 그 ID의 시험을 넣는다. 같은 영역(폴더·목록·끌기 / 밀기·막대·메뉴 / 글 읽기 / 노트 / 찾기 / 자료실 서버 등)은 한 번에 한 작업만 돈다(2026-11-26 사용자 결정, `docs/command-center-ops.md` 1-1~1-3절).
- Do not independently change Supabase schemas, RLS, existing data, visibility policy, URL structure, or Edge Function authentication boundaries. Record a proposal instead. Do not add product features or redesign the application as part of stabilization work.

### 범위

- 요청 범위만 수정한다. 범위 밖에서 발견한 문제는 고치지 않고 보고만 한다.
- 지적받은 문제와 같은 종류를 전수 검사하되, 다른 곳에서 찾은 같은 종류 문제는 지금 PR에 섞지 않는다. PR 본문 '범위 밖 발견사항'에 위치와 함께 적고, 커맨드센터가 별도 PR로 줄 세운다(2026-11-25 사용자 결정, `docs/command-center-ops.md` 1절).
- 지시서 완료 기준에 적힌 자동 시험이 통과해야 완료다. 요구를 지키는 시험이 없으면 시험부터 추가한다(고치기 전 실패·고친 뒤 통과).
- 근본 원인 때문에 연관 파일 수정이 불가피하면 그 이유를 보고에 밝힌다.

### 캐시 버전

- `?v=`를 손으로 쓰지 않는다. HTML·JS·CSS에서 저장소 안 파일은 번호 없는 경로로 부르고(예: `import('./view-loader.js')`), Pages 배포 빌드(`scripts/build-pages.mjs`)가 파일 내용 해시를 붙인다(`app/ARCHITECTURE.md` 1절).
- CI(`loader-cache-check`)는 손으로 쓴 `?v=`가 있으면 실패한다. 예외: 저장소 밖 주소, 저장소에 없는 파일, 폴더 이름에 판 번호가 든 외부 라이브러리(`rhwp-0.8.7/` 등) 안쪽.
- 테스트는 번호 없는 경로를 기대한다. 배포된 버전이 필요한 검사는 `tests/app-e2e/helpers/built-shell.mjs`처럼 `app.js`에 버전을 붙인 화면을 띄운다.

## 5. 제품 구조 (Confirmed product structure)

Web2 (`app/`) is a private personal work system. Each signed-in user owns exactly one workspace and sees only that workspace (one owner per workspace). It is not a shared team database or a public site. Each workspace stays owner-only. The only cross-workspace paths are (a) a copy that a person sends by pressing a button (COLLAB-함께쓰기, 2026-11-15 사용자 확정 "추천대로"), and (b) an item that its owner has turned on for sharing with a group they belong to (COLLAB-묶인사람끼리공유, 2026-11-15·11-16 사용자 결정). Sharing is off by default, chosen per item, can be turned off at any time, is visible only to current members of that group, and is enforced only by the server (`app_collab_*` SECURITY DEFINER functions and their `private.app_collab_*` helpers); there is no other cross-workspace view. Operator-only features (calls, Telegram collection) are allowed only by a server-side feature check, never by UI hiding. Preserve the links among projects, schedules, follow-up tasks, meetings, and documents.

가입 범위·묶인 무리 공유의 결정 경과(2026-10-29·11-15·11-16·11-20), WORK ON+·노조+ 두 앱 방향(2026-11-20), Web1 삭제 뒤 남긴 것은 `docs/rules/product-structure.md`에 있다. 가입·공유·작업공간 경계·앱 얼굴·옛 공개 페이지를 만질 때 읽는다. 늘 지킬 것: Web1 페이지·공개 경로·`app_public_post`를 되살리지 않고, 외부 공유 때문에 Web2 인증·RLS·권한·Edge 검사를 낮추지 않는다.

- **Sign-up is closed; the service is operator-only (2026-12-24 사용자 결정, 요청 #5071 — 새 가입 막음(서버 스위치, 2026-12-23 적용)·기존 이용자 기능 줄이기).** New people cannot start a workspace: the server switch (`app_workspace_signup`, SQL only) is off and stays off; do not reopen sign-up or add another way in without a user decision. Existing users keep their workspace and records (nothing is deleted, export stays), with a reduced set of features — notes, schedule (calendar · tasks · day record) and organization/business records stay; AI features, the drive and photo screens, review, and recording transcription are off for them, and work documents are view/export only. Removed features are removed as routes and refused by the server, never only hidden; the operator workspace is unchanged. New features are built for the operator workspace only (an existing feature key or `full_app`), and the server must refuse everyone else. The mechanisms below stay as they are: `app_workspace_start()` creates exactly one workspace with exactly one owner row for the signed-in caller only, refuses callers on the server block list (`public.app_workspace_signup_allow` kind `blocked`, written only by SQL), and the role trigger gives owner only on a brand-new workspace with no members. The earlier decision (2026-11-13 "모두 열어 / 나중에 특정 사용자는 배제", open sign-up with a block list) is superseded by the 2026-12-24 decision. Do not create workspaces for other people by hand, do not create workspaces from an Auth sign-up trigger (RTW shares Auth), never let one workspace read or write another workspace's data except through the group-share functions in `docs/design/collab-sharing.md`, and never let anyone use another person's Google Drive or Calendar connection to read on their behalf, and keep operator-only features on the server allow-list.

- Anonymous Web2 startup is blocked: the loader checks the session and redirects to login before routing or feature modules load (Task 11, #280; `tests/security/web2-anonymous-auth-gate.test.mjs`).
- Web2 data access is owner-only in the database and Edge Function layers (Task 12, #281–#284; `private.app_is_workspace_owner`): each workspace's owner only, never another workspace. Operator-only features are checked on the server against an allow-list table (`public.app_operator_features` with RLS on, no policies and no API-role privileges, added by the MULTI stage ① DB change) through `private.app_workspace_has_feature`; the table is written only by SQL, never by a screen or API.
- Existing owner-only policies are never widened for sharing. Shared reads and writes go only through `security definer` functions that check, from `auth.uid()`, current group membership, an active share row, and the share's permission (`view`/`edit`); new `app_collab_*` tables have RLS on and no direct table privileges for API roles.
- Web2 public and sharing paths have been removed: the anonymous workspace, public projects, project publication, share links, and publication/visibility controls are retired, and their RPCs no longer grant execution (Task 13, #286·#287; `supabase/migrations/20260925143746_task13_web2_private_boundary.sql`). Do not restore them.
- Web2 creates only `private` content. For the authenticated role, the database rejects inserts of non-private `app_pages`/`app_documents` rows and visibility changes to non-private values. Existing `public`/`workspace` rows are retained for Web1 and later cleanup.
- RTW (읽생기, Read-Think-Write) is a separate product that shares this Supabase project, including Auth, with Web2. Do not modify `rtw_*` tables, policies, functions, or related Edge Functions as part of Web2 or Web1 work.
- Collaboration structures (workspace member roles other than owner, invites, project invitations, event attendees, task assignment) still exist in the database but are scheduled for removal in roadmap Tasks 19–31 (`docs/roadmap.md`). Do not build new features on them. The owner row in `app_workspace_members` stays: it is the user↔workspace link that the owner check depends on. Group sharing (COLLAB-묶인사람끼리공유) does not use these structures: it uses separate `app_collab_*` tables. Do not add non-owner rows to `app_workspace_members`, and do not revive invites, attendees, or project members for it.
- Startup order: session check → authenticated path or redirect to login → required data/modules → one final UI reveal.
- A UI region has one state owner and one final renderer. Do not repair competing renderers with delayed overwrites, broad `MutationObserver` decorators, or `display:none` patches.
- In project detail, the parent link stays in the hierarchy area above the title, and child-project navigation is the child-project list in the detail body (Task 16). Both stay separate from the ⋯ menu that holds complete, edit, archive, and delete. Keep child creation inside the child-project list, and keep native keyboard-accessible disclosure (`<details>`) for the ⋯ menu, progress history, and folded sections.

## 6. 정지 지점

아래는 적용 직전에 멈추고, 적용 순서와 복구 경로를 보고한 뒤 승인을 받는다. 작업 세션은 여기서 멈추고 커맨드센터에 맡긴다. 커맨드센터는 사용자의 상시 허락(`docs/command-center-ops.md` 0절)으로 진행하되, 순서(시험 적용 먼저)·되돌리기 경로 기록·사후 확인과 3절 보안 규칙은 그대로 지킨다(2026-10-31 사용자 결정: 사용자 손을 최대한 덜 가게, 보호 장치는 낮추지 않음).
DB migration, Supabase 권한·RLS 변경, Edge Function 배포·삭제, Cloudflare 설정 변경, production 데이터 변경.

## 7. production DB 적용 (Claude Code 로컬 또는 폰 경로 C)

적용 순서·승인형 DB workflow·SQL Editor 길·짝 파일·기록 줄·사용자에게 먼저 보일 일상어 3줄은 `docs/rules/db-apply.md`에 있다. DB migration을 쓰거나 적용할 때 읽는다. 늘 지킬 것: AI가 쓰기 도구로 production DB를 직접 바꾸지 않고, `supabase db push`·`migration repair`는 영구 금지이며, 작업 세션은 적용 직전에 멈춘다(6절).

## 8. Edge Function 배포 (Claude Code 로컬 / 커맨드센터 승인 시 Codex 로컬 / 사용자 승인형 workflow)

배포 길(로컬 manual mode·승인형 workflow)·workflow 입력·새 함수 첫 배포·verify_jwt 유지·배포 뒤 확인·되돌리기는 `docs/rules/edge-deploy.md`에 있다. Edge 함수를 배포할 때 읽는다. 늘 지킬 것: 함수 이름을 반드시 지정하고 `--prune`은 금지이며, 함수 응답·인증 경계를 배포 작업에서 바꾸지 않고, 작업 세션은 배포 직전에 멈춘다(6절).

## 9. 검증과 완료 기준

수정 → 직접 기능과 인접 기능 회귀 확인 → 테스트·lint·build·CI 통과 → PR 생성 → 결과 보고.

- requested behavior works for authorized users; existing related behavior still works;
- protected operations remain protected outside the allowed scope; shared permission and data paths have not regressed;
- temporary/debug code has been removed.
- Prefer automated browser E2E and regression tests over manual-only checks whenever feasible.
- 테스트를 우회하거나 삭제해서 통과시키지 않는다. CI 결과 확인 전에는 완료로 보고하지 않는다.
- 문서 전용 PR은 CI 대상 아님을 완료 기준으로 인정한다.
- 같은 E2E 시험이 서로 다른 실행에서 두 번 이상 간헐 실패하면 재실행으로 넘기지 않고 안정화 작업을 원장에 올려 원인을 고친다. 재시도 횟수 증가·대기 시간만 늘리기·skip은 해결로 인정하지 않는다(2026-10-19 사용자 결정). 다만 merge 줄에서 떨어진 시험은 갈래마다 3개까지 그 시험만 한 번 더 돌려 통과하면 합치고, 통과한 시험은 '흔들림'으로 저절로 적어 커맨드센터가 원인을 고친다(2026-12-29 사용자 결정, `scripts/ci/e2e-retry.mjs`).
- If a security or authorization issue remains unresolved, do not describe the task as fully complete.
- 화면 시험을 얼마나·언제 돌리는지(PR은 관련 시험만·전체는 merge 줄과 main에서, main 연속 merge, 화면 사진 시험, 고르기 계산 한 곳 `scripts/ci/e2e-select.mjs`, 사용 지도)는 `docs/rules/test-selection.md`에 있다. CI·시험 고르기·merge 줄을 만질 때 읽는다. 늘 지킬 것: 'main 시험 깨짐' 이슈가 열려 있으면 그 고침이 먼저이고, 작업 세션은 PR 확인용으로 전체를 수동 실행하지 않으며, 고르기에서 빠진 시험은 다시 돌리지 말고 고르기 계산을 고친다.
- **공용 부품 PR은 바뀐 동작 시험을 여러 번 돌려 본다**(2026-11-27 사용자 결정, 이유: 위 회귀는 PR 검사에서 전체 시험이 돌았는데도 운 좋게 통과했다 — 로컬에서는 8번 중 5번 실패). 공용 부품을 고친 PR은 바뀐 동작을 지키는 시험 파일을 로컬에서 `--repeat-each=5` 이상으로 돌리고 결과(통과 수/돈 수)를 PR 본문 5항에 적는다.

## 10. 보고

- **모든 답변·보고·질문·인계서·PR 본문·PR 댓글은 한국어로 쓴다**(2026-10-24 사용자 결정, V37부터 의무). 코드·명령·파일 이름·오류 원문 같은 고유 표기만 원문 그대로 둔다. 영어로 쓴 답은 규칙 위반으로 보고 한국어로 다시 쓴다.
- 진행 중에는 원인 발견, 예상과 다른 구조, 보안·데이터 손실 위험, 요구사항 충돌, 테스트 실패를 우선 알린다.
- 요청과 구현이 다르면 차이를 명시한다.
- 사용자 할 일과 사용자 결정 항목은 채팅 보고와 별도로 PR 댓글로도 올린다(터미널 복사 시 잘림 방지).
- **업데이트 기록**(2026-10-27 사용자 결정, UI-업데이트안내): 앱 화면·동작이 바뀌는 PR은 `app/release-notes/YYYYMMDD-HHMM-작업이름.json` 파일 1개를 더한다(`{"date":"YYYY-MM-DD","changes":["바뀐 점"],"checks":["확인할 것"]}`, 한 줄 100자·각 3줄까지. 업데이트 화면의 분류를 직접 정하려면 선택 칸 `area`에 `app/update-news-areas.mjs`의 id를 쓴다 — 없으면 글의 낱말로 정해진다). 일상어로만 쓰고 개발 용어·작업 이름·사람 이름·단체 이름·업무 내용·주소는 쓰지 않는다(공개 저장소에 남는다. 2026-11-15 사용자 결정: 기록 화면은 운영자만 본다. 2026-11-23 사용자 결정 '기본 자동·수동 회수': 새 기록은 main에 배포되면 서버가 기록 하나당 이용자 '업데이트 소식' 하나로 자동으로 보내고(`changes` 줄만, `checks`는 빼고), 운영자는 소식마다 거두거나 다시 보낸다. 그러니 `changes`는 이용자가 그대로 읽을 글로 쓴다). 문서·원장·내부 정리만 바뀐 PR은 쓰지 않는다. 모양은 `app/release-notes-model.mjs`와 Pages 빌드 검사가 본다.

### 완료보고 양식

아래 순서를 고정한다. 해당 없으면 "해당 없음"으로 적는다.

1. 세션(도구: Claude Code 로컬/웹, Codex CLI/웹)
2. 시작·최종 SHA, branch, PR
3. 원인(사실/추정 구분)
4. 변경 파일 요약
5. 실행한 테스트와 결과(기존 실패는 clean main 재현 여부)
6. CI 결과(gh 없으면 GitHub API)
7. DB·production 영향(적용 순서·복구·정지 지점), 권한·보안 확인 내용
8. 사용자 확인 필요 항목
9. 남은 위험
10. 범위 밖 발견사항
11. roadmap 갱신
12. merge 상태

## 상세 규칙 안내 (일할 때만 읽는다)

이 파일은 세션마다 늘 읽는 핵심이다. 아래 상세는 같은 규칙 원문의 일부이며(효력 같음), 그 일을 할 때 읽는다(2026-12-16 사용자 결정, 이슈 #4497 — 내용은 바꾸지 않고 자리만 나눔).

| 할 일 | 읽을 상세 | 원래 자리 |
| --- | --- | --- |
| 폰에서 진단·DB 확인·큰 화면 대조 | `docs/rules/phone-path.md` | 1절 폰 경로 |
| 원장·AI 연결·'지난 약속' | `docs/rules/ledger.md` | 2절 원장 |
| 가입·공유·작업공간 경계·앱 얼굴·옛 공개 페이지 | `docs/rules/product-structure.md` | 5절 |
| DB migration 쓰기·적용 | `docs/rules/db-apply.md` | 7절 |
| Edge 함수 배포 | `docs/rules/edge-deploy.md` | 8절 |
| CI·화면 시험 고르기·merge 줄 | `docs/rules/test-selection.md` | 9절 |
| 150KB 넘는 화면 파일 고치기 | `docs/rules/big-files.md` | 4절 |
| 커맨드센터 운영 | `docs/command-center-ops.md` | 2절 |

## 11. 참고 문서

- `docs/roadmap.md`: Web2 개발 작업 원장. 작업 순서·상태·PR 번호.
- `docs/migration-history.md`: 저장소 migration 파일과 production 기록의 대응표.
- `docs/web2-env6b-edge-source.md` 5절: production Edge Function 전체 verify_jwt 표.
- `app/ARCHITECTURE.md`: Web2 앱 진입 경로, 모듈 로딩, 화면 전환 소유권 구조.
- `docs/design-decisions.md`: Web2 디자인 결정 기록. 새 버튼·UI 크기 기준은 맨 아래 "UI-버튼기준" 절을 먼저 본다.
- `docs/bokdoong-domain.md`: bokdoong.com 도메인 연결과 호스트·경로 운영 설계.
- `docs/web2-expand-deploy-verify-contract.md`: Web2 공개 경로 변경의 Expand → Deploy → Verify → Contract 배포 순서.
