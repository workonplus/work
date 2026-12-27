📱 폰 가능 (migration 파일·짝 파일·DB 시험을 저장소에 넣는 일. **적용은 하지 않는다** — 적용 직전 정지, CC가 승인형 workflow로 한다)

# [기록 넣기 02] DB ① 넣은 기록 읽기 함수 (요청 #4980)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, 버전 번호.
> 설계: `docs/design/note-record-embed.md` 3절·8절. 기준 커밋 `236f4781c`. **앞 PR: 없음**(파일은 지금 넣을 수 있다. 적용은 `20261222233000_record_ties`가 운영에 있을 때).
> 초안(로컬 PostgreSQL 17.6에서 15개 시험 통과): `/home/claude/plans/embed-sql/`의 `supabase/migrations/20261224100000_note_embed_read.sql`, `docs/20261224100000_note_embed_read.*`, `tests/note-embed-read-db.test.mjs`.

## 요청(일상어 요약)

노트 안에 넣은 조직 기록·사업 보고·저장한 글·다른 노트의 제목과 앞 몇 줄을 한 번에 읽어 오는 서버 기능을 만든다. 아직 화면에는 아무것도 보이지 않는다.

## 일상어 3줄 (DB 변경 요청 때 사용자에게 먼저 보일 글 — `summary.md`와 같다)

- 무엇이 바뀌나: 노트 안에 넣은 기록의 제목과 앞 몇 줄을 한 번에 읽어 오는 서버 기능이 생깁니다. 아직 화면에는 아무것도 보이지 않고, 내 기록만 읽습니다.
- 잘못되면: 다음에 만들 '기록 넣기' 화면에서 넣은 칸이 '읽지 못했어요'로 보일 뿐, 지금 있는 노트·보고·기록은 하나도 바뀌지 않습니다.
- 되돌리는 법: 짝 rollback이 새 기능 셋만 지웁니다. 표나 자료는 건드리지 않아 잃는 것이 없습니다.

## 넣을 것

1. 초안 여섯 파일을 저장소 자리에 넣는다(버전 번호는 `00-order.md` '버전 번호 바꾸기'대로).
   - `supabase/migrations/<번호>_note_embed_read.sql`
   - `docs/<번호>_note_embed_read.precheck.sql`·`.snapshot.sql`·`.postcheck.sql`·`.rollback.sql`·`.summary.md`
2. `tests/auth-handoff/note-embed-read-db.test.mjs`(초안 그대로, `version` 상수만 맞춤)와 `tests/auth-handoff/package.json`의 시험 목록 한 줄.
3. `docs/migration-history.md`에 한 줄('미적용', 무엇·권한·되돌리기·시험 이름).
4. 저장소의 구조 시험 둘에 새 함수를 등록한다(등록하지 않으면 두 시험이 실패한다 — 일부러 그렇게 만든 시험이다). 초안 patch: `/home/claude/plans/embed-sql/tests/patches/`(저장소 맨 위에서 `patch -p0`, main `c88404141`의 두 파일에 그대로 들어감을 확인).
   - `tests/security/org-record-trash-readers.test.mjs`: 조직 기록 표를 읽는 함수 목록. `LATER_READERS`에 `public.app_embed_pick`·`public.app_embed_read`(INVOKER, 본문에 `u.deleted_at is null`), 새 묶음 `EMBED_TRASH_DEFINERS`에 `private.app_embed_hidden`(휴지통 행만·주인 작업공간만·상태와 제목만·`authenticated`만 실행).
   - `tests/security/org-names-cross-workspace.test.mjs`: 조직 표를 읽는 DEFINER 검토 목록 `REVIEWED`에 `private.app_embed_hidden`과 그 작업공간 조건.
5. 새 DB 시험은 `tests/auth-handoff/package.json`의 목록에 한 줄. 구조 시험은 `.github/workflows/authz-security-check.yml`이 `tests/security/*.test.mjs`를 통째로 돌리므로 따로 등록하지 않는다.

## 함수가 하는 일 (초안 그대로 — 고치려면 시험을 먼저 고친다)

- `public.app_embed_read(p_refs jsonb)`: `SECURITY INVOKER`·`stable`·`search_path` 빈칸·`authenticated`만. 숨김 정책에만 기대지 않고 구문마다 휴지통 밖 조건(`deleted_at is null`)을 직접 건다. 1~50개, `full`은 3개까지. 답은 물은 차례 그대로 `state`(`live`·`trash`·`gone`)·`title`·`sub`·`at`·`rev`·`head`(300자)·`more`, `full`이면 `doc`(10만 바이트까지) 또는 `text`(2만 자)·`cut`, 조직 기록은 `lead`, 노트·직접 쓴 글은 `folder_id`·`folder`·`note_id`, 담긴 곳이 휴지통이면 `via`.
- `public.app_embed_pick(p_q text, p_kind text)`: `INVOKER`. 조직 기록·사업 보고·저장한 글을 종류마다 최근 20개(한 종류면 40개), 글 없음.
- `private.app_embed_hidden(p_type text, p_id uuid)`: DEFINER. 부른 사람이 주인인 작업공간의 휴지통 기록이면 상태·제목(·`via`, 노트는 잠금 판정용 폴더 두 칸)만. 글은 답하지 않는다.
- 표·칸·정책·권한·트리거·행 변경 없음. `anon`·`PUBLIC`·`service_role` 실행권 없음.

## 하지 않을 것

- 적용(dry-run·apply), 운영 조회. 화면 코드. 다른 표·정책·함수.
- 종류를 넷보다 넓히기(텔레그램·통화·메일·파일은 받지 않는다).

## 겹치는 파일·PR

- `tests/auth-handoff/package.json`, `docs/migration-history.md`: 다른 DB PR(03·04 포함)과 같은 줄을 고친다. 뒤에 merge하는 쪽이 main을 merge해 맞춘다.
- `tests/security/org-record-trash-readers.test.mjs`·`org-names-cross-workspace.test.mjs`: 조직 기록을 읽는 새 DB 함수를 만드는 다른 PR(#4954 줄 포함)과 같은 목록을 고친다.

## 완료 기준(자동 시험)

1. `tests/auth-handoff/note-embed-read-db.test.mjs` 15개 통과:
   plan(확장 규칙·DEFINER는 도우미 하나·백업 대상 없음) / 사전 확인 모두 예·dry-run은 아무것도 안 남김·apply·두 번째 apply 거절 / 주인 읽기 / `head: false` / 전체 글 상한과 잘림·사업 보고 서식 / 휴지통은 제목만(담긴 곳이 휴지통이면 `via`) / 없음·남의 것은 같은 답 / 상한과 모양 거절 / 고르기 목록(차례·찾기·`%`·`_`·글 없음·상한) / `INVOKER` 확인·비로그인과 `service_role` 거절·도우미는 내 휴지통만 / 주인 정책을 지우면 주인도 못 읽음 / 숨김 정책을 지워도 휴지통 글은 안 나옴 / 되돌리기와 다시 적용.
2. 구조 시험 둘(위 4번)이 등록 뒤 통과한다. 초안 SQL과 patch를 `main`(`c88404141`) 사본에 넣고 돌린 결과: migration을 훑는 시험 파일 160개에서 1,000개 중 999개 통과(남은 1개는 이 환경에 브라우저 도구가 없어서 나는 실패로, 손대지 않은 main에서도 같다).
3. `scripts/ops/db-migration-plan.mjs` `prepareMigration`의 apply·dry-run 검사 통과(시험 1번이 본다).

## 적용 (CC — 승인형 workflow)

1. merge.
2. 운영에 `record_ties` 기록이 있는지 확인(`00-order.md`).
3. dry-run → apply → postcheck 모두 '예'. 하나라도 어긋나면 멈춘다.
4. 적용 뒤 `docs/migration-history.md`를 '적용'으로(문서 PR).

## 되돌리기

짝 rollback(SQL Editor 새 쿼리 창, 첫 줄·마지막 줄 `commit;`·대상 프로젝트 확인). 함수 셋과 기록 1행만 지운다. 06이 merge된 뒤라면 06을 먼저 되돌린다.

## 업데이트 기록

없음.

## 원장 반영(PR 본문 끝에 쓸 것)

행 이름 `NOTE-기록넣기 ② DB 읽기 함수` · 상태(적용 직전 정지) · 한 줄 요약 · 사용자 결정 사항 없음.
