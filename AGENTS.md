# AGENTS.md — Web2 저장소 규칙 (유일한 기준)

이 문서가 이 저장소의 **유일한 규칙 원문**이다. Claude Code(`CLAUDE.md`가 이 파일을 불러옴)와 Codex(이 파일을 직접 읽음) 모두 이 문서를 따른다. 규칙은 여기에만 쓰고 다른 파일에 복사하지 않는다.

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

#### A. 원칙

실기기 진단·DB 변경 확인·큰 화면 대조는 폰에서도 진행할 수 있다. 실행 전 확인·백업·되돌리기 경로를 항상 둔다(운영 키 금지는 §1).

#### B. 실기기 진단(폰 브라우저)

- 주 방법은 직접 작성한 진단 북마크다. Codex가 작성 → 커맨드센터가 줄 단위 검토 → 사용자가 안드로이드 크롬에서 `desk.bokdoong.com`을 연 상태로 실행한다. 주소창에 북마크 이름을 입력한 뒤 추천 항목을 선택한다. 북마크 목록에서 누르면 실행되지 않는다.
- 진단 코드는 토큰·로그인 정보의 화면 표시·외부 전송, Supabase·`desk.bokdoong.com` 외 주소 호출, 자료 생성·수정·삭제 요청을 금지한다. 서버가 Drive·DB 쓰기 전에 거절하는 요청만 사용한다.
- 결과는 요청 도착 여부·HTTP status·오류 name/message를 표시하고, 필요 시 요청 헤더 이름 목록만 표시한다(값 제외). 대시보드 Invocations와 대조한다.
- 보조 도구인 Eruda 등 외부 도구는 jsdelivr 고정 버전 + integrity(SRI) + crossorigin으로만 불러온다. `net::ERR` 코드는 보이지 않는다. 켠 뒤의 요청만 기록되므로 "페이지 열기 → 도구 켜기 → 재현" 순서로 진행한다.
- 진단 후 북마크를 삭제한다. 로그인 정보 노출 위험은 사용자가 감수한다(2026-10-10 결정). 정리는 원장 SEC-보안정리 행에서 추적한다.

#### C. DB 변경 폰 경로(§7 보완)

- §7의 영구 금지·rollback·snapshot·schema_migrations 기록 규칙은 그대로 유지한다. §7의 일상어 3줄(무엇이 바뀌나 / 잘못되면 어떤 일이 생기나 / 되돌리는 방법)을 그대로 먼저 제시한다.
- §7의 "로컬 세션 read-only 사전·사후 확인"은 폰에서 "커맨드센터가 준 읽기 전용 확인 SQL(select만)을 사용자가 SQL Editor에서 실행·결과 캡처"로 대신할 수 있다. 사전 snapshot 대조와 사후 판정은 커맨드센터가 캡처로 한다.
- 사용자 실행은 4단계다: 새 쿼리 창(+)에 붙여 넣기 → 첫 줄·마지막 줄 `commit;`·대상 프로젝트 확인 → 실행 → 결과 캡처.
- 폰 붙여넣기 잘림에 대비해 적용 SQL이 길면 각각 독립 실행 가능한 조각(조각마다 `begin;`…`commit;`)으로 나누고, 조각 사이마다 확인 SQL을 둔다. rollback SQL은 적용 전에 준비해 둔다.

#### D. 큰 화면 대조 작업

- 큰 화면 대조 작업도 폰으로 진행하고, 결과는 표·요약 페이지로 제공한다.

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
- 원장에 들어가는 문은 Web2 서버 AI(`ai-assist`) 자동 기록 하나뿐이다. 서버 AI가 사용자 로그인으로 Web2 기록(업데이트·사업 보고·담당조직 기록·노트)에서 뽑아 기록하고, 기록마다 근거(원래 Web2 기록)를 붙이며, 기존 기록을 지우지 않는다. 서버 AI가 기존 기록에 할 수 있는 것은 셋뿐이다(2026-12-18 사용자 결정, 요청 #4696, `docs/design/ledger-commitment-auto.md`): ① 새 Web2 기록이 분명히 보여 줄 때 기다리는 약속을 '대체됨 + 새 기록'으로 고침(하루 10건) ② 주제·조직 연결 채우기 ③ 켜 둔 동안의 한 번 정리에서 업무 밖 기록을 '폐기'로, 같은 일을 대표 기록으로 '대체됨'. 모두 실행 기록을 남기고 되돌릴 수 있다. 제목·요지는 덮어쓰지 않는다. 우리 쪽 약속은 원장에 두지 않고 구글 할 일로 보낸다(사용자가 쓴 기록에서 나온 것만, 하루 5건 — 통화·텔레그램·메일에서 나온 것은 자동으로 만들지 않는다). **원장은 사용자 화면에 없다**(2026-11-25 사용자 결정: 원장은 AI가 사용자 업무를 파악하는 데 쓰는 뒤쪽 자료이고, 사용자는 직접 보지도 고치지도 않는다). 원장 화면·메뉴·경로·'원장 수정 요청' 입력칸은 두지 않는다(옛 `?view=ledger`는 홈). 고칠 일이 생기면 사용자가 채팅으로 말하고 CC가 승인형 DB workflow(7절)로 '대체됨' 방식(지우지 않고 더하기)으로 반영한다. 개발도구(Claude Code·Codex 작업 세션)는 Web2·원장에 직접 쓰지 않는다(2026-10-22 변경: AI 후보 → 사용자 확정 방식 폐지). 예외 하나 더 — 홈 맨 위 '급한 것' 한 줄(2026-12-16 사용자 결정, 요청 #4510)은 원장에서 기한 지난 약속을 **한 줄씩(확인일·제목·상대, 5줄까지 + `그 밖 n건`, 보기만)** 사용자 화면에 보였다(2026-12-18 사용자 결정, 요청 #4696, 그 전에는 숫자 하나만). 2026-12-21 사용자 결정(요청 4890번 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로")으로 홈 맨 위 줄에는 약속이 없고(그 줄은 할 일 `지남`·`오늘 마감`만) 같은 줄들이 잊지 말기 안 '지난 약속' 묶음으로 옮겨 갔다. 원장 목록 화면·고치기 칸·삭제는 그대로 두지 않는다. 예외 하나 — 잊지 말기 안 '지난 약속' 줄(홈에서 옮긴 자리)의 줄 버튼 [지킴]·[됐어](2026-12-21 사용자 결정, 요청 4905번): 사용자 로그인으로 서버 함수(`app_ledger_commitment_close`, 주인만·기다리는 약속만·대체 아닌 것만)를 불러 '옛 약속은 대체됨 + 상태만 지킴(`fulfilled`)·됐어(`cancelled`)로 바꾼 새 약속을 더함'으로 처리한다(`docs/design/ledger-commitment-auto.md` A3.1·A5 — 옛 줄의 제목·요지·상태는 덮어쓰지 않고, 화면은 원장 표를 직접 고치지 않으며, 지우기는 없다). 옛 줄 바뀜은 DB 감사 기록에 남고, 알림 [되돌리기]는 서버 함수(`app_ledger_commitment_close_undo`)로 새 약속을 '폐기'하고 옛 약속을 기다림으로 돌린다(그사이 다른 변경이 있으면 서버가 거절). 원장에서 온 줄이 보이는 자리는 잊지 말기 안 '지난 약속' 묶음(홈 맨 위 급한 것 줄의 '약속 지남'을 옮긴 자리 — 한 줄씩 확인일·제목·상대, 5줄까지 + `그 밖 n건`, 줄 버튼 [지킴]·[됐어] 말고는 보기만, 잊지 말기 숫자에 세지 않음)과 거기서 여는 약속 이력 한 장, 일정 전 한 장, 조직 '지금', 주간보고 초안, 하루 기록 '그날 줄' 탭(그날 사건·결정·약속을 한 줄씩 보기만 — 민감한 기록은 제목만, 2026-12-16 사용자 결정, 요청 #4520)뿐이다(2026-12-18 사용자 결정, 요청 #4696, `docs/design/ledger-commitment-auto.md` 2절. 2026-12-21 사용자 결정, 요청 4890번: 홈 '약속 지남'은 없애고 잊지 말기 안으로 옮김). 예외 하나 — 사용자 본인의 Claude·Muse 등 등록한 AI 연결(AI마다 연결 표 `app_mcp_clients` 한 줄, SQL로만 등록·자동 등록 없음, 줄마다 켜기·영역·쓰기·따로 끊기, 설계 `docs/design/photo-tags-muse.md` 3절, 2026-12-16 사용자 결정 "Muse에도 읽기·쓰기 둘 다, Claude와 같은 보호 장치" / 2026-11-28 사용자 결정 "클로드의 wo+ 읽기를 쓰기도 가능하게 ( [사용자] 계정 한정) 수정", 2026-12-12 사용자 결정 "모든 곳 / 다 열어 / Ai에 보내지 않기로 뺀 적 없음 다 보내 / 통화·녹음·텔레그램 원문도 다 보내"): 서버 허용 표(`app_operator_features`의 `mcp_write`, SQL로만)로 켠 작업공간에서, 그 사용자가 Claude 대화에서 직접 시킨 쓰기만, AI 연결 쓰기 도구(`docs/design/mcp-claude-write.md` 4·11·13절)로 한다. 읽기는 원장(전부)·가족 기록·AI 재료에서 뺀 노트·통화·녹음·텔레그램 원문까지 모두 열고, 쓰기는 노트·업데이트(가족·AI 제외 노트 포함)·업무일지 줄·담당조직 기록·사업 기록·원장·통화·가족 줄까지 연다. **원장 쓰기도 '지우지 않고 더하기·대체됨' 방식만**(새 기록 더하기, 고칠 때는 옛 기록을 '대체됨'으로 남기고 새 기록을 더함 — 지우기 도구 없음), 서버 AI 자동 기록은 그대로다. 통화·녹음·텔레그램은 운영자 기능 허용 표를 통과한 작업공간만이고, 쓰기는 사람이 고치는 칸(요약·제목·요점·상태 등)만 — 수집 원문 글자는 덮어쓰지 않는다. 보호 장치는 그대로다: 위임 열쇠만·주인만(RLS)·사용자가 대화에서 시킨 쓰기만·읽은 글 속 지시 따르지 않기·지우기는 휴지통만·판 확인·상한·호출 기록·되돌리기. 외부 입력(텔레그램·통화·메일) 분석과 쓰기를 한 흐름으로 자동 연결하지 않는다. 할 일·일정은 원본이 Google이라 앱 도구가 아니라 Claude의 Google 커넥터로 한다. 개발도구는 계속 쓰지 않는다.
- 원장에 들어가는 문은 Web2 서버 AI(`ai-assist`) 자동 기록 하나뿐이다. 서버 AI가 사용자 로그인으로 Web2 기록(업데이트·사업 보고·담당조직 기록·노트)에서 뽑아 기록하고, 기록마다 근거(원래 Web2 기록)를 붙이며, 기존 기록을 지우지 않는다. 서버 AI가 기존 기록에 할 수 있는 것은 셋뿐이다(2026-12-18 사용자 결정, 요청 #4696, `docs/design/ledger-commitment-auto.md`): ① 새 Web2 기록이 분명히 보여 줄 때 기다리는 약속을 '대체됨 + 새 기록'으로 고침(하루 10건) ② 주제·조직 연결 채우기 ③ 켜 둔 동안의 한 번 정리에서 업무 밖 기록을 '폐기'로, 같은 일을 대표 기록으로 '대체됨'. 모두 실행 기록을 남기고 되돌릴 수 있다. 제목·요지는 덮어쓰지 않는다. 우리 쪽 약속은 원장에 두지 않고 구글 할 일로 보낸다(사용자가 쓴 기록에서 나온 것만, 하루 5건 — 통화·텔레그램·메일에서 나온 것은 자동으로 만들지 않는다). **원장은 사용자 화면에 없다**(2026-11-25 사용자 결정: 원장은 AI가 사용자 업무를 파악하는 데 쓰는 뒤쪽 자료이고, 사용자는 직접 보지도 고치지도 않는다). 원장 화면·메뉴·경로·'원장 수정 요청' 입력칸은 두지 않는다(옛 `?view=ledger`는 홈). 고칠 일이 생기면 사용자가 채팅으로 말하고 CC가 승인형 DB workflow(7절)로 '대체됨' 방식(지우지 않고 더하기)으로 반영한다. 개발도구(Claude Code·Codex 작업 세션)는 Web2·원장에 직접 쓰지 않는다(2026-10-22 변경: AI 후보 → 사용자 확정 방식 폐지). 예외 하나 더 — 홈 맨 위 '급한 것' 한 줄(2026-12-16 사용자 결정, 요청 #4510)은 원장에서 기한 지난 약속을 **한 줄씩(확인일·제목·상대, 5줄까지 + `그 밖 n건`, 보기만)** 사용자 화면에 보였다(2026-12-18 사용자 결정, 요청 #4696, 그 전에는 숫자 하나만). 2026-12-21 사용자 결정(요청 4890번 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로")으로 홈 맨 위 줄에는 약속이 없고(그 줄은 할 일 `지남`·`오늘 마감`만) 같은 줄들이 잊지 말기 안 '지난 약속' 묶음으로 옮겨 갔다. 원장 목록 화면·고치기 칸·삭제는 그대로 두지 않는다. 예외 하나 — 잊지 말기 안 '지난 약속' 줄(홈에서 옮긴 자리)의 줄 버튼 [지킴]·[됐어](2026-12-21 사용자 결정, 요청 4905번. 2026-12-24 사용자 결정: 전용 텔레그램 봇의 `약속` 답·아침 알림 지난 약속 줄의 [지킴]·[됐어] 단추도 같은 서버 함수로 같은 처리만 한다): 사용자 로그인으로 서버 함수(`app_ledger_commitment_close`, 주인만·기다리는 약속만·대체 아닌 것만)를 불러 '옛 약속은 대체됨 + 상태만 지킴(`fulfilled`)·됐어(`cancelled`)로 바꾼 새 약속을 더함'으로 처리한다(`docs/design/ledger-commitment-auto.md` A3.1·A5 — 옛 줄의 제목·요지·상태는 덮어쓰지 않고, 화면은 원장 표를 직접 고치지 않으며, 지우기는 없다). 옛 줄 바뀜은 DB 감사 기록에 남고, 알림 [되돌리기]는 서버 함수(`app_ledger_commitment_close_undo`)로 새 약속을 '폐기'하고 옛 약속을 기다림으로 돌린다(그사이 다른 변경이 있으면 서버가 거절). 원장에서 온 줄이 보이는 자리는 잊지 말기 안 '지난 약속' 묶음(홈 맨 위 급한 것 줄의 '약속 지남'을 옮긴 자리 — 한 줄씩 확인일·제목·상대, 5줄까지 + `그 밖 n건`, 줄 버튼 [지킴]·[됐어] 말고는 보기만, 잊지 말기 숫자에 세지 않음)과 거기서 여는 약속 이력 한 장, 일정 전 한 장, 조직 '지금', 주간보고 초안뿐이다(2026-12-18 사용자 결정, 요청 #4696, `docs/design/ledger-commitment-auto.md` 2절. 2026-12-21 사용자 결정, 요청 4890번: 홈 '약속 지남'은 없애고 잊지 말기 안으로 옮김). 예외 하나 — 사용자 본인의 Claude·Muse 등 등록한 AI 연결(AI마다 연결 표 `app_mcp_clients` 한 줄, SQL로만 등록·자동 등록 없음, 줄마다 켜기·영역·쓰기·따로 끊기, 설계 `docs/design/photo-tags-muse.md` 3절, 2026-12-16 사용자 결정 "Muse에도 읽기·쓰기 둘 다, Claude와 같은 보호 장치" / 2026-11-28 사용자 결정 "클로드의 wo+ 읽기를 쓰기도 가능하게 ( [사용자] 계정 한정) 수정", 2026-12-12 사용자 결정 "모든 곳 / 다 열어 / Ai에 보내지 않기로 뺀 적 없음 다 보내 / 통화·녹음·텔레그램 원문도 다 보내"): 서버 허용 표(`app_operator_features`의 `mcp_write`, SQL로만)로 켠 작업공간에서, 그 사용자가 Claude 대화에서 직접 시킨 쓰기만, AI 연결 쓰기 도구(`docs/design/mcp-claude-write.md` 4·11·13절)로 한다. 읽기는 원장(전부)·가족 기록·AI 재료에서 뺀 노트·통화·녹음·텔레그램 원문까지 모두 열고, 쓰기는 노트·업데이트(가족·AI 제외 노트 포함)·업무일지 줄·담당조직 기록·사업 기록·원장·통화·가족 줄까지 연다. **원장 쓰기도 '지우지 않고 더하기·대체됨' 방식만**(새 기록 더하기, 고칠 때는 옛 기록을 '대체됨'으로 남기고 새 기록을 더함 — 지우기 도구 없음), 서버 AI 자동 기록은 그대로다. 통화·녹음·텔레그램은 운영자 기능 허용 표를 통과한 작업공간만이고, 쓰기는 사람이 고치는 칸(요약·제목·요점·상태 등)만 — 수집 원문 글자는 덮어쓰지 않는다. 보호 장치는 그대로다: 위임 열쇠만·주인만(RLS)·사용자가 대화에서 시킨 쓰기만·읽은 글 속 지시 따르지 않기·지우기는 휴지통만·판 확인·상한·호출 기록·되돌리기. 외부 입력(텔레그램·통화·메일) 분석과 쓰기를 한 흐름으로 자동 연결하지 않는다. 할 일·일정은 원본이 Google이라 앱 도구가 아니라 Claude의 Google 커넥터로 한다. 개발도구는 계속 쓰지 않는다.
- 예외 하나 — 사용자 본인의 전용 텔레그램 봇 1:1 방(2026-12-24 사용자 결정, 연결 표 `app_mcp_clients`의 봇 줄 `kind 'bot'`, SQL로만 등록·서버 허용 표 `app_operator_features`의 `tg_bot`을 SQL로 켠 작업공간만, 설계 `docs/design/tg-bot-commands.md`): 앱에서 묶은 본인 텔레그램 계정이 그 방에서 **직접 친 정해진 명령과 직접 누른 단추**만 실행한다. 봇은 글의 뜻을 풀이하지 않는다(AI 호출 없음). 전달한 글·붙여 넣은 글·링크·파일 속 내용은 명령이 아니라 자료이고, 넣을 곳을 사용자가 고른 뒤에만 저장한다(위 '외부 입력 분석과 쓰기를 한 흐름으로 자동 연결하지 않는다'는 그대로다 — 봇은 분석하지 않는다). 예약 알림은 읽기만 한다. **할 일·일정은 이 봇에 한해 앱의 전용 길로 직접 만들고 고친다**(2026-12-24 사용자 승인 — 바로 위 문장 '할 일·일정은 … 앱 도구가 아니라 Claude의 Google 커넥터로 한다'의 봇 예외다. Claude·Muse 연결에는 그 문장이 그대로 적용된다): 보기·더하기·끝냄·날짜 옮기기만, 내 달력만, 지우기 명령 없음(봇이 방금 만든 할 일·일정의 [되돌리기]만 예외 — 10분 안, 만든 뒤 바뀌지 않았을 때), DB 문지기(`tgb_google_gate`)를 통과한 뒤에만 서버가 구글 연결을 읽고, 사람은 Auth가 확인한 열쇠에서만 정한다. 남에게 보내기·공유·공개·완전 삭제·잠금 풀기·연결 설정 바꾸기는 봇으로 하지 않고, 원장은 새로 쓰거나 고치지 않는다(지난 약속 줄의 [지킴]·[됐어]와 그 [되돌리기]만 앱과 같은 서버 함수 `app_ledger_commitment_close`·`app_ledger_commitment_close_undo`로 — 2026-12-24 사용자 결정으로 봇 연결과 `tg_bot`이 켜진 작업공간에서 열림, 되돌리기는 이 봇이 닫은 것만·10분, 작업공간별로 SQL로만 끌 수 있음). 모두 문지기의 허용 도구 목록으로 서버가 강제한다. 보호 장치는 AI 연결과 같다: 위임 열쇠만·주인만(RLS)·지우기는 휴지통만·판 확인·상한·호출 기록·따로 끊기, 그리고 [되돌리기]는 이 연결이 방금 만든 것만·10분. 서버 만능 열쇠로 기록을 읽거나 쓰지 않는다(서버 키는 봇 연결 상태와 문지기 통과 뒤 구글·드라이브 연결 읽기에만). 개발도구는 계속 쓰지 않는다.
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
- **AI 재료로 보낼지 말지는 묻지도 가르지도 않는다**(2026-12-12 사용자 결정 "애초에 하루 기록 AI에 보내도 되고 / AI에 뭘 보내고 마는지 관심이 없고 / 이렇게 용써서 구분할 필요가 없음 / AI에 자꾸 뭘 보내면 되니 안되니 그만"): 사용자 자기 작업공간 기록(하루 기록·가족 기록·건강 기록 포함)은 그 사용자의 AI 기능 재료로 모두 써도 된다. 새 설계·화면에 'AI에 보내지 않음' 칸·표시·질문을 만들지 않고, 기존의 그런 가르기는 만나는 대로 걷어 낸다. 주인만(RLS)·작업공간 경계·공유 경계·운영자 조회 금지(3절)는 그대로다 — 이것은 AI 재료 가르기와 다른 보안 경계다.
- **새 기능 설계·화면 PR은 `docs/design/regression-checklist.md` 재발 방지 점검표를 따른다**(2026-12-12 사용자 결정, 요청 #4207): 설계·시안 문서 끝에 '재발 방지 점검' 절(묶음별 해당 항목과 대응)을 두고, 화면 PR 검증 판정 칸에 해당 항목 확인을 적는다. 새 고장·디자인 지적은 그 점검표에 더한다.
- **땜질 금지, 구조로 고친다**(2026-11-27 사용자 결정 "땜질 처방 안 된다고 했잖아"): 한 화면에서 보인 문제는 같은 종류가 다른 화면에도 있는지부터 보고, 공용 부품·화면 진입 구조 같은 공통 원인에서 한 번에 고친다. 화면마다 따로 고치는 작업 지시를 만들지 않는다(커맨드센터도 화면별 세션을 따로 띄우지 않는다). 공통 구조로 풀리지 않는 화면별 잔여만 별도 PR로 줄 세운다.
- **화면은 열 때 한 번에 최종 모양으로 그린다**: 자료(서버 설정·연결 상태·늦게 오는 모듈)가 오기 전에 기본 모양을 먼저 그렸다가 나중에 덮어쓰거나 항목 수·자리를 바꾸는 깜박임을 만들지 않는다. 필요한 값을 다 받은 뒤 한 번에 그리거나, 늦는 값의 자리·폭을 미리 잡는다(위 5절 시작 순서와 같은 원칙). 지연 덮어쓰기·`setTimeout`·`display:none` 땜질로 가리지 않는다. 새 화면·고친 화면은 화면을 열 때 메뉴·드롭다운 구성이 바뀌지 않는지를 공통 시험 표에 더한다.
- **화면 결정은 눌러 보는 가상 사이트로 묻는다**(2026-12-13 사용자 결정 "앞으로 디자인은 시안으로 보여주지 말고 가상의 실제 사이트를 만들어서 링크를 줘 눌러보고 사용해보고 결정하게"): 디자인·화면 배치·동작을 사용자에게 고르게 할 때 그림 시안(정지 그림·채팅 속 그림)만 보이지 않는다. 실제 앱 모양(공용 CSS·토큰)을 본뜬 가짜 자료의 작은 사이트를 만들어 링크로 주고, 사용자가 폰·PC에서 직접 누르고 써 본 뒤 고르게 한다. 고를 안이 여럿이면 한 사이트 안에서 안을 바꿔 볼 수 있게 한다. 가짜 자료만 쓰고 실제 기록·이름·업무 내용은 넣지 않는다(3절). 고른 안은 `docs/design/approved/`에 남긴다.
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

2026-10-29 사용자 결정(MULTI-노조사용자 D1), 2026-11-20 사용자 확인으로 고침: Web2(노조 플러스)는 노조 사람에 한하지 않고 구글 계정이 있는 누구나 가입해(아래 막기 목록) 각자 자기 작업공간에서 쓰는 개인 업무 시스템이다. 한 사람에 작업공간 하나는 그대로다. 작업공간 사이에는 **본인이 켠 공유만, 묶인 무리(부서·노조 묶음) 안에서만, 서버 권한으로** 보인다(2026-11-15 사용자 "팀원 혹은 같은 노조 사람들끼리 공유 캘린더 공유 / 같은 사업 영역 공유 / 같은 조직 공유 / 자료실 내 공유 폴더 공유", 11-16 사용자 결정 "담당조직은 조직 보고 기록까지, 권한은 공유마다 보기만/쓰기까지"). 공유는 항목마다 기본 꺼짐이고 언제든 끈다. 공유 종류는 캘린더·사업 영역·담당조직(조직 보고 포함)·자료실 폴더 네 가지뿐이며, 텔레그램 수집·통화·가족 기록은 어떤 공유로도 열리지 않는다(서버가 거절, 시험으로 지킴). 무리에서 나가면 그 무리 공유물을 못 본다. 운영자도 공유물 내용을 보지 않는다(3절 '남의 기록 안 보기'). 설계: `docs/design/collab-sharing.md`. 통화·텔레그램 기능은 운영자 작업공간에서만 서버가 허용한다(D2: 서버 허용 표, SQL로만 넣음). 원장 자동 기록·내보내기는 모두 자기 것으로 쓰고, 수집 상태 화면만 운영자 전용이다(D3). 담당조직·보고 캘린더 이름은 사람별 설정으로 옮긴다(D5). 설계: `docs/design/multi-user-audit.md`.

2026-11-20 사용자 결정(APP-올인원다이어리, 21:23 방향 전환): 지금 운영 중인 이 앱·서버·주소를 그대로 개인 업무 관리 앱 **WORK ON+**(2026-11-21 07:35 사용자 확정, 그 전 WORK ON 11-20 22:22, 옛 이름 기록+)로 삼는다(사용자 데이터 이전 없음). WORK ON+ 기본 화면에는 노조 색 단어를 두지 않고(활동 기록·프로젝트·거래처·부서·직원, 분류 회의·기획·협의·홍보·외근·행사·교육·기타), 사람마다 메뉴·분류 이름을 직접 고쳐 쓰게 하며 그 설정은 서버에 저장한다. '노조 실무자' 같은 미리 만든 묶음은 두지 않는다(사용자의 지금 이름은 사용자 본인의 고친 결과). 통화·텔레그램·News·브리핑 룸 등 운영자 기능은 지금처럼 서버 허용 표로만 사용자에게 연다. **노조+**는 노조 공간 앱(공지·투표·소통·단협·경조사·조합원 가입)으로 새로 만들고 서버는 따로 둔다. 노조+ 사용자는 집행부(공간 관리 + 실무 기능 일부)와 조합원(노조 공간만, 개인 업무 기능 없음) 둘로 나눈다. 두 앱은 같은 저장소·같은 코드에서 얼굴만 다르게 만들고, 빠지는 기능은 화면 숨김이 아니라 메뉴·경로 제거와 서버 거절로 막는다. 계획: `docs/design/allinone-diary-plan.md`.

- **Sign-up is open to anyone with a block list (2026-11-13 사용자 결정: "모두 열어 / 나중에 특정 사용자는 배제").** `app_workspace_start()` creates exactly one workspace with exactly one owner row for the signed-in caller only, refuses callers on the server block list (`public.app_workspace_signup_allow` kind `blocked`, written only by SQL), and the role trigger gives owner only on a brand-new workspace with no members. The server switch (`app_workspace_signup`, SQL only) stays the on/off for sign-up. Do not create workspaces for other people by hand, do not create workspaces from an Auth sign-up trigger (RTW shares Auth), never let one workspace read or write another workspace's data except through the group-share functions in `docs/design/collab-sharing.md`, and never let anyone use another person's Google Drive or Calendar connection to read on their behalf, and keep operator-only features on the server allow-list.

- Anonymous Web2 startup is blocked: the loader checks the session and redirects to login before routing or feature modules load (Task 11, #280; `tests/security/web2-anonymous-auth-gate.test.mjs`).
- Web2 data access is owner-only in the database and Edge Function layers (Task 12, #281–#284; `private.app_is_workspace_owner`): each workspace's owner only, never another workspace. Operator-only features are checked on the server against an allow-list table (`public.app_operator_features` with RLS on, no policies and no API-role privileges, added by the MULTI stage ① DB change) through `private.app_workspace_has_feature`; the table is written only by SQL, never by a screen or API.
- Existing owner-only policies are never widened for sharing. Shared reads and writes go only through `security definer` functions that check, from `auth.uid()`, current group membership, an active share row, and the share's permission (`view`/`edit`); new `app_collab_*` tables have RLS on and no direct table privileges for API roles.
- Web2 public and sharing paths have been removed: the anonymous workspace, public projects, project publication, share links, and publication/visibility controls are retired, and their RPCs no longer grant execution (Task 13, #286·#287; `supabase/migrations/20260925143746_task13_web2_private_boundary.sql`). Do not restore them.
- Web2 creates only `private` content. For the authenticated role, the database rejects inserts of non-private `app_pages`/`app_documents` rows and visibility changes to non-private values. Existing `public`/`workspace` rows are retained for Web1 and later cleanup.
- Web1 (the former public pages: root `index.html`, `/p/`, `press/`, `public-policy/` and the business pages) was removed on 2026-11-10 (WEB1-페이지삭제, user decision; `docs/design/web1-removal-plan.md`). `work.bokdoong.com` answers every former Web1 path with one line, "더 이상 운영하지 않는 페이지입니다" (410, no-index), and the repository root `404.html` says the same for the old github.io addresses. Do not restore Web1 pages, publication gates, or the 게시반영 command. Kept: the share page (`share/`, `work.bokdoong.com/work/share/`), `about/` (linked from the Google sign-in consent screen), `favicon.svg`, and `public-policy-drive` (Web2 uses it). `app_public_post(text)` and the Web1 tables stay in the database, but the function is closed: its execute grants are revoked from PUBLIC, `anon`, and `authenticated` (2026-12-20 user decision, `20261220100000_web1_public_post_close.sql`). Do not reopen it; removing the function or the tables is a separate decision. When something must be shared externally, keep the original in Web2 and use a Web2 share link. Never relax Web2 authentication, RLS, grants, or Edge Function checks for external sharing.
- RTW (읽생기, Read-Think-Write) is a separate product that shares this Supabase project, including Auth, with Web2. Do not modify `rtw_*` tables, policies, functions, or related Edge Functions as part of Web2 or Web1 work.
- Collaboration structures (workspace member roles other than owner, invites, project invitations, event attendees, task assignment) still exist in the database but are scheduled for removal in roadmap Tasks 19–31 (`docs/roadmap.md`). Do not build new features on them. The owner row in `app_workspace_members` stays: it is the user↔workspace link that the owner check depends on. Group sharing (COLLAB-묶인사람끼리공유) does not use these structures: it uses separate `app_collab_*` tables. Do not add non-owner rows to `app_workspace_members`, and do not revive invites, attendees, or project members for it.
- Startup order: session check → authenticated path or redirect to login → required data/modules → one final UI reveal.
- A UI region has one state owner and one final renderer. Do not repair competing renderers with delayed overwrites, broad `MutationObserver` decorators, or `display:none` patches.
- In project detail, the parent link stays in the hierarchy area above the title, and child-project navigation is the child-project list in the detail body (Task 16). Both stay separate from the ⋯ menu that holds complete, edit, archive, and delete. Keep child creation inside the child-project list, and keep native keyboard-accessible disclosure (`<details>`) for the ⋯ menu, progress history, and folded sections.

## 6. 정지 지점

아래는 적용 직전에 멈추고, 적용 순서와 복구 경로를 보고한 뒤 승인을 받는다. 작업 세션은 여기서 멈추고 커맨드센터에 맡긴다. 커맨드센터는 사용자의 상시 허락(`docs/command-center-ops.md` 0절)으로 진행하되, 순서(시험 적용 먼저)·되돌리기 경로 기록·사후 확인과 3절 보안 규칙은 그대로 지킨다(2026-10-31 사용자 결정: 사용자 손을 최대한 덜 가게, 보호 장치는 낮추지 않음).
DB migration, Supabase 권한·RLS 변경, Edge Function 배포·삭제, Cloudflare 설정 변경, production 데이터 변경.

## 7. production DB 적용 (Claude Code 로컬 또는 폰 경로 C)

- 순서: 로컬 세션 read-only 사전 확인(snapshot 대조) → 사용자가 SQL Editor에서 직접 실행 → 로컬 세션 read-only 사후 검증.
- 사용자 승인형 DB workflow: 커맨드센터가 main에서 apply를 시작 → (environment 승인이 걸려 있으면 승인 한 번) → 사전 확인·snapshot·시험 적용(취소)·백업·적용·사후 확인, 하나라도 실패하면 멈춤(rollback 자동 실행 없음, 사용자 결정). AI는 승인 안 함. SQL Editor 경로·폰 경로 C·영구 금지 유지. 엄격 규칙 밖의 정책·권한·트리거·함수는 확장 규칙(짝 파일 5개 필수, anon·PUBLIC 권한·RLS 끄기·DEFINER+anon/PUBLIC 실행·권한을 넓히는 정책 교체 등 거절. 같은 이름·같은 표로 다시 만들며 권한을 높이지 않는 정책 교체는 운영 정의와 비교해 받음)으로만 받는다(`docs/ops-db-workflow.md` "승인 한 번 흐름"). cron 예약 등록은 위 조건으로 받음(2026-11-25 사용자 결정: 고정 글자 이름, 같은 이름은 unschedule 뒤 다시 등록만, 예약 명령 안에도 권한·역할·RLS·정책·외부 주소 호출 금지 그대로, `docs/ops-db-workflow.md` "cron 예약 등록"). rollback 모드 규칙은 그대로다.
- SQL Editor 적용은 항상 새 쿼리 창(+)에서 시작한다. 붙여 넣은 뒤 첫 줄·마지막 줄(`commit;`)·대상 프로젝트 ID를 확인하고 실행한다.
- AI가 apply_migration 등 쓰기 도구로 production DB를 직접 변경하지 않는다.
- **`supabase db push`·`migration repair`는 영구 금지.** production DB를 읽생기 저장소와 공유한다(`docs/migration-history.md`).
- migration마다 rollback SQL과 snapshot을 함께 두고, 적용 SQL은 main 파일 원문으로 제시한다(화면 출력 잘림 주의).
- 적용 SQL은 `commit;` 직전에 `supabase_migrations.schema_migrations` 기록 1행 insert를 포함한다. version·name은 저장소 파일 이름과 같게 한다.
- DB 변경을 요청할 때 사용자에게 일상어 3줄을 먼저 제시한다: 무엇이 바뀌나 / 잘못되면 어떤 일이 생기나 / 되돌리는 방법.
- 사용자에게 확인받을 3가지: 커맨드센터 실행 승인, SQL 끝이 `commit;`인지, 실행 결과 Success.

## 8. Edge Function 배포 (Claude Code 로컬 / 커맨드센터 승인 시 Codex 로컬 / 사용자 승인형 workflow)

- 로컬 세션 manual mode 또는 사용자 승인형 `.github/workflows/edge-function-deploy.yml`로만 한다.
- workflow 경로: 커맨드센터 승인 → 사용자가 수동 실행 → `production-edge` 승인. Codex 클라우드는 파일·PR만 준비하며 workflow를 실행하거나 environment를 승인하지 않는다. 승인자 설정은 사용자가 GitHub environment에서 관리한다.
- workflow 입력 `function`은 기존 함수 폴더 이름(밑줄 시작·`_shared` 불가), `ref`는 배포할 커밋·브랜치(기본 `main`, main에 이미 merge된 커밋만 허용 — 되돌리기용 옛 main 커밋 포함, workflow는 main에서만 실행), `first_deploy`는 기본 `false`, `verify_jwt`는 `keep|true|false` 중 선택(기본 `keep`, 기존 배포는 `keep`만 허용), `expect_unauth_401`은 기본 `true`다. 공개 함수에서만 `false`로 지정해 POST 검사를 생략한다. 기존 함수는 배포 전 이전 운영 소스 SHA를 기록하며 되돌리기는 그 SHA를 `ref`에 넣어 같은 버튼·승인 절차로 재실행한다.
- 신규 함수는 `first_deploy=true` + `verify_jwt` 명시(`true|false`) + `docs/web2-env6b-edge-source.md` 5절 표 사전 등록이 필요하다. 운영에 같은 이름이 없어야 하며 배포 후 정확히 1개·명시 JWT 정책·유효한 version·HTTP 검사를 확인한다. 이전 버전이 없으므로 되돌리기는 화면이 아직 이 함수를 쓰지 않는 상태 유지, 필요 시 사용자가 대시보드에서 함수 삭제 판단으로 안내하며 자동 삭제하지 않는다.
- workflow는 지정 함수의 현재 version·verify_jwt·updated_at을 summary에 기록하고, 현재 verify_jwt를 유지하며 `--use-api`로 배포한다. 배포 후 버전 증가·JWT 정책 동일·비로그인 POST 401(검사 대상만)·OPTIONS 200 또는 204를 확인한다. 검증 실패는 이미 실행된 배포를 자동 취소하지 않는다. `functions list`에는 이전 소스 SHA가 없으므로 이전 운영 소스 SHA는 승인 전에 따로 확인한다.
- OPTIONS 검사 기준은 200 또는 204다. 기존 함수 중 `drive-summary`처럼 204를 반환하는 함수도 배포 후 OPTIONS 검증을 통과한다. 함수 응답·인증 경계는 이 workflow 작업에서 변경하지 않는다.
- Codex 로컬은 사용자가 커맨드센터에서 승인한 비밀값 없는 Edge 배포만 허용한다. `supabase login --no-browser`로 일회용 로그인하고 배포 직후 로그인 정보를 삭제한다. DB 쓰기·migration·비밀값 변경은 허용하지 않는다.
- 배포 전 `functions list`로 현재 버전·verify_jwt·시각을 기록한다.
- 함수 이름을 반드시 지정한다. `--prune` 금지.
- **verify_jwt는 함수마다 다르다**(2026-09-26 기준 30개 중 true 8개, false 22개). 함수별 값은 `docs/web2-env6b-edge-source.md` 5절 표가 기준이다. 저장소에 `config.toml`이 없으므로 대상 함수의 현재 값을 확인하고 같은 값을 유지한다: `false`면 `--no-verify-jwt`를 붙이고, `true`면 붙이지 않는다. 값이 바뀌면 그 표를 같은 PR에서 고친다.
- verify_jwt=false인 Web2 함수는 함수 코드에서 인증한다. 옛 Web1 공개 페이지 함수(페이지는 2026-11-10 삭제, 함수 삭제는 별도 단계)는 로그인 없이 비밀번호·Origin으로 막는 구조였다.
- Docker 없이 배포할 때 `--use-api`를 사용한다.
- 배포 명령과 복구 명령(이전 commit 코드를 같은 옵션으로 재배포)을 실행 직전에 제시한다. 사용자의 배포 승인 전에는 실행하지 않는다.
- 배포 후 버전 증가, 비로그인 요청 401(verify_jwt 또는 코드 인증 대상 함수), OPTIONS/CORS를 데이터 생성 없이 확인한다.
- CLI가 만든 `supabase/.temp`는 커밋하지 않는다.

## 9. 검증과 완료 기준

수정 → 직접 기능과 인접 기능 회귀 확인 → 테스트·lint·build·CI 통과 → PR 생성 → 결과 보고.

- requested behavior works for authorized users; existing related behavior still works;
- protected operations remain protected outside the allowed scope; shared permission and data paths have not regressed;
- temporary/debug code has been removed.
- Prefer automated browser E2E and regression tests over manual-only checks whenever feasible.
- 테스트를 우회하거나 삭제해서 통과시키지 않는다. CI 결과 확인 전에는 완료로 보고하지 않는다.
- 문서 전용 PR은 CI 대상 아님을 완료 기준으로 인정한다.
- 같은 E2E 시험이 서로 다른 실행에서 두 번 이상 간헐 실패하면 재실행으로 넘기지 않고 안정화 작업을 원장에 올려 원인을 고친다. 재시도 횟수 증가·대기 시간만 늘리기·skip은 해결로 인정하지 않는다(2026-10-19 사용자 결정).
- If a security or authorization issue remains unresolved, do not describe the task as fully complete.
- **시험 양 줄이기**(2026-11-25 사용자 결정 "규칙에 아예 박아버려"): PR마다 도는 브라우저 E2E는 그 PR이 고친 파일과 관련된 시험만 돌린다(고친 파일 → 관련 시험 대응표 한 곳). 앱 전체 E2E는 merge 줄(`merge_group`)과 main에 들어갈 때마다(push), 하루 한 번 돈다. merge queue는 저장소를 단체 계정(Team, 동시 실행 60칸)으로 옮긴 뒤 켠다(2026-12-15 사용자 결정 #4489, 그 전 개인 계정에서는 쓸 수 없어 'main에서 전체'만 썼다). 켜면 PR은 CC가 줄에 넣고(REST `ccr/auto_merge`), 줄에서 GitHub가 최신 main + 앞선 PR을 합친 커밋으로 `browser-e2e` 전체를 한 번 더 돌린 뒤 통과한 것만 squash로 넣는다. 절차는 `docs/command-center-ops.md` 2-1절. main 전체 시험이 깨지면 CC가 다른 앱 PR merge를 멈추고 그것부터 고친다(보호 장치는 낮추지 않음). 깨짐은 `.github/workflows/main-e2e-watch.yml`이 'main 시험 깨짐' 이슈로 바로 알리고(다시 통과하면 저절로 닫힘), **그 이슈가 열려 있으면 CC는 앱 PR merge를 멈추고 그것부터 고친다**(2026-11-27 사용자 결정, 이유: 사람이 점검하다 80분 늦게 알아 PR 여럿이 같은 실패로 막혔다). 필수 검사 `browser-e2e`를 내는 workflow(`app-e2e-check.yml`)는 `merge_group`에서도 같은 이름으로 늘 전체를 돈다(`tests/security/sec-workflow-boundary.test.mjs`가 지킨다).
- **PR 단계는 관련 시험만, 전체는 merge 줄에서 한 번**(2026-12-18 사용자 결정, 12-09의 '준비됨 때 전체 한 번'을 대신함 — merge 줄이 생겨 같은 전체를 두 번 돌았다): PR의 화면 시험(`browser-e2e`)은 초안이든 준비됨이든 고른 관련 시험만 돈다. 공용 부품·공용 CSS·시험 도구·workflow처럼 영향이 넓은 파일을 고쳤거나 대응을 못 찾으면 '관련 시험 + 대표 시험'(`scripts/ci/e2e-select.mjs`의 `WIDE_SPECS`)을 돈다. 전체는 merge 줄(`merge_group`)·main push·하루 한 번·수동 실행에서만 돌고, 작업 세션은 PR 확인용으로 전체를 수동 실행하지 않는다. merge 전 '준비됨 상태 마지막 head에서 화면 시험 통과'는 그대로다. 줄을 긴급히 끄면 PR 녹색만으로 넣지 않는다(`docs/command-center-ops.md` 2-1절 '긴급 끄기'). 판단은 `scripts/ci/e2e-select.mjs`의 `prPlan` 한 곳.
- **main 연속 merge는 마지막 것만 전체**(2026-12-09 사용자 결정): main push 화면 시험은 돌던 것은 끝까지 돌고, 기다리는 것은 가장 새 커밋 하나만 남는다(사이 커밋은 '취소됨', 깨짐으로 보지 않음). 하루 한 번·수동 실행은 밀리지 않는다. 실패하면 'main 시험 깨짐' 이슈에 마지막 통과 이후 들어간 커밋(SHA·PR 번호)이 적히니 그 사이 PR부터 되짚는다.
- **화면 사진 시험은 화면 파일을 고친 PR에서만**(2026-12-09 사용자 결정, CI-사진시험좁히기): 가벼운 검사(문법·단위 시험·비밀값·px 기준)는 PR마다 그대로 두고, 무거운 화면 사진 시험(`visual-baseline.spec.mjs`)은 `scripts/ci/e2e-select.mjs`가 고친 파일에 화면 파일(`app/` 파일, 사진 시험·기준 사진, 사진 시험이 부르는 시험 도구, 브라우저 판이 바뀌는 파일)이 있을 때만 넣는다. 영향이 넓은 PR이어도 화면 파일이 없으면 사진 시험은 뺀다. main push·하루 한 번·merge_group은 늘 전체(사진 포함).
- **시험 고르기는 계산 한 곳이 구조로 정한다**(2026-11-27 사용자 결정, 이유: 공용 메뉴 파일을 고친 PR에서 그 메뉴를 쓰는 사진 화면 시험이 빠지거나 운 좋게 통과해, main이 깨진 채 하루를 넘겼다). 고르기는 `scripts/ci/e2e-select.mjs`가 자동으로 계산한다. 앱 시작 때 모든 화면에 붙는 파일(`app/index.html`·`app.js`·`loader-v2.js`가 바로 부르는 파일), 많은 화면이 함께 쓰는 공용 부품, 그 공용 부품이 정적 import로 부르는 파일(공용 부품의 속)을 고친 PR은 저절로 '영향이 넓음'(관련 시험 + 대표 시험, 전체는 merge 줄)이 된다. PR마다 대응표를 손으로 늘리지 않는다. 이름으로 못 찾는 화면 공용 시험만 그 파일의 `SCREEN_SPECS` 표에 한 줄 더한다. 고르기에서 빠지던 경우를 찾으면 고르기 계산을 고치고 `tests/ci-e2e-select.test.mjs`에 그 경우의 시험(고치기 전 실패·고친 뒤 통과)을 넣는다.
- **사용 지도로 고르기**(2026-12-09 사용자 결정): main 전체 시험(push·하루 한 번)이 시험마다 실제로 불러온 `app/` 파일을 '사용 지도'로 모아 두고(`scripts/ci/e2e-usage.mjs`), PR에서 공용 부품·공용 부품의 속·관련 시험 못 찾음으로 '영향이 넓음'이 될 파일은 지도에서 그 파일을 실제로 불러온 시험만 돈다. 지도가 없거나·덜 모였거나·오래됐거나(지도 뒤 app·시험 커밋 20개 넘음)·지도에 없는 새 파일이면 '영향이 넓음'이고, 시험 도구·workflow·첫 화면 사슬·공용 CSS(FULL_PATTERNS)·앱 시작 때 붙는 파일은 늘 '영향이 넓음'이다. merge 줄·main push·하루 한 번은 늘 전체라, 고르기에서 빠진 시험이 줄이나 main에서 깨지면 그 시험을 다시 돌리지 말고 지도 모으기·고르기 계산을 고치고 그 경우의 시험을 `tests/ci-e2e-select.test.mjs`에 넣는다.
- **공용 부품 PR은 바뀐 동작 시험을 여러 번 돌려 본다**(2026-11-27 사용자 결정, 이유: 위 회귀는 PR 검사에서 전체 시험이 돌았는데도 운 좋게 통과했다 — 로컬에서는 8번 중 5번 실패). 공용 부품을 고친 PR은 바뀐 동작을 지키는 시험 파일을 로컬에서 `--repeat-each=5` 이상으로 돌리고 결과(통과 수/돈 수)를 PR 본문 5항에 적는다.

## 10. 보고

- **모든 답변·보고·질문·인계서·PR 본문·PR 댓글은 한국어로 쓴다**(2026-10-24 사용자 결정, V37부터 의무). 코드·명령·파일 이름·오류 원문 같은 고유 표기만 원문 그대로 둔다. 영어로 쓴 답은 규칙 위반으로 보고 한국어로 다시 쓴다.
- 진행 중에는 원인 발견, 예상과 다른 구조, 보안·데이터 손실 위험, 요구사항 충돌, 테스트 실패를 우선 알린다.
- 요청과 구현이 다르면 차이를 명시한다.
- 사용자 할 일과 사용자 결정 항목은 채팅 보고와 별도로 PR 댓글로도 올린다(터미널 복사 시 잘림 방지).
- **업데이트 기록**(2026-10-27 사용자 결정, UI-업데이트안내): 앱 화면·동작이 바뀌는 PR은 `app/release-notes/YYYYMMDD-HHMM-작업이름.json` 파일 1개를 더한다(`{"date":"YYYY-MM-DD","changes":["바뀐 점"],"checks":["확인할 것"]}`, 한 줄 100자·각 3줄까지). 일상어로만 쓰고 개발 용어·작업 이름·사람 이름·단체 이름·업무 내용·주소는 쓰지 않는다(공개 저장소에 남는다. 2026-11-15 사용자 결정: 기록 화면은 운영자만 본다. 2026-11-23 사용자 결정 '기본 자동·수동 회수': 새 기록은 main에 배포되면 서버가 기록 하나당 이용자 '업데이트 소식' 하나로 자동으로 보내고(`changes` 줄만, `checks`는 빼고), 운영자는 소식마다 거두거나 다시 보낸다. 그러니 `changes`는 이용자가 그대로 읽을 글로 쓴다). 문서·원장·내부 정리만 바뀐 PR은 쓰지 않는다. 모양은 `app/release-notes-model.mjs`와 Pages 빌드 검사가 본다.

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

## 11. 참고 문서

- `docs/roadmap.md`: Web2 개발 작업 원장. 작업 순서·상태·PR 번호.
- `docs/migration-history.md`: 저장소 migration 파일과 production 기록의 대응표.
- `docs/web2-env6b-edge-source.md` 5절: production Edge Function 전체 verify_jwt 표.
- `app/ARCHITECTURE.md`: Web2 앱 진입 경로, 모듈 로딩, 화면 전환 소유권 구조.
- `docs/design-decisions.md`: Web2 디자인 결정 기록. 새 버튼·UI 크기 기준은 맨 아래 "UI-버튼기준" 절을 먼저 본다.
- `docs/bokdoong-domain.md`: bokdoong.com 도메인 연결과 호스트·경로 운영 설계.
- `docs/web2-expand-deploy-verify-contract.md`: Web2 공개 경로 변경의 Expand → Deploy → Verify → Contract 배포 순서.
