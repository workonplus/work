# 복둥닷컴 폰 앱 (안드로이드·갤럭시 전용)

설계: [docs/design/phone-app-v2.md](../docs/design/phone-app-v2.md). 지금은 단계 ③(홈 화면 위젯), 위젯 여러 개 ①(0.3.4)·②(0.3.5)·③(0.3.6), 당겨서 새로고침(0.3.7), 앱 스스로 업데이트(0.3.8), 사진 메뉴 폰 사진(0.3.9)까지다. 앱 안 [녹음](0.3.3~0.5.40)은 2026-12-09 사용자 결정으로 없앴다(녹음은 앱 밖에서만, 아래 '녹음' 절).

- 화면은 모두 `https://bokdoong.com/work/app/` 웹이다(0.5.73부터, BRAND-복둥닷컴. 0.5.17~0.5.72은 `workonplus.com`). 웹을 배포하면 앱을 다시 열 때 바로 반영된다.
- 앱 안 주소(`ShellRules.isInternalApp`, 시험으로 고정): `https` + 호스트 `bokdoong.com`·`workonplus.com`·`nojoplus.com`·`desk.bokdoong.com`·`work.bokdoong.com`·`workonplus.github.io`의 `/work/app/` 아래, 그리고 앞의 넷의 맨 앞 `/`. 새 주소가 아닌 것은 같은 경로·질의의 `bokdoong.com`으로 바꿔 연다(`movedToHome`·`HomeSwitch`). desk·work는 넘김(302) 기간 동안 안쪽으로 둔다. 그 밖(`bokdoong.com/p/` 같은 Web1 공개 페이지, 공유 짧은 주소 `bokdoong.com/s/…`, 공유 페이지 `work.bokdoong.com/work/share/`, `work`의 Web1)은 바깥 브라우저 탭으로 연다(설계 `docs/design/domain-move.md` 4.3절).
- 앱이 맡는 것: 시스템 바 색(웹 theme-color를 따라감), 뒤로가기(`window.KPTUNativeBack`), 로그인 복귀(`kptuwork://auth?handoff=` → 웹 `auth-handoff-client.js`), 바깥 링크(앱 위 브라우저 탭), 파일 선택, 새 버전 줄과 앱 스스로 업데이트(아래), 공유 받기(아래).
- 밖에서 누른 우리 웹 주소(요청 5180, github 판만): `https://workonplus.com/work/app/`·`https://work.bokdoong.com/work/app/`을 받아(0.5.73부터 `https://bokdoong.com/work/app/`도) `ShellRules.outsideLink`가 아는 칸만으로 다시 지은 주소를 연다. 로그인 값이 든 주소는 브라우저로 돌려보낸다. 떠 있으면 화면 안에서 옮긴다. 자세한 것은 [docs/design/phone-app-links.md](../docs/design/phone-app-links.md).
- 앱은 웹 화면의 토큰·업무 데이터를 따로 저장하지 않는다(위젯 세션의 새로고침 토큰 하나만 아래처럼 암호화해 둔다). 요청 권한은 인터넷과 사진 메뉴 '폰 사진'용 사진·동영상 읽기(아래, 0.3.9), 폰 알림·뒤에서 올리기용 알림·앞쪽 서비스(dataSync), 앱 스스로 업데이트용 '이 앱에서 설치 허용'(`REQUEST_INSTALL_PACKAGES`)·`UPDATE_PACKAGES_WITHOUT_USER_ACTION`(아래, WorkManager가 일반 권한 몇 개를 자동으로 더함). 백업·새 폰 옮기기에서 앱 저장 공간을 뺀다.
- 앱 ID `kr.or.kptu.work`, 는 옛 앱과 같다(설계 D2·D11). 이름은 "복둥닷컴"(0.5.73부터. 그전 "WORK ON+"·"웹2"). 옛 앱은 debug 키 서명이라 덮어 깔리지 않으므로 한 번 지우고 깐다.

## 공유로 바구니 넣기 (단계 ②)

- 다른 앱 [공유] → "복둥닷컴 노트로 보내기"(이름은 0.5.73부터, 노트로 넣는 것은 0.5.32부터. 그전 "업데이트(잊지 말기)로 보내기"·"웹2 정리함". 웹이 새 노트로 바로 넣는다)·"복둥닷컴 노트"·"복둥닷컴 할 일"(노트·할 일은 같은 화면의 activity-alias, 받기 길 하나). 글·링크(`text/plain`), 사진·파일 1개·여러 개(`SEND`/`SEND_MULTIPLE`).
- 앱은 받은 항목을 메모리에만 든다(`ShareIntake.kt`). 폰 저장소에 복사하지 않고, 앱을 닫으면 버린다. `content://`만 받는다.
- 저장 칸은 "복둥닷컴 저장한 글" 하나다(0.5.63부터. 옛 "WORK ON+ 저장"은 없앰, 글 `text/*`만). 공유로 들어오면 늘 넣은 곳의 화면으로 가고(쓰던 글이 있으면 그대로), 거기서 뒤로 한 번이면 공유하던 앱이다.
- "복둥닷컴 저장한 글"은 화면을 띄우지 않는다(0.5.63, 요청 4992): 그리지 않는 `ShareSaveActivity`가 글에서 주소·제목만 읽고 바로 닫히고(브라우저 그대로), `ShareSaveWorker`(WorkManager)가 위젯과 같은 앱 쪽 로그인(`WidgetHub.session`)으로 저장한 글 표에 한 줄 넣는다(소유자 RLS, 보내는 주소·본문은 `WidgetRules.allowed`·`ShareSaveRules.allowedBody`가 고정). 넣은 줄은 이어서 서버 `news-feed save_url`로 읽을 거리 기사에 잇는다(요약·시사점·번역이 열리게, 웹과 같은 길·같은 하루 한도, 안 되면 조용히 그만둠). 끝나면 토스트 "저장한 글에 넣었어요"·"이미 저장한 글에 있어요", 인터넷이 없으면 연결된 뒤 이어서, 끝내 안 되면 지우지 않고 두고 폰 알림 하나(알림을 꺼 두었으면 토스트) — 앱을 열면 웹이 다리 `share:failed`로 물어 알리고 다시 넣는다(`share:failed:done:<열쇠>`로 하나씩 지움, 30일 뒤 저절로 지움). 기다리는 글마다 공유할 때의 로그인 사람을 적어 그 사람의 로그인으로만 보낸다. 기다리는 주소·제목은 백업에서 빠지는 앱 전용 폴더(`noBackupFilesDir/share-save`)에 두고 끝나면 지운다. 로그에는 남기지 않는다.
- **앱 쪽 로그인은 웹 화면에 로그인한 사람과 같을 때만 쓴다**(`AccountGate`, 요청 4992). 웹(`runtime-client.js`)이 열릴 때와 로그인이 바뀔 때 `widget:user:<사용자 id>`·`widget:user:none`을 보내고, 다른 사람이거나 로그아웃이면 위젯·뒤에서 올리기·받기·빠른 쓰기·찾는 말·공유 저장이 `WidgetSession` 한 곳에서 막히며 폰의 열쇠를 지운다(인터넷 없이도, 서버 쪽 끝내기는 그다음). 뒤에서 하는 묶음은 맡긴 사람(`owner` 파일)의 것만 보내고 보인다.
- 앱을 쓰는 동안(`widget:ready`) 앱 쪽 로그인이 없으면 위젯 로그인과 같은 길(`widget:mint` → `auth-handoff widget_seal` → consume)로 조용히 미리 만든다. [위젯 로그아웃]을 직접 누른 사람은 하지 않는다. 저절로 만든 로그인만으로는 '폰 사진 찾는 말 만들기'가 돌기 시작하지 않는다(스위치를 직접 켜거나 위젯 로그인·뒤에서 올리기를 쓰면 지금처럼 돈다).
- 앱 쪽 로그인이 없거나 웹에 로그인한 사람과 같은지 모르거나 주소가 없는 글, 앱이 다듬지 않는 드문 주소(다른 포트·숫자 주소·한글 도메인 등)는 내보내지 않는 이름 `ShareToReadingOpen`으로 앱을 열어 아래 웹 길로 넣는다. 본문은 앱에서 저장한 글을 열 때 받는다('대기' 상태).
- 주소·제목을 다듬는 규칙은 웹(`app/share-intake-model.mjs`)과 앱(`ShareUrlRules.kt`)이 같고, 시험 자료 `tests/fixtures/share-url-cases.tsv`·`share-title-cases.tsv`를 두 쪽 시험이 함께 읽는다.
- 웹을 넣는 곳의 화면 주소(`ShellRules.shareHome`: `?view=reading`·`?view=tasks`·`?view=basket&pane=note` + `&share=<일회용 번호>`)로 열거나(이미 웹2 화면이면 `window.KPTUShareIntake.arrive`로 알리고 웹이 옮김) → 웹 `basket-share.js`가 바 색 다리(`KPTUAppShell`, 허용 Origin 최상위 화면만)로 `share:get:<번호>`를 보내 목록(이름·종류·크기·글)만 받는다.
- 파일 내용은 웹이 `__share/<번호>/<순번>`을 fetch하면 앱이 `shouldInterceptRequest`(서비스 워커 요청 포함)로 가로채 흘려준다. 서버로 나가지 않는다. 항목마다 한 번만 열리고, 다 열리거나 `share:done`이면 번호를 버린다.
- 공유가 들어오면 확인 줄·[넣기] 없이 바로 넣는다(SHARE-바로넣기, 2026-10-30). 저장은 웹 바구니 기존 길 그대로(`basket-upload.js` → `basket-files`, 글만은 `app_notes`). 앱은 토큰을 보지 않는다. 결과는 위쪽 작은 알림 "정리함에 넣었어요 [메모 달기] [되돌리기]", 실패하면 "넣지 못했어요 [다시]"(웹 메모리의 파일로 다시 보냄, 폰에 따로 남기지 않음). 앱 쪽 바뀐 것은 없다(`share:back` = 앱을 뒤로 보냄 — 홈의 마지막 뒤로와 공유로 온 자리의 뒤로에서 웹이 보낸다).

## 홈 화면 위젯 (단계 ③)

설계: [docs/design/phone-widget-auth.md](../docs/design/phone-widget-auth.md) 10절, 사용자 결정 W-D1~W-D5(모두 추천안).

- 지금 남은 위젯(2026-11-22 S68-13): 빠른 쓰기·한 칸·이번 주. '지금'(다음 일정)·'아스날' 위젯은 쓰지 않아 지웠다(사용자). 두 위젯만 읽던 처리 전 후보(`app_todo_candidates`)·아스날 경기 파일 주소도 위젯 허용 목록에서 뺐다. 아래 절의 두 위젯 설명은 지난 기록이다.

- '웹2 오늘' 위젯(홈 화면 전용): 오늘 일정(서울 0시~24시)·할 일(기한 오늘·지난 것) 몇 줄, [＋바구니], [↻]. 줄을 누르면 앱의 달력·할 일 화면, 바구니는 `?view=basket`.
- 위젯 로그인(W-D1): 위젯 [로그인] 줄 → 내보내지 않은 `WidgetLoginActivity`가 메모리 표시(10분·한 번)를 세움 → 단계 ①과 같은 로그인 주소 → 돌아온 코드를 앱이 만든 확인 값(메모리에만, 10분·한 번)과 함께 `auth/v1/token?grant_type=pkce`에 낸다. 번호(`reason`)가 `widget-`으로 시작하는 것만 앱이 받고, 그 밖(웹 로그인)은 웹 화면으로 넘긴다(설계 22절. 0.5.64까지는 봉인을 `auth-handoff` `consume`).
- 위젯 자동 로그인(0.3.2, 설계 12절): 앱 웹 화면이 로그인돼 있으면 그 화면(`app/phone-widget-auth.js`)이 `auth-handoff` `widget_seal`로 같은 사용자의 새 세션 봉인만 받아 다리(`widget:ready`→`widget:mint:<앱이 만든 확인 값의 지문>`→`widget:handoff:`)로 넘기고, 앱이 확인 값과 함께 `auth-handoff` `consume`으로 위젯 세션을 만든다(구글 화면 없음). 웹이 로그아웃·실패·시간 초과면 구글 로그인 탭(대체 길)을 화면이 앞에 나온 뒤 연다(`WidgetLoginFlow`).
- HTTP 도구는 OkHttp. 자바 표준 `HttpURLConnection`은 Origin 머리글을 소리 없이 버린다(`WidgetHttpTest`가 둘 다 확인).
- 토큰: 새로고침 토큰은 Android Keystore AES-GCM 키로 암호화해 `noBackupFilesDir/widget_session.bin` 하나에(`KeystoreVault.kt`), 접근 토큰은 메모리에만. 위젯 내용은 폰에 저장하지 않는다(W-D2, 마지막 그림은 프로세스 메모리에만). 자동으로 끊지 않는다(W-D3).
- 갱신: WorkManager 고유 작업(30분 주기 + 지금 한 번, 같은 이름은 KEEP), 토큰 갱신은 `WidgetSession` 잠금 하나, 새 토큰을 먼저 저장한 뒤 사용. 400·401·403은 열쇠 삭제 → [로그인] 줄, 네트워크·5xx·429는 그대로 두고 다음 갱신.
- 위젯이 부르는 주소는 아래 목록뿐(0.3.6에서 텔레그램·아스날 읽기 넷이 더해짐, 아래 '텔레그램·아스날' 절. `WidgetRules.allowed`, 시험으로 고정): `auth-handoff`(POST), `auth/v1/token?grant_type=refresh_token`, `auth/v1/token?grant_type=pkce`, `auth/v1/logout?scope=local`, `google-calendar?action=events`(GET), `google-tasks?action=overview`(GET), `rest/v1/app_todo_candidates?status=eq.open&select=source_kind,summary&order=created_at.desc&limit=100`(GET, 0.3.5).
- 끊기(W-D5): 웹 내 프로필 '계정' 칸의 [위젯 로그아웃](앱에서만 보임, `app/phone-widget-line.js`) → 다리 `widget:logout` → `logout?scope=local` + 파일·키 삭제. 앱 지우기, PC 웹 로그아웃(모든 세션이면 위젯도 끊김, 실기기 확인 필요)도 끊는다.
- WorkManager가 매니페스트에 일반 권한(`WAKE_LOCK`·`ACCESS_NETWORK_STATE`·`RECEIVE_BOOT_COMPLETED`·`FOREGROUND_SERVICE`)을 자동으로 더한다. 사용자에게 묻지 않는 권한이고 데이터 접근을 넓히지 않는다.

## 위젯 여러 개 (0.3.4, WIDGET-여러개 ①)

- '웹2 빠른 쓰기'(4×1): [할 일] [노트] [사진]. '웹2 한 칸'(1×1): 놓을 때 기능 하나를 고른다(노트 추가·할 일 추가·사진 올리기). 옛 판에서 [녹음]을 골라 둔 칸은 '선택' 칸으로 바뀌고, 누르면 다시 고른다. 같은 위젯을 여러 개 놓아 각각 다른 기능을 둔다. 꾹 눌러 다시 고를 수 있다(안드로이드 12+).
- 두 위젯은 서버를 읽지 않는다(위젯 세션·`WidgetRules.allowed` 목록 그대로, 갱신 작업 없음). 칸을 누르면 앱 화면만 연다. 어디로 여는지는 `WidgetActions.target`(시험으로 고정).
- [할 일]·[노트]: 웹2 상단 [+ 추가]와 같은 쓰기 창(`app/phone-widget-write.js` → `KPTUQuickWrite`). 웹2가 떠 있으면 다리 `write:open:<종류>`로 창만 열고(화면을 다시 불러오지 않음, 웹이 `write:hello`로 준비를 알림), 아니면 `?write=<종류>`로 연다(웹이 읽고 주소에서 지움).
- [사진]: 내보내지 않은 `PhotoPickActivity`가 사진 고르기(여러 장)·카메라를 띄우고, 고른 사진을 공유 받기와 같은 길(`ShareIntake`, SHARE-바로넣기)로 정리함에 바로 넣는다. 저장소·카메라 권한 없음. 카메라 사진은 카메라 앱이 사진첩 `Pictures/노조+`에 저장하고, 찍지 않고 닫으면 빈 자리를 지운다.
- 한 칸 위젯이 고른 기능은 앱 전용 설정 파일 `widget_one`(위젯 번호 → 기능 이름, 백업 제외)에만 둔다. 위젯을 지우면 그 줄도 지운다.
- 색: 앱 아이콘 톤(종이색 #F2EFE6 바탕·남색 #3B4A6B), 어두운 모드는 `values-night`. 폴드 접음·펼침: 빠른 쓰기는 가로로 늘고 줄며, 한 칸은 크기 고정.

## 오늘 손보기·이번 주 (0.3.5, WIDGET-여러개 ②)

- '웹2 오늘' 맨 아래 '챙길 것 n · 나한테 온 요청 n' 줄(건수만, 누르면 정리함). 웹 `inbox-count.js`와 같은 규칙(처리 전 후보 중 이미 할 일이 된 제목은 빼고, 텔레그램 후보를 '요청'으로 셈). 읽기는 허용 주소 하나 `rest/v1/app_todo_candidates?status=eq.open&select=source_kind,summary&…`(GET, 기존 소유자 RLS). 후보 표가 없으면(404) 0, 다른 실패면 줄을 숨긴다.
- '웹2 이번 주'(4×2): 이번 주(월~일, 서울) 중 오늘부터 일요일까지 일정 8줄까지. 지난 날 시작해 오늘까지 이어지면 '계속'. 줄을 누르면 앱 달력의 그 날(`WIDGET_DAY` → 웹 `?view=calendar&day=` 또는 다리 `day:open:`, 달력 `showDay`).
- 갱신은 오늘·이번 주가 같은 WorkManager 작업 하나(30분 + 지금 한 번), 읽기도 `WidgetSession.readList` 한 번에 묶는다. 위젯을 모두 지우면 작업을 끈다.
- 이번 주 일정 읽기는 오늘 위젯과 같은 `google-calendar?action=events` 모양이라 허용 주소 규칙이 그대로 받는다.

## 위젯 다시 기획 (APP-위젯다시)

- '웹2 오늘'·'웹2 텔레그램' 위젯은 코드째 지우고 '웹2 지금'(4×2·2×2)으로 합쳤다. 4×2: 다음 일정 크게(시각·제목·남은 시간) + 그다음 한 줄 + 처리할 것 세 줄(나한테 온 요청·챙길 것·오늘 기한 할 일). 2×2: 다음 일정 + 요청·챙길 것 숫자 두 칸. 텔레그램 읽기 주소(`app_my_features`·`app_feed_*`)는 허용 목록에서 뺐다.
- '이번 주'(4×2·4×1): 요일 칸 7개(일정 수·첫 일정, 오늘은 먹색 칸). 4×2는 ‹ ›로 앞뒤 주, 요일 칸을 누르면 아래 목록이 그 날 일정·할 일 전부(시간순, 위젯 안 스크롤, 안 고르면 오늘)로 바뀐다(S68-51, '몰린 날' 요약 없앰). 0.5.27(S69-07, 시안 B): 목록 끝 '가장 큰 일 D-n'·보고일 줄을 없앴고, 머리 줄은 날짜만, 일정(시각 + 제목) 아래 가는 줄 + 회색 머리 '할 일 n', 할 일 줄은 앞에 빈 네모 + 제목(`WidgetWeek.dayRows`). 할 일 0개면 머리·줄 없음.
- 빠른 쓰기(4×1·2×1)는 칸을 꽉 채운 큰 단추. 크기별 그림은 안드로이드 12+에서 `RemoteViews(Map<SizeF, RemoteViews>)`(`HomeWidgets.sized`), 그 아래는 큰 그림 하나.
- 갱신 작업 이름은 `widget-periodic`·`widget-now`(작업 클래스 `WidgetWorker`). 옛 이름(`today-widget-*`)은 새 판에서 지운다.

## 텔레그램·아스날 (0.3.6, WIDGET-여러개 ③ — 텔레그램 위젯은 APP-위젯다시에서 지움)

- '웹2 텔레그램'(4×2, 운영자 전용): 머리 '새 소식 n · 요청 n'(오늘 중요한 소식 수·텔레그램 '나한테 온 요청' 수) + 어제·오늘 최근 방 세 곳(방 이름 · 한 줄). 줄을 누르면 앱 텔레그램 화면의 그 방·그 날(`WIDGET_TG` → 웹 `?view=telegram&tg_room=&tg_day=` 또는 다리 `tg:open:`, `KPTUTelegramFeed.show`).
- 내용은 서버 허용표(`private.app_workspace_has_feature`)를 쓰는 기존 RLS만 준다. 위젯은 내 기능 목록(`rpc/app_my_features`, GET)에 telegram이 없으면 '이 기능 없음'만 그린다(누를 곳·새로고침 없음).
- '아스날'(2×1): 다음 경기(자료가 있으면)·지난 경기 결과. 자료는 앱 아스날 화면과 같은 공개 정적 파일 `app/arsenal/matches.js`를 로그인 없이(토큰 없이) 같은 갱신 작업 안에서 6시간에 한 번만 받는다(`WidgetSession.readPublic`, 이 주소 하나만). 지금 파일에는 끝난 경기만 있어 '다음 경기 자료 준비 중'으로 보인다. 점수가 없고 날짜가 오늘 이후인 줄(선택 `"kickoff":"HH:MM"` 서울 시각)이 생기면 그 줄을 다음 경기로 쓴다.
- 허용 주소 추가(GET만, 시험으로 고정): `rpc/app_my_features`, `app_feed_days?source=eq.telegram&day=eq.<날짜>&select=day,kept_count,room_count`, `app_feed_items?source=eq.telegram&hidden_at=is.null&day=gte.<날짜>&select=room_key,room_label,title,summary,day,occurred_at&order=occurred_at.desc&limit=40`, `bokdoong.com/work/app/arsenal/matches.js`(토큰 없음).

## 당겨서 새로고침 (0.3.7, APP-당겨서새로고침)

- 웹 화면을 `SwipeRefreshLayout`(동그란 표시)이 감싼다. 손가락을 댈 때마다 당기기를 끄고, 웹2 화면(`app/phone-pull-refresh.js`)이 그 손가락에 다리 `pull:on`을 보낼 때만 받는다(`ShellRules.pullReady`). 웹은 화면 맨 위가 아니거나, 포스트잇 판·열린 창(아래에서 올라온 창 포함)·메뉴, 내려가 있는 칸 안 스크롤 목록, 글 쓰는 중이면 `pull:off`.
- 옆으로 가는 손가락은 당기기가 아니다(S68-59, 0.5.26): 처음 touchSlop을 넘은 순간 가로가 세로보다 크면 그 손가락은 끝날 때까지 가로채지 않는다(`ShellRules.pullAxis`, `PullRefreshLayout.onInterceptTouchEvent`). 전에는 오른손 엄지로 줄을 왼쪽으로 밀 때 손끝이 조금 아래로 내려가는 것을 당기기로 보고 손가락을 웹에서 빼앗아, 맨 위에서 목록 줄 왼쪽 밀기가 끊겼다. 웹도 옆으로 가는 손가락에 `pull:off`를 한 번 더 보낸다(옛 앱 대비).
- 당기면 앱이 웹에 `KPTUPullRefresh.run()`을 묻는다. 저장 안 한 글이 있으면 웹이 새 버전 안내 [새로고침]과 같은 확인(`KPTUReloadGuard`, `version-notice.js`)으로 먼저 묻고, 같은 주소로 다시 연다. 웹 다리가 없는 웹2 화면은 앱이 같은 주소를 다시 연다. 다리는 기존 허용 Origin 최상위 화면 규칙 그대로.

## 설치·업데이트 (0.3.8, APP-스스로업데이트)

처음 설치: GitHub 릴리스 `phone-app-v<버전>`의 `web2-phone-<버전>.apk`를 폰 브라우저로 받아 누른다. **0.3.7 이하에서 0.3.8로는 마지막으로 한 번 브라우저로 받아 설치한다**(0.3.7 이하는 앱 안 설치 기능이 없다). 0.3.8부터는 다음 판을 앱이 스스로 받는다.

- 확인: 앱을 열 때 공개 릴리스 목록(로그인·토큰 없음)에서 지금보다 새 판을 찾는다(`UpdateRules.pick`). S68-15: 앱을 닫지 않고 다른 앱에 다녀와도(onResume) 마지막 확인에서 10분이 지났고 확인 중이 아니면 다시 찾는다(`UpdateRules.shouldCheck`, 같은 판이면 받기를 다시 시작하지 않음 `UpdateRules.sameRelease`). 초안·미리보기, 다른 저장소·다른 태그 자산, 크기 0·64MB 넘는 자산은 뺀다.
- S69-34(0.5.28): 웹 계정 메뉴 '앱 정보' [업데이트 확인]이 다리 `update:check`로 같은 확인을 바로(간격 무시) 부른다. 답은 `update:new:<버전>`·`update:latest:<지금 버전>`·`update:busy`·`update:fail`(`UpdateRules.answer`). 새 판이면 위쪽 줄도 다시 보이고, 웹 [받기]는 `update:get`(위쪽 줄 단추와 같은 일). 플레이 판은 스스로 받지 않고 플레이 스토어의 이 앱 페이지를 열고 `update:store`로 답한다.
- 받기(`AppUpdater`): 앱 전용 공간 `noBackupFilesDir/update/web2-phone-<버전>.apk`에 받는다. 첫 주소는 `https://github.com/workonplus/work/releases/download/phone-app-v<버전>/…apk`만, 넘김(302)은 자동으로 따라가지 않고 한 번씩 허용 목록(`objects.githubusercontent.com`·`release-assets.githubusercontent.com`, https·기본 포트)만 따라간다(5번까지). 받는 동안 릴리스 정보의 크기를 넘으면 멈추고, 다 받으면 크기·sha256(릴리스 `digest`가 있을 때)을 맞춘다.
- 확인(설치 전): 받은 APK를 `PackageManager`로 열어 앱 ID `kr.or.kptu.work`, 버전 이름 = 릴리스 버전, 버전 번호 > 지금, 서명 인증서 SHA-256 묶음 = 지금 앱 서명(`UpdateRules.sameSigner`)을 본다. 설치 직전에 한 번 더 본다.
- 처음 한 번 '이 앱에서 설치 허용': 위쪽 줄 '처음 한 번 설치 허용 필요 [허용하기]' → 안내 창(1. [설정 열기] 2. '이 출처 허용' 켜기 3. 뒤로가기) → 설정 화면(`ACTION_MANAGE_UNKNOWN_APP_SOURCES`, 이 앱 자리)이 바로 열린다. 돌아오면 이어서 설치한다.
- 설치: `PackageInstaller` 세션. 안드로이드 12+는 `setRequireUserAction(USER_ACTION_NOT_REQUIRED)`로 확인 없이 업데이트를 청한다. 시스템이 확인을 원하면(첫 번째 앱 안 업데이트는 설치한 곳이 브라우저라 보통 확인 한 번) 알림 [업데이트] 한 번(화면에서 [지금 업데이트]를 눌렀으면 바로 확인 창). 앱이 스스로 설치한 뒤부터는 확인 없이 될 수 있다(실기기 확인 필요).
- 언제: 화면을 쓰는 중에는 앱을 닫지 않는다. 위쪽 줄 '준비됨 [지금 업데이트]'를 누르거나, 앱이 뒤에 10분 머물면(WorkManager, 앞에 오면 취소) 설치한다. 로그인 탭·파일 고르기·카메라로 잠깐 뒤에 가는 사이에는 설치하지 않는다.
- 상태: 받는 중·설치 중은 알림줄 한 줄('웹2 0.3.9 받는 중'·'설치 중', 알림 권한이 없으면 위쪽 줄만). 새 판으로 바뀌면 받은 파일을 지우고 '웹2 <버전>로 업데이트했어요'(`MY_PACKAGE_REPLACED`).
- 실패: 주소·넘김·크기·sha256·앱 ID·버전·서명 중 하나라도 어긋나거나, 설치가 실패·취소되면 예전처럼 위쪽 줄 [받기](브라우저로 APK 주소).

## 사진 메뉴 폰 사진 (0.3.9, PHOTO-출처 ①)

- 사진 메뉴 위 줄 오른쪽 출처 아이콘 중 [폰 사진](폴더 모양)은 이 앱에서만 보인다. 웹(`app/phone-photos.js`)이 다리로 `photos:hello`를 보내 앱이 `photos:state:{"access":"full|partial|none","key":…,"trash":…}`로 답해야 보인다(웹 브라우저·0.3.8 이하 앱은 아이콘 없음).
- 처음 한 번 [사진 접근 허용](`photos:ask`): 안드로이드 13+는 `READ_MEDIA_IMAGES`·`READ_MEDIA_VIDEO`, 14+는 '고른 사진만'(`READ_MEDIA_VISUAL_USER_SELECTED`, 부분 허용)도 함께 묻는다. 12 이하는 `READ_EXTERNAL_STORAGE`(32까지만 선언). 부분 허용이면 화면에 '고른 것만 보여요 [더 고르기]'. 설정에서 바꾸고 돌아오면 앱이 상태를 다시 알린다.
- 목록·그림: 웹이 `./__phone/<열쇠>/page|ids|months|days|thumb/<번호>|media/<번호>`를 fetch·`<img>`로 부르면 앱이 가로채(`PhoneMedia.serve`, 서비스 워커 요청 포함) MediaStore에서 답한다. 서버로 나가지 않고, 사진·목록을 저장하지 않는다(목록은 메모리 30초, 작은 그림 320·큰 그림 1600은 그때그때 `loadThumbnail`). 열쇠는 앱 프로세스마다 새 무작위 값이고 허용 Origin 최상위 화면 다리에만 준다. 주소·열쇠·값 규칙은 `PhoneMediaRules`(JVM 시험).
- 지우기: `photos:trash:<번호들>` → 안드로이드 11+ `MediaStore.createTrashRequest`(시스템 확인 창, 폰 휴지통 30일) → `photos:trashed:{"ok":…,"count":…}`. 10은 지우기 없음.
- 별표·앨범은 웹2 서버에 출처 'phone'·열쇠 `ms:<MediaStore 번호>`로만 둔다(사진 파일은 올리지 않음, DB 20261030230000). 사진 이름·내용은 로그에 쓰지 않는다.
- 편집(0.4.6, PHOTO-갤러리편집): 크게 보기 [편집] → `photos:edit:{"id"}`(폰 사진) 또는 `photos:edit:{"name","size","taken"}`(원드라이브·구글 드라이브 사진 — 같은 사진이 폰에 있으면 그것). 앱이 `ACTION_EDIT`(content URI + 읽기·쓰기 허락, 앱이 쓰기 권한 없는 사진이면 읽기만)로 삼성 갤러리(`com.sec.android.gallery3d`)를 열고, 없으면 '편집할 앱' 고르기 창. 돌아오면 사진첩 세대 번호로 바뀌었는지 `photos:edited:{"ok","changed","error"}`로 알린다. 폰에 없으면 웹이 기존 '원본 받기' 길로 받은 바이트를 `photos:save:begin|part|end|cancel`로 넘겨 `Pictures/노조+`에 한 장 저장한 뒤 편집한다(60MB까지, 그림만). 규칙은 `PhotoEditRules`(JVM 시험). 다른 앱에서 들어오는 편집 의도는 받지 않는다(`<queries>`만 더함).
- 폰으로 되돌리기(0.4.11, S48-17 PHOTO-지우기두갈래): 상태에 `restore:true`. 웹이 `photos:save:begin`에 `"dir"`(원래 폰 폴더 상대 경로)·`"taken"`(원래 찍은 시각 ms)을 붙이면 그 폴더에 `DATE_TAKEN`을 붙여 넣는다(보이게 한 뒤 한 번 더 적음). 동영상도 받는다(Video 모음, 500MB까지). 사진첩이 받지 않는 맨 위 폴더(`Android/media`·`Download` 등)면 `Pictures/노조+`(동영상 `Movies/노조+`). 규칙은 `PhotoEditRules.restoreDir`(JVM 시험).
- 공유(0.4.7, PHOTO-폰앱공유): 앱 화면(WebView)에는 `navigator.share`가 없어, 웹 [공유](`app/app-share.js`)가 다리 `out:*`로 넘긴다. `out:hello` → `out:state:{"v":1}`(답이 없으면 옛 앱). `out:start:{"count"}` → 장마다 `out:phone:<번호>`(폰 사진·동영상: 그 MediaStore content URI 그대로, 복사 없음) 또는 `out:begin:{"name","mime","size"}`·`out:part:<base64>`·`out:end`(원드라이브·구글 드라이브: 웹이 받은 그림 바이트를 앱 캐시 `share-out/`에 한 장씩, `FileProvider` `kr.or.kptu.work.shareout`로만 넘김) → 걸음마다 `out:ack:{"ok","step","error"}` → `out:go` = `ACTION_SEND`(한 장)·`ACTION_SEND_MULTIPLE`(여러 장, 20장·한 장 60MB·합계 200MB까지)을 고르기 창으로 → `out:sent:{"ok","error"}`. 받는 앱에는 그 URI의 임시 읽기 허락만 준다. 새 묶음을 시작하면 앞 묶음 캐시 파일을 지운다. 권한 추가 없음(provider는 내보내지 않음). 규칙은 `ShareOutRules`(JVM 시험).

## 녹음 (0.3.3~0.5.40, 2026-12-09 사용자 결정으로 삭제)

- 앱 안 녹음(사업 보고 [녹음], 녹음 앞쪽 서비스·알림줄, 홈 위젯 [녹음] 칸, 웹과의 `rec:` 다리·`__rec` 가로채기, 마이크·앞쪽 서비스(마이크) 권한)은 0.5.41에서 없앴다. 녹음은 앱 밖(폰 녹음 앱 등)에서만 한다.
- 이미 서버에 올라간 녹음·받아쓴 글·회의 기록은 그대로다(서버 쪽은 바꾸지 않음). 옛 판이 앱 전용 공간(`noBackupFilesDir/rec/`)에 남긴 못 올린 조각은 지우지 않고 그대로 두며(앱을 지우면 함께 사라짐), 옛 '녹음' 알림 종류만 폰 설정에서 지운다.

## 걷기 숫자 가져오기 (0.5.61, HLTH-걷기 — 요청 4321번)

설계: [docs/design/health-steps.md](../docs/design/health-steps.md). 결정 D3(지금은 앱 열 때만).

- **걷기는 삼성 헬스 것만, 달리기는 가민 것만(0.5.66, 2026-12-26 사용자 결정, 설계 13절)**: 걷기는 **걸음 수만** 읽고 보낸다(거리·운동 시간 없음). 합계 묻기에 삼성 헬스(`HealthRules.SAMSUNG`)만 거르고, 다른 앱만 있는 날은 0으로 보낸다. 0인 날에만 옛 기준(모든 앱) 걸음을 `was`로 붙여, 웹이 전에 저장한 다른 앱 걸음을 가려 비운다.
- 앱은 Health Connect(안드로이드 공용 건강 자료함)에서 **읽기만** 한다: `READ_STEPS`(걷기)·`READ_DISTANCE`·`READ_EXERCISE`(달리기) 셋. 걷기가 거리·운동을 읽지 않게 된 뒤에도 달리기에 필요해 묶음을 그대로 둔다(이미 허용한 폰에 다시 묻지 않음). 쓰기·뒤에서 읽기·옛 기록 읽기 권한은 없다(`HealthRulesTest`·`check-flavor-manifests.py`가 지킴). 삼성 헬스와 직접 붙지 않는다.
- 웹 꾸준히 '걷기' 카드가 다리로 묻는다(`HealthRules`, 다리 `health:`): `health:state`·`health:ask`(사용자가 [허용]을 누를 때만 권한 화면)·`health:get:<시작일>:<끝일>`(최대 31일, 오늘까지, 30일 전까지)·`health:settings`·`health:install`. 답은 `health:state:<상태>`·`health:days:<JSON>`·`health:none:<이유>`.
- 걷기 읽기는 날짜별 걸음 합계 묻기(`aggregateGroupByPeriod`)만. 자료가 없는 날은 Health Connect가 빼고 주므로 앱이 0으로 채운다. 숫자는 폰에 저장하지 않고 다리 글로만 넘긴다. 서버 저장은 웹의 로그인 세션이 한다(앱은 토큰을 보지 않음).
- 권한 설명 화면(`HealthRationaleActivity`, 13 이하 `ACTION_SHOW_PERMISSIONS_RATIONALE`·14 이상 `VIEW_PERMISSION_USAGE`)은 개인정보 처리방침 건강 절을 연다.
- 달리기(HLTH-달리기, 설계 `docs/design/health-runs.md`): `health:runs:<시작일>:<끝일>` → 달리기·러닝머신 운동 기록만 읽어 `health:runs:{"runs":[{"d","start","sec","m","app"?}]}`(못 읽으면 `{"none":"이유"}`). 새 권한 없음(운동·거리 둘 다 허용돼야 함). 가민 커넥트가 넣은 것만 넘긴다(0.5.66~, 삼성 헬스가 저절로 잡은 달리기는 넣지 않음). 표시 ` KPTUHealth/2` 이상, 0.5.66부터 ` KPTUHealth/3`.
- 웹은 사용자 에이전트의 ` KPTUHealth/1` 이상 표시로 가져오기를 할지 안다. 플레이 판은 권한을 빼고(`src/play`) `BuildConfig.HEALTH=false`라 표시가 없다(건강 앱 신고서 전).
- 실기기 확인 필요(D4): 삼성 헬스 → 설정 → Health Connect 연결이 켜져 있는지, 워치 걸음이 넘어오는지.

## 말로 남기기 (0.5.58, REC-말로남기기 — 요청 #4213)

- 빠른 쓰기 위젯 4×1 맨 끝 [말] 칸, 한 칸 위젯 고르기 '말로 남기기', 앱 아이콘을 꾹 누르면 나오는 바로가기 '말로 남기기'.
- **직접 끌 때까지 듣기**(요청 #5457, github 판): 웹2 '말로 남기기' 창이 열리고 앱이 안드로이드 받아쓰기(`SpeechRecognizer`)로 듣는다. 조용해서 끝나면 바로 이어 듣고, [그만]·[넣기]·창 닫기로만 끝난다(`VoiceFlow` 규칙 · `VoiceLive` 부품). 다리 모양의 기준은 `docs/design/voice-day-record.md` 11-3절.
  - 차례: 기기 안 받아쓰기(안드로이드 12+, 되면) → 폰의 받아쓰기 서비스. 안드로이드 13+는 나눠 듣기(segmented session)를 먼저 부탁한다.
  - 듣기는 늘 웹 창이 시작한다(위젯·바로가기는 창을 열어 달라고 하고 기다림, 8초가 넘거나 옛 웹이면 시스템 받아쓰기 창). 앱이 뒤로 가거나 화면이 꺼지면 멈추고 받은 글은 창에 남는다. 듣는 동안만 화면이 저절로 꺼지지 않는다.
  - 마이크 권한은 [말]을 처음 누를 때만 묻고, 거절하면 시스템 받아쓰기 창으로 받는다. 웹 화면의 마이크 요청은 영어 말하기만 허락한다(아래 절).
- **앱은 녹음하지 않는다**(2026-12-09 '녹음은 앱 밖에서만' — 녹음 파일에 대한 결정, 그대로). 소리를 파일로 만들거나 저장하거나 보내지 않고, 녹음 부품(`MediaRecorder`·`AudioRecord`)·뒤에서 듣는 서비스가 없다(시험이 지킴). 폰의 소리 크기도 건드리지 않는다.
- 플레이 판·옛 웹은 폰의 받아쓰기 창(시스템 앱)을 한 번 띄운다(`BuildConfig.VOICE_LIVE=false`, 마이크 권한 없음). 받은 글만 웹2 창으로 넘긴다(`VoiceRules`, 다리 `voice:`).
- 글은 메모리에만 있고 주소·로그·폰 저장소에 남기지 않는다. 받아쓰기 창이 없는 폰은 같은 창이 자판으로 열린다(`voice:none`).
- 웹 홈 [말] 단추는 웹뷰 사용자 에이전트의 ` KPTUVoice/1`(이어 듣는 판은 `/2`) 표시가 있는 판에서만 처음부터 그린다.

## 웹 화면에 마이크 빌려 주기: 공부 › 영어 말하기 (0.5.74)

- 0.5.73까지는 웹 화면의 마이크 요청(`onPermissionRequest`)을 모두 거절해 영어 말하기가 폰 앱에서 막혀 있었다. 이제 `WebMic`이 조건(`MicRules`, JVM 시험 `MicRulesTest`)에 맞을 때만 허락한다.
- 조건: github 판 · 출처가 정확히 `https://bokdoong.com` · 맨 위 화면이 그 주소의 앱 화면 · 소리(`RESOURCE_AUDIO_CAPTURE`) 하나만 청함 · 앱이 앞에 있음 · 통화나 말로 남기기가 마이크를 쓰지 않음. 카메라·여러 가지를 함께 청한 것·다른 주소·플레이 판은 거절한다.
- 안드로이드 마이크 권한이 없으면 그때 묻는다. 묻는 동안 화면이 바뀌거나 요청이 취소되거나 앱이 사라지면 거절로 끝내고, 허락한 뒤에는 앱이 앞에 돌아왔을 때 조건을 다시 본다.
- 다리 `mic:`: 웹 → 앱 `mic:hello`·`mic:done`·`mic:state`·`mic:settings`, 앱 → 웹 `mic:away`·`mic:state:on|ask|blocked|busy`. 뒤로 가기(`onPause`)·전화 받음(안드로이드 12+)·말로 남기기 시작이면 `mic:away`를 보내 바로 놓게 한다. 쥔 동안만 화면이 저절로 꺼지지 않는다.
- `MODIFY_AUDIO_SETTINGS`(묻지 않는 일반 권한)는 웹뷰가 `RECORD_AUDIO`와 함께 요구한다. 없으면 크로미움이 'No audio device will be available for recording'으로 본다.
- 앱 코드가 소리를 받거나 저장하지 않는 것은 그대로다(2026-12-09 '녹음은 앱 밖에서만'은 업무 녹음에 대한 결정). 웹은 사용자 에이전트 ` KPTUMic/1`로 이 판을 안다.

## 이 폰 → 클라우드 업로드를 뒤에서 (0.5.57, APP-뒤에서올리기 ② — 요청 #4226 ②)

- [파일]에서 이 폰 파일을 원드라이브·구글 드라이브로 복사·옮기기하면, 웹 화면이 파일을 읽어 보내는 대신 '무엇을 어디로'(폰 파일 경로·크기·받을 클라우드 폴더 id)만 앱에 넘긴다(다리 `up:put`, `BackPutRules`). 앱을 나가도·화면을 꺼도·앱이 닫혀도 끝까지 올린다.
- 같은 '뒤에서 올리기' 작업(`BackUploadWorker`, WorkManager 앞쪽 작업 dataSync, 같은 알림 자리 '파일 3/12 클라우드로 올리는 중')이 위젯 세션으로 서버 입구 `cloud-files`의 `upload_open`·`upload_resume`·`upload_progress`·`upload_done`(웹 화면이 쓰는 그대로, 네 모양만 `WidgetRules.allowedParts`)을 부르고, 서버가 열어 준 그 클라우드의 이어 올리기 주소에 서버가 정한 조각(5MB)씩 직접 보낸다(`WidgetHttp.put`).
- 이어 올리기 주소는 서버 `safeUploadUrl`과 같은 주소 규칙만 따라가고(`BackPutRules.isUploadUrl`), 로그인 머리글·apikey를 싣지 않는다. 다시 걸리면 같은 서버 줄로 `upload_resume`이 '클라우드가 받은 곳'부터 잇는다. 서버가 클라우드에 물어 맞춘 뒤(`upload_done`)에만 '올림'.
- 폰 원본은 앱이 지우지 않는다. 옮기기는 다 끝난 묶음 상태(`up:pjob`의 `moved`)를 [파일] 화면이 보일 때 지금 길(폰 휴지통, 사진·동영상은 안드로이드 확인 창)로 보내고 `up:pseen`으로 기록을 지운다.
- 폴더째(이 폰 폴더 → 클라우드): 화면이 클라우드 폴더·하위 폴더를 먼저 만든 뒤 안의 파일을 파일마다 받을 하위 폴더 id(`to`)와 함께 한 묶음으로 넘긴다(200개까지, 넘으면 지금 길). 옮기기는 `whole` — 하나라도 못 올리면 `moved`를 비워 폰 원본을 모두 둔다.
- 묶음 기록은 앱 전용·백업 제외 폴더 `back-put/`(바이트 없음, 경로·크기·서버 줄 id만), 3일 뒤 지운다. 한 번에 200개, 한 파일 2GB(200MB 넘으면 화면에서 [그래도 업로드]를 고른 것만). 권한·서버·DB·Edge 변경 없음. JVM 시험 `BackPutTest`.

## 줄 손잡이 자리를 뒤로가기 제스처에서 빼기 (0.5.52, EDGRIP2 — 요청 #4326)

- 노트 편집기 줄 손잡이(폰 화면 양쪽 끝)를 누르려다 안드로이드 뒤로가기 제스처(가장자리 밀기)가 먼저 걸리지 않게, 웹2 화면이 알려 주는 손잡이 사각형을 `View.setSystemGestureExclusionRects`(API 29)로 시스템 제스처에서 뺀다(`GestureRules`, 다리 `gesture:l,t,r,b;…`·`gesture:clear`, CSS px).
- 앱이 한 번 더 거른다: 사각형 24개까지, 화면 양쪽 끝 80dp 안쪽에 닿는 것만, 폭 64dp까지, 한쪽 가장자리 세로 합 200dp까지(시스템 한도 — 넘으면 시스템이 무시하므로 위쪽부터 채운다). 새 화면을 열 때(`onPageStarted`) 비운다.
- 웹 브라우저(앱이 아닌 곳)는 시스템 제스처를 막을 수 없다. 웹 쪽은 `KPTUAndroid` 사용자 에이전트가 있을 때만 알린다(`app/app-gesture.js`).
- 권한·네트워크·저장 변경 없음.

## 새 판 받기는 이 저장소 한 곳 (다음 판부터)

- 저장소를 옮길 때(0.5.55, ORGMOVE1B) 함께 두었던 옛 주인 받기 길과 옛 github.io 주소를 뺐다. 옮긴 뒤 판(0.5.55 이상)을 쓰는 폰은 이미 지금 저장소에서 새 판을 받는다.
- 새 판 확인(`UpdateCheck`): `UpdateRules.RELEASES_URL` 한 곳에 한 번만 묻는다. 넘김은 따라가지 않는다(`instanceFollowRedirects = false`).
- 받기 신뢰 검사(`ShellRules.isTrustedApk`): 정확히 한 접두어(`github.com/workonplus/work/releases/download/phone-app-v`)만(JVM 시험 `ShellRulesTest`·`UpdateRulesTest`).
- 앱 안 주소(`INTERNAL_HOSTS`)의 github.io는 `workonplus.github.io` 하나다.

## 잠깐 다른 앱에 다녀와도 앱 새 판 설치로 닫히지 않기 (0.5.54, UPDKEEP — 사용자 결정 2026-12-15)

- 받아 둔 앱 새 판(APK)은 앱이 뒤에 **30분**(전에는 10분) 머문 뒤에야 설치한다(`UpdateRules.BACKGROUND_DELAY_MIN`, JVM 시험 `UpdateRulesTest`). 웹 화면이 새 판으로 저절로 바뀌는 기준(`app/version-notice.js` `AWAY_SWAP_MS`, 30분 이상 떠났다 돌아왔을 때만)과 같다. [지금 업데이트]는 그대로 바로 설치.
- 권한·네트워크·저장 변경 없음.

## 사진 선택기로 고르고 폰 사진 번호만 돌려주기 (0.5.53, PHOTOPICK — 요청 #4379 ②)

- 웹 파일 고르기(`input file`)로 받은 사진은 웹이 폰 사진첩 최근 사진을 이름·크기로 훑어 같은 사진을 찾아야 했다(옛 사진은 못 찾아 서버에 다시 올림). 이제 웹이 `photos:pick:{"max":n,"video":bool}`(max 1~30)을 보내면 앱이 안드로이드 사진 선택기(`ActivityResultContracts.PickMultipleVisualMedia`)를 열고, 고른 사진을 사진첩(사진 메뉴 '폰 사진'과 같은 목록)에서 찾아 `photos:picked:{"ok","items":[사진 메뉴 목록 한 장과 같은 모양],"missing":n,"cancel"?,"error"}`로 돌려준다.
- `items[].id`는 사진 메뉴 `page`의 번호와 같은 체계(MediaStore 번호)라 웹은 기존 폰 사진 칸(`__phone` 가로채기)으로 미리보기를 그린다. 사진 바이트는 웹·서버로 보내지 않는다. 사진첩에서 못 찾은 사진(접근 허용이 '고른 사진만'인데 그 밖, 클라우드 사진)은 `missing` 개수로만 알린다. 고르지 않고 닫으면 `cancel:true`.
- 찾는 순서(`PhotoPickRules.match`, JVM 시험 `PhotoPickTest`): 선택기 주소의 번호(이름·크기가 맞을 때) → 이름·크기 → 이름 + 찍은 시각 → 크기 + 찍은 시각. 주소로는 이름·크기·찍은 시각만 읽는다.
- `error`: `none`(사진 접근 허용 없음 — 웹은 예전 파일 고르기 길로) · `busy`(이미 고르는 중) · `bad`(요청 모양) · `failed`. 상태 글에 `"pick":true`를 더해 웹이 이 기능을 아는 앱인지 안다(0.5.52 이하는 없음 → 웹은 예전 길).
- 새 권한 없음(선택기는 고른 사진만 잠깐 읽게 해 준다). 플레이 판은 '폰 사진'이 없어 이 기능도 없다(`off`).

## 뒤에서 올리기 (APP-뒤에서올리기 1단계, 다음 판)

- 웹 화면이 고른 사진·파일을 앱에 넘기면 앱이 뒤에서 끝까지 올린다(다른 앱으로 가도·앱을 닫아도·인터넷이 잠깐 끊겨도). 1단계 대상은 사업 보고 사진·회의자료(`kinds`의 `meeting`). 설계·보안 근거는 `docs/design/phone-widget-auth.md` 16절.
- 다리(`up:*`, 웹 `app/app-upload.js`): `up:hello` → `up:state:{"v":1,"on","kinds","jobs"}`(답이 없으면 옛 앱, `on:false`면 위젯 로그인 없음 → 웹이 지금 길로 올림). `up:start:{"kind","meeting","project","count"}` → 파일마다 `up:begin:{"name","mime","size","title","category","date"}`·`up:part:<base64>`·`up:end` → `up:go`. 걸음마다 `up:ack:{"ok","step","error","id"}`. 그 밖에 `up:cancel`·`up:seen:<묶음>`, 앱 → 웹 `up:job:{…}`(묶음 진행·끝). 규칙은 `BackUploadRules`(JVM 시험 `BackUploadTest`).
- APP-뒤에서받기 ①(0.5.50, 요청 4226): [파일] 클라우드(원드라이브·구글 드라이브) → 이 폰 받기(복사·옮기기)도 같은 다리·같은 `BackUploadWorker`(앞쪽 작업 dataSync·같은 알림 자리)로 돈다. `up:hello` 답의 `kinds`에 `"down"`, `downs:[…]`. `up:down:{"mode","whole","confirm":true,"items":[{"source","id","size","dir","name"}]}` → `up:ack`(step `down`, id), 앱 → 웹 `up:djob:{…}`(개수·바이트·폴더만), `up:dseen:<묶음>`. 앱이 위젯 세션으로 `cloud-files`의 `media`(Range 4MB씩)·`trash`(옮기기 원본, 다 받은 뒤에만) 두 모양만 보낸다(`WidgetRules`가 고정). 받는 동안은 받을 폴더의 숨긴 임시 파일(`.web2-part-bd-…`)에 이어 쓰므로 앱이 멈췄다 다시 걸려도 그 자리부터 잇는다. 규칙은 `BackDownRules`·`BackDownStore`(JVM 시험 `BackDownTest`). 0.5.62부터(요청 #4954) 원드라이브 원본은 서버를 거치지 않는다: `media-url`로 짧게 사는 주소만 받아 메모리에 두고, 조각은 그 주소(Microsoft 파일 배달 호스트만, `isDirectUrl`)에서 로그인 머리글 없이 바로 받는다. 못 받으면 까닭을 알리고 `media`로 돌아가지 않는다. 구글 드라이브는 `media` 그대로.
- 임시 파일: 앱 전용·백업 제외 폴더 `noBackupFilesDir/back-upload/<묶음>/`에만 둔다. 끝낸 파일은 바로 지우고, 끝난 묶음 기록(자료 id·까닭 코드)은 `up:seen` 또는 3일 뒤 지운다. 받다 만 묶음은 다음 `up:hello`·`up:start` 때 지운다. 20개·한 개 100MiB.
- 올리기: `BackUploadWorker`(WorkManager, 인터넷 연결 조건, 안드로이드 12+는 급한 작업, 묶음마다 이름 하나)가 위젯 세션으로 `POST /functions/v1/library-files`(파일 하나 + `meeting_id` + 선택 `project_id`·`title`·`category`·`document_date`)만 부른다(`WidgetRules.allowedParts`). 웹↔앱 사이에 토큰·로그인 정보를 넘기지 않는다. 새 권한·내보내는 부품 없음.
- 실패: 보내기 전·보내는 중 끊김과 서버가 다시 해도 된다고 답한 실패는 저절로 다시(최대 3번), 그래도 안 되면 토스트 한 줄 + 남은 파일은 앱 화면이 열릴 때 다시 건다. 다 보낸 뒤 답을 못 받은 파일은 겹쳐 올라가지 않게 다시 보내지 않는다(`WidgetSentException`). 권한 없음·사업 보고가 지워짐은 남은 파일도 보내지 않는다. 결과는 토스트 한 줄(폰 알림줄 알림 없음).

- 0.5.14(S67-38, 설계 `docs/design/phone-widget-auth.md` 16.11절): 위젯 로그인이 없어도 앱 로그인으로 뒤에서 올린다 — `up:state` v2에 `"login":true`, 웹이 `up:login`을 보내면 앱이 12절 자동 로그인 길(`widget:mint` → 웹 `widget_seal` 봉인 → `consume`)로 세션을 만든다(구글 탭을 열지 않음, 다리에 토큰 없음). 올리는 동안 앞쪽 작업 알림 '사진 n장 올리는 중 · k/n'(`BackUploadNote`, 종류 `dataSync`, 권한 `FOREGROUND_SERVICE_DATA_SYNC` 하나 더함 — 사용자에게 묻지 않음).
- 0.5.15(S67-49): 앱 이름 'WORK ON'(2026-11-20 사용자 확정), 런처 아이콘 표장 A 'W를 품은 원'(적응형 벡터: 바탕 #22262B, 앞 그림 밝은 원 + W, 테마 아이콘은 원에서 W 비움), 알림 작은 그림도 같은 표장(흰 원 + W 비움). 공유 칸·위젯 이름 앞말도 WORK ON. applicationId·서명은 그대로라 기존 설치 위에 업데이트된다. 그림은 `scripts/app-icon/build-app-icons.py`가 만든다.
- 0.5.16(S67-60): 앱 이름 'WORK ON+'(2026-11-21 07:35 사용자 확정), 런처 아이콘에 덧셈표(+ 가운데가 원 테두리 위, 원 밖은 밝게·원 안은 어둡게. 적응형 벡터는 원 clip-path, 테마 아이콘·알림 작은 그림은 원 밖 + 채움·원 안 + 비움), 앱 안 이름(업데이트 알림·공유 칸·위젯 이름)도 WORK ON+.
- 0.5.17(S67-61, 설계 `docs/design/domain-workonplus.md`): 처음 여는 주소·위젯 Origin·알림 주소를 WORK ON+ 주소 `workonplus.com`으로. 옛 주소(`bokdoong.com`·`nojoplus.com`·desk·work)는 앱 안쪽 그대로. 주소가 바뀌어 올린 뒤 한 번 다시 로그인한다(자료는 서버에 그대로). 릴리스 전에 Supabase Auth Redirect URLs에 새 주소 줄이 있어야 한다(앱 로그인 복귀 `native-callback.html`).
- 0.5.32: 홈 화면 위젯의 [업데이트] 칸(잊지 말기 쓰기)을 없앴다(사용자 결정). 빠른 쓰기 4×1은 [할 일] [노트] [사진], 2×1은 [할 일] [노트]. 한 칸 위젯 고르기 목록에서도 빠지고, 이미 놓인 한 칸 위젯이 저장해 둔 옛 값 `update`는 [노트]로 보여 준다(`WidgetActions.chosen`). 앱은 웹에 `write:open:update`·`?write=update`를 더는 보내지 않는다. 공유 창 기본 칸 이름은 'WORK ON+ 노트로 보내기'(웹이 공유를 새 노트로 바로 넣는다).
- 0.5.33: [파일] '이 폰' 안에서 폴더·파일 옮기기가 이름 바꾸기 한 번(폴더째, 안의 개수 한도 없음)이 된다(`pfiles:op` `move`). 이 폰 폴더 [삭제]는 안 파일을 안드로이드 휴지통으로 보낸 뒤 빈 폴더를 지운다(`rmdir` — 빈 폴더만, 파일은 지우지 않음, 휴지통에 든 파일이 남은 폴더·맨 위 표준 폴더는 그대로). 다리 상태에 `mv`·`rmdir`.
- 0.5.35(PHONE-폴더휴지통, 사용자 결정 2026-11-30): 이 폰 폴더 [삭제] = 폴더째 앱 휴지통(`pfiles:op` `apptrash`, 이름 바꾸기 한 번 — 안 파일 수와 무관). 자리는 내부 저장소 뿌리의 숨은 폴더 `.WORK ON+ 휴지통`(`.nomedia`, 다리 경로로는 닿지 않음), 칸마다 원래 자리·지운 시각·개수 기록 `.where`를 함께 둔다(실제 칸이 기준). 목록 `pfiles:trash` → `pfiles:trash:{days,items}`, 복구 `restore`(같은 이름이면 '이름 (2)'), 영구 삭제 `purge`(휴지통 칸 id만, 경로는 받지 않음, `all` = 모두 비우기), 30일 지난 칸은 파일 화면을 열 때 비운다. 파일 하나 [삭제]는 그대로 안드로이드 휴지통. 규칙은 `PhoneAppTrash`(JVM 시험). 다리 상태에 `apptrash`.
- 0.5.38(S73-138, 사용자 결정 2026-12-01): 웹 [공유]의 글자 공유 다리 `out:text:{"title","text"}` → 안드로이드 공유 창(`text/plain`, `EXTRA_TEXT`·`EXTRA_SUBJECT`) → `out:sent`. `out:hello` 답이 `out:state:{"v":2}`가 되어 웹이 새 판을 알아본다(v1 옛 판은 웹이 지금처럼 복사). 본문 10만 자·제목 300자 한도, 글은 로그에 쓰지 않는다. 규칙 `ShareOutRules.text`(JVM 시험).

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `app/src/main/java/kr/or/kptu/work/MainActivity.kt` | WebView 껍데기 |
| `app/src/main/java/kr/or/kptu/work/PullRefreshLayout.kt` | 당겨서 새로고침(손가락 움직임만 웹 판정으로 막음 `ShellRules.pullBlocked`, 옆으로 가는 손가락은 가로채지 않음 `ShellRules.pullAxis`) |
| `app/src/main/java/kr/or/kptu/work/ShellRules.kt` | 주소 판정·로그인 복귀 값·바 색·버전 비교·공유 번호·목록 JSON 규칙(단위 시험 대상) |
| `app/src/main/java/kr/or/kptu/work/HealthRules.kt`·`HealthRead.kt`·`HealthRationaleActivity.kt` | 걷기 숫자 다리 글 규칙(단위 시험 대상)·Health Connect 하루 합계 읽기·권한 설명 화면 |
| `app/src/main/java/kr/or/kptu/work/ShareIntake.kt` | 공유 받기(메모리 보관·`__share` 가로채기) |
| `app/src/main/java/kr/or/kptu/work/UpdateCheck.kt` | 공개 릴리스 `phone-app-v*` 최신 버전 확인 |
| `app/src/main/java/kr/or/kptu/work/UpdateRules.kt` | 앱 스스로 업데이트 규칙(릴리스 고르기·허용 주소·넘김·크기·버전·서명 비교·상태 줄, 단위 시험 대상) |
| `app/src/main/java/kr/or/kptu/work/AppUpdater.kt` | 앱 스스로 업데이트(받기·확인·PackageInstaller 설치·알림줄, `UpdateReceiver`·`UpdateInstallWorker`) |
| `app/src/main/java/kr/or/kptu/work/WidgetAuth.kt` | 위젯 세션(로그인 표시·consume·갱신·로그아웃)과 허용 주소 규칙 |
| `app/src/main/java/kr/or/kptu/work/WidgetHttp.kt` | 위젯 HTTP(OkHttp) |
| `app/src/main/java/kr/or/kptu/work/KeystoreVault.kt`, `KeystoreBox.kt` | 위젯 새로고침 토큰 암호화 보관, 암호화 파일 상자(공용) |
| `app/src/github/…/PhotoPeople.kt`, `PhotoFaceReader.kt`, `app/src/main/…/PhotoPeopleRules.kt`, `PhotoPeopleSmall.kt`, `PhotoPeopleCopy.kt` | 사진 사람 묶기: 뒤 작업, 사진 한 장 읽어 얼굴 고르기, 규칙(JVM 시험 대상), 숫자값 줄이기·폰 사본 모양(JVM 시험 대상), 암호화 사본 파일. 설계 `docs/design/photo-people-small.md` |
| `app/src/main/java/kr/or/kptu/work/WidgetToday.kt` | 위젯 줄 만들기(오늘 범위·정렬·안내) |
| `app/src/main/java/kr/or/kptu/work/HomeWidgets.kt` | 위젯 공용(위젯 세션 `WidgetHub`·갱신 작업 `WidgetJobs`·`WidgetWorker`·크기별 그림·`WidgetLoginActivity`). '지금'·'아스날' 위젯은 11/22 지움 |
| `app/src/main/java/kr/or/kptu/work/WidgetNow.kt` | 위젯 공용 일정 읽기(서울 시간대·제목 다듬기·일정 목록, JVM 시험 대상) |
| `app/src/main/java/kr/or/kptu/work/WidgetWeek.kt`, `WeekWidget.kt` | 이번 주 위젯 줄 만들기(JVM 시험 대상)·그리기 |
| `app/src/main/java/kr/or/kptu/work/WidgetActions.kt` | 빠른 쓰기·한 칸 위젯 규칙(칸 순서·고르기 목록·여는 곳·쓰기 주소, 단위 시험 대상) |
| `app/src/main/java/kr/or/kptu/work/ActionWidgets.kt` | 빠른 쓰기·한 칸 위젯 그리기, 한 칸 기능 고르기 창, [사진] 고르기·카메라 |
| `app/src/main/java/kr/or/kptu/work/MiniJson.kt` | 응답 JSON 읽기(JVM 시험용, org.json 대신) |
| `app/src/main/java/kr/or/kptu/work/PhoneMediaRules.kt`, `PhoneMedia.kt` | 사진 메뉴 폰 사진(주소·열쇠·권한·정렬·쪽·JSON 규칙은 JVM 시험 대상, MediaStore 읽기·그림·폰 휴지통) |
| `app/src/main/java/kr/or/kptu/work/PhotoPickRules.kt` | 사진 선택기로 고른 사진 → 사진첩 번호 찾기·다리 답 모양(JVM 시험 `PhotoPickTest`, 0.5.53) |
| `app/src/test/…/ShellRulesTest.kt` | 규칙 단위 시험 |
| `app/src/test/…/UpdateRulesTest.kt` | 앱 스스로 업데이트 단위 시험(허용 주소·넘김·크기·서명 비교·실패 시 브라우저 길·토큰 없음) |
| `app/src/test/…/Widget*Test.kt`, `MiniJsonTest.kt` | 위젯 단위 시험(Origin 전송, 표시·저장 순서·실패 종류·주소 목록·로그 없음) |

## 빌드

`.github/workflows/build-android-app.yml`이 단위 시험, debug APK(`web2-phone-<버전>-debug` artifact), 서명 없는 release 빌드 확인을 한다.

새 판 내기: `android-app/app/build.gradle`의 `versionName`·`versionCode`를 올려 main에 merge → 태그 `phone-app-v<versionName>`(또는 `phone-app-release.yml` 손 실행, `version` 입력) → 승인형 environment `phone-app-release` 승인 → 서명된 `web2-phone-<버전>.apk`가 GitHub 릴리스에 올라간다. `versionCode`는 판마다 1씩 올린다(0.3.0=30, 0.3.1=31, 0.3.2=32, 0.3.3=33, 0.3.4=34, 0.3.5=35, 0.3.6=36, 0.3.7=37, 0.3.8=38, 0.3.9=39, 0.4.0=40, 0.4.1=41, 0.4.2=42, 0.4.3=43, 0.4.4=44, 0.4.5=45, 0.4.6=46, 0.4.7=47). 서명 키·비밀번호는 그 environment 비밀값(`PHONE_APP_KEYSTORE_B64`, `PHONE_APP_KEYSTORE_PASSWORD`, `PHONE_APP_KEY_ALIAS`, `PHONE_APP_KEY_PASSWORD`)에만 있고 저장소에는 없다. 폰 알림(APP-폰알림, 0.4.4+)의 Firebase 앱 설정 4개는 같은 environment의 **변수**(`WEB2_FCM_PROJECT_ID`, `WEB2_FCM_APP_ID`, `WEB2_FCM_SENDER_ID`, `WEB2_FCM_API_KEY`)로 release 빌드 때만 들어가고, 없으면 알림 기능이 꺼진 채로 빌드된다(`docs/design/phone-notifications.md` 4.3·4.4절).

## 위젯 빈칸 고침 (FIX-위젯, 2026-10-30)

- 원인: `WidgetToday`의 정규식에 자바 전용 줄 안 표시 U가 있었다. 안드로이드 정규식(ICU)은 이 표시를 받지 않아 `WidgetToday`가 만들어지지 못했고(초기화 실패), 이 객체를 쓰는 오늘·이번 주·아스날 그리기와 갱신 작업 전체가 예외로 끝나 위젯이 빈칸(놓은 그대로)·'불러오는 중'에 멈췄다(0.3.5~0.3.7). JVM 단위 시험에서는 표시가 되어 잡히지 않았다.
- 정규식은 표시 없이 유니코드 공백(`\p{Z}`·FEFF)을 직접 적는다(웹 `/[\s\p{P}\p{S}]+/gu`와 같은 글자). CI는 앱 코드의 `Regex("…")`를 시스템 ICU로 하나씩 만들어 본다(`scripts/check-icu-regex.py`).
- 울타리(`WidgetGuard`, `WidgetRefresh.kt`): 위젯마다 그리기·내용 만들기를 따로 감싸 한 위젯 실패가 다른 위젯·갱신 작업을 막지 않는다. 그리다 실패하면 빈칸 대신 '불러오지 못했어요 · ↻로 다시'.
- 놓자마자 빈칸이 없게: 레이아웃 기본 글자(머리 '오늘'·'이번 주'·'텔레그램'·'아스날' + '불러오는 중'). 위젯 로그인이 없으면 '위젯 로그인 필요 · 누르면 로그인'.
- 바로 갱신: '지금 한 번'은 안드로이드 12+에서 급한 작업(expedited, 몫이 없으면 일반 작업). 놓을 때·앱을 열 때(마지막 갱신에서 5분이 지났을 때만)·위젯 로그인 직후(도는 작업을 새로 바꿈). 30분 주기·같은 이름 KEEP 규칙은 그대로. 로그인 위젯을 먼저 읽고 아스날 파일은 그다음.

## 사진 속 글자 꺼내기 (0.5.67, PHOTO-더하기 ⑤)

설계: [docs/design/photo-more-features.md](../docs/design/photo-more-features.md) 5절.

- 웹 크게 보기 [메뉴] '글자 꺼내기'가 `photos:text:<n>:id:<폰 사진 번호>`(앱이 원본을 읽음) 또는 `photos:text:<n>:data:<base64>`(폰에 없는 사진 — 화면이 받은 그림, 8MB까지)를 보내면, 앱이 폰 안에서 글을 읽어 `photos:textdone:{"n","ok","text","error"}`로 답한다(`none`·`busy`·`big`·`failed`). 상태의 `"text":true`가 이 다리를 아는 표시다.
- 글자 인식은 찾는 말 만들기에 이미 묶인 ML Kit 한국어 모델을 그대로 쓴다(새 라이브러리·모델·권한 없음, 네트워크 안 씀). 긴 변 3200까지만 풀어 읽는다. 사람이 누를 때 한 장만 읽고, 사진·글은 저장·전송·로그하지 않는다.
- 규칙 `PhotoTextRules`(JVM 시험 `PhotoTextTest`), 읽기 `PhotoText`(github 판만, 플레이 판은 빈 판).

## 폰 사진 위치 모아 두기 (사진 장소별 보기, 이슈 #5455)

- 사진 [달력] '장소' 지도에 폰 사진도 나오게, 폰 안에서 사진 파일의 위치를 읽어 앱 전용 파일 하나(`photo-places.tsv`, 백업에서 빠짐)에 모아 둔다. **사진별 좌표는 서버로 보내지 않고 로그에도 쓰지 않는다.** 앱 안 화면이 물을 때만 다리로 넘긴다(화면이 장소 이름을 물을 때 서버로 가는 것은 약 150m 칸 번호뿐).
- 처음 한 번 모두, 그 뒤에는 고친 시각·크기가 바뀐 사진만 읽는다(`PhotoPlacesRules`, JVM 시험 `PhotoPlacesTest`). 저절로 읽기는 충전 중이고 화면이 꺼져 있을 때만(6시간 주기 작업 `photo-places`), 화면의 [지금 읽기]를 누르면 바로 읽는다.
- '사진 위치 정보' 허락(이미 있는 권한 `ACCESS_MEDIA_LOCATION`)이 없으면 저절로 읽지 않고, 화면의 [허용]을 누를 때만 묻는다. 거절해도 다른 사진 기능은 그대로다. 거두면 모아 둔 좌표도 화면에 넘기지 않는다. 플레이 판에는 없다.
- 다리 이름과 주고받는 모양은 `docs/design/photo-more-features.md` 4절 ⑤-2 한 곳에 적는다(상태 `places`, `__phone/<열쇠>/places`, `photos:places:read` → `photos:places:`).

## 폰 사진 찾는 말 만들기 (0.5.36, PHOTO-찾는말 ④)

설계: [docs/design/photo-search-index.md](../docs/design/photo-search-index.md) 4절, 결정 [docs/design/approved/photo-search-index.md](../docs/design/approved/photo-search-index.md).

- 폰 앱이 폰 안에서 ML Kit 이미지 라벨링(앱에 묶인 기본 모델 — 인식에 네트워크를 쓰지 않음)으로 폰 사진에 '찾는 말'을 붙인다. 사진·작은 그림은 폰 밖으로 나가지 않는다.
- PV2(설계 `docs/design/photo-clip-words.md` 14절): 앱에 묶인 사진 뜻 모델(SigLIP 2 B/16 사진 쪽 fp16 ONNX, github 판만)과 한국어 낱말 사전(`app/photo-labels/ko-dict.tsv`, assets로 그대로 묶음)으로 사진마다 문턱(0.01) 이상·최대 8개 낱말을(사진으로 가를 수 없는 낱말 `app/photo-labels/ko-dict-off.tsv`는 고르기 전에 뺌), 글이 있을 법한 사진은 사진 속 한국어 글자 낱말(최대 8개)도 고른다. 모델 파일은 저장소에 없고 빌드 전에 `android-app/scripts/fetch-photo-clip.py`가 받아 `src/github/assets/photo-clip/lock.json` 지문으로 확인한다. 옛 ML Kit 라벨링(`words.json`)은 뺐다(`words.json`은 웹·옛 기록용으로 남김).
- 얼굴 자리 낱말(설계 17절): 사람 묶기가 찾아 둔 얼굴 네모를 잘라 같은 모델로 안경 쓴 사람·선글라스·헬멧을 따로 본다(`PhotoFaceWords`, 표 `src/github/assets/photo-clip/face-words.json`). 얼굴을 또 찾지 않고 얼굴 줄은 읽기만 한다.
- 서버로는 위젯 세션으로 `app_photo_words`에 자동 말(`origin=auto`, 사진 열쇠 `ms:<번호>`, 낱말, `clip:<훑기 판>:<사전 id>` 또는 `ocr:<훑기 판>`, 점수, 찍은 날)만 200줄씩 겹침 무시로 넣는다. 사람이 지운 자동 말(숨긴 줄)은 서버가 건드리지 않아 다시 붙지 않는다. 고치기·지우기는 웹 화면만 한다. 위젯 세션이 보낼 수 있는 본문 모양은 `PhotoWordsRules.allowedBody`가 고정한다.
- WorkManager 주기 작업(6시간, 배터리 부족 아님·인터넷 — 충전·기기 쉼 조건 없음, 2026-12-02 사용자 결정), 한 번에 300장 또는 8분. 처음 한 번은 최신 사진부터 전체, 그 뒤 새 사진만. 진행 위치(이 폰 사진 번호)는 앱 전용 설정 파일에만(이 폰에만 뜻이 있는 작업 위치라 서버에 두지 않는다).
- 내 프로필 '계정' 장의 '폰 사진 찾는 말 만들기' 스위치(기본 켬)와 'n / N장' 한 줄(`app/phone-photo-words-line.js`, 다리 `words:state`·`words:on`·`words:off`). 끄면 작업을 지우고 이미 만든 말은 그대로 둔다. 플레이 판(폰 사진 보기 없음)은 `words:state:none` → 줄 없음.

## 생김새가 닮은 폰 사진 (0.5.45, PHO5 ⑤)

설계: [docs/design/photo-similar-words.md](../docs/design/photo-similar-words.md)(사용자 결정 12/11 21:06), DB `20261211230000_photo_looks`.

- 찾는 말 만들기와 같은 작업·같은 스위치·같은 사진 뜻 모델로 돈다(`PhotoLooks`·규칙 `PhotoLooksRules`, JVM 시험 `PhotoLooksTest`). 찾는 말을 고를 때 나온 사진 숫자 묶음을 그대로 쓰고, 이미 찾는 말을 만든 사진은 작은 그림으로 숫자 묶음만 다시 만든다(글자 인식 없음). 찾는 말을 다 만든 뒤 남은 시간에 돈다.
- 숫자 묶음은 길이 1로 맞춘 float16(`\x…` bytea)으로 위젯 세션이 `app_photo_looks`(내 작업공간만)에 겹침 무시로 넣는다. 폰 사본(8비트, 앱 전용 `noBackupFilesDir/photo-looks.bin`, 백업 제외)으로 닮은 사진(코사인 0.85 이상, 사진마다 최대 10장)을 골라 `app_photo_alikes`에 적는다(그 사진들의 옛 줄을 지우고 넣음). 닮음 계산은 폰에서만.
- 폰 사본이 없으면(앱을 다시 깔았거나 데이터를 지움) 서버의 같은 모델 판 숫자 묶음을 300줄씩 먼저 받아 온다. 모델 판이 바뀌면 옛 판 숫자 묶음을 지운다.
- 위젯 세션이 보낼 수 있는 주소·본문은 `PhotoLooksRules.allowed`·`allowedBody`가 고정한다(GET 내 숫자 묶음 쪽 읽기, POST 두 표, DELETE 닮은 사진 다시 적기·옛 판 지우기만). 사진·숫자 묶음·열쇠는 로그에 남기지 않는다.

## 닮은 사진 숫자 묶음을 내 드라이브에도 (0.5.59, DBSIZE125 PR-B 1단계)

설계: [docs/design/photo-looks-drive.md](../docs/design/photo-looks-drive.md)(사용자 결정 12/17 '보이는 앱 폴더'), Edge `photo-looks-drive`(새 함수, verify_jwt=true).

- 폰 사본을 사진 번호 2048개 구간마다 조각으로 나눠 내 드라이브 '사진 뜻 숫자' 폴더에 올린다(바뀐 조각만, 한 번 돌 때 8개까지, 지문 기록 `noBackupFilesDir/photo-looks-drive.txt`). 새 Google 권한 없음.
- 앱을 다시 깔면 드라이브 조각을 먼저 받고, 없거나 안 되면 DB(`app_photo_looks`)에서 받는다. 이번 판은 DB 넣기도 그대로 한다(DB 비우기는 별도 단계).

## 닮은 사진 숫자 묶음은 폰과 내 드라이브에만 (0.5.60, 요청 #3646 2단계)

- DB `app_photo_looks`에 더 넣지도 읽지도 않는다(위젯 세션 허용 주소에서도 뺌). 닮은 사진 줄 `app_photo_alikes`는 그대로.
- 새 사진이 없어도 드라이브에 안 올린 조각이 남아 있으면 이어서 올린다(`PhotoLooks.uploadRest`, 모델을 열지 않음). 한 번 돌 때 8개까지, 남으면 이어 하기.
- 앱을 다시 깔면 드라이브에서 받는다. 드라이브 연결이 없으면 다시 계산하고, 서버·인터넷이 잠깐 안 되면 계산하지 않고 다음에 다시 받는다.

## 사람 묶기가 원드라이브 사진까지 (0.5.72, 요청 #5404)

설계: [docs/design/photo-people-onedrive.md](../docs/design/photo-people-onedrive.md). 0.5.71(작은 얼굴·작은 저장) 위에 있다. DB `20270113000000`이 먼저 적용돼 있어야 하고, Edge 변경은 없다.

- 폰 사진을 다 본 뒤 이어서 원드라이브 사진을 최근 달부터 훑는다. 목록과 그림(긴 변 1,600) 주소는 이미 있는 Edge 읽기 세 가지로 받고, 그림은 Microsoft에서 바로 받아 폰 안에서만 얼굴을 찾는다. 폰에 있는 같은 사진은 건너뛴다. 이어 찍은 사진은 모두 본다(10초에 한 장 규칙은 꺼 둠).
- 상한: 얼굴 줄은 폰 사진과 합쳐 2만 개(서버 정리가 지킴), 하루 목록·주소 10MB(사람 묶기 전체 20MB 안). 규칙 `PhotoPeopleDriveRules`(JVM 시험 `PhotoPeopleDriveTest`). 작업 위치 파일은 앱 전용·백업 제외 폴더에만(얼굴 숫자값·이름·주소 없음).
- 웹 [사람] 화면이 다리로 `people:state`를 물으면 `people:state:{"done","total"}`(장수만) 또는 `people:state:none`으로 답한다.

## 폰 사진 크게 보기 원본 그대로 (0.5.37, PHOTO-폰사진선명빨리)

- 예전 크게 보기는 `thumb/<번호>?s=large` = 원본을 열어 1600px로 줄이고 JPEG 88로 다시 압축해 넘겼다(사진마다·열 때마다 새로 만듦). 이제 웹(`app/phone-photos.js`·`app/phone-original-model.mjs`)이 `media/<번호>`로 원본 바이트를 그대로 받아 띄운다.
- `media/<번호>` 답: 사진첩 그림 종류(형식이 틀리면 octet-stream)·`Content-Length`·`Accept-Ranges: bytes`. 범위 요청은 한 구간만(`bytes=a-b`·`a-`·`-n` → 206, 파일 밖 → 416, 여러 구간·이상한 값 → 200 통째). 규칙은 `PhoneMediaRules.range·mediaHeaders·slice`(JVM 시험 `PhoneMediaOriginalTest`).
- 원본은 사진첩 번호로만 찾는다(경로를 받지 않음, 허락된 목록에 없는 번호는 404). 열쇠·허용 Origin 검사·`no-store`는 그대로. 다시 열기는 웹 화면 메모리 보관함이 맡는다(기기에 저장하지 않음).
- 목록 한 장에 `mime`을 더했다. 웹은 HEIC·HEIF·동영상·2400만 화소 넘는 사진·25MB 넘는 파일은 예전 큰 그림 길로 띄운다(브라우저가 못 그리거나 메모리가 모자람).

## 복둥닷컴: 이름·주소·아이콘 바꾸기 (0.5.73, BRAND-복둥닷컴)

- 바꾸지 않은 것: 앱 ID·서명·`kptuwork://auth`·저장 열쇠·파일 이름(`web2-phone-<버전>.apk`). 폰 사진첩·휴지통 폴더 이름(`WORK ON+`·`.WORK ON+ 휴지통`)도 이미 만든 폴더를 찾는 값이라 그대로다.
- **주소를 옮긴 뒤 다시 로그인**: 웹 로그인은 주소마다 따로라 한 번 다시 로그인한다. 새 주소의 웹이 처음에 보내는 '로그아웃'은 사용자가 한 것이 아니므로 앱 쪽 로그인(위젯·뒤에서 올리기)은 끊지 않는다(`AccountGate`의 주소 칸, `web-account` 파일 v2). 앞 주소에서 웹과 앱의 사람이 달라 막혀 있던 것은 풀리지 않고, 새 주소에서 다른 사람이 로그인하면 지금처럼 막는다. 폰 알림은 서버 등록이 그대로라 이어지고, 걷기는 다시 로그인한 웹이 지난 날까지 읽어 채운다.
- **새 주소가 아직 열리지 않았을 때**(`HomeSwitch`): 새 주소에 이전 안내 한 장(또는 404)이 뜨면 앞 주소 `workonplus.com`의 같은 자리를 연다. 앱이 켜져 있는 동안만 기억하고, 앞 주소가 새 주소로 넘기면 바로 돌아온다. 서로를 가리켜도 1분에 두 번까지만 바꾼다.
- **아이콘 바꾸기**(`AppIconRules`·`AppIcon`): 그림 00~06 × 바탕색 조합 36개를 `activity-alias`로 미리 두고 하나만 켠다. 웹이 다리로 `app-icon:set:{"face":"00","bg":"ink"}`(또는 `{"type":"app-icon","face":"00","bg":"ink"}`)를 보내면 새 이름을 켜고, 켜진 것을 확인한 뒤 옛 이름을 끈다. 답은 `app-icon:state:{…지금 아이콘…}`·`app-icon:bad`(표에 없는 값)·`app-icon:fail`(앞 아이콘 그대로). 웹은 `app-icon:state`를 물어 답이 오면(또는 사용자 에이전트 ` KPTUIcon/1`로) 이 기능이 있는 판인지 안다. 앱을 켤 때와 새 판으로 바뀐 뒤 켜진 이름이 꼭 하나인지 맞춘다.
- 별칭은 그리지 않는 `LaunchActivity`를 열고, 그것이 `MainActivity`를 연다. 별칭을 끄면 안드로이드가 그 별칭으로 연 화면 묶음을 닫기 때문이다(쓰던 화면이 닫히지 않게). 알림·위젯·바로가기·공유는 `MainActivity`를 바로 가리킨다 — `getLaunchIntentForPackage`를 쓰지 않는다.
- 그림·별칭·색은 `python3 scripts/app-icon/build-phone-icons.py`가 만든다(원본 `app/icons/faces/`). 조합을 바꾸면 `AppIconRules`의 표도 같이 고친다(`AppIconRulesTest`가 맞춰 봄). 이미 나간 별칭 이름은 지우거나 바꾸지 않는다.
