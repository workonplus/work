# 앱 주소를 bokdoong.com으로 (BRAND-복둥닷컴 ③)

2026-12-29 사용자 결정: 앱 이름은 **복둥닷컴**, 앱 주소는 `workonplus.com`에서 **`bokdoong.com`**으로 옮긴다. `bokdoong.com`에 있던 개인 블로그는 **`blog.bokdoong.com`**으로 옮긴다. 이미 나간 링크는 끊기지 않는다. 이 결정은 '블로그는 bokdoong.com 전체'([`blog.md`](blog.md))와 'bokdoong.com은 안 쓰고 workonplus만'(S68-01, [`../bokdoong-domain.md`](../bokdoong-domain.md))을 바꾼다.

운영에 반영하는 일(merge·Worker 배포·Edge 배포·대시보드)은 모두 커맨드센터가 한다. 순서는 5절.

## 0. 2027-01-01 바뀐 것: 두 주소, 두 이름 (이슈 #5561)

사용자 결정: **복둥닷컴과 `bokdoong.com`은 운영자만 쓴다. 기존 이용자는 전처럼 `workonplus.com`에서 WORK ON+ 이름으로 쓴다.** 아래 2~5절의 `workonplus.com` 안내·넘김 설명은 이 절이 바꾼다.

| 자리 | 지금 |
| --- | --- |
| `workonplus.com/`·`/work/app/**` | 누구에게나 **앱**. `bokdoong.com`과 같은 Pages 파일·캐시·CSP·보안 머리글이고, HTML과 설치 정보의 이름·아이콘·주소만 WORK ON+ 것으로 바꿔 내준다(`cloudflare/workon-face.mjs`). 바꿔 내주는 화면은 늘 새로 받는다(304 없음) |
| `workonplus.com/work/about/**` | 같은 소개·처리방침·약관을 WORK ON+ 이름과 이 주소로 |
| `workonplus.com/work/app/onedrive-return.html`·`/work/app/oauth-consent/` | `bokdoong.com`의 같은 주소로 302. 마이크로소프트와 Supabase(Site URL)가 아는 주소가 하나라서다. 원드라이브는 시작한 곳이 `workonplus.com`이면 state 꼬리 `~won`을 보고 돌아온다(`app/onedrive-return.js`). Claude 연결 동의는 운영자 기능이다 |
| `workonplus.com/favicon.ico`·`/favicon.png` | WORK ON+ 아이콘(PNG). 아이콘 줄이 없는 화면에서 브라우저가 스스로 묻는 주소 |
| `workonplus.com/s/<짧은 주소>`, 이 주소에서 만드는 공유 링크 | `share.workonplus.com` |
| `nojoplus.com` | 안내 한 장, 단추는 `workonplus.com`의 같은 화면 |
| `bokdoong.com` | 그대로. 전체 기능(`full_app`)이 없는 사람이 로그인하면 앱 대신 '이 주소는 쓰지 않아요' 한 장과 `workonplus.com` 단추(같은 화면, 로그인 값은 싣지 않음). 기능 목록을 모르면 그대로 연다 |

- **보안 경계가 아니다.** 주소와 이름은 보이는 것만 정한다. 자료 권한은 서버(RLS·기능 허용 표·함수 검사)가 그대로 본다. 허용 출처와 돌아올 주소는 이미 있던 글자 하나씩(`https://workonplus.com`)이고 더하지 않았다.
- **이름의 원본**은 `app/brand/faces.mjs`의 `NAME`(운영자)과 `WORKON_NAME`이다. 화면 자바스크립트는 호스트 이름이 글자 그대로 `workonplus.com`일 때만 WORK ON+를 쓴다(`onHost`). 서버와 Worker는 같은 글자를 한 줄씩 적고 `tests/brand-server-name.test.mjs`·`tests/workon-face.test.mjs`가 본다.
- **서버가 만드는 이름**(드라이브 폴더, 백업 문서 첫 줄, 폰 시험 알림)은 주소가 아니라 작업공간 기능으로 가른다(`brand-folders.mjs` `newFolderName`·`appNameFor`). 전체 기능이 없으면 'WORK ON+ …'. 이미 '복둥닷컴 …'이 된 그 사람의 폴더는 되돌리지 않고 같은 폴더로 계속 쓴다. 기능을 못 읽으면 이미 있는 폴더 이름을 바꾸지 않는다.
- **구글 연결**(일정·할 일·드라이브)은 시작한 주소로 돌아온다. 시작할 때 서버가 Origin을 보고 state에 `won` 칸을 적고, `public-policy-drive`가 두 고정 주소 가운데 하나를 고른다.
- **폰 앱.** 옛 앱(0.5.72까지)은 `workonplus.com`에서 시작하므로 WORK ON+로 보인다. 새 앱(0.5.73부터)은 `bokdoong.com`에서 시작하고 `workonplus.com`을 스스로 `bokdoong.com`으로 바꿔 연다. 그래서 새 앱 안에서는 안내 단추가 `www.workonplus.com`을 쓴다. 앱이 이 주소를 폰 브라우저로 보내고 Worker가 `www`를 뗀다.
- **배포 차례**: merge(Pages가 끝난 뒤 Worker가 저절로) → 바로 이어 Edge(`public-policy-drive` 먼저). Edge가 Worker보다 먼저 나가도 옛 Worker가 `workonplus.com`으로 돌아온 구글 연결을 `bokdoong.com`으로 넘기므로 끊기지 않는다. 되돌리기는 이전 Worker 버전 → 되돌리기 PR → 이전 Edge ref.

## 1. PR 둘

| | PR ① 새 자리를 먼저 엶 (`claude/cc151-domain-open`) | PR ② 옮김 (`claude/cc151-domain-switch`, ① 위) |
| --- | --- | --- |
| Worker | `blog.bokdoong.com`·`share.bokdoong.com` 더함 | `bokdoong.com`이 앱, `workonplus.com`은 안내 |
| 서버 | `share-page-read`가 새 두 주소를 받음 | 서버가 만드는 링크와 보이는 이름이 새것 |
| 화면 파일 | 그대로 | 새 공유 링크 `share.bokdoong.com`, 블로그 링크 `blog.bokdoong.com`, github.io 넘기기 → `bokdoong.com` |
| 지금 쓰는 주소 | **바뀌는 것 없음** | 아래 2절 '뒤' |

①만 들어간 채로 며칠 있어도 된다. ②는 ①의 확인(5절 1단계)이 끝난 뒤에만 넣는다.

## 2. 주소표

| 주소 | 지금(①까지) | 뒤(②부터) |
| --- | --- | --- |
| `bokdoong.com/` | 블로그 | `bokdoong.com/work/app/`로 302(`?쿼리` 유지) |
| `bokdoong.com/work/app/**` | 이전 안내 | **앱**(지금 `workonplus.com`과 같은 캐시·CSP·보안 헤더·판 갱신 규칙) |
| `bokdoong.com/work/about/**` | `work.bokdoong.com`으로 302 | 그 자리에서 열림 |
| `bokdoong.com/board/<key>`·`/post/<key>`·`/post/<key>/preview-image` | 블로그 | 같은 경로·쿼리의 `blog.bokdoong.com`으로 302 |
| `blog.bokdoong.com/`·`/board/<key>`·`/post/<key>` | 블로그 | 같음. 그 밖은 404(앱·공유·짧은 주소·about 없음) |
| `share.bokdoong.com/work/share/**` | 공유 화면(허용 목록은 `share.workonplus.com`과 같음) | 같음. 새로 만드는 링크가 이 주소 |
| `share.workonplus.com/work/share/**` | 공유 화면 | **그대로 열림**(넘기지 않음) |
| `work.bokdoong.com/work/share/**` | `share.workonplus.com`으로 301, 미리보기 카드는 그 자리 | `share.bokdoong.com`으로 301, 카드는 그 자리 |
| `…/s/<짧은 주소>` (`bokdoong.com`·`workonplus.com`·`nojoplus.com`) | `share.workonplus.com`으로 302 | `share.bokdoong.com`으로 302 |
| `workonplus.com/`, `/work/app/`, `login/`, `save/`, `preview/**` | 앱 | 안내 한 장(200, 검색 제외, 저장 안 함, 저절로 넘기지 않음). 단추 → 같은 경로·쿼리의 `bokdoong.com`(한 번 쓰는 로그인 값 `handoff`·`code`·`lr`은 뺌) |
| `workonplus.com`을 **폰 앱**이 열 때(User-Agent에 `KPTUAndroid/<판>`) | 앱 | **앱 그대로**(모든 경로) |
| `workonplus.com/work/app/onedrive-return.html`·`/oauth-consent/**` | 앱 | 같은 경로·쿼리의 `bokdoong.com`으로 302(폰 앱은 그대로) |
| `workonplus.com/work/app/?…google=` 또는 `drive=` (`connected`·`error`·`denied`) | 앱 | 같은 주소의 `bokdoong.com`으로 302(`#` 뒤의 마무리 표도 따라감) |
| `workonplus.com/work/app/native-callback.html`과 앱 파일(js·css·그림·한글 편집기 틀) | 앱 | 그대로 |
| `workonplus.com/work/about/**`, `/s/…`, favicon, 그 밖 `/work/**` → `work.bokdoong.com` | 그대로 | 그대로 |
| `www.workonplus.com/**` | `workonplus.com`으로 301 | 그대로(그다음 위 규칙) |
| `nojoplus.com/`·`/work/app/**` | 안내, 단추는 `workonplus.com` | 안내, 단추는 `bokdoong.com` |
| `desk.bokdoong.com`·`work.bokdoong.com/work/app/**` | `bokdoong.com`으로 302 → 안내 | `bokdoong.com`으로 302 = **앱**(한 번에) |
| `arsenal.bokdoong.com/**` | 위와 같음 | `bokdoong.com/work/app/?view=arsenal`로 302 = 앱(한 번에) |
| `workonplus.github.io/work/app/**` | `workonplus.com`으로 | `bokdoong.com`으로 |
| `work.bokdoong.com/cc-board`, Web1 410, `read.bokdoong.com`(이 Worker 밖) | 그대로 | 그대로 |

비슷한 주소(`bokdoong.com.evil.example`, `xblog.bokdoong.com`, `www.blog.bokdoong.com`, `blog.workonplus.com` 등)는 모두 404다. 서버 함수의 허용 출처도 글자 하나하나 같은 것만 받는다(별표·끝맞춤 비교 없음).

블로그·공유 화면은 남이 읽는 글을 그리는 자리라 앱과 **다른 출처**여야 한다. 로그인 정보는 출처마다 따로라, 그 화면에 문제가 생겨도 앱의 로그인에 닿지 않는다. 그래서 로그인 자료를 다루는 함수(`auth-handoff`·`public-policy-drive`·`_shared/web-cors.ts`)에는 블로그·공유 주소를 넣지 않는다.

`bokdoong.com`의 블로그 넘김을 301이 아니라 302로 둔 까닭: 301은 브라우저가 영구히 기억해 되돌릴 수 없다.

## 3. 옛 폰 앱·PC 앱

**문제.** 지금까지 나온 폰 앱(0.5.72까지, 2026-12-29 main 확인)은 `workonplus.com`에서 시작하고, `bokdoong.com`의 앱 주소를 만나면 앱이 스스로 `workonplus.com`으로 바꿔 연다(`ShellRules.movedToHome`). `workonplus.com`을 `bokdoong.com`으로 넘기면 둘이 끝없이 오가고, 안내를 보이면 앱이 안내 한 장에 갇힌다.

**고른 방법.** 요청의 User-Agent에 폰 앱 표시(`KPTUAndroid/<숫자>.<숫자>.<숫자>`)가 있으면 `workonplus.com`이 앱을 지금 그대로 내준다. 넘기지도, 안내를 보이지도 않는다.

- **판 번호를 비교하지 않는다.** 새 판은 처음부터 `bokdoong.com`을 열어 여기 오지 않는다. 실제로 처음 지시서는 '0.5.70 이하'였지만 그 뒤 나온 0.5.72도 아직 `workonplus.com`에서 시작한다. 번호로 잘랐다면 그 폰이 갇혔다.
- **보안에 영향이 없다.** 이 표시로 갈리는 것은 누구나 받을 수 있는 정적 파일을 앱으로 주느냐 안내로 주느냐뿐이다. 로그인과 자료 권한은 Supabase가 보고, 이 표시를 믿지 않는다.
- **로그인.** 폰 앱의 로그인은 폰의 브라우저에서 열린 뒤 `workonplus.com/work/app/native-callback.html`로 돌아온다. 브라우저에는 앱 표시가 없으므로 이 화면과 그 스크립트는 누구에게나 내준다. Supabase Redirect URLs의 `workonplus.com` 줄도 남긴다.
- **구글 연결.** 브라우저에서 `bokdoong.com` 화면으로 돌아온 뒤 그 화면이 앱을 다시 연다(`calendar-return-bridge.js`). 마무리는 연결을 시작한 앱 화면이 하므로 주소가 달라도 된다.
- **쓰기.** Edge 함수가 `https://workonplus.com` 출처를 계속 받는다.
- **아주 옛 판(0.5.16 이하)**은 `bokdoong.com`에서 시작한다. ② 뒤에는 그 주소가 다시 앱이라 안내 대신 앱이 열린다.

**PC 앱(바구니).** 브라우저로 앱을 여는 단추와 파일을 주고받는 문(127.0.0.1)만 있고, 자기 로그인은 우리 주소와 상관없다. 문이 받는 출처에 `https://bokdoong.com`이 이미 있어(`PcDoor.AllowedOrigins`) 새 주소의 앱과 바로 이어진다. [앱 열기] 단추는 새 판 전까지 `workonplus.com` 안내를 거친다.

**이미 열어 둔 브라우저 탭.** `workonplus.com`에서 열어 둔 탭은 화면 파일과 서버 함수를 계속 쓸 수 있어 쓰던 글을 저장할 수 있다. 다시 열 때 안내가 보인다.

**한계.** 옛 폰 앱은 `workonplus.com` 링크만 스스로 받는다. 봇 [열기] 같은 새 `bokdoong.com` 링크는 새 판을 깔기 전까지 폰의 브라우저에서 열린다(5절 2-9).

## 4. 주소와 이름을 박아 둔 곳

| 곳 | 처리 |
| --- | --- |
| Worker `cloudflare/bokdoong-router.mjs`·`wrangler.toml`, 배포 확인 `cloudflare-worker-deploy.yml`, `scripts/cloudflare-check-urls.mjs`·`check-pages-build.mjs` | ①·② |
| `share-page-read` 허용 출처 | ① `blog.`·`share.bokdoong.com` 더함. `bokdoong.com`은 옛 블로그 자리라 남김(6절에서 뺌) |
| `_shared/web-cors.ts`, `auth-handoff`, `public-policy-drive` 허용 출처 | `https://bokdoong.com`이 **이미 있음** — 더할 것 없음. `workonplus.com`은 옛 폰 앱 때문에 남김 |
| `public-policy-drive` `APP_URL`(구글 연결 뒤 돌아갈 화면) | ② `bokdoong.com` |
| `tg-bot` 앱 주소 기본값(`index.ts`, `_shared/tg-bot/core.mjs`) | ② `bokdoong.com`. 환경 변수 `TG_BOT_APP_URL`이 있으면 그 값이 먼저다 |
| `google-calendar`·`google-tasks` | 바꿀 것 없음. 출처로 `nojo`·`won` 칸을 만들지만 돌아올 곳은 `public-policy-drive`의 `APP_URL` 하나로 정해져 있다 |
| 폰 알림(`phone-push`·`meeting-transcribe`·`tg-send`) | 주소 없이 경로(`/work/app/…`)만 보내고 폰 앱이 자기 시작 주소를 붙임 — 바꿀 것 없음 |
| 원드라이브 `ONEDRIVE_REDIRECT_URI` | 비밀값(저장소에 없음). 문서로는 `https://bokdoong.com/work/app/onedrive-return.html` — 5절에서 확인만 |
| `app/` `BLOG_ORIGIN`·`SHARE_ORIGIN`·`origin-redirect.js`, `share/index.html` 카드 주소, `blog/` 주석 | ② |
| `personal/` 아스날 옛 화면 | 이미 `https://bokdoong.com/work/app/arsenal/matches.js` — ② 뒤 그대로 맞음. `personal/portal/`은 어디에서도 내주지 않는 옛 파일 |
| 로그인 복귀(`app/auth-service.js`) | 연 주소를 따름. 대시보드 줄만(5절) |
| `about/`의 이름 글자 | 이 작업 밖(BRAND-복둥닷컴 ①). 소개 글의 '새 주소'와 계정 삭제 안내의 앱 링크만 ②에서 `bokdoong.com`으로 |
| 앱 화면 이름·아이콘 / 폰 앱·PC 앱 | 이 작업 밖(②의 CC151-F / ④의 CC151-H) |

### 서버가 내보내는 이름

이름의 원본은 `app/brand/faces.mjs`의 `NAME` 하나다. Edge 배포 묶음과 Worker는 `app/`을 불러오지 않으므로 서버는 `_shared/brand-folders.mjs`의 `APP_NAME`, Worker는 `bokdoong-router.mjs`의 `APP_NAME` 한 줄에만 같은 글자를 적고 나머지는 그 값을 쓴다. `tests/brand-server-name.test.mjs`가 셋이 같은지, 다른 줄에 글자로 적지 않았는지 본다.

바꾼 것(②): 폰 시험 알림 제목, AI 물어보기 안내, 드라이브 읽기용 사본·원장 사본·바구니 줄의 안내 문장, 기록 백업 문서 첫 줄, 닮은 사진 자료 폴더 설명, 텔레그램 '기기' 목록 이름('복둥닷컴 서버'), Claude 연결 서버의 보이는 이름(`title`·`resource_name`)과 도구 설명·오류 글.

**그대로 둔 식별자**(바꾸면 다시 연결하거나 폴더를 옮겨야 함):

| 값 | 자리 | 까닭 |
| --- | --- | --- |
| `WORK ON+`·`노조+`·`Web2`로 시작하는 폴더 이름 목록 | `_shared/brand-folders.mjs` `PAST_BRANDS`·`KNOWN_BRANDS` | 폴더 이름은 #5436·#5437로 이미 '복둥닷컴 …'이 됐다(번호·안의 파일 그대로). 옛 이름 목록은 이미 있는 폴더를 같은 폴더로 알아보는 값이라 남긴다 |
| `workonplus` | `mcp-read` `SERVER_INFO.name` | Claude 연결이 서버를 알아보는 이름 |
| Claude 커넥터에 등록한 이름·OAuth client | claude.ai·Supabase 대시보드 | 바꾸면 다시 연결 |
| `web2_*` DB 함수, `kptu_*` 드라이브 표식, `kptuwork://`, 폰 앱 묶음 이름 | DB·드라이브·폰 앱 | 식별자 |
| 텔레그램 보내기 미리 보기의 'WORK ON+ → 텔레그램 보내기' 한 줄 | DB 함수(`20261218190000_tg_send_files_db.sql`) | 보이는 글이지만 DB migration이 필요 — `20270128000000_brand_name_words`가 바꾼다. 남은 옛 이름 전수표는 [`brand-old-names.md`](brand-old-names.md) |

## 5. 커맨드센터 운영 순서

되돌리기 ref는 **각 배포 직전 운영에 있던 main 커밋**을 적어 둔다. Edge는 한 번에 하나, `verify_jwt=keep`.

### 0단계. ① merge 전

| 할 일 | 확인 | 되돌리기 |
| --- | --- | --- |
| Cloudflare → `bokdoong.com` → DNS에 **`blog`·`share` 이름의 레코드가 없는지** 본다. 있으면 무엇인지 확인하고 지운다 | 두 이름 모두 없음 | — |

`wrangler.toml`의 `custom_domain = true`는 배포할 때 DNS 레코드와 인증서를 **저절로 만든다**(`share.workonplus.com` 때와 같음). 미리 만들 것은 없고, 같은 이름의 레코드가 이미 있을 때만 배포가 멈춘다. `bokdoong.com` 존은 이미 이 Worker가 쓰고 있어 배포 토큰을 바꿀 일도 없다. 요금은 늘지 않는다.

### 1단계. ① 넣기

| 차례 | 할 일 | 확인 | 되돌리기 |
| --- | --- | --- | --- |
| 1-1 | ① merge = Worker 자동 배포 | workflow의 'Verify production routes' 초록. 새 인증서가 늦어 `blog.`·`share.` 줄만 실패하면 몇 분 뒤 `workflow_dispatch`로 다시 | 이전 커밋의 Worker 다시 배포. 두 Custom Domain은 대시보드에서 뗌 |
| 1-2 | Edge `share-page-read` 배포(`expect_unauth_401=false`) | `https://blog.bokdoong.com/`에 게시판과 글이 보임. `https://share.workonplus.com/…` 공유 링크의 앞부분을 `share.bokdoong.com`으로 바꿔 열어도 같은 글이 보임 | 이전 ref로 같은 workflow |

1-2 전에는 `blog.bokdoong.com`이 열리지만 글을 못 읽는다(아직 아무도 쓰지 않는 주소라 괜찮다).

### 2단계. ② 넣기 (2026-12-29 저녁 기준으로 고쳐 씀)

**지금 상태(사실).** 0·1단계는 끝났다: ①은 묶음 #5415로 main `8a4513e92`에 들어가 Pages·Worker·Edge `share-page-read`까지 배포됐다. 폰 앱은 0.5.72(129)까지 나왔고 모두 `workonplus.com`에서 시작한다. ②는 #5392, 새 폰 앱 0.5.73(130)은 #5390, PC 앱 0.9.3은 #5391이다. DB 변경은 없다.

가~라 순서로 한다. 앞 차례의 확인이 되지 않으면 다음으로 가지 않는다. 콘솔 화면의 값은 이 작업 세션이 볼 수 없었다. 바꾸기 전에 **지금 값을 먼저 적어 둔다**(그 값이 되돌리기다).

#### 가. 옮기기 전 (지금 해도 쓰는 사람에게 바뀌는 것 없음)

| 차례 | 커맨드센터가 할 일 | 확인 | 되돌리기 |
| --- | --- | --- | --- |
| 2-1 | Supabase → Authentication → URL Configuration → **Redirect URLs에 `https://bokdoong.com/work/app/**` 한 줄 더하기**. 앱이 쓰는 돌아올 주소는 모두 이 아래라 더 넓게(`https://bokdoong.com/**`) 넣지 않는다. `workonplus.com` 줄은 옛 폰 앱의 로그인이 쓰므로 그대로 둔다 | 새로 고침해도 두 주소의 줄이 모두 있음 | 더한 줄 삭제 |
| 2-2 | 구글 콘솔 → 브랜딩 → **승인된 도메인**에 `bokdoong.com`이 있는지 본다. 소개·처리방침 주소가 `work.bokdoong.com`이면 이미 있을 것이다(추정). 있으면 할 일 없음. 없으면 더하고 `workonplus.com`은 남긴다. 로그인과 구글 연결이 돌아오는 곳은 Supabase 주소라 **리디렉션 URI는 바꾸지 않는다**. 홈페이지·처리방침·약관 주소도 옮긴 뒤 그대로 열리므로 심사 중에는 바꾸지 않는다 | 목록에 `bokdoong.com`이 있음 | 더한 도메인 삭제 |
| 2-3 | 되돌리기 값 적기: 운영 Worker 버전(Cloudflare → `bokdoong-router` → Deployments), 나·다에서 배포할 Edge 함수 9개가 지금 어느 `ref`인지(Actions 실행 기록), Site URL, 비밀값 `TG_BOT_APP_URL`이 있는지 | 현황판(#3460)에 한 줄 | — |

#### 나. 옮기기 (이어서 한 번에, 약 30분)

| 차례 | 커맨드센터가 할 일 | 확인 | 되돌리기 |
| --- | --- | --- | --- |
| 2-4 | #5392 merge. **배포가 저절로 시작됐는지 본다**: 가지에 CI를 건너뛰는 표시가 든 옛 커밋이 하나 있어(`5efbc5b0d`) 그 글이 합친 커밋에 들어가면 main에서 아무 workflow도 돌지 않는다. 합칠 때 커밋 글에서 그 줄을 지우거나, 시작되지 않았으면 'Deploy GitHub Pages' → 'Deploy bokdoong Cloudflare Worker' 차례로 직접 시작한다(ref `main`) | 두 workflow 초록. Worker의 'Verify production routes'가 새 주소의 앱·옛 주소 안내·옛 폰 앱·돌아올 주소·블로그·공유를 실제로 물어본다 | Cloudflare에서 2-3에 적은 버전으로 되돌리기(몇 초) → #5392 되돌리기 PR |
| 2-5 | 곧바로 Supabase **Site URL** → `https://bokdoong.com/work/app/`. Claude 연결 동의는 화면 주소가 이 값과 같은 곳이어야 승인된다. 늦어지는 동안 **새** Claude 연결만 실패하고 이미 된 연결은 그대로다 | 새로 고침해도 새 값 | 2-3에 적은 값 |
| 2-6 | Edge `public-policy-drive` 배포(`expect_unauth_401=true`, 구글 연결이 새 주소로 돌아옴) | 버전 증가, 비로그인 401 | 2-3에 적은 ref로 같은 workflow |

2-4와 2-6 사이에 구글 연결을 해도 길은 끊기지 않는다. 옛 함수가 `workonplus.com`으로 돌려보내면 Worker가 `#` 뒤 마무리 표까지 `bokdoong.com`으로 넘긴다. 다만 연결을 옛 주소에서 시작했으면 새 주소에 로그인이 없어 처음부터 다시 눌러야 한다.

#### 다. 옮긴 뒤 (하나씩, 급하지 않음)

| 차례 | 커맨드센터가 할 일 | 확인 | 되돌리기 |
| --- | --- | --- | --- |
| 2-7 | Edge `mcp-read`, `phone-push`, `tg-send`, `ai-assist`, `drive-summary`, `record-backup`, `photo-looks-drive`(보이는 이름만 바뀜, 차례 상관없음). 남은 글자 정리 PR(#5439)이 곧 들어가면 그 PR까지 들어간 main으로 한 번만 배포한다 | 버전 증가, 비로그인 401 | 2-3에 적은 ref |
| 2-8 | #5390 merge → 폰 앱 0.5.73 릴리스. #5391 merge → PC 앱 0.9.3 릴리스. **2-4의 확인이 끝나기 전에는 넣지 않는다**(새 앱은 `bokdoong.com`에서 시작한다) | 릴리스에 새 판, 서명 지문이 앞 판과 같음 | 낸 판은 거두지 않고 더 높은 번호로 고친다 |
| 2-9 | 사용자가 새 폰 앱을 깐 뒤 Edge `tg-bot`(봇 [열기]가 새 주소). 비밀값 `TG_BOT_APP_URL`이 있으면 그 값이 먼저라 `https://bokdoong.com/work/app/`로 바꾼다. 먼저 배포하면 고장은 아니지만 [열기]가 폰 앱 대신 브라우저로 열린다 | 버전 증가, 봇 [열기] 한 번 | 2-3에 적은 ref, 비밀값 옛 값 |
| 2-10 | 원드라이브: 비밀값 `ONEDRIVE_REDIRECT_URI`의 주소가 `bokdoong.com`·`workonplus.com`·`desk.bokdoong.com` 가운데 무엇이든 새 주소로 이어지므로 **할 일 없음**. 바꾸고 싶을 때만 Azure 앱 등록에 새 주소를 더한 뒤 비밀값을 바꾼다 | — | 비밀값 옛 값(Azure 옛 줄은 지우지 않음) |

#### 라. 사용자가 직접 해야 하는 것만

커맨드센터가 대신할 수 없는 로그인·동의·실기기 확인이다. 나머지는 모두 위 표에서 커맨드센터가 한다.

| 언제 | 할 일 | 이렇게 되면 됨 |
| --- | --- | --- |
| 옮기기 전 | 폰 앱과 PC에 열어 둔 앱을 한 번 열어, 쓰던 글이 저장된 것을 본다(아직 서버로 안 간 글은 옛 주소의 저장 공간에만 있다) | 저장 표시가 끝남 |
| 2-5 뒤 | PC 브라우저로 `bokdoong.com`을 열고 구글로 로그인한다 | 홈이 보이고 기록이 그대로 |
| 2-5 뒤, **새 폰 앱을 깔기 전** | 지금 폰 앱(0.5.72)을 연다. 할 일 하나를 저장한다. 로그아웃했다가 다시 로그인한다 | 안내 화면이 아니라 앱이 그대로 열리고 저장됨 |
| 2-6 뒤 | 새 주소의 앱에서 구글 [다시 연결]을 한 번 누르고 동의한다 | '연결했어요'가 뜸 |
| 2-8 뒤 | 폰 앱 0.5.73을 깔고 한 번 로그인한다. PC 앱은 껐다 켠다 | 새 이름·아이콘, 위젯이 그대로 |
| 편할 때 | 브라우저의 '앱 설치'로 만든 옛 바로 가기가 있으면 지우고 새 주소에서 다시 설치한다(옛것은 안내 화면이 뜬다) | 새 바로 가기가 바로 열림 |

커맨드센터가 쓰는 브라우저의 Supabase·구글 콘솔·Cloudflare 로그인이 풀려 있으면 그 로그인(2단계 인증 포함)도 사용자가 한다. 이미 연결된 Claude는 다시 동의할 필요가 없다.

### 3단계. 확인

사용자가 보는 것은 위 라. 커맨드센터는 아래를 본다.

| 무엇 | 어떻게 |
| --- | --- |
| 옛 주소 안내 | `workonplus.com`·`nojoplus.com` → 안내 → 단추 → 같은 화면의 `bokdoong.com` |
| 링크 | 이미 보낸 공유 링크(`share.workonplus.com`, `work.bokdoong.com`), 짧은 주소(`…/s/…`), 옛 블로그 글(`bokdoong.com/post/…`)이 열림. 새로 만든 공유 링크는 `share.bokdoong.com` |
| Claude 연결 | 이미 된 연결로 읽기 한 번. 새 연결은 시험 삼아 끊지 않는다 |
| PC | 바구니 앱의 '내 PC'가 새 주소의 앱에서 보임 |

길마다 지키는 시험: 로그인(브라우저·옛 폰 앱)·동의·구글과 원드라이브 연결·공유·블로그·옛 주소·봇 링크를 화면과 서버가 만드는 주소 그대로 Worker 끝까지 따라가는 `tests/domain/moved-paths.test.mjs`, 주소별 답 `tests/domain/bokdoong-router.test.mjs`, 서버 허용 출처 `tests/share-host-origins.test.mjs`, 서버와 Worker의 이름 `tests/brand-server-name.test.mjs`.

### 되돌리기 (② 전체)

① 이전 Worker 버전 → ② Site URL 옛 값 → ③ `public-policy-drive`·`tg-bot` 이전 ref → ④ ② 되돌리기 PR merge. 이름만 바뀐 Edge 7개와 Redirect URLs에 더한 줄은 그대로 두어도 된다. ①(새 두 주소)은 남겨 둔다: 그사이 `share.bokdoong.com`·`blog.bokdoong.com`으로 나간 링크가 계속 열린다. 새 폰 앱을 이미 냈으면 되돌리지 말고 앞으로 고친다(그 앱은 `bokdoong.com`에서 시작한다).

## 6. 나중에 정리할 것

- `share-page-read` 허용 출처에서 `https://bokdoong.com` 빼기(②가 굳은 뒤. 앱 출처는 이 함수에 필요 없음).
- 옛 폰 앱을 쓰는 기기가 없어지면 `workonplus.com`의 폰 앱 예외와 Redirect URLs의 `workonplus.com` 줄.
- `google-calendar`·`google-tasks`의 쓰지 않는 `nojo`·`won` 칸.
- **`workonplus.com`·`nojoplus.com` 도메인은 해지하지 않는다.** 이미 나간 공유 링크와 옛 폰 앱이 쓴다.
