📱 폰 가능 (앱 코드·시험·문서. DB·Edge 변경 없음 — 04의 DB를 쓴다)

# [서로 잇기 05] 화면 보강: 저장한 글과 첨부 든 조직 기록도 잇기, 지워진 밑줄 가림 (요청 #4977)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지.
> 설계: `docs/design/note-record-embed.md` 4-6절, `docs/design/highlight-note-link.md` 11·12절. 기준 커밋 `236f4781c`, #4974 `c49b3096d`.
> **앞 PR: #4974 → #4978 merge, 04가 운영에 적용됨.** (#4978이 아직 열려 있으면 그 PR 가지 위에서 시작하고, 앞 PR이 바뀌면 그 가지를 다시 merge해 맞춘다 — rebase·force push 금지.)

## 요청(일상어 요약)

저장한 글에서도, 사진·파일을 넣어 저장한 조직 기록에서도 '연결' 줄로 다른 기록과 서로 잇고 오갈 수 있게 한다. 잠긴 노트에 그었다 지운 밑줄의 글 사본은 연결 줄에서 가린다.

## 지금 동작 (코드로 확인 — #4974 가지 기준)

- 종류 표 `app/link-kinds.mjs` `LINK_KINDS`: 밑줄·메모·노트·조직·조직 기록·사업·사업 보고·파일·일정. 저장한 글·연결 기록이 없다.
- `app/link-store.js` `PICK_KINDS`(100행대): `note`·`org_record`·`meeting`·`document`·`highlight`·`memo`. `rowLocked`(53행)는 `row.type === 'note' || row.homeType === 'note'`이고 그 노트를 알 때만 가린다.
- `app/link-open.js` `openLinkTarget`(139행): 모르는 종류는 `이 기록은 아직 여기서 열 수 없어요`.
- `app/record-sheet.js` 54행: `memo?.type === 'org_record'`일 때만 연결 줄을 붙인다. 연결 기록(메모 대상 `record_link`) 창에는 없다.
- 저장한 글 여는 길: `app/memo-open.js` `OPENERS.reading`(30행, `window.KPTUReading.open(id)`), 연결 기록 여는 길: `OPENERS.record_link`(57행).
- 서버(04 적용 뒤): 끝점 `reading`·`record_link`, 답의 `other.place`, 지워진 줄의 `other.home_type`·`other.home_ref`, 직접 쓴 글 줄은 노트로 맞춰 답함.

## 고칠 것

1. `app/link-kinds.mjs`: `reading`(꼬리표 **저장**, 이름 `저장한 글` — 꼬리표 낱말은 설계 11절 1번 답을 따른다), `record_link`(놓인 곳이 조직이면 조직 기록 모양, 사업이면 사업 꼬리표에 작은 글자 `기록`). 색·모양은 지금 꼬리표 규칙(`ui-standard.css` `.link-kind`) 그대로.
2. `app/link-model.mjs`
   - `endpointOfReading(item)`: 직접 쓴 글 줄(`note_id` 있음)이면 `{type: 'note', ref: note_id}`, 아니면 `{type: 'reading', ref: id}`.
   - `rowsFromTies`: `place`를 줄에 싣는다. 지워진 줄(`state: 'gone'`)의 `home_type`·`home_ref`는 지금처럼 `homeType`·`homeRef`로.
3. `app/link-store.js`
   - `rowLocked`: 지워진 줄이 `homeType === 'note'`인데 그 노트를 화면이 모르고(영구 삭제 등) 노트 잠금을 쓰는 중이면 가린다. home이 없는 지워진 밑줄·메모(04 전에 지워진 것)도 노트 잠금을 쓰는 중이면 가린다.
   - `PICK_KINDS`·`readCandidates`에 `reading`(제목·사이트·`note_id`만, 글 없음). 직접 쓴 글 줄은 후보에서 빼고 노트 쪽에 맡긴다(같은 기록이 두 번 나오지 않게).
4. `app/link-line.js`: 고르기 창 칩에 `저장한 글`. 줄 그리기는 새 종류의 꼬리표·제목·날짜.
5. `app/link-open.js` `openLinkTarget`: `reading` → 저장한 글 화면에서 그 글(지금 `memo-open.js`의 여는 길을 그대로 부른다), `record_link` → 그 기록 창(같은 파일의 여는 길). 뒤로 한 번 = 누르던 자리.
6. `app/reading.js`: 저장한 글을 읽는 화면 아래에 공용 '연결' 줄(`mountLinkLine`, `me: endpointOfReading(item)`). 직접 쓴 글은 노트의 연결 줄과 같은 줄이 보인다.
7. `app/record-sheet.js`: 연결 줄을 붙이는 조건을 `org_record` 또는 `record_link`로.
8. `docs/design/ui-words.md`(꼬리표·칩 낱말), `docs/design/highlight-note-link.md` 12절(저장한 글·연결 기록이 관련 차례에서 어디에 서는지 한 줄).

## 하지 않을 것

- 노트 본문에 넣기(06~08).
- 후보 300개씩 읽는 방식 바꾸기(#4954 관점의 범위 밖 발견으로만 적는다).
- 다른 끝점 종류 더하기, DB 변경.

## 겹치는 파일·PR

- `app/link-*.js`·`app/reading.js`·`app/record-sheet.js`·`app/basket-notes.js`: #4978이 고친다 → 그 뒤.
- 06이 이 PR의 `link-kinds.mjs`(저장 꼬리표)와 `link-open.js`(저장한 글 열기)를 쓴다 → 06보다 먼저 merge.
- 새 단위 시험 파일은 `.github/workflows/app-smoke-check.yml`에 등록한다(경로 목록 두 곳 + 실행 줄 — `tests/link-kinds.test.mjs`가 등록된 모양을 따른다). 이 파일은 다른 PR도 고치므로 뒤에 merge하는 쪽이 main을 merge해 맞춘다.

## 완료 기준(자동 시험)

1. 단위: `tests/link-kinds.test.mjs`(새 종류의 꼬리표·이름), `tests/link-model.test.mjs`(`endpointOfReading` 두 갈래, `place`, 지워진 줄의 home), 잠금 판정 시험(home 노트를 모를 때·home이 없을 때 가림 / 노트 잠금을 안 쓰면 보임).
2. 화면 시험 새 `tests/app-e2e/link-reading.spec.mjs`(가짜 서버 `helpers/record-links-fixture.mjs`에 새 종류를 더함)
   - 저장한 글 읽기 화면에 연결 줄이 한 번에 그려지고(늦게 끼어들지 않음), [+ 연결하기]로 노트·조직 기록·사업 보고와 이어진다.
   - 줄을 누르면 그 기록이 열리고 뒤로 한 번에 읽던 자리로 온다. 반대쪽(노트의 연결 줄)에서 저장한 글로도 같다.
   - 직접 쓴 글: 저장한 글 화면과 그 노트의 연결 줄이 같은 줄을 보인다.
   - 사진·파일 든 조직 기록 창에 연결 줄이 있다.
   - 잠긴 폴더 노트에 그었다 지운 밑줄 줄: 제목·글 대신 `잠긴 노트`.
   - PC 1280·폰 412. 바뀐 동작 시험은 로컬 `--repeat-each=5`.
3. #4974·#4978의 기존 연결 줄 시험(`note-record-links*.spec.mjs`, `link-*.spec.mjs`) 통과.
4. 검증 판정 칸: PC 1280·폰 412 전후 사진, 점검표 항목 RC1-01·RC3-03·RC5-01·RC6-05·RC12-01.

## 배포 (CC)

merge → Pages 배포 확인 → 시험 계정으로 저장한 글 하나를 노트와 이어 양쪽에서 오가는지 본다.

## 되돌리기

revert. 이미 이은 새 종류 줄은 DB에 남는다(옛 화면은 그 줄을 `이 기록은 아직 여기서 열 수 없어요`로 보인다).

## 업데이트 기록

`app/release-notes/YYYYMMDD-HHMM-….json` 한 개. 예: `changes` "저장한 글에서도 다른 기록과 서로 이을 수 있어요" / "사진·파일을 넣은 조직 기록에도 연결 줄이 생겼어요", `checks` "저장한 글 아래 '연결'에서 노트를 이어 보기".

## 원장 반영(PR 본문 끝에 쓸 것)

행 이름 `LINK-서로잇기 화면 보강(#4977)` · 상태 · 한 줄 요약 · 사용자 결정 사항(꼬리표 낱말).
