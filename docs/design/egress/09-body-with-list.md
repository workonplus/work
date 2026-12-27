📱 폰 가능 (앱 코드·SQL 파일·시험. DB 적용은 CC — 작업 세션은 하지 않는다)

# [나가는 데이터 09] 목록에 본문이 딸려 오는 읽기 (요청 #4954, #4989 5번)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, **migration 번호**(가-3에만 필요).
> 설계: `egress-plan.md` 3절 B·C·D, 4.4절. 기준 커밋 `77a157618`. **앞 PR: 04**(`app/report-list-read.js`), **#4985**(식물, `life-*.js`·`basket-data.js`), 06.
> 영역이 둘이라 PR을 둘로 나눠도 된다: **가**(자료·사업 보고) / **나**(식물·옷장).

## 요청(일상어 요약)

목록만 필요한 자리에서 파일 속 글자나 회의록 전문, 노트 글까지 함께 받는 곳이 있다. 목록은 가벼운 칸만 받고, 글은 열 때 받게 한다. 보이는 것은 달라지지 않는다.

## 가. 자료·사업 보고

### 원인 (코드로 확인)

1. 사업영역 상세가 그 사업의 자료를 `select=*`로 읽는다: `app/project-system-v3.js:416`(`app_documents?project_id=eq.…&select=*`). `*`에는 파일 속 글자 `extracted_text`가 들어 있다. 화면은 이 칸을 쓰지 않는다(자료 글자는 서버만 읽는다 — `app/report-list-read.js:6` 주석).
2. 자료 고치기: 저장 답이 `select=*`(`app/library-upload.js:1529`, `:1816`), 한 건 읽기도 `select=*`(`:1670`, `:1674`, `:1790`).
3. 사업 보고 목록: 시각을 직접 고르지 않은 줄마다 회의록 **전문**을 받는다(`app/report-list-read.js:38-47`). 쓰는 것은 앞 40줄뿐이다(`app/meeting-when.js:11`, `:32-37`).

### 고칠 것

1. `project-system-v3.js:416`: 자료는 화면이 쓰는 칸만 고른다. 쓰는 칸을 전수 확인해 PR 본문에 표로 싣는다(`report-list-read.js:12` `DOCUMENT_LIST_FIELDS`로 충분한지부터 본다). 같은 줄의 다른 `select=*`(모듈·진행 영역·진행 기록·주요 일정)는 큰 칸이 있는지 확인하고, 없으면 그대로 둔다.
2. `library-upload.js`의 다섯 곳: `extracted_text`를 빼고 고른다(고치기 창이 쓰는 칸 전수 확인). 03의 지문 칸(`list_mark`)을 함께 고르면 저장 뒤 목록 저장소에 그 줄을 바로 넣을 수 있다 — 저장소가 주는 '줄 넣기' 함수가 있으면 쓴다.
3. 회의록 앞부분만 주는 **계산 칸**(작은 migration)
   - `public.transcript_head(m public.app_meetings) returns text` = `left(m.transcript_text, 6000)`. `language sql`, `stable`, `security invoker`, `set search_path = ''`, PUBLIC·anon 회수 → `authenticated`에만. 짝 파일 5개.
   - `addTimeText`는 `id,transcript_head`를 받아 줄의 **새 칸 `transcript_head`**에 붙인다(`transcript_text`에 잘린 글을 넣지 않는다).
   - `meeting-when.js` `meetingWhen`: `transcript_text`가 없으면 `transcript_head`로 시각을 읽는다.
   - 목록 줄에 붙은 `transcript_text`를 전문으로 믿고 쓰는 곳이 있는지 전수 확인한다(`app/` 11개 파일이 이 칸을 쓴다). 있으면 그곳은 한 건 읽기로 바꾸고 PR 본문에 적는다.
   - 계산 칸이 없는 서버(적용 전)면 지금처럼 전문을 받는다(읽기가 거절되면 예전 길).
4. 정적 문지기 기준선(00)을 낮춘다: `select=*` 개수, 본문 칸이 든 목록 읽기 개수.

### 완료 기준

- 단위 시험: 사업영역 상세·자료 고치기의 요청 주소에 `select=*`가 없고 `extracted_text`가 없다. 화면이 쓰는 칸이 다 있다(기존 화면 시험 통과).
- 사업 보고 목록: 전문 대신 앞부분을 받고, 보이는 시각이 지금과 같다(`tests/meeting-when*.test.mjs`에 앞 40줄이 6,000자 안·밖인 경우).
- DB 시험: 계산 칸 값, 남의 작업공간 0줄, anon 거절, 적용·되돌리기.
- 바이트 시험(가짜 서버): 자료 100건(파일 속 글자 20KB씩)인 사업을 열 때 자료 읽기 — **고치기 전 약 2MB → 고친 뒤 0.1MB 아래.**

### 배포 (CC)

- DB(계산 칸) 먼저 → Pages. 되돌리기: Pages → rollback SQL.
- 일상어 3줄(DB): 무엇이 바뀌나 — 회의록 앞부분만 주는 읽기 칸이 하나 생긴다. 잘못되면 — 사업 보고 시각이 안 보일 수 있고, 화면을 되돌리면 전처럼 읽는다. 되돌리는 법 — 함수만 지운다.

## 나. 식물·옷장 (먼저 재고 정한다)

### 원인 (코드로 확인)

- `app/basket-data.js:236-243` `readFolderNotes`가 폴더의 노트를 글·서식(`raw_text`·`doc`)까지 받는다. 식물(`app/life-plants-data.js:22-31`)·옷장(`app/life-wardrobe-data.js:35`)을 열 때마다.
- 이슈 #4989 5번: 식물 정보(`metadata.plant`)가 채워지면 목록을 읽을 때마다 한 그루 약 800바이트가 더 온다.
- 옷장 화면은 목록에서 메모(`raw_text`)와 서식이 **있는지**(`note.doc`의 참·거짓)를 쓴다(`app/life-wardrobe.js:155-163`, `:274-275`, `:461`).

### 먼저 잴 것

- 가짜 자료(옷 100벌, 식물 30그루)로 화면을 한 번 열 때의 바이트와 그중 `doc`·`metadata.plant` 몫. **한 번에 100KB 아래면 이 부분은 하지 않고** 보고만 한다(위험 대비 얻는 것이 작다).

### 한다면

1. 05의 노트 목록이 이미 저장소에 있으면 거기서 폴더로 골라 쓴다(요청 없음). 없으면 폴더만 읽되 `doc`은 고르지 않는다.
2. 서식이 있는지는 `doc`을 통째로 받지 않고 아는 길로(예: `doc_kind:doc->>type`). 옷장 화면의 `note.doc` 판정 세 곳을 그 값으로 바꾼다. 서식 내용이 필요한 길(노트 창 열기)은 지금처럼 한 건 읽기.
3. 식물 정보는 식물을 열 때 한 건 읽기에서 받는다(목록에서는 `metadata.plant`를 쓰는지 먼저 확인).
4. '쓰던 글' 보호: 옷장 메모 저장의 판 확인(`saveNoteDoc`)은 그대로.

### 완료 기준

- 옷장·식물 화면의 기존 시험 통과(`life-wardrobe-*.spec.mjs`, `life-plants.spec.mjs`), 메모 고치기·서식 있는 노트의 메모 읽기 전용 표시가 지금과 같다.
- 바이트 시험: 화면 한 번 열기의 전후.

## 하지 않을 것

- 표 나누기(본문을 다른 표로), 저장 길·판 확인 변경.
- 목록 저장소 구조 변경(03).

## 겹치는 파일·PR

- `app/project-system-v3.js`, `app/library-upload.js`, `app/meeting-when.js`: 열린 PR 없음. `app/report-list-read.js`: 04 뒤.
- `app/life-plants*.js`·`app/life-wardrobe.js`·`app/basket-data.js`: **#4985** 뒤. `app/life-wardrobe-worn.js`(#4993)는 고치지 않는다.

## 보고에 넣을 것

- 화면이 쓰는 칸 표(가-1, 가-2).
- 전후 바이트(사업영역 상세, 자료 고치기 저장, 사업 보고 목록, 옷장·식물 열기).
- 운영에서 **개수만** 세어 달라고 CC에 부탁할 것: 시각을 직접 고르지 않은 사업 보고 줄 수(전문이 딸려 오던 줄 수).

## 크기

보통(가), 작음~보통(나).
