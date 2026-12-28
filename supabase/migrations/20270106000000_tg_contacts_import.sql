begin;
-- TGSEND2 주소록 [텔레그램 연락처 모두 가져오기](12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.6절).
--   두 단계: ① Edge(서버 키)가 텔레그램 연락처를 읽어 '새로 넣을 사람'만 임시 표에 담고 숫자만 돌려준다 → ② 사람이 화면에서 확인하면 한 트랜잭션으로 저장.
--   1) private.app_tg_contacts_max()                       — 주소록 최대 줄 수(2,000, 휴지통 뺀 모든 줄) 한 곳. 넣는 함수 넷이 모두 이것을 본다.
--   2) public.app_tg_contact_imports                       — 임시 명단 표(미리 보기 한 번 = 한 줄). RLS 켬·정책 없음·API 역할 표 권한 없음(함수로만).
--        명단(people)은 저장하면 바로·새 미리 보기를 하면·60분 뒤 비운다. 숫자만 남은 줄은 25시간 뒤 지운다(횟수 셈·두 번 누름 답에 씀).
--        기존 후보 표(app_tg_send_candidates)에는 넣지 않는다 — 거기 있으면 Claude가 60분 동안 그 사람에게 초안을 만들 수 있다.
--   3) public.app_tg_app_import_open(uuid)                 — Edge(서버 키)만. 연결 세션과 이번 미리 보기 번호. 1시간 6번·하루 20번까지.
--   4) public.app_tg_app_import_put(uuid,uuid,jsonb)       — Edge(서버 키)만. 읽은 사람(10,000명까지)을 user_id로 견줘 숫자를 내고 새 사람만 담는다. 이름은 돌려주지 않는다.
--   5) public.app_tg_contact_app_import(uuid)              — 일반 로그인 주인만(위임 열쇠 거절). 60분 안의 내 명단만, 저장 직전 다시 셈, 최대를 넘으면 0명, 같은 명단은 한 번만.
--   6) private.app_tg_contact_imports_prune() + 예약 'web2_tg_imports_prune'(15분마다) — 저장하지 않은 명단을 비운다.
--   기존 넣기 함수 셋(app_tg_contact_save_core·app_tg_contact_app_add·app_tg_contact_app_add_group)은 '500' 글자만 1)로 바꾸고,
--     app_tg_contact_save_core(Claude 저장)의 새 줄 갈래에 화면 넣기와 같은 advisory lock 한 줄을 더한다. 그 밖은 글자 그대로(앞 원문 md5 확인 뒤).
-- 안 하는 것: 기존 표·칸·정책·RLS·표 권한·트리거·자료 변경, 이미 있는 주소록 줄 고치기, 휴지통 되살리기, 보내기 상한·확인 등급·app_tg_send_enqueue·초안 함수, anon·PUBLIC 권한, rtw 객체.
-- 짝: docs/20270106000000_tg_contacts_import.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270106000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261217140000' and name = 'tg_send_2_db')
           or (version = '20261219030000' and name = 'tg_contact_app_add') or (version = '20261227140000' and name = 'tg_group_add')) <> 3
     or to_regclass('public.app_tg_contacts') is null or to_regclass('public.app_tg_send_sessions') is null
     or to_regprocedure('private.app_tg_send_user_ws(uuid)') is null or to_regprocedure('private.app_tg_send_my_ws()') is null
     or to_regprocedure('private.app_tg_send_ready(uuid,boolean)') is null
     or (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('private.app_tg_contact_save_core(uuid,jsonb)') and md5(p.prosrc) = 'f534961137df13d8a2c00bb4109cb0af') or
           (p.oid = to_regprocedure('public.app_tg_contact_app_add(text)') and md5(p.prosrc) = '2a38d43f90d00986595dd5cb97f89477') or
           (p.oid = to_regprocedure('public.app_tg_contact_app_add_group(text,text)') and md5(p.prosrc) = '0f60573d837102a2bc690d2e4040e068'))) <> 3
     or to_regclass('public.app_tg_contact_imports') is not null
     or to_regprocedure('private.app_tg_contacts_max()') is not null or to_regprocedure('private.app_tg_contact_imports_prune()') is not null
     or to_regprocedure('public.app_tg_app_import_open(uuid)') is not null or to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)') is not null
     or to_regprocedure('public.app_tg_contact_app_import(uuid)') is not null
     or to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('cron.job') is null
     or exists (select 1 from cron.job where jobname = 'web2_tg_imports_prune') then
    raise exception 'TG_CONTACTS_IMPORT_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 최대 줄 수 한 곳. 넣는 함수(소유자 권한)만 부른다.
create function private.app_tg_contacts_max()
returns integer
language sql
immutable
security invoker
set search_path = ''
as $$ select 2000 $$;
revoke all on function private.app_tg_contacts_max() from public, anon, authenticated, service_role;

create or replace function private.app_tg_contact_save_core(p_ws uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_ver text;
  v_old public.app_tg_contacts%rowtype;
  v_user bigint;
  v_cand public.app_tg_send_candidates%rowtype;
  v_org uuid;
  v_kind text;
  v_name text;
  v_aliases text[];
  v_roles jsonb;
  v_action text;
  v_before jsonb;
  v_after timestamptz;
begin
  if coalesce((select auth.jwt()) ->> 'client_id', '') = '' or private.app_tg_send_ready(p_ws, false) <> 'ok' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_name := private.app_mcp_w_text(p_args, 'name', 64, false);
  v_aliases := case when p_args ? 'aliases' then private.app_tg_aliases_in(p_args -> 'aliases') end;
  v_roles := case when p_args ? 'roles' then private.app_tg_roles_in(p_ws, p_args -> 'roles') end;
  if p_args ? 'id' then
    v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
    v_ver := private.app_mcp_w_text(p_args, 'base_version', 40, false);
    if v_id is null or v_ver is null or p_args ?| array['candidate_user_id', 'kind', 'organization'] then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select c.* into v_old from public.app_tg_contacts c where c.id = v_id and c.workspace_id = p_ws and c.deleted_at is null for update;
    if v_old.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if private.app_tg_version(v_ver) <> v_old.updated_at then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    if (v_old.kind = 'org' and (v_name is not null or v_roles is not null)) or (v_old.kind = 'group' and v_roles is not null) then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_before := pg_catalog.jsonb_build_object('name', v_old.name, 'aliases', pg_catalog.to_jsonb(v_old.aliases), 'roles', v_old.roles);
    begin
      update public.app_tg_contacts c
         set name = coalesce(v_name, c.name), aliases = coalesce(v_aliases, c.aliases), roles = coalesce(v_roles, c.roles)
       where c.id = v_id and c.workspace_id = p_ws
      returning c.updated_at into v_after;
    exception when check_violation then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end;
    v_action := 'edit';
  else
    v_kind := coalesce(private.app_mcp_w_text(p_args, 'kind', 10, false), 'person');
    -- 화면의 넣기(한 사람·단체방·모두 가져오기)와 같은 자물쇠로 줄 세운다: 함께 넣어도 최대 줄 수를 넘지 않게.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_app_add:' || p_ws::text, 0));
    if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = p_ws and c.deleted_at is null) >= private.app_tg_contacts_max() then
      raise exception using errcode = 'PT429', message = 'TOO_MANY';
    end if;
    if v_kind = 'person' then
      if not (p_args ? 'candidate_user_id') or p_args ? 'organization' or p_args ? 'base_version'
         or pg_catalog.jsonb_typeof(p_args -> 'candidate_user_id') is distinct from 'string' or (p_args ->> 'candidate_user_id') !~ '^[1-9][0-9]{0,15}$' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_user := (p_args ->> 'candidate_user_id')::bigint;
      select c.* into v_cand from public.app_tg_send_candidates c
       where c.workspace_id = p_ws and c.tg_user_id = v_user and c.found_at > pg_catalog.now() - interval '60 minutes'
       order by c.found_at desc limit 1;
      if v_cand.id is null then
        raise exception using errcode = 'PT403', message = 'NOT_CONFIRMED', detail = v_user::text;
      end if;
      select c.id into v_id from public.app_tg_contacts c where c.workspace_id = p_ws and c.peer_kind = 'user' and c.peer_id = v_user;
      if v_id is not null and exists (select 1 from public.app_tg_contacts c where c.id = v_id and c.deleted_at is null) then
        raise exception using errcode = 'PT409', message = 'EXISTS', detail = v_id::text;
      end if;
      begin
        if v_id is not null then
          -- 휴지통에 있던 같은 사람: 되살리고 이번 입력으로 고침(새 줄과 같이 24시간).
          update public.app_tg_contacts c
             set deleted_at = null, name = coalesce(v_name, v_cand.name), aliases = coalesce(v_aliases, '{}'::text[]), roles = coalesce(v_roles, '[]'::jsonb),
                 access_hash = v_cand.access_hash, tg_name = v_cand.name, tg_username = v_cand.username, trusted_at = pg_catalog.now() + interval '24 hours'
           where c.id = v_id and c.workspace_id = p_ws
          returning c.updated_at into v_after;
        else
          insert into public.app_tg_contacts(workspace_id, kind, name, aliases, roles, peer_kind, peer_id, access_hash, tg_name, tg_username, created_via, trusted_at)
          values (p_ws, 'person', coalesce(v_name, pg_catalog.left(v_cand.name, 64)), coalesce(v_aliases, '{}'::text[]), coalesce(v_roles, '[]'::jsonb), 'user', v_user,
                  v_cand.access_hash, v_cand.name, v_cand.username, 'chat', pg_catalog.now() + interval '24 hours')
          returning id, updated_at into v_id, v_after;
        end if;
      exception when check_violation then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end;
    elsif v_kind = 'org' then
      if p_args ?| array['candidate_user_id', 'name', 'roles', 'base_version'] or v_aliases is null or pg_catalog.cardinality(v_aliases) = 0 then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_roles := private.app_tg_roles_in(p_ws, pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('org', private.app_mcp_w_text(p_args, 'organization', 80, false))));
      v_org := (v_roles -> 0 ->> 'org_id')::uuid;
      if v_org is null then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      if exists (select 1 from public.app_tg_contacts c where c.workspace_id = p_ws and c.kind = 'org' and c.organization_id = v_org) then
        raise exception using errcode = 'PT409', message = 'EXISTS',
          detail = (select c.id::text from public.app_tg_contacts c where c.workspace_id = p_ws and c.kind = 'org' and c.organization_id = v_org);
      end if;
      insert into public.app_tg_contacts(workspace_id, kind, aliases, organization_id, created_via, trusted_at)
      values (p_ws, 'org', v_aliases, v_org, 'chat', pg_catalog.now() + interval '24 hours')
      returning id, updated_at into v_id, v_after;
    else
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_action := 'create';
  end if;
  perform private.app_mcp_write_note(p_ws, 'web2_tg_contact_save', 'tg_contact', v_id, null, v_action, v_before, null, null, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'tg_contact', 'action', v_action,
    'contact', private.app_tg_contact_view(v_id)));
end
$$;
revoke all on function private.app_tg_contact_save_core(uuid, jsonb) from public, anon, service_role;
grant execute on function private.app_tg_contact_save_core(uuid, jsonb) to authenticated;

create or replace function public.app_tg_contact_app_add(p_candidate text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_user bigint;
  v_cand public.app_tg_send_candidates%rowtype;
  v_old public.app_tg_contacts%rowtype;
  v_id uuid;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := private.app_tg_send_my_ws();
  if v_ws is null or private.app_tg_send_ready(v_ws, false) <> 'ok' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_candidate is null or p_candidate !~ '^[1-9][0-9]{0,15}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_user := p_candidate::bigint;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_app_add:' || v_ws::text, 0));
  select c.* into v_cand from public.app_tg_send_candidates c
   where c.workspace_id = v_ws and c.tg_user_id = v_user and c.found_at > pg_catalog.now() - interval '60 minutes'
   order by c.found_at desc limit 1;
  if v_cand.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select c.* into v_old from public.app_tg_contacts c where c.workspace_id = v_ws and c.peer_kind = 'user' and c.peer_id = v_user for update;
  if v_old.id is not null and v_old.deleted_at is null then
    raise exception using errcode = 'PT409', message = 'EXISTS';
  end if;
  if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = v_ws and c.deleted_at is null) >= private.app_tg_contacts_max() then
    raise exception using errcode = 'PT429', message = 'TOO_MANY';
  end if;
  if v_old.id is not null then
    update public.app_tg_contacts c
       set deleted_at = null, access_hash = v_cand.access_hash, tg_name = v_cand.name, tg_username = v_cand.username
     where c.id = v_old.id and c.workspace_id = v_ws
    returning c.id into v_id;
  else
    insert into public.app_tg_contacts(workspace_id, kind, name, peer_kind, peer_id, access_hash, tg_name, tg_username, created_via, trusted_at)
    values (v_ws, 'person', pg_catalog.btrim(pg_catalog.left(v_cand.name, 64)), 'user', v_user, v_cand.access_hash, v_cand.name, v_cand.username, 'app', pg_catalog.now())
    returning id into v_id;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_id);
end
$$;
revoke all on function public.app_tg_contact_app_add(text) from public, anon, service_role;
grant execute on function public.app_tg_contact_app_add(text) to authenticated;

create or replace function public.app_tg_contact_app_add_group(p_kind text, p_peer text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_peer bigint;
  v_cand public.app_tg_group_candidates%rowtype;
  v_old public.app_tg_contacts%rowtype;
  v_id uuid;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ws := private.app_tg_send_my_ws();
  if v_ws is null or private.app_tg_send_ready(v_ws, false) <> 'ok' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_kind is null or p_kind not in ('chat', 'channel') or p_peer is null or p_peer !~ '^[1-9][0-9]{0,15}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_peer := p_peer::bigint;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_app_add:' || v_ws::text, 0));
  select c.* into v_cand from public.app_tg_group_candidates c
   where c.workspace_id = v_ws and c.peer_kind = p_kind and c.peer_id = v_peer and c.found_at > pg_catalog.now() - interval '60 minutes'
   order by c.found_at desc limit 1;
  if v_cand.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select c.* into v_old from public.app_tg_contacts c where c.workspace_id = v_ws and c.peer_kind = p_kind and c.peer_id = v_peer for update;
  if v_old.id is not null and v_old.deleted_at is null then
    raise exception using errcode = 'PT409', message = 'EXISTS';
  end if;
  if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = v_ws and c.deleted_at is null) >= private.app_tg_contacts_max() then
    raise exception using errcode = 'PT429', message = 'TOO_MANY';
  end if;
  if v_old.id is not null then
    update public.app_tg_contacts c
       set deleted_at = null, access_hash = v_cand.access_hash, tg_name = v_cand.title, member_count = v_cand.member_count
     where c.id = v_old.id and c.workspace_id = v_ws
    returning c.id into v_id;
  else
    insert into public.app_tg_contacts(workspace_id, kind, name, peer_kind, peer_id, access_hash, tg_name, member_count, created_via, trusted_at)
    values (v_ws, 'group', pg_catalog.btrim(pg_catalog.left(v_cand.title, 64)), p_kind, v_peer, v_cand.access_hash, v_cand.title, v_cand.member_count, 'app', pg_catalog.now())
    returning id into v_id;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_id);
end
$$;
revoke all on function public.app_tg_contact_app_add_group(text, text) from public, anon, service_role;
grant execute on function public.app_tg_contact_app_add_group(text, text) to authenticated;

-- 2) 임시 명단.
create table public.app_tg_contact_imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  people jsonb,
  counts jsonb,
  saved_at timestamptz,
  result jsonb,
  constraint app_tg_contact_imports_people_check check (people is null or (pg_catalog.jsonb_typeof(people) = 'array' and counts is not null and saved_at is null)),
  constraint app_tg_contact_imports_counts_check check (counts is null or pg_catalog.jsonb_typeof(counts) = 'object'),
  constraint app_tg_contact_imports_saved_check check ((saved_at is null) = (result is null))
);
create index app_tg_contact_imports_scope_idx on public.app_tg_contact_imports(workspace_id, created_at desc);
alter table public.app_tg_contact_imports enable row level security;
revoke all on table public.app_tg_contact_imports from public, anon, authenticated, service_role;

-- 3) 미리 보기 열기. 텔레그램을 부르기 전에 센다(실패한 것도 한 번) — 텔레그램이 막지 않게.
create function public.app_tg_app_import_open(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_tg_send_user_ws(p_user);
  v_ct text;
  v_id uuid;
begin
  if v_ws is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select s.session_ct into v_ct from public.app_tg_send_sessions s where s.workspace_id = v_ws and s.status = 'connected';
  if v_ct is null then
    raise exception using errcode = 'PT403', message = 'TG_NOT_CONNECTED';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_contact_import_open:' || v_ws::text, 0));
  if (select pg_catalog.count(*) from public.app_tg_contact_imports i where i.workspace_id = v_ws and i.created_at > pg_catalog.now() - interval '1 hour') >= 6
     or (select pg_catalog.count(*) from public.app_tg_contact_imports i where i.workspace_id = v_ws and i.created_at > pg_catalog.now() - interval '24 hours') >= 20 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  insert into public.app_tg_contact_imports(workspace_id) values (v_ws) returning id into v_id;
  return pg_catalog.jsonb_build_object('workspace_id', v_ws, 'session_ct', v_ct, 'import_id', v_id);
end
$$;
revoke all on function public.app_tg_app_import_open(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_import_open(uuid) to service_role;

-- 4) 읽은 사람을 견줘 숫자를 낸다. name이 null이면 이름도 @아이디도 없는 사람. 답에는 숫자와 (넣을 수 있을 때만) 명단 번호뿐.
create function public.app_tg_app_import_put(p_user uuid, p_import uuid, p_rows jsonb)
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
$$;
revoke all on function public.app_tg_app_import_put(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_import_put(uuid, uuid, jsonb) to service_role;

-- 5) 화면 [n명 넣기]. 한 문장으로 넣으므로 하나라도 어긋나면 0명이다. 이미 있는 줄(휴지통 포함)은 어느 칸도 건드리지 않는다.
--    칸은 [+ 사람](app_tg_contact_app_add)과 같다: created_via 'app', trusted_at 지금(24시간 '새 줄' 아님), 별칭·직책은 빈 채.
create function public.app_tg_contact_app_import(p_import uuid)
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
$$;
revoke all on function public.app_tg_contact_app_import(uuid) from public, anon, service_role;
grant execute on function public.app_tg_contact_app_import(uuid) to authenticated;

-- 6) 저장하지 않은 명단 비우기(예약만 부른다).
create function private.app_tg_contact_imports_prune()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.app_tg_contact_imports i set people = null where i.people is not null and i.created_at <= pg_catalog.now() - interval '60 minutes';
  get diagnostics v_n = row_count;
  delete from public.app_tg_contact_imports i where i.created_at < pg_catalog.now() - interval '25 hours';
  return v_n;
end
$$;
revoke all on function private.app_tg_contact_imports_prune() from public, anon, authenticated, service_role;

select cron.schedule('web2_tg_imports_prune', '9,24,39,54 * * * *', $cmd$select private.app_tg_contact_imports_prune()$cmd$);

-- 사후 확인: 어긋나면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and (
           p.oid = to_regprocedure('public.app_tg_contact_app_import(uuid)') or
           (p.oid = to_regprocedure('private.app_tg_contact_save_core(uuid,jsonb)') and md5(p.prosrc) = '12c2ca1ada09069d0e0d03aff188ad72') or
           (p.oid = to_regprocedure('public.app_tg_contact_app_add(text)') and md5(p.prosrc) = 'bad0e800d58e06ce134220a6efe2ee63') or
           (p.oid = to_regprocedure('public.app_tg_contact_app_add_group(text,text)') and md5(p.prosrc) = '78ae6ef25e8e5440ac559624dcfd92da'))) <> 4
     or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_tg_app_import_open(uuid)'), to_regprocedure('public.app_tg_app_import_put(uuid,uuid,jsonb)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) <> 2
     or (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_tg_contacts_max()'), to_regprocedure('private.app_tg_contact_imports_prune()'))
           and not p.prosecdef and not has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) <> 2
     or not (select relrowsecurity from pg_class where oid = 'public.app_tg_contact_imports'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_tg_contact_imports'::regclass)
     or has_table_privilege('anon', 'public.app_tg_contact_imports', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.app_tg_contact_imports', 'select,insert,update,delete')
     or has_table_privilege('service_role', 'public.app_tg_contact_imports', 'select,insert,update,delete')
     or not exists (select 1 from cron.job where jobname = 'web2_tg_imports_prune' and schedule = '9,24,39,54 * * * *' and active
                      and command = $cmd$select private.app_tg_contact_imports_prune()$cmd$) then
    raise exception 'TG_CONTACTS_IMPORT_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270106000000', 'tg_contacts_import', array['TGSEND2 import all Telegram contacts: address book cap in one helper (500 to 2000 rows) used by the three existing add functions (same names, signatures, definer, search_path and grants; save_core also takes the add lock); new RLS table app_tg_contact_imports (no policy, no API-role table privilege, functions only, list cleared on save or after 60 minutes); service_role-only app_tg_app_import_open and app_tg_app_import_put; app_tg_contact_app_import for the signed-in owner only (delegated tokens refused) adds the previewed people in one transaction and never changes existing rows; cron job web2_tg_imports_prune every 15 minutes; no change to existing tables, policies, triggers or rows; no anon or PUBLIC grant']);
commit;
