begin;
-- 20261224220000_photo_people_merge_clash의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수를 앞 판으로 다시 만든다). 새 쿼리 창(+)에서 실행한다.
-- 함수 둘을 20261224210000_photo_people_keep_faces의 본문 그대로 돌리고 기록 1행을 지운다. 표·자료는 바뀌지 않는다.
-- 20261224210000까지 되돌리려면 이 파일을 먼저 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261224220000' and name = 'photo_people_merge_clash') <> 1 then
    raise exception 'PHOTO_PEOPLE_MERGE_CLASH_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

create or replace function public.app_photo_people_merge(p_from uuid, p_to uuid) returns jsonb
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

create or replace function public.app_photo_people_unmerge(p_undo jsonb) returns void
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

delete from supabase_migrations.schema_migrations where version = '20261224220000' and name = 'photo_people_merge_clash';
commit;
