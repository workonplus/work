begin;
-- 이슈 #5643 '모든 사진에 설명': 원드라이브·폰 사진에도 구글 드라이브 사진처럼 설명을 적고, 적은 글로 찾는다. 설계 docs/design/photo-desc-all.md.
-- 무엇:
--  1) public.app_photo_descs(작업공간, 출처 phone/onedrive, 사진 열쇠, 글 500자·줄바꿈 됨, 같은 파일 지문, 찍은 날). 열쇠 모양은 app_photo_words와 같다.
--     구글 드라이브 사진의 설명은 지금처럼 드라이브 파일에 있다(여기 적지 않는다).
--     지문 = 작업공간·파일 이름·크기의 SHA-256 앞 32자(이름 자체는 두지 않는다). 폰과 원드라이브에 다 있는 사진, 번호가 바뀐 폰 사진이 같은 글을 찾는 길이다.
--  2) public.app_photo_desc_save(줄들): 한 번에 50장. 같은 사진의 줄(열쇠나 지문)을 걷고 한 줄만 남긴다. 화면이 본 뒤 다른 곳에서 바뀌었으면 아무것도 쓰지 않고 changed.
--  3) app_photo_find: 설명 글 가운데도 찾는다(why 'desc'). 찾는 말·앨범·날짜 찾기, 입력 검사, 순서, 상한은 그대로.
--  4) private.app_photo_desc_drive(지문들, 날들): 부른 사람이 주인인 작업공간의 원드라이브 색인에서 지문이 맞는 사진 번호만 준다.
-- 크기: 손으로 쓴 글만 들어가 줄이 적다. 가운데 글자 찾기용 큰 색인은 만들지 않는다(기본 키 하나).
-- 권한: 새 표는 RLS 켬. 읽기 = 작업공간 주인, 넣기·지우기 = 주인 + full_app. 고치기 권한은 없다(지우고 다시 넣는다). anon·PUBLIC·service_role 없음.
--   공개 함수 둘은 SECURITY INVOKER. private 하나만 SECURITY DEFINER(색인 표는 service_role만 읽음) — 작업공간을 인자로 받지 않고 auth.uid()로 정하며 이름·주소를 주지 않는다.
-- 안 하는 것: 있는 표·정책·권한·색인·줄 변경, 사람 이름과 낱말로 함께 찾기(app_photo_people_find — 다른 작업이 다시 만드는 중) 변경, rtw 객체.
-- 순서: 20270217000000_photo_words_shown 뒤. 화면보다 먼저든 나중이든 된다(표가 없으면 화면은 전과 같다).
-- 짝: docs/20270221000000_photo_descs.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270221000000')
     or not (to_regclass('public.app_photo_descs') is null and not exists (select 1 from pg_proc where proname in ('app_photo_desc_save', 'app_photo_desc_drive') and pronamespace in ('public'::regnamespace, 'private'::regnamespace)))
     or not (exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) and exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset and has_function_privilege('authenticated', oid, 'execute')) and exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef and has_function_privilege('authenticated', oid, 'execute')))
     or not ((select count(*) from pg_attribute where attrelid = to_regclass('public.app_onedrive_photos') and not attisdropped and attname in ('item_id', 'name', 'size_bytes', 'taken_day', 'trashed_at')) = 5 and not has_table_privilege('authenticated', 'public.app_onedrive_photos', 'select') and to_regclass('public.app_onedrive_photos_day_idx') is not null)
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '77f3364d7b3c245b464b5c049344e95c' and not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')) then
    raise exception 'PHOTO_DESCS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_photo_descs (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  source text not null,
  item_key text not null,
  body text not null,
  photo_sigs text[] not null default '{}',
  taken_day date,
  updated_at timestamptz not null default clock_timestamp(),
  constraint app_photo_descs_pkey primary key (workspace_id, source, item_key),
  constraint app_photo_descs_source_check check (source in ('phone', 'onedrive')),
  constraint app_photo_descs_key_check check (char_length(item_key) between 1 and 300),
  constraint app_photo_descs_body_check check (char_length(body) between 1 and 500 and body !~ '[\x01-\x09\x0b-\x1f\x7f]'),
  constraint app_photo_descs_sigs_check check (cardinality(photo_sigs) <= 8 and array_to_string(photo_sigs, ',', '-') ~ '^([0-9a-f]{32}(,[0-9a-f]{32})*)?$')
);
alter table public.app_photo_descs enable row level security;
revoke all on table public.app_photo_descs from public, anon, authenticated, service_role;
grant select, delete on table public.app_photo_descs to authenticated;
grant insert (workspace_id, source, item_key, body, photo_sigs, taken_day) on table public.app_photo_descs to authenticated;
create policy photo_descs_owner_select on public.app_photo_descs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
create policy photo_descs_owner_insert on public.app_photo_descs for insert to authenticated
  with check (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));
create policy photo_descs_owner_delete on public.app_photo_descs for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));

-- 지문 셈은 화면(app/photo-desc-store.js photoSig)과 같다.
create function private.app_photo_desc_drive(p_sigs text[], p_days date[]) returns table (item_key text, sig text, taken_day date)
language sql
stable
security definer
set search_path = ''
as $$
  with ws as materialized (
    select m.workspace_id from public.app_workspace_members m where m.user_id = auth.uid() and m.role = 'owner'
  ), day_photos as (
    select p.item_id, p.taken_day, left(encode(sha256(convert_to(p.workspace_id::text || '|' || translate(btrim(normalize(p.name, NFC)), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') || '|' || p.size_bytes::text, 'UTF8')), 'hex'), 32) as sig
      from ws join public.app_onedrive_photos p on p.workspace_id = ws.workspace_id
     where p.taken_day = any (p_days) and p.trashed_at is null and p.size_bytes > 0
  )
  select d.item_id, d.sig, d.taken_day from (select distinct g from unnest(p_sigs) g) w join day_photos d on d.sig = w.g
$$;
revoke all on function private.app_photo_desc_drive(text[], date[]) from public, anon, authenticated, service_role;
grant execute on function private.app_photo_desc_drive(text[], date[]) to authenticated;

-- p_items: [{keys: ['출처|열쇠' …] 첫째가 적을 자리, sigs: [지문 …], d: 찍은 날|null, t: 글('' = 지우기), n: 화면이 본 줄 수, at: 그 줄들의 마지막 updated_at|null} …].
-- 답: {items: [{at, sigs} …]} 또는 {changed: true}.
create function public.app_photo_desc_save(p_items jsonb) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_it jsonb;
  v_i integer;
  v_n integer;
  v_at timestamptz;
  v_day date;
  v_sigs text[];
  v_gone text[];
  v_keys text[];
  v_out jsonb := '[]'::jsonb;
begin
  select wm.workspace_id into v_ws from public.app_workspace_members wm where wm.user_id = auth.uid() and wm.role = 'owner' order by wm.workspace_id limit 1;
  if v_ws is null or not private.app_workspace_has_feature(v_ws, 'full_app') then
    raise exception 'PHOTO_DESC_DENIED' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'PHOTO_DESC_INPUT_INVALID' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 50 or exists (select 1 from jsonb_array_elements(p_items) e where case
       when jsonb_typeof(e) <> 'object' then true
       when jsonb_typeof(e -> 'keys') is distinct from 'array' or jsonb_typeof(e -> 'sigs') is distinct from 'array'
         or jsonb_typeof(e -> 't') is distinct from 'string' or jsonb_typeof(e -> 'n') is distinct from 'number' then true
       else jsonb_array_length(e -> 'keys') not between 1 and 20 or jsonb_array_length(e -> 'sigs') > 8
         or char_length(e ->> 't') > 500 or e ->> 'n' !~ '^[0-9]{1,3}$'
         or exists (select 1 from jsonb_array_elements_text(e -> 'keys') k where k !~ '^(phone|onedrive)[|].' or char_length(split_part(k, '|', 1)) + 301 < char_length(k))
         or exists (select 1 from jsonb_array_elements_text(e -> 'sigs') g where g !~ '^[0-9a-f]{32}$') end) then
    raise exception 'PHOTO_DESC_INPUT_INVALID' using errcode = '22023';
  end if;
  -- 두 기기가 함께 저장해도 차례대로.
  perform pg_advisory_xact_lock(hashtextextended('photo_desc:' || v_ws::text, 0));

  -- 먼저 모두 견준다: 화면이 본 뒤 다른 곳에서 바뀐 사진이 하나라도 있으면 아무것도 쓰지 않는다.
  for v_i in 0 .. jsonb_array_length(p_items) - 1 loop
    v_it := p_items -> v_i;
    v_keys := array(select jsonb_array_elements_text(v_it -> 'keys'));
    v_sigs := array(select jsonb_array_elements_text(v_it -> 'sigs'));
    v_day := (v_it ->> 'd')::date;
    select count(*), max(d.updated_at) into v_n, v_at from public.app_photo_descs d
     where d.workspace_id = v_ws and (d.source || '|' || d.item_key = any (v_keys) or (d.photo_sigs && v_sigs and (d.taken_day is null or v_day is null or d.taken_day = v_day)));
    if v_n <> (v_it ->> 'n')::integer or v_at is distinct from (v_it ->> 'at')::timestamptz then
      return jsonb_build_object('changed', true);
    end if;
  end loop;

  -- 같은 사진의 줄을 모두 걷고 한 줄만 남긴다(첫 열쇠). 지문은 이어받아, 폰에서 쓴 글을 PC에서 고쳐도 폰에서 계속 찾힌다.
  for v_i in 0 .. jsonb_array_length(p_items) - 1 loop
    v_it := p_items -> v_i;
    v_keys := array(select jsonb_array_elements_text(v_it -> 'keys'));
    v_sigs := array(select jsonb_array_elements_text(v_it -> 'sigs'));
    v_day := (v_it ->> 'd')::date;
    with gone as (
      delete from public.app_photo_descs d
       where d.workspace_id = v_ws and (d.source || '|' || d.item_key = any (v_keys) or (d.photo_sigs && v_sigs and (d.taken_day is null or v_day is null or d.taken_day = v_day)))
      returning d.photo_sigs, d.taken_day
    )
    select coalesce(array_agg(distinct s.g), '{}'), coalesce(v_day, (select max(x.taken_day) from gone x))
      into v_gone, v_day from gone g cross join unnest(g.photo_sigs) s(g);
    v_at := null;
    if v_it ->> 't' <> '' then
      v_sigs := (array(select distinct s.g from unnest(v_sigs) s(g)) || array(select s.g from unnest(v_gone) s(g) where s.g <> all (v_sigs)))[1:8];
      insert into public.app_photo_descs (workspace_id, source, item_key, body, photo_sigs, taken_day)
      values (v_ws, split_part(v_keys[1], '|', 1), substr(v_keys[1], strpos(v_keys[1], '|') + 1), v_it ->> 't', v_sigs, v_day)
      returning updated_at into v_at;
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('at', v_at, 'sigs', to_jsonb(v_sigs)));
  end loop;
  return jsonb_build_object('items', v_out);
end
$$;
revoke all on function public.app_photo_desc_save(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_desc_save(jsonb) to authenticated;

create or replace function public.app_photo_find(p_words text[], p_from date, p_to date, p_limit integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_words text[];
  v_n integer;
  v_limit integer := coalesce(p_limit, 2000);
  v_ws uuid[];
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'PHOTO_FIND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_words), 0) > 10
     or exists (select 1 from unnest(p_words) x where x is null or char_length(btrim(x)) > 30 or x ~ '[[:cntrl:]]')
     or v_limit < 1 or v_limit > 2000
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception 'PHOTO_FIND_INPUT_INVALID' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct lower(btrim(x))), '{}'::text[]) into v_words
    from unnest(p_words) x where btrim(x) <> '';
  v_n := cardinality(v_words);
  if v_n = 0 and p_from is null and p_to is null then
    raise exception 'PHOTO_FIND_INPUT_INVALID' using errcode = '22023';
  end if;
  -- 부른 사람이 주인인 작업공간(자기 줄만 읽힌다). 없으면 빈 결과.
  select coalesce(array_agg(wm.workspace_id), '{}'::uuid[]) into v_ws
    from public.app_workspace_members wm
   where wm.user_id = auth.uid() and wm.role = 'owner';

  with q as (
    select x as w, x || chr(1114111) as hi, replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') as p from unnest(v_words) x
  ), notes as materialized (
    -- 설명은 글 가운데도 찾는다(손으로 쓴 글이라 줄이 적어 색인 없이 훑는다).
    select ds.source, ds.item_key, ds.taken_day, ds.photo_sigs, q.w
      from public.app_photo_descs ds join q on lower(ds.body) like '%' || q.p || '%' where ds.workspace_id = any(v_ws)
  ), hits as (
    -- 낱말마다 그 낱말로 시작하는 줄만 색인으로 읽는다(lateral + offset 0: 낱말마다 따로 돌게 해, 묶어 둔 계획(generic plan)에서도 표를 통째로 읽지 않게).
    select pw.source, pw.item_key, pw.taken_day, q.w, 'word' as why
      from q cross join lateral (
        select x.source, x.item_key, x.taken_day from public.app_photo_words x
         where x.workspace_id = any(v_ws) and x.hidden_at is null
           and x.word_key ~>=~ q.w and x.word_key ~<~ q.hi and x.word_key like q.p || '%' and public.app_photo_word_shown(x)
        offset 0) pw
    union all
    select ti.source, ti.item_key, ti.taken_day, q.w, 'album'
      from public.app_photo_tags tg join q on lower(tg.name) like '%' || q.p || '%'
      join public.app_photo_tag_items ti on ti.tag_id = tg.id and ti.workspace_id = tg.workspace_id
     where tg.workspace_id = any(v_ws)
    union all
    select n.source, n.item_key, n.taken_day, n.w, 'desc' from notes n
    union all
    -- 폰에서 쓴 설명은 같은 파일인 원드라이브 사진으로도 나온다(PC에는 폰 사진이 없다).
    select 'onedrive', t.item_key, t.taken_day, n.w, 'desc'
      from private.app_photo_desc_drive(array(select distinct s.g from notes n cross join unnest(n.photo_sigs) s(g) where n.source = 'phone'),
                                        array(select distinct n.taken_day from notes n where n.source = 'phone' and n.taken_day is not null)) t
      join notes n on n.source = 'phone' and n.taken_day = t.taken_day and t.sig = any (n.photo_sigs)
    union all
    select pw.source, pw.item_key, pw.taken_day, null, 'date'
      from public.app_photo_words pw where v_n = 0 and pw.workspace_id = any(v_ws) and pw.hidden_at is null
    union all
    select ti.source, ti.item_key, ti.taken_day, null, 'date'
      from public.app_photo_tag_items ti where v_n = 0 and ti.workspace_id = any(v_ws)
    union all
    select ds.source, ds.item_key, ds.taken_day, null, 'date'
      from public.app_photo_descs ds where v_n = 0 and ds.workspace_id = any(v_ws)
  ), photos as (
    select h.source, h.item_key, max(h.taken_day) as d,
           case when bool_or(h.why = 'word') then 'word' when bool_or(h.why = 'album') then 'album' when bool_or(h.why = 'desc') then 'desc' else 'date' end as why
      from hits h
     group by h.source, h.item_key
    having count(distinct h.w) = v_n
  ), picked as (
    select * from photos ph
     where (p_from is null or ph.d >= p_from) and (p_to is null or ph.d <= p_to)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('s', z.source, 'k', z.item_key, 'd', z.d, 'w', z.why)
                                        order by z.d desc nulls last, z.source, z.item_key)
                         from (select * from picked order by d desc nulls last, source, item_key limit v_limit) z), '[]'::jsonb),
    'more', (select count(*) from picked) > v_limit)
    into v_out;
  return v_out;
end
$$;
revoke all on function public.app_photo_find(text[], date, date, integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_find(text[], date, date, integer) to authenticated;

do $$
begin
  if not (exists (select 1 from pg_class c where c.oid = to_regclass('public.app_photo_descs') and c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'delete') and not has_table_privilege('authenticated', c.oid, 'insert,update,truncate,references,trigger') and not has_any_column_privilege('authenticated', c.oid, 'update') and has_column_privilege('authenticated', c.oid, 'body', 'insert') and not has_column_privilege('authenticated', c.oid, 'updated_at', 'insert')) and (select count(*) from pg_policy where polrelid = to_regclass('public.app_photo_descs') and polroles = array[to_regrole('authenticated')::oid] and pg_get_expr(coalesce(polqual, polwithcheck), polrelid) ~ 'app_my_owner_workspaces') = 3 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_photo_descs')) = 3)
     or not (to_regclass('public.app_photo_descs') is not null and not exists (select 1 from unnest(array['anon', 'service_role']) r where has_table_privilege(r, to_regclass('public.app_photo_descs'), 'select,insert,update,delete,truncate,references,trigger') or has_any_column_privilege(r, to_regclass('public.app_photo_descs'), 'select,insert,update,references')))
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_desc_save(jsonb)') and md5(p.prosrc) = '02c10962c576f098e8cdc61fb47b8efa' and not p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=') and exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_photo_desc_drive(text[],date[])') and md5(p.prosrc) = '41fbcb559b5b6c564e9c19e51383fdcf' and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = 'd97db46191f0b64cfaaa953ebd9e7447' and not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')) then
    raise exception 'PHOTO_DESCS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270221000000', 'photo_descs', array['#5643: app_photo_descs (hand-written description for phone and OneDrive photos, owner RLS, writes need full_app), app_photo_desc_save, private.app_photo_desc_drive; app_photo_find also matches descriptions']);
commit;
