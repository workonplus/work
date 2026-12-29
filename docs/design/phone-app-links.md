# 폰 앱이 우리 웹 주소를 받기 (요청 5180)

텔레그램 봇 [열기] 같은 단추·링크의 `https://workonplus.com/work/app/?view=…`를 누르면 폰 앱(github 판)이 켜지고 그 기록이 열린다. 봇 주소 모양은 바꾸지 않는다.

## 1. 받는 문

- 매니페스트는 `android-app/app/src/github/AndroidManifest.xml` 한 곳. 호스트 `bokdoong.com`(0.5.71부터)·`workonplus.com`·`work.bokdoong.com`, 경로 `/work/app/` 정확히 하나, `https`만. 플레이 판은 받지 않는다(`docs/design/play-store-workonplus.md`의 방침).
- 공유 화면(`share.workonplus.com/work/share/`)·로그인 화면(`/work/app/login/`)·로그인 복귀 화면(`/work/app/native-callback.html`)은 경로가 달라 받지 않는다. `nojoplus.com`은 이전 안내 한 장이라 넣지 않았다. 다시 지은 주소는 늘 새 주소 `bokdoong.com`이다(BRAND-복둥닷컴).
- 안드로이드는 물음표 뒤로는 가르지 못한다. 그래서 물음표 뒤는 앱이 판단한다(2절).

## 2. 규칙 (`ShellRules.outsideLink`)

받은 주소는 믿지 않는 입력이다. 그대로 열지 않고 아는 칸으로 다시 짓는다. 표는 `tests/fixtures/app-link-cases.tsv`이고 앱 시험과 웹 시험이 함께 읽는다.

| 칸 | 화면 | 모양 | 쓰는 곳 |
| --- | --- | --- | --- |
| `view`·`pane` | 모두 | 소문자 이름 32자까지 | 봇·앱 |
| `note` | basket | 기록 번호 | 봇, 노트 연결 |
| `doc`(`pane=note`) | basket | 기록 번호 | 노트 알림, 웹 주소 |
| `org` | team | 기록 번호 | 봇, 웹 주소 |
| `meeting`·`report` | meetings·reports | 기록 번호 | 봇·웹 주소 |
| `folder` | library | 기록 번호 | 봇, 웹 주소 |
| `date` | calendar | 실제 달·날 범위의 YYYY-MM-DD | 봇, 웹 주소 |
| `rec` | team·meetings·reports·reading·plants·library | 기록 번호(그 화면에 있는 기록 하나) | 봇 |
| `task` | tasks | 글자·숫자·`_.-` 80자까지 | 봇, 웹 주소 |
| `event` | calendar | 글자·숫자·`_.-` 80자까지 | 봇 |
| `day` | home | YYYY-MM-DD | 봇, 웹 주소 |

- 기록 칸은 하나만. 다만 `rec`은 `org`나 `folder`와, `event`는 `date`와 함께 올 수 있다(뒤의 것은 그 기록이 든 자리). 모르는 이름은 버린다(그 화면은 연다). 아는 칸이 겹치거나 모양·화면이 다르면 앱을 새로 켤 때는 첫 화면, 화면이 이미 떠 있으면 아무것도 열지 않는다(보던 화면·쓰던 글 그대로, `ShellRules.linkTarget`).
- 로그인·연결 값(`handoff`·`google`·`reason`·`code`·`state`·`access_token`·`gfin` 등, `#` 뒤 포함)이 하나라도 있으면 앱은 그 값을 읽지도 열지도 않는다. 로그인 복귀는 지금처럼 `kptuwork://auth`뿐이다.
- **그런 주소는 첫 화면이 아니라 브라우저 탭으로 돌려보낸다.** 구글 캘린더·드라이브 연결은 `https://workonplus.com/work/app/?view=calendar&google=…&native=android#gfin=…`로 돌아와 그 브라우저 화면이 `kptuwork://auth`로 앱에 넘긴다(`calendar-return-bridge.js`). 폰 브라우저의 로그인(`?code=…`)도 같은 경로다. 앱이 가로채 버리면 연결·로그인이 끝나지 않는다. 같은 주소는 10초 안에는 한 번만 돌려보내고(`LinkGate.mayReturn`, `RETURN_MS`), 그 안에 다시 오면 맞지 않는 주소로 다룬다(새로 켠 앱은 첫 화면, 떠 있으면 그대로). 10초가 지나면 기억을 지워, 나중에 다시 하는 연결·로그인 복귀는 또 돌려보낸다.
- 앱이 우리 주소를 탭으로 열 때는 브라우저를 정해 준다(정하지 않으면 앱이 자기에게 다시 보낸다).

## 3. 상태별 동작

| 상태 | 동작 |
| --- | --- |
| 앱이 꺼져 있음 | 다시 지은 주소로 웹을 연다. `meeting`·`rec`·`event`는 화면이 주소에서 읽지 않아 `phone-reopen.js`의 `openStartAddress`가 연다(웹 브라우저도 같음) |
| 떠 있음 | 알림과 같은 길 `openInPlace` → `KPTUAppNav.open`. 기록은 `phone-link-open.js`가 검색·연결 줄과 같은 라우터 길로 연다. 쓰던 글이 있으면 먼저 묻는다 |
| 로그아웃 | 누른 주소를 10분 기억했다가 로그인 복귀(`handoff`) 때 그 자리로 연다 |
| 잠금 화면 | 새로 켠 때는 PIN 뒤 원래 주소. 떠 있던 때는 PIN을 풀고 쓰던 화면으로 돌아온 뒤 연다(쓰던 글 물음을 거친다) |
| 맞지 않는 주소 | 꺼져 있었으면 첫 화면. 떠 있으면 아무것도 하지 않는다 |
| 같은 주소 두 번 | 1.5초 안이면 한 번만. 화면을 다시 만들거나 최근 앱 목록에서 열면 처음 눌렀던 주소는 버린다 |

## 4. 묻지 않고 바로 열리려면: 확인 파일 (아직 안 올림)

안드로이드는 각 호스트의 `https://<호스트>/.well-known/assetlinks.json`을 보고 앱을 확인한다. 세 호스트의 맨 위 경로는 Cloudflare Worker(`cloudflare/bokdoong-router.mjs`)가 답하고, 지금은 404다. GitHub Pages는 `/work/` 아래만 내보내므로 이 저장소 Pages 배포로는 올릴 수 없다. Worker 변경은 정지 지점이라 여기 적어 두고 멈춘다.

- 파일 내용(두 호스트 같음):

```json
[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"kr.or.kptu.work","sha256_cert_fingerprints":["D8:F9:DF:59:08:DC:48:2D:51:54:9F:BD:5E:DD:29:74:78:0A:51:31:7A:25:FC:CA:C2:F5:9B:3A:7D:0F:6F:29"]}}]
```

- 지문은 공개 릴리스 `phone-app-v0.5.64`의 `web2-phone-0.5.64.apk`에 든 서명 인증서에서 읽었다. 릴리스 workflow 요약의 'Signing certificate SHA-256'과 같은지 CC가 한 번 대조한다.
- 자리: `fetch()` 안, `http → https` 넘김 바로 다음(현황판 분기 앞).

```js
if (incoming.pathname === '/.well-known/assetlinks.json' && (host === WEB2_HOST || host === WORKON_HOST || host === 'work.bokdoong.com')) {
  return new Response(request.method === 'HEAD' ? null : ASSET_LINKS, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
}
```

- 안드로이드 11 이하는 매니페스트의 모든 호스트가 확인돼야 하므로 두 호스트에 함께 올린다.
- 파일이 없어도 폰에서 한 번 켜면 된다: 설정 → 애플리케이션 → WORK ON+ → 기본으로 설정(기본으로 열기) → 지원되는 웹 주소 추가 → 두 주소를 켠다. 메뉴 이름은 폰 판마다 조금 다르다.

## 5. 텔레그램 앱 안 브라우저

- 확인한 것: 텔레그램 안드로이드에는 설정 → 대화 설정 → 인앱 브라우저가 있고, 링크를 길게 눌러 다른 브라우저를 고르거나 사이트별로 인앱 브라우저에서 열지를 정할 수 있다([텔레그램 공식 글](https://telegram.org/blog/watch-apps-and-more/ko?ln=a), 2026-06-11).
- **확인하지 못한 것**: 인앱 브라우저가 켜져 있을 때 확인된 앱에 넘기는지. 텔레그램 소스(`Browser.java`)는 이 예약 세션의 저장소 접근 범위 밖이라 읽지 못했다. 공개 안내 글 하나는 넘기지 않는다고 적었지만([link.boo](https://link.boo/fix/telegram)) 소스로 확인한 사실이 아니다. 실기기로 본다.
- 넘기지 않으면 사용자가 인앱 브라우저를 끄거나, 그 목록에서 `workonplus.com`을 밖에서 열게 한다.
- 설정을 못 바꿀 때의 다른 길(만들지 않음): 열린 웹 화면에서 앱으로 넘기기. 장점은 텔레그램 설정이 필요 없는 것. 단점은 브라우저가 한 번 떴다 바뀌고, 누르지 않은 이동은 막힐 수 있고, 앱이 없는 폰·PC에서 가르는 규칙이 더 필요하고, 텔레그램 안에서는 로그인이 안 돼 있어 로그인 화면보다 먼저 넘겨야 한다.
