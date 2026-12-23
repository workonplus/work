📱 폰 가능 (문서만 — 이 장은 CC가 직접 하는 줄 세우기와 문서 PR이다)

# [기록 넣기 00] 줄 순서 한 장 + 문서 PR (요청 #4980 · #4977)

> 설계: `/home/claude/plans/embed-design.md`(저장소에 넣을 이름 `docs/design/note-record-embed.md`). 기준 `main` `236f4781c`.
> 지시서 01~08은 이 폴더, SQL 초안과 DB 시험은 `/home/claude/plans/embed-sql/`. 결정 기록 초안은 `decision-record-draft.md`.

## 줄 순서

```
문서:      00 (이 장)
편집기 줄:  01 알아보고 지키기 ──────────────► 06 보기 ─► 07 넣기 ─► 08 저절로 잇기
DB 줄:      02 읽기 함수   03 지킴이   04 잇기 보강       (서로 겹치는 코드 없음, 나란히 가능)
잇기 화면:  #4974 ─► #4978 ─► 05 잇기 화면 보강
```

| 지시서 | 지금 시작할 수 있나 | 시작 조건 | merge 뒤 CC가 할 일 |
| --- | --- | --- | --- |
| 01 알아보고 지키기 | **예** | 없음(#4974·#4978과 겹치는 파일 없음). `app/basket-data.js`를 고치는 다른 작업(#4954 줄)과는 앞뒤로 | Edge `share-page-read` 배포 |
| 02 DB 읽기 함수 | **예**(파일은) | 적용은 `record_ties`(20261222233000)가 운영에 있을 때 | 시험 적용 → 적용 → 사후 확인 |
| 03 DB 지킴이 | **예** | 없음 | 시험 적용 → 적용 → 사후 확인 |
| 04 DB 잇기 보강 | **예**(파일은) | 적용은 `record_ties` 적용 뒤, #4974가 merge돼 연결 줄 화면이 안정된 뒤 | 시험 적용 → 적용 → 사후 확인 |
| 05 잇기 화면 보강 | 아니오 | #4978 merge, 04 적용 | 없음 |
| 06 넣은 기록 보기 | 아니오 | 01 merge, 02 적용, 05 merge | 없음 |
| 07 기록 넣기 | 아니오 | 06 merge, **03 적용**(반드시), 01이 배포된 지 하루쯤(권장) | 없음 |
| 08 저절로 잇기 | 아니오 | 07 merge, 04 적용 | 없음 |

- 07과 08 사이에 넣은 것은 연결 줄에 저절로 올라가지 않는다. 07·08을 줄에 붙여 넣는다.
- 08 다음(지시서 아직 없음): 사진·파일을 넣어 저장한 조직 기록도 넣기(다섯째 종류 `record_link`, 설계 2-7·11절 6번). 02를 merge하기 전에 정해지면 02에 함께 넣을 수 있다.
- 한 가지만 꼭 지킬 것: **03(지킴이)이 운영에 적용되기 전에는 07(넣는 단추)을 merge하지 않는다.**

## 같은 파일을 고치는 작업(앞뒤로 줄 세울 것)

| 파일 | 고치는 지시서 | 다른 줄 |
| --- | --- | --- |
| `app/ed-editor.js` | 01 → 06 → 07 | 편집기를 고치는 다른 작업 |
| `app/ed-schema.mjs`·`supabase/functions/_shared/ed-schema.mjs` | 01 | 두 파일은 늘 같이 |
| `app/basket-data.js` | 01(저장 함수 세 곳에 표시 한 줄) | #4954 줄의 노트 목록 읽기 작업들 |
| `app/basket-notes.js` | 06 → 07 → 08 | #4974 → #4978, 그 밖 노트 영역 작업 |
| `app/link-kinds.mjs`·`link-model.mjs`·`link-store.js`·`link-line.js`·`link-open.js` | 05 | #4978 |
| `app/note-body.js`·`app/ed-doc.css` | 06 | — |
| `app/ed-note-link.js`·`ed-toolbar-model.mjs`·`ed-blocks.js`·`ed-block-menu-model.mjs` | 07 | — |
| `tests/auth-handoff/package.json`(시험 이름 한 줄)·`docs/migration-history.md` | 02·03·04 | 다른 DB PR 모두 — 뒤에 merge하는 PR이 main을 merge해 맞춘다 |
| `.github/workflows/app-smoke-check.yml`(새 단위 시험 등록) | 01·05·06·07·08 | #4974와 시험을 더하는 모든 PR — 뒤에 merge하는 PR이 main을 merge해 맞춘다 |
| `tests/security/org-record-trash-readers.test.mjs`·`org-names-cross-workspace.test.mjs`(읽는 함수 목록) | 02 | 조직 기록을 읽는 DB 함수를 새로 만드는 PR |

## 문서 PR (CC, 시험 대상 아님)

작업 세션을 띄우기 전에 한 번에 넣는다.

1. `docs/design/note-record-embed.md` ← `/home/claude/plans/embed-design.md`.
2. `docs/design/approved/note-record-embed.md` ← `decision-record-draft.md`.
3. `docs/design/approved/note-record-embed.html` ← 견본 `/home/claude/embed-demo/index.html`(가짜 자료만 들었는지, 낱말 검사를 지나는지 본다).
4. `docs/design/ui-words.md`에 설계 5-6절의 말을 한 줄로 등록(꼬리표 낱말은 사용자 답을 받은 뒤 확정 — 설계 11절 1번).
5. `docs/design/standard-interactions.md`에 '넣은 기록' 묶음(설계 5-6절).
6. `docs/roadmap.md`에 행 추가(작업 PR은 원장을 고치지 않는다). 현황판 대기 줄 갱신.

## DB 적용 전에 CC가 확인할 것 (운영 읽기 — 작업 세션은 하지 않는다)

- `supabase_migrations.schema_migrations`에 `20261222233000 record_ties`가 있는가. 없으면 02·04의 사전 확인이 멈춘다(`docs/migration-history.md`에는 아직 '미적용'으로 적혀 있다).
- 04: 사전 확인 항목 `six functions unchanged since record_ties`가 '예'인가. '아니오'면 운영의 잇기 함수 본문이 저장소 원문과 다르다는 뜻이다 — 적용하지 말고 지금 운영 본문을 기준으로 초안을 다시 맞춘다.
- 02: 사전 확인 항목 `authenticated may use schema private`가 '예'인가.
- 세 개 모두 순서는 `docs/ops-db-workflow.md` '승인 한 번 흐름' 그대로: merge → dry-run → apply → postcheck. 하나라도 어긋나면 멈춘다(자동 되돌리기 없음).

## 버전 번호 바꾸기 (02·03·04 공통)

초안의 `20261224090000`·`20261224100000`·`20261224110000`은 임시다. PR을 올릴 때 그때의 최신 번호로 바꾸고 아래를 함께 바꾼다.

- migration 파일 이름, 파일 안의 `schema_migrations` 확인·insert 버전 문자열
- 짝 파일 5개의 이름과 안의 버전 문자열(precheck·postcheck·snapshot·rollback)
- 시험 파일의 `version` 상수, rollback 안내 주석
- 04의 함수 본문 md5 여섯 개는 **앞 단계 것**이라 바꾸지 않는다

## 되돌리기 한 줄씩

- 화면 PR(01·05·06·07·08): revert. 07을 되돌려도 이미 넣은 칸은 01·06이 남아 있어 보이고 지켜진다. 01·06까지 되돌리려면 먼저 넣은 칸이 든 노트 수를 숫자로 확인한다(0이 아니면 되돌리지 않는다).
- DB(02·03·04): 짝 rollback을 SQL Editor 새 쿼리 창에서. 04는 새 종류로 이은 줄이 있으면 멈춘다(지울지는 사용자가 정한다).
- Edge `share-page-read`: 배포 전에 적어 둔 이전 운영 소스 SHA를 `ref`로 같은 절차.
