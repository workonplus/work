begin;
-- FORGETWORK ③-a(요청 #4411, 설계 docs/design/forget-work-repurpose.md 3절): 교섭 건 칸 채우기 '넣을까요?' — 수집한 대화에 교섭 날짜(요구안 전달·상견례·결렬·
-- 쟁의권 확보·잠정합의·조인)가 나오면 그 조직 교섭 건의 **빈 날짜 칸**에 넣을 후보 한 줄을 담는 새 표. 사람이 [넣기]를 눌러야 교섭 건에 들어간다(저절로 쓰지 않음).
-- 앱·Edge 변경은 이 migration에 없다(collector-feed가 후보를 넣는 것·잊지 말기 화면은 ③-b — 이 DB 적용 뒤).
--
-- 무엇:
--   새 표 public.app_bargaining_hints: 교섭 건·칸 이름(날짜 칸 여섯 가운데 하나)·제안 날짜·근거 한 줄(200자)·출처(telegram|call, 수집 묶음 참조)·
--     상태(open 묻는 중 / applied 넣음 / rejected 아님). 대화 원문 칸이 없다. 같은 건·같은 칸·같은 날짜는 한 번만(아님이라 한 것을 다시 묻지 않음).
--   RLS 켬. 정책: 소유자 읽기·소유자 고치기(authenticated만) + restrictive(기능 bargaining 그리고 출처의 운영자 기능 calls|telegram).
--     읽기 조건(USING)은 질의마다 한 번만 묻는 꼴(private.app_my_owner_workspaces·app_my_feature_workspaces, 20261219060000) — 뜻은 주인·기능 확인 그대로.
--   authenticated: 읽기 + status·decided_at·updated_at 고치기만(넣기·지우기 없음). service_role: 표 권한 없음(아래 함수로만 넣음).
--   public.app_bargaining_hints_save(uuid, jsonb)   — Edge(서버 키)만. 기능 둘이 켜진 작업공간에서, 그 조직의 진행 중인 교섭 건(가장 최근 수정) 하나의 그 칸이 비어 있을 때만 후보를 넣는다.
--   public.app_bargaining_hints_ready(uuid)         — Edge(서버 키)만. 후보를 찾아 볼 작업공간인지(기능 둘 + 진행 중인 건이 있는 조직 id). 아니면 AI 재료에 넣지 않게.
--   public.app_bargaining_hint_apply(uuid)          — 로그인한 주인만(SECURITY INVOKER — 교섭 건 화면과 같은 주인 RLS·열 권한으로). 칸이 아직 비어 있을 때만 날짜를 넣고 후보를 '넣음'으로.
--   public.app_bargaining_hint_undo(uuid)           — 로그인한 주인만(INVOKER). 넣은 날짜가 그대로일 때만 칸을 다시 비우고 후보를 '묻는 중'으로.
-- 안 하는 것: 기존 표·칸·정책·권한·함수 변경, 교섭 건 진행상황(status)·인준투표·위임장 줄 쓰기, anon·PUBLIC 권한, RLS 약화, rtw_* 객체, 지우기 권한.
-- 짝: docs/20261227141000_bargaining_hints.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227141000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261214100000' and name = 'bargaining_cases') <> 1
     or to_regclass('public.app_bargaining_hints') is not null
     or to_regclass('public.app_bargaining_cases') is null or to_regclass('public.app_operator_features') is null
     or to_regprocedure('private.app_workspace_has_feature(uuid,text)') is null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'app_bargaining_cases' and data_type = 'date'
           and column_name in ('demand_sent_on', 'first_session_on', 'broke_off_on', 'strike_right_on', 'tentative_on', 'signed_on')) <> 6
     or not has_column_privilege('authenticated', 'public.app_bargaining_cases', 'tentative_on', 'update')
     or to_regprocedure('public.app_bargaining_hints_save(uuid,jsonb)') is not null or to_regprocedure('public.app_bargaining_hints_ready(uuid)') is not null
     or to_regprocedure('public.app_bargaining_hint_apply(uuid)') is not null or to_regprocedure('public.app_bargaining_hint_undo(uuid)') is not null then
    raise exception 'BARGAINING_HINTS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_bargaining_hints (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  case_id uuid not null,
  field text not null,
  value_day date not null,
  basis text not null,
  origin text not null,
  source_ref text not null,
  status text not null default 'open',
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_bargaining_hints_case_fkey foreign key (workspace_id, case_id)
    references public.app_bargaining_cases(workspace_id, id) on delete cascade,
  constraint app_bargaining_hints_once unique (case_id, field, value_day),
  constraint app_bargaining_hints_field_check check (field in ('demand_sent_on', 'first_session_on', 'broke_off_on', 'strike_right_on', 'tentative_on', 'signed_on')),
  constraint app_bargaining_hints_day_check check (value_day between date '2000-01-01' and date '2100-12-31'),
  constraint app_bargaining_hints_basis_check check (char_length(basis) between 1 and 200 and basis !~ '[[:cntrl:]]'),
  constraint app_bargaining_hints_origin_check check (origin in ('telegram', 'call')),
  constraint app_bargaining_hints_source_ref_check check (source_ref ~ '^hint:(tg|call):[A-Za-z0-9_.:-]{1,190}$'),
  constraint app_bargaining_hints_status_check check (status in ('open', 'applied', 'rejected')),
  constraint app_bargaining_hints_decided_check check ((status = 'open') = (decided_at is null))
);
create index app_bargaining_hints_open_idx on public.app_bargaining_hints (workspace_id, created_at desc) where status = 'open';
alter table public.app_bargaining_hints enable row level security;
revoke all on table public.app_bargaining_hints from public, anon, authenticated, service_role;
create policy app_bargaining_hints_owner_select on public.app_bargaining_hints
  for select to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces())));
create policy app_bargaining_hints_owner_update on public.app_bargaining_hints
  for update to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces()))) with check (private.app_is_workspace_owner(workspace_id));
create policy app_bargaining_hints_feature on public.app_bargaining_hints as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('bargaining')))
     and case origin when 'call' then workspace_id = any (array(select private.app_my_feature_workspaces('calls')))
         else workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))) end)
  with check (private.app_workspace_has_feature(workspace_id, 'bargaining')
     and private.app_workspace_has_feature(workspace_id, case origin when 'call' then 'calls' else 'telegram' end));
grant select on table public.app_bargaining_hints to authenticated;
grant update (status, decided_at, updated_at) on table public.app_bargaining_hints to authenticated;

-- 후보를 찾아 볼 작업공간인가: 기능 bargaining + (telegram 또는 calls) + 진행 중인(체결 전·지우지 않은) 교섭 건이 있는 조직.
create function public.app_bargaining_hints_ready(p_workspace uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('on', pg_catalog.count(*) > 0, 'organization_ids', coalesce(pg_catalog.jsonb_agg(o.organization_id), '[]'::jsonb))
    from (select distinct c.organization_id from public.app_bargaining_cases c
           where c.workspace_id = p_workspace and c.deleted_at is null and c.status <> 'concluded'
             and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'bargaining')
             and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature in ('telegram', 'calls'))
           limit 200) o
$$;
revoke all on function public.app_bargaining_hints_ready(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_bargaining_hints_ready(uuid) to service_role;

-- 후보 넣기: 줄마다 {organization_id, field, day, basis, origin, source_ref}, 한 번에 10줄까지. 넣을 건·빈 칸인지·같은 후보인지는 모두 여기서 정한다.
-- 조건이 안 맞는 줄은 조용히 건너뛴다(수집은 그대로). 묻는 중인 후보는 작업공간에 50줄까지.
create function public.app_bargaining_hints_save(p_workspace uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_case public.app_bargaining_cases%rowtype;
  v_field text;
  v_day date;
  v_origin text;
  v_added integer := 0;
  v_skipped integer := 0;
  v_n integer;
begin
  if p_workspace is null or pg_catalog.jsonb_typeof(p_rows) is distinct from 'array' or pg_catalog.jsonb_array_length(p_rows) > 10
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_rows) e
                 where pg_catalog.jsonb_typeof(e) <> 'object'
                    or exists (select 1 from pg_catalog.jsonb_object_keys(e) k where k not in ('organization_id', 'field', 'day', 'basis', 'origin', 'source_ref'))
                    or pg_catalog.jsonb_typeof(e -> 'organization_id') is distinct from 'string'
                    or (e ->> 'organization_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    or pg_catalog.jsonb_typeof(e -> 'field') is distinct from 'string'
                    or (e ->> 'field') not in ('demand_sent_on', 'first_session_on', 'broke_off_on', 'strike_right_on', 'tentative_on', 'signed_on')
                    or pg_catalog.jsonb_typeof(e -> 'day') is distinct from 'string' or (e ->> 'day') !~ '^\d{4}-\d{2}-\d{2}$'
                    or pg_catalog.jsonb_typeof(e -> 'basis') is distinct from 'string'
                    or pg_catalog.jsonb_typeof(e -> 'origin') is distinct from 'string' or (e ->> 'origin') not in ('telegram', 'call')
                    or pg_catalog.jsonb_typeof(e -> 'source_ref') is distinct from 'string') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if not exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'bargaining') then
    return pg_catalog.jsonb_build_object('ok', true, 'added', 0, 'skipped', pg_catalog.jsonb_array_length(p_rows), 'reason', 'OFF');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_bargaining_hints_save:' || p_workspace::text, 0));
  for v_row in select e from pg_catalog.jsonb_array_elements(p_rows) e loop
    v_field := v_row ->> 'field';
    v_origin := v_row ->> 'origin';
    begin
      v_day := (v_row ->> 'day')::date;
    exception when others then
      v_skipped := v_skipped + 1;
      continue;
    end;
    if not exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace
                    and f.feature = case v_origin when 'call' then 'calls' else 'telegram' end)
       or (select pg_catalog.count(*) from public.app_bargaining_hints h where h.workspace_id = p_workspace and h.status = 'open') >= 50 then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    -- 그 조직의 진행 중인 건 가운데 가장 최근에 고친 것 하나. 그 칸이 이미 차 있으면 묻지 않는다.
    select c.* into v_case from public.app_bargaining_cases c
     where c.workspace_id = p_workspace and c.organization_id = (v_row ->> 'organization_id')::uuid and c.deleted_at is null and c.status <> 'concluded'
     order by c.updated_at desc, c.created_at desc limit 1;
    if v_case.id is null or (case v_field when 'demand_sent_on' then v_case.demand_sent_on when 'first_session_on' then v_case.first_session_on
          when 'broke_off_on' then v_case.broke_off_on when 'strike_right_on' then v_case.strike_right_on
          when 'tentative_on' then v_case.tentative_on else v_case.signed_on end) is not null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    begin
      insert into public.app_bargaining_hints(workspace_id, case_id, field, value_day, basis, origin, source_ref)
      values (p_workspace, v_case.id, v_field, v_day,
              pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(v_row ->> 'basis', '[[:cntrl:]]+', ' ', 'g')), 200), v_origin, v_row ->> 'source_ref')
      on conflict (case_id, field, value_day) do nothing;
      get diagnostics v_n = row_count;
    exception when check_violation then
      v_n := 0;
    end;
    v_added := v_added + v_n;
    v_skipped := v_skipped + 1 - v_n;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'added', v_added, 'skipped', v_skipped);
end
$$;
revoke all on function public.app_bargaining_hints_save(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_bargaining_hints_save(uuid, jsonb) to service_role;

-- [넣기]: 주인의 로그인 권한 그대로(INVOKER — 표의 주인 RLS·기능 정책·열 권한이 그대로 막는다). 칸이 아직 비어 있을 때만 넣는다.
create function public.app_bargaining_hint_apply(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_h public.app_bargaining_hints%rowtype;
  v_n integer;
begin
  -- 사람이 화면에서 누른 것만: 일반 로그인만 받고 위임 열쇠(AI 연결, client_id 있음)는 거절한다.
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' or p_id is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select h.* into v_h from public.app_bargaining_hints h where h.id = p_id;
  if v_h.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_h.status <> 'open' then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'DECIDED');
  end if;
  update public.app_bargaining_cases c
     set demand_sent_on = case v_h.field when 'demand_sent_on' then v_h.value_day else c.demand_sent_on end,
         first_session_on = case v_h.field when 'first_session_on' then v_h.value_day else c.first_session_on end,
         broke_off_on = case v_h.field when 'broke_off_on' then v_h.value_day else c.broke_off_on end,
         strike_right_on = case v_h.field when 'strike_right_on' then v_h.value_day else c.strike_right_on end,
         tentative_on = case v_h.field when 'tentative_on' then v_h.value_day else c.tentative_on end,
         signed_on = case v_h.field when 'signed_on' then v_h.value_day else c.signed_on end,
         updated_at = pg_catalog.now()
   where c.id = v_h.case_id and c.workspace_id = v_h.workspace_id and c.deleted_at is null
     and (case v_h.field when 'demand_sent_on' then c.demand_sent_on when 'first_session_on' then c.first_session_on when 'broke_off_on' then c.broke_off_on
            when 'strike_right_on' then c.strike_right_on when 'tentative_on' then c.tentative_on else c.signed_on end) is null;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'FILLED');
  end if;
  update public.app_bargaining_hints h set status = 'applied', decided_at = pg_catalog.now(), updated_at = pg_catalog.now() where h.id = v_h.id and h.status = 'open';
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = 'PT409', message = 'CHANGED';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'case_id', v_h.case_id, 'field', v_h.field, 'day', v_h.value_day);
end
$$;
revoke all on function public.app_bargaining_hint_apply(uuid) from public, anon, service_role;
grant execute on function public.app_bargaining_hint_apply(uuid) to authenticated;

-- [되돌리기]: 넣은 날짜가 그대로일 때만 칸을 다시 비우고 후보를 '묻는 중'으로. 그사이 다른 값으로 고쳤으면 건드리지 않는다.
create function public.app_bargaining_hint_undo(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_h public.app_bargaining_hints%rowtype;
  v_n integer;
begin
  -- 사람이 화면에서 누른 것만: 일반 로그인만 받고 위임 열쇠(AI 연결, client_id 있음)는 거절한다.
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' or p_id is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select h.* into v_h from public.app_bargaining_hints h where h.id = p_id;
  if v_h.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_h.status <> 'applied' then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'NOT_APPLIED');
  end if;
  update public.app_bargaining_cases c
     set demand_sent_on = case v_h.field when 'demand_sent_on' then null else c.demand_sent_on end,
         first_session_on = case v_h.field when 'first_session_on' then null else c.first_session_on end,
         broke_off_on = case v_h.field when 'broke_off_on' then null else c.broke_off_on end,
         strike_right_on = case v_h.field when 'strike_right_on' then null else c.strike_right_on end,
         tentative_on = case v_h.field when 'tentative_on' then null else c.tentative_on end,
         signed_on = case v_h.field when 'signed_on' then null else c.signed_on end,
         updated_at = pg_catalog.now()
   where c.id = v_h.case_id and c.workspace_id = v_h.workspace_id
     and (case v_h.field when 'demand_sent_on' then c.demand_sent_on when 'first_session_on' then c.first_session_on when 'broke_off_on' then c.broke_off_on
            when 'strike_right_on' then c.strike_right_on when 'tentative_on' then c.tentative_on else c.signed_on end) = v_h.value_day;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'CHANGED');
  end if;
  update public.app_bargaining_hints h set status = 'open', decided_at = null, updated_at = pg_catalog.now() where h.id = v_h.id and h.status = 'applied';
  return pg_catalog.jsonb_build_object('ok', true);
end
$$;
revoke all on function public.app_bargaining_hint_undo(uuid) from public, anon, service_role;
grant execute on function public.app_bargaining_hint_undo(uuid) to authenticated;

-- 마지막 확인: 어긋나면 전체 취소.
do $$
begin
  if not exists (select 1 from pg_class where oid = 'public.app_bargaining_hints'::regclass and relrowsecurity)
     or (select count(*) from pg_policy where polrelid = 'public.app_bargaining_hints'::regclass) <> 3
     or (select count(*) from pg_policy where polrelid = 'public.app_bargaining_hints'::regclass and polroles = array['authenticated'::regrole]::oid[]) <> 3
     or (select count(*) from pg_policy where polrelid = 'public.app_bargaining_hints'::regclass and not polpermissive) <> 1
     or has_table_privilege('anon', 'public.app_bargaining_hints', 'select,insert,update,delete')
     or has_any_column_privilege('anon', 'public.app_bargaining_hints', 'select,insert,update')
     or has_table_privilege('authenticated', 'public.app_bargaining_hints', 'insert') or has_table_privilege('authenticated', 'public.app_bargaining_hints', 'delete')
     or has_column_privilege('authenticated', 'public.app_bargaining_hints', 'value_day', 'update')
     or has_column_privilege('authenticated', 'public.app_bargaining_hints', 'case_id', 'update')
     or not has_column_privilege('authenticated', 'public.app_bargaining_hints', 'status', 'update')
     or has_table_privilege('service_role', 'public.app_bargaining_hints', 'select,insert,update,delete')
     or has_any_column_privilege('service_role', 'public.app_bargaining_hints', 'select,insert,update')
     or (select count(*) from pg_proc where oid in (to_regprocedure('public.app_bargaining_hints_save(uuid,jsonb)'), to_regprocedure('public.app_bargaining_hints_ready(uuid)'))
           and prosecdef and proconfig = array['search_path=""']) <> 2
     or (select count(*) from pg_proc where oid in (to_regprocedure('public.app_bargaining_hint_apply(uuid)'), to_regprocedure('public.app_bargaining_hint_undo(uuid)'))
           and not prosecdef and proconfig = array['search_path=""']) <> 2
     or exists (select 1 from unnest(array['public.app_bargaining_hints_save(uuid,jsonb)', 'public.app_bargaining_hints_ready(uuid)']) f
                 where has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute'))
     or exists (select 1 from unnest(array['public.app_bargaining_hint_apply(uuid)', 'public.app_bargaining_hint_undo(uuid)']) f
                 where has_function_privilege('anon', f, 'execute') or has_function_privilege('service_role', f, 'execute') or not has_function_privilege('authenticated', f, 'execute')) then
    raise exception 'BARGAINING_HINTS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227141000', 'bargaining_hints', array['FORGETWORK 3-a: new RLS table app_bargaining_hints (a suggested date for an empty date field of a bargaining case, one basis line, no raw text column; owner select/update policies plus a restrictive policy requiring the bargaining feature and the origin feature; authenticated may only update status columns; no service_role table privilege); service_role-only definer functions app_bargaining_hints_ready and app_bargaining_hints_save (fills nothing in the case, only adds a suggestion when the field is empty); invoker functions app_bargaining_hint_apply and app_bargaining_hint_undo for the signed-in owner (same RLS and column grants as the case screen); no change to existing tables, policies or functions; no anon or PUBLIC grant']);
commit;
