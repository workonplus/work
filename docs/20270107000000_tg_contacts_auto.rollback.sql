begin;
-- 20270107000000_tg_contacts_auto의 짝 되돌리기. SQL Editor 새 쿼리 창(폰 경로 C) 전용.
-- ★ 저절로 넣기만 끄려면 이것이 아니라 docs/20270107001000_tg_contacts_auto_cron.rollback.sql만 실행한다(자료·단추 그대로).
-- 차례: 예약(20270107001000)을 먼저 되돌린다 — 남아 있으면 멈춘다. 앞 단계 20270106000000까지 되돌리려면 이 파일이 먼저다(공통 몸통이 그 함수들을 쓴다). Edge tg-send는 그대로 두어도 된다(예약 입구를 부르는 곳이 없음).
-- 되돌리는 것: 새 함수 일곱, 표 둘(마지막 때·수, 완전히 지운 사람의 번호), 함수 셋을 앞 판 원문으로, 기록 1행.
-- 되돌리지 않는 것: 이미 들어온 주소록 줄은 하나도 지우거나 고치지 않는다. 저절로 들어온 줄('auto')이 있으면 넣은 길 검사도 넓힌 채 둔다(다시 적용할 수 있음).
-- 알아 둘 것: 완전히 지운 사람의 번호 기록이 없어지므로, 되돌렸다가 다시 켜면 그 사람들이 새 사람으로 다시 들어올 수 있다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270107000000' and name = 'tg_contacts_auto') <> 1 then
    raise exception 'TG_CONTACTS_AUTO_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270107001000') then
    raise exception 'TG_CONTACTS_AUTO_ROLLBACK_BLOCKED: roll back 20270107001000 first';
  end if;
  if (select count(*) from pg_proc p where (p.oid = to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)') and md5(p.prosrc) = 'a5b0c3e3f1bd32a5195755f8d65e6f6f' and p.prosecdef) or
           (p.oid = to_regprocedure('public.app_tg_contact_app_import(uuid)') and md5(p.prosrc) = 'a5fe7dc5ba5b9d28b4d6c263f4ee8358' and p.prosecdef) or
           (p.oid = to_regprocedure('private.app_tg_contacts_trash_purge()') and md5(p.prosrc) = '03e1b13b6ac86e9559641b4202c99737' and not p.prosecdef)) <> 3 then
    raise exception 'TG_CONTACTS_AUTO_ROLLBACK_BLOCKED: a function was replaced again by a later migration';
  end if;
  if not exists (select 1 from public.app_tg_contacts where created_via = 'auto') then
    alter table public.app_tg_contacts drop constraint app_tg_contacts_via_check;
    alter table public.app_tg_contacts add constraint app_tg_contacts_via_check check (created_via in ('chat', 'app'));
  end if;
end
$$;

create or replace function public.app_tg_app_import_put(p_user uuid, p_import uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_tg_send_user_ws(p_user);
  v_total integer;
  v_already integer;
  v_trashed integer;
  v_unnamed integer;
  v_fresh integer;
  v_room integer;
  v_people jsonb;
  v_counts jsonb;
begin
  if v_ws is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if pg_catalog.jsonb_typeof(p_rows) is distinct from 'array' or pg_catalog.jsonb_array_length(p_rows) > 10000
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
     or (select pg_catalog.count(distinct e ->> 'user_id') from pg_catalog.jsonb_array_elements(p_rows) e) <> pg_catalog.jsonb_array_length(p_rows) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- 방금 연 내 미리 보기 하나에 한 번만.
  perform 1 from public.app_tg_contact_imports i
   where i.id = p_import and i.workspace_id = v_ws and i.counts is null and i.created_at > pg_catalog.now() - interval '10 minutes' for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  with r as (select e, (e ->> 'user_id')::bigint as uid, e ->> 'name' as nm from pg_catalog.jsonb_array_elements(p_rows) e),
  m as (select r.e, r.nm, c.id as cid, c.deleted_at from r
          left join public.app_tg_contacts c on c.workspace_id = v_ws and c.peer_kind = 'user' and c.peer_id = r.uid)
  select pg_catalog.count(*), pg_catalog.count(*) filter (where m.cid is not null and m.deleted_at is null), pg_catalog.count(*) filter (where m.deleted_at is not null),
         pg_catalog.count(*) filter (where m.cid is null and m.nm is null), pg_catalog.count(*) filter (where m.cid is null and m.nm is not null),
         pg_catalog.jsonb_agg(m.e) filter (where m.cid is null and m.nm is not null)
    into v_total, v_already, v_trashed, v_unnamed, v_fresh, v_people
    from m;
  v_room := greatest(0, private.app_tg_contacts_max()
    - (select pg_catalog.count(*)::integer from public.app_tg_contacts c where c.workspace_id = v_ws and c.deleted_at is null));
  -- 넣을 사람이 없거나 자리가 모자라면 명단을 남기지 않는다(확인할 것이 없다).
  if v_fresh = 0 or v_fresh > v_room then
    v_people := null;
  end if;
  v_counts := pg_catalog.jsonb_build_object('total', v_total, 'already', v_already, 'trashed', v_trashed, 'unnamed', v_unnamed, 'fresh', v_fresh,
    'room', v_room, 'max', private.app_tg_contacts_max());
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
  v_fresh integer;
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
  -- 미리 보기 뒤에 바뀌었을 수 있으니 다시 센다.
  select pg_catalog.count(*)::integer into v_fresh from pg_catalog.jsonb_array_elements(v_row.people) e
   where not exists (select 1 from public.app_tg_contacts c where c.workspace_id = v_ws and c.peer_kind = 'user' and c.peer_id = (e ->> 'user_id')::bigint);
  if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = v_ws and c.deleted_at is null) + v_fresh > private.app_tg_contacts_max() then
    raise exception using errcode = 'PT429', message = 'TOO_MANY';
  end if;
  insert into public.app_tg_contacts(workspace_id, kind, name, peer_kind, peer_id, access_hash, tg_name, tg_username, created_via, trusted_at)
  select v_ws, 'person', pg_catalog.btrim(pg_catalog.left(e ->> 'name', 64)), 'user', (e ->> 'user_id')::bigint, (e ->> 'access_hash')::numeric::bigint,
         e ->> 'name', e ->> 'username', 'app', pg_catalog.now()
    from pg_catalog.jsonb_array_elements(v_row.people) e
  on conflict (workspace_id, peer_kind, peer_id) where peer_id is not null do nothing;
  get diagnostics v_added = row_count;
  v_result := pg_catalog.jsonb_build_object('ok', true, 'added', v_added, 'skipped', pg_catalog.jsonb_array_length(v_row.people) - v_added);
  update public.app_tg_contact_imports i set people = null, saved_at = pg_catalog.now(), result = v_result where i.id = p_import;
  return v_result;
end
$$;revoke all on function public.app_tg_contact_app_import(uuid) from public, anon, service_role;
grant execute on function public.app_tg_contact_app_import(uuid) to authenticated;

create or replace function private.app_tg_contacts_trash_purge()
returns integer
language plpgsql
security invoker
set search_path = ''
as $purge$
declare
  v_n integer;
begin
  delete from public.app_tg_contacts c
   where c.id in (select x.id from public.app_tg_contacts x
                   where x.deleted_at is not null and x.deleted_at < pg_catalog.now() - interval '30 days'
                     -- deleted_at은 화면(기기 시각)이 넣는다. 기기 날짜가 틀려도 서버 시각(updated_at, 바뀔 때마다 트리거가 올림)으로 30일이 지나야 지운다.
                     and x.updated_at < pg_catalog.now() - interval '30 days'
                   order by x.deleted_at, x.id limit 500 for update skip locked);
  get diagnostics v_n = row_count;
  return v_n;
end
$purge$;revoke all on function private.app_tg_contacts_trash_purge() from public, anon, authenticated, service_role;

drop function public.app_tg_contacts_auto_state();
drop function public.app_tg_app_auto_put(uuid, jsonb);
drop function public.app_tg_app_auto_open();
drop function private.app_tg_contacts_auto_next();
drop function private.app_tg_import_add(uuid, jsonb, text, timestamptz);
drop function private.app_tg_import_sort(uuid, jsonb, boolean);
drop function private.app_tg_import_rows_ok(jsonb);
drop table public.app_tg_contact_auto;
drop table public.app_tg_contact_gone;
delete from supabase_migrations.schema_migrations where version = '20270107000000' and name = 'tg_contacts_auto';
commit;
