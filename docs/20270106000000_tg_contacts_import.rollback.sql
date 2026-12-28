begin;
-- 20270106000000_tg_contacts_import의 짝 되돌리기. SQL Editor 새 쿼리 창(폰 경로 C) 전용(cron 문이 있어 승인형 workflow rollback 모드가 받지 않는다).
-- 되돌리는 것: 예약 하나, 새 함수 다섯, 임시 명단 표(60분짜리 명단·숫자), 넣기 함수 셋을 앞 판 원문(최대 500줄)으로, 기록 1행.
-- 되돌리지 않는 것: 이미 넣은 주소록 줄은 하나도 지우지 않는다(사람이 화면에서 휴지통으로 옮긴다).
-- 이미 500줄을 넘었으면: 있던 줄은 그대로 보이고 수정·삭제·보내기도 되지만, 500줄 아래로 줄일 때까지 [+ 사람]·[+ 단체방]·Claude의 새 사람 저장이 '가득 참'으로 거절된다.
--   그것이 싫으면 되돌리지 말고 화면의 [텔레그램 연락처 모두 가져오기] 단추만 내린다.
-- 먼저 화면을 앞 판으로 되돌린다(안 되돌려도 단추가 '가져오지 못했어요'라고만 한다). Edge tg-send는 그대로 두어도 된다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270106000000' and name = 'tg_contacts_import') <> 1 then
    raise exception 'TG_CONTACTS_IMPORT_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if (select count(*) from pg_proc p where (p.oid = to_regprocedure('private.app_tg_contact_save_core(uuid,jsonb)') and md5(p.prosrc) = '12c2ca1ada09069d0e0d03aff188ad72') or (p.oid = to_regprocedure('public.app_tg_contact_app_add(text)') and md5(p.prosrc) = 'bad0e800d58e06ce134220a6efe2ee63') or (p.oid = to_regprocedure('public.app_tg_contact_app_add_group(text,text)') and md5(p.prosrc) = '78ae6ef25e8e5440ac559624dcfd92da')) <> 3 then
    raise exception 'TG_CONTACTS_IMPORT_ROLLBACK_BLOCKED: an add function was replaced again by a later migration';
  end if;
  if exists (select 1 from cron.job where jobname = 'web2_tg_imports_prune') then
    perform cron.unschedule('web2_tg_imports_prune');
  end if;
end
$$;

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
    if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = p_ws and c.deleted_at is null) >= 500 then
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
  if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = v_ws and c.deleted_at is null) >= 500 then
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
  if (select pg_catalog.count(*) from public.app_tg_contacts c where c.workspace_id = v_ws and c.deleted_at is null) >= 500 then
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

drop function public.app_tg_contact_app_import(uuid);
drop function public.app_tg_app_import_put(uuid, uuid, jsonb);
drop function public.app_tg_app_import_open(uuid);
drop function private.app_tg_contact_imports_prune();
drop function private.app_tg_contacts_max();
drop table public.app_tg_contact_imports;
delete from supabase_migrations.schema_migrations where version = '20270106000000' and name = 'tg_contacts_import';
commit;
