# bokdoong.com 도메인 운영 설계

## 확인한 현재 구조

- `work` 저장소의 GitHub Pages 설정은 `main` 브랜치의 `/`(root)에서 배포함. 현재 주소는 `https://workonplus.github.io/work/`(2026-12-15 저장소 단체 이전 뒤, 그 전 `mj880616.github.io`)이며 GitHub Pages custom domain은 비어 있음. 배포는 GitHub의 `pages build and deployment` 작업이 수행함. 저장소 안에는 별도 Pages 배포 workflow나 `CNAME` 파일이 없음.
- 루트 `index.html`(Web1 진입점)은 2026-11-10 WEB1-페이지삭제 C1-b로 지웠음. 루트에는 `404.html`(운영 종료 한 줄)만 둠. Web2 진입점은 `app/index.html`임.
- 읽생기는 별도 `mj880616/read-think-write` 저장소에서 `https://mj880616.github.io/read-think-write/`로 배포함. 코드의 `APP_BASE`도 `/read-think-write/`임.
- 아스날 아카이브는 `personal/arsenal-match-archive/`에 있고 현재 Pages 주소에서 정상 응답함.
- Web1의 일부 링크와 자산은 `/work/...` 절대경로를 사용함. Web2 CSS/JS, PWA manifest, Service Worker는 `./` 상대경로를 사용하고 Service Worker 알림 기본 주소는 `/work/app/`임. 읽생기 내부 경로와 404 복구도 `/read-think-write/`를 전제로 함. 아스날 아카이브 CSS/JS는 `./` 상대경로임.
- Supabase URL은 `https://xmlkxfjeagycwttklxjw.supabase.co`이며 Web1/Web2 및 읽생기 클라이언트에서 직접 사용함. 변경 전 Supabase Auth Site URL과 유일한 Redirect URL은 `https://mj880616.github.io/work/app/`였음. Site URL은 유지하고 Redirect URLs만 아래 범위로 추가함. Web2 비밀번호 복구와 가입 확인의 기존 고정 주소는 새 호스트에서 동적 주소로 변경함.
- `public-page-edit`와 `pc0921-board` Edge Function은 기존 github.io Origin만 허용했음. 새 Web1/Web2 Origin 두 개를 정확히 추가하고 인증·관리자·DB 권한 검사는 유지함.
- Android와 Windows 래퍼는 기존 github.io 주소를 내부 호스트와 OAuth 복귀 경로로 사용함. 이번 변경 대상에서 제외함.

## 권장 연결 방식

GitHub Pages custom domain을 설정하지 않음. 기존 github.io URL을 계속 사용하게 하고, Cloudflare Worker 한 개를 다섯 개 Custom Domain에 연결함. Worker는 허용된 Pages 정적 경로만 GitHub Pages에서 가져오며 쿠키·Authorization 헤더를 전달하지 않음. Supabase 요청은 Worker로 보내지 않음. 예외 하나: `work.bokdoong.com/work/share/?t=<링크 값>`을 미리보기 수집기(텔레그램·카카오톡 등, User-Agent로 판별)가 가져갈 때만 Worker가 `share-page-read`에 링크 값을 POST 본문으로 보내 제목·첫머리·첫 사진 여부를 받아 `og:` 카드에 넣음(2초 상한, 조회는 `x-region: ap-northeast-2`로 DB와 같은 지역에서 돌게 함 — 해외 수집기가 부르면 함수가 먼 지역에서 돌아 상한을 넘기던 문제(SHR1), 실패·무효면 공통 카드, 응답 `no-store`, 링크 값은 Pages로 넘기지 않고 기록하지 않음, Workers Logs 꺼짐 — SHARE-미리보기제목). 짧은 공유 주소(SHARE-보관함·HTML공유): `bokdoong.com/s/<이름>-<무작위 8글자>`는 사람에게 302로 `work.bokdoong.com/work/share/?s=<같은 값>`(공유 화면은 Web2 주소 밖), 미리보기 수집기에는 그 자리에서 공통 카드에 제목만 넣어 줌(`{slug, head:true}`). 모양이 틀리거나 `?`가 붙으면 404이고 아무것도 묻지 않음.

> 2026-12-29부터 지금 주소표는 [`design/domain-bokdoong.md`](design/domain-bokdoong.md) 2절이다. 아래 표는 처음 연결했을 때의 모양이다.

| 호스트 | `/` 요청 | GitHub Pages 원본 |
| --- | --- | --- |
| `bokdoong.com` | 포털 페이지를 바로 제공 | `/work/personal/portal/` |
| `work.bokdoong.com` | `/work/`로 호스트 내부 이동. `/work/app/**`는 `bokdoong.com`으로 302. 그 밖의 `/work/**` 중 남기는 경로(`/work/share/**`, `/work/favicon.svg`, `/work/about/**`, `/work/personal/**`)만 Pages에서 가져오고, 나머지(옛 Web1 경로)는 Worker가 '더 이상 운영하지 않는 페이지입니다' 한 줄(410, 검색 제외)로 답함(WEB1-페이지삭제 D1) | 남기는 경로만 `/work/**` |
| `desk.bokdoong.com` | `/work/app/`로 호스트 내부 이동 | `/work/app/**` |
| `read.bokdoong.com` | (이 Worker 소관 아님) 2026-09-28 읽생기 전용 rtw-router로 이전 | 해당 없음 |
| `arsenal.bokdoong.com` | 모든 주소를 `bokdoong.com/work/app/?view=arsenal`(Web2 아스날 메뉴)로 302. 옛 `?쿼리`는 버림, `#`은 브라우저가 유지 | 없음(넘김 전용, favicon만 C1까지 응답) |

기존 경로를 유지하므로 CSS, JS, Web2 Service Worker 범위, 읽생기 SPA 경로를 일괄 변경하지 않아도 됨. `bokdoong.com`·`desk`의 `/work/…`(Web2 밖) 링크는 `work.bokdoong.com`의 같은 경로로 이동시켜 인증 앱과 공유 페이지의 Origin을 분리함(옛 Web1 경로는 그곳에서 운영 종료 한 줄). `lab`·`archive`를 추가하려면 Worker의 호스트별 경로 매핑과 Wrangler Custom Domain을 하나씩 추가하면 됨.

Cloudflare Worker Custom Domain을 배포하면 Cloudflare가 해당 호스트의 DNS 레코드와 인증서를 관리함. 기존 같은 이름의 CNAME이 있으면 먼저 충돌 여부를 확인해야 함. Worker 무료 플랜은 하루 100,000 요청 제한이 있으므로 트래픽을 관찰해야 함.

## 배포 순서와 되돌리기

1. GitHub Pages 코드와 두 Edge Function 코드를 배포하고 기존 github.io URL을 재검사함.
2. Supabase Auth Redirect URLs에 새 도메인 경로를 추가함. Site URL은 기존 값 그대로 유지함.
3. Cloudflare 공식 로그인 후 `cloudflare/wrangler.toml`로 Worker를 배포함. Custom Domain과 자동 DNS 레코드가 생성됐는지 확인함.
4. 다섯 새 URL과 주요 기존 URL을 데스크톱·모바일에서 검증함. OAuth·복구는 실제 계정 로그인/메일 흐름까지 별도로 확인함.

Supabase Auth Site URL은 기존 github.io 주소로 유지함. 운영 Redirect URLs에는 `desk`·`work`의 `/work/app/`와 `/work/app/confirmed.html`를 경로 단위로 등록함. 읽생기 주소는 읽생기 저장소가 관리하며 이 문서의 허용 목록에서 제외함. Web2 Google 로그인은 `view`, `invite`, `project` 쿼리로 현재 화면을 전달하므로 해당 앱 루트의 쿼리 패턴만 허용함. 옛 Web1 편집 페이지용 Redirect URL 패턴(`/work/2in1/`, `/work/p/`, `/work/private-rail/`, `/work/rail-council/`, `/work/review/`, `/work/sanbyeol/`, `/work/workforce/`의 단일 구간 `*`)은 페이지 삭제(2026-11-10)로 쓰이지 않음. Supabase Auth 화면에서 지우는 일은 WEB1-페이지삭제 C1-d(운영 설정, 되돌리기 = 같은 값 다시 추가). 루트 포털과 아스날 아카이브는 인증 복귀 주소로 등록하지 않음.

문제가 생기면 Cloudflare Custom Domain 연결을 해제하거나 이전 Worker 버전으로 되돌림. GitHub Pages custom domain과 기존 URL은 수정하지 않으므로 기존 링크는 별도로 유지됨. Supabase Auth Redirect URLs에서 새 주소를 제거해도 기존 Site URL은 유지됨.

## 예정 변경 (설계만, 운영 반영 전)

- 2026-10-28 DOMAIN-주소이전: `bokdoong.com` = Web2(`/work/app/`), 포털 삭제, desk·work의 Web2 경로와 arsenal은 `bokdoong.com`으로 넘김, 공유 페이지는 `work.bokdoong.com/work/share/` 유지, 마지막에 Web1 삭제(④: 2026-11-10 D1 Worker 안내 한 줄 + C1-b 파일 삭제, 계획 [`design/web1-removal-plan.md`](design/web1-removal-plan.md)). 단계·되돌리기·사용자 화면 단계는 [`design/domain-move.md`](design/domain-move.md). 운영에 반영되면 위 표를 그 상태로 고친다.
- 2026-11-14 DOMAIN-nojoplus: 새 주소 `nojoplus.com`(서비스 이름 '노동조합+'). 1단계는 `nojoplus.com`이 `bokdoong.com`과 똑같이 Web2를 내주고(`/` → `nojoplus.com/work/app/`), `www.nojoplus.com`은 `nojoplus.com`으로 301, `about/`도 `nojoplus.com/work/about/`에서 열림. 옛 주소는 그대로 동작하고, 공유 화면은 출처 분리 때문에 `work.bokdoong.com/work/share/` 유지. 2단계(로그인·폰 앱이 옮긴 뒤) 옛 주소 → 새 주소 301. 주소 표·박아 둔 곳 표·두 단계 순서와 되돌리기는 [`design/domain-nojoplus.md`](design/domain-nojoplus.md).

- 2026-11-21 DOMAIN-workonplus: 앱 이름 WORK ON+에 맞춘 새 주소 `workonplus.com`. 1단계는 `nojoplus.com`과 똑같이 Web2를 내주고 `www`는 301, 폰 앱은 새 판부터 이 주소를 처음 연다. 그다음 `nojoplus.com`의 앱 자리는 이전 안내 한 장으로 바꾼다(짧은 주소·about은 그대로). [`design/domain-workonplus.md`](design/domain-workonplus.md).

- 2026-11-22 S68-01: `bokdoong.com`의 앱 자리도 이전 안내 한 장(맨 아래 '앱 자리 이전 안내' 절).

- 2026-12-29 BRAND-복둥닷컴 ③: 앱을 `bokdoong.com`으로, 블로그를 `blog.bokdoong.com`으로, 새 공유 링크를 `share.bokdoong.com`으로. 새 두 주소를 먼저 열고(PR ①) 그다음 옮긴다(PR ②). 주소표·운영 순서·되돌리기: [`design/domain-bokdoong.md`](design/domain-bokdoong.md).

## nojoplus.com (DOMAIN-nojoplus 1단계)

| 호스트 | 응답 |
| --- | --- |
| `nojoplus.com` | (DOMAIN-workonplus PR-B부터) `/`·`/work/app/**`는 이전 안내 한 장(200, noindex, 링크 하나 → 같은 경로·쿼리의 `workonplus.com`). 그 전에는 `bokdoong.com`과 같은 Web2. favicon, `/s/` 짧은 주소는 그대로. `/work/about/**`는 Pages에서 가져옴. 그 밖 `/work/**`는 `work.bokdoong.com`으로 302, 나머지 404 |
| `www.nojoplus.com` | 같은 경로·`?쿼리`로 `https://nojoplus.com`에 301 |

Edge 허용 출처에는 `https://nojoplus.com` 정확히 하나만 더한다(www·하위 주소·http 없음). Supabase Auth Redirect URLs에는 `nojoplus.com/work/app/` 줄을 더하고 Site URL은 1단계에서 바꾸지 않는다.

## workonplus.com (DOMAIN-workonplus 1단계)

| 호스트 | 응답 |
| --- | --- |
| `workonplus.com` | `nojoplus.com`과 같은 Web2(`/work/app/**`, favicon, `/s/` 짧은 주소, `/work/about/**`). `/`·`/work/app` → 자기 `/work/app/` 302. 그 밖 `/work/**`는 `work.bokdoong.com`으로 302, 나머지 404 |
| `www.workonplus.com` | 같은 경로·`?쿼리`로 `https://workonplus.com`에 301 |

Edge 허용 출처에는 `https://workonplus.com` 정확히 하나만 더한다. Supabase Auth Redirect URLs에 `https://workonplus.com/**` 줄을 더한다(Site URL 그대로).

## 앱 자리 이전 안내 (S68-01, 2026-11-22)

> 2026-12-29 BRAND-복둥닷컴 ③으로 바뀜: `bokdoong.com`은 다시 앱이고 안내는 `workonplus.com`에 있다. 지금 주소표는 [`design/domain-bokdoong.md`](design/domain-bokdoong.md) 2절이고, 이 절은 그 전 경과다.

사용자 결정(2026-11-21): "bokdoong.com은 안 쓰고, nojoplus는 workonplus 안내, workonplus만 씀". `bokdoong.com`의 앱 자리는 `nojoplus.com`과 같은 이전 안내 한 장이 된다(Worker `movedNotice()`, 같은 함수를 호스트만 넓혀 씀).

| `bokdoong.com` 주소 | 응답 |
| --- | --- |
| `/`, `/work/app`, `/work/app/**`(화면·파일) | 이전 안내(200, noindex, 저장 안 함, 스크립트·자동 이동 없음). 제목 '주소가 workonplus.com으로 바뀌었어요', 버튼 하나 → 같은 경로·쿼리의 `workonplus.com/work/app/…`(로그인 넘김 값 `handoff`는 링크에 싣지 않음). 노동조합+ 재출시 문장은 넣지 않음 |
| `/work/app/native-callback.html`, `origin-redirect.js`, `native-auth-bridge.js` | 그대로 Pages에서 가져옴. 옛 폰 앱(0.5.16 이하) 로그인 복귀 화면과 그 화면이 부르는 스크립트 2개 |
| `/work/app/icons/**` | 그대로. 공유 화면 미리보기 그림(`work.bokdoong.com/work/app/icons/…` → `bokdoong.com`) |
| `/work/app/onedrive-return.html`, `/work/app/oauth-consent/**` | 같은 경로·쿼리의 `workonplus.com`으로 302. 등록된 돌아올 주소(원드라이브 Azure 등록·Edge 비밀값, Claude 연결 동의 화면)가 `bokdoong.com`이어도 로그인된 새 주소에서 처리 |
| `/work/app/?…&google=(connected·error·denied)&native=android` | 같은 경로·쿼리의 `workonplus.com`으로 302. 폰 앱의 Google 캘린더·할 일 연결 복귀(Edge `public-policy-drive`가 `android` 칸이면 `bokdoong.com`으로 돌려보냄) — 새 주소의 같은 화면이 앱으로 되돌림 |
| `/s/<짧은 주소>`, favicon, 그 밖 `/work/**` → `work.bokdoong.com` 302 | 그대로 |

그대로인 호스트: `desk.bokdoong.com`·`work.bokdoong.com/work/app/**`·`arsenal.bokdoong.com`은 지금처럼 `bokdoong.com`으로 302(그다음 위 규칙), `work.bokdoong.com` 공유 화면·about·Web1 410, `read.bokdoong.com`(읽생기, 이 Worker 밖). 폰 앱 0.5.17부터는 `bokdoong.com`·desk·work의 앱 주소를 같은 경로의 `workonplus.com`으로 바꿔 연다(`ShellRules.movedToHome`, 앱 판 올리기는 다음 릴리스).

되돌리기: 이전 Worker 커밋을 다시 배포(`cloudflare-worker-deploy.yml`, `bokdoong.com`이 앱을 다시 내줌).

## CC 현황판 (CC-현황판주소, 요청 #4218)

| `work.bokdoong.com` 주소 | 응답 |
| --- | --- |
| `/cc-board` | 개발 커맨드센터 현황판. Worker가 GitHub 공개 REST로 그림(5분 캐시, 검색 제외·CSP, GET·HEAD만). Pages로 가지 않음 |
| `/cc-board/` | `/cc-board`로 301 |
| `/cc-board/history.json` | 개발 기록 자료(Pages 배포물 `cc-board/history.json`, 1시간 캐시) |

설계·#3460 본문 구조·되돌리기: [`design/cc-board-worker.md`](design/cc-board-worker.md).
