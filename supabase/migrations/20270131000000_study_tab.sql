begin;
-- STUDY-TAB DB(설계 docs/design/study-tab.md 4절). '생활 › 공부' 칸의 저장 자리.
-- 새 기능은 전체 기능 작업공간 전용(이슈 #5071): 허용 표에 'full_app' 줄이 없는 작업공간은 서버가 읽기·쓰기 모두 거절한다.
-- 앞 단계: 20261225020000_slim_users_ai_off(허용 키 'full_app')의 기록이 있어야 한다(없으면 멈춘다). 허용 키 목록은 건드리지 않는다.
-- 무엇: 새 표 하나 app_study + 지키기 트리거 함수 하나. 화면은 이 파일만으로는 보이지 않는다.
--   한 줄 = (과목 topic, 줄 이름 item). 한국사는 item 'state' 한 줄(진도·복습 상자), 영어 말하기는 답 하나마다 한 줄 + 'state' 한 줄(시험일).
--   녹음 소리·사진은 넣지 않는다(받아쓴 글·걸린 시간·점수·고칠 점만).
-- 권한: RLS 켬. 주인이면서 'full_app' 허용이 있는 작업공간만. 바깥 앱에 내준 위임 열쇠는 restrictive 정책으로 모두 거절.
--   anon·PUBLIC·service_role 권한 없음. authenticated는 select, 정한 칸만 insert·update. 지우기 없음(쓰는 화면이 없다). SECURITY DEFINER 없음.
-- 지키기(트리거 private.app_study_guard, INVOKER): 넣을 때 판 1·시각은 서버 값, 작업공간마다 4000줄까지(넘으면 STUDY_FULL).
--   고칠 때 판 번호는 꼭 하나씩만 오른다(아니면 STUDY_STALE) — 화면은 '내가 본 판'을 조건으로 고쳐 다른 기기가 먼저 고쳤으면 0줄이 된다.
-- 정리: 작업공간을 지우면 외래 키 cascade로 함께 사라진다.
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·예약·행 변경, 공유·휴지통·찾기·주간 보고·원장·AI 연결 길, rtw 객체.
-- 짝: docs/20270131000000_study_tab.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270131000000')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public', 'private') and (c.relname = 'app_study' or c.relname like 'app\_study\_%'))
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_study\_%')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_operator_features')
         and conname = 'app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''full_app''')
     or to_regprocedure('auth.jwt()') is null
     or to_regprocedure('auth.uid()') is null
     or to_regclass('public.app_workspaces') is null then
    raise exception 'STUDY_TAB_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_study (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  topic text not null,
  item text not null,
  body jsonb not null default '{}'::jsonb,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_study_pkey primary key (workspace_id, topic, item),
  constraint app_study_key_check check (topic in ('history', 'speaking') and item ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  constraint app_study_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 60000),
  constraint app_study_rev_check check (rev >= 1)
);

alter table public.app_study enable row level security;
revoke all on table public.app_study from public, anon, authenticated, service_role;
grant select on table public.app_study to authenticated;
grant insert (workspace_id, topic, item, body) on table public.app_study to authenticated;
grant update (body, rev) on table public.app_study to authenticated;

-- 주인이면서 전체 기능('full_app') 작업공간만. 읽는 조건은 질의마다 한 번 확인, 쓰는 줄은 줄마다 확인.
create policy app_study_owner on public.app_study for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
-- 바깥 앱에 내준 위임 열쇠(client_id가 든 로그인)는 읽지도 쓰지도 못한다(좁히기만 하는 정책).
create policy app_study_no_delegate on public.app_study as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');

create function private.app_study_guard()
returns trigger
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_n bigint;
begin
  if tg_op = 'INSERT' then
    select pg_catalog.count(*) into v_n from public.app_study t where t.workspace_id = new.workspace_id;
    if v_n >= 4000 then
      raise exception using errcode = '54000', message = 'STUDY_FULL';
    end if;
    new.rev := 1;
    new.created_at := pg_catalog.now();
    new.updated_at := new.created_at;
    return new;
  end if;
  if new.rev is distinct from old.rev + 1 then
    raise exception using errcode = '40001', message = 'STUDY_STALE';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
revoke all on function private.app_study_guard() from public, anon, authenticated, service_role;
create trigger app_study_guard before insert or update on public.app_study for each row execute function private.app_study_guard();

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class c where c.oid = 'public.app_study'::regclass and c.relrowsecurity
        and c.relacl::text !~ '(^|[{,])(anon|service_role)?='
        and has_table_privilege('authenticated', c.oid, 'select') and not has_table_privilege('authenticated', c.oid, 'delete')
        and not has_table_privilege('authenticated', c.oid, 'insert') and not has_table_privilege('authenticated', c.oid, 'update')
        and not has_table_privilege('authenticated', c.oid, 'truncate')
        and has_column_privilege('authenticated', c.oid, 'body', 'update') and has_column_privilege('authenticated', c.oid, 'body', 'insert')
        and not has_column_privilege('authenticated', c.oid, 'workspace_id', 'update')
        and not has_column_privilege('authenticated', c.oid, 'item', 'update')
        and not has_column_privilege('authenticated', c.oid, 'rev', 'insert')
        and not has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
        and not has_any_column_privilege('service_role', c.oid, 'select,insert,update,references')) <> 1
     or (select count(*) from pg_policy p where p.polrelid = 'public.app_study'::regclass and p.polroles = array['authenticated'::regrole::oid]) <> 2
     or (select count(*) from pg_policy p where p.polrelid = 'public.app_study'::regclass) <> 2
     or (select count(*) from pg_policy p where p.polrelid = 'public.app_study'::regclass and p.polpermissive) <> 1
     or (select count(*) from pg_proc p where p.oid = 'private.app_study_guard()'::regprocedure
          and not p.prosecdef and p.proconfig = array['search_path=""']
          and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')
          and not has_function_privilege('authenticated', p.oid, 'execute')
          and coalesce(p.proacl::text, '=X') !~ '(^|[{,])(anon|service_role|authenticated)?=') <> 1
     or (select count(*) from pg_trigger t where t.tgrelid = 'public.app_study'::regclass and not t.tgisinternal
          and t.tgfoid = 'private.app_study_guard()'::regprocedure and t.tgenabled = 'O') <> 1 then
    raise exception 'STUDY_TAB_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270131000000', 'study_tab', array['STUDY-TAB: one owner-only table app_study keyed by workspace, topic and item (RLS on; one permissive policy for the owner of a workspace allowed full_app, one restrictive policy refusing delegated client tokens; authenticated select and column-level insert/update only, no delete; no anon, PUBLIC or service_role privilege; topic, item and body size checks; removed with the workspace by cascade) + private.app_study_guard trigger function (SECURITY INVOKER: 4000-row cap, revision must rise by one, server timestamps). Requires 20261225020000 slim_users_ai_off. No definer function, no allow-list key change, no change to existing tables, policies, grants, functions, triggers, jobs or rows.']);
commit;
