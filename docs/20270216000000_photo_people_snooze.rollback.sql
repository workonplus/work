begin;
-- 20270216000000_photo_people_snooze의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 20270215000000을 되돌리려면 이것을 먼저 한다.
-- 하는 일: 목록·정리 함수를 앞 원문으로, 새 함수·칸 셋·기록 1행을 지운다. 묶음·얼굴 줄은 지우지 않는다.
-- 사라지는 것: 미뤄 둔 표시. 미뤄 둔 이름 없는 사람이 모두 바로 다시 보인다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270216000000' and name = 'photo_people_snooze') <> 1 then
    raise exception 'PHOTO_PEOPLE_SNOOZE_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

create or replace function public.app_photo_people_list() returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as materialized (
    select f.id, f.person_id, f.source, f.item_key, f.box, f.state, coalesce(f.quality, 0) as quality
      from public.app_photo_faces f where f.state in ('auto', 'me') and f.person_id is not null and f.gone_at is null
  ), counts as (
    select m.person_id, count(distinct (m.source, m.item_key)) as photos from mine m group by m.person_id
  ), covers as (
    select distinct on (m.person_id) m.person_id, jsonb_build_object('id', m.id, 's', m.source, 'k', m.item_key, 'b', to_jsonb(m.box)) as face
      from mine m join public.app_photo_people p on p.id = m.person_id
     order by m.person_id, (m.id is not distinct from p.cover_face_id) desc, (m.state = 'me') desc, m.quality desc, m.id
  ), asks as (
    select f.cand_person_id as person_id, count(*) as n from public.app_photo_faces f
     where f.state = 'pending' and f.cand_person_id is not null and f.gone_at is null
       and not exists (select 1 from public.app_photo_face_nots x where x.face_id = f.id and x.person_id = f.cand_person_id)
     group by f.cand_person_id
  ), grouped as materialized (
    select f.id, f.cluster_id, f.source, f.item_key, f.box, coalesce(f.quality, 0) as quality
      from public.app_photo_faces f join public.app_photo_clusters c on c.id = f.cluster_id and c.hidden_at is null
     where f.state = 'cluster' and f.gone_at is null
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
    'more', greatest((select count(*) from sizes) - 100, 0), 'marks', true)
$$;
revoke all on function public.app_photo_people_list() from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_list() to authenticated;

create or replace function public.app_photo_people_trim(p_scan jsonb) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  c_rows constant integer := 20000;  -- 얼굴 줄 상한(작업공간마다)
  c_slack constant integer := 1000;  -- 넘으면 이만큼 더 비워, 실행마다 조금씩 지우지 않게
  c_temp constant integer := 1000;   -- 정해진 얼굴만으로 꽉 차도 남겨 둘 임시 줄
  v_ws uuid;
  v_emptied integer := 0;
  v_n integer := 0;
  v_rows integer;
  v_temp integer;
  v_gone integer := 0;
  v_nots uuid[];
  v_hidden uuid[];
  v_ids uuid[];
begin
  select wm.workspace_id into v_ws from public.app_workspace_members wm where wm.user_id = auth.uid() and wm.role = 'owner' order by wm.workspace_id limit 1;
  if v_ws is null then
    raise exception 'PHOTO_PEOPLE_TRIM_NO_WORKSPACE' using errcode = 'P0002';
  end if;

  -- 1. 사람마다 기준 얼굴 30개만(내가 정한 것 먼저, 해마다 고르게, 잘 나온 것부터). 옛 모양은 건드리지 않는다.
  with ranked as (
    select b.id, b.small, row_number() over (partition by b.person_id order by b.me desc, b.n, b.q desc, b.id) as r from (
      select f.id, f.person_id, f.state = 'me' as me, coalesce(f.quality, 0) as q, octet_length(f.embedding) <= 128 as small,
             row_number() over (partition by f.person_id, f.state, extract(year from f.taken_day) order by coalesce(f.quality, 0) desc, f.id) as n
        from public.app_photo_faces f where f.workspace_id = v_ws and f.state in ('auto', 'me') and f.embedding is not null) b)
  update public.app_photo_faces f set embedding = null from ranked k where f.id = k.id and f.workspace_id = v_ws and k.r > 30 and k.small;
  get diagnostics v_emptied = row_count;

  -- 2. 이름 없는 묶음마다 6개만.
  with ranked as (
    select f.id, octet_length(f.embedding) <= 128 as small, row_number() over (partition by f.cluster_id order by coalesce(f.quality, 0) desc, f.id) as r
      from public.app_photo_faces f where f.workspace_id = v_ws and f.state = 'cluster' and f.cluster_id is not null and f.embedding is not null)
  update public.app_photo_faces f set embedding = null from ranked k where f.id = k.id and f.workspace_id = v_ws and k.r > 6 and k.small;
  get diagnostics v_n = row_count;
  v_emptied := v_emptied + v_n;

  -- 3. 줄 상한: 넘으면 임시 줄부터 지운다. 사람이 정해진 얼굴·안 모음·'아님' 짝이 있는 얼굴·숨긴 묶음은 지우지 않는다.
  select count(*) into v_rows from public.app_photo_faces f where f.workspace_id = v_ws;
  if v_rows > c_rows then
    -- 번호 묶음은 배열로, 묶음 크기는 창 함수로 센다(같은 줄을 다시 이으면 임시 줄 6천 개에 7초가 걸렸다).
    v_nots := array(select n.face_id from public.app_photo_face_nots n where n.workspace_id = v_ws);
    v_hidden := array(select c.id from public.app_photo_clusters c where c.workspace_id = v_ws and c.hidden_at is not null);
    with temp as (
      select f.id, f.cluster_id, f.taken_day, f.created_at, dense_rank() over (partition by f.cluster_id order by f.source, f.item_key) as photo
        from public.app_photo_faces f
       where f.workspace_id = v_ws and f.state in ('cluster', 'pending') and (f.embedding is null or octet_length(f.embedding) <= 128)
         and f.id <> all (v_nots) and (f.cluster_id is null or f.cluster_id <> all (v_hidden))
    ), sized as (
      select t.id, t.cluster_id, case when t.cluster_id is null then null else max(t.photo) over g end as photos,
             case when t.cluster_id is null then t.taken_day else max(t.taken_day) over g end as day,
             case when t.cluster_id is null then t.created_at else max(t.created_at) over g end as made
        from temp t window g as (partition by t.cluster_id)
    ), ordered as (
      select s.id, row_number() over (order by
          case when s.photos < 3 then 0 when s.photos is null then 1 else 2 end,  -- 화면에 보이지 않는 작은 묶음 → 묻는 중 → 보이는 묶음
          s.made > now() - interval '1 day',                                     -- 방금 모으는 중인 것은 뒤로
          s.photos, s.day nulls first, s.cluster_id, s.id) as n, count(*) over () as all_n
        from sized s)
    select coalesce(array_agg(o.id), '{}'::uuid[]) into v_ids from ordered o where o.n <= least(v_rows - (c_rows - c_slack), o.all_n - c_temp);
    delete from public.app_photo_faces f where f.workspace_id = v_ws and f.id = any (v_ids);
    get diagnostics v_gone = row_count;
  end if;
  -- 얼굴이 하나도 없는 옛 묶음 줄(하루 지난 것만 — 폰이 막 만든 묶음은 얼굴이 곧 온다).
  v_ids := array(select distinct f.cluster_id from public.app_photo_faces f where f.workspace_id = v_ws and f.cluster_id is not null);
  delete from public.app_photo_clusters c where c.workspace_id = v_ws and c.hidden_at is null and c.created_at < now() - interval '1 day' and c.id <> all (v_ids);

  if p_scan is not null then
    insert into public.app_photo_people_scan as s (workspace_id, source, scan, seen, total, with_face, kept, small, turned, no_eyes, low_res, over_max, failed, updated_at)
    values (v_ws, coalesce(p_scan ->> 'source', 'phone'), (p_scan ->> 'scan')::integer, (p_scan ->> 'seen')::integer, (p_scan ->> 'total')::integer, (p_scan ->> 'with_face')::integer,
            (p_scan ->> 'kept')::integer, (p_scan ->> 'small')::integer, (p_scan ->> 'turned')::integer, (p_scan ->> 'no_eyes')::integer, (p_scan ->> 'low_res')::integer,
            (p_scan ->> 'over_max')::integer, (p_scan ->> 'failed')::integer, now())
    on conflict (workspace_id, source) do update set scan = excluded.scan, seen = excluded.seen, total = excluded.total, with_face = excluded.with_face, kept = excluded.kept,
      small = excluded.small, turned = excluded.turned, no_eyes = excluded.no_eyes, low_res = excluded.low_res, over_max = excluded.over_max, failed = excluded.failed, updated_at = excluded.updated_at
      where s.workspace_id = v_ws;
  end if;
  return jsonb_build_object('rows', v_rows - v_gone, 'emptied', v_emptied, 'gone', v_gone);
end
$$;
revoke all on function public.app_photo_people_trim(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_trim(jsonb) to authenticated;

drop function public.app_photo_people_snooze(uuid, boolean);
alter table public.app_photo_clusters drop constraint app_photo_clusters_snooze_check, drop column snooze_until, drop column snooze_photos, drop column snooze_times;
delete from supabase_migrations.schema_migrations where version = '20270216000000' and name = 'photo_people_snooze';
commit;
