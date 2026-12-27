# 일기: 추가한 사진을 본문 원하는 자리에 넣기 (시안·조사)

2026-12-05 사용자 요청 "일기에 추가한 사진 본문에 삽입 가능하게". 이번 PR은 **문서·시안만**이다(앱 코드·DB 변경 없음). 시안은 단색 가짜 이미지다.

## 1. 사실 정리 (코드 확인)

- **창**: `app/diary.js` `renderEditor`(일기 수정·쓰기 창). 위에서 아래로 날짜 칸 + [📷 사진 n/20] → `.diary-thumbs`(썸네일 + × + 코멘트(선택) 칸) → 본문 편집기(`mountField`, `ed-editor.js` `createDocEditor`) → [취소][저장].
- **본문 편집기는 노트와 같은 부품이다.** `createDocEditor`에 `photos:{add,url,max,note}`(`diary.js bodyPhotos`)를 넘겨 쓴다. 그래서 **이 창에도 이미 본문 사진이 있다(S67-20)**: 도구줄 [넣기 ▾] › [사진], 붙여넣기, 끌어 놓기 → 새로 올려 `drive:<id>` 사진 블록이 커서 자리에 들어간다. 크기 조절·⠿ 손잡이·나란히·따로 놓기도 노트와 같은 부품이다. 막혀 있는 것은 **위 줄에 이미 올린 사진을 본문으로 옮기는 길이 없다**는 점뿐이다(본문 사진은 항상 새 파일 올리기).
- **저장 구조**(DB 변경 없음, 기존 칸만):
  - 사진 파일: 그날 `attachments`(Drive "노트 첨부", 최대 20장, 본문 사진 포함 `usedSlots`).
  - 본문 안: `row.doc`의 `image` 노드 `src="drive:<id>"`. 같은 id를 `metadata.body_photos`에도 적는다(`diary-data.js withBody`, `bodyPhotoIds`).
  - **그날 사진 = 첨부 − 본문 사진**(`diaryPhotos`). 즉 `drive:<id>`가 본문에 있으면 그 사진은 자동으로 위 줄·달력 칸·격자·목록에서 빠진다. 같은 사진이 두 번 보이는 일은 구조상 없다.
  - 코멘트: `metadata.photo_comments{id}`. `cleanComments`가 `diaryPhotos`만 남기므로 **본문으로 옮긴 사진의 코멘트는 저장 때 사라진다**(옮기기 전에 알려야 함).
- **보기**: 읽기 화면은 `renderDoc` + `note-body.js fillPhotos`가 본문 사진을 본인 전용 사진 보기(`diaryPhotoUrl`)로 글 안에 그린다. 위 격자는 `diaryPhotos`만. 크게 보기 캡션은 위 줄 사진의 코멘트.
- **내보내기·공유**: 일기 글·사진을 한글/HWP로 내보내는 길은 없다(`journal-hwpx.js`는 주간 보고 전용, 일기 doc을 읽지 않음). 일기의 외부 공유 화면도 없다(`share-photos.js`는 공유 페이지 올리기용). `diary-send.js`(다른 곳 → 일기)는 글을 `doc` 뒤에 붙일 뿐이라 영향 없다. 따라서 이번 변경이 닿는 읽기 쪽은 일기 읽기 화면 하나다.
- **기존 기록 호환**: 위 줄에 사진만 있고 본문에 `drive:`가 없는 기록은 그대로 위 줄에 남는다. 소급 변환은 필요 없다(이번 변경은 사용자가 사진을 옮길 때만 `doc`·`body_photos`가 바뀐다).

## 2. 시안 (PC 1280 · 폰 412, 사진은 `docs/design/diary-photo-inline/`, 원본 `mockup.html?v=a|b|c|after|read`)

| 안 | 동작 | 사진 |
| --- | --- | --- |
| A 썸네일 메뉴 | 썸네일을 누르면 작은 메뉴 [본문에 넣기] [빼기]. [본문에 넣기] = 커서 자리에 그 사진 블록 삽입 | [PC](diary-photo-inline/a-pc.png) · [폰](diary-photo-inline/a-phone.png) |
| B 끌어 놓기 | 썸네일을 본문으로 끌어 놓기(PC 끌기, 폰 꾹 눌러 끌기). 놓을 자리에 가는 줄 | [PC](diary-photo-inline/b-pc.png) · [폰](diary-photo-inline/b-phone.png) |
| C 넣기 메뉴 | [넣기 ▾] › [사진 ▸] 안에 '새 사진 올리기'와 '위에 올린 사진에서 고르기'(작은 격자) | [PC](diary-photo-inline/c-pc.png) · [폰](diary-photo-inline/c-phone.png) |
| 넣은 뒤(공통) | 넣은 사진은 위 줄에서 빠지고 본문에 사진 블록(크기·⠿·삭제는 노트와 같음) | [PC](diary-photo-inline/after-pc.png) · [폰](diary-photo-inline/after-phone.png) |
| 읽기 화면(공통) | 본문 사진은 글 안, 위 격자엔 그날 사진만 | [PC](diary-photo-inline/read-pc.png) · [폰](diary-photo-inline/read-phone.png) |

### 공통 규칙(세 안 모두)
- **중복 방지**: 넣으면 그 파일이 `drive:<id>`로 본문에 들어가고, 위 줄은 `diaryPhotos` 규칙으로 저절로 빠진다(새 상태 저장소 없음). 편집기에서 사진 블록을 지우면 그 사진은 [저장] 때 일기에서도 빠지는 현재 규칙(`bodyGone`)이 그대로 적용되므로 **'본문에서 뺀 사진이 위 줄로 돌아오는' 길은 새로 정해야 한다**(§4 결정 1).
- **코멘트(선택) 칸**: 본문으로 넣는 순간 그 사진의 코멘트는 저장 때 사라진다. 코멘트가 있으면 넣기 전에 한 줄 확인('코멘트가 사라져요. 사진 아래 글로 옮겨 쓰세요')을 보이거나, 코멘트 글을 사진 바로 아래 문단으로 옮겨 넣는 선택지를 둔다(§4 결정 2).
- **크기 조절·삭제**: 노트 사진 블록 부품 그대로(#3479·#3481·#3485). 새로 만들지 않는다.
- **글자**: 새 글자는 [본문에 넣기](사진 [일기에 넣기]와 구분), [위에 올린 사진에서 고르기], '본문' 표시. `docs/design/ui-words.md`에 한 줄 더하고 시험으로 지킨다. 크기·높이는 `--ds-*`만(시안은 대략 모양만).

## 3. 추천안

**A + C 함께(메뉴 두 곳에서 같은 동작), B는 뒤로.** 한 줄 요약: *썸네일을 누르면 [본문에 넣기], 도구줄 [넣기 ▸ 사진]에서도 위 사진을 고를 수 있게 하고, 넣은 사진은 위 줄에서 빠지며 노트의 사진 블록을 그대로 쓴다.* 이유: ① 폰에서 가장 확실한 동작(누르기)이고 끌기는 폰에서 스크롤·꾹 누르기와 겹쳐 오작동하기 쉽다(표준 상호작용 기준표의 끌기 규칙도 추가로 걸림). ② 편집기 안에 `insertPhoto(src)` 한 입구만 더하면 A·C가 같은 입구를 쓴다. ③ DB·권한·Edge 변경이 없다.

## 4. 구현 단계(안)

0. (결정) 아래 둘을 사용자이 정한다. 1) 본문에서 지운 사진 처리: 현재처럼 [저장] 때 일기에서도 빠짐(추천, 변경 없음) vs 위 줄로 되돌림. 2) 코멘트: 확인 한 줄(추천) vs 사진 아래 문단으로 옮김.
1. `ed-editor.js`: 반환 API에 `insertPhoto({src})`(기존 `insertBlock` + image 노드, 한 입구) 추가. 범위 작음.
2. `diary.js`: 썸네일 [본문에 넣기] 메뉴(공용 앵커 메뉴 `anchored-menu.js` 재사용)와 [넣기 ▸ 사진] 고르기. 넣으면 `edit.pending`/`edit.row` 사진을 본문 사진으로 표시(`entry.body`)하고 위 줄 다시 그림. `usedSlots` 합계는 변하지 않는다.
3. `diary-data.js`: 변경 필요 없음 예상(`withBody`가 doc의 `drive:<id>`로 `body_photos`를 이미 쓴다). 단 올리는 중(`entry.up` 없음)인 사진은 올라간 뒤에만 [본문에 넣기]가 켜진다.
4. 시험: `tests/app-e2e`에 일기 수정 창 시험 추가(넣기 → 위 줄에서 빠짐 → 저장 → 읽기 화면 본문 안 → 다시 열기). `tests/security`는 영향 없음(권한 경로 불변). 업데이트 기록 `app/release-notes/*.json` 1개.
5. 공용 부품(`ed-editor.js`)을 고치므로 PR 본문 5항에 바뀐 동작 시험 `--repeat-each=5` 결과를 적고 E2E 전체를 돈다(AGENTS.md 9절).

**DB 변경 필요 여부: 없음**(`attachments`·`doc`·`metadata.body_photos` 기존 칸). 그러므로 정지 지점(§6)에 걸리지 않는다. 방향이 바뀌어 새 칸이 필요해지면(예: 사진별 본문 코멘트) 그때 정지 지점으로 표시한다.

## 5. 영향 파일과 겹치는 열린 PR (2026-12-05 확인)

- 영향: `app/ed-editor.js`, `app/diary.js`, `app/diary.css`, `docs/design/ui-words.md`, 시험 파일.
- 겹침: **#3545 `ed-editor.js`**(붙여넣기 뒤 커서) — 같은 파일이라 **먼저 merge된 뒤** 1단계를 시작한다. #3544 `ed-doc.css`(줄바꿈)는 파일이 달라 무관하나 사진 블록 폭 시안을 다시 볼 것. #3129 `diary.js`·`diary.css`(오래 열린 검색창 PR) — 구현 전에 merge/닫힘 상태를 확인하고 앞에 둔다. 주간보고 PR #3514·#3518·#3532는 `journal-hwpx.js`·`journal.css`라 겹치지 않음(일기는 주간 보고 파일을 쓰지 않는다).
- 순서: #3545 merge → (#3129 정리) → 1단계(편집기 한 입구) → 2~4단계(`diary.js`). 같은 영역(노트 편집기)은 한 번에 한 작업만 돈다는 규칙(`command-center-ops.md` 1-1~1-3)을 따른다.

## 6. 남은 확인
- 시안은 모양만 보여 주는 단색 그림이다. 구현 PR의 '검증 판정' 칸에 실제 화면 전후 사진을 붙인다.
