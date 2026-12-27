begin;
-- MIND-TAB DB(설계 docs/design/mind-tab.md 3절, 사용자 결정 docs/design/approved/mind-tab.md). '생활 › 마음챙김' 칸의 저장 자리.
-- 새 기능은 전체 기능 작업공간 전용(이슈 #5071, 설계 docs/design/slim-users.md): 허용 표에 'full_app' 줄이 없는 작업공간은 서버가 읽기·쓰기 모두 거절한다.
-- 앞 단계: 20261225020000_slim_users_ai_off(허용 키 'full_app')의 기록이 있어야 한다(없으면 멈춘다). 허용 키 목록은 건드리지 않는다.
-- 무엇: 새 표 다섯 + 개수 상한 트리거 함수 하나 + 통째 지우기 함수 하나. 화면은 다음 PR(이 파일만으로는 아무것도 보이지 않음).
--   app_mind_pauses   잠깐 멈춤 하나(받은 말·세 칸·하고 싶은 답·다시 볼 때·고른 것·도움이 된 것)
--   app_mind_controls 일 하나를 두 칸으로(통제할 수 있는 것 / 그렇지 않은 것)
--   app_mind_moods    하루 하나(낱말 + 한 줄), 열쇠 (작업공간, 날짜)
--   app_mind_texts    내 말로 고친 문장(phrase) · 담은 말(line, 고정 목록 번호만) · 내 구절(own)
--   app_mind_prefs    작업공간마다 한 줄: 다시 볼 때 알림 켬(remind, 기본 꺼짐). 줄이 없으면 꺼짐.
--   설계 초안의 고친 문장 표와 담은 말 표는 둘 다 '짧은 글 한 줄'이라 kind로 가른 표 하나로 합쳤다. 알림 켬은 사람별 화면 기억(view_prefs)에
--   두지 않았다: 그 칸의 검사는 화면 기억 단계들이 줄 서서 통째로 다시 만드는 큰 제약이라 여기서 건드리지 않고, 이 칸의 것은 이 칸 표에 둔다(모두 삭제가 함께 지움).
-- 권한: 표마다 RLS 켬. 주인이면서 'full_app' 허용이 있는 작업공간만(읽기 조건은 private.app_my_feature_workspaces 한 번 확인,
--   쓰는 줄은 private.app_workspace_has_feature — 둘 다 안에서 주인(private.app_is_workspace_owner)을 먼저 본다).
--   바깥 앱에 내준 위임 열쇠(AI 연결)는 restrictive 정책으로 모두 거절(1판은 AI 연결 길 없음). anon·PUBLIC·service_role 권한 없음.
--   authenticated는 select·insert·delete와 '고치는 칸'만 update(작업공간·id·만든 때는 못 고침).
--   SECURITY DEFINER 없음: 통째 지우기도 부른 사람 권한(INVOKER)으로 RLS를 그대로 지나 자기 줄만 지운다.
-- 상한(서버): 받은 말·답 2,000자, 세 칸·그렇지 않은 것 500자, 내 구절 300자, 한 줄 칸 200자, 배열 10~12개, 고르는 값은 정한 낱말만.
--   줄 수는 작업공간마다 잠깐 멈춤 3,000 · 두 칸 3,000 · 하루 낱말 5,000 · 짧은 글 600 (넘으면 MIND_FULL).
-- 정리: 작업공간을 지우면(계정 삭제) 외래 키 cascade로 함께 사라진다. 휴지통 칸·트리거 없음(줄 삭제는 바로 지움).
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·예약·행 변경, 공유(app_collab_*)·휴지통(app_trash_*)·찾기·서버 AI·백업 읽기 길, 알림, rtw 객체.
-- 짝: docs/20261226130000_mind_tab.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226130000')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public', 'private') and c.relname like 'app\_mind\_%')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_mind\_%')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_operator_features')
         and conname = 'app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''full_app''')
     or to_regprocedure('auth.jwt()') is null
     or to_regprocedure('auth.uid()') is null
     or to_regclass('public.app_workspaces') is null then
    raise exception 'MIND_TAB_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 잠깐 멈춤. 받은 말이나 하고 싶은 답 가운데 하나는 있어야 한다. 고른 것(outcome)이 null이면 아직 다시 보지 않은 것.
create table public.app_mind_pauses (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  said text not null default '',
  place text,
  first text[] not null default '{}',
  fact text not null default '',
  took text not null default '',
  other text not null default '',
  unfair boolean not null default false,
  reply text not null default '',
  final text not null default '',
  review_at timestamptz not null,
  outcome text,
  helped text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_mind_pauses_pkey primary key (id),
  constraint app_mind_pauses_text_check check (
    char_length(said) <= 2000 and char_length(reply) <= 2000 and char_length(final) <= 2000
    and char_length(fact) <= 500 and char_length(took) <= 500 and char_length(other) <= 500
    and (said <> '' or reply <> '')),
  constraint app_mind_pauses_pick_check check (
    (place is null or place in ('messenger', 'meeting', 'phone', 'face'))
    and (outcome is null or outcome in ('keep', 'edit', 'drop'))
    and cardinality(first) <= 3 and first <@ array['breath', 'leave', 'putdown']::text[]
    and cardinality(helped) <= 5 and helped <@ array['breath', 'leave', 'putdown', 'time', 'write']::text[])
);
create index app_mind_pauses_workspace_idx on public.app_mind_pauses (workspace_id, created_at desc);

-- 2) 통제할 수 있는 것과 그렇지 않은 것. did = 내가 한 것(여러 줄), next = 다음에 할 작은 것 하나, outside = 그렇지 않은 것.
create table public.app_mind_controls (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  day date not null,
  what text not null,
  did text[] not null default '{}',
  next text not null default '',
  outside text not null default '',
  created_at timestamptz not null default now(),
  constraint app_mind_controls_pkey primary key (id),
  constraint app_mind_controls_text_check check (
    char_length(what) between 1 and 200 and char_length(next) <= 200 and char_length(outside) <= 500
    and cardinality(did) <= 10 and array_position(did, null) is null
    and char_length(array_to_string(did, '')) <= 2000)
);
create index app_mind_controls_workspace_idx on public.app_mind_controls (workspace_id, day desc);

-- 3) 오늘 마음. 하루 한 줄(같은 날 다시 저장하면 고침). 낱말은 정한 열둘만.
create table public.app_mind_moods (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  day date not null,
  words text[] not null default '{}',
  line text not null default '',
  updated_at timestamptz not null default now(),
  constraint app_mind_moods_pkey primary key (workspace_id, day),
  constraint app_mind_moods_check check (
    char_length(line) <= 200 and cardinality(words) <= 12
    and words <@ array['calm', 'proud', 'grateful', 'excited', 'soso', 'tired', 'stuffy', 'hurt', 'anxious', 'angry', 'low', 'lonely']::text[]
    and (cardinality(words) > 0 or line <> ''))
);

-- 4) 짧은 글. phrase = 이렇게 말해보기에서 내 말로 고친 문장(tag = 갈래, slot = 본보기 자리 또는 null = 내 문장),
--    line = 곁에 둘 말에서 담은 것(고정 목록 번호만, 글은 앱 안 파일에 있음), own = 내 구절(글 + 누구·어디서).
create table public.app_mind_texts (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  kind text not null,
  tag text,
  slot smallint,
  line_id integer,
  body text,
  source text,
  created_at timestamptz not null default now(),
  constraint app_mind_texts_pkey primary key (id),
  constraint app_mind_texts_shape_check check (
    (kind = 'phrase' and tag in ('ask', 'request', 'refuse', 'pause', 'repair', 'boundary')
       and (slot is null or slot between 0 and 9) and line_id is null and source is null
       and body is not null and char_length(body) between 1 and 200)
    or (kind = 'line' and line_id between 1 and 100000 and tag is null and slot is null and body is null and source is null)
    or (kind = 'own' and tag is null and slot is null and line_id is null
       and body is not null and char_length(body) between 1 and 300
       and (source is null or char_length(source) between 1 and 200)))
);
create unique index app_mind_texts_phrase_unique on public.app_mind_texts (workspace_id, tag, slot) where kind = 'phrase' and slot is not null;
create unique index app_mind_texts_line_unique on public.app_mind_texts (workspace_id, line_id) where kind = 'line';
create index app_mind_texts_workspace_idx on public.app_mind_texts (workspace_id, kind, created_at desc);

-- 5) 설정. 작업공간마다 한 줄(없으면 꺼짐).
create table public.app_mind_prefs (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  remind boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint app_mind_prefs_pkey primary key (workspace_id)
);

alter table public.app_mind_pauses enable row level security;
alter table public.app_mind_controls enable row level security;
alter table public.app_mind_moods enable row level security;
alter table public.app_mind_texts enable row level security;
alter table public.app_mind_prefs enable row level security;

revoke all on table public.app_mind_pauses from public, anon, authenticated, service_role;
revoke all on table public.app_mind_controls from public, anon, authenticated, service_role;
revoke all on table public.app_mind_moods from public, anon, authenticated, service_role;
revoke all on table public.app_mind_texts from public, anon, authenticated, service_role;
revoke all on table public.app_mind_prefs from public, anon, authenticated, service_role;
grant select, insert, delete on table public.app_mind_pauses to authenticated;
grant select, insert, delete on table public.app_mind_controls to authenticated;
grant select, insert, delete on table public.app_mind_moods to authenticated;
grant select, insert, delete on table public.app_mind_texts to authenticated;
grant select, insert, delete on table public.app_mind_prefs to authenticated;
grant update (said, place, first, fact, took, other, unfair, reply, final, review_at, outcome, helped, updated_at) on table public.app_mind_pauses to authenticated;
grant update (day, what, did, next, outside) on table public.app_mind_controls to authenticated;
grant update (words, line, updated_at) on table public.app_mind_moods to authenticated;
grant update (body, source) on table public.app_mind_texts to authenticated;
grant update (remind, updated_at) on table public.app_mind_prefs to authenticated;

-- 주인이면서 전체 기능('full_app') 작업공간만. 읽는 조건은 질의마다 한 번 확인, 쓰는 줄은 줄마다 확인.
create policy app_mind_pauses_owner on public.app_mind_pauses for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy app_mind_controls_owner on public.app_mind_controls for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy app_mind_moods_owner on public.app_mind_moods for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy app_mind_texts_owner on public.app_mind_texts for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy app_mind_prefs_owner on public.app_mind_prefs for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));

-- 바깥 앱에 내준 위임 열쇠(client_id가 든 로그인)는 읽지도 쓰지도 못한다(좁히기만 하는 정책).
create policy app_mind_pauses_no_delegate on public.app_mind_pauses as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
create policy app_mind_controls_no_delegate on public.app_mind_controls as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
create policy app_mind_moods_no_delegate on public.app_mind_moods as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
create policy app_mind_texts_no_delegate on public.app_mind_texts as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
create policy app_mind_prefs_no_delegate on public.app_mind_prefs as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');

-- 6) 줄 수 상한(넣을 때만, 설정 표는 작업공간마다 한 줄이라 상한이 없다). 부른 사람 권한으로 세므로 자기 작업공간 줄만 센다. 오류 글에는 줄 내용이 없다.
create function private.app_mind_cap()
returns trigger
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_n bigint;
  v_max bigint;
begin
  if tg_table_name = 'app_mind_pauses' then
    select pg_catalog.count(*) into v_n from public.app_mind_pauses t where t.workspace_id = new.workspace_id;
    v_max := 3000;
  elsif tg_table_name = 'app_mind_controls' then
    select pg_catalog.count(*) into v_n from public.app_mind_controls t where t.workspace_id = new.workspace_id;
    v_max := 3000;
  elsif tg_table_name = 'app_mind_moods' then
    select pg_catalog.count(*) into v_n from public.app_mind_moods t where t.workspace_id = new.workspace_id;
    v_max := 5000;
  else
    select pg_catalog.count(*) into v_n from public.app_mind_texts t where t.workspace_id = new.workspace_id;
    v_max := 600;
  end if;
  if v_n >= v_max then
    raise exception using errcode = '54000', message = 'MIND_FULL';
  end if;
  return new;
end
$$;
revoke all on function private.app_mind_cap() from public, anon, authenticated, service_role;

create trigger app_mind_pauses_cap before insert on public.app_mind_pauses for each row execute function private.app_mind_cap();
create trigger app_mind_controls_cap before insert on public.app_mind_controls for each row execute function private.app_mind_cap();
create trigger app_mind_moods_cap before insert on public.app_mind_moods for each row execute function private.app_mind_cap();
create trigger app_mind_texts_cap before insert on public.app_mind_texts for each row execute function private.app_mind_cap();

-- 7) 통째 지우기('모두 삭제'). 부른 사람이 주인인 작업공간의 다섯 표 줄을 한 번에 지우고 지운 줄 수를 돌려준다.
--    INVOKER라 RLS가 그대로 걸린다(남의 줄 0). 비로그인·위임 열쇠·허용 없는 작업공간은 거절.
create function public.app_mind_delete_all()
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ws uuid[];
  v_n integer := 0;
  v_step integer;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = '42501', message = 'MIND_REFUSED';
  end if;
  v_ws := array(select private.app_my_feature_workspaces('full_app'));
  if pg_catalog.cardinality(v_ws) < 1 then
    raise exception using errcode = '42501', message = 'MIND_REFUSED';
  end if;
  delete from public.app_mind_pauses t where t.workspace_id = any (v_ws);
  get diagnostics v_step = row_count; v_n := v_n + v_step;
  delete from public.app_mind_controls t where t.workspace_id = any (v_ws);
  get diagnostics v_step = row_count; v_n := v_n + v_step;
  delete from public.app_mind_moods t where t.workspace_id = any (v_ws);
  get diagnostics v_step = row_count; v_n := v_n + v_step;
  delete from public.app_mind_texts t where t.workspace_id = any (v_ws);
  get diagnostics v_step = row_count; v_n := v_n + v_step;
  delete from public.app_mind_prefs t where t.workspace_id = any (v_ws);
  get diagnostics v_step = row_count; v_n := v_n + v_step;
  return v_n;
end
$$;
revoke all on function public.app_mind_delete_all() from public, anon, authenticated, service_role;
grant execute on function public.app_mind_delete_all() to authenticated;

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
        and c.relname in ('app_mind_pauses', 'app_mind_controls', 'app_mind_moods', 'app_mind_texts', 'app_mind_prefs')
        and c.relacl::text !~ '(^|[{,])(anon|service_role)?='
        and has_table_privilege('authenticated', c.oid, 'select') and not has_table_privilege('authenticated', c.oid, 'update')
        and not has_table_privilege('authenticated', c.oid, 'truncate')
        and not has_table_privilege('anon', c.oid, 'select') and not has_table_privilege('service_role', c.oid, 'select')) <> 5
     or (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
        and c.relname like 'app\_mind\_%' and p.polroles = array['authenticated'::regrole::oid]) <> 10
     or (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
        and c.relname like 'app\_mind\_%') <> 10
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private') and p.proname in ('app_mind_cap', 'app_mind_delete_all')
          and not p.prosecdef and p.proconfig = array['search_path=""']
          and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')
          and coalesce(p.proacl::text, '=X') !~ '(^|[{,])(anon|service_role)?=') <> 2
     or not has_function_privilege('authenticated', 'public.app_mind_delete_all()', 'execute')
     or has_function_privilege('authenticated', 'private.app_mind_cap()', 'execute') then
    raise exception 'MIND_TAB_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226130000', 'mind_tab', array['MIND-TAB: five owner-only tables app_mind_pauses, app_mind_controls, app_mind_moods, app_mind_texts, app_mind_prefs (RLS on; one permissive policy for the owner of a workspace allowed full_app and one restrictive policy refusing delegated client tokens per table; authenticated select/insert/delete and column-level update only; no anon, PUBLIC or service_role privilege; length, count and fixed-word checks; removed with the workspace by cascade) + private.app_mind_cap row-count trigger function + public.app_mind_delete_all (SECURITY INVOKER, authenticated only). Requires 20261225020000 slim_users_ai_off. No definer function, no allow-list key change, no change to existing tables, policies, grants, functions, triggers, jobs or rows.']);
commit;
