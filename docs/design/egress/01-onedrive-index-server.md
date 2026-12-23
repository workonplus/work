📱 폰 가능 (코드·SQL 파일·시험. DB 적용과 Edge 배포는 CC — 작업 세션은 하지 않는다)

# [나가는 데이터 01] 원드라이브 사진 색인: 서버가 필요한 줄만 읽기 (요청 #4954)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, **migration 번호**(#4990의 `20261223090000` 뒤).
> 설계: `egress-plan.md` 2.2절·4.2절. 기준 커밋 `77a157618`.

## 요청(일상어 요약)

사진 화면과 하루 기록이 사진 목록을 물을 때, 서버가 사진 색인을 통째로 읽고 대부분 버린다. 필요한 줄만 읽게 한다. 화면에 보이는 것은 달라지지 않는다.

## 시작

- 최신 `main`에서 새 가지. 영역: 사진(원드라이브 서버). 같은 영역의 다른 작업이 돌고 있으면 그 뒤.

## 원인 (코드로 확인)

`supabase/functions/onedrive-photos/handler.ts`

| 동작 | 줄 | 지금 | 필요한 것 |
| --- | --- | --- | --- |
| 모든 색인 읽기 | 322-323 | 폴더 줄 전부 | 보이는 폴더인지 |
| `photos` | 838-861 | 그 달 사진 줄(꺼진 폴더 것도) | 보이는 폴더의 그 달 사진 |
| `library` | 919-999 | 1,000줄씩(961-968, `DB_PAGE` 89줄), 14칸 | 한 쪽 `limit`장(기본 120) |
| `months` | 1002-1018 | 보이는 사진 전 줄(1008) | 달마다 숫자 |
| `folders-tree` | 872-899 | 모든 사진의 `parent_id`(876-877) | 폴더마다 숫자 |
| `days` | 1021-1043 | 그 달 줄 14칸 | 날별 장수·대표 1장에 쓰는 칸 |
| 연결 읽기 | 199-203 | `delta_link`·`next_link`(긴 주소)를 늘 읽음 | 색인을 실제로 받을 때만 |

## 고칠 것

### 1) DB 읽기 함수 (migration 하나, 함수만)

- 모두 `language sql`(또는 plpgsql), `stable`, `security invoker`, `set search_path = ''`.
- PUBLIC·anon·authenticated 실행권 회수, **service_role에만** 실행권(색인 표 권한과 같다 — `20261028010000_onedrive_photo_index.sql:79-80`).
- 모든 함수는 `p_workspace`로 그 작업공간 줄만 본다(service_role은 RLS를 건너뛰므로 조건을 빠뜨리지 않는다).
- `private` 스키마 권한을 넓히지 않는다. 도우미가 필요하면 `public`에 service_role 전용으로 두거나 각 함수 안에 같은 식을 쓴다.
- 새 표·새 색인 없음. 있는 색인을 쓴다: `(workspace_id, taken_day)`, `(workspace_id, parent_id)`, `(workspace_id, taken_at desc, item_id desc)`.

| 함수(이름은 제안) | 인자 | 돌려주는 것 |
| --- | --- | --- |
| 보이는 폴더 | 작업공간, 맨 위 폴더 id, 전체 보기 여부 | (폴더 id, 보임) |
| `app_onedrive_months` | 위 셋 + 종류 거르기(all·video·shot) + 사진만 여부 | (달 `YYYY-MM`, 장수) |
| `app_onedrive_month_rows` | 위 셋 + 달 + 사진만 여부 | 보이는 폴더의 그 달 줄(지금 고르는 칸) |
| `app_onedrive_recent` | 위 셋 + 종류 거르기 + 폴더(선택) + 앞 쪽 끝 `(시각, id)` + `limit` | 최신순 `limit + 1`줄(14칸) |
| `app_onedrive_folder_counts` | 작업공간 | (부모 폴더 id, 장수) |

**보이는 폴더 규칙** = `handler.ts:329-349` `folderTree`의 `reach`와 똑같이:
- 맨 위 폴더에서 `parent_id`로 이어진 폴더만. 맨 위 자신·부모 없는 줄·`role = 'trash'` 줄은 잇지 않는다.
- 깊이 64(`graph.ts:26` `MAX_FOLDER_DEPTH`)까지. 같은 폴더는 한 번만(돌고 도는 자료에서 멈춤).
- 전체 보기가 아니면: 맨 위는 늘 보임, 아래는 **위가 보이고** 자신이 꺼지지 않았을 때.
- 전체 보기면: 폴더마다 제 스위치만(맨 위 줄은 `enabled = true`일 때만 보임, 줄이 없으면 안 보임).
- `library`에 폴더를 주면: 그 폴더가 나무 안에 있기만 하면(꺼져 있어도) 그 폴더 바로 안 줄.

**최신순 쪽 규칙** = `handler.ts:943-998`과 같은 결과:
- 순서: 찍은 시각 내림차순, 같으면 id 내림차순. id 비교는 `collate "C"`.
- 앞 쪽 끝보다 뒤 = `(taken_at, item_id) < (끝 시각, 끝 id)`.
- `limit + 1`줄을 받아 한 줄이 더 있으면 다음 쪽이 있다. 같은 시각 묶음이 쪽 경계에 걸려도 빠지거나 겹치지 않아야 한다.
- 휴지통 줄(`trashed_at`)은 뺀다.

**주의**: PostgREST의 한 번 1,000줄 한도는 함수 답에도 걸린다. `month_rows`·`folder_counts`는 지금의 `readAll`(310-321)처럼 이어 읽는다(순서를 함수 안에서 정해 둔다).

### 2) 서버 함수 `onedrive-photos/handler.ts`

- `photos`·`months`·`days`·`library`(찍은 날 최근 먼저)·`folders-tree`의 장수 세기를 위 함수로 바꾼다. 이 동작들에서 `readFolders`를 부르지 않는다(`folders-tree`는 폴더 줄 자체를 보여 주므로 폴더는 읽고, 사진 `parent_id` 전 줄 읽기만 없앤다).
- **그대로 두는 것**: 다른 정렬(`sortedLibrary` 655-681 — 한글 이름 순서는 DB와 다르다), 별표 거르기(고른 id만 읽는 지금 길). 다만 다른 정렬은 '보이는 폴더' 답으로 걸러 꺼진 폴더 줄을 받지 않게 할 수 있으면 한다.
- **새 동작 `photo-months`**: 달별 **사진** 장수 `{months: {'2026-12': 31, …}, total, indexing}`. 종류 `photo`, 보이는 폴더, 휴지통 아님. 원드라이브(Microsoft)는 부르지 않는다. 02(화면)가 쓴다.
- **DB 함수가 없을 때**(적용 전·되돌린 뒤): 지금 길로 가되 `library`의 쪽 크기를 `limit`에 맞춘다(`Math.max(limit * 2, 240)`). 함수 없음 판정은 인스턴스 메모리에 5분 기억한다(부를 때마다 실패 요청을 보내지 않게).
- **연결 읽기**: 평소에는 `delta_link`·`next_link`를 고르지 않는다. `syncStep`(476-547)이 잠금을 잡은 뒤 두 칸을 다시 읽는다.
- 답 모양·오류 이름·인증 확인(2027-2068)은 바꾸지 않는다.

### 3) 문서

- `docs/migration-history.md` 한 줄, `docs/web2-env6b-edge-source.md`에 새 동작 `photo-months` 한 줄(인증 경계 그대로).
- 짝 파일 5개: `docs/<번호>_<이름>.precheck.sql`·`.snapshot.sql`·`.postcheck.sql`·`.rollback.sql`·`.summary.md`. 형식은 `docs/ops-db-workflow.md` 확장 규칙(같은 파일에서 회수 → 부여 순서, 마지막 문장은 migration 기록 넣기).

## 하지 않을 것

- 표·색인·정책·권한 변경, 색인 받기(`sync`·`applyDelta`) 규칙 변경, 화면(`app/`) 변경(02에서 함).
- 사진을 고르는 규칙을 '비슷하게' 바꾸기. 답은 지금과 **같아야** 한다.

## 겹치는 파일·PR

- `supabase/functions/onedrive-photos/handler.ts`·`graph.ts`: 열린 PR 없음.
- migration 번호: #4990(`20261223090000`) 뒤.

## 완료 기준(자동 시험)

1. **진짜 PostgreSQL 대조**(새 `tests/auth-handoff/onedrive-index-reads-db.test.mjs`, `tests/auth-handoff/package.json`에 등록): 지어낸 폴더 나무·사진 여러 판(꺼진 폴더, 휴지통 폴더, 전체 보기·폴더 하나 보기, 같은 시각 사진 여러 장, 달 경계 23:59·00:00 서울 시각, 깊은 나무)을 넣고
   - 달별 장수, 그 달 줄, 폴더별 장수가 지금 서버 함수 계산과 같다.
   - 최신순을 첫 쪽부터 끝까지 이어 받은 줄의 차례가 지금 길과 같고, 빠지거나 겹친 줄이 없다(쪽 크기 1·2·7·120).
   - 남의 작업공간 줄은 0줄. anon·authenticated는 실행 거절.
   - 적용 → 두 번째 적용 거절 → 되돌리기 → 다시 적용.
2. **서버 함수 시험**(`tests/security/onedrive-photos.test.mjs`, `tests/onedrive-fake-db.mjs`): 사진 3만·폴더 400의 가짜 색인에서 한 번 부를 때 **DB에서 받은 줄 수**
   - `library`(limit 120): 121줄 + 같은 시각 묶음 이하(고치기 전 1,000줄 이상 — 실패)
   - `months`: 달 수 이하(고치기 전 3만 줄 — 실패)
   - `photos`: 그 달 보이는 줄 수, 폴더 줄 0(고치기 전 폴더 400줄 — 실패)
   - DB 함수가 없는 가짜에서는 지금 길로 같은 답.
3. 기존 원드라이브 시험 전부 통과. `deno check`(CI).

## 배포·되돌리기 (CC)

1. DB: 시험 적용 → 적용 → 사후 확인. 옛 서버 함수는 새 DB에서도 그대로 돈다.
2. Edge `onedrive-photos`(`verify_jwt` 그대로). 배포 전 운영 소스 SHA를 적어 둔다.
3. 되돌리기: Edge를 앞 SHA로 → 그다음 rollback SQL(함수 지우기). Edge를 먼저 되돌리지 않고 함수를 지워도 서버 함수는 옛 길로 간다.

일상어 3줄(DB): 무엇이 바뀌나 — 사진 목록을 고르는 읽기 함수가 생긴다(표·자료는 그대로). 잘못되면 — 사진 목록 답이 틀릴 수 있어, 적용 전 대조 시험으로 막고 Edge를 앞 판으로 돌린다. 되돌리는 법 — 함수만 지운다.

## 보고에 넣을 것

- 동작별 DB 읽기 줄 수·바이트 전후 표(가짜 색인 기준).
- 대조 시험의 판 수와 결과.
- 범위 밖 발견사항(예: 다른 정렬의 전 줄 읽기).

## 크기

큼.
