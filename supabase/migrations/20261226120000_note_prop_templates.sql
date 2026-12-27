begin;
-- NTP-내틀 DB(요청 #4332, 설계 docs/design/note-prop-templates.md 2절): 노트 폴더 '속성 칸 세트'를 이름을 붙여 저장해 두는 '내 틀'을 담는 새 표 1개.
-- 화면은 다음 PR(이 파일만으로는 아무것도 보이지 않는다). 적용 전 화면은 내 틀 단추를 보이지 않고 지금처럼 돈다.
-- 왜 새 표인가: 사람별 설정 자리(app_profiles.view_prefs)는 전체 16,000바이트 상한(20261217190000)이라 칸 세트 하나(16,384바이트까지)도 담지 못한다.
--   노트 서식 표(app_note_templates, 20261125131000)는 본문(doc) 전용 검사라 섞지 않고 같은 모양의 표를 하나 둔다.
-- 줄 하나 = 작업공간 하나의 내 틀: 이름(1~20자, 앞뒤 빈칸만·제어문자 불가, 작업공간 안에서 이름 하나에 한 줄) + 칸 모양 목록(props).
--   props: 칸 모양 객체의 배열 1~20개, 16,384바이트까지(폴더 칸 세트 상한과 같은 숫자 — app/note-props-model.mjs PROP_LIMIT·PROPS_BYTES).
--     칸 id는 담지 않는다. 쓸 때 화면이 복사해 새 id를 붙이고, 폴더에 넣을 때는 기존 서버 함수(app_note_folder_set_props_def)가 칸 세트를 다시 검사한다.
--     그래서 틀을 고치거나 지워도 이미 만든 폴더 칸에는 영향이 없다(이 표를 읽는 다른 표·함수 없음).
--   작업공간마다 30개까지(넣기 전 트리거가 센다). 작업공간을 지우면 함께 지워진다(on delete cascade).
-- 운영자 작업공간 전용(이슈 #5071, 설계 docs/design/slim-users.md 1절): 새 기능이라 서버 허용 표의 'full_app' 줄이 있는 작업공간만 읽고 쓴다.
--   화면 숨김이 아니라 정책이 거절한다 — 허용이 아닌 작업공간의 주인은 한 줄도 읽지 못하고 넣기·고치기·지우기도 못 한다.
--   'full_app' 키는 20261225020000_slim_users_ai_off가 더한다. 그 migration 뒤에만 적용한다(키 목록에 없으면 시작하지 않는다). 이 파일은 허용 표·키 목록을 건드리지 않는다.
-- 권한: owner이면서 full_app 작업공간만. 읽는 조건(USING)은 질의마다 한 번만 묻는 꼴(private.app_my_owner_workspaces·app_my_feature_workspaces, 20261219060000),
--   쓰는 줄 확인(WITH CHECK)은 private.app_is_workspace_owner + private.app_workspace_has_feature. authenticated: 읽기·지우기, 넣기는 작업공간·이름·칸 모양만
--   (id·시각은 서버가 정함), 고치기는 이름·칸 모양만(작업공간·id·시각은 못 고침, updated_at은 트리거가 지금으로). anon·PUBLIC·service_role 권한 없음.
--   공유(app_collab_*) 함수·AI 연결 함수는 이 표를 읽지 않는다(넓히지 않음). SECURITY DEFINER 없음.
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·행 변경, rtw 객체.
-- 짝: docs/20261226120000_note_prop_templates.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226120000')
     or to_regclass('public.app_note_prop_templates') is not null
     or to_regprocedure('private.app_note_prop_templates_guard()') is not null
     or to_regclass('public.app_workspaces') is null
     or not exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_workspaces') and attname = 'id'
         and atttypid = 'uuid'::regtype and not attisdropped)
     or not exists (select 1 from pg_proc
         where oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef)
     or not exists (select 1 from pg_proc
         where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_proc
         where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc
         where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or to_regclass('public.app_operator_features') is null
     or not exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_operator_features')
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''full_app''') then
    raise exception 'NOTE_PROP_TEMPLATES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_note_prop_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  name text not null,
  props jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_note_prop_templates_name_check check (
    char_length(name) between 1 and 20 and btrim(name) <> '' and name = btrim(name) and name !~ '[[:cntrl:]]'),
  constraint app_note_prop_templates_props_check check (
    coalesce(
      jsonb_typeof(props) = 'array'
      and jsonb_array_length(props) between 1 and 20
      and not jsonb_path_exists(props, 'strict $[*] ? (@.type() != "object")')
      and octet_length(props::text) <= 16384, false)),
  constraint app_note_prop_templates_name_key unique (workspace_id, name)
);

-- 권한: 호스팅 기본 권한을 모두 걷어 낸다. authenticated: 읽기·지우기, 넣기·고치기는 필요한 칸만.
alter table public.app_note_prop_templates enable row level security;
revoke all on table public.app_note_prop_templates from public, anon, authenticated, service_role;
grant select, delete on table public.app_note_prop_templates to authenticated;
grant insert (workspace_id, name, props) on table public.app_note_prop_templates to authenticated;
grant update (name, props) on table public.app_note_prop_templates to authenticated;

create policy note_prop_templates_owner_all on public.app_note_prop_templates for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'full_app'));

-- 넣기 전: 작업공간마다 30개까지(같은 작업공간의 넣기는 한 번에 하나씩 세어 둘이 함께 넘지 못한다). 고치기 전: updated_at을 지금으로.
-- 부른 사람 권한 그대로 돈다(SECURITY INVOKER) — 세는 줄도 RLS가 보여 주는 자기 작업공간 줄뿐이다. 아무도 직접 실행하지 못한다.
create function private.app_note_prop_templates_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_note_prop_templates:' || new.workspace_id::text, 0));
    if (select pg_catalog.count(*) from public.app_note_prop_templates t where t.workspace_id = new.workspace_id) >= 30 then
      raise exception using errcode = '23514', message = 'NOTE_PROP_TEMPLATES_FULL';
    end if;
  else
    new.updated_at := pg_catalog.now();
  end if;
  return new;
end
$$;
revoke all on function private.app_note_prop_templates_guard() from public, anon, authenticated, service_role;

create trigger app_note_prop_templates_guard before insert or update on public.app_note_prop_templates
  for each row execute function private.app_note_prop_templates_guard();

-- 사후 확인: RLS 켜짐, 정책 1개(authenticated만), 트리거 1개, anon·PUBLIC·service_role 권한 없음,
-- id·시각 넣기 불가, 작업공간·id·시각 고치기 불가, 트리거 함수는 DEFINER 아님·아무도 직접 실행 못 함. 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_note_prop_templates'::regclass)
     or exists (select 1 from pg_class where oid = 'public.app_note_prop_templates'::regclass
             and relacl::text ~ '(^|[{,])(anon|service_role)?=')
     or exists (select 1 from pg_attribute where attrelid = 'public.app_note_prop_templates'::regclass
             and attacl::text ~ '(^|[{,])(anon|service_role)?=')
     or has_table_privilege('anon', 'public.app_note_prop_templates', 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('anon', 'public.app_note_prop_templates', 'select,insert,update,references')
     or has_table_privilege('service_role', 'public.app_note_prop_templates', 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('service_role', 'public.app_note_prop_templates', 'select,insert,update,references')
     or has_table_privilege('authenticated', 'public.app_note_prop_templates', 'insert,update,truncate,references,trigger')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'id', 'insert')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'created_at', 'insert')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'updated_at', 'insert')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'id', 'update')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'workspace_id', 'update')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'created_at', 'update')
     or has_column_privilege('authenticated', 'public.app_note_prop_templates', 'updated_at', 'update')
     or not has_column_privilege('authenticated', 'public.app_note_prop_templates', 'workspace_id', 'insert')
     or not has_column_privilege('authenticated', 'public.app_note_prop_templates', 'props', 'update')
     or not has_table_privilege('authenticated', 'public.app_note_prop_templates', 'select')
     or not has_table_privilege('authenticated', 'public.app_note_prop_templates', 'delete')
     or (select count(*) from pg_policy where polrelid = 'public.app_note_prop_templates'::regclass) <> 1
     or not exists (select 1 from pg_policy where polrelid = 'public.app_note_prop_templates'::regclass
             and polname = 'note_prop_templates_owner_all' and polcmd = '*' and polpermissive
             and polroles = array[(select oid from pg_roles where rolname = 'authenticated')]
             and pg_get_expr(polqual, polrelid) ~ 'app_my_owner_workspaces\(\).*app_my_feature_workspaces\(''full_app''(::text)?\)'
             and pg_get_expr(polwithcheck, polrelid) ~ 'app_is_workspace_owner\(workspace_id\).*app_workspace_has_feature\(workspace_id, ''full_app''(::text)?\)')
     or (select count(*) from pg_trigger where tgrelid = 'public.app_note_prop_templates'::regclass and not tgisinternal) <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_note_prop_templates_guard()')
             and not prosecdef and proconfig = array['search_path=""']
             and not has_function_privilege('authenticated', oid, 'execute')
             and not has_function_privilege('anon', oid, 'execute')
             and not has_function_privilege('service_role', oid, 'execute')) then
    raise exception 'NOTE_PROP_TEMPLATES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226120000', 'note_prop_templates', array['NTP-내틀(#4332): app_note_prop_templates (RLS on, one policy for authenticated: workspace owner AND operator feature full_app, column grants: insert workspace_id/name/props, update name/props; name 1-20 unique per workspace, props array 1-20 objects up to 16384 bytes) + private.app_note_prop_templates_guard trigger (INVOKER, 30 rows per workspace, updated_at on update); no anon/PUBLIC/service_role privilege, no DEFINER']);
commit;
