begin;
-- PHOTO-사람 ③-5(요청 #3652 ③): 이름으로 사진 찾기와 '함께 찍은 사람'의 읽기 함수 둘. 설계 docs/design/photo-people.md 3-1·3-5절, docs/design/photo-people-screen.md 4절.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20261224210000_photo_people_keep_faces·20261209010000_photo_find_fast(찾는 말 색인 칸 word_key) 뒤. 20261224230000과는 앞뒤 상관없음. 이 함수를 부르는 화면보다 먼저.
-- 무엇:
--  1) app_photo_people_find(p_people, p_words, p_from, p_to, p_limit): 고른 사람들이 같은 사진에 함께 있는 사진. 이름은 받지 않고 사람 번호만 받는다(이름이 요청에 남지 않게).
--     p_people = [[번호, …], …]. 안쪽 = 한 낱말에 맞은 사람들(이름이 같은 두 사람 등) 중 하나라도, 바깥 = 모두. 낱말이 있으면 그 사진의 찾는 말·앨범 이름이 모두 맞아야 한다(app_photo_find와 같은 규칙·같은 색인).
--  2) app_photo_people_with(p_person): 그 사람과 같은 사진에 있는 다른 사람들과 장수(많은 순 30명).
--     얼굴 숫자값·이름은 돌려주지 않는다.
-- 권한: 둘 다 SECURITY INVOKER(표 정책 그대로 — 주인만)·STABLE·search_path ''·authenticated만 실행.
-- 안 하는 것: 표·칸·정책·자료 변경, 기존 app_photo_find 변경.
-- 짝 파일: docs/20261225000000_photo_people_find.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261225000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261224210000' and name = 'photo_people_keep_faces') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261209010000' and name = 'photo_find_fast') <> 1
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_photo_words') and attname = 'word_key' and not attisdropped) <> 1
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_photo_people_find', 'app_photo_people_with'))
     or (select count(*) from pg_class where oid in (to_regclass('public.app_photo_faces'), to_regclass('public.app_photo_words'), to_regclass('public.app_photo_tags'), to_regclass('public.app_photo_tag_items')) and relrowsecurity) <> 4 then
    raise exception 'PHOTO_PEOPLE_FIND_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 답은 app_photo_find와 같은 모양: {items:[{s,k,d,w:'person'}], more} (최근 먼저).
create function public.app_photo_people_find(p_people jsonb, p_words text[], p_from date, p_to date, p_limit integer) returns jsonb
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

-- 답: [{id, photos}] (많은 순). 장수는 얼굴이 아니라 사진으로 센다.
create function public.app_photo_people_with(p_person uuid) returns jsonb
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

do $$
begin
  if (select count(*) from pg_proc p where p.oid in ('public.app_photo_people_find(jsonb,text[],date,date,integer)'::regprocedure, 'public.app_photo_people_with(uuid)'::regprocedure)
        and not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] and p.prosrc !~ 'embedding'
        and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 2 then
    raise exception 'PHOTO_PEOPLE_FIND_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261225000000', 'photo_people_find', array['PHOTO-people 3-5: app_photo_people_find(p_people, p_words, p_from, p_to, p_limit) photos where every picked person appears together (ids only, never names); app_photo_people_with(p_person) people in the same photos with counts; both security invoker stable, authenticated only']);
commit;
