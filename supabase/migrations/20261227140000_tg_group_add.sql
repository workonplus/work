begin;
-- TGSEND2 단체방(요청 #4636, 설계 docs/design/tg-send-2.md 3.5·4절 PR5의 DB): WORK ON+ 화면 [+ 단체방]으로 내 텔레그램 단체방을 주소록에 넣는 길과,
--   보내기 직전 인원수를 견줄 값 읽기. 단체방 초안·늘 WORK ON+ 확인(strict)·한 초안에 방 하나·하루 10통은 20261217140000이 이미 지킨다 — 이 파일은 그것을 바꾸지 않는다.
--   1) public.app_tg_group_candidates                — 화면에서 찾은 단체방 후보(60분). RLS 켬·정책 없음·API 역할 표 권한 없음(함수로만).
--   2) public.app_tg_app_groups_open(uuid)           — Edge(서버 키)만. 일반 로그인을 확인한 사용자의 작업공간·연결 세션. 1시간 60번까지.
--   3) public.app_tg_app_groups_put(uuid,jsonb)      — Edge(서버 키)만. 찾은 단체방 30개까지를 후보 표에.
--   4) public.app_tg_contact_app_add_group(text,text) — 일반 로그인 주인만(위임 열쇠 거절). 60분 안 후보에서 고른 단체방 하나를 주소록 group 줄로. 휴지통 줄은 되살림.
--   5) public.app_tg_send_group_base(uuid)           — Edge(서버 키)만. 사람이 WORK ON+에서 확인해 보내는 중인 일의 단체방 줄과 초안 때 센 인원수(보내기 직전 다시 세어 견줌).
-- 안 하는 것: 기존 표·칸·정책·트리거·자료 변경, 기존 함수 교체, anon·PUBLIC 권한, Claude(위임 열쇠)가 단체방을 주소록에 넣는 길, 단체방을 대화의 "예"로 보내는 길, rtw_* 객체.
-- 짝: docs/20261227140000_tg_group_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227140000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261219030000' and name = 'tg_contact_app_add') <> 1
     or to_regclass('public.app_tg_contacts') is null or to_regclass('public.app_tg_sends') is null or to_regclass('public.app_tg_send_items') is null
     or to_regclass('public.app_tg_send_sessions') is null
     or to_regprocedure('private.app_tg_send_user_ws(uuid)') is null or to_regprocedure('private.app_tg_send_my_ws()') is null
     or to_regprocedure('private.app_tg_send_ready(uuid,boolean)') is null
     or to_regclass('public.app_tg_group_candidates') is not null
     or to_regprocedure('public.app_tg_app_groups_open(uuid)') is not null or to_regprocedure('public.app_tg_app_groups_put(uuid,jsonb)') is not null
     or to_regprocedure('public.app_tg_contact_app_add_group(text,text)') is not null or to_regprocedure('public.app_tg_send_group_base(uuid)') is not null then
    raise exception 'TG_GROUP_ADD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_tg_group_candidates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  find_id uuid not null,
  peer_kind text not null,
  peer_id bigint not null,
  access_hash bigint,
  title text not null,
  member_count integer,
  found_at timestamptz not null default now(),
  constraint app_tg_group_candidates_one unique (find_id, peer_kind, peer_id),
  constraint app_tg_group_candidates_kind_check check (peer_kind in ('chat', 'channel')),
  constraint app_tg_group_candidates_peer_check check (peer_id > 0),
  constraint app_tg_group_candidates_title_check check (char_length(title) between 1 and 128 and title !~ '[\x01-\x1f\x7f]'),
  constraint app_tg_group_candidates_members_check check (member_count is null or member_count between 0 and 9999999)
);
create index app_tg_group_candidates_scope_idx on public.app_tg_group_candidates(workspace_id, found_at desc);
alter table public.app_tg_group_candidates enable row level security;
revoke all on table public.app_tg_group_candidates from public, anon, authenticated, service_role;

create function public.app_tg_app_groups_open(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_tg_send_user_ws(p_user);
  v_ct text;
begin
  if v_ws is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select s.session_ct into v_ct from public.app_tg_send_sessions s where s.workspace_id = v_ws and s.status = 'connected';
  if v_ct is null then
    raise exception using errcode = 'PT403', message = 'TG_NOT_CONNECTED';
  end if;
  if (select pg_catalog.count(distinct c.find_id) from public.app_tg_group_candidates c
       where c.workspace_id = v_ws and c.found_at > pg_catalog.now() - interval '60 minutes') >= 60 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  return pg_catalog.jsonb_build_object('workspace_id', v_ws, 'session_ct', v_ct);
end
$$;
revoke all on function public.app_tg_app_groups_open(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_groups_open(uuid) to service_role;

create function public.app_tg_app_groups_put(p_user uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_tg_send_user_ws(p_user);
  v_find uuid := pg_catalog.gen_random_uuid();
  v_n integer;
begin
  if v_ws is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if pg_catalog.jsonb_typeof(p_rows) is distinct from 'array' or pg_catalog.jsonb_array_length(p_rows) > 30
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_rows) e
                 where pg_catalog.jsonb_typeof(e) <> 'object'
                    or exists (select 1 from pg_catalog.jsonb_object_keys(e) k where k not in ('kind', 'peer_id', 'access_hash', 'title', 'member_count'))
                    or pg_catalog.jsonb_typeof(e -> 'kind') is distinct from 'string' or (e ->> 'kind') not in ('chat', 'channel')
                    or pg_catalog.jsonb_typeof(e -> 'peer_id') is distinct from 'string' or (e ->> 'peer_id') !~ '^[1-9][0-9]{0,15}$'
                    or (e ? 'access_hash' and pg_catalog.jsonb_typeof(e -> 'access_hash') <> 'null'
                        and (pg_catalog.jsonb_typeof(e -> 'access_hash') <> 'string' or (e ->> 'access_hash') !~ '^-?[0-9]{1,19}$'))
                    or pg_catalog.jsonb_typeof(e -> 'title') is distinct from 'string'
                    or (e ? 'member_count' and pg_catalog.jsonb_typeof(e -> 'member_count') <> 'null'
                        and (pg_catalog.jsonb_typeof(e -> 'member_count') <> 'number' or (e ->> 'member_count') !~ '^[0-9]{1,7}$'))) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  delete from public.app_tg_group_candidates c where c.workspace_id = v_ws and c.found_at < pg_catalog.now() - interval '60 minutes';
  begin
    insert into public.app_tg_group_candidates(workspace_id, find_id, peer_kind, peer_id, access_hash, title, member_count)
    select v_ws, v_find, e ->> 'kind', (e ->> 'peer_id')::bigint, (e ->> 'access_hash')::numeric::bigint, pg_catalog.btrim(e ->> 'title'), (e ->> 'member_count')::integer
      from pg_catalog.jsonb_array_elements(p_rows) e;
  exception when check_violation or unique_violation or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('ok', true, 'count', v_n);
end
$$;
revoke all on function public.app_tg_app_groups_put(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_app_groups_put(uuid, jsonb) to service_role;

-- 화면 [+ 단체방] 고르기: 찾은 지 60분 안의 후보만(아이디를 지어내면 거절). 휴지통에 있던 같은 방은 되살린다(적어 둔 별칭 그대로).
-- 단체방 줄은 주소록에 있어도 보낼 때는 늘 WORK ON+ [보내기]로만 나간다(20261217140000의 등급 계산 — 여기서 바꾸지 않음).
create function public.app_tg_contact_app_add_group(p_kind text, p_peer text)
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

-- 보내는 중(sending)인 일의 단체방 줄마다 초안 때 텔레그램에서 센 인원수. Edge가 보내기 직전 다시 세어 20% 넘게 늘었으면 보내지 않는다(설계 4절).
-- 인원수가 없으면(초안 때 확인 못 함) null — Edge는 그 방에 보내지 않는다.
-- 사람이 WORK ON+ [보내기]를 누른 일(confirm_level strict·confirm_via app)만 답한다. 다른 길로 줄 선 단체방 일은 빈 답 — Edge는 텔레그램에 연결하지 않고 멈춘다(확인 함수와 겹으로).
create function public.app_tg_send_group_base(p_job uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('item_id', i.id,
           'member_count', (select case when (e ->> 'member_count') ~ '^[0-9]{1,7}$' then (e ->> 'member_count')::integer end
                              from pg_catalog.jsonb_array_elements(coalesce(s.preview -> 'recipients', '[]'::jsonb)) je(e)
                             where e ->> 'item_id' = i.id::text limit 1)) order by i.position), '[]'::jsonb)
    from public.app_tg_sends s join public.app_tg_send_items i on i.job_id = s.id
   where s.id = p_job and s.status = 'sending' and s.confirm_level = 'strict' and s.confirm_via = 'app' and i.peer_kind <> 'user'
$$;
revoke all on function public.app_tg_send_group_base(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_send_group_base(uuid) to service_role;

-- 사후 확인: 어긋나면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_tg_app_groups_open(uuid)'), to_regprocedure('public.app_tg_app_groups_put(uuid,jsonb)'),
          to_regprocedure('public.app_tg_contact_app_add_group(text,text)'), to_regprocedure('public.app_tg_send_group_base(uuid)'))
        and prosecdef and proconfig = array['search_path=""']) <> 4
     or exists (select 1 from unnest(array['public.app_tg_app_groups_open(uuid)', 'public.app_tg_app_groups_put(uuid,jsonb)', 'public.app_tg_send_group_base(uuid)']) f
                 where has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute'))
     or has_function_privilege('anon', 'public.app_tg_contact_app_add_group(text,text)', 'execute') or has_function_privilege('service_role', 'public.app_tg_contact_app_add_group(text,text)', 'execute')
     or not has_function_privilege('authenticated', 'public.app_tg_contact_app_add_group(text,text)', 'execute')
     or not (select relrowsecurity from pg_class where oid = 'public.app_tg_group_candidates'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_tg_group_candidates'::regclass)
     or has_table_privilege('anon', 'public.app_tg_group_candidates', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.app_tg_group_candidates', 'select,insert,update,delete')
     or has_table_privilege('service_role', 'public.app_tg_group_candidates', 'select,insert,update,delete') then
    raise exception 'TG_GROUP_ADD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227140000', 'tg_group_add', array['TGSEND2 group chats: new RLS table app_tg_group_candidates (no policy, no API-role table privilege, functions only); service_role-only app_tg_app_groups_open, app_tg_app_groups_put and app_tg_send_group_base; app_tg_contact_app_add_group for the signed-in owner only (delegated tokens refused) adds one group found within 60 minutes to the address book; no change to existing tables, policies, triggers, rows or functions; no anon or PUBLIC grant']);
commit;
