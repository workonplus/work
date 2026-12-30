# STUDY-TAB — 생활 › 공부 (한국사 하루치 · 직업기초능력 · 영어 말하기 연습)

사용자 결정(2026-12-30): 문제를 보고 시간에 맞춰 녹음하고 채점받는 말하기 연습과, 하루 20~30분씩 하는 한국사 공부를 앱 안의 한 칸으로 만든다.
표기: **[사실]** 코드·시험으로 확인 / **[추정]** 운영·실기기에서 보지 못함.

## 1. 자리

- 생활 하위 줄 맨 끝 [공부](`?view=study`, NCS는 `&st=ncs`, 말하기는 `&st=speak`). 전체 기능(`full_app`) 작업공간 전용: 메뉴·경로·표·AI 모두 서버와 화면이 거절한다.
- 그리는 주인은 `app/study-view.js` 하나. 보기마다 `app/study/history.js`·`app/study/ncs.js`·`app/study/speak.js`와 그 자료를 처음 열 때 불러온다. 한국사와 NCS가 함께 쓰는 푸는 틀(한 문항·이어 풀기·모의·나가기 묻기)은 `app/study/quiz.js` 하나다. 셈은 `app/study-model.mjs`, 서버 길은 `app/study-data.js`.
- 푸는 중에는 보기 바꾸기 줄을 두지 않고, 뒤로가기 한 겹이 [나가기]다. 하루치는 진도가 남으므로 묻지 않고, 모의를 푸는 중이면 [나가기]·뒤로가기·다른 화면 가기 모두 '모의를 그만할까요?'를 묻는다(뒤의 둘은 라우터 공용 확인창 — `createBackLayer`의 `leaveText`, `kptu:before-view-change`의 `ask`).

## 2. 한국사

- 하루치 33개: 복습(많아야 10개) → 이야기 → 확인 → 문제 → 순서. 멈춘 자리도 진도라 다른 기기에서 이어 한다.
- 틀리면 다음 날, 맞힐 때마다 3·7·14·30일 뒤 다시 나온다(처음 맞힌 것은 7일 뒤).
- 배운 데까지 10문제, 모의 25문제(40분, 시대마다 정한 수), 요약 노트. 시험일을 정하면 하루 몫을 셈한다. 시험일은 코드에 넣지 않고 사용자가 화면에서 정한다.
- 문제 150개·연도 100개는 새로 쓴 것이고 실제 기출이 아니다. 화면에도 그렇게 적는다.

## 2-1. 직업기초능력(NCS) (2026-12-31 사용자 요청)

- 하루치 27개(유형 하나씩, 의사소통·수리·문제해결을 번갈아 한 뒤 나머지 일곱 영역): 복습(많아야 10개) → 푸는 법 세 줄과 보기 문제 하나 → 그 유형 문제 6~8개. 모두 한 번씩 하면 한 지 가장 오래된 유형부터 다시 한다.
- 문제마다 걸린 시간을 보인다. 목표는 60초이고 넘으면 누런빛이 될 뿐 끊지 않는다. 진도 모양·복습 간격(1·3·7·14·30일)은 한국사와 같다.
- 영역별 풀기 10문제까지(덜 푼 것부터, 일곱 영역은 지금 8문제), 모의 둘: 세 영역 30문항 30분, 열 영역 40문항 45분. 끝나면 영역마다 맞은 수와 걸린 시간. 시간이 끝나면 저절로 채점한다.
- 문제 196개(의사소통 40 · 수리 50 · 문제해결 50 · 나머지 일곱 영역 8씩)는 모두 새로 쓴 5지선다이고 실제 기출이 아니다. 화면에도 그렇게 적는다. 회사 이름·실제 법령에 기대는 문제는 두지 않고, 규정 문제는 지문 안의 가상 규정으로만 푼다.
- 자료 `app/study/ncs-items.mjs`: 문제 `[번호, 자료 글, 물음, 보기 다섯, 정답 번호, 해설, 표]`. 표는 `{n: 이름, h: 머리 칸, r: 줄}`이고 진짜 표로 그린다. 번호를 바꾸지 않고 끝에 더하기만 한다. 영역의 끝 번호는 `study-model.mjs` `AREAS`.
- 검산 `tests/study-ncs.test.mjs`: 셈 58문제는 식·탐색으로 다시 구하고, 논리·판단 57문제는 모든 경우를 세어 맞는 보기가 꼭 하나인지 본다(수리·문제해결 100문제는 모두 포함). 나머지 81문제는 읽고 판단하는 문제라 사람이 눈으로 본 것이다. 문제를 바꾸면 검산도 함께 바꾼다. 정답 번호가 한쪽에 몰리거나, 정답만 유난히 긴 문제가 많거나, 말하는 이의 ‘나’와 사람 이름 ‘나’가 겹치면 시험이 실패한다.

## 3. 영어 말하기

- 문항 틀(번호·준비·답변 초): 1~2 지문 읽기 45·45 / 3~4 사진 45·30 / 5~7 질문 3·15, 15, 30 / 8~10 표 읽기 45 뒤 3·15, 15, 30(10번 질문은 두 번) / 11 의견 45·60.
- 3문제(사진·7번·의견), 전체 11문항, 종류별 연습, 새 문제, 내 사진(서버에 올려 두지 않음).
- 답이 끝나면 받아쓴 글을 보이고 사용자가 잘못 적힌 낱말을 수정한 뒤 [채점하기]. 끝난 때·입 떼기까지·가장 긴 멈춤은 화면이 소리 크기로 잰다.
- 발음은 채점하지 않는다. 점수·등급은 어림한 값이다.
- 폰 앱은 웹뷰가 마이크를 거절해 안내만 보인다 **[사실]**(`MainActivity.kt`의 `onPermissionRequest`). 삼성 인터넷·크롬 실기기는 **[추정]**.

## 4. 저장(표 `app_study`, migration `20270131000000_study_tab`)

- 과목 이름은 `history`·`speaking`·`ncs` 셋만 받는다(`ncs`는 `20270131004000_study_ncs`가 더함).
- 과목마다 진도 한 줄(`state`) + 말하기 답마다 한 줄. 본인 작업공간 주인만, 전체 기능만. 화면이 지우는 길은 없다. 4000줄에서 막는다.
- 고칠 때는 본 판(`rev`)을 조건으로 보낸다. 다른 기기가 먼저 고쳤으면 그 값을 다시 읽어 내 고침을 얹는다.
- 답 줄에는 받아쓴 글·걸린 시간·점수만 있다. 소리와 사진은 없다.
- 이 표를 읽는 다른 기능(공유·찾기·원장·백업·AI 연결)은 없다. `study-tab-isolation.test.mjs`가 지킨다. 백업에 넣을지는 따로 정한다.

## 5. AI(`ai-assist` 쓰임 네 가지, `study.ts`)

| 쓰임 | 하는 일 | 하루 횟수 |
| --- | --- | --- |
| `study_hear` | 답 소리(70초까지, 11개까지) → 글 | 40 |
| `study_grade` | 글·문제·시간(사진 문제는 사진도) → 점수·고칠 점·나은 답 | 40 |
| `study_ask` | 보고 있는 내용 + 질문 → 쉬운 설명 | 60 |
| `study_new` | 새 연습 문제 하나 | 20 |

- `study_ask`는 한국사와 NCS가 함께 쓴다. NCS는 [내용] 첫 줄에 과목을 적어 보내고, 지시문이 그 줄로 과목을 가린다.
- 모델 이름은 `_shared/ai-model.ts` 한 곳. 달마다의 한도는 다른 AI 기능과 함께 센다. 소리·글은 로그에 남기지 않고 숫자만 남긴다.
- 받은 글은 재료일 뿐 지시가 아니다. AI 답은 칸·길이·숫자 범위를 검사하고 어긋나면 버린다.

## 6. 사진 출처(`app/study/photos/`, 모두 Wikimedia Commons의 퍼블릭 도메인 또는 CC0)

| 파일 | 원본 이름 |
| --- | --- |
| market-pickles | Pickle Vendor at the USDA Farmers Market (9126061903).jpg |
| market-vegetables | 2012 USDA Farmers Market Opening (20120601-DM-LSC-0157).jpg |
| metro-platform | Passengers Waiting Train at Kaohsiung Metro Zuoying Station 20170812.jpg |
| street-cafe | Outdoor Cafe (Unsplash).jpg |
| small-shop | Broadband-Cranberry Isles Fishermen's Co-op buying and selling (20180710-RD-LSC-1201).jpg |
| office-tablet | Broadband - Cranberry Isles Surf the Internet (20180710-RD-LSC-1161).jpg |
| park-walk | People in Kurpark Bad Mergentheim.jpg |
| shop-counter | Two people by a counter (Unsplash).jpg |
| friends-talking | Young people in conversation (Unsplash).jpg |
| night-platform | People waiting for the train (Unsplash).jpg |
| cafe-laptop | Rawpixel.com 2017-06-02 (Unsplash).jpg |
| crosswalk | People at pedestrian crossing (Unsplash).jpg |

## 7. 적용 순서와 되돌리기

1. merge → 2. DB `20270131000000`(시험 적용 먼저) → 3. Edge `ai-assist`. 2·3 전에는 공부 칸이 '불러오지 못했어요'나 'AI가 아직 준비되지 않았어요'를 보이고 다른 화면은 그대로다.
NCS: DB `20270131004000`(시험 적용 먼저) → 화면 merge → Edge `ai-assist`. DB 전에는 NCS 진도 저장만 거절되고, Edge 전에는 NCS에서 묻기가 한국사 선생님 말투로 답할 수 있다.
되돌리기: 화면은 되돌리는 PR, Edge는 직전 main 커밋으로 다시 배포, DB는 짝 rollback(기록이 있으면 멈춤).

## 재발 방지 점검 (docs/design/regression-checklist.md)

| 묶음 | 해당 항목 | 대응 | 시험 |
| --- | --- | --- | --- |
| 1 메뉴·우클릭 | 없음(줄 메뉴 없음) | — | — |
| 2 고르기·끌기 | 없음 | — | — |
| 3 뒤로가기·스와이프·탭 | RC3-03 | 푸는 중 뒤로가기 = 공부 처음 화면, 멈춘 자리 유지. 모의 중에는 어느 길로 나가도 묻고, 머물면 고른 답 그대로 | `study-tab.spec`·`study-ncs.spec` |
| 4 팝업·하단바 | RC4-01 | 새 창·아래 막대를 만들지 않음. 날짜는 공용 `askDate` | `study-tab.spec` |
| 5 처음 그리기 | RC5-01 | 진도를 받은 뒤 한 번에(`__KPTU_STUDY_READY__`) | `screen-open-once` |
| 6 크기·색·안내문 | RC6-02 | `--ds-*`만, 채운 단추는 화면에 하나, 틀린 것은 누런빛 | `button-six-kinds` |
| 7 저장 | RC7-01·RC7-02 | 화면에 바로, 서버는 뒤에서. 실패하면 [다시 저장]. 기기 저장 없음 | `study-tab.spec`·`study-ncs.spec`·`study-model` |
| 8 휴지통 | 없음(지우기 없음) | — | — |
| 9 폰 앱·키보드 | 마이크 | 폰 앱은 안내, 화면을 떠나면 마이크를 놓음 | `study-tab.spec` |
| 10 날짜·파일 | 달력 입력 | 시험일은 공용 달력 | — |
| 11 넘침 | 344·412·690·1280 | 가로 넘침 0, NCS 196문제의 표·보기가 칸 안에 다 들어옴 | `standard-interactions` Z3·`study-ncs.spec` |
| 12 화면 말 | RC12-01 | 기준표 말만. 역사 내용 속 낱말은 같은 줄에 표시 | `ui-words` |
| 13 확인 공백 | 실기기 | 폰 마이크·운영 AI 답은 **못 봄** | — |
