# 설계: 사진 '사람' 묶기 — 화면을 만들기 전에 고칠 표 구조 (PHOTO-사람 ②-2)

- 요청: #3652 ③. 앞 설계 [photo-people.md](photo-people.md)(4-2절 표, 6절 순서)의 ②와 ③ 사이에 넣는 한 단계다.
- 상태: **설계만.** migration 파일 없음, 운영 DB는 읽지도 바꾸지도 않았다. 적용은 CC가 승인형 DB workflow로 한다(`AGENTS.md` 6·7절).
- 왜 지금: 이 표를 쓰는 화면·폰 앱 코드가 아직 없다(`app-audit/plan.md` '쓰는 곳 0'). 기록이 쌓이기 전에 고치는 편이 쉽다.
- 아래 '확인함'은 임시 PostgreSQL 17.6에서 `20261212040000_photo_people`의 표 정의 그대로, 합성 자료로 돌려 본 것이다.

## 0. 한눈에

| 하는 일 | 지금 | 고친 뒤 |
| --- | --- | --- |
| 사람을 삭제 | 그 사람 얼굴뿐 아니라, "이 사람 맞나요?"를 기다리던 얼굴과 "이 사람 아님"이라고 한 **남의 얼굴 기록까지 지워짐** | 그 사람 얼굴만 지워지고, 나머지는 '아직 자리 없는 얼굴'로 남아 다시 묶임 |
| "아니에요"를 두 번(두 사람에게) | 앞의 "아니에요"가 덮여 **첫 사람에게 다시 붙을 수 있음** | 사람마다 따로 기억 |
| 두 사람을 합치는 사이 폰이 새 얼굴을 올림 | 합친 쪽 사람 줄을 지울 때 **새 얼굴도 같이 지워짐** | 서버가 한 번에 처리하고, 폰은 거절을 받아 다시 올림 |
| 이름 없는 묶음을 지움 | 묶음에 남아 있던 얼굴도 지워짐 | 얼굴은 남음 |

지워진 얼굴은 저절로 돌아오지 않는다. 폰은 이미 본 사진을 다시 훑지 않기 때문이다(`photo-people.md` 3-3절, 모델 판이 바뀔 때만 처음부터).

## 1. 원인

`app_photo_faces`의 연결 셋이 모두 `on delete cascade`다.

| 연결 | 뜻 | 지울 때 딸려 지워져야 하나 |
| --- | --- | --- |
| `person_id` | 이 얼굴은 이 사람 | **예.** 사람을 삭제하면 그 얼굴 숫자값도 지운다(4-4절 결정) |
| `cand_person_id` | 이 사람인지 묻는 중(`pending`) / 이 사람 아님(`rejected`) | **아니요.** 그 사람의 얼굴이 아니다 |
| `cluster_id` | 이름 없는 묶음에 들어 있음 | **아니요.** 묶음 줄은 이름을 붙이거나 합칠 때 지운다 |

`cand_person_id` 한 칸이 '묻는 중'과 '아님'을 함께 맡아, '아님'을 한 사람만 기억한다. 12/12 결정 "고친 내용은 다음 자동 묶기에 반영(다시 붙지 않음)"을 지키지 못한다.

확인함(사람1을 삭제): 얼굴 7줄(사람1 2 · 사람2 1 · 묻는 중 2 · 아님 1 · 묶음 1) → 2줄. 지워져야 할 것은 2줄인데 5줄이 지워졌다.

## 2. 고칠 구조

### 2-1. 연결 둘은 '지우기' 대신 '비우기'

- `cand_person_id`: `on delete set null (cand_person_id)`
- `cluster_id`: `on delete set null (cluster_id)`
- `person_id`: 그대로 `on delete cascade`

칸 이름을 적은 `set null (칸)`이라야 한다. 겹 열쇠라서 그냥 `set null`이면 비울 수 없는 `workspace_id`까지 비우려다 실패한다.

상태 검사도 '비워진 뒤'를 받아야 한다.

| 상태 | 사람 | 묶음 | 묻는 사람 | 바뀐 점 |
| --- | --- | --- | --- | --- |
| `cluster` | 없음 | 있음 **또는 없음** | 없음 | 묶음이 지워진 얼굴 |
| `pending` | 없음 | 없음 | 있음 **또는 없음** | 물어보던 사람이 지워진 얼굴 |
| `auto`·`me` | 있음 | 없음 | 없음 | 그대로 |
| `ignored` | 없음 | 없음 | 없음, 숫자값 없음 | 그대로 |
| `rejected` | — | — | — | **없앰**(2-2절 표가 대신함) |

**자리 없는 얼굴** = `state <> 'ignored'`이고 세 칸이 모두 빈 줄. 폰은 다음 묶기 때 이 줄들을 새 얼굴처럼 다시 견준다(숫자값이 서버에 있어 사진을 다시 읽지 않는다). 화면은 이 줄을 보이지 않는다.

### 2-2. '이 사람 아님'은 새 표에

`app_photo_face_nots` — 얼굴 하나와 사람 하나의 짝. 얼굴이 지워지거나 사람이 지워지면 **짝만** 지워진다.

- '아니에요'·[이 사람 아님] = 짝 한 줄 더하기 + 얼굴은 자리 없는 얼굴로.
- 폰은 묶을 때 짝이 있는 사람을 후보에서 뺀다. 자동 추가와 "맞나요?" 둘 다.
- 이름·숫자값이 없는 표다. 권한은 얼굴 표와 같은 모양(주인만 읽기·지우기, 넣기는 주인 + `photo_people`, 고치기 없음, anon·PUBLIC·service_role 없음).

### 2-3. 합치기·되돌리기는 서버 함수로

화면이 '얼굴 옮기기 → 사람 줄 지우기'를 따로 부르면 그 사이에 폰이 올린 얼굴이 지워진다. 한 번에 처리하는 함수 둘을 둔다. 둘 다 `security invoker`라 새 권한이 생기지 않고, 본인 행 보호(RLS)가 그대로 걸린다.

| 함수 | 하는 일 |
| --- | --- |
| `app_photo_people_merge(p_from, p_to)` | 두 사람 줄을 잠금 → 얼굴·묻는 중·아님 짝을 옮김 → `p_from` 지움 → 되돌릴 번호들을 돌려줌 |
| `app_photo_people_unmerge(p_undo)` | 받은 번호로 `p_from`을 같은 번호·이름으로 되살리고 얼굴·짝을 돌려놓음 |

- 되돌릴 번호는 알림이 떠 있는 동안 화면 메모리에만 둔다(기기 저장 없음). 이름도 이 안에 있으므로 로그에 남기지 않는다.
- '사람1 아님' 짝은 '사람2 아님'이 된다. 다만 합친 뒤 사람2에 든 얼굴의 '사람2 아님' 짝은 지운다(같은 사람이라고 정했으므로).
- 합치는 동안 폰이 사람1에 넣으려던 얼굴은 연결 오류(23503)로 거절된다. **폰은 이 오류를 받으면 사람 목록을 다시 받아 한 번 더 올린다.** ④단계 시험에 넣는다.

확인함: 합치기 → 되돌리기 뒤 사람·얼굴·짝이 처음과 모두 같음. 합치는 중 끼어든 넣기는 거절되고 지워진 얼굴 0. 같은 사람끼리·없는 사람은 거절.

이름 붙이기(묶음 → 사람)와 [모두 맞아요]는 함수 없이도 얼굴이 지워지지 않는다(2-1절). 여러 번 부르다 끊기면 일부만 옮겨질 수 있으니, ③단계에서 한 번의 요청으로 끝나는지 보고 필요하면 같은 방식의 함수를 더한다.

## 3. '안 모으기'를 되돌리려면

지금 설계는 [안 모으기]를 누르면 숫자값을 바로 지운다. 그러면 되돌리기 알림을 눌러도 돌려놓을 숫자값이 없다.

**권장**: 묶음 표에 `hidden_at timestamptz null` 한 칸을 더한다.

1. [안 모으기] = `hidden_at`을 지금 시각으로. 서버에 바로 저장되고 화면에서 사라진다.
2. [되돌리기] = `hidden_at`을 비움.
3. 10분이 지난 묶음은 폰 앱의 다음 묶기 작업과 사람 화면을 열 때가 정리한다: 얼굴 줄은 `ignored`로 바꾸며 숫자값을 비우고, 묶음 줄은 지운다.

숫자값은 정리가 돌 때까지 남는다. 폰 작업이 꺼져 있고 화면도 안 열면 더 오래 남을 수 있다.

알아 둘 한계: 숫자값을 지우므로 **같은 사람이 새 사진에 찍히면 다시 이름 없는 묶음으로 나올 수 있다.** 앞 설계(3-4절)의 문장 "다시 묶음 대기에 안 뜨게 함"은 이미 찍힌 그 얼굴 줄에만 맞다. 새 사진까지 막으려면 그 얼굴의 숫자값을 남겨야 해서 '지우면 완전히 지운다'와 부딪힌다. 이 설계는 지우는 쪽을 따른다.

## 4. SQL 초안

임시 DB에서 돌려 본 것이다(3절의 `hidden_at` 두 줄은 돌려 보지 않음). 실제 migration은 짝 파일 5개, 사전·사후 확인, `schema_migrations` 기록과 함께 따로 만든다.

```sql
alter table public.app_photo_faces
  add constraint app_photo_faces_ws_id_key unique (workspace_id, id);
alter table public.app_photo_faces
  drop constraint app_photo_faces_cand_fkey,
  drop constraint app_photo_faces_cluster_fkey,
  drop constraint app_photo_faces_state_check;
alter table public.app_photo_faces
  add constraint app_photo_faces_cand_fkey foreign key (workspace_id, cand_person_id)
    references public.app_photo_people (workspace_id, id) on delete set null (cand_person_id),
  add constraint app_photo_faces_cluster_fkey foreign key (workspace_id, cluster_id)
    references public.app_photo_clusters (workspace_id, id) on delete set null (cluster_id),
  add constraint app_photo_faces_state_check check (
    (state = 'cluster' and person_id is null and cand_person_id is null)
    or (state = 'pending' and person_id is null and cluster_id is null)
    or (state in ('auto', 'me') and person_id is not null and cluster_id is null and cand_person_id is null)
    or (state = 'ignored' and person_id is null and cluster_id is null and cand_person_id is null and embedding is null));

-- 3절 [안 모으기]
alter table public.app_photo_clusters add column hidden_at timestamptz;
grant update (hidden_at) on table public.app_photo_clusters to authenticated;

create table public.app_photo_face_nots (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  face_id uuid not null, person_id uuid not null,
  created_at timestamptz not null default now(),
  constraint app_photo_face_nots_pkey primary key (face_id, person_id),
  constraint app_photo_face_nots_face_fkey foreign key (workspace_id, face_id) references public.app_photo_faces (workspace_id, id) on delete cascade,
  constraint app_photo_face_nots_person_fkey foreign key (workspace_id, person_id) references public.app_photo_people (workspace_id, id) on delete cascade);
create index app_photo_face_nots_person_idx on public.app_photo_face_nots (workspace_id, person_id);
alter table public.app_photo_face_nots enable row level security;
revoke all on table public.app_photo_face_nots from public, anon, authenticated, service_role;
grant select, delete on table public.app_photo_face_nots to authenticated;
grant insert (workspace_id, face_id, person_id) on table public.app_photo_face_nots to authenticated;
create policy photo_face_nots_owner_all on public.app_photo_face_nots for all to authenticated
  using (private.app_is_workspace_owner(workspace_id))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));

create function public.app_photo_people_merge(p_from uuid, p_to uuid) returns jsonb language plpgsql security invoker set search_path = '' as $f$
declare ws uuid; who text; undo jsonb;
begin
  if p_from is null or p_to is null or p_from = p_to then raise exception 'PHOTO_PEOPLE_MERGE_INPUT'; end if;
  perform 1 from public.app_photo_people where id in (p_from, p_to) order by id for update;
  select workspace_id, name into ws, who from public.app_photo_people where id = p_from;
  if ws is null or not exists (select 1 from public.app_photo_people where id = p_to and workspace_id = ws) then raise exception 'PHOTO_PEOPLE_MERGE_GONE'; end if;
  select jsonb_build_object('ws', ws, 'from', p_from, 'to', p_to, 'name', who,
    'faces', (select coalesce(jsonb_agg(id), '[]') from public.app_photo_faces where workspace_id = ws and person_id = p_from),
    'cands', (select coalesce(jsonb_agg(id), '[]') from public.app_photo_faces where workspace_id = ws and cand_person_id = p_from),
    'from_nots', (select coalesce(jsonb_agg(face_id), '[]') from public.app_photo_face_nots where workspace_id = ws and person_id = p_from),
    'to_nots', (select coalesce(jsonb_agg(face_id), '[]') from public.app_photo_face_nots where workspace_id = ws and person_id = p_to)) into undo;
  update public.app_photo_faces set person_id = p_to where workspace_id = ws and person_id = p_from;
  update public.app_photo_faces set cand_person_id = p_to where workspace_id = ws and cand_person_id = p_from;
  insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
    select ws, face_id, p_to from public.app_photo_face_nots where workspace_id = ws and person_id = p_from on conflict do nothing;
  delete from public.app_photo_face_nots n using public.app_photo_faces f where n.workspace_id = ws and n.person_id = p_to and f.id = n.face_id and f.person_id = p_to;
  delete from public.app_photo_people where id = p_from;
  return undo;
end $f$;
create function public.app_photo_people_unmerge(p_undo jsonb) returns void language plpgsql security invoker set search_path = '' as $f$
declare ws uuid := (p_undo->>'ws')::uuid; a uuid := (p_undo->>'from')::uuid; b uuid := (p_undo->>'to')::uuid;
begin
  perform 1 from public.app_photo_people where id = b and workspace_id = ws for update;
  if not found then raise exception 'PHOTO_PEOPLE_MERGE_GONE'; end if;
  insert into public.app_photo_people (id, workspace_id, name) values (a, ws, p_undo->>'name');
  update public.app_photo_faces set person_id = a where workspace_id = ws and person_id = b and id in (select v::uuid from jsonb_array_elements_text(p_undo->'faces') v);
  update public.app_photo_faces set cand_person_id = a where workspace_id = ws and cand_person_id = b and id in (select v::uuid from jsonb_array_elements_text(p_undo->'cands') v);
  delete from public.app_photo_face_nots where workspace_id = ws and person_id = b
    and face_id in (select v::uuid from jsonb_array_elements_text(p_undo->'from_nots') v) and face_id not in (select v::uuid from jsonb_array_elements_text(p_undo->'to_nots') v);
  insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
    select ws, f.id, k.p from (select v::uuid as id, a as p from jsonb_array_elements_text(p_undo->'from_nots') v union all select v::uuid, b from jsonb_array_elements_text(p_undo->'to_nots') v) k
    join public.app_photo_faces f on f.id = k.id and f.workspace_id = ws on conflict do nothing;
end $f$;
revoke all on function public.app_photo_people_merge(uuid, uuid), public.app_photo_people_unmerge(jsonb) from public, anon, service_role;
grant execute on function public.app_photo_people_merge(uuid, uuid), public.app_photo_people_unmerge(jsonb) to authenticated;
```

운영의 읽기 정책은 `20261220070100_rls_owner_once_rest`에서 `workspace_id = any (array(select private.app_my_owner_workspaces()))` 모양으로 바뀌었다. 새 표의 `using`도 그 모양으로 쓴다(초안은 옛 모양).

## 5. 적용 전 확인·순서

1. **사전 확인**: 세 표의 줄 수가 0인지(숫자만), 연결·검사 정의가 `20261212040000` 그대로인지. 0이 아니면 멈추고, `rejected` 줄을 짝 표로 옮기는 문장을 더한 뒤 다시 한다.
2. **사후 확인**: 연결 셋의 지우기 규칙, 상태 검사, 새 표 RLS·정책·권한, 두 함수가 `security invoker`·`search_path ''`·authenticated만인지.
3. **되돌리기**: 새 표·함수·칸을 지우고 옛 연결·검사로. 자리 없는 얼굴이 이미 있으면 옛 검사가 붙지 않으므로, 되돌리기는 쓰는 코드가 나가기 전까지만 간단하다.
4. 순서: **이 단계(②-2) → ③ 화면 → ④ 자동 추가 → ⑤ 이름 찾기 → ⑥ 지우기 점검.** 화면 모양은 12/23에 고른 견본을 따른다(갈래 `docs/side-room-prototypes`의 `photo-people-prototype.md`).

`tests/auth-handoff/photo-people-db.test.mjs`는 '사람·묶음을 지우면 그 얼굴 줄도'를 지키고 있다. 새 migration의 시험은 아래를 지킨다: 사람 삭제 뒤 남의 얼굴 0줄 손실 · 묶음 삭제 뒤 얼굴 손실 0 · 두 사람에게 '아님' 둘 다 남음 · 합치기와 되돌리기 왕복 · 합치는 중 끼어들기 · 남의 작업공간 거절 · `photo_people` 없으면 넣기 거절 · 작업공간 삭제 뒤 네 표 0줄.

## 6. 아직 확인하지 못한 것

- 운영 세 표의 실제 줄 수와 `photo_people` 허용 여부(이 방은 운영 DB를 보지 않는다).
- 초안 SQL이 승인형 workflow의 확장 규칙을 통과하는지. 특히 함수 본문 검사.
- 남의 작업공간·허용 없음 거절(임시 DB에서는 주인·허용 함수를 늘 '참'인 대역으로 두었다).
- 사람 한 명에 얼굴이 수천 개일 때 합치기 시간과 되돌리기 번호 크기.

## 7. 재발 방지 점검 (`regression-checklist.md`)

- RC7-01 저장: 되돌리기에 쓰는 번호 말고는 모두 서버에 바로 저장한다. 기기 저장 없음.
- 나머지 묶음(메뉴·끌기·뒤로가기·팝업·처음 그리기·글자 크기)은 화면이 바뀌지 않아 해당 없음. ③에서 본다.
