# 옛 앱 이름 전수표 (요청 #5424)

2026-12-30 사용자 결정: 모든 곳의 옛 이름(웹2·Web2·WORK ON+·WO+·워크온플러스·노조+·노동조합+ 등)을 **복둥닷컴**으로 바꾼다. 영어가 꼭 필요한 자리는 `bokdoong.com`. 이어진 것이 끊기면 안 된다.

- 찾은 방법: `git grep`으로 옛 이름이 든 줄을 모두 뽑아(주석·시험·문서 포함) 자리마다 아래 표로 나눴다. 줄 수는 2026-12-30 이 PR 가지 기준이고, 폰 앱·PC 앱은 각 PR(#5390·#5391)에서 다시 준다.
- 조사는 받침에 맞춘다: 복둥닷컴**은·을·이·과·으로**.
- 다시 나오면 떨어지는 시험: `tests/brand-old-name-visible.test.mjs`(서버·Worker·수집 스크립트·스토어 글·폰 앱·공개 페이지), `tests/brand-server-name.test.mjs`(이름을 적는 줄은 한 곳), `tests/brand-app-name.test.mjs`와 `scripts/check-girok-words.mjs`(앱 화면), `SourceRulesTests.cs`(PC 앱). 남기는 자리는 시험의 허용 표에도 같은 까닭으로 있다.

## 1. 바꿈

| 자리 | 바꾼 것 | PR |
| --- | --- | --- |
| 앱 화면·알림·오류·업데이트 소식 | 보이는 이름 전부. 이름 원본은 `app/brand/faces.mjs` `NAME` 한 줄 | main, #5392 |
| 드라이브·원드라이브 폴더 | 앱 폴더와 그 안 폴더 이름(번호·안의 파일 그대로) | #5436·#5437(main) |
| AI 연결 도구 글 | `NOTICE`, 도구 설명, 거절 글, `SERVER_INFO.title`, `resource_name` | #5392 |
| 서버가 만드는 문서 | 읽기용 사본·원장 사본 안내, 기록 백업 첫 줄, 닮은 사진 자료 폴더 설명 | #5392 |
| 텔레그램 '기기' 목록 이름 | '복둥닷컴 서버'(서버가 다음에 접속한 뒤 보임) | #5392 |
| 서버 AI 지시문, 옛 자료실 거절 글, 은퇴한 알림 함수의 오류 글 | `APP_NAME` 또는 `bokdoong.com` | #5439 |
| 드라이브 임시 문서 이름 | '복둥닷컴 글자 읽기 임시'·'복둥닷컴 OCR …'(2절) | #5439 |
| 수집 스크립트(`docs/ops/*.gs`)가 남기는 글 | 실행 기록 글과 통화 맥락 문서의 안내 한 줄. **붙여 넣은 스크립트는 다음에 다시 붙여 넣을 때 바뀐다**(동작은 같아서 이것만으로 다시 붙일 필요 없음) | #5439 |
| 플레이 스토어 글·그림 | 앱 이름, 자세한 설명, 콘솔 답안, 소개 주소, 그래픽 이미지, 아이콘 | #5439 |
| 개인 공개 페이지 두 곳 | 제목·머리 글자 | #5439 |
| DB 함수가 돌려주는 안내 글 세 곳 | 이름 글자 하나씩(`20270128000000_brand_name_words`) | #5439 뒤 PR |
| 폰 앱 | 앱 이름, 위젯, 공유 창, 알림, 릴리스 제목 | #5390 |
| PC 앱 | 프로그램·바로가기·트레이·창·설치·릴리스 제목 | #5391 |

## 2. 드라이브 임시 문서와 요청함

- **만드는 이름만 새것**이다. 지우는 쪽은 이름이 아니라 앱 표식(`web2_text_tmp`, `web2_ocr`과 시도 번호)으로 찾으므로 옛 이름 문서도 그대로 지운다. 숨기는 쪽(`_shared/drive-hidden-files.mjs`)은 표식을 먼저 보고, 표식 없는 옛것은 이름(옛 이름·새 이름)으로 본다.
- 배포는 읽는 쪽 `library-files` 먼저, 그다음 만드는 쪽(`document-actions`·`basket-files` 등). 순서가 어긋나도 표식 덕분에 새 문서가 자료 목록에 나오지는 않는다.
- 숨기는 운영 문서 이름에 '복둥닷컴 요청함'을 더했다. 그 문서의 이름은 `library-files` 배포 뒤에 바꾸면 된다(문서는 번호로 쓰므로 이름을 바꿔도 이어진다).

**오래된 임시 문서가 남을 수 있는 길**(코드로 확인, 운영은 조회하지 않음. 이 PR에서 고치지 않음)

| 길 | 남는 까닭 |
| --- | --- |
| 자료실 **사진** 글자 읽기(`document-text.ts` `photo()`, 표식 `web2_ocr`·note `library-text`) | 끝날 때 지우지만, 함수가 도중에 끊기거나 지우기가 실패하면 **다시 치우는 곳이 없다**. 15분 지난 것을 치우는 `text-temp-sweep.mjs`는 `web2_text_tmp` 표식만 찾는다 |
| 노트 사진 글자 읽기(`basket-files/ocr.ts`, 표식 `web2_ocr`) | 지우기 실패가 노트에 적혀 다시 지울 수 있지만, **노트를 먼저 삭제하면** 그 기록도 없어져 문서만 남는다 |
| 문서 변환(`document-text.ts` `convert()`, 표식 `web2_text_tmp`) | 도중에 끊긴 것은 **다음 변환 때** 15분 지난 것부터 20개씩 치운다. 변환을 한동안 안 하면 그동안 남는다(한글 파일·사진 읽기는 치우기를 부르지 않음) |

고치는 안: `sweepTextTemps`가 `web2_ocr` + note `library-text` 표식도 함께 찾게 하고, 노트 삭제 때 남은 임시 문서를 같이 휴지통으로 보낸다. 별도 작업.

## 3. 남김(바꾸면 끊기는 값)

| 남은 것 | 자리 | 까닭 |
| --- | --- | --- |
| 옛 폴더 이름 목록 | `_shared/brand-folders.mjs`, `hwp-edit.ts`, `onedrive-photos/graph.ts`, `app/photos-model.mjs`, `app/files-trash.js`, `app/files-auto-model.mjs`, 폰 앱 `AppFolderRules.kt`·`PhoneAppTrash.kt` | 이미 있는 폴더를 같은 폴더로 알아보는 비교 값. 빼면 폴더가 둘 생긴다 |
| 옛 임시 문서·'Web2 요청함' | `_shared/drive-hidden-files.mjs` | 이미 있는 문서를 숨기는 비교 값 |
| 원장 제목 머리 `Web2 …`, `web2:<종류>:<번호>` | `ai-assist/ledger-auto.ts`·`ledger-candidates.ts`, `app/ledger-auto-model.mjs` | 저장된 기록과 같은 모양이어야 하고 화면이 이 머리를 떼고 읽는다 |
| 원장 시트의 옛 칸 이름(`Web2연결ID` 등) | `app/ledger-import-model.mjs` | 사용자 시트의 칸 이름과 맞추는 읽기 값 |
| 표식 `kptu_*`·`web2_*`, `source: 'workonplus'` 같은 저장 값 | 드라이브 표식, DB 행 | 이 값으로 자기 파일·행을 찾는다 |
| `SERVER_INFO.name` `workonplus`, 도구 안쪽 이름 `web2_*` | `mcp-read` | AI 연결이 서버를 알아보는 이름. 바꾸면 다시 연결해야 한다 |
| 열쇠·환경 변수·DB 함수·표 이름(`WEB2_*`, `app_*`, 예약 이름) | 서버·workflow·DB | 식별자 |
| `X-Web2-Hwp` | `document-actions` ↔ `app/hwp-drive.js` | 두 쪽이 약속한 응답 머리글 이름 |
| 바깥 사이트에 보내는 읽기 도구 이름(`Web2NewsFeed`·`Web2OutsideFeed`·`WorkOnPlusReader`) | 소식·기사 읽기 | 사이트가 이 이름으로 허용·거절(robots)을 정했을 수 있다. 사람 눈에 보이지 않는다 |
| 옛 주소(`workonplus.com`·`nojoplus.com`) | Worker, 허용 출처, 폰 앱 | 이미 나간 링크와 깔린 옛 앱이 쓴다(`domain-bokdoong.md`) |
| '`WORK ON+`는 이름이 …으로 바뀌어' | Worker 안내 한 장 | 옛 이름을 말해야 알아보는 안내 |
| 저장소·조직 이름, 문의 메일, 앱 ID·서명·`kptuwork://`, apk·설치 파일 이름, `WorkOnPlay`·`KPTUAndroid` 표시 | 저장소, 폰·PC 앱 | 업데이트·로그인·알림이 이 이름으로 이어진다 |
| 폰 기본 경로 값 `Pictures/노조+/`·`Movies/노조+/` | 웹·폰 | 깔린 앱과 약속한 값(폰이 실제 앱 폴더로 바꿔 쓴다) |
| DB 권한 함수의 영어 오류 두 줄 | `private.app_enforce_web2_private_visibility` | 화면에 나오지 않는다. 글자 때문에 권한 함수를 다시 만들지 않는다 |

## 4. 남김(기록·개발용 말)

| 남은 것 | 줄 수 | 까닭 |
| --- | --- | --- |
| 지난 업데이트 기록 `app/release-notes/*.json` | 41 | 그날 나간 소식의 기록. 이미 서버에 저장돼 있어 파일을 고쳐도 바뀌지 않는다 |
| 적용이 끝난 migration 파일 | 93 | 운영에 적용한 원문이라 고치지 않는다(함수는 마지막 정의만 새 migration으로) |
| 코드 주석·변수 이름(`isWeb2Route` 등) | — | 화면에 나오지 않는다. 고칠 때 만나는 대로 바꾼다 |
| 개발 문서·규칙(`AGENTS.md`, `app/ARCHITECTURE.md`, `docs/`, README) | 약 1,860 | 'Web2'는 Web1과 가르는 개발 용어이고 나머지는 지난 결정의 기록이다. 규칙 원문의 말을 바꿀지는 커맨드센터가 따로 정한다 |
| 시험의 옛 이름 | 약 600 | 옛 이름을 알아보는지, 다시 나오지 않는지 보는 값과 지어낸 자료 |
| workflow 이름(`Web2 …`) | 30 | GitHub 화면에만 보이는 개발용 이름이고, 바꾸면 지난 실행 기록과 이어지지 않는다 |
| 스토어 앱 화면 사진 6장 | — | 첫 장의 왼쪽 위에 옛 아이콘이 작게 있다. 화면도 그때 모습이라 스토어에 올리기 직전에 `scripts/store/workonplus-shots.spec.mjs`로 다시 찍는다 |
