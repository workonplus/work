# SEC-보안헤더: Web2 응답 보안 헤더와 CSP 실제 적용 순서

근거: 실사용 전수점검(main `156a4f5`, 2026-11-01 응답 헤더 실측). 원장 행 SEC-보안헤더. 1단계 보고 전용 CSP는 SEC-Web2CSP(#1543).

## 1. 헤더가 붙는 곳

- GitHub Pages는 응답 헤더를 바꿀 수 없고, `<meta>` CSP는 `frame-ancestors`를 무시한다(CSP3 명세).
- bokdoong.com 앞의 Cloudflare Worker(`cloudflare/bokdoong-router.mjs`, 정책 문자열은 `cloudflare/web2-csp.mjs`)가 응답 헤더를 붙인다. 저장소 코드이고, main merge 뒤 `.github/workflows/cloudflare-worker-deploy.yml`이 배포한다. Cloudflare 대시보드 규칙은 쓰지 않는다.

## 2. 이번에 넣은 것(막는 헤더, 바로 적용)

| 헤더 | 값 | 붙는 곳 | 이유 |
| --- | --- | --- | --- |
| `Content-Security-Policy` | `frame-ancestors 'self'` | bokdoong.com `/work/app/**` 모든 응답(304·오류·저장본 포함) | 다른 사이트가 로그인된 Web2를 자기 페이지 안에 끼워 넣지 못하게(클릭재킹) |
| `X-Frame-Options` | `SAMEORIGIN` | 같음 | `frame-ancestors`를 모르는 옛 브라우저용 |
| `X-Content-Type-Options` | `nosniff` | 같음 | 파일 형식과 다르게 해석해 스크립트·스타일로 실행하는 것 방지 |

- (처음 상태 기록 — 지금 막는 것은 4-2절) 막는 CSP는 `frame-ancestors` 한 줄뿐이다. 1단계 정책 전체(`WEB2_CSP`)는 계속 `Content-Security-Policy-Report-Only`(첫 화면·로그인 화면)다. 두 헤더는 따로 평가된다.
- **OPS1(요청 3646) 2단계 첫 판**: 첫 화면·로그인 화면의 막는 CSP는 `WEB2_ENFORCE_CSP`(`script-src`·`script-src-attr`·`worker-src`·`object-src`·`base-uri`·`frame-ancestors`, 값은 1단계와 같음)로 바뀐다. 다른 `/work/app/**` 응답은 그대로 `frame-ancestors 'self'`. 아래 4절 4번.
- 같은 주소 안 칸막이는 그대로 된다: HWP 편집기(`app/hwp-frame.js`, Web2 화면이 같은 주소의 studio를 연다. studio 안에는 다시 iframe이 없다). srcdoc 칸막이는 주소를 불러오지 않으므로 헤더와 무관하다.
- 폰 앱(`android-app`)은 WebView에서 `bokdoong.com/work/app/`을 최상위로 연다(iframe 아님). SAMEORIGIN의 영향이 없다. 바구니 PC·윈도 앱도 Web2를 iframe으로 띄우지 않는다.
- Web2 밖(공유 페이지 `/work/share/`, Web1)에는 이번 헤더를 붙이지 않는다. 공유 페이지는 자기 meta CSP가 있다.
- HSTS는 이미 있다(이전 점검 정정).

되돌리기: `cloudflare/bokdoong-router.mjs`의 `WEB2_SECURITY_HEADERS` 두 곳(응답·저장본)을 빼는 PR → merge → Worker 배포 workflow. 또는 이 PR 이전 main 커밋으로 Worker를 다시 배포한다.

배포 뒤 확인: `curl -sI https://bokdoong.com/work/app/`에 세 헤더가 보이는지, 폰 앱·PC에서 첫 화면·HWP 편집기가 열리는지.

## 3. HTML 공유 칸막이

- `HTML_SANDBOX`(`app/share-html-model.mjs`, `share/share.js` 같은 값): `allow-scripts allow-popups`. `allow-popups-to-escape-sandbox`·`allow-forms`를 뺐다.
- 링크는 새 창으로 열리지만 그 창도 칸막이(이름 없는 주소) 안이다. 칸막이 밖 정상 탭이 필요한 링크는 사용자가 주소를 복사해 연다.
- 파일 안 입력 양식은 제출되지 않는다(스크립트로 처리하는 계산기는 그대로 돈다).
- 시험: `tests/security/sec-low-hardening.test.mjs`(두 사본 같음·금지 권한), `tests/app-e2e/share-html-pages.spec.mjs`(Web2 미리 보기·공유 페이지 sandbox 값).

## 4. CSP 실제 적용(enforce) 순서 — 설계만

지금은 1단계(보고 전용, 보고 받을 곳 없음)다. 막는 단계로 가는 순서:

> **2026-11-25 사용자 결정(21:35 "추천대로", `docs/qa/stalled-audit-20261125.md` 2절) 3번**: 지금은 막기로 올리지 않는다. 먼저 아래 1번 '보고 받을 곳'을 만들고 2주 동안 위반 보고를 지켜본 뒤, 막는 단계(3~6번)로 갈지 따로 정한다. 지시서 초안: `docs/qa/stalled-audit-20261125.md` I-5.

1. **보고 받을 곳**: 보고 전용 CSP에 `report-to`를 붙인다. 받을 곳은 Worker 안 작은 경로(예: `/work/app/__csp`)로 두고, 받은 위반의 지시어·막힌 주소 출처(origin)만 Cloudflare 로그 없이 집계한다(쿼리·토큰·개인정보 저장 금지, 공유 링크 값 보호 위해 Worker 로그는 꺼져 있음). 결정 필요: 집계를 어디에 남길지(Supabase 표 vs 세지 않고 E2E로만).
   - **I-5 구현(S70-55, 배포 대기)**: 두 안 중 **Supabase 표**로 한다. E2E만으로는 실기기(폰 앱·삼성 인터넷·확장 프로그램)에서만 생기는 위반을 못 보기 때문이다. 받는 곳은 설계 예의 Worker 경로 대신 **Edge 함수 `csp-report`**(verify_jwt=false)로 직접 보낸다 — Worker 로그를 꺼 둔 채로 두고, 저장에 쓰는 service_role 열쇠를 Worker에 넣지 않기 위해서다(보고는 `connect-src`와 무관하다). 보고 전용 CSP 끝에 `report-uri <함수 주소>; report-to web2-csp`, 같은 두 화면 응답에 `Reporting-Endpoints: web2-csp="<함수 주소>"`를 붙인다(`cloudflare/web2-csp.mjs`). 함수는 지시어(정해진 목록)·막힌 주소의 출처(origin) 또는 낱말(inline·eval·data·blob·extension·other)·개수만 넘기고, 표 `app_csp_reports`(migration `20261125220000_csp_reports`)는 서울 날짜·지시어·출처별 한 줄에 개수를 더한다(한 날 300줄 넘으면 그 지시어의 `other`로). 쿼리·경로·토큰·사용자 id·문서 주소·코드 조각은 어디에도 남지 않는다. 숫자는 CC가 읽기 전용 SQL로 본다. 적용 순서: DB → Edge 첫 배포 → Worker 배포.
2. **위반 0 확인 기간**: 실사용 1~2주 + 기존 E2E(`tests/app-e2e/web2-csp-report-only.spec.mjs`, 16개 메뉴 위반 0개).
3. **스타일 정리**: `style-src 'unsafe-inline'` 대상(화면 코드 `style=` 약 50곳, JS가 만드는 `<style>` 7곳, 편집기·KaTeX·mermaid). 막는 단계 첫 판은 `'unsafe-inline'`을 유지하고 스크립트 쪽만 막는다.
4. **스크립트 쪽 enforce**(OPS1에서 구현, `docs/design/ops-cleanup-3646.md` ①): 먼저 HTML 보기 칸막이를 srcdoc에서 같은 주소 안쪽 문서(`app/html-frame-host.html`)로 옮겼다(srcdoc은 부모 CSP를 물려받아 HTML 속 스크립트가 멈춤). `worker-src`도 함께 막는다(없으면 작업자가 `script-src`로 판정돼 blob: 작업자가 막힘). 보고 지시어는 막는 정책에 넣지 않는다(같은 값이 보고 전용 정책에 있어 한 번만 보고). 원래 계획: `Content-Security-Policy`로 `script-src 'self' <테마 해시> 'wasm-unsafe-eval'`, `script-src-attr 'none'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`부터. 같은 문자열을 E2E가 막는 헤더로 붙여 16개 메뉴를 다시 돈다.
5. **나머지 지시어 enforce**: `connect-src`·`img-src`·`media-src`(원드라이브 주소 묶음 실기기 확인 뒤), `form-action`.
6. **범위 넓히기**(2026-12-28 함): 첫 화면·로그인 → 저장 창(`save/`)·연결 동의(`oauth-consent/`)·`native-callback.html`·`onedrive-return.html`도 같은 정책(`cloudflare/web2-csp.mjs` `CSP_PAGES`). 쓰지 않던 `my-work.html`은 삭제. HWP studio는 외부 라이브러리라 별도 판단.

각 단계는 Worker 한 PR, 되돌리기는 이전 커밋 Worker 재배포. 단계마다 폰 앱·PC 실기기 확인.

### 4-1. 5번(나머지 지시어 막기) 준비 — 2026-12-24, 요청 #3646

> 이 절은 그때의 준비 기록이다. 실제로 켠 것과 `connect-src`·`media-src`·`frame-src` 판단은 4-2절이 대신한다.

지금 상태: 4번까지 켜져 있다(스크립트 쪽 6개 지시어는 실제로 막고, 나머지는 보고만). 5번을 켜기 전에 보고만 하는 지금 정책과 어긋나는 것을 저장소에서 찾았다(운영의 위반 개수 표는 보지 않았다 — 그것은 CC가 숫자만 본다).

**찾은 방법**: 화면 코드에서 밖의 주소로 가는 그림·영상·소리·칸막이·연결·글꼴·form을 전수로 찾아 정책 값과 견줌(외부 라이브러리 폴더 제외) + 화면 시험이 도는 메뉴를 13개 → 20개로 늘림(파일·습관·식물·옷장·돌아보기·저장한 글·읽을 거리 더함).

| 지시어 | 어긋나는 것 | 판단 |
| --- | --- | --- |
| `img-src` | **읽을 거리 원문 보기**(`app/now-detail.js` 본문 사진)가 기사 사이트 주소에서 사진을 바로 불러온다. 주소가 정해져 있지 않아 정책에 넣을 수 없다 | **결정 필요**(아래). 그때까지 `img-src`는 보고만 |
| `img-src` | 그 밖: 노트·마크다운의 바깥 그림은 불러오지 않고 링크로만 보인다(`markdown-render.mjs`), 구글 드라이브 사진·영상은 서버가 받아 준 것을 메모리 주소(blob:)로 보인다, 원드라이브는 정해진 주소 묶음, 폰 사진은 같은 주소 안 경로, 유튜브 작은 그림은 한 주소 | 어긋남 없음 |
| `media-src` | [파일] 미리보기 영상·소리는 원드라이브 주소 묶음(서버·화면이 같은 묶음으로 거름), 나머지는 blob: | 어긋남 없음 |
| `frame-src` | HTML 보기·HWP 편집기(같은 주소), 유튜브 재생 칸(한 주소) | 어긋남 없음. 도표 라이브러리(mermaid)의 '칸막이 모드'는 `data:` 칸막이를 만들지만 앱은 그 모드를 쓰지 않는다 |
| `connect-src` | Supabase·구글 올리기·원드라이브·내 PC 문·방문 통계 | 어긋남 없음 |
| `font-src`·`manifest-src`·`form-action` | 모두 같은 주소 | 어긋남 없음 |
| `style-src` | `'unsafe-inline'`을 그대로 둔 채 막으면 바깥 스타일 파일만 막힌다(쓰는 곳 없음) | 어긋남 없음(인라인 정리는 3번, 따로) |

**고친 것(이 PR)**:
- `cloudflare/web2-csp.mjs`에 다음에 켤 묶음 `WEB2_ENFORCE_CSP_NEXT`를 준비했다(지금 6개 + `style-src`·`connect-src`·`media-src`·`font-src`·`frame-src`·`manifest-src`·`form-action`, 값은 1단계 그대로). **Worker는 아직 쓰지 않는다** — 응답 머리는 바뀌지 않는다.
- 화면 시험: 메뉴 20개 한 바퀴(위반 0), 그리고 다음 묶음을 시험 서버에 미리 붙여 같은 한 바퀴(위반 0·메뉴 모두 열림·정책 밖 연결이 실제로 막힘).

**켜는 순서(CC)**:
1. 운영 위반 개수 표에서 `connect-src`·`media-src`·`frame-src`·`font-src`·`style-src`·`form-action` 줄이 0(또는 확장 프로그램 같은 바깥 것뿐)인지 숫자로 확인.
2. `bokdoong-router.mjs`가 붙이는 막는 정책을 `WEB2_ENFORCE_CSP` → `WEB2_ENFORCE_CSP_NEXT`로 바꾸는 Worker PR 하나(시험 `tests/web2-csp.test.mjs`의 Worker 응답 줄을 함께). 되돌리기는 그 반대 또는 이전 커밋 Worker 재배포.
3. 폰 앱·PC 실기기에서 [파일] 영상 미리보기·사진 크게 보기·유튜브 재생·[파일] 올리기·내 PC 문을 한 번씩.

**결정 필요 — 기사 사진(`img-src`)**: ① 그림만 `https:` 전체로 연다(스크립트·연결은 그대로 막힘. 가장 간단하나 그림 주소로 정보를 내보내는 길은 남는다) ② 서버가 기사 사진을 받아 주게 한다(가장 좁지만 서버 일과 나가는 데이터가 는다) ③ `img-src`는 계속 보고만 둔다. 정해지면 `img-src`와 `default-src`를 마지막으로 넣는다.

**이번에 보지 못한 것**: 운영 위반 개수 표(작업 세션은 운영에 접근하지 않음), 실기기(삼성 인터넷·폰 앱)에서만 나는 위반.

### 4-2. 둘째 판 켬 — 2026-12-27, 요청 #3646

첫 화면·로그인 화면(기능 갈래 미리보기의 같은 두 화면 포함)의 막는 정책 `WEB2_ENFORCE_CSP`에 4개를 더했다. 값은 1단계 그대로다.

| 지시어 | 이제 | 막히는 것 | 코드에서 본 쓰는 곳 |
| --- | --- | --- | --- |
| `style-src` | **막음** | 바깥 주소의 스타일 파일 | 스타일 파일은 모두 저장소 안 파일. 화면 코드·수식·도표의 인라인 스타일은 그대로 허용 |
| `font-src` | **막음** | 바깥 글꼴 | 저장소 안 글꼴(수식). PDF 글꼴은 파일 바이트로 만들어 주소를 부르지 않음 |
| `manifest-src` | **막음** | 바깥 설치 정보 | 같은 주소 파일 하나 |
| `form-action` | **막음** | 바깥으로 form 보내기 | 보낼 곳을 적은 form 없음(모두 스크립트가 처리). 로그인은 주소 이동이라 무관 |
| `connect-src` | 보고만 | — | **확실하지 않음**: [파일] 원드라이브 올리기 자리는 서버(`cloud-files` `safeUploadUrl`)가 `graph.microsoft.com`·`*.onedrive.com`도 내줄 수 있는데 정책에 없다. [사진] 원본 받기 주소(`diary-onedrive.js` `safeThumbUrl`)는 호스트 묶음으로 거르지 않는다 |
| `frame-src` | 보고만 | — | **걸림 찾음**: 켜고 돌린 시험에서 HTML 보기 칸막이 속 메일·전화 링크를 누르면 브라우저가 그 주소도 칸막이 이동으로 보고 막아, 보던 HTML이 '이동하려 해서 닫았어요'로 닫혔다(`html-frame-reload.spec.mjs`). 한글 편집기·유튜브 재생 칸은 어긋남 없음. 지도 끼워 넣기는 없음 |
| `media-src` | 보고만 | — | **확실하지 않음**: [사진] 원드라이브 동영상 재생 주소도 같은 까닭([파일]은 받아서 `blob:`으로 틀어 어긋남 없음) |
| `img-src` | 보고만 | — | 기사 사진(읽을 거리 원문)이 기사 사이트 주소에서 온다 |
| `default-src` | 보고만 | — | 넣으면 위 지시어들이 `'self'`로 떨어져 막힌다. 마지막에 |

- 폰 앱 WebView의 `__phone/…`·`__share/…`는 같은 주소 안 경로라 `'self'`이고, 쓰는 지시어(그림·연결·영상)도 이번에 막지 않는다. 작업자·wasm(`worker-src`·`script-src`)은 첫 판부터 막는 값 그대로다.
- **배포**: `cloudflare/**`가 바뀐 PR이 main에 들어가면 `cloudflare-worker-deploy.yml`이 저절로 배포한다(merge = 배포). DB·Edge·앱 파일 변경 없음.
- **되돌리기**: 이 PR을 되돌리는 PR 하나를 merge하면 같은 workflow가 이전 정책으로 다시 배포한다. 더 급하면 Cloudflare에서 `bokdoong-router`의 바로 앞 판으로 되돌린다(Rollback). 첫 화면은 매번 다시 확인하고 304에도 이 머리를 새로 붙이므로 새로고침이면 풀린다.
- **배포 뒤 확인**: `curl -sI https://workonplus.com/work/app/`의 `content-security-policy`에 `form-action 'self'`가 있고 `connect-src`가 없는지. PC·폰 앱에서 PDF 열기·한글 파일 열기·수식이나 도표가 든 노트 보기 한 번씩.
- **다음 판**(`WEB2_ENFORCE_CSP_NEXT` = 지금 + `connect-src`·`media-src`·`frame-src`): 운영 위반 개수(`docs/ops/ops1-csp-reports.check.sql` 2번)에서 앞 두 지시어의 줄이 0이거나 바깥 것뿐이고, 그 14일 안에 원드라이브 올리기·원본 받기·동영상 재생이 실제로 있었을 때 두 이름을 `WEB2_ENFORCE_DIRECTIVES`로 옮긴다. 0이 아니면 막힌 주소가 Microsoft 것인지 보고 정책·서버 묶음을 먼저 맞춘다. `frame-src`는 HTML 보기 속 메일·전화 누름을 먼저 풀고 켠다.
