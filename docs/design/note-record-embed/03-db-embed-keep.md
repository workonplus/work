📱 폰 가능 (migration 파일·짝 파일·DB 시험을 저장소에 넣는 일. **적용은 하지 않는다** — 적용 직전 정지, CC가 승인형 workflow로 한다)

# [기록 넣기 03] DB ② 넣은 기록 지킴이 (요청 #4980)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, 버전 번호.
> 설계: `docs/design/note-record-embed.md` 2-4·2-6절, 8절. 기준 커밋 `236f4781c`. **앞 PR: 없음.**
> 초안(로컬 PostgreSQL 17.6에서 11개 시험 통과): `/home/claude/plans/embed-sql/`의 `supabase/migrations/20261224110000_note_embed_keep.sql`, `docs/20261224110000_note_embed_keep.*`, `tests/note-embed-keep-db.test.mjs`.

## 요청(일상어 요약)

오래 열어 둔 옛 화면에서 노트를 저장해도, 그 노트에 넣어 둔 기록 칸이 사라지지 않게 서버가 지켜 준다. 사라질 칸을 글 끝에 다시 붙인다.

## 일상어 3줄 (`summary.md`와 같다)

- 무엇이 바뀌나: 오래 열어 둔 옛 화면에서 노트를 저장해도 그 노트에 넣어 둔 기록 칸이 사라지지 않게 서버가 지켜 줍니다(사라질 칸을 글 끝에 다시 붙임). 글·제목·사진은 건드리지 않습니다.
- 잘못되면: 지킴이가 일을 못 하면 받은 그대로 저장되어 지금과 같아집니다. 노트 저장을 막지 않게 만들었습니다.
- 되돌리는 법: 짝 rollback이 지킴이만 지웁니다. 노트 자료는 건드리지 않아 잃는 것이 없습니다.

## 넣을 것

1. 초안 여섯 파일(버전 번호는 `00-order.md`대로): `supabase/migrations/<번호>_note_embed_keep.sql`, `docs/<번호>_note_embed_keep.precheck.sql`·`.snapshot.sql`·`.postcheck.sql`·`.rollback.sql`·`.summary.md`.
2. `tests/auth-handoff/note-embed-keep-db.test.mjs`와 `tests/auth-handoff/package.json` 목록 한 줄.
3. `docs/migration-history.md`에 한 줄('미적용').

## 지킴이가 하는 일 (초안 그대로 — 고치려면 시험을 먼저 고친다)

- 함수 `private.app_note_embed_keep()`(`SECURITY INVOKER`, `search_path` 빈칸, 아무도 직접 실행 못 함)와 트리거 `app_note_embed_keep before update of doc on public.app_notes`.
- 도는 때: 보통 노트(kind `note`·`record_kind` 없음)이고 옛 본문·새 본문이 모두 있을 때. 제목·폴더·태그만 고치는 저장에는 돌지 않는다.
- 새 본문 맨 위의 `g`가 숫자 2 이상이면 그대로 둔다(01이 찍는 표시). 아니면 옛 본문에 있던 `record_embed` 가운데 새 본문에 없는 것(종류·id 기준)을 새 본문 끝에 붙인다 — 있던 차례대로, 한 번씩, 종류는 낱말 모양(소문자·밑줄 40자까지)·id는 uuid 모양만, `look`은 `line`·`full`만. 종류를 네 낱말로 묶지 않는 까닭: 뒤에 넣을 수 있는 종류가 늘어도 지킴이를 고치지 않기 위해서다.
- 저장을 막지 않는다: 붙이면 1MiB 검사를 넘길 때는 붙이지 않고, 안에서 오류가 나면 받은 그대로. 새 본문 모양이 틀리면 손대지 않아 지금처럼 `app_notes_doc_check`가 거절한다.
- 표·정책·권한·행 변경 없음.

## 하지 않을 것

- 적용, 운영 조회, 화면 코드.
- 기록 노트·업데이트·하루 기록으로 대상을 넓히기(이번에는 넣는 입구가 보통 노트에만 있다).
- 거절형으로 바꾸기(설계 2-6 '검토하고 버린 안').

## 겹치는 파일·PR

- `tests/auth-handoff/package.json`, `docs/migration-history.md`: 다른 DB PR(02·04 포함)과 같은 줄.
- 노트 표(`app_notes`)에 트리거를 더하는 다른 DB 작업이 있으면 CC가 앞뒤를 정한다.

## 완료 기준(자동 시험)

1. `tests/auth-handoff/note-embed-keep-db.test.mjs` 11개 통과:
   plan(확장 규칙·트리거 1·DEFINER 없음·권한 주기 없음) / 적용 전에는 표시 없는 저장이 칸을 잃음(지금 동작) / 사전 확인·dry-run은 아무것도 안 남김·apply·두 번째 apply 거절·트리거가 본문 칸에만 묶임 / 표시 없는 저장이 떨어뜨린 칸이 끝에 붙음(차례·또 저장해도 늘지 않음·일부만 지닌 저장·접기 안도 있는 것으로·모양이 달라도 같은 기록) / 표시 있는 저장은 받은 그대로(`g` 2·3·2.5는 아는 판, 1·0·음수·글자·참·null·배열·객체는 아님) / 손대지 않는 경우(넣은 기록이 없던 노트·같은 본문·본문 비우기와 다시 채우기·기록 노트·업데이트·다른 칸 저장·종류가 바뀌는 저장) / 모양 맞는 것만·한 번만(모르는 종류도 낱말 모양이면 지킴) / 크기 검사를 넘기면 붙이지 않음·상한 넘는 본문과 틀린 본문은 지금처럼 거절·옛 본문 안쪽이 이상해도 저장됨 / 남은 내 노트를 못 고침·함수 직접 실행 못 함 / 되돌리기와 다시 적용.
2. 기존 DB 시험 전체와 `tests/security/*.test.mjs` 통과(초안을 넣고 돌렸을 때 이 migration 때문에 실패하는 구조 시험은 없었다).

## 적용 (CC — 승인형 workflow)

1. merge → dry-run → apply → postcheck('note triggers'는 적용 전보다 1 많음, 나머지 '예').
2. 적용 뒤 확인(시험 계정으로만): 보통 노트를 화면에서 고쳐 저장이 평소처럼 되는지 한 번. 실제 사용자 노트는 열지 않는다.
3. **07(넣는 단추)은 이 적용이 끝난 뒤에만 merge한다.**

## 되돌리기

짝 rollback(SQL Editor 새 쿼리 창). 트리거·함수·기록 1행만 지운다. 지운 뒤에는 옛 판 저장이 넣은 칸을 다시 잃을 수 있으므로, 07이 나간 뒤라면 되돌리기 전에 CC가 사용자에게 한 줄로 알린다.

## 업데이트 기록

없음.

## 원장 반영(PR 본문 끝에 쓸 것)

행 이름 `NOTE-기록넣기 ③ DB 지킴이` · 상태(적용 직전 정지) · 한 줄 요약.
