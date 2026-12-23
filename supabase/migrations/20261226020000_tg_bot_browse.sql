begin;
-- TGBOT 둘러보기와 파일(설계 docs/design/tg-bot-commands.md 2.3절·10절, 약속 docs/design/tg-bot-build.md 2절 7-browse).
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 갈래는 적용 직전 정지.
-- 순서: 20261226000000(봇 연결 표·tgb_* 자리 함수) 뒤. 이 함수를 부르는 Edge tg-bot 배포보다 먼저.
-- 무엇:
--  1) 자리 함수 일곱을 채운다(같은 이름·서명·INVOKER·search_path ''·실행권 — create or replace, 다른 갈래 함수는 건드리지 않음):
--     tgb_library_list(자료실 폴더 안 보기·이름으로 폴더 찾기), tgb_library_find(자료 찾기), tgb_library_file(자료·노트 첨부 한 건의 드라이브 파일 번호 +
--     받기 합계 셈), tgb_library_file_add(올린 파일을 자료 한 줄로 — 계획/저장), tgb_note_folders(노트 폴더), tgb_notes_list(폴더 안 노트·최근 노트),
--     tgb_note_open(노트 한 건 글자).
--     함수마다 첫 일은 입력 칸 확인과 문지기(private.app_mcp_write_gate — 연결·끊기·스위치·상한). 표는 부른 사람 권한(주인 RLS·휴지통 숨김 정책) 그대로 읽는다.
--     휴지통 줄은 정책이 숨기고 조건으로도 한 번 더 뺀다. 잠근 노트 폴더(하위 포함)·이름만 적힌 옛 잠근 폴더의 노트는 목록에 없고, 번호로 열면 LOCKED
--     (기존 판정 private.app_mcp_note_locks·app_mcp_w_note_blocked 재사용).
--     목록은 한 번에 두 쪽(20줄)까지 준다(per) — 봇이 다음 쪽을 단추에 실어 두어, 넘길 때마다 읽기 상한을 쓰지 않게.
--  2) 새 표 public.app_tg_bot_downloads(작업공간·날짜마다 한 줄: 텔레그램으로 내보낸 바이트 합계·파일 수). RLS 켬·정책 없음·API 역할 권한 없음.
--     고치는 길은 private.app_tgb_download_take 하나(DEFINER — 표가 닫혀 있어 필요, search_path 고정, 부른 사람이 그 작업공간 주인일 때만, 더하기만).
--     한 파일 10 MB·하루(한국 날짜) 30 MB를 넘으면 더하지 않고 '안 됨'을 돌려준다(봇이 드라이브 링크로 답함). 8일 지난 줄은 그때 지운다.
--  3) 도우미(INVOKER): app_tgb_int(쪽 번호), app_tgb_lib_path·app_tgb_note_path(폴더 길 '위 › 아래'), app_tgb_free_name(같은 이름이면 번호 붙이기).
-- 안 하는 것: 기존 표·칸·정책·권한 변경, 문지기·한 입구(app_mcp_write·app_mcp_write_ext) 변경, 요청 전 함수(L1) 목록 변경, anon·PUBLIC 권한,
--   공유 권한·드라이브 호출(DB는 드라이브를 부르지 않는다), 지우기, rtw 객체.
-- 짝: docs/20261226020000_tg_bot_browse.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226020000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000') <> 1
     or (select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace and not p.prosecdef
           and p.oid in (to_regprocedure('private.app_mcp_w_tgb_library_list(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_library_find(jsonb)'),
                         to_regprocedure('private.app_mcp_w_tgb_library_file(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_library_file_add(jsonb)'),
                         to_regprocedure('private.app_mcp_w_tgb_note_folders(jsonb)'), to_regprocedure('private.app_mcp_w_tgb_notes_list(jsonb)'),
                         to_regprocedure('private.app_mcp_w_tgb_note_open(jsonb)'))
           and p.prosrc ~ 'NOT_READY') <> 7
     or to_regprocedure('private.app_mcp_write_gate(text)') is null
     or to_regprocedure('private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)') is null
     or to_regprocedure('private.app_mcp_w_keys(jsonb,text[])') is null
     or to_regprocedure('private.app_mcp_w_text(jsonb,text,integer,boolean)') is null
     or to_regprocedure('private.app_mcp_uuid(text)') is null
     or to_regprocedure('private.app_mcp_clip(text,integer)') is null
     or to_regprocedure('private.app_mcp_note_locks()') is null
     or to_regprocedure('private.app_mcp_w_note_blocked(jsonb,boolean,jsonb)') is null
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or to_regclass('public.app_tg_bot_downloads') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'private'::regnamespace
                 and p.proname in ('app_tgb_int', 'app_tgb_lib_path', 'app_tgb_note_path', 'app_tgb_free_name', 'app_tgb_download_take'))
     or (select count(*) from pg_class where oid in (to_regclass('public.app_library_folders'), to_regclass('public.app_library_folder_items'),
           to_regclass('public.app_documents'), to_regclass('public.app_notes'), to_regclass('public.app_note_folders')) and relrowsecurity) <> 5
     or (select count(*) from pg_policy where polname in ('app_documents_trash_hidden', 'app_library_folders_trash_hidden', 'app_notes_trash_hidden')
           and not polpermissive) <> 3
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_documents') and not attisdropped
           and attname in ('id', 'workspace_id', 'title', 'category', 'tags', 'drive_url', 'file_id', 'file_name', 'mime_type', 'file_size', 'visibility',
                           'uploaded_by', 'auto_classified', 'classification_note', 'reclassify_needed', 'created_at', 'updated_at', 'deleted_at')) <> 18
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_library_folders') and not attisdropped
           and attname in ('id', 'workspace_id', 'parent_id', 'name', 'sort_order', 'drive_folder_id', 'deleted_at')) <> 7
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_notes') and not attisdropped
           and attname in ('id', 'workspace_id', 'kind', 'title', 'raw_text', 'doc', 'metadata', 'attachments', 'ai_export_allowed', 'occurred_at',
                           'updated_at', 'deleted_at')) <> 12 then
    raise exception 'TG_BOT_BROWSE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 하루 받기 합계 ---------------------------------------------------------------------------------------
create table public.app_tg_bot_downloads (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  day date not null,
  bytes bigint not null default 0,
  files integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, day),
  constraint app_tg_bot_downloads_bytes_check check (bytes between 0 and 31457280),
  constraint app_tg_bot_downloads_files_check check (files between 0 and 100000)
);
alter table public.app_tg_bot_downloads enable row level security;
revoke all on table public.app_tg_bot_downloads from public, anon, authenticated, service_role;

-- 받기 한 건을 합계에 더한다. 넘으면 더하지 않는다. 표가 API 역할에 닫혀 있어 DEFINER(주인 확인은 안에서, 줄이기·지우기 입력 없음).
create function private.app_tgb_download_take(p_ws uuid, p_bytes bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_used bigint;
begin
  if p_ws is null or not private.app_is_workspace_owner(p_ws) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_bytes is null or p_bytes < 1 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tg_bot_downloads:' || p_ws::text, 0));
  delete from public.app_tg_bot_downloads d where d.workspace_id = p_ws and d.day < v_day - 8;
  select coalesce((select d.bytes from public.app_tg_bot_downloads d where d.workspace_id = p_ws and d.day = v_day), 0) into v_used;
  if p_bytes > 10485760 then
    return pg_catalog.jsonb_build_object('ok', false, 'why', 'FILE_LIMIT', 'used', v_used, 'day_limit', 31457280, 'file_limit', 10485760);
  end if;
  if v_used + p_bytes > 31457280 then
    return pg_catalog.jsonb_build_object('ok', false, 'why', 'DAY_LIMIT', 'used', v_used, 'day_limit', 31457280, 'file_limit', 10485760);
  end if;
  insert into public.app_tg_bot_downloads as d (workspace_id, day, bytes, files) values (p_ws, v_day, p_bytes, 1)
  on conflict (workspace_id, day) do update set bytes = d.bytes + excluded.bytes, files = d.files + 1, updated_at = pg_catalog.now()
    where d.workspace_id = p_ws and d.day = v_day;
  return pg_catalog.jsonb_build_object('ok', true, 'used', v_used + p_bytes, 'day_limit', 31457280, 'file_limit', 10485760);
end
$$;
revoke all on function private.app_tgb_download_take(uuid, bigint) from public, anon, service_role;
grant execute on function private.app_tgb_download_take(uuid, bigint) to authenticated;

-- 도우미 -----------------------------------------------------------------------------------------------

-- 정수 칸(없으면 기본값). 숫자가 아니거나 범위를 벗어나면 거절.
create function private.app_tgb_int(p_args jsonb, p_key text, p_min bigint, p_max bigint, p_default bigint)
returns bigint
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v bigint;
begin
  if p_args is null or not (p_args ? p_key) or pg_catalog.jsonb_typeof(p_args -> p_key) = 'null' then
    return p_default;
  end if;
  if pg_catalog.jsonb_typeof(p_args -> p_key) <> 'number' or (p_args ->> p_key) !~ '^[0-9]{1,12}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v := (p_args ->> p_key)::bigint;
  if v < p_min or v > p_max then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  return v;
end
$$;
revoke all on function private.app_tgb_int(jsonb, text, bigint, bigint, bigint) from public, anon, service_role;
grant execute on function private.app_tgb_int(jsonb, text, bigint, bigint, bigint) to authenticated;

-- 자료실 폴더 길 '위 › 아래'(12단까지). 휴지통 폴더는 정책이 숨겨 길에 나오지 않는다.
create function private.app_tgb_lib_path(p_ws uuid, p_folder uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive up as (
    select f.id, f.parent_id, f.name, 1 as lvl from public.app_library_folders f
     where f.id = p_folder and f.workspace_id = p_ws and f.deleted_at is null
    union all
    select f.id, f.parent_id, f.name, up.lvl + 1 from public.app_library_folders f join up on f.id = up.parent_id
     where f.workspace_id = p_ws and f.deleted_at is null and up.lvl < 12
  )
  select pg_catalog.string_agg(up.name, ' › ' order by up.lvl desc) from up
$$;
revoke all on function private.app_tgb_lib_path(uuid, uuid) from public, anon, service_role;
grant execute on function private.app_tgb_lib_path(uuid, uuid) to authenticated;

-- 노트 폴더 길.
create function private.app_tgb_note_path(p_ws uuid, p_folder uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive up as (
    select f.id, f.parent_id, f.name, 1 as lvl from public.app_note_folders f where f.id = p_folder and f.workspace_id = p_ws
    union all
    select f.id, f.parent_id, f.name, up.lvl + 1 from public.app_note_folders f join up on f.id = up.parent_id
     where f.workspace_id = p_ws and up.lvl < 12
  )
  select pg_catalog.string_agg(up.name, ' › ' order by up.lvl desc) from up
$$;
revoke all on function private.app_tgb_note_path(uuid, uuid) from public, anon, service_role;
grant execute on function private.app_tgb_note_path(uuid, uuid) to authenticated;

-- 같은 자리(그 폴더, 폴더가 없으면 폴더 밖 자료)에 같은 파일 이름이 있거나 p_taken(이번 묶음에서 먼저 정한 이름)에 있으면 '이름 (2).확장자'처럼 번호를 붙인다.
create function private.app_tgb_free_name(p_ws uuid, p_folder uuid, p_name text, p_taken text[])
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_dot integer := pg_catalog.length(p_name) - pg_catalog.strpos(pg_catalog.reverse(p_name), '.') + 1;
  v_base text;
  v_ext text := '';
  v_try text := p_name;
  v_n integer := 1;
begin
  if pg_catalog.strpos(p_name, '.') > 1 and v_dot > 1 and pg_catalog.length(p_name) - v_dot between 1 and 10 then
    v_base := pg_catalog.left(p_name, v_dot - 1);
    v_ext := pg_catalog.substr(p_name, v_dot);
  else
    v_base := p_name;
  end if;
  loop
    exit when pg_catalog.lower(v_try) <> all (coalesce(p_taken, '{}'::text[]))
      and not exists (
        select 1 from public.app_documents d
         where d.workspace_id = p_ws and d.deleted_at is null and pg_catalog.lower(d.file_name) = pg_catalog.lower(v_try)
           and case when p_folder is null
                    then not exists (select 1 from public.app_library_folder_items i where i.document_id = d.id)
                    else exists (select 1 from public.app_library_folder_items i where i.document_id = d.id and i.folder_id = p_folder) end);
    v_n := v_n + 1;
    if v_n > 500 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_try := pg_catalog.left(v_base, 240) || ' (' || v_n::text || ')' || v_ext;
  end loop;
  return v_try;
end
$$;
revoke all on function private.app_tgb_free_name(uuid, uuid, text, text[]) from public, anon, service_role;
grant execute on function private.app_tgb_free_name(uuid, uuid, text, text[]) to authenticated;

-- 자료실 ------------------------------------------------------------------------------------------------

-- tgb_library_list {folder_id?, name?, page?, per?}: 폴더 안(없으면 맨 위) — 하위 폴더 먼저(정한 순서), 그다음 자료(바뀐 날 최신순).
--   쪽은 10줄, per(10 또는 20)는 그 쪽부터 몇 줄을 줄지. name: 이름이 꼭 같은 폴더가 하나면 그 안, 여럿이면 choices(길), 없으면 near(가까운 이름 6개).
create or replace function private.app_mcp_w_tgb_library_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_name text;
  v_page integer;
  v_per integer;
  v_ids uuid[];
  v_folder jsonb;
  v_total integer;
  v_rows jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['folder_id', 'name', 'page', 'per']);
  v_ws := private.app_mcp_write_gate('tgb_library_list');
  v_page := private.app_tgb_int(p_args, 'page', 1, 500, 1)::integer;
  v_per := private.app_tgb_int(p_args, 'per', 10, 20, 10)::integer;
  v_name := private.app_mcp_w_text(p_args, 'name', 40, false);
  if private.app_mcp_w_text(p_args, 'folder_id', 36, false) is not null then
    v_id := private.app_mcp_uuid(p_args ->> 'folder_id');
  end if;
  if v_id is not null and v_name is not null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_name is not null then
    select coalesce(pg_catalog.array_agg(f.id order by f.sort_order, f.id), '{}') into v_ids
      from public.app_library_folders f
     where f.workspace_id = v_ws and f.deleted_at is null and pg_catalog.lower(f.name) = pg_catalog.lower(v_name);
    if pg_catalog.cardinality(v_ids) = 0 then
      return pg_catalog.jsonb_build_object('found', 0, 'near', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'path', private.app_tgb_lib_path(v_ws, k.id)) order by k.name, k.id)
          from (select f.id, f.name from public.app_library_folders f
                 where f.workspace_id = v_ws and f.deleted_at is null
                   and pg_catalog.strpos(pg_catalog.lower(f.name), pg_catalog.lower(v_name)) > 0
                 order by f.name, f.id limit 6) k), '[]'::jsonb));
    end if;
    if pg_catalog.cardinality(v_ids) > 1 then
      return pg_catalog.jsonb_build_object('found', pg_catalog.cardinality(v_ids), 'choices', (
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'path', private.app_tgb_lib_path(v_ws, k.id)) order by k.ord)
          from (select x.id, x.ord from pg_catalog.unnest(v_ids) with ordinality x(id, ord) order by x.ord limit 10) k));
    end if;
    v_id := v_ids[1];
  end if;
  if v_id is not null then
    select pg_catalog.jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id, 'path', private.app_tgb_lib_path(v_ws, f.id))
      into v_folder
      from public.app_library_folders f where f.id = v_id and f.workspace_id = v_ws and f.deleted_at is null;
    if v_folder is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
  end if;

  with subs as (
    select f.id, f.name, f.sort_order from public.app_library_folders f
     where f.workspace_id = v_ws and f.deleted_at is null and f.parent_id is not distinct from v_id
  ), docs as (
    select d.id, d.title, d.file_name, d.mime_type, d.file_size, d.file_id is not null as has_file, coalesce(d.updated_at, d.created_at) as at
      from public.app_documents d
     where d.workspace_id = v_ws and d.deleted_at is null
       and case when v_id is null
                then not exists (select 1 from public.app_library_folder_items i where i.document_id = d.id)
                else exists (select 1 from public.app_library_folder_items i where i.document_id = d.id and i.folder_id = v_id) end
  ), lines as (
    select 0 as k, pg_catalog.row_number() over (order by s.sort_order, s.name, s.id) as n,
           pg_catalog.jsonb_build_object('type', 'folder', 'id', s.id, 'name', s.name,
             'folders', (select pg_catalog.count(*) from public.app_library_folders c
                          where c.parent_id = s.id and c.workspace_id = v_ws and c.deleted_at is null),
             'files', (select pg_catalog.count(*) from public.app_library_folder_items i join public.app_documents d2 on d2.id = i.document_id
                        where i.folder_id = s.id and d2.workspace_id = v_ws and d2.deleted_at is null)) as j
      from subs s
    union all
    select 1, pg_catalog.row_number() over (order by d.at desc nulls last, d.id),
           pg_catalog.jsonb_build_object('type', 'file', 'id', d.id,
             'title', private.app_mcp_clip(coalesce(nullif(pg_catalog.btrim(d.title), ''), d.file_name), 120),
             'name', private.app_mcp_clip(d.file_name, 160), 'mime', private.app_mcp_clip(d.mime_type, 127), 'size', d.file_size,
             'has_file', d.has_file, 'date', (d.at at time zone 'Asia/Seoul')::date)
      from docs d
  ), numbered as (
    select l.j, pg_catalog.row_number() over (order by l.k, l.n) as rn from lines l
  )
  select (select pg_catalog.count(*)::integer from numbered),
         coalesce((select pg_catalog.jsonb_agg(x.j order by x.rn) from numbered x
                    where x.rn > (v_page - 1) * 10 and x.rn <= (v_page - 1) * 10 + v_per), '[]'::jsonb)
    into v_total, v_rows;
  return pg_catalog.jsonb_build_object('found', 1, 'folder', v_folder, 'rows', v_rows, 'total', v_total, 'page', v_page,
    'pages', greatest(1, (v_total + 9) / 10));
end
$$;
revoke all on function private.app_mcp_w_tgb_library_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_list(jsonb) to authenticated;

-- tgb_library_find {query, page?, per?}: 자료실 전체에서 제목·파일 이름에 낱말(6개까지)이 모두 든 자료. 최신순, 폴더 길과 함께.
create or replace function private.app_mcp_w_tgb_library_find(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_q text;
  v_page integer;
  v_per integer;
  v_words text[];
  v_total integer;
  v_rows jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['query', 'page', 'per']);
  v_ws := private.app_mcp_write_gate('tgb_library_find');
  v_q := private.app_mcp_w_text(p_args, 'query', 100, false);
  v_page := private.app_tgb_int(p_args, 'page', 1, 500, 1)::integer;
  v_per := private.app_tgb_int(p_args, 'per', 10, 20, 10)::integer;
  if v_q is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select coalesce(pg_catalog.array_agg(w), '{}') into v_words
    from (select distinct w from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.lower(v_q), '\s+')) w where w <> '' limit 6) x;
  with hits as (
    select d.id, d.title, d.file_name, d.mime_type, d.file_size, d.file_id is not null as has_file, coalesce(d.updated_at, d.created_at) as at,
           (select i.folder_id from public.app_library_folder_items i where i.document_id = d.id) as folder_id
      from public.app_documents d
     where d.workspace_id = v_ws and d.deleted_at is null
       and (select pg_catalog.bool_and(pg_catalog.strpos(pg_catalog.lower(coalesce(d.title, '') || ' ' || coalesce(d.file_name, '')), w) > 0)
              from pg_catalog.unnest(v_words) w) is not false
  ), live as (
    -- 휴지통 폴더에 든 자료는 뺀다(폴더가 휴지통이면 정책이 그 폴더 줄을 숨겨 아래 짝이 없다).
    select h.* from hits h
     where h.folder_id is null
        or exists (select 1 from public.app_library_folders f where f.id = h.folder_id and f.workspace_id = v_ws and f.deleted_at is null)
  ), numbered as (
    select l.*, pg_catalog.row_number() over (order by l.at desc nulls last, l.id) as rn from live l
  )
  select (select pg_catalog.count(*)::integer from numbered),
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'file', 'id', x.id,
             'title', private.app_mcp_clip(coalesce(nullif(pg_catalog.btrim(x.title), ''), x.file_name), 120),
             'name', private.app_mcp_clip(x.file_name, 160), 'mime', private.app_mcp_clip(x.mime_type, 127), 'size', x.file_size,
             'has_file', x.has_file, 'date', (x.at at time zone 'Asia/Seoul')::date,
             'path', case when x.folder_id is null then null else private.app_tgb_lib_path(v_ws, x.folder_id) end) order by x.rn)
           from numbered x where x.rn > (v_page - 1) * 10 and x.rn <= (v_page - 1) * 10 + v_per), '[]'::jsonb)
    into v_total, v_rows;
  return pg_catalog.jsonb_build_object('rows', v_rows, 'total', v_total, 'page', v_page, 'pages', greatest(1, (v_total + 9) / 10));
end
$$;
revoke all on function private.app_mcp_w_tgb_library_find(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_find(jsonb) to authenticated;

-- tgb_library_file {id} 또는 {note_id, index} (+ take?): 자료 한 건, 또는 노트 첨부 한 칸의 드라이브 파일 번호와 오늘 받은 합계.
--   봇은 여기서 받은 파일 번호만 드라이브에 묻는다(사용자가 친 값·단추 값의 파일 번호를 믿지 않는다).
--   take(바이트): 지금 그만큼 텔레그램으로 내보내려 한다 → 한 파일 10 MB·하루 30 MB 안이면 합계에 더하고 take.ok=true, 아니면 false(링크로 답할 것).
create or replace function private.app_mcp_w_tgb_library_file(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_note_id uuid;
  v_index integer;
  v_take bigint;
  v_file jsonb;
  v_note record;
  v_att jsonb;
  v_out jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['id', 'note_id', 'index', 'take']);
  v_ws := private.app_mcp_write_gate('tgb_library_file');
  v_take := private.app_tgb_int(p_args, 'take', 1, 1000000000000, null);
  if private.app_mcp_w_text(p_args, 'id', 36, false) is not null then
    v_id := private.app_mcp_uuid(p_args ->> 'id');
  end if;
  if private.app_mcp_w_text(p_args, 'note_id', 36, false) is not null then
    v_note_id := private.app_mcp_uuid(p_args ->> 'note_id');
  end if;
  v_index := private.app_tgb_int(p_args, 'index', 0, 199, null)::integer;
  if (v_id is null) = (v_note_id is null) or (v_note_id is null) <> (v_index is null) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_id is not null then
    select pg_catalog.jsonb_build_object('kind', 'document', 'id', d.id,
             'title', private.app_mcp_clip(coalesce(nullif(pg_catalog.btrim(d.title), ''), d.file_name), 120),
             'name', private.app_mcp_clip(d.file_name, 255), 'mime', private.app_mcp_clip(d.mime_type, 255), 'size', d.file_size,
             'drive_file_id', case when d.file_id ~ '^[A-Za-z0-9_-]{10,255}$' then d.file_id end,
             'date', (coalesce(d.updated_at, d.created_at) at time zone 'Asia/Seoul')::date,
             'path', (select private.app_tgb_lib_path(v_ws, i.folder_id) from public.app_library_folder_items i where i.document_id = d.id))
      into v_file
      from public.app_documents d
     where d.id = v_id and d.workspace_id = v_ws and d.deleted_at is null
       and not exists (select 1 from public.app_library_folder_items i
                        where i.document_id = d.id
                          and not exists (select 1 from public.app_library_folders f
                                           where f.id = i.folder_id and f.workspace_id = v_ws and f.deleted_at is null));
  else
    select n.id, n.metadata, n.ai_export_allowed, n.attachments into v_note
      from public.app_notes n where n.id = v_note_id and n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null;
    if not found then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, coalesce(private.app_mcp_note_locks(), '{}'::jsonb)) then
      raise exception using errcode = 'PT403', message = 'LOCKED';
    end if;
    if pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then
      v_att := v_note.attachments -> v_index;
    end if;
    if v_att is not null and pg_catalog.jsonb_typeof(v_att) = 'object' then
      v_file := pg_catalog.jsonb_build_object('kind', 'note_attachment', 'id', v_note.id, 'index', v_index,
        'title', private.app_mcp_clip(v_att ->> 'file_name', 120), 'name', private.app_mcp_clip(v_att ->> 'file_name', 255),
        'mime', private.app_mcp_clip(v_att ->> 'mime_type', 255),
        'size', case when (v_att ->> 'size_bytes') ~ '^[0-9]{1,12}$' then (v_att ->> 'size_bytes')::bigint end,
        'drive_file_id', case when (v_att ->> 'drive_file_id') ~ '^[A-Za-z0-9_-]{10,255}$' then v_att ->> 'drive_file_id' end,
        'date', null, 'path', null);
    end if;
  end if;
  if v_file is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  v_out := pg_catalog.jsonb_build_object('file', v_file);
  if v_take is not null then
    if v_file ->> 'drive_file_id' is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    v_out := v_out || pg_catalog.jsonb_build_object('take', private.app_tgb_download_take(v_ws, v_take));
  end if;
  return v_out;
end
$$;
revoke all on function private.app_mcp_w_tgb_library_file(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_file(jsonb) to authenticated;

-- tgb_library_file_add: 봇이 드라이브에 올린 파일을 자료 한 줄로.
--   {plan: true, folder_id?, names: [..10]} → 저장하지 않고 {folder, names: 겹치지 않게 번호 붙인 이름}만(드라이브에 올릴 이름·폴더를 먼저 정함).
--   {folder_id?, file_id, name, mime, size, title?} → 자료 1행(+ 폴더 연결) + 기록 1행. 같은 드라이브 파일이 이미 자료면 새로 만들지 않고 그 줄을 돌려준다.
--   크기는 8 MB까지(봇 올리기 상한). 분류·출처·날짜는 채우지 않고 '다시 분류' 표시를 켠다(앱의 정돈이 맡는다).
create or replace function private.app_mcp_w_tgb_library_file_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_folder_id uuid;
  v_folder jsonb;
  v_plan boolean := false;
  v_names text[] := '{}';
  v_taken text[] := '{}';
  v_one text;
  v_file_id text;
  v_name text;
  v_mime text;
  v_size bigint;
  v_title text;
  v_doc public.app_documents%rowtype;
  v_again boolean := false;
begin
  perform private.app_mcp_w_keys(p_args, array['plan', 'folder_id', 'names', 'file_id', 'name', 'mime', 'size', 'title']);
  v_ws := private.app_mcp_write_gate('tgb_library_file_add');
  if p_args ? 'plan' then
    if pg_catalog.jsonb_typeof(p_args -> 'plan') <> 'boolean' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_plan := (p_args ->> 'plan')::boolean;
  end if;
  if private.app_mcp_w_text(p_args, 'folder_id', 36, false) is not null then
    v_folder_id := private.app_mcp_uuid(p_args ->> 'folder_id');
    select pg_catalog.jsonb_build_object('id', f.id, 'name', f.name, 'path', private.app_tgb_lib_path(v_ws, f.id),
             'drive_folder_id', case when f.drive_folder_id ~ '^[A-Za-z0-9_-]{10,200}$' then f.drive_folder_id end)
      into v_folder
      from public.app_library_folders f where f.id = v_folder_id and f.workspace_id = v_ws and f.deleted_at is null;
    if v_folder is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
  end if;

  if v_plan then
    if p_args ?| array['file_id', 'name', 'mime', 'size', 'title'] or pg_catalog.jsonb_typeof(p_args -> 'names') is distinct from 'array' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if pg_catalog.jsonb_array_length(p_args -> 'names') not between 1 and 10
       or exists (select 1 from pg_catalog.jsonb_array_elements(p_args -> 'names') e
                   where pg_catalog.jsonb_typeof(e) <> 'string' or pg_catalog.char_length(pg_catalog.btrim(e #>> '{}')) not between 1 and 255
                      or (e #>> '{}') ~ '[[:cntrl:]/\\]') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    for v_one in select pg_catalog.btrim(x.e #>> '{}') from pg_catalog.jsonb_array_elements(p_args -> 'names') with ordinality x(e, ord) order by x.ord loop
      v_one := private.app_tgb_free_name(v_ws, v_folder_id, v_one, v_taken);
      v_names := v_names || v_one;
      v_taken := v_taken || pg_catalog.lower(v_one);
    end loop;
    return pg_catalog.jsonb_build_object('plan', true, 'folder', v_folder, 'names', pg_catalog.to_jsonb(v_names), 'size_limit', 8388608);
  end if;

  if p_args ? 'names' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_file_id := private.app_mcp_w_text(p_args, 'file_id', 255, false);
  v_name := private.app_mcp_w_text(p_args, 'name', 255, false);
  v_mime := private.app_mcp_w_text(p_args, 'mime', 255, false);
  v_title := private.app_mcp_w_text(p_args, 'title', 200, false);
  v_size := private.app_tgb_int(p_args, 'size', 1, 1000000000000, null);
  if v_file_id is null or v_file_id !~ '^[A-Za-z0-9_-]{10,255}$' or v_name is null or v_name ~ '[/\\]'
     or v_mime is null or v_mime !~ '^[^/[:space:]]{1,127}/[^/[:space:]]{1,127}$' or v_size is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if v_size > 8388608 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;
  -- 같은 요청이 두 번 와도(결과를 모른 채 다시 부름) 자료가 둘이 되지 않게: 그 작업공간에서 같은 드라이브 파일은 한 줄.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_tgb_library_file_add:' || v_ws::text, 0));
  select d.* into v_doc from public.app_documents d where d.workspace_id = v_ws and d.file_id = v_file_id and d.deleted_at is null limit 1;
  if found then
    v_again := true;
  else
    v_name := private.app_tgb_free_name(v_ws, v_folder_id, v_name, '{}'::text[]);
    insert into public.app_documents (workspace_id, title, category, tags, drive_url, file_id, file_name, mime_type, file_size, visibility,
                                      uploaded_by, auto_classified, classification_note, reclassify_needed)
    values (v_ws, coalesce(v_title, v_name), '기타', '{}'::text[], 'https://drive.google.com/file/d/' || v_file_id || '/view', v_file_id, v_name, v_mime, v_size,
            'private', (select auth.uid()), v_title is null, '텔레그램 봇으로 올림', true)
    returning * into v_doc;
    if v_folder_id is not null then
      -- 받는 폴더 트리거가 먼저 넣은 줄이 있으면 폴더만 바꾼다(자료 하나는 폴더 하나).
      update public.app_library_folder_items i set folder_id = v_folder_id where i.document_id = v_doc.id and i.workspace_id = v_ws;
      if not found then
        insert into public.app_library_folder_items (document_id, folder_id, workspace_id) values (v_doc.id, v_folder_id, v_ws);
      end if;
    end if;
    perform private.app_mcp_write_note(v_ws, 'tgb_library_file_add', 'document', v_doc.id, null, 'create', null, null, null,
      coalesce(v_doc.updated_at, v_doc.created_at));
  end if;
  return pg_catalog.jsonb_build_object('plan', false, 'again', v_again, 'document', pg_catalog.jsonb_build_object(
    'id', v_doc.id, 'title', private.app_mcp_clip(v_doc.title, 200), 'name', v_doc.file_name, 'drive_file_id', v_doc.file_id,
    'folder_id', (select i.folder_id from public.app_library_folder_items i where i.document_id = v_doc.id),
    'version', coalesce(v_doc.updated_at, v_doc.created_at)));
end
$$;
revoke all on function private.app_mcp_w_tgb_library_file_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_file_add(jsonb) to authenticated;

-- 노트 ---------------------------------------------------------------------------------------------------

-- tgb_note_folders {}: 맨 위 노트 폴더(잠근 폴더와 그 아래는 없음)와 폴더마다 하위 폴더 수·노트 수. 40개까지.
create or replace function private.app_mcp_w_tgb_note_folders(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_locks jsonb;
  v_covered uuid[];
  v_rows jsonb;
  v_total integer;
begin
  perform private.app_mcp_w_keys(p_args, array[]::text[]);
  v_ws := private.app_mcp_write_gate('tgb_note_folders');
  v_locks := coalesce(private.app_mcp_note_locks(), '{}'::jsonb);
  select coalesce(pg_catalog.array_agg(e::uuid), '{}') into v_covered
    from pg_catalog.jsonb_array_elements_text(coalesce(v_locks -> 'covered', '[]'::jsonb)) e;
  with tops as (
    select f.id, f.name, f.sort_order from public.app_note_folders f
     where f.workspace_id = v_ws and f.parent_id is null and f.id <> all (v_covered)
  )
  select (select pg_catalog.count(*)::integer from tops),
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'folder', 'id', k.id, 'name', k.name,
             'folders', (select pg_catalog.count(*) from public.app_note_folders c
                          where c.parent_id = k.id and c.workspace_id = v_ws and c.id <> all (v_covered)),
             'notes', (select pg_catalog.count(*) from public.app_notes n
                        where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null and n.metadata ->> 'folder_id' = k.id::text))
             order by k.sort_order, k.name, k.id)
           from (select t.* from tops t order by t.sort_order, t.name, t.id limit 40) k), '[]'::jsonb)
    into v_total, v_rows;
  return pg_catalog.jsonb_build_object('rows', v_rows, 'total', v_total);
end
$$;
revoke all on function private.app_mcp_w_tgb_note_folders(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_note_folders(jsonb) to authenticated;

-- tgb_notes_list {folder_id?, name?, page?, per?}: 폴더가 있으면 그 안(하위 폴더 먼저, 그다음 노트 최신순), 없으면 최근 노트(모든 폴더, 잠근 폴더 제외).
--   name: tgb_library_list와 같은 규칙(하나면 그 안, 여럿이면 choices, 없으면 near). 잠근 폴더는 이름으로도 찾아지지 않는다.
create or replace function private.app_mcp_w_tgb_notes_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_name text;
  v_page integer;
  v_per integer;
  v_locks jsonb;
  v_covered uuid[];
  v_top_names text[];
  v_ids uuid[];
  v_folder jsonb;
  v_total integer;
  v_rows jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['folder_id', 'name', 'page', 'per']);
  v_ws := private.app_mcp_write_gate('tgb_notes_list');
  v_page := private.app_tgb_int(p_args, 'page', 1, 500, 1)::integer;
  v_per := private.app_tgb_int(p_args, 'per', 10, 20, 10)::integer;
  v_name := private.app_mcp_w_text(p_args, 'name', 40, false);
  if private.app_mcp_w_text(p_args, 'folder_id', 36, false) is not null then
    v_id := private.app_mcp_uuid(p_args ->> 'folder_id');
  end if;
  if v_id is not null and v_name is not null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_locks := coalesce(private.app_mcp_note_locks(), '{}'::jsonb);
  select coalesce(pg_catalog.array_agg(e::uuid), '{}') into v_covered
    from pg_catalog.jsonb_array_elements_text(coalesce(v_locks -> 'covered', '[]'::jsonb)) e;
  select coalesce(pg_catalog.array_agg(e), '{}') into v_top_names
    from pg_catalog.jsonb_array_elements_text(coalesce(v_locks -> 'top_names', '[]'::jsonb)) e;
  if v_name is not null then
    select coalesce(pg_catalog.array_agg(f.id order by f.sort_order, f.id), '{}') into v_ids
      from public.app_note_folders f
     where f.workspace_id = v_ws and f.id <> all (v_covered) and pg_catalog.lower(f.name) = pg_catalog.lower(v_name);
    if pg_catalog.cardinality(v_ids) = 0 then
      return pg_catalog.jsonb_build_object('found', 0, 'near', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'path', private.app_tgb_note_path(v_ws, k.id)) order by k.name, k.id)
          from (select f.id, f.name from public.app_note_folders f
                 where f.workspace_id = v_ws and f.id <> all (v_covered)
                   and pg_catalog.strpos(pg_catalog.lower(f.name), pg_catalog.lower(v_name)) > 0
                 order by f.name, f.id limit 6) k), '[]'::jsonb));
    end if;
    if pg_catalog.cardinality(v_ids) > 1 then
      return pg_catalog.jsonb_build_object('found', pg_catalog.cardinality(v_ids), 'choices', (
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'path', private.app_tgb_note_path(v_ws, k.id)) order by k.ord)
          from (select x.id, x.ord from pg_catalog.unnest(v_ids) with ordinality x(id, ord) order by x.ord limit 10) k));
    end if;
    v_id := v_ids[1];
  end if;
  if v_id is not null then
    if v_id = any (v_covered) then
      raise exception using errcode = 'PT403', message = 'LOCKED';
    end if;
    select pg_catalog.jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id, 'path', private.app_tgb_note_path(v_ws, f.id))
      into v_folder
      from public.app_note_folders f where f.id = v_id and f.workspace_id = v_ws;
    if v_folder is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
  end if;

  with subs as (
    select f.id, f.name, f.sort_order from public.app_note_folders f
     where v_id is not null and f.workspace_id = v_ws and f.parent_id = v_id and f.id <> all (v_covered)
  ), base as (
    select n.id, n.title, n.raw_text, coalesce(n.updated_at, n.occurred_at) as at,
           case when n.metadata ->> 'folder_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (n.metadata ->> 'folder_id')::uuid end as folder_id,
           nullif(pg_catalog.btrim(coalesce(n.metadata ->> 'folder', '')), '') as folder_label,
           case when pg_catalog.jsonb_typeof(n.attachments) = 'array' then pg_catalog.jsonb_array_length(n.attachments) else 0 end as files
      from public.app_notes n
     where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null
  ), notes as (
    select b.* from base b
     where not (b.folder_id is not null and b.folder_id = any (v_covered))
       and not (b.folder_id is null and b.folder_label is not null and b.folder_label = any (v_top_names))
       and (v_id is null or b.folder_id = v_id)
  ), lines as (
    select 0 as k, pg_catalog.row_number() over (order by s.sort_order, s.name, s.id) as n,
           pg_catalog.jsonb_build_object('type', 'folder', 'id', s.id, 'name', s.name,
             'folders', (select pg_catalog.count(*) from public.app_note_folders c
                          where c.parent_id = s.id and c.workspace_id = v_ws and c.id <> all (v_covered)),
             'notes', (select pg_catalog.count(*) from public.app_notes n2
                        where n2.workspace_id = v_ws and n2.kind = 'note' and n2.deleted_at is null and n2.metadata ->> 'folder_id' = s.id::text)) as j
      from subs s
    union all
    select 1, pg_catalog.row_number() over (order by t.at desc nulls last, t.id),
           pg_catalog.jsonb_build_object('type', 'note', 'id', t.id,
             'title', private.app_mcp_clip(coalesce(nullif(pg_catalog.btrim(t.title), ''),
                        pg_catalog.split_part(pg_catalog.btrim(coalesce(t.raw_text, '')), pg_catalog.chr(10), 1)), 100),
             'folder', case when v_id is null then private.app_mcp_clip(coalesce(
                        (select f.name from public.app_note_folders f where f.id = t.folder_id and f.workspace_id = v_ws), t.folder_label), 40) end,
             'date', (t.at at time zone 'Asia/Seoul')::date, 'length', pg_catalog.char_length(coalesce(t.raw_text, '')), 'files', t.files)
      from notes t
  ), numbered as (
    select l.j, pg_catalog.row_number() over (order by l.k, l.n) as rn from lines l
  )
  select (select pg_catalog.count(*)::integer from numbered),
         coalesce((select pg_catalog.jsonb_agg(x.j order by x.rn) from numbered x
                    where x.rn > (v_page - 1) * 10 and x.rn <= (v_page - 1) * 10 + v_per), '[]'::jsonb)
    into v_total, v_rows;
  return pg_catalog.jsonb_build_object('found', 1, 'folder', v_folder, 'rows', v_rows, 'total', v_total, 'page', v_page,
    'pages', greatest(1, (v_total + 9) / 10));
end
$$;
revoke all on function private.app_mcp_w_tgb_notes_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_notes_list(jsonb) to authenticated;

-- tgb_note_open {id} 또는 {title} (+ page?): 노트 한 건의 본문 글자(raw_text — 앱이 저장할 때 편집기 글에서 뽑아 둔 칸, 표는 '칸 | 칸', 사진은 '[사진]').
--   3,000자씩 쪽으로 나눈다. blocks: 글자로 다 보이지 않는 것의 개수
--   (표·사진·파일 카드·넣은 기록·달력) — 봇이 꼭 알린다. attachments: 첨부 이름·크기(받기 단추용, 20개까지).
--   title: 제목이 꼭 같은 노트가 하나면 그 노트, 여럿이면 choices, 없으면 제목에 그 말이 든 노트 near(6개). 잠근 폴더의 노트는 제목으로 찾아지지 않고, 번호로 열면 LOCKED.
create or replace function private.app_mcp_w_tgb_note_open(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_title text;
  v_page integer;
  v_locks jsonb;
  v_ids uuid[];
  v_note record;
  v_text text;
  v_pages integer;
  v_blocks jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['id', 'title', 'page']);
  v_ws := private.app_mcp_write_gate('tgb_note_open');
  v_page := private.app_tgb_int(p_args, 'page', 1, 400, 1)::integer;
  v_title := private.app_mcp_w_text(p_args, 'title', 100, false);
  if private.app_mcp_w_text(p_args, 'id', 36, false) is not null then
    v_id := private.app_mcp_uuid(p_args ->> 'id');
  end if;
  if (v_id is null) = (v_title is null) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_locks := coalesce(private.app_mcp_note_locks(), '{}'::jsonb);
  if v_title is not null then
    with open_notes as (
      select n.id, coalesce(nullif(pg_catalog.btrim(n.title), ''),
                 pg_catalog.split_part(pg_catalog.btrim(coalesce(n.raw_text, '')), pg_catalog.chr(10), 1)) as shown,
             coalesce(n.updated_at, n.occurred_at) as at
        from public.app_notes n
       where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null
         and not private.app_mcp_w_note_blocked(n.metadata, n.ai_export_allowed, v_locks)
    )
    select coalesce(pg_catalog.array_agg(o.id order by o.at desc nulls last, o.id), '{}') into v_ids
      from open_notes o where pg_catalog.lower(pg_catalog.btrim(o.shown)) = pg_catalog.lower(v_title);
    if pg_catalog.cardinality(v_ids) = 0 then
      return pg_catalog.jsonb_build_object('found', 0, 'near', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'title', private.app_mcp_clip(k.shown, 100),
                 'date', (k.at at time zone 'Asia/Seoul')::date) order by k.at desc nulls last, k.id)
          from (select o.id, o.shown, o.at
                  from (select n.id, coalesce(nullif(pg_catalog.btrim(n.title), ''),
                                 pg_catalog.split_part(pg_catalog.btrim(coalesce(n.raw_text, '')), pg_catalog.chr(10), 1)) as shown,
                               coalesce(n.updated_at, n.occurred_at) as at
                          from public.app_notes n
                         where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null
                           and not private.app_mcp_w_note_blocked(n.metadata, n.ai_export_allowed, v_locks)) o
                 where pg_catalog.strpos(pg_catalog.lower(o.shown), pg_catalog.lower(v_title)) > 0
                 order by o.at desc nulls last, o.id limit 6) k), '[]'::jsonb));
    end if;
    if pg_catalog.cardinality(v_ids) > 1 then
      return pg_catalog.jsonb_build_object('found', pg_catalog.cardinality(v_ids), 'choices', (
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'title', private.app_mcp_clip(v_title, 100),
                 'folder', private.app_mcp_clip(coalesce((select f.name from public.app_note_folders f
                             where f.id::text = n.metadata ->> 'folder_id' and f.workspace_id = v_ws),
                             nullif(pg_catalog.btrim(coalesce(n.metadata ->> 'folder', '')), '')), 40),
                 'date', (coalesce(n.updated_at, n.occurred_at) at time zone 'Asia/Seoul')::date) order by x.ord)
          from (select y.id, y.ord from pg_catalog.unnest(v_ids) with ordinality y(id, ord) order by y.ord limit 10) x
          join public.app_notes n on n.id = x.id));
    end if;
    v_id := v_ids[1];
  end if;

  select n.id, n.title, n.raw_text, n.doc, n.metadata, n.ai_export_allowed, n.attachments, n.updated_at, n.occurred_at into v_note
    from public.app_notes n where n.id = v_id and n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, v_locks) then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  v_text := pg_catalog.regexp_replace(coalesce(v_note.raw_text, ''), '[\x01-\x08\x0b-\x1f\x7f]+', ' ', 'g');
  v_pages := greatest(1, (pg_catalog.char_length(v_text) + 2999) / 3000);
  -- 글자로 다 보이지 않는 것: 편집기 글(doc)의 블록 종류를 센다. 사진 줄(photo_row) 안의 사진도 image로 세어진다.
  select coalesce(pg_catalog.jsonb_object_agg(c.t, c.n), '{}'::jsonb) into v_blocks
    from (select t.v ->> 'type' as t, pg_catalog.count(*) as n
            from pg_catalog.jsonb_path_query(case when pg_catalog.jsonb_typeof(v_note.doc) = 'object' then v_note.doc else '{}'::jsonb end,
                                             'strict $.**') t(v)
           where pg_catalog.jsonb_typeof(t.v) = 'object' and (t.v ->> 'type') in ('table', 'image', 'file', 'record_embed', 'calendar')
           group by 1) c;
  return pg_catalog.jsonb_build_object('found', 1, 'note', pg_catalog.jsonb_build_object(
    'id', v_note.id,
    'title', private.app_mcp_clip(coalesce(nullif(pg_catalog.btrim(v_note.title), ''),
               pg_catalog.split_part(pg_catalog.btrim(coalesce(v_note.raw_text, '')), pg_catalog.chr(10), 1)), 100),
    'folder', private.app_mcp_clip(coalesce((select f.name from public.app_note_folders f
                 where f.id::text = v_note.metadata ->> 'folder_id' and f.workspace_id = v_ws),
                 nullif(pg_catalog.btrim(coalesce(v_note.metadata ->> 'folder', '')), '')), 40),
    'date', (coalesce(v_note.updated_at, v_note.occurred_at) at time zone 'Asia/Seoul')::date,
    'version', coalesce(v_note.updated_at, v_note.occurred_at),
    'text', case when v_page <= v_pages then nullif(pg_catalog.substr(v_text, (v_page - 1) * 3000 + 1, 3000), '') end,
    'page', v_page, 'pages', v_pages, 'length', pg_catalog.char_length(v_text),
    'blocks', v_blocks,
    'attachments', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('index', a.ord - 1,
                      'name', private.app_mcp_clip(a.v ->> 'file_name', 120),
                      'size', case when (a.v ->> 'size_bytes') ~ '^[0-9]{1,12}$' then (a.v ->> 'size_bytes')::bigint end,
                      'has_file', coalesce(a.v ->> 'drive_file_id', '') ~ '^[A-Za-z0-9_-]{10,255}$') order by a.ord)
                    from (select e.v, e.ord from pg_catalog.jsonb_array_elements(
                            case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then v_note.attachments else '[]'::jsonb end)
                            with ordinality e(v, ord) order by e.ord limit 20) a), '[]'::jsonb),
    'attachment_count', case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then pg_catalog.jsonb_array_length(v_note.attachments) else 0 end));
end
$$;
revoke all on function private.app_mcp_w_tgb_note_open(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_note_open(jsonb) to authenticated;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226020000', 'tg_bot_browse', array['TGBOT browse and files (design tg-bot-commands.md 2.3): fills 7 placeholder functions private.app_mcp_w_tgb_library_list/find/file/file_add and tgb_note_folders/notes_list/note_open (same signature, invoker, empty search_path, authenticated only; gate first; owner RLS and trash-hidden policies apply; locked note folders hidden or LOCKED); 1 new table app_tg_bot_downloads (RLS on, no policies, no API-role privileges) written only by private.app_tgb_download_take (definer, owner check, add only; 10 MB per file, 30 MB per KST day); 4 invoker helpers. No existing table, policy, grant or gate changed. No anon or PUBLIC privilege.']);
commit;
