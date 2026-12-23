begin;
-- PHOTO-사람 ②-2(요청 #3652 ③ 앞 단계): 사람을 삭제해도 남의 얼굴 기록이 지워지지 않게 표 구조를 고친다. 설계 docs/design/photo-people-db-fix.md.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 이 표를 쓰는 화면·폰 앱 코드가 아직 없다 → 언제 적용해도 된다. ③ 화면보다 먼저.
--
-- 무엇:
--  1) app_photo_faces의 연결 둘(묻는 사람 cand_person_id·이름 없는 묶음 cluster_id)이 가리키는 줄을 지우면 얼굴 줄을 지우는 대신 그 칸만 비운다.
--     person_id(이 얼굴은 이 사람)는 그대로 — 사람을 삭제하면 그 사람의 얼굴 숫자값은 지운다.
--     자리 없는 얼굴 = state가 ignored가 아니고 세 칸이 모두 빈 줄. 폰이 다음 묶기 때 다시 견준다.
--  2) '이 사람 아님'은 새 표 app_photo_face_nots(얼굴 하나·사람 하나의 짝)에 둔다. 상태 rejected는 없앤다. 있던 rejected 줄은 짝으로 옮기고 자리 없는 얼굴로 둔다.
--     옮기기: 0줄이어도 통과, 옮긴 짝 수·바뀐 얼굴 수가 옮기기 전 rejected 수와 다르면 전체 취소.
--  3) app_photo_clusters.hidden_at: [안 모으기]를 누른 때(되돌리기 알림 동안 숫자값을 남겨 두려고).
--  4) 합치기·합치기 되돌리기 함수 둘. 두 사람 줄을 잠그고 한 번에 옮겨, 그 사이 폰이 올린 얼굴이 사람 줄과 함께 지워지지 않는다(폰은 23503을 받고 다시 올린다).
-- 권한(보안 규칙 3절): 새 표는 RLS 켬·정책 하나(authenticated) — 읽기·지우기 = 주인, 넣기 = 주인 + photo_people. 고치기 없음. anon·PUBLIC·service_role 권한 없음.
--   함수는 SECURITY INVOKER(표 권한·정책이 그대로 걸림)·search_path ''·authenticated만 실행. 기존 표의 정책·권한은 그대로(clusters.hidden_at 고치기 하나만 더함).
--   공유(app_collab_*)·운영자 화면·AI 연결(mcp-read)·기록 백업(record-backup)·원장 자동 기록은 이 표들을 읽지 않는다(시험 photo-people-keep-faces-db가 지킴).
-- 안 하는 것: 허용 행(photo_people) 넣기, 이름·숫자값 변경, 다른 표·정책·함수 변경, rtw_* 객체.
-- 짝 파일: docs/20261224210000_photo_people_keep_faces.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_photo_people, public.app_photo_clusters, public.app_photo_faces in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224210000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261212040000' and name = 'photo_people') <> 1
     or to_regclass('public.app_photo_face_nots') is not null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_photo_people_merge', 'app_photo_people_unmerge'))
     or exists (select 1 from pg_attribute where attrelid = 'public.app_photo_clusters'::regclass and attname = 'hidden_at' and not attisdropped)
     or exists (select 1 from pg_class where oid in ('public.app_photo_people'::regclass, 'public.app_photo_clusters'::regclass, 'public.app_photo_faces'::regclass) and not relrowsecurity)
     or (select count(*) from pg_constraint where conrelid = 'public.app_photo_faces'::regclass and contype = 'f' and confdeltype = 'c'
         and conname in ('app_photo_faces_person_fkey', 'app_photo_faces_cand_fkey', 'app_photo_faces_cluster_fkey')) <> 3
     or (select count(*) from pg_constraint where conrelid = 'public.app_photo_faces'::regclass and contype = 'c' and convalidated
         and conname = 'app_photo_faces_state_check' and pg_get_constraintdef(oid) ~ '''rejected''') <> 1 then
    raise exception 'PHOTO_PEOPLE_KEEP_FACES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_photo_faces add constraint app_photo_faces_ws_id_key unique (workspace_id, id);

create table public.app_photo_face_nots (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  face_id uuid not null,
  person_id uuid not null,
  created_at timestamptz not null default now(),
  constraint app_photo_face_nots_pkey primary key (face_id, person_id),
  constraint app_photo_face_nots_face_fkey foreign key (workspace_id, face_id) references public.app_photo_faces (workspace_id, id) on delete cascade,
  constraint app_photo_face_nots_person_fkey foreign key (workspace_id, person_id) references public.app_photo_people (workspace_id, id) on delete cascade
);
create index app_photo_face_nots_person_idx on public.app_photo_face_nots (workspace_id, person_id);
create index app_photo_face_nots_face_idx on public.app_photo_face_nots (workspace_id, face_id);
alter table public.app_photo_face_nots enable row level security;
revoke all on table public.app_photo_face_nots from public, anon, authenticated, service_role;
grant select, delete on table public.app_photo_face_nots to authenticated;
grant insert (workspace_id, face_id, person_id) on table public.app_photo_face_nots to authenticated;
create policy photo_face_nots_owner_all on public.app_photo_face_nots for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));

-- 있던 rejected 줄 옮기기: 짝을 먼저 만들고(수가 같은지 확인) → 얼굴은 자리 없는 얼굴로.
insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
  select workspace_id, id, cand_person_id from public.app_photo_faces where state = 'rejected';

do $$
begin
  if (select count(*) from public.app_photo_face_nots) <> (select count(*) from public.app_photo_faces where state = 'rejected')
     or exists (select 1 from public.app_photo_faces f where f.state = 'rejected'
                and not exists (select 1 from public.app_photo_face_nots n where n.face_id = f.id and n.person_id = f.cand_person_id and n.workspace_id = f.workspace_id)) then
    raise exception 'PHOTO_PEOPLE_KEEP_FACES_MOVE_COUNT_DIFFERS; stop';
  end if;
end
$$;

alter table public.app_photo_faces drop constraint app_photo_faces_state_check;
update public.app_photo_faces set state = 'pending', cand_person_id = null where state = 'rejected';

-- 옛 검사는 pending에 묻는 사람을 꼭 두게 했으므로, 지금 묻는 사람이 빈 pending은 방금 옮긴 줄뿐이다.
do $$
begin
  if exists (select 1 from public.app_photo_faces where state = 'rejected')
     or (select count(*) from public.app_photo_faces where state = 'pending' and cand_person_id is null) <> (select count(*) from public.app_photo_face_nots)
     or exists (select 1 from public.app_photo_face_nots n where not exists
                (select 1 from public.app_photo_faces f where f.id = n.face_id and f.workspace_id = n.workspace_id and f.state = 'pending' and f.cand_person_id is null)) then
    raise exception 'PHOTO_PEOPLE_KEEP_FACES_MOVE_COUNT_DIFFERS; stop';
  end if;
end
$$;

alter table public.app_photo_faces drop constraint app_photo_faces_cand_fkey, drop constraint app_photo_faces_cluster_fkey;
alter table public.app_photo_faces
  add constraint app_photo_faces_cand_fkey foreign key (workspace_id, cand_person_id) references public.app_photo_people (workspace_id, id) on delete set null (cand_person_id),
  add constraint app_photo_faces_cluster_fkey foreign key (workspace_id, cluster_id) references public.app_photo_clusters (workspace_id, id) on delete set null (cluster_id),
  add constraint app_photo_faces_state_check check (
    (state = 'cluster' and person_id is null and cand_person_id is null)
    or (state = 'pending' and person_id is null and cluster_id is null)
    or (state in ('auto', 'me') and person_id is not null and cluster_id is null and cand_person_id is null)
    or (state = 'ignored' and person_id is null and cluster_id is null and cand_person_id is null and embedding is null));

alter table public.app_photo_clusters add column hidden_at timestamptz;
grant update (hidden_at) on table public.app_photo_clusters to authenticated;

-- 합치기: p_from의 얼굴·묻는 중·'아님' 짝을 p_to로 옮기고 p_from을 지운다. 남는 이름은 p_to의 이름(화면이 남길 쪽을 p_to로 부른다).
-- 답 = 되돌릴 번호들(이름 포함 — 화면 메모리에만, 로그에 남기지 않는다).
create function public.app_photo_people_merge(p_from uuid, p_to uuid) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_name text;
  v_undo jsonb;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception using errcode = '22023', message = 'PHOTO_PEOPLE_MERGE_BAD_REQUEST';
  end if;
  perform 1 from public.app_photo_people where id in (p_from, p_to) order by id for update;
  select workspace_id, name into v_ws, v_name from public.app_photo_people where id = p_from;
  if v_ws is null or not exists (select 1 from public.app_photo_people where id = p_to and workspace_id = v_ws) then
    raise exception using errcode = 'P0002', message = 'PHOTO_PEOPLE_MERGE_GONE';
  end if;
  select jsonb_build_object('ws', v_ws, 'from', p_from, 'to', p_to, 'name', v_name,
      'faces', (select coalesce(jsonb_agg(f.id), '[]'::jsonb) from public.app_photo_faces f where f.workspace_id = v_ws and f.person_id = p_from),
      'cands', (select coalesce(jsonb_agg(f.id), '[]'::jsonb) from public.app_photo_faces f where f.workspace_id = v_ws and f.cand_person_id = p_from),
      'from_nots', (select coalesce(jsonb_agg(n.face_id), '[]'::jsonb) from public.app_photo_face_nots n where n.workspace_id = v_ws and n.person_id = p_from),
      'to_nots', (select coalesce(jsonb_agg(n.face_id), '[]'::jsonb) from public.app_photo_face_nots n where n.workspace_id = v_ws and n.person_id = p_to))
    into v_undo;
  update public.app_photo_faces set person_id = p_to where workspace_id = v_ws and person_id = p_from;
  update public.app_photo_faces set cand_person_id = p_to where workspace_id = v_ws and cand_person_id = p_from;
  insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
    select v_ws, n.face_id, p_to from public.app_photo_face_nots n where n.workspace_id = v_ws and n.person_id = p_from
    on conflict do nothing;
  -- 같은 사람이라고 정했으니, 이제 p_to에 든 얼굴의 'p_to 아님' 짝은 맞지 않는다.
  delete from public.app_photo_face_nots n using public.app_photo_faces f
   where n.workspace_id = v_ws and n.person_id = p_to and f.workspace_id = v_ws and f.id = n.face_id and f.person_id = p_to;
  delete from public.app_photo_people where id = p_from and workspace_id = v_ws;
  if not found then
    raise exception using errcode = 'P0002', message = 'PHOTO_PEOPLE_MERGE_GONE';
  end if;
  return v_undo;
end
$$;
revoke all on function public.app_photo_people_merge(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_merge(uuid, uuid) to authenticated;

-- 합치기 되돌리기: 합친 뒤 사용자가 다시 고친 얼굴(이제 p_to의 것이 아님)·지워진 얼굴은 건드리지 않는다.
-- p_undo는 화면이 들고 있던 값이라 믿지 않는다: 줄은 표 정책(주인만)과 작업공간 열쇠로만 바뀐다.
create function public.app_photo_people_unmerge(p_undo jsonb) returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ws uuid := (p_undo ->> 'ws')::uuid;
  v_from uuid := (p_undo ->> 'from')::uuid;
  v_to uuid := (p_undo ->> 'to')::uuid;
  v_faces uuid[];
  v_cands uuid[];
  v_from_nots uuid[];
  v_to_nots uuid[];
begin
  if v_ws is null or v_from is null or v_to is null or v_from = v_to
     or jsonb_typeof(p_undo -> 'faces') is distinct from 'array' or jsonb_typeof(p_undo -> 'cands') is distinct from 'array'
     or jsonb_typeof(p_undo -> 'from_nots') is distinct from 'array' or jsonb_typeof(p_undo -> 'to_nots') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'PHOTO_PEOPLE_MERGE_BAD_REQUEST';
  end if;
  -- 번호 묶음은 배열로 바꿔 견준다(in (select …)로 쓰면 얼굴 5,000개를 되돌리는 데 15초가 걸렸다).
  v_faces := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'faces') x);
  v_cands := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'cands') x);
  v_from_nots := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'from_nots') x);
  v_to_nots := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'to_nots') x);
  perform 1 from public.app_photo_people where id = v_to and workspace_id = v_ws for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'PHOTO_PEOPLE_MERGE_GONE';
  end if;
  insert into public.app_photo_people (id, workspace_id, name) values (v_from, v_ws, p_undo ->> 'name');
  update public.app_photo_faces set person_id = v_from where workspace_id = v_ws and person_id = v_to
    and id = any (v_faces);
  update public.app_photo_faces set cand_person_id = v_from where workspace_id = v_ws and cand_person_id = v_to
    and id = any (v_cands);
  delete from public.app_photo_face_nots where workspace_id = v_ws and person_id = v_to
    and face_id = any (v_from_nots) and not (face_id = any (v_to_nots));
  -- 지금 그 사람에 들어 있는 얼굴에는 '그 사람 아님'을 되살리지 않는다.
  insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
    select v_ws, f.id, k.person from (
        select x as face, v_from as person from unnest(v_from_nots) x
        union all select x, v_to from unnest(v_to_nots) x) k
      join public.app_photo_faces f on f.id = k.face and f.workspace_id = v_ws and f.person_id is distinct from k.person
    on conflict do nothing;
end
$$;
revoke all on function public.app_photo_people_unmerge(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_unmerge(jsonb) to authenticated;

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_photo_face_nots'::regclass)
     or (select count(*) from pg_policy where polrelid = 'public.app_photo_face_nots'::regclass) <> 1
     or has_table_privilege('anon', 'public.app_photo_face_nots', 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('anon', 'public.app_photo_face_nots', 'select,insert,update,references')
     or has_table_privilege('service_role', 'public.app_photo_face_nots', 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('service_role', 'public.app_photo_face_nots', 'select,insert,update,references')
     or has_any_column_privilege('authenticated', 'public.app_photo_face_nots', 'update')
     or has_column_privilege('authenticated', 'public.app_photo_face_nots', 'created_at', 'insert')
     or has_column_privilege('authenticated', 'public.app_photo_clusters', 'workspace_id', 'update')
     or not has_column_privilege('authenticated', 'public.app_photo_clusters', 'hidden_at', 'update')
     or (select count(*) from pg_constraint where conrelid = 'public.app_photo_faces'::regclass and contype = 'f' and confdeltype = 'n'
         and conname in ('app_photo_faces_cand_fkey', 'app_photo_faces_cluster_fkey') and cardinality(confdelsetcols) = 1) <> 2
     or (select confdeltype from pg_constraint where conrelid = 'public.app_photo_faces'::regclass and conname = 'app_photo_faces_person_fkey') <> 'c'
     or (select count(*) from pg_proc where oid in ('public.app_photo_people_merge(uuid,uuid)'::regprocedure, 'public.app_photo_people_unmerge(jsonb)'::regprocedure)
         and not prosecdef and proconfig = array['search_path=""']) <> 2
     or has_function_privilege('anon', 'public.app_photo_people_merge(uuid,uuid)', 'execute') or has_function_privilege('service_role', 'public.app_photo_people_merge(uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.app_photo_people_unmerge(jsonb)', 'execute') or has_function_privilege('service_role', 'public.app_photo_people_unmerge(jsonb)', 'execute') then
    raise exception 'PHOTO_PEOPLE_KEEP_FACES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261224210000', 'photo_people_keep_faces', array['PHOTO-people 2-2: faces keep their row when the asked person or unnamed group is deleted (on delete set null); app_photo_face_nots (face, person) replaces state rejected (rows moved, counts checked); app_photo_clusters.hidden_at; app_photo_people_merge/unmerge security invoker, authenticated only']);
commit;
