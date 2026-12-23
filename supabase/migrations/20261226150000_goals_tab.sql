begin;
-- GOALS-TAB DB(설계 docs/design/goals-tab.md 5절 (가), 사용자 결정 docs/design/approved/goals-tab.md). '생활 › 준비' 칸의 저장 자리.
-- 새 기능은 전체 기능 작업공간 전용(이슈 #5071, 설계 docs/design/slim-users.md): 허용 표에 'full_app' 줄이 없는 작업공간은 서버가 읽기·쓰기 모두 거절한다.
-- 앞 단계: 20261225020000_slim_users_ai_off(허용 키 'full_app')의 기록이 있어야 한다(없으면 멈춘다). 허용 키 목록은 건드리지 않는다.
-- 무엇: 새 표 하나 + 지키기 트리거 함수 하나. 화면은 다음 PR(이 파일만으로는 아무것도 보이지 않음).
--   app_goals 한 줄 = 목표 하나. 이름·틀(template)·미리 채운 보기(preset)·상태(status)·내용(body jsonb)·판 번호(rev)·휴지통 표시(deleted_at).
--   body에는 단계·지금 할 것·점검·진도·이은 것의 id만 둔다. 할 일·일정의 제목·시간은 넣지 않는다(원본은 Google, 여기에는 id만 — 화면 쪽 모델이 지킨다).
--   틀의 단계·과목·공식 날짜는 앱 파일에 있고 DB에 복사하지 않는다.
-- 권한: RLS 켬. 주인이면서 'full_app' 허용이 있는 작업공간만(읽기 조건은 private.app_my_feature_workspaces 한 번 확인,
--   쓰는 줄은 private.app_workspace_has_feature — 둘 다 안에서 주인(private.app_is_workspace_owner)을 먼저 본다).
--   바깥 앱에 내준 위임 열쇠(AI 연결)는 restrictive 정책으로 모두 거절(1판은 AI 연결 길 없음). anon·PUBLIC·service_role 권한 없음.
--   authenticated는 select, 정한 칸만 insert(workspace_id·id·name·template·preset·status·body), 정한 칸만 update(name·status·body·rev·deleted_at), delete.
--   작업공간·id·틀·보기·만든 때는 못 고친다. SECURITY DEFINER 없음.
-- 지키기(트리거 private.app_goal_guard, INVOKER — 부른 사람 권한이라 RLS가 그대로 걸린다):
--   넣을 때: 판 1·휴지통 아님·시각은 서버 값으로. 작업공간마다 200줄(휴지통 포함)까지, 넘으면 GOAL_FULL.
--   고칠 때: 판 번호는 꼭 하나씩만 오른다(아니면 GOAL_STALE) — 화면은 '내가 본 판'을 조건으로 고치므로 다른 기기가 먼저 고쳤으면 0줄이 되어 덮어쓰지 않는다.
--            휴지통에 든 줄은 꺼내기(deleted_at → null) 말고는 못 고친다(GOAL_IN_TRASH). 휴지통에 넣는 시각·고친 시각은 서버 값.
--   지울 때: 휴지통에 든 줄만(restrictive 정책 app_goals_delete_trash_only). 그래서 화면의 [삭제]는 휴지통 표시이고, 영구 삭제는 휴지통에서만 된다.
-- 정리: 작업공간을 지우면(계정 삭제) 외래 키 cascade로 함께 사라진다(cascade는 표 주인 권한이라 위 지우기 정책에 걸리지 않는다).
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·예약·행 변경, 공유(app_collab_*)·공용 휴지통 함수(app_trash_*)·찾기·서버 AI·주간 보고·하루 타임라인·백업 읽기 길, 알림, 30일 자동 비우기, rtw 객체.
-- 짝: docs/20261226150000_goals_tab.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226150000')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public', 'private') and (c.relname = 'app_goals' or c.relname like 'app\_goals\_%' or c.relname like 'app\_goal\_%'))
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and (p.proname like 'app\_goals\_%' or p.proname like 'app\_goal\_%'))
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_operator_features')
         and conname = 'app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''full_app''')
     or to_regprocedure('auth.jwt()') is null
     or to_regprocedure('auth.uid()') is null
     or to_regclass('public.app_workspaces') is null then
    raise exception 'GOALS_TAB_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_goals (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  template text not null,
  preset text,
  status text not null default 'active',
  body jsonb not null default '{}'::jsonb,
  rev integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_goals_pkey primary key (id),
  constraint app_goals_name_check check (char_length(name) between 1 and 80 and name = btrim(name)),
  constraint app_goals_pick_check check (
    template in ('exam', 'job', 'blank')
    and (preset is null or preset ~ '^[a-z][a-z0-9_]{0,39}$')
    and status in ('active', 'paused', 'done')),
  constraint app_goals_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 100000),
  constraint app_goals_rev_check check (rev >= 1)
);
create index app_goals_workspace_idx on public.app_goals (workspace_id, created_at);

alter table public.app_goals enable row level security;
revoke all on table public.app_goals from public, anon, authenticated, service_role;
grant select, delete on table public.app_goals to authenticated;
grant insert (workspace_id, id, name, template, preset, status, body) on table public.app_goals to authenticated;
grant update (name, status, body, rev, deleted_at) on table public.app_goals to authenticated;

-- 주인이면서 전체 기능('full_app') 작업공간만. 읽는 조건은 질의마다 한 번 확인, 쓰는 줄은 줄마다 확인.
create policy app_goals_owner on public.app_goals for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
-- 바깥 앱에 내준 위임 열쇠(client_id가 든 로그인)는 읽지도 쓰지도 못한다(좁히기만 하는 정책).
create policy app_goals_no_delegate on public.app_goals as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
-- 지우기는 휴지통에 든 줄만(좁히기만 하는 정책). 살아 있는 줄을 지우라는 요청은 0줄이 된다.
create policy app_goals_delete_trash_only on public.app_goals as restrictive for delete to authenticated
  using (deleted_at is not null);

create function private.app_goal_guard()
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
    select pg_catalog.count(*) into v_n from public.app_goals t where t.workspace_id = new.workspace_id;
    if v_n >= 200 then
      raise exception using errcode = '54000', message = 'GOAL_FULL';
    end if;
    new.rev := 1;
    new.deleted_at := null;
    new.created_at := pg_catalog.now();
    new.updated_at := new.created_at;
    return new;
  end if;
  if old.deleted_at is not null then
    -- 휴지통에 든 줄: 꺼내기만(다른 칸은 그대로여야 한다).
    if new.deleted_at is not null or new.name is distinct from old.name or new.status is distinct from old.status
       or new.body is distinct from old.body then
      raise exception using errcode = '55000', message = 'GOAL_IN_TRASH';
    end if;
  end if;
  if new.rev is distinct from old.rev + 1 then
    raise exception using errcode = '40001', message = 'GOAL_STALE';
  end if;
  if new.deleted_at is not null then
    new.deleted_at := pg_catalog.now();
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
revoke all on function private.app_goal_guard() from public, anon, authenticated, service_role;
create trigger app_goals_guard before insert or update on public.app_goals for each row execute function private.app_goal_guard();

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class c where c.oid = 'public.app_goals'::regclass and c.relrowsecurity
        and c.relacl::text !~ '(^|[{,])(anon|service_role)?='
        and has_table_privilege('authenticated', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'delete')
        and not has_table_privilege('authenticated', c.oid, 'insert') and not has_table_privilege('authenticated', c.oid, 'update')
        and not has_table_privilege('authenticated', c.oid, 'truncate')
        and has_column_privilege('authenticated', c.oid, 'body', 'update') and has_column_privilege('authenticated', c.oid, 'body', 'insert')
        and not has_column_privilege('authenticated', c.oid, 'workspace_id', 'update')
        and not has_column_privilege('authenticated', c.oid, 'template', 'update')
        and not has_column_privilege('authenticated', c.oid, 'rev', 'insert')
        and not has_column_privilege('authenticated', c.oid, 'deleted_at', 'insert')
        and not has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
        and not has_any_column_privilege('service_role', c.oid, 'select,insert,update,references')) <> 1
     or (select count(*) from pg_policy p where p.polrelid = 'public.app_goals'::regclass and p.polroles = array['authenticated'::regrole::oid]) <> 3
     or (select count(*) from pg_policy p where p.polrelid = 'public.app_goals'::regclass) <> 3
     or (select count(*) from pg_policy p where p.polrelid = 'public.app_goals'::regclass and p.polpermissive) <> 1
     or (select count(*) from pg_proc p where p.oid = 'private.app_goal_guard()'::regprocedure
          and not p.prosecdef and p.proconfig = array['search_path=""']
          and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')
          and not has_function_privilege('authenticated', p.oid, 'execute')
          and coalesce(p.proacl::text, '=X') !~ '(^|[{,])(anon|service_role|authenticated)?=') <> 1
     or (select count(*) from pg_trigger t where t.tgrelid = 'public.app_goals'::regclass and not t.tgisinternal
          and t.tgfoid = 'private.app_goal_guard()'::regprocedure and t.tgenabled = 'O') <> 1 then
    raise exception 'GOALS_TAB_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226150000', 'goals_tab', array['GOALS-TAB: one owner-only table app_goals (RLS on; one permissive policy for the owner of a workspace allowed full_app, one restrictive policy refusing delegated client tokens, one restrictive policy allowing delete only for rows already in the trash; authenticated select/delete and column-level insert/update only; no anon, PUBLIC or service_role privilege; name, template, status and body size checks; removed with the workspace by cascade) + private.app_goal_guard trigger function (SECURITY INVOKER: 200-row cap, revision must rise by one, trashed rows can only be restored, server timestamps). Requires 20261225020000 slim_users_ai_off. No definer function, no allow-list key change, no change to existing tables, policies, grants, functions, triggers, jobs or rows.']);
commit;
