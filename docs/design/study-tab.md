# STUDY-TAB — 생활 › 공부 (한국사 하루치 · 직업기초능력 · 식물보호 · 텔레마케팅 · 영어 말하기 연습)

사용자 결정(2026-12-30): 문제를 보고 시간에 맞춰 녹음하고 채점받는 말하기 연습과, 하루 20~30분씩 하는 한국사 공부를 앱 안의 한 칸으로 만든다.
표기: **[사실]** 코드·시험으로 확인 / **[추정]** 운영·실기기에서 보지 못함.

## 1. 자리

- 생활 하위 줄 맨 끝 [공부](`?view=study`, NCS는 `&st=ncs`, 식물보호는 `&st=plant`, 텔레마케팅은 `&st=tele`, 말하기는 `&st=speak`). 전체 기능(`full_app`) 작업공간 전용: 메뉴·경로·표·AI 모두 서버와 화면이 거절한다.
- 그리는 주인은 `app/study-view.js` 하나. 보기마다 `app/study/history.js`·`app/study/ncs.js`·`app/study/plant.js`·`app/study/speak.js`와 그 자료를 처음 열 때 불러온다. 한국사·NCS·식물보호가 함께 쓰는 푸는 틀(한 문항·이어 풀기·모의·나가기 묻기)은 `app/study/quiz.js` 하나다. 셈은 `app/study-model.mjs`, 서버 길은 `app/study-data.js`.
- 푸는 중에는 보기 바꾸기 줄을 두지 않고, 뒤로가기 한 겹이 [나가기]다. 푸는 중 메뉴의 [공부]를 다시 눌러도 [나가기]와 같이 하던 과목의 처음 화면이다. 하루치는 진도가 남으므로 묻지 않고, 모의를 푸는 중이면 [나가기]·뒤로가기·다른 화면 가기 모두 '모의를 그만할까요?'를 묻는다(영어 말하기는 전체 모의에서 말한 답이 모두 글로 저장되고 남은 문제가 없을 때까지 — 일부만 받아썼으면 묻고, [받아쓰기 다시]는 못 받아쓴 답만 다시 보낸다. 뒤의 둘은 라우터 공용 확인창 — `createBackLayer`의 `leaveText`, `kptu:before-view-change`의 `ask`).

## 2. 한국사

- 하루치 33개: 복습(많아야 10개) → 이야기 → 확인 → 문제 → 순서. 멈춘 자리도 진도라 다른 기기에서 이어 한다.
- 틀리면 다음 날, 맞힐 때마다 3·7·14·30일 뒤 다시 나온다(처음 맞힌 것은 7일 뒤).
- 이야기는 처음 배우는 사람 기준이다(사용자 결정 2026-12-31): 까닭부터 풀고 어려운 말은 그 자리에서 뜻을 단다. 긴 이야기·사진은 `study/history-stories.mjs`. 33일치 모두 긴 이야기다. 유물 사진은 1~8일차에만 있다.
- 유물·유적 사진 14장: 이야기 속에 보이고 '확인'에 사진 문제로 나온다. 처음 화면의 [유물 사진]은 모두 이어 푼다. 문제에서는 사진 이름을 보이지 않는다. 못 받은 사진은 ↻로 다시 받고, 문제는 사진이 보인 뒤에 답할 수 있다(못 본 사진이 틀린 것으로 쌓이지 않게).
- 배운 데까지 10문제, 모의 25문제(40분, 시대마다 정한 수), 요약 노트. 시험일을 정하면 하루 몫을 셈한다. 시험일은 코드에 넣지 않고 사용자가 화면에서 정한다.
- 문제 150개·연도 100개는 새로 쓴 것이고 실제 기출이 아니다. 화면에도 그렇게 적는다.

## 2-1. 직업기초능력(NCS) (2026-12-31 사용자 요청)

- 하루치 27개(유형 하나씩, 의사소통·수리·문제해결을 번갈아 한 뒤 나머지 일곱 영역): 복습(많아야 10개) → 푸는 법 세 줄과 보기 문제 하나 → 그 유형 문제 6~8개. 모두 한 번씩 하면 한 지 가장 오래된 유형부터 다시 한다.
- 문제마다 걸린 시간을 보인다. 목표는 60초이고 넘으면 누런빛이 될 뿐 끊지 않는다. 진도 모양·복습 간격(1·3·7·14·30일)은 한국사와 같다.
- 영역별 풀기 한 번에 10문제까지(덜 푼 것부터, 일곱 영역은 지금 8문제), 모의 둘: 세 영역 30문제 30분, 열 영역 40문제 45분. 끝나면 영역마다 맞은 수와 걸린 시간. 시간이 끝나면 저절로 채점한다.
- 문제 196개(의사소통 40 · 수리 50 · 문제해결 50 · 나머지 일곱 영역 8씩)는 모두 새로 쓴 5지선다이고 실제 기출이 아니다. 화면에도 그렇게 적는다. 회사 이름·실제 법령에 기대는 문제는 두지 않고, 규정 문제는 지문 안의 가상 규정으로만 푼다.
- 자료 `app/study/ncs-items.mjs`: 문제 `[번호, 자료 글, 물음, 보기 다섯, 정답 번호, 해설, 표]`. 표는 `{n: 이름, h: 머리 칸, r: 줄}`이고 진짜 표로 그린다. 번호를 바꾸지 않고 끝에 더하기만 한다. 영역의 끝 번호는 `study-model.mjs` `AREAS`.
- 검산 `tests/study-ncs.test.mjs`: 셈 58문제는 식·탐색으로 다시 구하고, 논리·판단 57문제는 모든 경우를 세어 맞는 보기가 꼭 하나인지 본다(수리·문제해결 100문제는 모두 포함). 나머지 81문제는 읽고 판단하는 문제라 사람이 눈으로 본 것이다. 문제를 바꾸면 검산도 함께 바꾼다. 정답 번호가 한쪽에 몰리거나, 정답만 유난히 긴 문제가 많거나, 말하는 이의 ‘나’와 사람 이름 ‘나’가 겹치면 시험이 실패한다.

## 2-2. NCS 실전 묶음 (2026-12-31)

- NCS 처음 화면의 '영역별 풀기' 아래 한 줄: [의사소통 8] [수리 6] [문제해결 6]. 누르면 묶음 하나를 연다 — 하다 멈춘 것(단추에 '· 이어서') → 안 푼 것 → 덜 푼 것, 같으면 번호 차례. 문제를 모두 한 번씩 풀어야 푼 묶음이다.
- 묶음 = 지문이나 표 하나에 문제 2~3개. 해설은 문제마다 나온다. 시간은 묶음 전체로 재고(해설을 읽는 동안은 빼고) 목표는 문제마다 정한 초의 합이다. 복습에 하나만 나올 때의 목표는 그 문제의 초다.
- 폭 600px부터(폴드 펼침·PC) 지문 왼쪽·문제 오른쪽 두 칸이고, 긴 지문은 그 칸만 스크롤한다. 폰은 위아래이고 지문을 접었다 펼 수 있다(처음은 펼침). 문제를 넘길 때 지문 칸은 다시 그리지 않는다(`quiz.js` `put`) — 읽던 자리와 접은 상태가 남는다. 화면은 두 칸이면 머리 줄부터, 폰이면 새 물음이 보이는 자리로 옮긴다.
- 문제 이름은 `묶음-차례`(`s01-1`)이고 진도 `box`·`qs`에 다른 문제와 같은 모양으로 든다. 하다 멈춘 자리는 `sets[영역] = {id, n, ok, sec}`. 과목 진도 한 줄(`state`) 안이라 DB는 바뀌지 않는다.
- 복습: 틀린 묶음 문제는 지문과 함께 나오고, 같은 지문의 문제는 붙여서 차례대로 낸다.
- 모의: 시간과 문제 수는 그대로. 세 영역 30문제는 의사소통 묶음 2개·수리 1개·문제해결 1개, 열 영역 40문제는 그 세 영역에 1개씩. 영역 안에서 낱개 뒤에 묶음이 붙어 나온다. 묶음 문제는 낱개보다 오래 걸려(목표 60~150초) 수리·문제해결은 하나만 넣었다.
- 자료 `app/study/ncs-sets.json`(묶음 20개·문제 50개, 묶음마다 `{id, area, type, passage, tables: [{cap, h, r}], questions: [{t, q, o, a 정답 번호, w 해설, level, sec 목표 초}]}`)은 묶음 문제를 처음 풀 때만 받는다. import가 아니라 fetch로 받아, 못 받았을 때 다시 누르면 새로 받는다(실패한 import는 브라우저가 기억하기도 한다). 받는 동안은 맨 위 막대가 돌고, 문제 수가 앱과 다르면 못 받은 것으로 본다. 묶음 차례·번호는 바꾸지 않고 끝에 더하기만 한다. 묶음마다 문제 수는 `study-model.mjs` `NCS_SETS`. 모두 새로 쓴 것이고, 지문의 회사·역 이름은 지어낸 것이다.
- 검산 `tests/study-ncs-sets.test.mjs`: 수리·문제해결 30문제는 표에서 다시 셈하거나 모든 경우를 세고, 의사소통 20문제는 사람이 읽어 확인한 정답 번호를 지킨다. 어느 문제든 정답 번호를 바꾸면 실패한다.

## 2-3. 식물보호 (2027-01-01 사용자 요청)

- 병 이름을 보고 병원체(곰팡이·세균·바이러스·파이토플라스마·바이로이드·선충)를 맞힌다. 병 44개. 처음 화면에 외울 문장 여섯 줄과, 이름은 같은데 병원체가 다른 것 다섯 줄(오갈병·빗자루병·마름병·말림과 마름·뿌리에 혹)을 늘 보인다.
- [퀴즈 10문제]: 보기 여섯 개는 늘 같은 자리. [함정만]: 이름에 속기 쉬운 것만. 오늘 복습할 것 → 덜 푼 것 차례로 10개를 고른다.
- [카드 10장]: 앞면(병 이름)을 눌러 뒤집고 [알고 있었어요] [헷갈렸어요]를 스스로 고른다. 끝에 [헷갈린 것만 다시].
- 퀴즈와 카드는 같은 문항이라 진도(`box`·`qs`)와 복습 간격(1·3·7·14·30일)을 함께 쓴다. 넘길 때마다 저장되므로 도중에 나가도 묻지 않는다.
- 자료 `app/study/plant-items.mjs`: `[번호, 병 이름, 병원체, 까닭, 함정 표시]`. 번호를 바꾸지 않고 끝에 더하기만 한다. `tests/study-plant.test.mjs`가 병원체마다의 병 이름을 지킨다.

## 2-4. 읽는 글의 형광펜·밑줄·댓글 (2027-01-01 사용자 요청)

- 한국사·NCS·식물보호에서 읽는 글(하루치 이야기와 단서·연도, 요약 노트, 푸는 법과 보기 문제, 문제와 지문, 해설, 외울 문장, 카드 뒷면)을 고르면 노트와 같은 고르기 줄(형광펜 여덟 색·밑줄·댓글·노트로·복사)이 뜬다. 칠한 곳을 누르면 같은 작은 메뉴, 댓글은 그 문단 아래 한 줄이다.
- 새 저장소는 없다. 공용 부품(`text-highlights.js`·`text-select-bar.js`·`memo-store.js`)과 같은 표(`app_news_highlights`·`app_memos`)에 종류 `study`로 남는다. 공부 쪽 일은 `app/study/marks.js` 하나(글 칸 이름, 켜고 끄기)다.
- 글 칸 = `[data-st-read="<과목>/<이름>"]`. 이름은 글마다 정해져 있다: `lesson-3`(3일차 글) · `note-2`(요약 노트) · `q12`(문제) · `q12.why`(그 해설) · `s01-2`(묶음 문제) · `set-s01`(묶음 지문) · `k3-1`(단서 카드) · `p<이름>`(유물 사진) · `tips`·`twins`(외울 문장). 표의 번호 칸에는 과목과 이름에서 셈한 번호를 넣는다(`study-model.mjs` `studyId` — 셈을 바꾸면 남긴 표시가 제 글을 잃으므로 바꾸지 않는다, `tests/study-model.test.mjs`).
- 글이 조금 바뀌어도 이름은 그대로라, 칠한 자리는 다른 화면과 같이 고른 글과 앞뒤 글로 다시 찾는다. 글의 차례(일차·문제 번호)를 바꾸지 않고 끝에 더하기만 하는 기존 약속이 이름을 지킨다.
- **푸는 중에는 답이 드러나지 않는다**: 풀기 전의 문제와 지문은 꺼 둔 칸(`data-st-read-off`)이라 전에 칠한 자리·댓글이 보이지 않고 고르기 줄도 뜨지 않는다. 답을 고르면 문제·지문·해설 칸이 켜진다. 같은 지문의 다음 문제로 넘어가면 지문 칸은 다시 꺼진다. 모의는 채점한 뒤 틀린 문제를 펼쳤을 때만 켜져 있다. 카드 앞면은 글 칸이 아니다.
- 보기·단추는 글 칸 밖이라 보기 누르기와 글 고르기가 섞이지 않는다.
- 다른 화면: 노트의 [밑줄]·[댓글] 모아 보기와 홈 '다시 볼 밑줄'에 출처 '공부'로 나온다. 누르면 공부 칸이 그 과목을 열고 그 글을 보인다(하루치 글·요약 노트는 그 글, 문항은 답·해설과 함께 다시 보기. 진도는 바뀌지 않고 뒤로가기 한 번이 떠나온 목록). 글이 없어졌으면 '원래 기록이 없어요' 한 줄. 여는 길은 `memo-model.mjs` `MEMO_OPEN.study` → `memo-open.js` → `window.KPTUStudyOpen`.
- 부품과 내 밑줄·댓글은 공부 칸을 처음 그리기 전에 받는다(그린 뒤에 표시가 늦게 붙어 줄이 밀리지 않게). 영어 말하기는 읽는 글이 없어 받지 않는다.
- 하지 않은 것: 공부 글 아래의 '글 전체 댓글' 칸(고른 글에 다는 댓글만 있다), AI가 댓글에 답하기(노트를 공부 칸에서 읽는 일과 함께 한다).

## 2-5. 노트 폴더로 읽는 과목 (2027-01-01 사용자 요청)

- 노트 폴더에 과목별로 써 둔 학습 노트를 공부 칸에서 읽는다. **글을 복사하지 않는다.** 원본은 노트(`app_notes`) 하나이고 공부는 읽는 자리다. 노트 화면에서는 전처럼 그 폴더가 보인다.
- 과목 셋: 식물보호(퀴즈·카드 아래), 한국사(처음 화면 아래), 텔레마케팅(노트만 있는 새 보기). 그리는 곳은 `app/study/notes.js` 하나다.
- 과목 ↔ 폴더: 코드에 폴더 이름이 없다. 과목의 진도 줄 안 `lib = {folder 폴더 번호, last 마지막으로 읽던 노트, read {노트: 읽은 날}}`(`study-model.mjs` `cleanLib`)에 번호만 둔다. 잇지 않았으면 먼저 저절로 이어 본다(`guessLibFolder`): 노트 폴더 가운데 이름이 과목 이름(보기 이름과 줄임말 `LIB_NAMES`)으로 시작하는 폴더를 찾되, 과목 폴더가 둘 넘게 모인 상위 폴더가 하나뿐이고 그 아래 이 과목 폴더가 꼭 하나일 때만 잇는다(생활이 쓰는 폴더는 뺀다). 애매하면 [노트 폴더 선택] 한 줄(공용 폴더 선택 창 `note-folder-pick.js`), 이은 뒤에는 [폴더 바꾸기]. 폴더 이름·노트 제목·글은 진도 줄에 두지 않는다.
- 목록: 이은 폴더와 그 아래 폴더의 노트 **제목만** 받는다(`study/notes-data.js` `readFolderNoteTitles`, 칸은 `id,title,updated_at`). 제목 '<과목> N권 M과 · 제목'·'<과목> N권 목차 · 제목'에서 권·과를 읽어 숫자 차례로 놓는다(`noteShelf` — 10과가 2과 앞에 오지 않는다, 목차가 먼저, 번호 없는 노트는 '그 밖'). 권마다 접히는 목록(시대별 목록과 같은 줄)에 과 번호·제목·읽음(번호가 초록)·댓글 수. 맨 위 [이어서 읽기 · N권 M과]는 마지막으로 읽던 과(없으면 안 읽은 첫 과).
- 읽기: 과를 누르면 공부 칸 안에서 연다. 글은 **연 노트만** 받는다(`readNoteDoc`). 본문·표·사진·접기·첨부는 노트 읽기와 같은 부품(`note-read-body.js` `paintNoteBody` · `library-note-read.js` `paintNoteExtras`), 글 아래 댓글 칸은 `memo-thread.js`, 형광펜·밑줄·본문 속 댓글은 2-4절의 길 그대로이되 출처가 노트(종류 `note`)다. 그래서 노트 화면에서 남긴 것이 그대로 보이고, 여기서 남긴 것도 노트 화면에 보인다. 복사본 화면은 없다.
- [이전 과]·[다음 과], [나가기]와 뒤로가기 한 번 = 목록의 보던 자리(읽던 과의 줄이 보이고 그 권이 펼쳐진다). 폭 600px부터(폴드 펼침·PC)는 기존 두 칸(`.st-set`)으로 왼쪽 목록·오른쪽 글이고, 과를 바꿔도 왼쪽 목록은 다시 그리지 않는다. 폴드를 접거나 펴면 읽던 글 칸을 그대로 새 틀로 옮긴다(다시 받지 않는다).
- [수정]은 노트 화면의 기존 길(`source-open.js` `openNote`)로 그 노트를 연다. 공부로 돌아오면 읽던 과를 다시 연다(고친 글을 새로 받는다).
- 글 모양은 노트 읽기 화면과 같다: 노트 화면에만 묶여 있던 읽는 글 모양(글자 크기·줄 간격·줄바꿈, 표 칸 줄바꿈, 접는 줄 높이)을 공용(`base-ui.css` '노트 글 읽기', 글 칸 `.note-read-text`)으로 옮겨 두 화면이 같은 규칙을 쓴다. `study-notes-look.spec`이 제목·굵게·목록·인용·표·접기의 셈한 모양을 두 화면에서 견준다. 공부 칸의 일반 글 규칙(`.st p`·`.st h4`)은 노트 글 안에 닿지 않는다.
- AI 연결이 노트를 고치거나 댓글을 달면: 과를 열 때마다 글을 새로 받고 밑줄·댓글을 다시 읽으며, 과목 보기로 돌아올 때 목록을 다시 받는다. 댓글이 바뀌면 보이는 줄의 댓글 수만 고친다.
- 찾기: 맨 위 찾기 칸 '공부에서 찾기'(화면 안 글자 찾기)가 지금 과목 노트의 제목과 글도 찾는다(`screen-find.js` `onPageFind`). 제목은 가진 목록에서, 글은 서버가 찾아 제목만 돌려준다. 찾는 동안은 찾은 노트만 보이고, 칸을 비우면 처음 화면이다. 푸는 중·읽는 중에는 건드리지 않는다.
- 잠근 노트 폴더의 노트는 열지 않고 노트 화면과 같은 작은 잠금 창을 띄운다.
- 하지 않은 것: AI가 공부 칸에서 댓글에 바로 답하기(답은 사용자의 AI 연결이 노트에 단 댓글로 온다), NCS·영어 말하기의 노트 폴더.

## 3. 영어 말하기

- 문항 틀(번호·준비·답변 초): 1~2 지문 읽기 45·45 / 3~4 사진 45·30 / 5~7 질문 3·15, 15, 30 / 8~10 표 읽기 45 뒤 3·15, 15, 30(10번 질문은 두 번) / 11 의견 45·60.
- 3문제(사진·7번·의견), 전체 모의 11문제, 종류별 연습, 새 문제, 내 사진(서버에 올려 두지 않음).
- 답이 끝나면 받아쓴 글을 보이고 사용자가 잘못 적힌 낱말을 수정한 뒤 [채점하기]. 끝난 때·입 떼기까지·가장 긴 멈춤은 화면이 소리 크기로 잰다.
- 발음은 채점하지 않는다. 점수·등급은 어림한 값이다.
- 폰 앱(직접 받는 판 0.5.74부터, 표시 ` KPTUMic/1`)은 웹 화면에 마이크를 빌려 준다. 조건은 `MicRules.kt`(출처 `https://bokdoong.com` 하나를 정확히 비교 · 소리 하나만 · 앱이 앞에 있음 · 통화와 말로 남기기가 쓰지 않음), 넘기는 곳은 `WebMic.kt` 하나다. 카메라와 그 밖의 요청은 모두 거절한다.
  - 옛 앱은 '새 앱을 받으면 녹음할 수 있어요'와 [앱 정보]를, 플레이 판(마이크 권한 없음)은 브라우저로 열라는 안내를 보인다(`micBlock`).
  - 앱이 뒤로 가거나, 전화를 받거나, 말로 남기기가 시작되면 마이크를 바로 놓는다. 끝낸 답이 있으면 그 답까지 확인으로 넘긴다. 브라우저에서는 다른 화면으로 갈 때 놓는다(탭을 바꾸는 것은 전과 같다).
  - 거절한 까닭은 앱이 알려 준다(`mic:state`): 다시 물을 수 있음 · 폰 설정에서만 바꿀 수 있음([설정 열기]) · 다른 기능이 쓰는 중.
  - 폰 앱 웹뷰와 삼성 인터넷·크롬 실기기는 **[추정]**. 웹뷰에는 문제를 읽어 주는 소리(`speechSynthesis`)가 없을 수 있고, 그러면 질문이 글로 보인다.
  - 마이크가 꺼진 까닭은 아는 때만 말한다(`lostWhy`): 앱이 숨었으면 화면을 벗어남, 앱에 물어 다른 기능이 쓰는 중이면 통화·말로 남기기, 그 밖은 '마이크가 꺼져서 멈췄어요'.
- 끊긴 뒤에는 답 확인 화면에 멈춘 번호와 [남은 N문제 이어서 하기]가 있다. 끊긴 문제부터 다시 하고, 끝낸 답·받아쓴 글·채점은 그대로 이어져 끝나면 한 화면에 모인다. 이 화면을 나가면 이어서 할 수 없다(녹음을 저장하지 않으므로).
- 어림 등급은 그때 채점한 답들의 것이다. 채점한 뒤 이어서 새로 한 답이 있으면 옛 등급 대신 다시 채점하라는 한 줄을 보이고, 새 답이 없으면 등급을 그대로 둔다. 채점하는 동안은 [이어서 하기]·[같은 문제 다시]를 누를 수 없다.
- 멈춘 전체 모의는 답이 다 저장됐어도 나갈 때 남은 문제를 이어서 할 수 없다고 묻는다. 끝까지 한 모의는 답이 다 저장됐으면 묻지 않는다.
- [같은 문제 다시]도 [나가기]와 같은 기준으로 묻는다. 마이크를 연 다음에야 보던 화면을 접으므로, 마이크를 못 열면 답과 녹음이 그대로 남는다.
- 받아쓰기 요청(`/v1/audio/transcriptions`)에는 `store: false`를 붙이지 않는다. 글을 만드는 요청(`/v1/responses`)에만 붙인다.

## 4. 저장(표 `app_study`, migration `20270131000000_study_tab`)

- 과목 이름은 `history`·`speaking`·`ncs`·`plant`·`tele` 다섯만 받는다(`ncs`는 `20270131004000_study_ncs`, `plant`는 `20270209000000_study_plant`, `tele`는 `20270212000000_study_tele`가 더함).
- 노트 폴더 연결(2-5절)은 과목 진도 줄 안 `lib` 칸이라 한국사·식물보호는 DB가 바뀌지 않는다. 텔레마케팅만 새 과목 이름이 필요하다.
- 과목마다 진도 한 줄(`state`) + 말하기 답마다 한 줄. 본인 작업공간 주인만, 전체 기능만. 화면이 지우는 길은 없다. 4000줄에서 막는다.
- 고칠 때는 본 판(`rev`)을 조건으로 보낸다. 다른 기기가 먼저 고쳤으면 그 값을 다시 읽어 내 고침을 얹는다.
- 답 줄에는 받아쓴 글·걸린 시간·점수만 있다. 소리와 사진은 없다.
- 읽는 글의 형광펜·밑줄·댓글은 이 표가 아니라 밑줄 표·메모 표에 종류 `study`로 남는다(2-4절, `20270210000000_study_marks`가 두 표의 종류 검사에 하나씩 더함. 권한·정책은 그대로 주인만).
- 이 표를 읽는 다른 기능(공유·찾기·원장·백업·AI 연결)은 없다. `study-tab-isolation.test.mjs`가 지킨다. 백업에 넣을지는 따로 정한다.

## 5. AI(`ai-assist` 쓰임 네 가지, `study.ts`)

| 쓰임 | 하는 일 | 하루 횟수 |
| --- | --- | --- |
| `study_hear` | 답 소리(70초까지, 11개까지) → 글 | 40 |
| `study_grade` | 글·문제·시간(사진 문제는 사진도) → 점수·고칠 점·나은 답 | 40 |
| `study_ask` | 보고 있는 내용 + 질문 → 쉬운 설명 | 60 |
| `study_new` | 새 연습 문제 하나 | 20 |

- `study_ask`는 한국사·NCS·식물보호가 함께 쓴다. NCS와 식물보호는 [내용] 첫 줄에 과목을 적어 보내고, 지시문이 그 줄로 과목을 가린다.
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

### 유물·유적 사진(`app/study/relics/`, Wikimedia Commons)

화면의 사진 아래 줄에도 같은 내용을 링크와 함께 보인다(자료는 `history-stories.mjs`의 RELICS, 어긋나면 `tests/study-stories.test.mjs`가 실패). 공공누리 사진은 기관 이름이 꼭 있어야 한다.

| 파일 | 원본(Commons) | 만든 이·기관 | 조건 | 고친 것 |
| --- | --- | --- | --- | --- |
| hand-axe | [250207 전곡선사박물관 28.jpg](https://commons.wikimedia.org/wiki/File:250207_%EC%A0%84%EA%B3%A1%EC%84%A0%EC%82%AC%EB%B0%95%EB%AC%BC%EA%B4%80_28.jpg) | 찍은 이 Aspere | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.ko) | 자르고 줄임 |
| comb-pottery | [빗살무늬토기.jpg](https://commons.wikimedia.org/wiki/File:%EB%B9%97%EC%82%B4%EB%AC%B4%EB%8A%AC%ED%86%A0%EA%B8%B0.jpg) | 제공 [국립중앙박물관](https://www.museum.go.kr) | [공공누리 1유형](https://www.mcst.go.kr/kor/s_open/kogl/koglType.jsp?pTab=01) | 자르고 줄임 |
| quern | [Saddle Quern and Milling Stone.jpg](https://commons.wikimedia.org/wiki/File:Saddle_Quern_and_Milling_Stone.jpg) | 찍은 이 고려 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ko) | 자르고 줄임 |
| dolmen | [Dolmen at Ganghwa Island.jpg](https://commons.wikimedia.org/wiki/File:Dolmen_at_Ganghwa_Island.jpg) | 찍은 이 Taewangkorea | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko) | 자르고 줄임, 이 사진도 같은 조건 |
| mandolin-dagger | [Bronze dagger.jpg](https://commons.wikimedia.org/wiki/File:Bronze_dagger.jpg) | 찍은 이 hendry | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/deed.ko) | 자르고 줄임 |
| half-moon-knife | [부여 송국리 유적 출토 반달돌칼.jpg](https://commons.wikimedia.org/wiki/File:%EB%B6%80%EC%97%AC_%EC%86%A1%EA%B5%AD%EB%A6%AC_%EC%9C%A0%EC%A0%81_%EC%B6%9C%ED%86%A0_%EB%B0%98%EB%8B%AC%EB%8F%8C%EC%B9%BC.jpg) | 제공 [국립중앙박물관](https://www.museum.go.kr) | [공공누리 1유형](https://www.mcst.go.kr/kor/s_open/kogl/koglType.jsp?pTab=01) | 자르고 줄임 |
| slender-dagger | [세형동검.jpg](https://commons.wikimedia.org/wiki/File:%EC%84%B8%ED%98%95%EB%8F%99%EA%B2%80.jpg) | 찍은 이 Dorosy2002 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/deed.ko) | 자르고 줄이고 눕힘, 이 사진도 같은 조건 |
| knife-money | [Yan State Coins.jpg](https://commons.wikimedia.org/wiki/File:Yan_State_Coins.jpg) | 찍은 이 Neo-Jay | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/deed.ko) | 자르고 줄임, 이 사진도 같은 조건 |
| gwanggaeto-stele | [Gwanggaeto Stele 1903.jpg](https://commons.wikimedia.org/wiki/File:Gwanggaeto_Stele_1903.jpg) | 1903년 사진(찍은 이는 확인 못 함) | 저작권 끝남(퍼블릭 도메인) | 자르고 줄임 |
| muryeong-beast | [무령왕릉 석수.jpg](https://commons.wikimedia.org/wiki/File:%EB%AC%B4%EB%A0%B9%EC%99%95%EB%A6%89_%EC%84%9D%EC%88%98.jpg) | 제공 [국립중앙박물관](https://www.museum.go.kr) | [공공누리 1유형](https://www.mcst.go.kr/kor/s_open/kogl/koglType.jsp?pTab=01) | 자르고 줄임 |
| mireuksa-pagoda | [익산 미륵사지 석탑(2019년) 동측면.jpg](https://commons.wikimedia.org/wiki/File:%EC%9D%B5%EC%82%B0_%EB%AF%B8%EB%A5%B5%EC%82%AC%EC%A7%80_%EC%84%9D%ED%83%91(2019%EB%85%84)_%EB%8F%99%EC%B8%A1%EB%A9%B4.jpg) | 제공 [문화재청](https://www.heritage.go.kr) | [공공누리 1유형](https://www.mcst.go.kr/kor/s_open/kogl/koglType.jsp?pTab=01) | 자르고 줄임 |
| sunsubi | [북한산 신라 진흥왕 순수비.jpg](https://commons.wikimedia.org/wiki/File:%EB%B6%81%ED%95%9C%EC%82%B0_%EC%8B%A0%EB%9D%BC_%EC%A7%84%ED%9D%A5%EC%99%95_%EC%88%9C%EC%88%98%EB%B9%84.jpg) | 제공 [국립중앙박물관](https://www.museum.go.kr) | [공공누리 1유형](https://www.mcst.go.kr/kor/s_open/kogl/koglType.jsp?pTab=01) | 자르고 줄임 |
| cheomseongdae | [경주 첨성대.jpg](https://commons.wikimedia.org/wiki/File:%EA%B2%BD%EC%A3%BC_%EC%B2%A8%EC%84%B1%EB%8C%80.jpg) | 찍은 이 Roadgo | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/deed.ko) | 자르고 줄임, 이 사진도 같은 조건 |
| seokgatap | [Seokgatap Pagoda.jpg](https://commons.wikimedia.org/wiki/File:Seokgatap_Pagoda.jpg) | 찍은 이 Bernard Gagnon | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.ko) | 자르고 줄임 |

## 7. 적용 순서와 되돌리기

1. merge → 2. DB `20270131000000`(시험 적용 먼저) → 3. Edge `ai-assist`. 2·3 전에는 공부 칸이 '불러오지 못했어요'나 'AI가 아직 준비되지 않았어요'를 보이고 다른 화면은 그대로다.
NCS: DB `20270131004000`(시험 적용 먼저) → 화면 merge → Edge `ai-assist`. DB 전에는 NCS 진도 저장만 거절되고, Edge 전에는 NCS에서 묻기가 한국사 선생님 말투로 답할 수 있다.
식물보호: DB `20270209000000`(시험 적용 먼저) → 화면 merge → Edge `ai-assist`. DB 전에는 식물보호 진도 저장만 거절되고, Edge 전에는 식물보호에서 묻기가 한국사 선생님 말투로 답할 수 있다.
형광펜·밑줄·댓글: DB `20270210000000`(시험 적용 먼저) → 화면 merge. DB 전에는 공부 글의 칠하기·댓글 저장만 거절되고(한 줄 안내) 다른 화면의 밑줄·댓글과 공부는 그대로다. Edge 배포는 없다(`_shared/text-highlights-model.mjs` 사본은 종류 이름 한 줄만 달라졌고 공유 읽기의 답은 같다).
노트 폴더로 읽는 과목: DB `20270212000000`(시험 적용 먼저) → 화면 merge. DB 전에는 텔레마케팅의 폴더 고르기·읽음 저장만 거절되고('진도를 저장하지 못했어요') 한국사·식물보호의 노트 읽기와 다른 보기는 그대로다. Edge 배포는 없다.
되돌리기: 화면은 되돌리는 PR, Edge는 직전 main 커밋으로 다시 배포, DB는 짝 rollback(기록이 있으면 멈춤).

## 재발 방지 점검 (docs/design/regression-checklist.md)

| 묶음 | 해당 항목 | 대응 | 시험 |
| --- | --- | --- | --- |
| 1 메뉴·우클릭 | 없음(줄 메뉴 없음) | — | — |
| 2 고르기·끌기 | 글 고르기 줄 | 공용 고르기 줄 그대로. 풀기 전 문제는 꺼 둔 칸이라 줄이 뜨지 않고, 보기·단추는 글 칸 밖 | `study-marks.spec` |
| 3 뒤로가기·스와이프·탭 | RC3-03 | 노트를 읽다 뒤로가기 = 목록의 읽던 과 줄. 푸는 중 뒤로가기 = 공부 처음 화면, 멈춘 자리 유지. 모의 중에는 어느 길로 나가도 묻고, 머물면 고른 답 그대로 | `study-tab.spec`·`study-ncs.spec` |
| 4 팝업·하단바 | RC4-01 | 새 창·아래 막대를 만들지 않음. 날짜는 공용 `askDate` | `study-tab.spec` |
| 5 처음 그리기 | RC5-01 | 진도와 밑줄·댓글을 받은 뒤 한 번에(`__KPTU_STUDY_READY__`). 다시 불러와도 칠한 것이 처음부터 있다 | `screen-open-once`·`study-marks.spec` |
| 6 크기·색·안내문 | RC6-02 | `--ds-*`만, 채운 단추는 화면에 하나, 틀린 것은 누런빛 | `button-six-kinds` |
| 7 저장 | RC7-01·RC7-02 | 화면에 바로, 서버는 뒤에서. 실패하면 [다시 저장]. 기기 저장 없음 | `study-tab.spec`·`study-ncs.spec`·`study-model` |
| 8 휴지통 | 없음(지우기 없음) | — | — |
| 9 폰 앱·키보드 | 마이크 | 폰 앱은 안내, 화면을 떠나면 마이크를 놓음 | `study-tab.spec` |
| 10 날짜·파일 | 달력 입력 | 시험일은 공용 달력 | — |
| 11 넘침 | 344·412·690·1280 | 가로 넘침 0, 과목 줄 다섯 칸이 344에서 한 줄, 노트 목록·읽기(한 칸·두 칸)도 넘침 0, NCS 196문제와 묶음 20개의 지문·표·보기가 칸 안에 다 들어옴. 지문 칸 끝이 아래 메뉴에 가리지 않음 | `standard-interactions` Z3·`study-ncs.spec`·`study-ncs-sets.spec` |
| 12 화면 말 | RC12-01 | 기준표 말만. 역사 내용 속 낱말은 같은 줄에 표시 | `ui-words` |
| 13 확인 공백 | 실기기 | 폰 마이크·운영 AI 답은 **못 봄** | — |
