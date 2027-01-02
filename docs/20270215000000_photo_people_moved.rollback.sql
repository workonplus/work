begin;
-- 20270215000000_photo_people_moved의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 화면은 되돌리지 않아도 된다(표시가 없으면 예전처럼 화면에서 거른다).
-- 하는 일: 읽기 함수 셋을 앞 원문으로, 새 함수 넷·칸 셋·기록 1행을 지운다. 얼굴 줄·사람·'아님'은 지우지 않는다.
-- 차례: 20270216000000을 되돌린 뒤 이것, 20270217000000은 이것 다음에(찾기가 그 함수를 쓰므로 먼저 지우면 '사람 이름 + 낱말' 찾기가 실패한다).
-- 사라지는 것: '없어짐' 표시와 어느 사진으로 이었는지. 이미 이어서 옮긴 사람 표시(새 사진의 얼굴)는 그대로 남는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270215000000' and name = 'photo_people_moved') <> 1 then
    raise exception 'PHOTO_PEOPLE_MOVED_ROLLBACK_BLOCKED: migration record differs';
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

create or replace function public.app_photo_people_find(p_people jsonb, p_words text[], p_from date, p_to date, p_limit integer) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_limit integer := coalesce(p_limit, 2000);
  v_people integer;
  v_words text[];
  v_ws uuid[];
  v_out jsonb;
begin
  if p_people is null or jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) not between 1 and 5
     or exists (select 1 from jsonb_array_elements(p_people) g where jsonb_typeof(g) <> 'array')
     or v_limit < 1 or v_limit > 2000 or coalesce(cardinality(p_words), 0) > 10
     or exists (select 1 from unnest(p_words) x where x is null or char_length(btrim(x)) > 30 or x ~ '[[:cntrl:]]')
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception 'PHOTO_PEOPLE_FIND_INPUT_INVALID' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_people) g where jsonb_array_length(g) not between 1 and 20)
     or exists (select 1 from jsonb_array_elements(p_people) g, jsonb_array_elements(g) x
                 where jsonb_typeof(x) <> 'string' or x #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'PHOTO_PEOPLE_FIND_INPUT_INVALID' using errcode = '22023';
  end if;
  v_people := jsonb_array_length(p_people);
  select coalesce(array_agg(distinct lower(btrim(x))), '{}'::text[]) into v_words from unnest(p_words) x where btrim(x) <> '';
  -- 부른 사람이 주인인 작업공간(자기 줄만 읽힌다). 정책이 막는 것과 같은 범위를 먼저 좁혀 색인을 쓰게 한다.
  select coalesce(array_agg(wm.workspace_id), '{}'::uuid[]) into v_ws from public.app_workspace_members wm where wm.user_id = auth.uid() and wm.role = 'owner';

  with want as (
    select g.n, x.id::uuid as id from jsonb_array_elements(p_people) with ordinality g(ids, n), jsonb_array_elements_text(g.ids) x(id)
  ), together as (
    select f.source, f.item_key, max(f.taken_day) as d
      from want w join public.app_photo_faces f on f.person_id = w.id and f.workspace_id = any(v_ws) and f.state in ('auto', 'me')
     group by f.source, f.item_key having count(distinct w.n) = v_people
  ), q as (
    select x as w, x || chr(1114111) as hi, replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') as p from unnest(v_words) x
  ), worded as (
    select h.source, h.item_key from (
        select pw.source, pw.item_key, q.w from q cross join lateral (
          select x.source, x.item_key from public.app_photo_words x
           where x.workspace_id = any(v_ws) and x.hidden_at is null and x.word_key ~>=~ q.w and x.word_key ~<~ q.hi and x.word_key like q.p || '%' offset 0) pw
        union all
        select ti.source, ti.item_key, q.w from public.app_photo_tags tg join q on lower(tg.name) like '%' || q.p || '%'
          join public.app_photo_tag_items ti on ti.tag_id = tg.id and ti.workspace_id = tg.workspace_id where tg.workspace_id = any(v_ws)) h
     group by h.source, h.item_key having count(distinct h.w) = cardinality(v_words)
  ), picked as (
    select t.* from together t
     where (cardinality(v_words) = 0 or exists (select 1 from worded o where o.source = t.source and o.item_key = t.item_key))
       and (p_from is null or t.d >= p_from) and (p_to is null or t.d <= p_to)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('s', z.source, 'k', z.item_key, 'd', z.d, 'w', 'person') order by z.d desc nulls last, z.source, z.item_key)
                         from (select * from picked order by d desc nulls last, source, item_key limit v_limit) z), '[]'::jsonb),
    'more', (select count(*) from picked) > v_limit)
    into v_out;
  return v_out;
end
$$;
revoke all on function public.app_photo_people_find(jsonb, text[], date, date, integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_find(jsonb, text[], date, date, integer) to authenticated;

create or replace function public.app_photo_people_with(p_person uuid) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- 얼굴 줄을 한 번만 읽어(정책 확인도 한 번) 사진 열쇠로 견준다. 표를 두 번 이으면 줄마다 정책을 되풀이해 얼굴 1만 개에 4초가 걸렸다.
  with mine as materialized (
    select f.workspace_id, f.source, f.item_key, f.person_id from public.app_photo_faces f where f.state in ('auto', 'me') and f.person_id is not null
  ), here as (
    select distinct m.workspace_id, m.source, m.item_key from mine m where m.person_id = p_person
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', z.person_id, 'photos', z.photos) order by z.photos desc, z.person_id), '[]'::jsonb)
    from (
      select o.person_id, count(distinct (o.source, o.item_key)) as photos
        from mine o join here h on h.workspace_id = o.workspace_id and h.source = o.source and h.item_key = o.item_key
       where o.person_id <> p_person
       group by o.person_id order by 2 desc, 1 limit 30) z
$$;
revoke all on function public.app_photo_people_with(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_with(uuid) to authenticated;

drop function public.app_photo_people_sync(text[], text[], jsonb);
drop function public.app_photo_people_phone();
drop function private.app_photo_people_drive(text[], date[]);
drop function private.app_photo_people_drive_ready();
alter table public.app_photo_faces drop column gone_at, drop column moved_key, drop column photo_sig;
delete from supabase_migrations.schema_migrations where version = '20270215000000' and name = 'photo_people_moved';
commit;
