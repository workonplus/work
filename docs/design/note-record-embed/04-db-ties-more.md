📱 폰 가능 (migration 파일·짝 파일·DB 시험·설계 문서 한 절을 저장소에 넣는 일. **적용은 하지 않는다** — 적용 직전 정지, CC가 승인형 workflow로 한다)

# [서로 잇기 04] DB 보강: 저장한 글·첨부 든 조직 기록 끝점, 지워진 밑줄의 달려 있던 기록 (요청 #4977)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, 버전 번호.
> 설계: `docs/design/note-record-embed.md` 4절·8절, `docs/design/highlight-note-link.md` 11절. 기준 커밋 `236f4781c`. **앞: `20261222233000_record_ties`가 운영에 적용돼 있을 것**(파일은 지금 넣을 수 있다).
> 초안(로컬 PostgreSQL 17.6에서 11개 시험 통과): `/home/claude/plans/embed-sql/`의 `supabase/migrations/20261224090000_record_ties_more.sql`, `docs/20261224090000_record_ties_more.*`, `tests/record-ties-more-db.test.mjs`.

## 요청(일상어 요약)

서로 잇기에서 '저장한 글'과 '사진·파일을 넣어 저장한 조직 기록'도 이을 수 있게 하고, 잠긴 노트에 그은 밑줄을 지운 뒤에도 그 글 사본이 드러나지 않게 서버가 '어느 기록에 달려 있었는지'를 함께 남긴다.

## 일상어 3줄 (`summary.md`와 같다)

- 무엇이 바뀌나: 서로 잇기에서 '저장한 글'과 '사진·파일을 넣어 저장한 조직 기록'도 이을 수 있게 되고, 지워진 밑줄·메모가 어느 기록에 달려 있었는지 함께 남아 잠긴 노트의 글이 가려집니다. 이미 이은 줄은 그대로입니다.
- 잘못되면: 잇기·끊기·연결 줄 읽기가 '못 했어요'로 알릴 수 있지만 노트·보고·저장한 글 자체는 바뀌지 않습니다. 확인 하나라도 어긋나면 전체가 취소되어 아무것도 바뀌지 않습니다.
- 되돌리는 법: 짝 rollback이 기능을 앞 판으로 돌리고 새 칸을 지웁니다. 새 종류로 이은 줄이 있으면 사라지지 않게 멈추고, 지울지는 사용자가 정합니다.

## 넣을 것

1. 초안 여섯 파일(버전 번호는 `00-order.md`대로. **함수 본문 md5 여섯 개는 앞 단계 것이라 바꾸지 않는다**): `supabase/migrations/<번호>_record_ties_more.sql`, `docs/<번호>_record_ties_more.precheck.sql`·`.snapshot.sql`·`.postcheck.sql`·`.rollback.sql`·`.summary.md`.
2. `tests/auth-handoff/record-ties-more-db.test.mjs`와 `tests/auth-handoff/package.json` 목록 한 줄.
3. `docs/migration-history.md`에 한 줄('미적용').
4. `docs/design/highlight-note-link.md` 11절에 '화면이 알아야 할 것'을 더한다(설계 4-1·4-6을 옮김): 끝점 `reading`·`record_link`, 답의 `place`, 지워진 줄의 `home_type`·`home_ref`, 직접 쓴 글 줄 = 노트.
5. `docs/20261222233000_record_ties.rollback.sql`은 고치지 않는다. 다만 `docs/migration-history.md`의 새 줄에 "앞 단계를 되돌리려면 이 단계를 먼저 되돌린다"를 적는다.

## 바뀌는 것 (초안 그대로 — 고치려면 시험을 먼저 고친다)

- 표 `app_record_ties`: 칸 넷 `a_home_type`·`a_home_ref`·`b_home_type`·`b_home_ref`(text, null 허용), 검사 `app_record_ties_home_check` 추가, 검사 `app_record_ties_type_check`를 같은 이름으로 두 종류(`reading`·`record_link`) 더해 다시 만듦.
- 함수 여섯을 같은 이름·같은 인자로 다시 만듦: `private.app_tie_ref`·`app_tie_home_trashed`·`app_tie_end`, `public.app_tie_add`·`app_ties_read`·`app_tie_move`. 실행권은 그대로(공개 넷은 `authenticated`만, private 넷은 아무도).
- 이미 있는 줄: 살아 있는 밑줄·메모 끝점의 home만 채운다. 그 밖의 칸·줄 수는 그대로.
- 정책·RLS·표 권한 변경 없음. `anon`·`PUBLIC`·`service_role` 권한 없음.

## 하지 않을 것

- 적용, 운영 조회, 화면 코드(05).
- `origin` 낱말 늘리기, `app_tie_remove`·`app_tie_line` 고치기, 일정 끝점 규칙 바꾸기.
- 다른 표(`app_record_links`·`app_reading_items`·`app_memos`)의 칸·정책 변경.

## 겹치는 파일·PR

- `tests/auth-handoff/package.json`, `docs/migration-history.md`: 다른 DB PR(02·03 포함)과 같은 줄.
- `docs/design/highlight-note-link.md`: #4974·#4978도 고친다 → 두 PR이 merge된 뒤 최신 main에서 그 절만 더한다.
- 잇기 함수를 고치는 다른 DB 작업이 그사이 들어가면 사전 확인(본문 md5)이 멈춘다. 그때는 그 작업 뒤의 본문을 기준으로 초안을 다시 맞춘다.

## 완료 기준(자동 시험)

1. `tests/auth-handoff/record-ties-more-db.test.mjs` 11개 통과:
   plan(확장 규칙·DEFINER 공개 함수 셋·백업 대상 `app_record_ties`) / 사전 확인·dry-run은 아무것도 안 남김·apply·사후 확인 모두 예·두 번째 apply 거절 / 이미 있던 줄은 새 칸 넷 말고 모두 같고 살아 있는 밑줄·메모의 home만 채워짐(먼저 지워진 것은 모름으로 남음) / 저장한 글 끝점(양쪽 읽기·제목 없으면 사이트·휴지통 숨김·영구 삭제 글 사본·남의 것 거절·그 글의 밑줄과는 잇지 못함) / 직접 쓴 글 줄 = 그 노트(노트로 바꿔 저장·줄로 물어도 답·한 줄만) / `record_link`(제목·놓인 곳·확정 전·노트를 놓은 줄·놓인 곳 없음·남의 것 거절·휴지통·끊긴 뒤 글 사본) / 지워진 밑줄·메모의 home이 답에 실리고 home이 휴지통이면 숨음 / 옮기기가 home을 맞춤 / 모양·권한(남 0줄·비로그인·`service_role` 거절·주인도 직접 못 씀·home은 밑줄·메모 끝점에만) / 되돌리기(새 종류 줄이 있으면 멈춤 → 앞 단계 snapshot과 같음 → 다시 적용).
2. 앞 단계 시험 `tests/auth-handoff/record-ties-db.test.mjs`는 그대로 통과한다(앞 migration만 적용한 상태를 보는 시험이다).
3. `tests/security/*.test.mjs` 통과. 잇기 함수의 휴지통·작업공간 조건을 보는 기존 검사(`org-record-trash-readers.test.mjs`의 `TIE_HELPERS` 부분)가 새 본문에서도 통과함을 초안으로 확인했다.

## 적용 (CC — 승인형 workflow)

1. 운영에 `record_ties` 기록이 있고 #4974 화면이 merge돼 연결 줄이 쓰이는지 본다(`00-order.md`).
2. merge → dry-run(사전 확인 `six functions unchanged since record_ties`가 '예'여야 함) → apply → postcheck(`live highlight or memo ends without home` = 0, `tie rows`는 적용 전과 같은 수).
3. 적용 뒤 확인(시험 계정으로만): 연결 줄이 평소처럼 읽히고 [+ 연결하기]로 한 줄 이어지는지.

## 되돌리기

짝 rollback(SQL Editor 새 쿼리 창). 새 종류로 이은 줄이 하나라도 있으면 멈춘다 — 그 줄을 지울지는 사용자가 정하고, 지우기 전에 백업을 남긴다. 05가 merge된 뒤라면 05를 먼저 되돌린다.

## 업데이트 기록

없음(화면은 05).

## 원장 반영(PR 본문 끝에 쓸 것)

행 이름 `LINK-서로잇기 DB 보강(#4977)` · 상태(적용 직전 정지) · 한 줄 요약 · 사용자 결정 사항 없음.
