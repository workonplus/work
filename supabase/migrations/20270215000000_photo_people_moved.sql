begin;
-- PHOTO-사람 없는 사진(이슈 5625번): 지운 사진의 얼굴은 모든 칸과 장수에서 빼고, 번호가 바뀐 사진은 찾아 잇는다. 설계 docs/design/photo-people-moved.md.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20270217000000_photo_words_shown(번호는 뒤지만 먼저 적용한다) → 이것 → 20270216000000_photo_people_snooze. 20261225000000·20270113000000은 이미 적용돼 있어야 한다. 화면보다 먼저든 나중이든 된다(답에 marks가 없으면 화면은 예전처럼 거른다).
-- 무엇:
--  1) app_photo_faces 칸 셋: gone_at(없어진 것을 안 때), moved_key(이어 준 새 사진 열쇠), photo_sig(파일 이름·크기의 지문 — 이름 자체는 두지 않는다).
--  2) 읽기 함수 셋(목록·찾기·함께 찍은 사람)이 gone_at이 있는 줄을 뺀다. 이름과 낱말로 함께 찾을 때는 사진 찾기와 같은 규칙(app_photo_word_shown)으로 믿을 수 없는 자동 말을 쓰지 않는다. 얼굴 줄은 지우지 않는다.
--  3) app_photo_people_phone(): 폰이 있는지 볼 폰 사진 번호. 4) app_photo_people_sync(): '없어짐' 표시·되살리기·잇기를 한 번에.
--  5) private 함수 둘: 부른 사람이 주인인 작업공간의 원드라이브 색인에서 사진 번호·지문·날만 읽는다.
-- 잇는 기준(한 장으로 확실할 때만, 둘 이상이면 잇지 않음): ① 이름·크기가 같은 파일(sameMedia와 같은 뜻) ② 같은 날 얼굴 상자가 모두 똑같은 사진 ③ 같은 날 상자가 거의 같고 나중에 들어온 하나뿐인 사진.
-- 권한(보안 규칙 3절): 새 칸 고치기만 authenticated(표 정책 그대로 — 주인 + photo_people). 공개 함수 둘은 SECURITY INVOKER.
--   private 둘만 SECURITY DEFINER(색인 표는 service_role만 읽음) — 작업공간을 인자로 받지 않고 auth.uid()로 정하며 파일 이름·주소·토큰을 돌려주지 않는다.
-- 안 하는 것: 얼굴·사람·묶음 줄 지우기, 기존 정책·표 권한 변경, rtw_* 객체.
-- 짝 파일: docs/20270215000000_photo_people_moved.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270215000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261224230000' and name = 'photo_people_list')
           or (version = '20261225000000' and name = 'photo_people_find') or (version = '20270113000000' and name = 'photo_people_small') or (version = '20261028220000' and name = 'photo_menu_index')) <> 4
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270217000000' and name = 'photo_words_shown') <> 1
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_word_shown(public.app_photo_words)') and has_function_privilege('authenticated', p.oid, 'execute'))
     or exists (select 1 from pg_attribute where attrelid = 'public.app_photo_faces'::regclass and attname in ('gone_at', 'moved_key', 'photo_sig') and not attisdropped)
     or exists (select 1 from pg_proc where proname in ('app_photo_people_sync', 'app_photo_people_phone', 'app_photo_people_drive', 'app_photo_people_drive_ready'))
     or (select count(*) from pg_proc p where not p.prosecdef and ((p.oid = to_regprocedure('public.app_photo_people_list()') and md5(p.prosrc) = 'ae246d6fcba2063cd9f377663c7722e1') or (p.oid = to_regprocedure('public.app_photo_people_find(jsonb,text[],date,date,integer)') and md5(p.prosrc) = '2c725ac69676661da98fdf06aa5454b5') or (p.oid = to_regprocedure('public.app_photo_people_with(uuid)') and md5(p.prosrc) = 'e19a13a2e7ac12b8c24403326008e194'))) <> 3
     or not (select relrowsecurity from pg_class where oid = 'public.app_photo_faces'::regclass) then
    raise exception 'PHOTO_PEOPLE_MOVED_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_photo_faces add column gone_at timestamptz, add column moved_key text, add column photo_sig text,
  add constraint app_photo_faces_moved_check check (moved_key is null or (gone_at is not null and char_length(moved_key) between 1 and 300)),
  add constraint app_photo_faces_sig_check check (photo_sig is null or photo_sig ~ '^[0-9a-f]{32}$');
grant update (gone_at, moved_key, photo_sig) on table public.app_photo_faces to authenticated;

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
      from want w join public.app_photo_faces f on f.person_id = w.id and f.workspace_id = any(v_ws) and f.state in ('auto', 'me') and f.gone_at is null
     group by f.source, f.item_key having count(distinct w.n) = v_people
  ), q as (
    select x as w, x || chr(1114111) as hi, replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') as p from unnest(v_words) x
  ), worded as (
    select h.source, h.item_key from (
        select pw.source, pw.item_key, q.w from q cross join lateral (
          select x.source, x.item_key from public.app_photo_words x
           where x.workspace_id = any(v_ws) and x.hidden_at is null and x.word_key ~>=~ q.w and x.word_key ~<~ q.hi and x.word_key like q.p || '%' and public.app_photo_word_shown(x) offset 0) pw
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
    select f.workspace_id, f.source, f.item_key, f.person_id from public.app_photo_faces f where f.state in ('auto', 'me') and f.person_id is not null and f.gone_at is null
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

-- 원드라이브 색인으로 판단해도 되나: 연결이 있고 처음부터 끝까지 다 받았을 때만(끊김·다시 받는 중이면 거짓).
create function private.app_photo_people_drive_ready() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_workspace_members m join public.app_onedrive_connections c on c.workspace_id = m.workspace_id
                  where m.user_id = auth.uid() and m.role = 'owner' and c.index_done_at is not null)
$$;
revoke all on function private.app_photo_people_drive_ready() from public, anon, authenticated, service_role;
grant execute on function private.app_photo_people_drive_ready() to authenticated;

-- 지금 있는 원드라이브 사진(휴지통 빼고): 이 번호들이거나 이 날들. shown = 켜 둔 폴더. 지문은 화면(photo-people-gone.js)과 같은 셈.
create function private.app_photo_people_drive(p_keys text[], p_days date[]) returns table (item_key text, sig text, taken_day date, shown boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with ws as materialized (
    select m.workspace_id from public.app_workspace_members m where m.user_id = auth.uid() and m.role = 'owner'
  )
  select p.item_id, case when p.size_bytes > 0 then
           left(encode(sha256(convert_to(p.workspace_id::text || '|' || translate(btrim(normalize(p.name, NFC)), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') || '|' || p.size_bytes::text, 'UTF8')), 'hex'), 32) end,
         p.taken_day, coalesce(f.enabled, false)
    from ws join public.app_onedrive_photos p on p.workspace_id = ws.workspace_id
    left join public.app_onedrive_folders f on f.workspace_id = p.workspace_id and f.item_id = p.parent_id
   where p.trashed_at is null and (p.item_id = any (p_keys) or (p.taken_day = any (p_days) and p.kind = 'photo'))
$$;
revoke all on function private.app_photo_people_drive(text[], date[]) from public, anon, authenticated, service_role;
grant execute on function private.app_photo_people_drive(text[], date[]) to authenticated;

-- 답: {live:[있다고 아는 폰 사진 번호], gone:[없어졌다고 아는 번호], bare:[live 가운데 지문이 없는 번호]}.
create function public.app_photo_people_phone() returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as materialized (
    select substr(f.item_key, 4)::bigint as id, bool_or(f.gone_at is null) as live, bool_or(f.photo_sig is not null) as sig
      from public.app_photo_faces f where f.source = 'phone' and f.item_key ~ '^ms:[0-9]{1,18}$' group by f.item_key
  )
  select jsonb_build_object('live', coalesce(jsonb_agg(m.id order by m.id) filter (where m.live), '[]'::jsonb),
    'gone', coalesce(jsonb_agg(m.id order by m.id) filter (where not m.live), '[]'::jsonb),
    'bare', coalesce(jsonb_agg(m.id order by m.id) filter (where m.live and not m.sig), '[]'::jsonb)) from mine m
$$;
revoke all on function public.app_photo_people_phone() from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_phone() to authenticated;

-- p_away = 폰이 온전히 읽고도 못 찾은 폰 사진 열쇠, p_back = 다시 찾은 것, p_sigs = {열쇠: 지문}. 모르면 null(폰은 판단하지 않음).
-- 답: {gone, back, moved}(바뀐 얼굴 줄 수, 이은 사진 수). 숫자만.
create function public.app_photo_people_sync(p_away text[], p_back text[], p_sigs jsonb) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  c_near constant integer := 40;   -- 같은 얼굴일 수 있는 상자 차이(0~1000)
  c_tight constant integer := 15;  -- 같은 그림을 다른 크기로 다시 찾았을 때의 상자 차이
  v_ws uuid;
  v_gone integer := 0;
  v_back integer := 0;
  v_n integer := 0;
  v_keys text[];
  v_live text[];
  v_drive boolean;
  v_days date[];
  v_old text[] := '{}';
  v_new text[] := '{}';
  v_old2 text[];
  v_new2 text[];
  v_of uuid[];
  v_nf uuid[];
begin
  select wm.workspace_id into v_ws from public.app_workspace_members wm where wm.user_id = auth.uid() and wm.role = 'owner' order by wm.workspace_id limit 1;
  if v_ws is null or not private.app_workspace_has_feature(v_ws, 'photo_people') then
    raise exception 'PHOTO_PEOPLE_SYNC_DENIED' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_away), 0) > 50000 or coalesce(cardinality(p_back), 0) > 50000
     or exists (select 1 from unnest(coalesce(p_away, '{}') || coalesce(p_back, '{}')) k where k is null or k !~ '^ms:[0-9]{1,18}$')
     or (p_sigs is not null and jsonb_typeof(p_sigs) <> 'object') then
    raise exception 'PHOTO_PEOPLE_SYNC_INPUT_INVALID' using errcode = '22023';
  end if;
  -- 두 화면이 함께 불러도 차례대로(같은 사진을 두 번 잇지 않게).
  perform pg_advisory_xact_lock(hashtextextended('photo_people_sync:' || v_ws::text, 0));

  -- 1. 폰 사진: 지문 적기, 없어짐·되살아남.
  if p_sigs is not null then
    update public.app_photo_faces f set photo_sig = s.value from jsonb_each_text(p_sigs) s
     where f.workspace_id = v_ws and f.source = 'phone' and f.item_key = s.key and f.photo_sig is distinct from s.value;
  end if;
  update public.app_photo_faces f set gone_at = null, moved_key = null
   where f.workspace_id = v_ws and f.source = 'phone' and f.gone_at is not null and f.item_key = any (coalesce(p_back, '{}'));
  get diagnostics v_back = row_count;
  update public.app_photo_faces f set gone_at = now()
   where f.workspace_id = v_ws and f.source = 'phone' and f.gone_at is null and f.item_key = any (coalesce(p_away, '{}'));
  get diagnostics v_gone = row_count;

  -- 2. 원드라이브 사진: 색인을 다 받았을 때만. 하나도 안 맞으면 색인이 잘못된 것으로 보고 판단하지 않는다.
  v_drive := private.app_photo_people_drive_ready();
  if v_drive then
    v_keys := array(select distinct f.item_key from public.app_photo_faces f where f.workspace_id = v_ws and f.source = 'onedrive');
    v_live := array(select d.item_key from private.app_photo_people_drive(v_keys, '{}') d);
    if cardinality(v_live) > 0 then
      update public.app_photo_faces f set gone_at = null, moved_key = null
       where f.workspace_id = v_ws and f.source = 'onedrive' and f.gone_at is not null and f.item_key = any (v_live);
      get diagnostics v_n = row_count;
      v_back := v_back + v_n;
      update public.app_photo_faces f set photo_sig = d.sig from private.app_photo_people_drive(v_keys, '{}') d
       where f.workspace_id = v_ws and f.source = 'onedrive' and f.item_key = d.item_key and f.photo_sig is distinct from d.sig;
      update public.app_photo_faces f set gone_at = now()
       where f.workspace_id = v_ws and f.source = 'onedrive' and f.gone_at is null and not exists (select 1 from unnest(v_live) l where l = f.item_key);
      get diagnostics v_n = row_count;
      v_gone := v_gone + v_n;
    end if;
  end if;

  -- 3. 잇기 ①: 이름·크기가 같은 파일. 같은 출처에 있으면 그 안에서, 없으면 다른 출처에서 꼭 한 장일 때만.
  v_days := array(select distinct f.taken_day from public.app_photo_faces f where f.workspace_id = v_ws and f.gone_at is not null and f.moved_key is null and f.taken_day is not null);
  if cardinality(v_days) > 0 then
    with lost as materialized (
      select f.source, f.item_key, max(f.photo_sig) as sig, max(f.taken_day) as day
        from public.app_photo_faces f where f.workspace_id = v_ws and f.gone_at is not null and f.moved_key is null and f.photo_sig is not null and f.taken_day is not null
       group by f.source, f.item_key
    ), here as materialized (
      select distinct f.source, f.item_key, f.photo_sig as sig, f.taken_day as day
        from public.app_photo_faces f where f.workspace_id = v_ws and f.gone_at is null and f.photo_sig is not null and f.taken_day = any (v_days)
      union
      select 'onedrive', d.item_key, d.sig, d.taken_day from private.app_photo_people_drive('{}', case when v_drive then v_days else '{}' end) d where d.shown and d.sig is not null
    ), hit as (
      select l.item_key as old, h.item_key as new, rank() over (partition by l.source, l.item_key order by (h.source = l.source) desc) as r
        from lost l join here h on h.sig = l.sig and h.day = l.day
    ), one as (
      select t.old, min(t.new) as new from hit t where t.r = 1 group by t.old having count(distinct t.new) = 1
    )
    select coalesce(array_agg(o.old order by o.old), '{}'), coalesce(array_agg(o.new order by o.old), '{}') into v_old, v_new from one o;

    -- 잇기 ②③: 같은 날 사진끼리 얼굴 상자를 견준다. 가까운 칸끼리만 견줘 수백 장도 빠르다.
    with lost as materialized (
      select f.id, f.item_key, f.box, f.model_ver, f.taken_day as day, f.photo_sig as sig, f.created_at as made, count(*) over (partition by f.source, f.item_key, f.model_ver) as n,
             (f.box[1] + f.box[3]) / 2 / c_near as cx, (f.box[2] + f.box[4]) / 2 / c_near as cy
        from public.app_photo_faces f where f.workspace_id = v_ws and f.gone_at is not null and f.moved_key is null and f.taken_day is not null and not (f.item_key = any (v_old))
    ), here as materialized (
      select f.id, f.item_key, f.box, f.model_ver, f.taken_day as day, f.photo_sig as sig, f.created_at as made, (f.box[1] + f.box[3]) / 2 / c_near + x as cx, (f.box[2] + f.box[4]) / 2 / c_near + y as cy
        from public.app_photo_faces f cross join generate_series(-1, 1) x cross join generate_series(-1, 1) y
       where f.workspace_id = v_ws and f.gone_at is null and f.taken_day = any (v_days)
    ), near as (
      select l.item_key as old, h.item_key as new, l.id as lid, h.id as hid, l.n, l.made as lmade, h.made as hmade, (l.sig <> h.sig) as other,
             greatest(abs(l.box[1] - h.box[1]), abs(l.box[2] - h.box[2]), abs(l.box[3] - h.box[3]), abs(l.box[4] - h.box[4])) as d
        from lost l join here h on h.day = l.day and h.cx = l.cx and h.cy = l.cy and h.model_ver = l.model_ver
    ), face as (
      select n.old, n.new, n.lid, min(n.hid::text) as hid, min(n.d) as d, max(n.n) as n, min(n.lmade) as lmade, min(n.hmade) as hmade, coalesce(bool_or(n.other), false) as other
        from near n where n.d <= c_near group by n.old, n.new, n.lid
    ), photo as (
      select f.old, f.new, max(f.d) as d, min(f.hmade) > min(f.lmade) + interval '1 hour' and not bool_or(f.other) as later
        from face f group by f.old, f.new having count(*) = max(f.n)
    ), rated as (
      select p.*, count(*) over (partition by p.old) as alln, count(*) filter (where p.d = 0) over (partition by p.old) as same from photo p
    ), picked as (
      select r.old, r.new, r.d, count(*) over (partition by r.new) as claims from rated r
       where (r.same = 1 and r.d = 0) or (r.same = 0 and r.alln = 1 and r.d <= c_tight and r.later)
    )
    select coalesce(array_agg(p.old order by p.old), '{}'), coalesce(array_agg(p.new order by p.old), '{}') into v_old2, v_new2 from picked p where p.d = 0 or p.claims = 1;
    v_old := v_old || v_old2;
    v_new := v_new || v_new2;
  end if;

  if cardinality(v_old) > 0 then
    -- 4. 아직 아무도 훑지 않은 원드라이브 사진이면(같은 파일임을 이름·크기로 확인한 것만 여기 온다) 얼굴 줄을 그대로 옮겨 적는다. 상자도 같은 그림이라 그대로다.
    with pair as (
      select distinct on (m.new) m.old, m.new from unnest(v_old, v_new) m(old, new)
       where m.new !~ '^ms:' and not exists (select 1 from public.app_photo_faces h where h.workspace_id = v_ws and h.source = 'onedrive' and h.item_key = m.new)
       order by m.new, m.old
    )
    insert into public.app_photo_faces (workspace_id, source, item_key, face_no, box, embedding, model_ver, quality, state, person_id, cluster_id, cand_person_id, taken_day)
      select v_ws, 'onedrive', p.new, f.face_no, f.box, f.embedding, f.model_ver, f.quality, f.state, f.person_id, f.cluster_id, f.cand_person_id, f.taken_day
        from pair p join public.app_photo_faces f on f.workspace_id = v_ws and f.item_key = p.old and f.gone_at is not null
    on conflict do nothing;

    -- 5. 옛 얼굴 ↔ 새 얼굴(상자가 가장 가까운 것).
    select coalesce(array_agg(z.o order by z.o), '{}'), coalesce(array_agg(z.n order by z.o), '{}') into v_of, v_nf from (
      select distinct on (o.id) o.id as o, h.id as n
        from unnest(v_old, v_new) m(old, new)
        join public.app_photo_faces o on o.workspace_id = v_ws and o.source = case when m.old ~ '^ms:' then 'phone' else 'onedrive' end and o.item_key = m.old
        join public.app_photo_faces h on h.workspace_id = v_ws and h.source = case when m.new ~ '^ms:' then 'phone' else 'onedrive' end and h.item_key = m.new and h.model_ver = o.model_ver
       where greatest(abs(o.box[1] - h.box[1]), abs(o.box[2] - h.box[2]), abs(o.box[3] - h.box[3]), abs(o.box[4] - h.box[4])) <= c_near
       order by o.id, greatest(abs(o.box[1] - h.box[1]), abs(o.box[2] - h.box[2]), abs(o.box[3] - h.box[3]), abs(o.box[4] - h.box[4])), h.id) z;

    -- 사용자가 정한 것이 이긴다: 새 얼굴에 이미 사용자가 정한 사람이 있거나 '그 사람 아님'이 있으면 그대로 둔다.
    with best as (
      select distinct on (m.n) m.n, o.state, o.person_id
        from unnest(v_of, v_nf) m(o, n) join public.app_photo_faces o on o.id = m.o and o.workspace_id = v_ws and o.state in ('me', 'auto', 'ignored')
       order by m.n, case o.state when 'me' then 0 when 'auto' then 1 else 2 end, o.id
    )
    update public.app_photo_faces h set state = b.state, person_id = b.person_id, cluster_id = null, cand_person_id = null, embedding = case when b.state = 'ignored' then null else h.embedding end
      from best b
     where h.id = b.n and h.workspace_id = v_ws and (h.state in ('cluster', 'pending') or (h.state = 'auto' and b.state = 'me'))
       and not exists (select 1 from public.app_photo_face_nots x where x.face_id = h.id and x.person_id = b.person_id);
    insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
      select distinct v_ws, h.id, x.person_id
        from unnest(v_of, v_nf) m(o, n) join public.app_photo_face_nots x on x.face_id = m.o and x.workspace_id = v_ws
        join public.app_photo_faces h on h.id = m.n and h.workspace_id = v_ws
       where not (h.state = 'me' and h.person_id = x.person_id)
    on conflict do nothing;
    update public.app_photo_faces h set state = 'pending', person_id = null, cluster_id = null, cand_person_id = null
     where h.workspace_id = v_ws and h.id = any (v_nf) and h.state in ('auto', 'pending')
       and exists (select 1 from public.app_photo_face_nots x where x.face_id = h.id and x.person_id = coalesce(h.person_id, h.cand_person_id));
    update public.app_photo_people p set cover_face_id = m.n from unnest(v_of, v_nf) m(o, n)
     where p.workspace_id = v_ws and p.cover_face_id = m.o
       and exists (select 1 from public.app_photo_faces h where h.id = m.n and h.workspace_id = v_ws and h.person_id = p.id);
    update public.app_photo_faces o set moved_key = m.new from unnest(v_old, v_new) m(old, new)
     where o.workspace_id = v_ws and o.item_key = m.old and o.gone_at is not null;
  end if;
  return jsonb_build_object('gone', v_gone, 'back', v_back, 'moved', cardinality(v_old));
end
$$;
revoke all on function public.app_photo_people_sync(text[], text[], jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_sync(text[], text[], jsonb) to authenticated;

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc p where p.oid in ('public.app_photo_people_sync(text[],text[],jsonb)'::regprocedure, 'public.app_photo_people_phone()'::regprocedure)
        and not p.prosecdef and p.proconfig = array['search_path=""']
        and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 2
     or (select count(*) from pg_proc p where p.oid in ('private.app_photo_people_drive_ready()'::regprocedure, 'private.app_photo_people_drive(text[],date[])'::regprocedure)
        and p.prosecdef and p.proconfig = array['search_path=""'] and p.prosrc ~ 'auth\.uid\(\)'
        and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 2
     or (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('app_photo_people_list', 'app_photo_people_find', 'app_photo_people_with')
        and not p.prosecdef and p.prosrc ~ 'gone_at is null' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) <> 3
     or has_column_privilege('authenticated', 'public.app_photo_faces', 'item_key', 'update') or has_column_privilege('authenticated', 'public.app_photo_faces', 'workspace_id', 'update')
     or has_any_column_privilege('anon', 'public.app_photo_faces', 'select,insert,update') or has_any_column_privilege('service_role', 'public.app_photo_faces', 'select,insert,update')
     or has_table_privilege('authenticated', 'public.app_onedrive_photos', 'select') then
    raise exception 'PHOTO_PEOPLE_MOVED_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270215000000', 'photo_people_moved', array['PHOTO-people missing photos: app_photo_faces.gone_at/moved_key/photo_sig; list, find and with skip gone rows; app_photo_people_phone() ids to check; app_photo_people_sync(away, back, sigs) marks, revives and links moved photos only when exactly one match (same file, same boxes); two private definer readers of the caller own OneDrive index (keys, sigs, days only). No face row is deleted']);
commit;
