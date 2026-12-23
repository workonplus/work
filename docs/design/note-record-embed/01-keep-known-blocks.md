📱 폰 가능 (앱 코드·Edge 소스·시험. DB 변경 없음. Edge 배포는 merge 뒤 CC가 한다)

# [기록 넣기 01] 넣은 기록 블록을 알아보고 지키기 — 보이는 변화 없음 (요청 #4980)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지.
> 설계: `docs/design/note-record-embed.md` 2절(특히 2-1·2-3·2-4·2-5). 기준 커밋 `236f4781c`. **앞 PR: 없음.**

## 요청(일상어 요약)

노트 본문에 다른 기록을 넣는 기능을 만들기 전에, 지금 화면과 서버가 '넣은 기록' 블록을 만나도 지우지 않게 먼저 만든다. 이 PR에서는 넣는 단추도, 보이는 변화도 없다.

## 시작

- 최신 `main`에서 새 가지. 영역: 편집기(공용 부품). 같은 때 `app/ed-editor.js`·`app/ed-schema.mjs`를 고치는 다른 작업이 없게 CC가 줄 세운다.
- 여러 파일을 고치므로 계획 모드로 시작한다.

## 지금 동작 (코드로 확인)

- `app/ed-schema.mjs` `cleanDoc`·`cleanChildren`(403행~): 허용 목록에 없는 블록은 글자만 문단으로 남기고, 글자가 없으면 통째로 버린다. 넣은 기록 블록은 글자가 없어 **열고 저장하면 사라진다**.
- 하위 노트 블록 선례: `subnoteOf`(204행), `cleanChildren`의 `subnote` 가지(411행) — 맨 위 단·접기 안에서만 받는다. `app/ed-editor.js` `buildSchema` 198행(group `sub`, atom, draggable, `parseDOM` 없음), `subnoteView`(2469행).
- `supabase/functions/_shared/ed-schema.mjs`는 머리말 아래가 앱 파일과 같아야 한다(`tests/ed-record-nodes.test.mjs` 48행 등이 지킨다).
- 공개 글 두 길이 모르는 블록을 그대로 통과시킨다: `supabase/functions/share-page-read/handler.ts` `noteBlocks`(72행), `app/blog-app-model.mjs` `blogBlocks`(63행). 둘 다 사진·파일 칸만 거른다.
- 보통 노트의 본문 PATCH는 `app/basket-data.js`의 `saveNoteDoc`(370행대)와 `saveImportedNote`(585행대)뿐이다. 새로 만들기는 `createNoteDoc`.

## 고칠 것

1. **`app/ed-schema.mjs`와 Edge 사본**(같은 내용)
   - 상수 `DOC_GEN = 2`, `EMBED_KINDS = ['note', 'org_record', 'meeting', 'reading']`.
   - `embedOf(node)`: 종류가 낱말 모양(`/^[a-z_]{1,40}$/`)이고 `id`가 uuid 모양이면 `{type: 'record_embed', attrs: {kind, id(소문자), look?}}`. `look`은 `line`·`full`만 남긴다. 아니면 null. **모르는 종류도 지킨다**(읽고 그리는 것은 `EMBED_KINDS` 네 종류뿐 — 뒤에 종류가 늘어도 이 판이 그 칸을 지우지 않게).
   - `cleanChildren`: 맨 위 단·접기 안이면 그 자리에 남긴다. **다른 곳에서 발견되면 버리지 않고 모아 두었다가 본문 끝에 붙인다**(같은 종류·id는 한 번만, 본문에 이미 있으면 붙이지 않음). 모양이 틀린 것은 버린다.
   - `rec=` 링크 주소 무늬 한 곳: `recLinkRef(href)` → `{kind, id}` 또는 null(`…/app/?view=basket&rec=<kind>.<uuid>` 무늬만 본다). 공개 글 거르기와 화면이 같이 쓴다. 앱 안에서 누를 때 '우리 앱 주소인지'는 `app/note-link-model.mjs`가 지금 `noteLinkId`와 같은 방식으로 따로 본다(07).
2. **`app/ed-editor.js`**
   - 스키마에 `record_embed`: group `sub`, atom, selectable, draggable, attrs `kind`·`id`·`look`, `parseDOM` 없음, `toDOM`은 복사 글자용 한 줄.
   - 노드 그림은 자리만 지키는 한 줄(종류 꼬리표 `link-kinds.mjs` `kindTagHtml` + '넣은 기록'). 내용 채우기·메뉴·넣기 명령은 06·07이 한다.
   - `getValue()`가 돌려주는 값에 블록이 그대로 남는지(지금 `keepRecordNodes(cleanDoc(...))` 길).
3. **`app/ed-render.mjs`**: `case 'record_embed'` — `options.embed`가 없으면 아무것도 그리지 않는다(공유·블로그·다른 화면). 있으면 빈 틀 `div.ed-embed[data-embed-kind][data-embed-id][data-embed-look]`만 그린다(채우기는 06).
4. **`app/ed-text.mjs`**: 넣은 기록 하나 = `[넣은 기록]` 한 줄(`toPlain`·`toTelegram`·`toHangul`). `toTelegram`·`toHangul`은 제목 풀이 함수(선택 인자)를 받으면 `[종류 이름] 제목`을 쓴다(연결은 06).
5. **`app/ed-markdown-out.mjs`**: 건너뜀(지금 동작)을 시험으로 고정.
6. **`app/basket-data.js`**: 본문을 서버에 보내는 세 곳(`saveNoteDoc`·`saveImportedNote`·`createNoteDoc`)이 한 도우미로 `{...doc, g: DOC_GEN}`을 찍는다. 다른 값·다른 칸은 건드리지 않는다.
   - 표시가 붙은 저장 답 때문에 '글이 바뀌었다'고 잘못 보는 곳이 없는지 찾는다. `app/basket-notes.js` 1708~1710행(`textOf`·`sameText`)은 서버 줄끼리 견주므로 그대로 된다. 편집기 값(`getValue()`)과 서버 줄의 본문을 통째로 견주는 곳이 있으면 `cleanDoc` 결과끼리 견주게 고친다.
7. **공개 글 거르기**: `noteBlocks`(Edge)와 `blogBlocks`(화면)에서 `record_embed` 노드를 빼고, `rec=` 링크는 글자만 남기고 링크를 뗀다.
8. `app/ed-doc.css`: 자리 지키는 한 줄 모양(`--ds-*` 기준값만).

## 하지 않을 것

- 넣는 단추·목록·메뉴, 원본 읽기, 연결 줄(06~08).
- 기록 노트(조직 노트·사업 보고 노트)의 서버 저장 함수.
- 하위 노트 블록의 id와 `[[` 노트 링크 주소가 같은 두 공개 글 길로 나가는 것 — **범위 밖 발견**으로 PR 본문에 적는다. (CC가 이 지시서에 '함께 고친다'고 적어 준 경우에만 같은 거르기에 넣는다.)
- `phone-push` 배포(본문을 읽기만 한다. 사본은 다음 배포 때 함께 나간다).

## 겹치는 파일·PR

- `app/basket-data.js`: #4954 줄의 노트 목록 읽기 작업들과 같은 파일(고치는 곳은 다르다). CC가 앞뒤를 정한다.
- `app/ed-editor.js`: 이 줄의 06·07이 이어서 고친다.
- #4974·#4978과 겹치는 파일 없음.
- 새 단위 시험 파일은 `.github/workflows/app-smoke-check.yml`에 등록한다(경로 목록 두 곳 + 실행 줄 — `tests/link-kinds.test.mjs`가 등록된 모양을 따른다). 이 파일은 다른 PR도 고치므로 뒤에 merge하는 쪽이 main을 merge해 맞춘다.

## 완료 기준(자동 시험)

1. 새 `tests/ed-record-embed.test.mjs`(고치기 전 실패·고친 뒤 통과)
   - `cleanDoc`: 맨 위·접기 안의 넣은 기록이 그대로, `look` 모르는 값은 빠짐, 종류·id 모양이 틀리면 버림, 모르는 종류(낱말 모양)는 지킴, 표 칸·목록·인용 안에 있던 것은 본문 끝으로(중복 없이), 같은 글을 두 번 정리해도 같은 결과.
   - 앱 파일과 Edge 사본의 머리말 아래가 같다.
   - `toPlain`이 `[넣은 기록]` 한 줄, 칸만 있는 글도 빈 글이 아님. 제목 풀이를 주면 `toTelegram`이 `[사업 보고] 제목`.
   - `renderDoc`: 옵션 없으면 아무 요소도 없음, 옵션 있으면 빈 틀 하나.
   - `recLinkRef`: 무늬가 맞는 주소만, 종류·id가 틀리면 null.
2. `tests/ed-editor.test.mjs`: 스키마에 노드가 있고, 넣은 기록이 든 글을 열어 글자를 고친 뒤 `getValue()`에 블록이 같은 자리에 남는다. 하위 노트 자리 맞추기(`placeSubnotes`)가 넣은 기록을 옮기지 않는다(`tests/note-subnote-model.test.mjs`).
3. 표시 찍기 시험: `saveNoteDoc`·`saveImportedNote`·`createNoteDoc`가 보내는 본문에 `g: 2`. 그리고 **소스 검사 하나** — `app/` 아래에서 `app_notes`의 `doc`을 PATCH하는 곳이 `basket-data.js` 밖에 생기면 실패(업데이트 kind `basket` 길은 예외로 이름을 적어 둔다).
4. 공개 글: `tests/security/share-page-read-note.test.mjs`와 `tests/blog-app-model.test.mjs`에 '넣은 기록 블록과 그 id가 응답·사본 어디에도 없다', '`rec=` 링크는 글자만 남는다'.
5. 화면 시험: 편집기 견본 화면(`tests/app-e2e/ed-editor-fixture.html`)에 넣은 기록이 든 글을 열고 → 글자 입력 → 값에 블록이 남는다. 이 시험은 로컬 `--repeat-each=5` 이상으로 돌리고 통과 수를 PR 본문 5항에 적는다(공용 부품 PR 규칙).
6. 사진 기준 화면이 바뀌지 않는다(보이는 변화 없음).
7. 노트 저장의 기존 화면 시험이 모두 통과한다. 특히: 노트를 열고 고치지 않고 닫으면 저장 요청이 없다 / 사진을 올린 뒤 이어 써도 '그사이 바뀌었어요'가 뜨지 않는다 / 두 창에서 고치면 늦은 쪽만 거절된다.

## 배포 (CC)

1. merge → Pages 배포 확인.
2. Edge `share-page-read`를 merge 커밋으로 배포한다(`verify_jwt`는 지금 값 유지 — `docs/web2-env6b-edge-source.md` 5절 표 33행, 공개 함수라 비로그인 401 검사는 끈다). 배포 전 이전 운영 소스 SHA를 적어 둔다.
3. 확인: 넣은 기록 블록을 손으로 넣은 시험 노트(시험 계정)의 공유 글 응답에 블록이 없는지. 실제 사용자 기록은 열지 않는다.

## 되돌리기

- 화면: revert. 이때는 넣은 칸이 든 노트가 아직 없으므로(07 전) 잃을 것이 없다.
- Edge: 적어 둔 SHA를 `ref`로 같은 절차.

## 업데이트 기록

없음(화면·동작이 바뀌지 않는다).

## 원장 반영(PR 본문 끝에 쓸 것)

행 이름 `NOTE-기록넣기 ① 알아보고 지키기` · 상태 · 한 줄 요약 · 범위 밖 발견사항(하위 노트 id·노트 링크 주소가 공개 글에 실림).
