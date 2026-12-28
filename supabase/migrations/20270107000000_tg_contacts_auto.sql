begin;
-- TGSEND2 텔레그램 연락처를 하루 한 번 저절로 주소록에(12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.7절).
--   명단 검사·견주기·넣기는 [텔레그램 연락처 모두 가져오기](20270106000000)와 같은 몸통 하나를 쓴다.
--   1) public.app_tg_contact_auto  — 작업공간마다 한 줄: 마지막으로 해 본 때·끝낸 때·넣은 수·자리가 모자라 못 넣은 수. 이름·번호 없음.
--      public.app_tg_contact_gone  — 휴지통에서 30일 지나 완전히 지운 사람의 텔레그램 번호만. 저절로 넣기가 지운 사람을 되살리지 않게.
--      둘 다 RLS 켬·정책 없음·API 역할 표 권한 없음(함수로만).
--   2) private.app_tg_import_rows_ok·_sort·_add — 앞 판 app_tg_app_import_put·app_tg_contact_app_import에서 꺼낸 공통 몸통(어떤 API 역할도 못 부름).
--      그 두 함수는 같은 이름·인자·보안·권한·답으로 공통 몸통을 부르게 바꾼다(앞 원문 md5 확인 뒤).
--   3) private.app_tg_contacts_trash_purge() — 지우는 조건은 글자 그대로, 지운 사람의 번호를 1)에 적는 것만 더한다.
--   4) private.app_tg_contacts_auto_next() — 지금 차례인 작업공간 하나. 연결된 지 10분 지남·기능 켬·보내는 중 아님·오늘(서울 05시 기준) 아직 안 해 봄(새로 연결했으면 바로, 다만 1시간에 한 번까지).
--   5) public.app_tg_app_auto_open()·app_tg_app_auto_put(uuid,jsonb) — Edge(서버 키)만. 사용자·작업공간을 받지 않는다: open이 정하고, put은 open이 준 한 번짜리 번호만 받는다(10분).
--      새 줄은 created_via 'auto', trusted_at 지금 + 24시간(24시간 동안 WORK ON+에서 [보내기]). 자리가 모자라면 한 명도 넣지 않고 수만 적는다.
--   6) public.app_tg_contacts_auto_state() — 일반 로그인 주인만(위임 열쇠 거절). 화면 한 줄에 쓸 때·수.
--   7) app_tg_contacts_via_check에 'auto' 하나 더함(표 다시 쓰기 없음, 최대 몇천 줄 확인).
-- 예약은 여기 없다(20270107001000_tg_contacts_auto_cron, SQL Editor). 이 파일만 적용하면 아무것도 저절로 돌지 않는다.
-- 안 하는 것: 있는 줄 고치기·지우기, 휴지통 되살리기, 정책·RLS·기존 권한 바꾸기, 보내기 상한·확인 등급·초안 함수, anon·PUBLIC 권한, rtw 객체.
-- 짝: docs/20270107000000_tg_contacts_auto.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270107000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20270106000000' and name = 'tg_contacts_import')
           or (version = '20270106001000' and name = 'tg_find_read_limit') or (version = '20261227130000' and name = 'tg_contacts_trash_purge')) <> 3
     or to_regprocedure('private.app_tg_contacts_max()') is null or to_regprocedure('private.app_tg_send_user_ws(uuid)') is null
     or to_regprocedure('private.app_tg_send_my_ws()') is null or to_regprocedure('private.app_tg_send_ready(uuid,boolean)') is null
     or to_regclass('public.app_tg_send_sessions') is null or to_regclass('public.app_tg_sends') is null
     or (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)') and md5(p.prosrc) = '5ad5bd60ce0f2b436767bca8be40a345' and p.prosecdef) or
           (p.oid = to_regprocedure('public.app_tg_contact_app_import(uuid)') and md5(p.prosrc) = '6a698b21e93d7abd67d3f6611a28b483' and p.prosecdef) or
           (p.oid = to_regprocedure('private.app_tg_contacts_trash_purge()') and md5(p.prosrc) = '1b78a2da2cc496e16266ac45b5a47d90' and not p.prosecdef))) <> 3
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_tg_contacts') and c.conname = 'app_tg_contacts_via_check' and c.convalidated
           and pg_get_constraintdef(c.oid) like '%''chat''%' and pg_get_constraintdef(c.oid) like '%''app''%') <> 1
     or (to_regclass('public.app_tg_contact_auto') is not null or to_regclass('public.app_tg_contact_gone') is not null)
     or exists (select 1 from unnest(array[to_regprocedure('private.app_tg_import_rows_ok(jsonb)'), to_regprocedure('private.app_tg_import_sort(uuid,jsonb,boolean)'), to_regprocedure('private.app_tg_import_add(uuid,jsonb,text,timestamptz)'), to_regprocedure('private.app_tg_contacts_auto_next()'), to_regprocedure('public.app_tg_app_auto_open()'), to_regprocedure('public.app_tg_app_auto_put(uuid,jsonb)'), to_regprocedure('public.app_tg_contacts_auto_state()')]::oid[]) o where o is not null) then
    raise exception 'TG_CONTACTS_AUTO_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 표 둘.
create table public.app_tg_contact_auto (
  workspace_id uuid primary key references public.app_workspaces(id) on delete cascade,
  run_id uuid,
  tried_at timestamptz not null,
  done_at timestamptz,
  added integer not null default 0,
  no_room integer not null default 0,
  constraint app_tg_contact_auto_count_check check (added >= 0 and no_room >= 0 and (added = 0 or no_room = 0))
);
alter table public.app_tg_contact_auto enable row level security;
revoke all on table public.app_tg_contact_auto from public, anon, authenticated, service_role;

create table public.app_tg_contact_gone (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  peer_id bigint not null,
  gone_at timestamptz not null default now(),
  constraint app_tg_contact_gone_pkey primary key (workspace_id, peer_id)
);
alter table public.app_tg_contact_gone enable row level security;
revoke all on table public.app_tg_contact_gone from public, anon, authenticated, service_role;

-- 7) 넣은 길 'auto'.
alter table public.app_tg_contacts drop constraint app_tg_contacts_via_check;
alter table public.app_tg_contacts add constraint app_tg_contacts_via_check check (created_via in ('chat', 'app', 'auto'));

-- 2) 공통 몸통: 명단 모양 검사 → 견주기 → 넣기.
create function private.app_tg_import_rows_ok(p_rows jsonb)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select not (pg_catalog.jsonb_typeof(p_rows) is distinct from 'array' or pg_catalog.jsonb_array_length(p_rows) > 10000
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_rows) e
                 where pg_catalog.jsonb_typeof(e) <> 'object'
                    or exists (select 1 from pg_catalog.jsonb_object_keys(e) k where k not in ('user_id', 'access_hash', 'name', 'username'))
                    or pg_catalog.jsonb_typeof(e -> 'user_id') is distinct from 'string' or (e ->> 'user_id') !~ '^[1-9][0-9]{0,15}$'
                    or (e ? 'access_hash' and pg_catalog.jsonb_typeof(e -> 'access_hash') <> 'null'
                        and (pg_catalog.jsonb_typeof(e -> 'access_hash') <> 'string' or (e ->> 'access_hash') !~ '^-?[0-9]{1,19}$'
                             or (e ->> 'access_hash')::numeric not between -9223372036854775808 and 9223372036854775807))
                    or (e ? 'name' and pg_catalog.jsonb_typeof(e -> 'name') <> 'null'
                        and (pg_catalog.jsonb_typeof(e -> 'name') <> 'string' or pg_catalog.char_length(e ->> 'name') > 128
                             or pg_catalog.btrim(e ->> 'name') = '' or (e ->> 'name') <> pg_catalog.btrim(e ->> 'name') or (e ->> 'name') ~ '[\x01-\x1f\x7f]'))
                    or (e ? 'username' and pg_catalog.jsonb_typeof(e -> 'username') <> 'null'
                        and (pg_catalog.jsonb_typeof(e -> 'username') <> 'string' or (e ->> 'username') !~ '^[A-Za-z0-9_]{4,32}$')))
     or (select pg_catalog.count(distinct e ->> 'user_id') from pg_catalog.jsonb_array_elements(p_rows) e) <> pg_catalog.jsonb_array_length(p_rows))
$$;
revoke all on function private.app_tg_import_rows_ok(jsonb) from public, anon, authenticated, service_role;

create function private.app_tg_import_sort(p_ws uuid, p_rows jsonb, p_auto boolean)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_total integer;
  v_already integer;
  v_trashed integer;
  v_unnamed integer;
  v_fresh integer;
  v_room integer;
  v_people jsonb;
begin
  -- 줄이 있는지와 완전히 지운 사람인지를 한 문장에서 본다(휴지통 비우기와 겹쳐도 지운 사람이 새 사람으로 보이는 틈이 없게).
  with r as (select e, (e ->> 'user_id')::bigint as uid, e ->> 'name' as nm from pg_catalog.jsonb_array_elements(p_rows) e),
  m as (select r.e, r.nm, c.id is not null as here, c.deleted_at is not null or (c.id is null and p_auto and g.peer_id is not null) as gone from r
          left join public.app_tg_contacts c on c.workspace_id = p_ws and c.peer_kind = 'user' and c.peer_id = r.uid
          left join public.app_tg_contact_gone g on g.workspace_id = p_ws and g.peer_id = r.uid)
  select pg_catalog.count(*), pg_catalog.count(*) filter (where m.here and not m.gone), pg_catalog.count(*) filter (where m.gone),
         pg_catalog.count(*) filter (where not m.here and not m.gone and m.nm is null), pg_catalog.count(*) filter (where not m.here and not m.gone and m.nm is not null),
         pg_catalog.jsonb_agg(m.e) filter (where not m.here and not m.gone and m.nm is not null)
    into v_total, v_already, v_trashed, v_unnamed, v_fresh, v_people
    from m;
  v_room := greatest(0, private.app_tg_contacts_max()
    - (select pg_catalog.count(*)::integer from public.app_tg_contacts c where c.workspace_id = p_ws and c.deleted_at is null));
  return pg_catalog.jsonb_build_object('people', case when v_fresh > 0 and v_fresh <= v_room then v_people end,
    'counts', pg_catalog.jsonb_build_object('total', v_total, 'already', v_already, 'trashed', v_trashed, 'unnamed', v_unnamed, 'fresh', v_fresh,
      'room', v_room, 'max', private.app_tg_contacts_max()));
end
$$;
revoke all on function private.app_tg_import_sort(uuid, jsonb, boolean) from public, anon, authenticated, service_role;

create function private.app_tg_import_add(p_ws uuid, p_people jsonb, p_via text, p_trusted timestamptz)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_fresh integer;
  v_added integer;
begin
  -- 모든 넣기([+ 사람]·[+ 단체방]·Claude 저장·모두 가져오기·저절로)가 같은 자물쇠로 줄을 선다.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_app_add:' || p_ws::text, 0));
  select pg_catalog.count(*)::integer into v_fresh from pg_catalog.jsonb_array_elements(p_people) e
   where not exists (select 1 from public.app_tg_contacts c where c.workspace_id = p_ws and c.peer_kind = 'user' and c.peer_id = (e ->> 'user_id')::bigint);
  if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = p_ws and c.deleted_at is null) + v_fresh > private.app_tg_contacts_max() then
    raise exception using errcode = 'PT429', message = 'TOO_MANY';
  end if;
  insert into public.app_tg_contacts(workspace_id, kind, name, peer_kind, peer_id, access_hash, tg_name, tg_username, created_via, trusted_at)
  select p_ws, 'person', pg_catalog.btrim(pg_catalog.left(e ->> 'name', 64)), 'user', (e ->> 'user_id')::bigint, (e ->> 'access_hash')::numeric::bigint,
         e ->> 'name', e ->> 'username', p_via, p_trusted
    from pg_catalog.jsonb_array_elements(p_people) e
  on conflict (workspace_id, peer_kind, peer_id) where peer_id is not null do nothing;
  get diagnostics v_added = row_count;
  return v_added;
end
$$;
revoke all on function private.app_tg_import_add(uuid, jsonb, text, timestamptz) from public, anon, authenticated, service_role;

create or replace function public.app_tg_app_import_put(p_user uuid, p_import uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_tg_send_user_ws(p_user);
  v_sorted jsonb;
  v_people jsonb;
  v_counts jsonb;
begin
  if v_ws is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if private.app_tg_import_rows_ok(p_rows) is not true then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- 방금 연 내 미리 보기 하나에 한 번만.
  perform 1 from public.app_tg_contact_imports i
   where i.id = p_import and i.workspace_id = v_ws and i.counts is null and i.created_at > pg_catalog.now() - interval '10 minutes' for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- 넣을 사람이 없거나 자리가 모자라면 명단(people)이 비어 온다(확인할 것이 없다).
  v_sorted := private.app_tg_import_sort(v_ws, p_rows, false);
  v_people := nullif(v_sorted -> 'people', 'null'::jsonb);
  v_counts := v_sorted -> 'counts';
  update public.app_tg_contact_imports i set people = null where i.workspace_id = v_ws and i.id <> p_import and i.people is not null;
  update public.app_tg_contact_imports i set people = v_people, counts = v_counts where i.id = p_import;
  return v_counts || pg_catalog.jsonb_build_object('ok', true, 'import_id', case when v_people is not null then p_import end);
end
$$;revoke all on function public.app_tg_app_import_put(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_import_put(uuid, uuid, jsonb) to service_role;

create or replace function public.app_tg_contact_app_import(p_import uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_row public.app_tg_contact_imports%rowtype;
  v_added integer;
  v_result jsonb;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := private.app_tg_send_my_ws();
  if v_ws is null or private.app_tg_send_ready(v_ws, false) <> 'ok' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_import is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_app_add:' || v_ws::text, 0));
  select i.* into v_row from public.app_tg_contact_imports i where i.id = p_import and i.workspace_id = v_ws for update;
  -- 두 번 누름·답을 못 받고 다시 누름: 처음 답을 그대로.
  if v_row.saved_at is not null then
    return v_row.result;
  end if;
  if v_row.id is null or v_row.people is null or v_row.created_at <= pg_catalog.now() - interval '60 minutes' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- 미리 보기 뒤에 바뀌었을 수 있으니 넣기 직전에 다시 센다(공통 몸통).
  v_added := private.app_tg_import_add(v_ws, v_row.people, 'app', pg_catalog.now());
  v_result := pg_catalog.jsonb_build_object('ok', true, 'added', v_added, 'skipped', pg_catalog.jsonb_array_length(v_row.people) - v_added);
  update public.app_tg_contact_imports i set people = null, saved_at = pg_catalog.now(), result = v_result where i.id = p_import;
  return v_result;
end
$$;revoke all on function public.app_tg_contact_app_import(uuid) from public, anon, service_role;
grant execute on function public.app_tg_contact_app_import(uuid) to authenticated;

-- 3) 휴지통 비우기: 지우는 조건은 그대로.
create or replace function private.app_tg_contacts_trash_purge()
returns integer
language plpgsql
security invoker
set search_path = ''
as $purge$
declare
  v_n integer;
  v_ids uuid[];
begin
  v_ids := array(select x.id from public.app_tg_contacts x
                   where x.deleted_at is not null and x.deleted_at < pg_catalog.now() - interval '30 days'
                     -- deleted_at은 화면(기기 시각)이 넣는다. 기기 날짜가 틀려도 서버 시각(updated_at, 바뀔 때마다 트리거가 올림)으로 30일이 지나야 지운다.
                     and x.updated_at < pg_catalog.now() - interval '30 days'
                   order by x.deleted_at, x.id limit 500 for update skip locked);
  -- 완전히 지우는 사람은 번호만 적어 둔다(이름 없음): 텔레그램 연락처에 남아 있어도 저절로 넣기가 다시 넣지 않게.
  insert into public.app_tg_contact_gone(workspace_id, peer_id)
  select c.workspace_id, c.peer_id from public.app_tg_contacts c where c.id = any (v_ids) and c.peer_kind = 'user'
  on conflict do nothing;
  delete from public.app_tg_contacts c where c.id = any (v_ids);
  get diagnostics v_n = row_count;
  return v_n;
end
$purge$;revoke all on function private.app_tg_contacts_trash_purge() from public, anon, authenticated, service_role;

-- 4) 지금 차례인 작업공간 하나(예약의 '할 일 있나'와 open이 함께 본다).
create function private.app_tg_contacts_auto_next()
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select s.workspace_id
    from public.app_tg_send_sessions s
    left join public.app_tg_contact_auto a on a.workspace_id = s.workspace_id
   where s.status = 'connected' and s.connected_at <= pg_catalog.now() - interval '10 minutes'
     and exists (select 1 from public.app_workspace_members m
                  where m.workspace_id = s.workspace_id and m.role = 'owner' and private.app_tg_send_user_ws(m.user_id) = s.workspace_id)
     -- 보내는 중에는 같은 연결을 하나 더 열지 않는다(오래 멈춘 일은 치지 않음).
     and not exists (select 1 from public.app_tg_sends j
                      where j.workspace_id = s.workspace_id and j.status in ('queued', 'sending') and coalesce(j.claimed_at, j.created_at) > pg_catalog.now() - interval '15 minutes')
     and (a.workspace_id is null
          or (a.tried_at < pg_catalog.now() - interval '1 hour'
              and (a.tried_at < s.connected_at
                   or a.tried_at < (pg_catalog.date_trunc('day', (pg_catalog.now() at time zone 'Asia/Seoul') - interval '5 hours') + interval '5 hours') at time zone 'Asia/Seoul')))
   order by a.tried_at nulls first, s.workspace_id
   limit 1
$$;
revoke all on function private.app_tg_contacts_auto_next() from public, anon, authenticated, service_role;

-- 5) 열기: 텔레그램을 부르기 전에 '해 봤음'부터 적는다 — 실패해도 다음 날까지 다시 부르지 않는다.
create function public.app_tg_app_auto_open()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_run uuid := gen_random_uuid();
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_app_auto_open', 0));
  v_ws := private.app_tg_contacts_auto_next();
  if v_ws is null then
    return pg_catalog.jsonb_build_object('run_id', null);
  end if;
  insert into public.app_tg_contact_auto(workspace_id, tried_at) values (v_ws, pg_catalog.now()) on conflict (workspace_id) do nothing;
  update public.app_tg_contact_auto a set run_id = v_run, tried_at = pg_catalog.now() where a.workspace_id = v_ws;
  return pg_catalog.jsonb_build_object('run_id', v_run, 'workspace_id', v_ws,
    'session_ct', (select s.session_ct from public.app_tg_send_sessions s where s.workspace_id = v_ws));
end
$$;
revoke all on function public.app_tg_app_auto_open() from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_auto_open() to service_role;

create function public.app_tg_app_auto_put(p_run uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_sorted jsonb;
  v_added integer := 0;
  v_no_room integer := 0;
begin
  if private.app_tg_import_rows_ok(p_rows) is not true then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- 연 뒤에 끊거나 다시 연결했으면(다른 계정일 수 있음) 넣지 않는다.
  select a.workspace_id into v_ws from public.app_tg_contact_auto a
    join public.app_tg_send_sessions s on s.workspace_id = a.workspace_id and s.status = 'connected' and s.connected_at <= a.tried_at
   where a.run_id = p_run and a.tried_at > pg_catalog.now() - interval '10 minutes'
     and exists (select 1 from public.app_workspace_members m
                  where m.workspace_id = a.workspace_id and m.role = 'owner' and private.app_tg_send_user_ws(m.user_id) = a.workspace_id)
     for update of a;
  if v_ws is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- 견주기와 넣기 사이에 다른 넣기가 끼지 않게 먼저 줄을 선다(넣기 몸통도 같은 자물쇠).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_app_add:' || v_ws::text, 0));
  v_sorted := private.app_tg_import_sort(v_ws, p_rows, true);
  if (v_sorted -> 'counts' ->> 'fresh')::integer > (v_sorted -> 'counts' ->> 'room')::integer then
    v_no_room := (v_sorted -> 'counts' ->> 'fresh')::integer;
  elsif pg_catalog.jsonb_typeof(v_sorted -> 'people') = 'array' then
    v_added := private.app_tg_import_add(v_ws, v_sorted -> 'people', 'auto', pg_catalog.now() + interval '24 hours');
  end if;
  update public.app_tg_contact_auto a set run_id = null, done_at = pg_catalog.now(), added = v_added, no_room = v_no_room where a.workspace_id = v_ws;
  return pg_catalog.jsonb_build_object('ok', true, 'added', v_added, 'no_room', v_no_room);
end
$$;
revoke all on function public.app_tg_app_auto_put(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_auto_put(uuid, jsonb) to service_role;

-- 6) 화면 한 줄. 한 번도 못 했거나, 연결이 끊겼거나, 이틀 넘게 돌지 않았으면(예약을 껐음) null — 화면은 줄을 그리지 않는다.
create function public.app_tg_contacts_auto_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := private.app_tg_send_my_ws();
  if v_ws is null or private.app_tg_send_ready(v_ws, false) <> 'ok' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  return (select pg_catalog.jsonb_build_object('last_at', a.done_at, 'added', a.added, 'no_room', a.no_room, 'max', private.app_tg_contacts_max())
            from public.app_tg_contact_auto a
            join public.app_tg_send_sessions s on s.workspace_id = a.workspace_id and s.status = 'connected'
           where a.workspace_id = v_ws and a.done_at is not null and a.tried_at > pg_catalog.now() - interval '2 days');
end
$$;
revoke all on function public.app_tg_contacts_auto_state() from public, anon, service_role;
grant execute on function public.app_tg_contacts_auto_state() to authenticated;

-- 사후 확인: 어긋나면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)') and md5(p.prosrc) = 'a5b0c3e3f1bd32a5195755f8d65e6f6f' and p.prosecdef) or
           (p.oid = to_regprocedure('public.app_tg_contact_app_import(uuid)') and md5(p.prosrc) = 'a5fe7dc5ba5b9d28b4d6c263f4ee8358' and p.prosecdef) or
           (p.oid = to_regprocedure('private.app_tg_contacts_trash_purge()') and md5(p.prosrc) = '03e1b13b6ac86e9559641b4202c99737' and not p.prosecdef))) <> 3
     or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_tg_app_auto_open()'), to_regprocedure('public.app_tg_app_auto_put(uuid,jsonb)'), to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) <> 3
     or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_tg_contacts_auto_state()'), to_regprocedure('public.app_tg_contact_app_import(uuid)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 2
     or (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_tg_import_rows_ok(jsonb)'), to_regprocedure('private.app_tg_import_sort(uuid,jsonb,boolean)'),
             to_regprocedure('private.app_tg_import_add(uuid,jsonb,text,timestamptz)'), to_regprocedure('private.app_tg_contacts_auto_next()'), to_regprocedure('private.app_tg_contacts_trash_purge()'))
           and not p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) <> 5
     or (select count(*) from pg_class c where c.oid in (to_regclass('public.app_tg_contact_auto'), to_regclass('public.app_tg_contact_gone')) and c.relrowsecurity
           and not exists (select 1 from pg_policy where polrelid = c.oid)
           and not has_table_privilege('anon', c.oid, 'select,insert,update,delete') and not has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')
           and not has_table_privilege('service_role', c.oid, 'select,insert,update,delete')) <> 2
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_tg_contacts') and c.conname = 'app_tg_contacts_via_check' and c.convalidated
           and pg_get_constraintdef(c.oid) like '%''chat''%' and pg_get_constraintdef(c.oid) like '%''app''%' and pg_get_constraintdef(c.oid) like '%''auto''%') <> 1 then
    raise exception 'TG_CONTACTS_AUTO_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270107000000', 'tg_contacts_auto', array['TGSEND2 daily automatic import of Telegram contacts (no job here): shared private bodies app_tg_import_rows_ok, app_tg_import_sort, app_tg_import_add taken out of app_tg_app_import_put and app_tg_contact_app_import (same names, signatures, security, grants and answers); new RLS tables app_tg_contact_auto (last run numbers) and app_tg_contact_gone (Telegram ids of people purged from the trash, never brought back automatically), no policy and no API-role table privilege; app_tg_contacts_trash_purge also notes those ids, same delete condition; service_role-only app_tg_app_auto_open and app_tg_app_auto_put (the server picks the workspace, one-time run id, insert only, 24 hour new-row rule, nobody when over the cap); app_tg_contacts_auto_state for the signed-in owner only (delegated tokens refused); created_via check also allows auto; no policy change, no anon or PUBLIC grant']);
commit;
