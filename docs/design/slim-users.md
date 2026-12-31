# 기존 이용자 기능 줄이기 — 서버 우선 설계 (1판, 2026-12-24)

기준: origin/main `020051523`. 코드를 읽기만 했고 운영 DB·화면 시험은 보지 않았다. "확인 필요"라고 적은 곳은 구현 세션이 먼저 확인한다.

## 0. 정해진 것

- 운영자 작업공간(통화 기능이 켜진 한 곳)은 아무것도 달라지지 않는다. 그 밖의 모든 작업공간이 '줄인 작업공간'이다.
- 줄인 작업공간: AI 전부 끔 / 노트(보드·밑줄·메모·저장한 글)·일정(달력·할 일·일기)·조직·사업(회의 포함)은 그대로 / 업무 자료는 보기·내보내기만 / 드라이브 화면·사진 화면·돌아보기 끔.
- 기록은 지우지 않는다. 내보내기와 계정 지우기는 남긴다. 새 가입은 이미 막혀 있다.
- 원칙: 화면에서 빼는 것은 편의이고, 막는 것은 서버다. 기존 정책을 느슨하게 하지 않고 쓰기를 더 좁히는 정책만 더한다.

## 1. 판정은 서버 허용 표 한 곳

이미 있는 `public.app_operator_features`(SQL로만 씀) + `private.app_workspace_has_feature` + `app_my_features()`를 그대로 쓴다. 키 둘을 더한다.

| 키 | 뜻 | 처음 줄 |
|---|---|---|
| `ai_no_cap`(있음) | 운영자: AI 켬 + 월 한도 없음 | 운영자 1줄(11월부터 있음, 손대지 않음) |
| `ai_on`(새) | AI 켬(월 한도는 그대로 적용) | 0줄 — 되돌리기·예외용 |
| `full_app`(새) | 줄이지 않은 전체 기능 | 운영자 1줄(통화 작업공간에 넣음) |

- AI 허용 = `ai_no_cap` 또는 `ai_on` 줄이 있음. `ai_no_cap`만 쓰지 않는 까닭: 되돌릴 때 모두에게 '한도 없음'을 주게 되기 때문. 운영자는 지금 줄 그대로라 잠길 일이 없다.
- 화면은 `app_my_features()` 답 하나로 본다(새 요청 없음). 서버 키로 도는 Edge는 새 함수 `public.app_workspace_is_full(p_workspace)`(service_role 전용, 읽기만)로 묻는다.

## 2. AI 끄기

### 2-1. 한 곳: `private.app_ai_month_usage`

AI를 부르는 입구는 모두 '이번 달 한도' 함수(`app_workspace_ai_month`·`app_my_ai_month` → `private.app_ai_month_usage`)를 지난다(운영자 작업공간만 쓰는 수집 함수, 그리고 2-2의 '회의에 이어 붙이기'는 예외 — 뒤의 것은 PR 1에서 맞춤). 이 함수 하나를 바꾼다.

- AI 허용이 아니면 `cap_krw`를 0으로, 새 칸 `ai_off: true`를 더해 돌려준다(허용이면 지금과 같은 값 + `ai_off: false`).
- 지금 배포된 Edge는 "쓴 돈 ≥ 한도(0)"로 읽어 **배포 없이 바로** 429 `ai_monthly_cap`으로 거절한다. 사람별 한도 표(`app_workspace_ai_caps`)에 줄이 있어도 허용이 아니면 0이 먼저다.
- 다음 Edge PR에서 공용 파일 `_shared/ai-user-cap.mjs`가 `ai_off`를 읽어 403 `ai_off`("이 계정에서는 AI 기능을 쓰지 않아요.")로 답한다. 그 전까지 잠깐 "한도(0원)를 다 썼어요" 글이 보일 수 있다.

### 2-2. 입구 전수 표

| 입구 | 한도 판정 | 줄인 작업공간 | 고칠 것(Edge PR) |
|---|---|---|---|
| ai-assist — AI를 부르는 모든 kind | `checkBudget`(30여 곳) | DB만으로 막힘 | 로그인·작업공간 확인 바로 뒤 맨 앞에서 한 번 판정(`ai_month`만 빼고). 저장해 둔 옛 AI 답을 돌려주는 길·앞으로 더할 kind까지 덮는다 |
| ai-assist `meal_photo`·`meal_parse` | 지남 | 막힘 | 거절 코드, 생활 기능(`life`) 키 맞추기 |
| plant-info | 지남 | 막힘 | 거절 코드, 생활 기능(`life`) 키 맞추기 |
| document-actions `brief-start`·`brief-step` | 지남 | 막힘 | 거절 코드만 |
| library-files(제목 짓기·기록 한 줄·사진 한 줄) | 지남(걸리면 AI만 건너뜀) | 올리기는 되고 AI만 빠짐 | 없음 |
| meeting-ai-draft · meeting-ai-ingest | 지남 | 막힘 | 거절 코드만 |
| meeting-transcribe | 받아쓰기 시작 길은 이미 모두 닫혀 있음(`transcribe_off`). 남은 AI는 '회의에 이어 붙이기' 요약 하나 | 막힘 — PR 1에서 작업을 만들 때와 단계마다 `userCap`을 보게 함(**Edge 배포 필요**) | 거절 코드만. 녹음(`rec_start`)은 파일만 남기므로 AI가 아니다. 읽기(`job_read`·`job_list` 등)는 그대로 |
| news-feed · outside-feed | `aiMonthStop` + 화면 입구는 `outside` 키 | 이미 운영자만 | 두 함수 모두 화면 입구가 운영자 기능 키를 먼저 본다(확인함) |
| collector-feed | 사람별 판정 없음 | 작업공간을 서버가 운영자 기능으로 정함 → 해당 없음 | 없음 |
| document-ai-index · page-ai-draft | 지남 | 막힘 | 앱이 부르지 않는 옛 함수 — 따로 지우기 PR 제안 |
| 예약: DB 예약(뉴스·사회운동 채우기) | 운영자 작업공간 몫만 | 해당 없음 | 없음 |
| 뒤에서 이어 하기(`join_tick`) | 단계마다 `userCap`(PR 1) | 기다리던 이어 붙이기는 실패로 끝남(회의 글은 그대로) | 실패 글을 `ai_off` 글로 |
| 예약: GitHub(사본 갱신·폰 알림·파일 받기) | AI 없음 | — | 없음 |

구글 문서 글자 읽기(OCR)·구글 번역은 AI 요금 표 밖이다. 줄인 작업공간에서 번역 입구는 이미 닫혀 있고, 글자 읽기는 3절 기능 표를 따른다.

### 2-3. 화면: AI 단추·칸이 아예 없게

- 판정 한 곳 `app/ai-on.mjs`(새): `aiOn()` = 기능 답에 `ai_no_cap`·`ai_on`이 있음. 답을 아직 모르면 '켬'으로 본다(지금 메뉴 규칙과 같음 — 운영자 화면이 잠깐도 빠지지 않게).
- AI 입구를 부르는 화면 파일 약 70개는 단추·칸을 그릴 때 `aiOn()`이 아니면 **그리지 않는다**(가리기 아님). 저절로 부르는 것(홈 추천·보고 묶기·관심 주제 등)은 부르지 않는다.
- 안전망 한 곳: 공용 요청 길에서 `aiOn()`이 아니면 AI 주소 요청을 보내지 않고 `ai_off`로 끝낸다. 빠뜨린 화면이 있어도 빨간 오류 대신 한 줄 글만 보인다(`app/ai-cap.mjs`가 `ai_off`·`http_403` 글을 알아보게).
- 빠뜨림 막기: "AI 주소를 부르는 파일은 `ai-on.mjs`를 읽는다"를 세는 시험(기준 목록은 줄이기만 허용).
- 내 프로필의 'AI 사용 한도' 줄은 줄인 작업공간에서 그리지 않는다.

## 3. 나머지 기능 좁히기 (`full_app`)

### 3-1. 왜 표 정책만으로 안 되는가

- 자료 표 `app_documents` 하나에 업무 자료·노트 첨부·회의 첨부·일정 사진이 함께 들어간다. 줄을 가르는 표시 칸이 없다.
- 남기는 화면이 자료·드라이브·사진 서버를 함께 쓴다: 노트 첨부(basket-files → document-actions `register-basket-attachment`), 회의 첨부(meeting-files·library-files `meeting_id`), 일정 첨부(google-calendar `attach-file`·`file-photo`, `link-event-photo`), 보드·노트에 사진 넣기와 일기의 그날 사진(gdrive-photos·onedrive-photos 읽기), 드라이브 폴더 잡기·내려받기(workspace-drive).
- 서버 함수의 쓰기는 서버 함수가 스스로 판정한다. 그래서 **Edge 동작 표가 1차 문, 표 정책은 화면이 직접 쓰는 길을 막는 2차 문**이다.

### 3-2. Edge: 공용 문 `_shared/slim-gate.mjs`(새) + 함수마다 동작 표

각 함수가 동작(action)마다 `keep`(그대로) / `full`(전체 기능만) 가운데 하나를 적는다. 표에 없는 동작이 있으면 시험이 깨진다(새 동작이 분류 없이 들어오지 않게). 판정을 읽지 못하면 닫는다(403 `feature_off`). 거절은 쓰기·바깥 호출 전에 한다.

| 함수 | 그대로(keep) | 전체 기능만(full) |
|---|---|---|
| cloud-files | — | 모든 사용자 동작(드라이브 화면·폰 앱 뒤에서 받기/올리기). 예약 훑기는 줄인 작업공간의 기다리는 일을 `feature_required`로 끝낸다 |
| gdrive-photos | 목록·작은 그림·원본 보기(보드 사진 고르기) | 이름 바꾸기·옮기기·휴지통·폴더 만들기·설명 쓰기 |
| onedrive-photos | 연결·`photo`·`photo-urls`·`media-url`·`photos-meta-read`(일기) | `photo-delete`·`photos-meta-write` |
| photo-looks-drive | — | `get`·`list`·`put`(폰 앱 사진 뜻 묶음) |
| library-files | `meeting_id` 있는 올리기(회의 첨부), `photo-brief` 읽기 | 업무 자료 올리기·바꿔 올리기(`replace_document_id`)·`drive-auto`·`previous-keep` |
| document-actions | `document-text`·`html-view`(보기), `register-basket-attachment`, `link-event-photo`, 노트·회의 첨부의 휴지통 | `hwp-open`·`hwp-overwrite`, `rename-file`, `register-drive-file`, 업무 자료의 `trash-file`·`restore-file`·`delete`·`delete-many`·`purge` |
| workspace-drive | `download`·`download-token`(내보내기·보기), 연결에 필요한 폴더 잡기 | `upload`·`drive-mirror`·`drive-place`·`gather-folders` 가운데 업무 자료 쪽(확인 필요: 노트·회의 첨부가 `upload`를 쓰는지) |
| basket-files · meeting-files · google-calendar · google-tasks · note-import | 전부 | — |
| record-backup · account-delete | 전부(내보내기·계정 지우기) | — |
| mcp-read | 5절 물음 1 | |
| wardrobe-sheet · weather-feed · arsenal-photo · tg-send · news-feed · outside-feed · drive-summary · phone-push(운영자 알림) | 이미 운영자 기능 키로 닫힘 | — |

자료 휴지통처럼 '업무 자료 줄'과 '첨부 줄'을 한 동작이 같이 다루는 곳은, 지금 지우기 보호가 쓰는 판정(`_shared/basket-file-origin.ts`의 노트가 가리킴·회의에 붙음)을 그대로 써서 첨부 줄만 허용한다.

### 3-3. DB: 쓰기만 좁히는 정책(읽기는 손대지 않음)

방식은 이미 있는 `app_documents_trash_hidden`과 같은 **restrictive 정책**이다. 기존 owner 정책과 '그리고'로 묶여 좁히기만 한다.

- 끄는 화면만 쓰는 표(사진 태그·낱말·설명·닮은 사진 표, 자료 폴더 표 `app_library_folders`·`app_library_folder_items`): `insert`·`update`·`delete`에 `private.app_workspace_has_feature(workspace_id, 'full_app')`. 대상 표는 "남기는 화면이 쓰지 않음"을 확인한 것만(확인 필요: 사진 표를 일기·보드가 쓰는지).
- `app_documents`: 화면이 직접 하는 것은 고치기(PATCH) 7곳뿐이고 넣기·지우기는 Edge가 한다(읽어서 확인). 그래서 ① 로그인 역할의 `insert`·`delete`는 `full_app`만, ② `update`는 트리거로 "줄인 작업공간은 잇는 칸(사업·조직 잇기, 회의 자료의 분류)만 바꿀 수 있고 제목·파일·태그·날짜는 못 바꾼다". 허용 칸 목록은 남기는 화면 4곳(노트 파일 잇기·회의 분류·조직 상세·자료 조직 잇기)에서 뽑는다. 서버 키 쓰기는 3-2의 Edge 문이 맡는다.
- 드라이브 색인 `app_cloud_items`·작업 표: 서버 키만 쓰므로 Edge 문으로 충분. 정책은 그대로.
- 돌아보기: 확정한 글이 노트 표에 있어 표를 막지 않는다. 화면 길과 AI(`review_report`)만 닫힌다. 글은 노트 내보내기에 들어간다.
- 저장소 버킷은 공유 페이지 사진뿐이다(확인 필요). 공유 링크 만들기는 노트 기능이라 그대로 둔다.

### 3-4. 화면

- `app/menu-model.mjs`: [파일] 하위 줄 [드라이브]·[사진]에 `feature: 'full_app'`, 돌아보기(읽을 거리 고르기 넷째 칸 — 2026-12-26 P11)도 같은 키. [파일] 칸은 [업무 자료] 한 줄로 남는다. `view-loader.js` `VIEW_FEATURES`에 `files`·`photos`·`review`를 더해 주소로 들어와도 홈으로 보낸다(화면 프로그램도 받지 않음).
- 업무 자료 화면: 올리기 칸·끌어다 놓기·고치기·지우기·한글 [편집]·드라이브 자동 등록을 그리지 않는다. 남는 것은 목록·찾기·열어 보기·내려받기·드라이브에서 열기.
- 남기는 화면 안의 끄는 기능 입구(노트 ⋯ [HWP 편집], 홈의 돌아보기·사진 칸, 파일 ⋯ [자료실로 보내기] 등)는 `featureShown('full_app')`으로 그리지 않는다.
- 조직 상세·사업 상세의 자료 칸은 남기는 파일 붙이기다(사전 검사에서 고침): [기기에서 업로드]·끌어 놓기·[자료 업로드 +]·그 줄의 이름 바꾸기는 줄인 계정에도 그린다. 서버는 이 올리기를 '이어진 곳 없는 새 파일'(`upload:new`, keep)로, 이름 바꾸기를 '붙은 줄만'(split)으로 받는다. [정보 수정…]은 전체 기능 계정만.
- 줄인 계정의 화면은 서버가 닫는 읽기(업무 자료의 드라이브 자리 `drive-place`, 내 프로필의 앱 폴더 세기 `gather-folders`)를 아예 묻지 않는다. 화면 시험 `tests/app-e2e/slim-keep.spec.mjs`가 화면이 보낸 요청을 서버 동작 표로 갈라 '닫는 동작 0개'를 본다.
- 공유받은 것: 묶인 사람끼리 공유는 노트·일정·조직·사업 종류뿐이라 그대로 된다. 업무 자료를 다른 사람과 나누는 길은 지금도 없다.

### 3-5. 폰 앱·PC 올리기 도구·예약

| 길 | 줄인 작업공간 |
|---|---|
| 폰 위젯(일정·할 일·빠른 쓰기), 빠른 사진 → 노트 | 그대로 |
| 폰 앱 뒤에서 올리기(업무 자료로) · 클라우드 받기/보내기 · 사진 뜻 묶음 | 서버가 403 `feature_off`. 앱은 다시 시도하지 않고 조용히 멈춰야 한다 — 지금 앱이 403을 어떻게 다루는지 확인 필요(되풀이 시도면 앱 릴리스가 필요) |
| PC 올리기 도구 | 노트 쪽은 그대로, 업무 자료 쪽은 403 |
| 파일 받기 예약(5분마다) | 줄인 작업공간의 기다리는 일을 끝낸다(3-2) |
| 사본 갱신·이전 파일 정리·휴지통 비우기 예약 | 사본 갱신은 운영자 한 곳만. 30일 지난 휴지통 자료 비우기는 그대로 돈다(전에 본인이 버린 것만) |
| 자료실↔드라이브 맞추기(열려 있는 PR) | library-files·workspace-drive를 같이 고친다 — 그 PR이 먼저 들어간 뒤 Edge PR을 올린다 |

## 4. 내보내기(지금 상태)

- 길: 내 프로필 [내 기록 백업](record-backup). 본인 구글 드라이브의 백업 폴더에 종류별 읽기용 문서 1개 + 표마다 CSV. 서버에는 사본이 없다. 읽기는 본인 로그인으로만 한다.
- 담기는 것: 노트(보드·메모·댓글 포함), 조직·사업 보고, 일정·할 일 연결 기록(원본은 구글), 회의·주간 보고, 프로젝트·**자료 목록**, 습관·별표·저장한 글, 가족 기록(고를 때), 원장.
- 업무 자료 **파일 자체는 담기지 않는다.** 목록(이름·분류·드라이브 주소)만 담긴다. 원본은 이미 본인 드라이브에 있다.
- 빠진 것: ① 사진 화면에서 단 태그·낱말·설명 표가 백업 종류에 없다(사진 원본은 본인 드라이브·원드라이브에 있음) → 화면을 끄기 전에 종류 하나로 더한다. ② 구글 드라이브를 연결하지 않은 사람은 내보낼 길이 없다 → 드라이브 연결 단추는 줄인 작업공간에도 남긴다. ③ 녹음 받아쓴 글이 회의·노트에 붙지 않은 채 남은 것이 있는지 확인 필요.
- 줄인 뒤에도 백업은 그대로 돈다(읽기만 쓰고, 드라이브 연결·내려받기는 keep).
- **2027-01-01(이슈 #5561): 안내와 [파일로 받기].** 전체 기능이 없는 작업공간에 들어오면 홈 맨 위에 '쓴 기록을 받아 두세요' 칸이 보인다(홈이 아닌 화면으로 들어오면 맨 위 알림 줄). [나중에]는 이레 뒤 다시, 끝까지 받으면 사라지고 내 기록 백업에 '마지막으로 받은 날'만 남는다. 저장은 화면 기억 `record_backup`의 `later`·`got`(migration `20270207000000`). 기능 목록을 모르면 보이지 않는다.
- **[파일로 받기]**(전체 기능이 없는 작업공간의 내 기록 백업 첫 단추): 구글 연결 없이 zip 하나. 읽을 표와 조건은 서버 `record-backup ?action=tables`가 드라이브 백업과 같은 목록(`model.mjs` `CATEGORIES`)에서 주고, 기록은 화면이 본인 로그인으로 직접 읽는다(owner RLS 그대로, 줄 수 상한 없음).
  - 담는 것: 노트마다 문서(HTML), 종류마다 읽기 쉬운 글, 모든 표의 csv와 원본 json, 첨부 목록, 안내 글.
  - 휴지통: 담기지 않는다. DB의 숨김 정책(`app_*_trash_hidden`)이 화면 로그인 읽기에서 휴지통 줄을 빼기 때문이고, 드라이브 백업도 같다. 받기 화면과 안내 글에 '되살린 뒤 다시 받아 주세요'라고 적는다.
  - 담지 않는 것(화면과 안내 글에 적음): 붙인 파일·사진 자체(본인 드라이브·원드라이브), 일정·할 일 원본(본인 구글).
  - 못 읽은 표가 있으면 '(일부)' 파일과 빠진 목록을 보이고 '모두 받았어요'라고 하지 않으며, 안내도 남는다.
  - 폰 앱 화면은 만든 파일을 내려받지 못한다. 그 자리에는 폰 브라우저로 같은 화면을 여는 줄만 있다.

## 5. 순서와 되돌리기

차례: **허용 줄 넣기 → 개수 확인 → 막기.**

1. PR 1의 DB가 키 둘을 더하고 `full_app`을 운영자에게 넣는다. `full_app`을 읽는 곳이 아직 없어 영향이 없다.
2. 개수 확인(아래 SQL) — 운영자 줄이 모두 1이어야 다음으로 간다.
3. 같은 적용 안에서 AI 함수가 바뀐다. 운영자는 `ai_no_cap` 줄이 있어 그대로다. 적용 스스로 "허용 줄 1, 통화 작업공간과 같은 곳"이 아니면 전체 취소한다.
4. 화면 PR → Edge PR → 정책 PR 차례로 막는다. Edge·정책은 판정을 못 읽으면 닫히므로, 배포마다 운영자 화면에서 올리기 1번·AI 1번을 눌러 본다.

사전 확인(개수만, 내용은 읽지 않음):

```sql
select count(*) from public.app_workspaces;
select feature, count(*) from public.app_operator_features where feature in ('calls','ai_no_cap','ai_on','full_app') group by 1;
select count(*) from public.app_operator_features a join public.app_operator_features c
  on c.workspace_id = a.workspace_id and c.feature = 'calls' where a.feature in ('ai_no_cap','full_app');   -- 2여야 함
select count(distinct f.workspace_id) from public.app_operator_features f
  where not exists (select 1 from public.app_operator_features c where c.workspace_id = f.workspace_id and c.feature = 'calls'); -- 운영자 아닌데 기능 줄이 있는 곳 수
select count(distinct workspace_id) from public.app_ai_daily_usage
  where day >= date_trunc('month', timezone('Asia/Seoul', now()))::date;                                  -- 이번 달 AI를 쓴 곳 수
select count(*) from public.app_workspace_ai_caps;
```

한 번에 되돌리기(코드 배포 없음, 화면·Edge·정책이 같은 표를 읽으므로 한 문장):

```sql
-- AI만 되돌림(월 한도는 그대로 적용됨)
insert into public.app_operator_features (workspace_id, feature) select id, 'ai_on' from public.app_workspaces on conflict do nothing;
-- 나머지 기능 되돌림
insert into public.app_operator_features (workspace_id, feature) select id, 'full_app' from public.app_workspaces on conflict do nothing;
-- 다시 줄일 때: 통화 작업공간이 아닌 곳의 그 키 줄만 지운다
```

화면은 다음에 열 때 기능 답을 다시 읽어 저절로 돌아온다. 한 사람만 예외로 풀 때도 그 작업공간에 줄 하나를 넣으면 된다.

위험

- 허용 표 키 검사를 다시 만드는 다른 PR이 옛 키 목록을 들고 있으면 그 적용이 스스로 멈춘다(안전한 쪽). 열려 있는 DB PR은 새 목록으로 맞춘다.
- 운영자 아닌 작업공간에 다른 기능 줄(서식 규칙·낱말 묶음 등)이 있으면 그 사람도 줄인 작업공간이다. 위 개수로 먼저 본다.
- 기능 답을 못 읽은 순간에는 화면이 전체 메뉴를 그린다(지금 규칙). 서버가 거절하므로 자료는 안전하고, 거절은 한 줄 글로만 보인다.
- 줄이는 순간 기다리던 받아쓰기·파일 받기 일은 실패로 끝난다. 원본 녹음·파일은 본인 드라이브에 그대로다.

## 6. PR 나누기

| # | 종류 | 내용 | 크기 | 겹치는 파일 | 시험 |
|---|---|---|---|---|---|
| 1 | DB + 소식(+ Edge 두 줄) | 키 `ai_on`·`full_app`, 운영자 `full_app` 1줄, `private.app_ai_month_usage` 교체, `app_workspace_is_full` 새 함수, 소식 파일 1개, meeting-transcribe 이어 붙이기에 한도 판정 | 작음 | 허용 표 키 검사(다른 DB PR과 앞뒤로) | `tests/auth-handoff/ai-user-cap-db.test.mjs`에 더함(허용 없으면 한도 0·`ai_off`, 운영자 그대로, 권한 그대로) + 짝 문서(precheck·postcheck·rollback·summary) |
| 2 | Edge(AI) | `_shared/ai-user-cap.mjs` `ai_off` 403, ai-assist 맨 앞 문, 거절 코드 옮기기, 식사·식물 `life` 키 맞추기 | 중간 | ai-assist/handler.ts, meeting-transcribe/index.ts | `tests/edge-isolation/ai-assist.test.mjs`·`meeting-transcribe.test.mjs`에 `ai_off` 줄(모든 kind가 AI 호출 0번으로 403) |
| 3 | 화면(AI) | `app/ai-on.mjs`, 공용 요청 안전망, 화면 묶음별로 AI 단추·칸 빼기(3a 공통·홈·노트 / 3b 조직·사업·회의·녹음 / 3c 일정·파일·나머지) | 큼(셋으로) | app/ai-cap.mjs, 화면 약 70개 | `tests/ai-on-callers.test.mjs`(새: 부르는 파일은 판정을 읽음), 화면 시험 `ai-off-screens.spec`(새: 줄인 계정에 AI 단추 0개·오류 0개, 운영자 계정은 그대로) |
| 4 | 화면(기능) | 메뉴·주소 막기, 업무 자료 보기 전용, 남기는 화면 안 입구 빼기, 사진 표 백업 종류 더하기(Edge record-backup 한 줄) | 중간 | app/menu-model.mjs, view-loader.js, library-upload.js | `tests/menu-model.test.mjs`에 `full_app` 줄, 화면 시험 `slim-menu.spec`(새) |
| 5 | Edge(기능) | `_shared/slim-gate.mjs`, 함수별 동작 표(cloud-files → 사진 둘 → library-files → document-actions → workspace-drive 차례, 하나씩 배포) | 큼(둘로: 5a 드라이브·사진 / 5b 자료) | 각 함수 handler, 열려 있는 자료실↔드라이브 PR | `tests/security/slim-gate-actions.test.mjs`(새: 분류 없는 동작 0개, full 동작은 쓰기 전에 403, keep 동작은 통과) |
| 6 | DB(정책) | 3-3의 restrictive 정책·`app_documents` 트리거, (물음 1이 '끔'이면) MCP 문지기에 `full_app` | 중간 | 정책 이름 기준선 시험 | `tests/security/slim-rls.test.mjs`(새: 읽기 정책 수 그대로, 줄인 작업공간 쓰기 거절, 운영자·남기는 화면의 4곳은 통과) |

- PR 1은 DB가 중심이라 가장 빨리 나간다. 적용 즉시 AI 입구가 닫힌다('회의에 이어 붙이기'만 meeting-transcribe 배포 뒤). 소식 파일이 같은 PR에 있어 배포와 함께 소식이 나간다.
- PR 4(화면)를 PR 5·6(서버)보다 먼저 내면 이용자가 거절 글을 볼 일이 거의 없다. 서버 문이 다 들어가야 '막았다'고 말한다.

## 7. 이용자 소식

길: `app/release-notes/YYYYMMDD-HHMM-이름.json`의 `changes` 줄이 main 배포 때 서버에서 이용자 '업데이트 소식'으로 저절로 나간다(한 줄 100자, 3줄까지). 운영자는 소식마다 거두거나 다시 보낼 수 있다. 폰 알림·메일은 쓰지 않는다. PR 1에 한 번, PR 4에 한 번(같은 글을 줄여서) 넣는다.

PR 1의 소식 글은 `app/release-notes/20261224-2000-slim-service.json`에 있다. 화면·서버 문(PR 4·5)이 아직이라 드라이브·사진·돌아보기는 '차례로 닫는다'고 적었다.

`checks` 칸(운영자만 봄): "운영자 계정에서 AI·올리기가 전과 같은지", "다른 계정에서 AI 단추가 보이지 않는지".

## 8. 사용자에게 물을 것

1. 이용자의 Claude 연결(자기 기록을 자기 Claude로 읽기)도 끌까요? — 추천: 끔(문지기 한 곳에 `full_app`을 더함). 남기면 운영 비용은 거의 없지만 자료·사진 읽기 도구도 같이 남는다.
2. 남기는 화면의 파일 붙이기(노트·회의·일정 첨부)는 계속 되게 둘까요? — 추천: 그대로. 붙인 파일은 본인 드라이브에 올라가고 업무 자료 목록에 줄이 생긴다. 막으면 노트·회의가 글만 남는다.
3. 일기에 보이는 그날 사진(본인 원드라이브)과 보드에 사진 넣기는 보기만 남길까요? — 추천: 보기만 남김(지우기·설명 고치기는 닫음).
