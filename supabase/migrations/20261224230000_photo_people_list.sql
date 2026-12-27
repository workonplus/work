begin;
-- PHOTO-사람 ③-0(요청 #3652 ③): '사람' 화면이 처음에 그릴 목록을 한 번에 읽는 함수와 대표 얼굴 칸. 설계 docs/design/photo-people-screen.md 3절.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20261224210000_photo_people_keep_faces 뒤. 20261224220000과는 앞뒤 상관없음. 이 함수를 부르는 화면보다 먼저.
-- 무엇:
--  1) app_photo_people.cover_face_id: 사용자가 고른 대표 얼굴. 그 얼굴이 지워지면 비워진다. 비었거나 그 얼굴이 이제 다른 사람 것이면 함수가 알아서 고른다.
--  2) app_photo_people_list(): 사람마다 사진 장수·물어볼 장수·대표 얼굴, 이름 없는 묶음(사진 3장 이상, 숨긴 것 뺌)마다 장수·얼굴 넷. 얼굴 줄을 모두 내려받아 세지 않게 한다.
--     얼굴 숫자값(embedding)은 돌려주지 않는다. 장수는 얼굴이 아니라 사진으로 센다.
-- 권한: SECURITY INVOKER(표 정책 그대로 — 주인만)·STABLE·search_path ''·authenticated만 실행. 새 칸 고치기는 authenticated(정책이 주인 + photo_people로 막음).
-- 안 하는 것: 기존 칸·정책·함수·자료 변경.
-- 짝 파일: docs/20261224230000_photo_people_list.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224230000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261224210000' and name = 'photo_people_keep_faces') <> 1
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_photo_people_list')
     or exists (select 1 from pg_attribute where attrelid = 'public.app_photo_people'::regclass and attname = 'cover_face_id' and not attisdropped)
     or (select count(*) from pg_constraint where conrelid = 'public.app_photo_faces'::regclass and conname = 'app_photo_faces_ws_id_key' and contype = 'u') <> 1
     or (select count(*) from pg_attribute where attrelid = 'public.app_photo_clusters'::regclass and attname = 'hidden_at' and not attisdropped) <> 1
     or (select count(*) from pg_class where oid in (to_regclass('public.app_photo_people'), to_regclass('public.app_photo_clusters'), to_regclass('public.app_photo_faces'), to_regclass('public.app_photo_face_nots')) and relrowsecurity) <> 4 then
    raise exception 'PHOTO_PEOPLE_LIST_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_photo_people add column cover_face_id uuid;
alter table public.app_photo_people add constraint app_photo_people_cover_fkey
  foreign key (workspace_id, cover_face_id) references public.app_photo_faces (workspace_id, id) on delete set null (cover_face_id);
create index app_photo_people_cover_idx on public.app_photo_people (workspace_id, cover_face_id) where cover_face_id is not null;
grant update (cover_face_id) on table public.app_photo_people to authenticated;

-- 답: {people:[{id,name,photos,asks,cover}], groups:[{id,photos,faces}], more} · 얼굴 = {id,s,k,b}(출처·사진 열쇠·상자 네 숫자).
create function public.app_photo_people_list() returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as materialized (
    select f.id, f.person_id, f.source, f.item_key, f.box, f.state, coalesce(f.quality, 0) as quality
      from public.app_photo_faces f where f.state in ('auto', 'me') and f.person_id is not null
  ), counts as (
    select m.person_id, count(distinct (m.source, m.item_key)) as photos from mine m group by m.person_id
  ), covers as (
    select distinct on (m.person_id) m.person_id, jsonb_build_object('id', m.id, 's', m.source, 'k', m.item_key, 'b', to_jsonb(m.box)) as face
      from mine m join public.app_photo_people p on p.id = m.person_id
     order by m.person_id, (m.id is not distinct from p.cover_face_id) desc, (m.state = 'me') desc, m.quality desc, m.id
  ), asks as (
    select f.cand_person_id as person_id, count(*) as n from public.app_photo_faces f
     where f.state = 'pending' and f.cand_person_id is not null
       and not exists (select 1 from public.app_photo_face_nots x where x.face_id = f.id and x.person_id = f.cand_person_id)
     group by f.cand_person_id
  ), grouped as materialized (
    select f.id, f.cluster_id, f.source, f.item_key, f.box, coalesce(f.quality, 0) as quality
      from public.app_photo_faces f join public.app_photo_clusters c on c.id = f.cluster_id and c.hidden_at is null
     where f.state = 'cluster'
  ), sizes as (
    select g.cluster_id, count(distinct (g.source, g.item_key)) as photos from grouped g group by g.cluster_id having count(distinct (g.source, g.item_key)) >= 3
  ), shown as (
    select s.* from sizes s order by s.photos desc, s.cluster_id limit 100
  ), picks as (
    select r.cluster_id, jsonb_agg(jsonb_build_object('id', r.id, 's', r.source, 'k', r.item_key, 'b', to_jsonb(r.box)) order by r.quality desc, r.id) as faces
      from (select g.*, row_number() over (partition by g.cluster_id order by g.quality desc, g.id) as n from grouped g where g.cluster_id in (select cluster_id from shown)) r
     where r.n <= 4 group by r.cluster_id
  )
  select jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photos', coalesce(c.photos, 0), 'asks', coalesce(a.n, 0), 'cover', v.face)
                 order by coalesce(c.photos, 0) desc, p.name, p.id), '[]'::jsonb)
                 from public.app_photo_people p left join counts c on c.person_id = p.id left join asks a on a.person_id = p.id left join covers v on v.person_id = p.id),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', s.cluster_id, 'photos', s.photos, 'faces', k.faces) order by s.photos desc, s.cluster_id), '[]'::jsonb)
                 from shown s join picks k on k.cluster_id = s.cluster_id),
    'more', greatest((select count(*) from sizes) - 100, 0))
$$;
revoke all on function public.app_photo_people_list() from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_list() to authenticated;

do $$
begin
  if (select count(*) from pg_proc p where p.oid = 'public.app_photo_people_list()'::regprocedure and not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']
        and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 1
     or (select count(*) from pg_constraint where conrelid = 'public.app_photo_people'::regclass and conname = 'app_photo_people_cover_fkey' and confdeltype = 'n' and cardinality(confdelsetcols) = 1) <> 1
     or not has_column_privilege('authenticated', 'public.app_photo_people', 'cover_face_id', 'update')
     or has_column_privilege('authenticated', 'public.app_photo_people', 'workspace_id', 'update')
     or has_any_column_privilege('anon', 'public.app_photo_people', 'select,insert,update') or has_any_column_privilege('service_role', 'public.app_photo_people', 'select,insert,update') then
    raise exception 'PHOTO_PEOPLE_LIST_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261224230000', 'photo_people_list', array['PHOTO-people 3-0: app_photo_people.cover_face_id (on delete set null); app_photo_people_list() security invoker stable, authenticated only — people with photo counts, asks and cover face, unnamed groups of 3+ photos with four faces; no vectors returned']);
commit;
