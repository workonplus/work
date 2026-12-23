📱 폰 가능 (앱 코드·시험. DB·Edge 변경 없음 — 02의 읽기 함수를 쓴다)

# [기록 넣기 06] 넣은 기록 보기 — 칸 그리기·읽기·상태·원본 열기 (요청 #4980)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지.
> 설계: `docs/design/note-record-embed.md` 3절·5절(5-1~5-4)·6절·7절. 견본: `docs/design/approved/note-record-embed.html`. 기준 커밋 `236f4781c`.
> **앞: 01 merge, 02가 운영에 적용됨, 05 merge**(저장한 글 꼬리표와 여는 길), #4974 merge(`openLinked`·`openLinkTarget`).

## 요청(일상어 요약)

노트 본문에 넣은 기록 칸을 견본대로 보여 준다: 한 줄·앞 몇 줄·전체 글 세 모양, 지워짐·휴지통·잠김·자기 자신 상태, 눌러서 원본을 열고 뒤로 한 번에 돌아오기. 넣는 단추는 다음 PR(07)이다 — 이 PR은 시험 자료로만 보인다.

## 지금 동작 (01 뒤)

- 넣은 기록 블록은 지켜지지만 편집기에서는 자리만 지키는 한 줄, 읽기 화면에서는 그려지지 않는다(`ed-render.mjs`는 `options.embed`가 있을 때만 빈 틀).
- 노트 읽기 그리기: `app/note-body.js` `paintDoc` → `drawDoc` → `renderDoc(value, null, {videos, tasks, subnote})` → `fillPhotos`. 하위 노트 옵션(`subnote`)을 주는 곳이 노트 읽기 화면 전부다.
- `renderDoc`은 모듈 전역을 써서 안에서 다시 부를 수 없다(`ed-render.mjs` 334~342행).
- 노트 화면은 노트 목록과 글을 이미 갖고 있다(`window.KPTUNoteLinks.notes()`, `app/note-bodies.mjs` `need(ids)`). 잠금 판정은 `window.KPTUFeatureLock.noteHidden(note)` 한 곳.

## 고칠 것

1. 새 `app/embed-model.mjs`(DOM 없음)
   - `embedsOf(doc)`: 본문의 넣은 기록을 문서 차례로(접기 안 포함) `{kind, id, look}`.
   - `embedPlan(list, {selfId, notes, hidden})`: 칸마다 어디서 읽을지 — `self`(자기 자신) · `lock`(잠긴 노트, 묻지 않음) · `local`(화면이 가진 노트) · `ask`(서버에 물음).
   - `trashKind(kind)`: `note`→`note`, `meeting`→`report`, `org_record`→`org_record`, `reading`→`reading`.
   - `pickTarget(row)`: 고를 때 같은 기록 맞추기(사업 보고 거울 노트 → `meeting`, 직접 쓴 글 줄 → `note`). 07이 쓴다.
2. 새 `app/embed-read.js`
   - `readEmbeds(refs, {full})`: 노트는 화면이 가진 글, 그 밖은 `rpc/app_embed_read` **한 번**(50개씩 나눔, `full`은 3개씩). 판(`rev`)으로 메모리에 두고 같은 노트를 60초 안에 다시 열면 묻지 않는다. `forgetEmbed(kind, id)`로 한 칸만 버린다.
   - 서버가 준 노트·직접 쓴 글의 폴더 칸으로 잠금을 다시 판정해, 잠겼으면 받은 글을 버리고 `lock`으로 돌려준다. 휴지통 답(`trash`)도 같다 — 잠근 폴더의 노트면 제목을 보이지 않는다.
   - 로그인·잠금이 바뀌면 보관을 비운다(`kptu:session-changed`·`kptu:feature-lock-changed`).
3. 새 `app/embed-view.js`
   - `fillEmbeds(root, ctx)`: 읽기 화면의 빈 틀을 채운다. 편집기 노드 그림도 같은 함수를 쓴다(그리는 곳 하나).
   - 칸 머리: 꼬리표(`link-kinds.mjs` `kindTagHtml`) · 제목 · 작은 글자 · 날짜 · 펴기 꺾쇠 · ⋯(읽기 화면의 ⋯는 [원본 열기]만. 모양 바꾸기·빼기는 고치는 화면 — 07).
   - 세 모양: 한 줄 / 앞 몇 줄(글 세 줄에서 자름) / 전체 글(서식은 `renderDoc`을 `embed` 옵션 없이 불러 그리고, 그 안의 넣은 기록은 한 줄로 따로 채운다 — 겹은 하나).
   - 상태: `지워진 ○○` · `휴지통에 있음 · 제목` + [되살리기](`trash-rpc.js` `restoreFromTrashKind`, `via`가 있으면 단추 없이 작은 글자) · `잠긴 노트` · `지금 보는 이 노트` · 기다림(`wait-state.js` `waitInlineHtml`) · 실패(`failHtml` + 다시).
   - 전체 글이 잘렸으면(`cut`) `여기까지만 보여요`와 [원본 열기].
   - 빈 틀은 모양별 높이를 미리 잡는다. 화면 가까이 온 칸만 읽는다(`IntersectionObserver`), 한 노트의 요청은 하나로 묶는다.
4. `app/note-body.js`: `drawDoc`이 `embed` 옵션을 주고, `renderDoc`이 끝난 뒤 `fillEmbeds`를 부른다. 복사·한글(`docCopy`·`docHangul`)에 제목 풀이를 넘긴다(받아 둔 제목만 — 새로 묻지 않는다). 복사 알림은 칸이 있을 때 `복사했어요. 넣은 기록은 이름만 들어가요.`
5. `app/ed-editor.js`: 01의 자리 지키는 그림을 `embed-view.js` 그림으로 바꾼다(여는 곳이 `embeds` 옵션을 줄 때). 옵션이 없으면 01 모양 그대로.
6. `app/basket-notes.js`(와 노트 창을 여는 곳): 칸에 줄 것을 잇는다 — 노트 목록·자기 id·잠금 판정·[원본 열기].
   - 노트: `openLinked(id, {after})`. 그 밖: `link-open.js` `openLinkTarget({type: kind, ref: id}, {kind: 'note', trigger})`.
   - 원본에 다녀오면(뒤로) 그 칸만 다시 읽는다(`forgetEmbed` → `fillEmbeds`).
   - 글 속 `rec=` 링크를 누르면 같은 길로 연다(`note-link-model.mjs`에 `recLinkTarget(href, base)` — 무늬는 01의 `recLinkRef`, 우리 앱 주소일 때만).
7. `app/ed-doc.css`: 칸 모양. `--ds-*` 기준값만, 상자 대신 왼쪽 가는 선, 모든 화면 색에서 읽힘.
8. `docs/design/standard-interactions.md` 표와 `tests/app-e2e/standard-interactions.spec.mjs` 화면 표에 한 줄.

## 하지 않을 것

- 넣기·끌기·빼기·모양 바꾸기(07), 연결 줄에 올리기(08).
- 목록·홈·찾기 화면에서 넣은 기록 읽기(노트를 열었을 때만 읽는다).
- 주기적으로 다시 묻기. 기록 노트(조직 노트·사업 보고 노트)에 칸 그리기.

## 겹치는 파일·PR

- `app/basket-notes.js`: #4974·#4978과 노트 영역의 다른 작업 → CC가 줄 세운다.
- `app/ed-editor.js`: 01 뒤, 07 앞.
- `app/note-body.js`, `app/ed-doc.css`: 열린 PR이 있는지 시작할 때 다시 본다.
- 새 단위 시험 파일은 `.github/workflows/app-smoke-check.yml`에 등록한다(경로 목록 두 곳 + 실행 줄 — `tests/link-kinds.test.mjs`가 등록된 모양을 따른다). 이 파일은 다른 PR도 고치므로 뒤에 merge하는 쪽이 main을 merge해 맞춘다.

## 완료 기준(자동 시험)

1. 단위 `tests/embed-model.test.mjs`: 뽑기(차례·접기 안), 읽을 곳 정하기(자기 자신·잠김·가진 노트·물음), 휴지통 종류, 같은 기록 맞추기.
2. 단위 `tests/embed-read.test.mjs`(가짜 서버가 요청을 센다)
   - 넣은 것이 노트뿐인 노트: 요청 0.
   - 기록 3개인 노트: 요청 1번. 51개면 2번. 전체 글 4개면 2번.
   - 같은 노트를 60초 안에 다시: 0번. `forgetEmbed` 뒤 그 칸만 1번.
   - 잠긴 노트는 묻지 않는다. 서버 답의 폴더가 잠긴 폴더면 글을 버린다.
3. 화면 시험 새 `tests/app-e2e/note-embed.spec.mjs`(가짜 서버에 `rpc/app_embed_read`, 본문에 칸이 든 노트를 심음)
   - 세 모양이 견본대로, 여는 동안 본문 아래 줄이 밀리지 않는다(전체 글 빼고).
   - 상태 다섯: 지워짐·휴지통(되살리면 지금 내용으로)·담긴 곳이 휴지통·잠김(제목·글이 화면 어디에도 없음 — 잠근 폴더의 노트가 휴지통에 있을 때도)·자기 자신.
   - 서로 넣은 두 노트: 바깥만 펴지고 안쪽은 한 줄.
   - [원본 열기] 뒤 뒤로 한 번 = 읽던 자리(노트·조직 기록·사업 보고·저장한 글). 다녀오면 바뀐 내용이 보인다.
   - 읽기 실패: 본문 글은 그대로, 칸에 `불러오지 못했어요` + [다시].
   - 읽기 ↔ 수정을 바꿔도 칸이 같은 자리·같은 모양.
   - 긴 제목·긴 글에서 옆으로 넘치지 않는다. PC 1280·폰 412·폴드 884.
4. 사진 기준 화면 1개 추가(넣은 기록이 든 노트 읽기, PC·폰). 공유 글·블로그 화면에는 칸이 보이지 않는다(기존 시험 + 한 줄).
5. 공용 부품(편집기·노트 그리기)을 고쳤으므로 바뀐 동작 시험을 로컬 `--repeat-each=5` 이상, 결과를 PR 본문 5항에.
6. 검증 판정 칸: 견본과 대조(최대 3번), PC 1280·폰 412 사진, 점검표 RC1-01·RC3-03·RC4-07·RC5-01·RC5-02·RC5-09·RC6-01·RC6-02·RC6-14·RC11-01·RC11-03·RC12-01. 실기기 못 봄은 RC13-01로.

## 배포 (CC)

merge → Pages 배포 확인 → 시험 계정의 시험 노트(본문에 블록을 손으로 넣은 것)로 실제 서버에서 칸이 읽히는지, 다른 계정으로는 `지워진 ○○`로만 보이는지 본다.

## 되돌리기

revert(01은 남긴다 — 칸은 계속 지켜진다).

## 업데이트 기록

없음(사용자가 넣을 길이 아직 없다. 07에서 함께 알린다).

## 원장 반영(PR 본문 끝에 쓸 것)

행 이름 `NOTE-기록넣기 ④ 보기` · 상태 · 한 줄 요약 · 견본과 다른 점(설계 5-1).
