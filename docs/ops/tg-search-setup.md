# 텔레그램 찾기 켜기 (요청 #5557)

설계는 [../design/tg-search-d1.md](../design/tg-search-d1.md). **[사용자]**라고 적은 것만 사용자가 하고 나머지는 CC가 한다. 값(번호·비밀값)은 채팅·저장소·PR·로그에 쓰지 않는다.

## 1. 토큰에 D1 권한이 있는지 보기

짐작하지 않고 확인한다: Actions → **Telegram search worker (D1)** → Run workflow → `check`.

- 'D1을 볼 수 있음'이면 권한이 있다. 2단계로.
- '이 토큰으로 D1을 볼 수 없습니다'이면 **[사용자]** 로그인이 필요한 일이다:
  1. https://dash.cloudflare.com/profile/api-tokens 를 연다.
  2. 지금 배포에 쓰는 토큰 줄 오른쪽 `⋯` → **Edit**.
  3. Permissions에서 **+ Add more** → 첫 칸 **Account**, 둘째 칸 **D1**, 셋째 칸 **Edit**.
  4. 아래 **Continue to summary** → **Update token**. 토큰 값은 바뀌지 않으니 GitHub에 다시 넣지 않는다.
  5. `check`를 다시 돌린다.
- `check`는 보기만 한다. 만들기 권한까지 있는지는 3단계 `setup`이 알려 준다(보기 권한만 있으면 거기서 실패).

## 2. 값 넣기 (GitHub → Settings → Environments → `production-edge` → Environment secrets)

| 이름 | 넣는 값 |
| --- | --- |
| `TG_SEARCH_INGEST_SECRET` | 새로 만든 무작위 64자. 앱 스크립트 `TG_SEARCH_SECRET`과 같은 값 |
| `TG_SEARCH_OWNER_ID` | 주인의 로그인 사용자 번호(Supabase → Authentication → Users의 UID) |
| `TG_SEARCH_BOT_CLIENT_ID` | Supabase Edge 비밀값 `TG_BOT_OAUTH_CLIENT_ID`와 같은 값(봇의 OAuth 연결 번호) |
| `TG_SEARCH_BLOCKED_ROOMS` | 가족 방 번호(수집 폴더 이름 맨 앞 숫자, `-`까지). 여럿이면 쉼표. 이름은 안 된다 |

`check`를 다시 돌려 모두 OK인지 본다. '로그인 공개키가 없습니다'가 나오면 Supabase가 아직 옛 서명 방식(대칭키)이다. **여기서 멈춘다**: Supabase → Settings → JWT Keys에서 새 방식(ES256)으로 바꾸는 것은 읽생기까지 모든 로그인에 닿는 일이라 따로 정한다. Worker에 대칭키를 넣는 길은 쓰지 않는다.

## 3. 만들고 배포하기

1. workflow `setup` → 2. workflow `deploy`(열쇠 없이 모두 401인지까지 확인한다).
3. Edge `tg-bot` 배포(verify_jwt는 지금 값 그대로, 되돌리기 ref 기록).
   Worker보다 먼저 배포하면 `텔레` 명령이 잠깐 '찾지 못했어요'라고 답한다. 다른 명령은 그대로다.

DB migration은 없다. 화면(Pages)과 앱 앞 Worker(보안 정책에 주소 하나 더함)는 merge하면 저절로 배포된다.

## 4. 앱 스크립트

1. 텔레그램 보내기 프로젝트에 파일 두 개를 더한다: `tg-search`(= `docs/ops/tg-search.gs`), `tg-search-hwp`(= `docs/ops/tg-search-hwp.gs`).
2. `collector-feed.gs`를 새 판으로 바꾼다(맨 위 폴더 주소 두 줄은 지금 값 그대로).
3. 스크립트 속성 `TG_SEARCH_SECRET`에 2단계의 무작위 값을 넣는다. `TG_FEED_FAMILY_ROOM`에 가족 방이 정확히 하나 적혀 있는지 본다.
4. `tgSearch_check` 실행: **'가족 방 빼기: 확인됨'**과 '받는 쪽: 연결됨'이 나와야 한다.
5. `tgSearch_on` → `tgSearch_install`. 구글이 권한을 물으면 **[사용자]**가 허용한다(전부터 쓰던 드라이브 권한).
6. `tgSearch_docs`를 한 번 손으로 실행하고, 드라이브 맨 위에 '텔레그램 찾기 임시본'이 남지 않았는지 본다.

## 5. 확인

- 앱 전체 찾기에서 최근 대화의 두 글자 낱말을 쳐 '텔레그램' 묶음이 나오는지, 봇에 `텔레 낱말`.
- 가족 방에만 있는 말을 쳐서 **나오지 않는지** **[사용자]**.
- 폰에서 줄을 눌러 텔레그램의 그 메시지가 열리는지 **[사용자]**.
- 한 주 뒤 Cloudflare → D1 → `bokdoong-tg-search`의 크기와 하루 쓴 줄.

## 되돌리기

| 무엇을 | 어떻게 |
| --- | --- |
| 바로 끊기 | workflow `off`. 앱은 묶음 없이 전처럼, 봇은 '찾지 못했어요' |
| 보내기 멈춤 | 앱 스크립트 `tgSearch_off` |
| 글 모두 지우기 | `tgSearch_off` → `off` → workflow `wipe`(confirm 칸에 `delete all`). 원본은 드라이브에 그대로 |
| 봇 | Edge `tg-bot`을 배포 전 ref로 |
| 화면 | PR 되돌리기 |
| 비밀값이 샜을 때 | 새 값을 두 곳(2단계·4단계)에 넣고 `deploy`. 샌 값으로 할 수 있는 것은 글 넣기와 문서의 드라이브 번호 보기까지이고 글 읽기는 못 한다 |
