# 구글 OAuth 심사(동의 화면 권한 인증) 준비 — 체크리스트

작성: V88-G1(2026-12-07). 공개 저장소 문서다: 실제 이름·메일·계정·토큰은 쓰지 않는다. 데모는 가짜 자료만 쓴다.
앞 문서: `docs/design/google-brand-verification.md`(브랜딩·창구 둘), 원장 행 `OPS-구글브랜딩`(`docs/roadmap.md`).

## 0. 전제(코드가 어디까지 됐나)

> **2026-12-11 갱신(LANE-PLAN, 요청 #3645)**: #3551(구글 권한 둘로 나누기)은 **아직 열림·merge 전**이다(최신 main 기준). 그래서 아래 표·대본은 '#3551 merge + Edge 배포 뒤' 모양 그대로 두고, 그 전에는 §5 1번에서 멈춘다. 동의 화면 이름(브랜딩)은 #3551과 상관없이 먼저 할 수 있어 §7에 따로 뺐다. 이 문서는 옛 초안 PR #3687(옛 저장소 역사 위라 main과 합칠 수 없음)을 최신 main 위에 옮긴 것이다.

- 코드 쪽 권한 줄이기는 PR #3551(구글 창구 둘: 모두 `drive.file`, 드라이브 전체는 사용자 전용 창구)에 있다. **이 문서의 권한 표는 #3551이 main에 들어가고 Edge가 배포된 뒤의 모양**이다. 그 전에는 앱이 아직 `drive`·`include_granted_scopes`로 요청하므로 영상을 찍지 않는다.
- 사용자 전용 창구(`drive` 전체)는 별도 구글 클라우드 프로젝트·'테스트' 상태라 **심사 대상이 아니다.** 심사 신청에 넣지 않는다.
- 앱 이름은 **WORK ON+**(로그인 화면·about·동의 화면이 글자까지 같아야 한다). 구글 콘솔 '브랜딩'의 앱 이름이 옛 이름이면 먼저 고친다(아래 §6 1번).

## 1. 요청하는 권한 범위 표

콘솔 '데이터 액세스'에 올릴 목록은 아래 6개와 글자까지 같아야 한다(코드 쪽은 `tests/security/google-oauth-scopes.test.mjs`가 지킨다). 이 밖의 권한(`drive`·`drive.readonly`·`tasks.readonly`·`calendar` 전체 등)은 콘솔에서 뺀다.

| 범위 | 왜 필요한가(일상어 한 줄) | 화면 어디서 쓰나 |
| --- | --- | --- |
| `openid` | 누가 로그인했는지 확인해요. | 로그인 화면 [구글로 로그인] |
| `email` | 연결한 구글 계정을 화면에 보여 줘요. | 내 프로필 › 연결된 계정 표시 |
| `profile` | 구글 로그인(Supabase 로그인 버튼)이 기본으로 함께 요청해요. 이름·사진은 저장하지 않아요. | 로그인 화면(**확인 필요**: 콘솔 목록에 포함할지, 로그인 설정에서 뺄 수 있는지 CC가 콘솔·로그인 설정에서 확인) |
| `https://www.googleapis.com/auth/calendar.calendarlist.readonly` | 내 캘린더 목록을 읽어 앱 달력에 보여 줄 캘린더를 고르게 해요(읽기만). | 달력 › 캘린더 고르기 |
| `https://www.googleapis.com/auth/calendar.events` | 고른 캘린더의 일정을 앱 달력에 보여 주고, 앱에서 만들고 고친 일정을 구글 캘린더에 반영해요. | 달력(일정 보기·만들기·고치기) |
| `https://www.googleapis.com/auth/tasks` | 내 구글 할 일을 앱에서 보고 추가·완료·수정해요. | 할 일 화면 [구글 할 일 연결] |
| `https://www.googleapis.com/auth/drive.file` | 앱이 올린 파일·폴더만 내 드라이브에 저장하고 다시 읽어요. 내 드라이브의 다른 파일은 못 봐요. | 파일 올리기(자료실·노트 첨부·회의 녹음·읽기용 사본·백업) |

심사 분류(추정, 콘솔 '데이터 액세스' 표시로 확인): `calendar.*`·`tasks`는 민감 범위, `drive.file`·`openid`·`email`·`profile`은 비민감, 제한(restricted) 범위는 요청하지 않는다. 제한 범위가 없으면 보안 평가(CASA)는 필요 없다는 것이 지금까지 아는 규칙이나, 콘솔 안내를 우선한다.

## 2. 심사 제출용 설명 문구 초안(영어 — 구글 심사 양식은 영어로 쓴다)

**앱 설명(App description)**

> WORK ON+ is a personal work-management app. Each signed-in user has one private workspace that only that user can read. The app shows the user's own Google Calendar events and Google Tasks next to their notes and files, and stores files the user uploads in the user's own Google Drive.

**범위별 사용 이유(Scope justification)** — 칸마다 그대로 붙여 넣는다.

- `calendar.calendarlist.readonly`: "Reads the list of the user's calendars so the user can choose which calendars are shown in the in-app calendar. Read-only."
- `calendar.events`: "Shows events from the calendars the user chose, and writes back only the events the user creates, edits or deletes inside the app. We do not read or change events the user did not select."
- `tasks`: "Shows the user's Google Tasks lists in the app and applies the user's own add / complete / edit / delete actions to Google Tasks. Read-only access is not enough because those edits are written back."
- `drive.file`: "Stores files the user uploads through the app (documents, note attachments, meeting recordings, backups) in a folder created by the app in the user's own Drive, and reads or deletes only those app-created files. The app cannot see any other file in the user's Drive. The narrower per-file scope is sufficient, so no broader Drive scope is requested."
- `openid`, `email`: "Identifies the signed-in user and shows which Google account is connected."
- `profile`(콘솔에 두기로 하면): "Requested by the Google sign-in button by default. Name and picture are not stored." *(확인 필요 항목 — §1)*

**데이터 사용·보관 설명(Data use)**

> Google user data is used only to provide the features above to the same user. It is not sold, not used for advertising or credit decisions, and not given to data brokers. Each user's data is stored in that user's private workspace; the database lets only the workspace owner read or write it. Staff do not open user content; routine checks look at counts only. A user can delete the account and all workspace data in the app (Profile › Account) or via the public deletion page, and can revoke access in their Google Account at any time. Use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.

**AI 처리 관련(심사관이 물을 수 있는 부분)**: 사용자가 AI 기능을 직접 눌렀을 때만 그 기능에 필요한 내용이 AI 처리 업체로 간다는 점이 개인정보 처리방침 5절에 적혀 있다. 영어 칸에도 한 줄 더한다: "AI features run only when the user starts them; the content is sent only to produce that result and is not used to train models." *(AI 업체 약관상 학습 미사용 여부는 CC가 확인한 뒤 확정 — 확인 필요)*

**제출 링크(콘솔 '브랜딩')**: 홈페이지 `https://bokdoong.com/work/about/`(2026-12-29 전에는 `workonplus.com`, 그 주소도 계속 열림), 개인정보 처리방침 `…/about/privacy/`, 이용 약관 `…/about/terms/`, 계정 삭제 `…/about/delete-account/`. 처리방침 3절의 권한 표가 위 §1 표와 같아야 한다(`tests/about-privacy-page.test.mjs`).

## 3. 데모 영상 대본

조건(구글 요구): ① 동의 화면과 주소창(클라이언트 ID가 보이는 주소)이 보인다 ② 구글 화면은 **영어**로(브라우저·구글 계정 언어를 English로) ③ 요청 범위마다 앱에서 어디에 쓰는지 보여 준다 ④ 가짜 자료만. 길이 3~5분, 비공개(일부 공개) 링크로 올린다.

준비: 영상 전용 가짜 구글 계정 1개(실제 업무 계정 금지), 그 계정에 가짜 캘린더 '데모 일정'·가짜 할 일 목록 '데모 할 일'을 미리 만든다. 앱 쪽은 처음 쓰는 작업공간(연결 전 상태). 화면 녹화는 PC 크롬, 해상도 1280 이상.

| 순서 | 화면 | 누를 것·말할 것 | 보여 줄 가짜 자료 |
| --- | --- | --- | --- |
| 1 | 처음 소개(10초) | 앱 이름 WORK ON+과 한 줄 소개. 주소창에 앱 주소가 보이게. | — |
| 2 | 로그인 | [구글로 로그인] → **동의 화면(영어)**: 요청 항목(이름·이메일) 보여 주고 [Continue]. 주소창에 `client_id`가 보이게 멈춘다. | 가짜 계정 |
| 3 | 앱 첫 화면 | 아직 아무것도 연결 안 된 상태임을 보여 줌. "캘린더·할 일·드라이브는 사용자가 직접 연결을 눌러야만 요청한다"고 말한다. | — |
| 4 | 달력 › [구글 캘린더 연결] | 누르면 **동의 화면(영어)**: `See and edit events on all your calendars`(calendar.events)와 `See the list of Google calendars you’re subscribed to`(calendarlist.readonly) 문구가 읽히게 멈춤 → [Allow]. | — |
| 5 | 달력 › 캘린더 고르기 | 캘린더 목록에서 '데모 일정'만 켠다(calendarlist 사용처). 일정이 달력에 뜸. | 가짜 일정 2~3개('가상 회의') |
| 6 | 달력 › 일정 만들기·고치기 | 앱에서 '데모 점검' 일정을 만들고 시간을 고친다 → 구글 캘린더 화면(새 탭)에 반영된 것 확인(calendar.events 쓰기). 일정 삭제도 한 번. | 가짜 일정 |
| 7 | 할 일 › [구글 할 일 연결] | **동의 화면(영어)**: `See, edit, create, and delete all your Google Tasks`(tasks) 보여 주고 [Allow]. | — |
| 8 | 할 일 | '데모 할 일' 목록이 보임 → 앱에서 할 일 추가·완료 → 구글 할 일(새 탭)에서 같은 변화 확인. | 가짜 할 일 3개 |
| 9 | 파일 › [구글 드라이브 연결] | **동의 화면(영어)**: `See, edit, create, and delete only the specific Google Drive files you use with this app`(drive.file) 보여 주고 [Allow]. "앱이 만든 파일만 다룬다"고 말한다. | — |
| 10 | 파일 올리기 | 가짜 문서 `데모-회의록.txt` 올림 → 구글 드라이브(새 탭)에 앱이 만든 폴더 안에 파일이 생긴 것 확인. 드라이브의 다른 개인 파일은 앱에서 안 보인다고 말한다(앱 목록에 없음을 보여 줌). | 가짜 파일 1~2개 |
| 11 | 내 프로필 › 계정 | [계정 삭제] 단계 화면까지만 보여 줌(누르지 않음). 구글 계정 › 타사 연결 관리에서 접근을 끊을 수 있다고 안내. | — |
| 12 | 마무리 | 처리방침 3절의 권한 표 화면을 잠깐 보여 줌. | — |

주의: ① 4·7·9번 동의 화면은 **각 연결마다 한 번씩** 따로 뜬다(권한을 합쳐 묻지 않는다 — 이것이 #3551의 목적). 합쳐서 뜨면 코드가 아직 옛 모양이므로 찍지 않는다. ② 영상에 실제 사람 이름·단체·메일이 보이면 안 된다(가짜 계정 이름도 '데모 사용자'로). ③ 비밀번호·2단계 인증 코드가 화면에 나오지 않게 한다.

## 4. 캡처 목록(제출·보관용, 모두 가짜 자료)

1. 로그인 화면(앱 이름 WORK ON+가 보이는)
2. 로그인 동의 화면(영어, 주소창 `client_id` 포함)
3. 달력 연결 동의 화면(영어, 두 범위 문구 모두 보이게)
4. 달력: 연결 뒤 일정 목록 / 캘린더 고르기 창
5. 할 일 연결 동의 화면(영어) / 연결 뒤 할 일 목록
6. 드라이브 연결 동의 화면(영어, `drive.file` 문구)
7. 파일 올리기 뒤 구글 드라이브의 앱 폴더(다른 파일은 안 보임)
8. 소개 페이지(`about/`)·처리방침 3절 표·계정 삭제 페이지
9. 콘솔: 브랜딩(앱 이름·로고·주소 4개), 데이터 액세스(6개 목록), 승인된 도메인
10. (참고) 콘솔 '대상' 화면: 게시 상태·사용자 유형

## 5. 제출 순서(실행 단계)

1. (CC) #3551 merge → 필요하면 DB 표 적용 → Edge 배포(한 번에 하나, 되돌리기 ref 기록) → 사용자 전용 창구 비밀값 2개 등록은 **사용자 전용 창구용**이므로 심사와 무관하게 별도 진행.
2. (CC) 콘솔 '데이터 액세스'를 §1의 6개로 맞춘다(`drive`·`tasks.readonly` 제거). 앱 이름을 WORK ON+로, 로고·주소 4개 확인.
3. (CC) 가짜 계정·가짜 자료를 준비하고 §3 순서를 한 번 연습(앱 쪽 흐름·동의 화면 문구 확인).
4. (사용자) 영상 촬영·업로드.
5. (사용자) 콘솔 '인증 센터'에서 제출 + 구글 메일 답장. (CC가 문구는 §2에서 복사해 초안으로 준다.)
6. 구글 회신이 오면 CC가 일상어로 요약하고 필요한 고침을 PR로 올린다.

## 6. 사용자 할 일(따로 모음)

CC가 못 하는 것만 적었다. 나머지(콘솔 설정 값·문구·가짜 자료 준비·연습·배포)는 CC가 한다.

1. **로그인·2단계 인증**: 구글 클라우드 콘솔·가짜 구글 계정 로그인(2단계 인증 코드 입력).
2. **영상 촬영**: §3 대본대로 PC 화면 녹화(브라우저·구글 계정 언어 English) → 비공개(일부 공개) 링크로 올림. 약 5분.
3. **콘솔 제출**: '인증 센터'에서 [제출] 버튼(설명 문구·영상 링크 붙여 넣기는 CC 초안 그대로). 제출 전 한 번 눈으로 확인.
4. **구글 심사 메일 답장**: 심사 쪽에서 오는 메일에 답장(초안은 CC가 줌).
5. 결정 하나: 로그인의 `profile` 권한을 콘솔 목록에 둘지(§1) — CC가 확인한 뒤 추천안으로 물어본다.

(작성 시점에 확인하지 못한 것: 콘솔의 현재 '데이터 액세스' 목록과 앱 이름 표시 — 이 웹 세션은 콘솔·production을 볼 수 없다. CC가 콘솔에서 확인해 이 문서의 '확인 필요' 줄을 지운다.)

## 7. 할 일 목록 — 콘솔 조작은 여기만 보면 된다 (2026-12-11, 요청 #3645)

요청 #3645는 두 줄이다: ① 동의 화면에 보이는 이름을 WORK ON+로 ② OAuth 심사 통과. ①은 #3551 없이 지금 할 수 있고, ②는 #3551 merge·배포 뒤다.

### 7.1 ① 동의 화면 이름(브랜딩) — 지금 가능

| # | 할 일 | 누가 | 확인 |
| --- | --- | --- | --- |
| 1 | 구글 클라우드 콘솔 로그인(2단계 인증) | 사용자 | — |
| 2 | 'Google 인증 플랫폼 › 브랜딩': 앱 이름 `WORK ON+`(로그인 화면·`about/` 첫 줄과 글자까지 같게), 로고 `about/nojoplus-logo-120.png`(120×120), 지원 메일(공개용 주소), 홈페이지·처리방침·약관 주소(§2 제출 링크) | CC(브라우저 연결 시) | 저장 뒤 화면 캡처(§4 9번) |
| 3 | '승인된 도메인'에 `bokdoong.com`(옛 `workonplus.com`은 남김) | CC | 같은 화면 |
| 4 | 구글 Search Console에서 `bokdoong.com` 소유 확인(DNS TXT 한 줄 — Cloudflare) | CC(Cloudflare·Search Console 로그인 필요 시 사용자) | Search Console '확인됨' |
| 5 | **[확인 필요]** 로그인 돌아오는 주소가 Supabase 프로젝트 주소(`<프로젝트>.supabase.co`)라 '승인된 도메인'에 그 도메인이 필요하다고 나오면, 그 도메인은 우리가 소유 확인을 할 수 없다. 그러면 브랜드 인증이 막힐 수 있고 Supabase 맞춤 도메인(로그인 주소를 우리 도메인으로)이 필요하다 — 콘솔 안내를 보고 CC가 일상어로 보고, 맞춤 도메인은 비용·설정이 드는 결정이라 사용자에게 묻는다 | CC 확인 → 사용자 결정 | 콘솔 경고 문구 캡처 |
| 6 | '인증 센터'에서 브랜드 인증 신청(이름·로고만 — 권한 심사와 별개) | 사용자([제출] 누르기) | 구글 메일(영업일 며칠) |
| 7 | 구글 메일 답장 초안 → 사용자가 보냄 | CC 초안, 사용자 | — |

### 7.2 ② OAuth 권한 심사 — #3551 merge·배포 뒤

| # | 할 일 | 누가 | 앞 조건 |
| --- | --- | --- | --- |
| 1 | #3551 검토·merge → Edge 배포(한 번에 하나, 되돌리기 ref) | CC | CI 초록 |
| 2 | 사용자 전용 창구(드라이브 전체) 비밀값 등록 — 심사와 무관, 별도 | 사용자(대시보드 붙여 넣기) | 1 |
| 3 | 콘솔 '데이터 액세스'를 §1 6개로(`drive`·`tasks.readonly` 등 빼기), `profile` 결정(§1 확인 필요) | CC | 1 |
| 4 | 가짜 구글 계정·가짜 자료 준비, §3 대본 연습(동의 화면이 연결마다 따로 뜨는지) | CC | 3 |
| 5 | 영상 촬영·업로드(일부 공개) | 사용자 | 4 |
| 6 | '인증 센터' 권한 심사 제출(§2 문구 붙여 넣기) | 사용자 | 5 |
| 7 | 구글 회신 요약·고침 PR | CC | 6 |

- 비밀값·인증 코드·실제 계정 메일은 채팅·문서·PR에 쓰지 않는다.
- 끝나는 조건(#3645 ④): 콘솔 설정 완료 + 브랜드 인증·권한 심사 통과 메일 확인.
