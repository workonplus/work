begin;
-- 보드 링크 공유 ①(서버·DB). 설계: docs/design/board-share-security.md 5절.
-- 보드 하나를 기존 공유 링크 길(app_share_pages + app_share_page_links + share-page-read)로 공유한다. 새 공개 길을 만들지 않는다.
-- 무엇: 새 표 1개(app_board_share_pages: 공유 페이지 줄 하나 ↔ 보드 하나 + 공유를 누른 순간의 사본)와 본 횟수 함수 1개.
--   기존 표·정책·권한·트리거·자료는 한 줄도 바꾸지 않는다.
--   - 사본은 로그인한 주인이 부르는 서버 함수(share-page-media)가 주인 토큰으로 원본을 읽어 허용 목록으로 지은 뒤 서버 키로 넣는다.
--   - 로그인 없는 읽기(share-page-read)는 링크 → 페이지 → 이 표의 사본만 읽는다(원본 보드 표를 읽지 않는다).
--   - 공유 멈춤 = 페이지 status draft + 사본 비움. 보드를 지우면 board_id가 비고(on delete set null) 읽기 함수가 404로 본다.
-- 보안(AGENTS.md 3절):
--   - RLS 켬. authenticated: owner 읽기 정책 하나(한 번만 묻기: private.app_my_owner_workspaces), 그것도 snapshot 칸을 뺀 칸만. 넣기·고치기·지우기 권한 없음(화면이 사본을 직접 쓸 수 없다).
--   - anon·PUBLIC 권한 없음. service_role: 필요한 칸만 읽기·넣기·고치기(지우기 없음).
--   - 함수 app_board_share_seen: SECURITY INVOKER, search_path 고정, 실행권은 service_role만. 본 횟수 숫자 하나만 올린다(누가 봤는지 적지 않는다).
-- 짝: docs/20261226110000_board_share.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226110000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261020005000' and name = 'share_pages_links') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261205140000' and name = 'note_boards_folders') <> 1
     or to_regclass('public.app_board_share_pages') is not null
     or to_regprocedure('public.app_board_share_seen(uuid)') is not null
     or to_regclass('public.app_share_pages') is null
     or to_regclass('public.app_share_page_links') is null
     or to_regclass('public.app_note_boards') is null
     or current_setting('server_version_num')::integer < 150000
     or not exists (select 1 from pg_class where oid = 'public.app_share_pages'::regclass and relrowsecurity)
     or not exists (select 1 from pg_class where oid = 'public.app_note_boards'::regclass and relrowsecurity)
     or not exists (select 1 from pg_proc
         where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) then
    raise exception 'BOARD_SHARE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 공유 짝 + 사본. 페이지를 지우면 짝도 지워진다. 보드를 지우면 board_id만 비고 읽기 함수가 404로 본다(사본만 남아 열리는 일 없음).
create table public.app_board_share_pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  page_id uuid not null references public.app_share_pages(id) on delete cascade,
  board_id text,
  snapshot jsonb,
  snapshot_bytes integer not null default 0,
  taken_at timestamptz,
  source_hash text,
  views integer not null default 0,
  created_at timestamptz not null default now(),
  constraint app_board_share_pages_page_key unique (page_id),
  constraint app_board_share_pages_board_key unique (workspace_id, board_id),
  constraint app_board_share_pages_board_fkey foreign key (workspace_id, board_id)
    references public.app_note_boards(workspace_id, id) on delete set null (board_id),
  constraint app_board_share_pages_board_check check (board_id is null or board_id ~ '^b[0-9a-z]{6,12}$'),
  constraint app_board_share_pages_snapshot_check check (
    (snapshot is null and taken_at is null and snapshot_bytes = 0 and source_hash is null)
    or (snapshot is not null and jsonb_typeof(snapshot) = 'object' and taken_at is not null
        and snapshot_bytes between 1 and 2097152 and pg_column_size(snapshot) <= 4194304
        and source_hash ~ '^[0-9a-f]{64}$')),
  constraint app_board_share_pages_views_check check (views >= 0)
);
create index app_board_share_pages_workspace_idx on public.app_board_share_pages(workspace_id);

-- 권한: 호스팅 기본 권한을 모두 걷어 낸다.
alter table public.app_board_share_pages enable row level security;
revoke all on table public.app_board_share_pages from public, anon, authenticated, service_role;
grant select (id, workspace_id, page_id, board_id, snapshot_bytes, taken_at, source_hash, views, created_at) on table public.app_board_share_pages to authenticated;
grant select (page_id, board_id, snapshot, taken_at, views) on table public.app_board_share_pages to service_role;
grant insert (workspace_id, page_id, board_id) on table public.app_board_share_pages to service_role;
grant update (snapshot, snapshot_bytes, taken_at, source_hash, views) on table public.app_board_share_pages to service_role;

create policy board_share_pages_owner_read on public.app_board_share_pages for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));

-- 본 횟수 +1. 사본이 있는(공유 중인) 줄만. 누가·어디서·언제 봤는지는 적지 않는다.
create function public.app_board_share_seen(p_page uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.app_board_share_pages set views = views + 1
   where page_id = p_page and snapshot is not null and views < 2000000000;
$$;
revoke all on function public.app_board_share_seen(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_board_share_seen(uuid) to service_role;

-- 사후 확인: RLS 켜짐, 정책 1개(authenticated 읽기만), anon·PUBLIC 권한 없음, authenticated 쓰기 권한 없음. 다르면 전체 취소.
do $$
begin
  if not exists (select 1 from pg_class where oid = 'public.app_board_share_pages'::regclass and relrowsecurity)
     or exists (select 1 from pg_class where oid = 'public.app_board_share_pages'::regclass and relacl::text ~ '(^|[{,])(anon)?=')
     or exists (select 1 from pg_attribute where attrelid = 'public.app_board_share_pages'::regclass and attacl::text ~ '(^|[{,])(anon)?=')
     or (select count(*) from pg_policy where polrelid = 'public.app_board_share_pages'::regclass) <> 1
     or (select count(*) from pg_policy where polrelid = 'public.app_board_share_pages'::regclass
         and polcmd = 'r' and polroles = array['authenticated'::regrole]::oid[]) <> 1
     or has_table_privilege('authenticated', 'public.app_board_share_pages', 'insert')
     or has_table_privilege('authenticated', 'public.app_board_share_pages', 'update')
     or has_table_privilege('authenticated', 'public.app_board_share_pages', 'delete')
     or has_any_column_privilege('authenticated', 'public.app_board_share_pages', 'insert')
     or has_any_column_privilege('authenticated', 'public.app_board_share_pages', 'update')
     or has_column_privilege('authenticated', 'public.app_board_share_pages', 'snapshot', 'select')
     or has_function_privilege('anon', 'public.app_board_share_seen(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.app_board_share_seen(uuid)', 'execute') then
    raise exception 'BOARD_SHARE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226110000', 'board_share', array['보드 링크 공유 ①: app_board_share_pages (share page row ↔ one board + snapshot), owner read-only RLS, no anon, service_role column grants; app_board_share_seen (service_role only)']);
commit;
