begin;
-- LINK-서로잇기 1단계 DB(요청 #4325, 설계 docs/design/highlight-note-link.md 3판 4절·9-2~9-4·10-2, 11절 = 이 파일에서 정한 것).
-- 무엇: 두 기록 사이 연결 한 줄을 담는 표 public.app_record_ties와 그 표를 다루는 함수 넷.
--   끝점 종류 일곱: highlight(밑줄)·memo(기록 메모)·note(노트)·org_record(담당조직 기록)·meeting(사업 보고)·document(업무 자료 파일)·event(Google 일정).
--   텔레그램·통화·메일 원문은 끝점 종류에 없다. 일정은 일정 id(+ 여는 데 쓰는 캘린더 id)만 — 제목·시각·참석자 칸 없음.
-- 다른 저장과 나누는 선(같은 사실을 두 곳에 두지 않음):
--   - 노트 → 조직·사업·사업 보고·업무 자료 = app_record_links, 파일 → 조직·사업 = app_documents 칸. 이 짝이 오면 USE_RECORD_LINKS로 거절(표 검사로도 막음).
--   - 사업 보고의 거울 노트(app_notes.record_kind = 'report')는 그 사업 보고와 같은 기록이다 → 서버가 끝점을 meeting으로 바꿔 저장·읽기 한다.
--   - 노트 글 안 [[ ]] 연결은 노트 본문이 원본(표 없음). 이 표는 글 밖에서 사람이 이은 것만 담고, 본문 링크를 옮겨 적지 않는다.
--   - 메모와 그 메모가 달린 기록, 밑줄과 그 밑줄이 그어진 기록은 이미 그 표가 안다 → TIE_SAME_RECORD로 거절.
-- 함수 넷(모두 SECURITY DEFINER·search_path 빈칸·authenticated만 실행, 작업공간은 auth.uid()로 서버가 정함):
--   app_tie_add(p_a jsonb, p_b jsonb, p_origin text, p_dismiss boolean) 더하기·AI 제안 거절 기억
--   app_tie_remove(p_id uuid) 끊기 / app_ties_read(p_refs jsonb) 여러 기록의 연결 한 번에 읽기
--   app_tie_move(p_type text, p_from uuid, p_to uuid) 밑줄·메모 [되돌리기]로 id가 바뀐 연결 옮기기
-- 왜 DEFINER인가: 설계 4-2의 '직접 insert 없음 + INVOKER 함수'는 함께 성립하지 않는다(INVOKER는 부른 사람의 insert 권한이 있어야 넣는다 = 화면이
--   함수를 건너뛰고 직접 넣을 수 있음). 표 쓰기 권한을 아무에게도 주지 않고 함수로만 쓰게 하는 쪽이 더 좁다. 대신 RLS가 하던 확인(내 작업공간·휴지통)을
--   함수 안에서 조건으로 명시한다. 읽기도 DEFINER인 까닭: 휴지통 행은 RLS가 숨겨 '휴지통(줄 숨김)'과 '영구 삭제(회색 줄)'를 가르지 못한다.
-- 권한: 표 RLS 켬, authenticated는 읽기만(주인 정책 1개). anon·PUBLIC·service_role 없음. 도우미 private 함수 넷은 아무도 직접 실행 못 함.
-- 정리: 작업공간을 지우면(계정 삭제) 외래 키로 함께 사라진다. 끝점에는 외래 키가 없다(원문이 지워져도 글 사본 줄이 남는 것이 확정 7번).
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·행 변경, 공유(app_collab_*)·운영자 읽기 길, rtw 객체.
-- 짝: docs/20261222233000_record_ties.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261222233000')
     or to_regclass('public.app_record_ties') is not null
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and (p.proname like 'app\_tie\_%' or p.proname like 'app\_ties\_%'))
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or to_regclass('public.app_workspaces') is null
     -- 함수가 읽는 칸과 그 모양.
     or (select count(*) from pg_attribute a join (values
           ('app_news_highlights', 'id', 'uuid'), ('app_news_highlights', 'workspace_id', 'uuid'), ('app_news_highlights', 'source_type', 'text'),
           ('app_news_highlights', 'source_id', 'uuid'), ('app_news_highlights', 'source_title', 'text'), ('app_news_highlights', 'quote', 'text'),
           ('app_memos', 'id', 'uuid'), ('app_memos', 'workspace_id', 'uuid'), ('app_memos', 'target_type', 'text'),
           ('app_memos', 'target_id', 'uuid'), ('app_memos', 'target_title', 'text'), ('app_memos', 'body', 'text'),
           ('app_notes', 'id', 'uuid'), ('app_notes', 'workspace_id', 'uuid'), ('app_notes', 'kind', 'text'), ('app_notes', 'title', 'text'),
           ('app_notes', 'raw_text', 'text'), ('app_notes', 'deleted_at', 'timestamptz'), ('app_notes', 'record_kind', 'text'), ('app_notes', 'record_ref', 'uuid'),
           ('app_suborganization_updates', 'id', 'uuid'), ('app_suborganization_updates', 'organization_id', 'uuid'), ('app_suborganization_updates', 'raw_text', 'text'),
           ('app_suborganization_updates', 'occurred_at', 'timestamptz'), ('app_suborganization_updates', 'deleted_at', 'timestamptz'),
           ('app_suborganizations', 'id', 'uuid'), ('app_suborganizations', 'workspace_id', 'uuid'), ('app_suborganizations', 'name', 'text'), ('app_suborganizations', 'deleted_at', 'timestamptz'),
           ('app_meetings', 'id', 'uuid'), ('app_meetings', 'workspace_id', 'uuid'), ('app_meetings', 'title', 'text'),
           ('app_meetings', 'meeting_at', 'timestamptz'), ('app_meetings', 'deleted_at', 'timestamptz'),
           ('app_documents', 'id', 'uuid'), ('app_documents', 'workspace_id', 'uuid'), ('app_documents', 'title', 'text'), ('app_documents', 'file_name', 'text'), ('app_documents', 'deleted_at', 'timestamptz'),
           ('app_reading_items', 'id', 'uuid'), ('app_reading_items', 'workspace_id', 'uuid'), ('app_reading_items', 'deleted_at', 'timestamptz'),
           ('app_feed_items', 'id', 'uuid'), ('app_feed_items', 'workspace_id', 'uuid'), ('app_feed_items', 'hidden_at', 'timestamptz')
         ) v(t, c, y) on a.attrelid = to_regclass('public.' || v.t) and a.attname = v.c and a.atttypid = to_regtype(v.y) and not a.attisdropped) <> 45
     -- 함수 주인이 될 이 역할이 읽는 표의 주인이거나 RLS를 건너뛰는 역할이어야 한다(휴지통 행을 가려내려면).
     or (select count(*) from pg_class c join pg_roles r on r.rolname = current_user and (r.rolbypassrls or r.oid = c.relowner)
         where c.oid in (to_regclass('public.app_news_highlights'), to_regclass('public.app_memos'), to_regclass('public.app_notes'),
           to_regclass('public.app_suborganization_updates'), to_regclass('public.app_suborganizations'), to_regclass('public.app_meetings'),
           to_regclass('public.app_documents'), to_regclass('public.app_reading_items'), to_regclass('public.app_feed_items'))) <> 9 then
    raise exception 'RECORD_TIES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 표. a = 이은 쪽(이어 쓰기면 계기였던 밑줄·메모), b = 이어진 쪽. 보이는 것은 양쪽 똑같다.
--    a_ref·b_ref: 일정이면 Google 일정 id, 그 밖은 그 기록의 uuid(소문자). a_calendar·b_calendar: 일정일 때만(여는 데 쓰는 힌트, 같은 일정인지는 일정 id로만 본다).
--    a_title·a_quote …: 원문이 지워진 뒤에도 줄이 읽히게 하는 한 줄 사본(300자). 서버가 원문에서 뜬다(화면이 보낸 글을 받지 않음). 거절 기억 줄에는 없다.
create table public.app_record_ties (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  a_type text not null,
  a_ref text not null,
  a_calendar text,
  a_title text,
  a_quote text,
  b_type text not null,
  b_ref text not null,
  b_calendar text,
  b_title text,
  b_quote text,
  origin text not null,
  status text not null default 'confirmed',
  created_at timestamptz not null default now(),
  constraint app_record_ties_pkey primary key (id),
  constraint app_record_ties_type_check check (
    a_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event')
    and b_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event')),
  constraint app_record_ties_ref_check check (
    (case when a_type = 'event' then char_length(a_ref) between 1 and 1024 and a_ref !~ '[^!-~]'
       else a_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end)
    and (case when b_type = 'event' then char_length(b_ref) between 1 and 1024 and b_ref !~ '[^!-~]'
       else b_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end)),
  constraint app_record_ties_calendar_check check (
    (a_type = 'event') = (a_calendar is not null) and (b_type = 'event') = (b_calendar is not null)
    and (a_calendar is null or (char_length(a_calendar) between 1 and 255 and a_calendar !~ '[[:cntrl:][:space:]]'))
    and (b_calendar is null or (char_length(b_calendar) between 1 and 255 and b_calendar !~ '[[:cntrl:][:space:]]'))),
  constraint app_record_ties_copy_check check (
    (a_title is null or (char_length(a_title) between 1 and 300 and btrim(a_title) <> '' and a_title !~ '[[:cntrl:]]'))
    and (a_quote is null or (char_length(a_quote) between 1 and 300 and btrim(a_quote) <> '' and a_quote !~ '[[:cntrl:]]'))
    and (b_title is null or (char_length(b_title) between 1 and 300 and btrim(b_title) <> '' and b_title !~ '[[:cntrl:]]'))
    and (b_quote is null or (char_length(b_quote) between 1 and 300 and btrim(b_quote) <> '' and b_quote !~ '[[:cntrl:]]'))
    and (a_type <> 'event' or (a_title is null and a_quote is null))
    and (b_type <> 'event' or (b_title is null and b_quote is null))),
  constraint app_record_ties_pair_check check (
    not (a_type = b_type and a_ref = b_ref)
    and not (a_type = 'event' and b_type = 'event')
    and not (a_type = 'note' and b_type in ('meeting', 'document'))
    and not (b_type = 'note' and a_type in ('meeting', 'document'))),
  constraint app_record_ties_origin_check check (origin in ('continue', 'manual', 'ai')),
  constraint app_record_ties_status_check check (
    status = 'confirmed'
    or (status = 'dismissed' and origin = 'ai' and a_title is null and a_quote is null and b_title is null and b_quote is null))
);
-- 같은 두 기록은 순서와 상관없이 한 줄.
create unique index app_record_ties_pair_unique on public.app_record_ties (
  workspace_id, least(a_type || ':' || a_ref, b_type || ':' || b_ref), greatest(a_type || ':' || a_ref, b_type || ':' || b_ref));
create index app_record_ties_a_idx on public.app_record_ties (workspace_id, a_type, a_ref);
create index app_record_ties_b_idx on public.app_record_ties (workspace_id, b_type, b_ref);

alter table public.app_record_ties enable row level security;
revoke all on table public.app_record_ties from public, anon, authenticated, service_role;
grant select on table public.app_record_ties to authenticated;
create policy record_ties_owner_select on public.app_record_ties for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));

-- 2) 도우미(아무도 직접 실행 못 함 — 아래 공개 함수 안에서 그 함수 주인 권한으로만 돈다).
-- 글 → 한 줄 사본(제어 문자·이어진 빈칸은 빈칸 하나, 300자). 비면 null.
create function private.app_tie_line(p_text text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select nullif(pg_catalog.btrim(pg_catalog.left(pg_catalog.btrim(
    pg_catalog.regexp_replace(pg_catalog.left(coalesce(p_text, ''), 4000), '[[:cntrl:][:space:]]+', ' ', 'g')), 300)), '')
$$;

-- 끝점 id 모양 확인: 맞으면 저장할 글자(uuid는 소문자), 아니면 null.
create function private.app_tie_ref(p_type text, p_ref text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when p_type = 'event' then case when pg_catalog.char_length(p_ref) between 1 and 1024 and p_ref !~ '[^!-~]' then p_ref end
    when p_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document')
      then case when p_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then pg_catalog.lower(p_ref) end
  end
$$;

-- 밑줄이 그어진·메모가 달린 기록이 휴지통에 있는지(그러면 밑줄·메모 줄도 함께 숨는다). 영구 삭제됐거나 휴지통이 없는 종류면 false.
create function private.app_tie_home_trashed(p_ws uuid, p_type text, p_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case p_type
    when 'note' then exists (select 1 from public.app_notes n where n.id = p_id and n.workspace_id = p_ws and n.deleted_at is not null)
    when 'meeting' then exists (select 1 from public.app_meetings m where m.id = p_id and m.workspace_id = p_ws and m.deleted_at is not null)
    when 'document' then exists (select 1 from public.app_documents d where d.id = p_id and d.workspace_id = p_ws and d.deleted_at is not null)
    when 'reading' then exists (select 1 from public.app_reading_items r where r.id = p_id and r.workspace_id = p_ws and r.deleted_at is not null)
    when 'telegram' then exists (select 1 from public.app_feed_items f where f.id = p_id and f.workspace_id = p_ws and f.hidden_at is not null)
    when 'org_record' then exists (select 1 from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
      where u.id = p_id and o.workspace_id = p_ws and (u.deleted_at is not null or o.deleted_at is not null))
    else false end
$$;

-- 끝점 하나를 원문에서 읽는다. p_ws(부른 사람이 주인인 작업공간) 밖이거나 없으면 null — '없음'과 '남의 것'이 같은 답.
-- {ws, type, ref, state 'live'|'trash', title, quote, at, home_type, home_ref}. 휴지통 기록은 상태만 답하고 글은 비운다. 사업 보고 거울 노트는 meeting으로 바꿔 답한다.
-- home = 밑줄이 그어진·메모가 달린 기록(그것과는 이을 수 없고, 화면이 여는 데 쓴다).
create function private.app_tie_end(p_ws uuid[], p_type text, p_ref text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_type text := p_type;
  v_id uuid;
  r record;
begin
  if p_type = 'event' or private.app_tie_ref(p_type, p_ref) is null then
    return null;
  end if;
  v_id := p_ref::uuid;
  if v_type = 'note' then
    select n.record_ref into r from public.app_notes n
     where n.id = v_id and n.workspace_id = any (p_ws) and n.record_kind = 'report' and n.record_ref is not null;
    if found then
      v_type := 'meeting';
      v_id := r.record_ref;
    end if;
  end if;
  if v_type = 'highlight' then
    select h.workspace_id as ws, private.app_tie_home_trashed(h.workspace_id, h.source_type, h.source_id) as trashed,
           h.source_title as title, h.quote as quote, null::timestamptz as at, h.source_type as home_type, h.source_id as home_id
      into r from public.app_news_highlights h where h.id = v_id and h.workspace_id = any (p_ws);
  elsif v_type = 'memo' then
    select m.workspace_id as ws, private.app_tie_home_trashed(m.workspace_id, m.target_type, m.target_id) as trashed,
           m.target_title as title, m.body as quote, null::timestamptz as at, m.target_type as home_type, m.target_id as home_id
      into r from public.app_memos m where m.id = v_id and m.workspace_id = any (p_ws);
  elsif v_type = 'note' then
    select n.workspace_id as ws, n.deleted_at is not null as trashed,
           coalesce(private.app_tie_line(n.title), private.app_tie_line(n.raw_text)) as title, null::text as quote,
           null::timestamptz as at, null::text as home_type, null::uuid as home_id
      into r from public.app_notes n where n.id = v_id and n.workspace_id = any (p_ws) and n.kind = 'note';
  elsif v_type = 'org_record' then
    select o.workspace_id as ws, (u.deleted_at is not null or o.deleted_at is not null) as trashed,
           pg_catalog.concat_ws(' · ', private.app_tie_line(o.name), private.app_tie_line(u.raw_text)) as title, null::text as quote,
           u.occurred_at as at, null::text as home_type, null::uuid as home_id
      into r from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
     where u.id = v_id and o.workspace_id = any (p_ws);
  elsif v_type = 'meeting' then
    select m.workspace_id as ws, m.deleted_at is not null as trashed, m.title as title, null::text as quote,
           m.meeting_at as at, null::text as home_type, null::uuid as home_id
      into r from public.app_meetings m where m.id = v_id and m.workspace_id = any (p_ws);
  else
    select d.workspace_id as ws, d.deleted_at is not null as trashed,
           coalesce(private.app_tie_line(d.title), d.file_name) as title, null::text as quote,
           null::timestamptz as at, null::text as home_type, null::uuid as home_id
      into r from public.app_documents d where d.id = v_id and d.workspace_id = any (p_ws);
  end if;
  if not found then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('ws', r.ws, 'type', v_type, 'ref', v_id::text,
    'state', case when r.trashed then 'trash' else 'live' end,
    'title', case when not r.trashed then private.app_tie_line(r.title) end,
    'quote', case when not r.trashed then private.app_tie_line(r.quote) end, 'at', case when not r.trashed then r.at end,
    'home_type', r.home_type, 'home_ref', r.home_id::text);
end
$$;

revoke all on function private.app_tie_line(text) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_ref(text, text) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_home_trashed(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_end(uuid[], text, text) from public, anon, authenticated, service_role;

-- 3) 더하기. p_a·p_b = {"type", "ref"} (일정은 "calendar"도). p_origin = continue|manual|ai. p_dismiss = true면 AI 제안 거절 기억(origin ai만).
--    답 {ok, id, status, origin, result}: result added(새 연결) | confirmed(거절했던 짝을 이음) | dismissed(새 거절 기억) | kept(이미 있어 그대로).
--    오류: TIE_BAD_INPUT · USE_RECORD_LINKS · TIE_SAME_RECORD · TIE_NOT_FOUND(없음·남의 것·휴지통이 모두 같은 오류) · TIE_LIMIT(기록 하나에 500줄).
create function public.app_tie_add(p_a jsonb, p_b jsonb, p_origin text, p_dismiss boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mine uuid[] := array(select private.app_my_owner_workspaces());
  e jsonb;
  v_types text[] := '{}';
  v_refs text[] := '{}';
  v_cals text[] := '{}';
  v_ends jsonb[] := '{}';
  v_end jsonb;
  v_home jsonb;
  v_cal text;
  v_ws uuid;
  i integer;
  t public.app_record_ties%rowtype;
  v_dismiss boolean := coalesce(p_dismiss, false);
begin
  if p_origin is null or p_origin not in ('continue', 'manual', 'ai') or (v_dismiss and p_origin <> 'ai') then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  foreach e in array array[p_a, p_b] loop
    if e is null or pg_catalog.jsonb_typeof(e) <> 'object'
       or pg_catalog.jsonb_typeof(e -> 'type') is distinct from 'string' or pg_catalog.jsonb_typeof(e -> 'ref') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
    end if;
    v_types := v_types || (e ->> 'type');
  end loop;
  -- 기존 표가 맡는 짝(노트 → 조직·사업·사업 보고·업무 자료, 파일 → 조직·사업)은 그 표로.
  for i in 1..2 loop
    if (v_types[i] = 'note' and v_types[3 - i] in ('organization', 'project', 'meeting', 'document'))
       or (v_types[i] = 'document' and v_types[3 - i] in ('organization', 'project')) then
      raise exception using errcode = '22023', message = 'USE_RECORD_LINKS';
    end if;
  end loop;
  foreach e in array array[p_a, p_b] loop
    v_cal := case when e ->> 'type' = 'event' then e ->> 'calendar' end;
    if private.app_tie_ref(e ->> 'type', e ->> 'ref') is null
       or (e ->> 'type' = 'event' and (pg_catalog.jsonb_typeof(e -> 'calendar') is distinct from 'string'
           or pg_catalog.char_length(v_cal) not between 1 and 255 or v_cal ~ '[[:cntrl:][:space:]]')) then
      raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
    end if;
    v_refs := v_refs || private.app_tie_ref(e ->> 'type', e ->> 'ref');
    v_cals := pg_catalog.array_append(v_cals, v_cal);
  end loop;
  if v_types[1] = 'event' and v_types[2] = 'event' then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  if v_types[1] = v_types[2] and v_refs[1] = v_refs[2] then
    raise exception using errcode = '22023', message = 'TIE_SAME_RECORD';
  end if;
  -- 두 끝점이 부른 사람 작업공간의 살아 있는 기록인지. 일정은 모양만(남의 일정 id를 넣어도 내 구글 열쇠로는 열리지 않는다).
  for i in 1..2 loop
    if v_types[i] = 'event' then
      v_end := pg_catalog.jsonb_build_object('type', 'event', 'ref', v_refs[i]);
    else
      v_end := private.app_tie_end(v_mine, v_types[i], v_refs[i]);
      if v_end is null or v_end ->> 'state' <> 'live' or (v_ws is not null and v_ws <> (v_end ->> 'ws')::uuid) then
        raise exception using errcode = '42501', message = 'TIE_NOT_FOUND';
      end if;
      v_ws := (v_end ->> 'ws')::uuid;
      v_types[i] := v_end ->> 'type';
      v_refs[i] := v_end ->> 'ref';
    end if;
    v_ends := pg_catalog.array_append(v_ends, v_end);
  end loop;
  -- 거울 노트를 사업 보고로 바꾼 뒤 다시 본다: 같은 기록, 밑줄·메모와 그것이 달린 기록, 기존 표가 맡는 짝.
  for i in 1..2 loop
    if v_ends[i] ->> 'home_ref' is not null then
      v_home := private.app_tie_end(v_mine, v_ends[i] ->> 'home_type', v_ends[i] ->> 'home_ref');
      if v_home ->> 'type' = v_types[3 - i] and v_home ->> 'ref' = v_refs[3 - i] then
        raise exception using errcode = '22023', message = 'TIE_SAME_RECORD';
      end if;
    end if;
    if v_types[i] = 'note' and v_types[3 - i] in ('meeting', 'document') then
      raise exception using errcode = '22023', message = 'USE_RECORD_LINKS';
    end if;
  end loop;
  if v_types[1] = v_types[2] and v_refs[1] = v_refs[2] then
    raise exception using errcode = '22023', message = 'TIE_SAME_RECORD';
  end if;

  -- 같은 작업공간의 더하기·옮기기는 한 번에 하나씩(두 화면이 동시에 이어도 한 줄).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_record_ties:' || v_ws::text, 0));
  select * into t from public.app_record_ties x
   where x.workspace_id = v_ws
     and ((x.a_type = v_types[1] and x.a_ref = v_refs[1] and x.b_type = v_types[2] and x.b_ref = v_refs[2])
       or (x.a_type = v_types[2] and x.a_ref = v_refs[2] and x.b_type = v_types[1] and x.b_ref = v_refs[1]));
  if found then
    -- 이미 이은 짝은 그대로(거절이 와도 연결을 없애지 않는다). 거절했던 짝을 사람이 이으면 연결로 바뀐다.
    if v_dismiss or t.status = 'confirmed' then
      return pg_catalog.jsonb_build_object('ok', true, 'id', t.id, 'status', t.status, 'origin', t.origin, 'result', 'kept');
    end if;
    update public.app_record_ties x set
      a_type = v_types[1], a_ref = v_refs[1], a_calendar = v_cals[1], a_title = v_ends[1] ->> 'title', a_quote = v_ends[1] ->> 'quote',
      b_type = v_types[2], b_ref = v_refs[2], b_calendar = v_cals[2], b_title = v_ends[2] ->> 'title', b_quote = v_ends[2] ->> 'quote',
      origin = p_origin, status = 'confirmed', created_at = pg_catalog.now()
     where x.id = t.id;
    return pg_catalog.jsonb_build_object('ok', true, 'id', t.id, 'status', 'confirmed', 'origin', p_origin, 'result', 'confirmed');
  end if;
  for i in 1..2 loop
    if (select pg_catalog.count(*) from public.app_record_ties x where x.workspace_id = v_ws
         and ((x.a_type = v_types[i] and x.a_ref = v_refs[i]) or (x.b_type = v_types[i] and x.b_ref = v_refs[i]))) >= 500 then
      raise exception using errcode = '23514', message = 'TIE_LIMIT';
    end if;
  end loop;
  insert into public.app_record_ties (workspace_id, a_type, a_ref, a_calendar, a_title, a_quote, b_type, b_ref, b_calendar, b_title, b_quote, origin, status)
  values (v_ws,
    v_types[1], v_refs[1], v_cals[1], case when not v_dismiss then v_ends[1] ->> 'title' end, case when not v_dismiss then v_ends[1] ->> 'quote' end,
    v_types[2], v_refs[2], v_cals[2], case when not v_dismiss then v_ends[2] ->> 'title' end, case when not v_dismiss then v_ends[2] ->> 'quote' end,
    p_origin, case when v_dismiss then 'dismissed' else 'confirmed' end)
  returning * into t;
  return pg_catalog.jsonb_build_object('ok', true, 'id', t.id, 'status', t.status, 'origin', t.origin,
    'result', case when v_dismiss then 'dismissed' else 'added' end);
end
$$;
revoke all on function public.app_tie_add(jsonb, jsonb, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_add(jsonb, jsonb, text, boolean) to authenticated;

-- 4) 끊기. 내 줄이 아니거나 이미 없으면 오류 없이 removed 0(있는지 없는지 새지 않는다). 거절 기억은 남기지 않는다.
create function public.app_tie_remove(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.app_record_ties t
   where t.id = p_id and t.workspace_id = any (array(select private.app_my_owner_workspaces()));
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('ok', true, 'removed', v_n);
end
$$;
revoke all on function public.app_tie_remove(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_remove(uuid) to authenticated;

-- 5) 읽기. p_refs = [{"type", "ref"}, …] 1~200개(한 화면의 기록 id 묶음). 이은 줄(confirmed)만, 휴지통에 든 반대쪽은 뺀다.
--    답 {rows: [{id, for {type, ref}(물은 그대로), other {type, ref, calendar, state, title, quote, at, home_type, home_ref}, origin, started, created_at}], more}.
--    other.state: live(제목은 지금 원문) | gone(원문이 영구 삭제됨 — 글 사본) | event(제목은 화면이 Google에서 읽음).
--    started = 물은 쪽이 이은 쪽인지. 물은 기록 둘이 서로 이어져 있으면 줄이 둘(각각의 for). 1,000줄까지, 넘으면 more = true.
create function public.app_ties_read(p_refs jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_mine uuid[] := array(select private.app_my_owner_workspaces());
  r record;
  v_end jsonb;
  v_rows jsonb[] := '{}';
  v_n integer := 0;
begin
  if p_refs is null or pg_catalog.jsonb_typeof(p_refs) <> 'array' then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  if pg_catalog.jsonb_array_length(p_refs) not between 1 and 200
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_refs) q(v)
                 where pg_catalog.jsonb_typeof(q.v) <> 'object' or pg_catalog.jsonb_typeof(q.v -> 'type') is distinct from 'string'
                    or pg_catalog.jsonb_typeof(q.v -> 'ref') is distinct from 'string'
                    or private.app_tie_ref(q.v ->> 'type', q.v ->> 'ref') is null) then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  for r in
    with asked as (
      select distinct q.v ->> 'type' as f_type, q.v ->> 'ref' as f_ref, private.app_tie_ref(q.v ->> 'type', q.v ->> 'ref') as ref
        from pg_catalog.jsonb_array_elements(p_refs) q(v)
    ), keyed as (
      -- 사업 보고 거울 노트로 물으면 그 사업 보고의 연결을 답한다.
      select a.f_type, a.f_ref, case when n.id is null then a.f_type else 'meeting' end as type, coalesce(n.record_ref::text, a.ref) as ref
        from asked a
        left join public.app_notes n on n.id = case when a.f_type = 'note' then a.ref::uuid end and n.workspace_id = any (v_mine)
         and n.record_kind = 'report' and n.record_ref is not null
    ), hit as (
      select k.f_type, k.f_ref, true as started, t.id, t.origin, t.created_at,
             t.b_type as o_type, t.b_ref as o_ref, t.b_calendar as o_calendar, t.b_title as o_title, t.b_quote as o_quote
        from keyed k join public.app_record_ties t on t.workspace_id = any (v_mine) and t.a_type = k.type and t.a_ref = k.ref
       where t.status = 'confirmed'
      union all
      select k.f_type, k.f_ref, false, t.id, t.origin, t.created_at, t.a_type, t.a_ref, t.a_calendar, t.a_title, t.a_quote
        from keyed k join public.app_record_ties t on t.workspace_id = any (v_mine) and t.b_type = k.type and t.b_ref = k.ref
       where t.status = 'confirmed'
    )
    select * from hit h order by h.created_at, h.id, h.f_type, h.f_ref limit 1001
  loop
    v_n := v_n + 1;
    exit when v_n > 1000;
    if r.o_type = 'event' then
      v_end := pg_catalog.jsonb_build_object('type', 'event', 'ref', r.o_ref, 'calendar', r.o_calendar, 'state', 'event');
    else
      v_end := private.app_tie_end(v_mine, r.o_type, r.o_ref);
      if v_end is null then
        v_end := pg_catalog.jsonb_build_object('type', r.o_type, 'ref', r.o_ref, 'state', 'gone', 'title', r.o_title, 'quote', r.o_quote);
      elsif v_end ->> 'state' = 'trash' then
        continue;
      end if;
    end if;
    v_rows := pg_catalog.array_append(v_rows, pg_catalog.jsonb_build_object(
      'id', r.id, 'for', pg_catalog.jsonb_build_object('type', r.f_type, 'ref', r.f_ref),
      'other', v_end - 'ws', 'origin', r.origin, 'started', r.started, 'created_at', r.created_at));
  end loop;
  return pg_catalog.jsonb_build_object('rows', pg_catalog.to_jsonb(v_rows), 'more', v_n > 1000);
end
$$;
revoke all on function public.app_ties_read(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_ties_read(jsonb) to authenticated;

-- 6) 옮기기. 밑줄·메모 삭제를 [되돌리기] 하면 같은 글이 새 id로 저장된다 → 옛 id의 줄(거절 기억 포함)을 새 id로 옮긴다.
--    옮길 곳에 같은 짝이 이미 있으면 한 줄만 남긴다(이은 줄이 거절 기억보다 우선). 답 {ok, moved, merged}.
--    오류: TIE_BAD_INPUT · TIE_NOT_FOUND(새 것이 내 것이 아니거나 없음·휴지통) · TIE_MOVE_SOURCE(옛 것이 아직 살아 있음 — 되돌리기가 아님).
create function public.app_tie_move(p_type text, p_from uuid, p_to uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mine uuid[] := array(select private.app_my_owner_workspaces());
  v_to jsonb;
  v_ws uuid;
  t public.app_record_ties%rowtype;
  d public.app_record_ties%rowtype;
  o_type text;
  o_ref text;
  v_moved integer := 0;
  v_merged integer := 0;
begin
  if p_type is null or p_type not in ('highlight', 'memo') or p_from is null or p_to is null or p_from = p_to then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  v_to := private.app_tie_end(v_mine, p_type, p_to::text);
  if v_to is null or v_to ->> 'state' <> 'live' then
    raise exception using errcode = '42501', message = 'TIE_NOT_FOUND';
  end if;
  if private.app_tie_end(v_mine, p_type, p_from::text) is not null then
    raise exception using errcode = '22023', message = 'TIE_MOVE_SOURCE';
  end if;
  v_ws := (v_to ->> 'ws')::uuid;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_record_ties:' || v_ws::text, 0));
  for t in select * from public.app_record_ties x
            where x.workspace_id = v_ws and ((x.a_type = p_type and x.a_ref = p_from::text) or (x.b_type = p_type and x.b_ref = p_from::text)) loop
    if t.a_type = p_type and t.a_ref = p_from::text then
      o_type := t.b_type; o_ref := t.b_ref;
    else
      o_type := t.a_type; o_ref := t.a_ref;
    end if;
    -- 옛 것과 새 것이 서로 이어져 있던 줄은 자기 자신이 되므로 없앤다.
    if o_type = p_type and o_ref = p_to::text then
      delete from public.app_record_ties x where x.id = t.id;
      v_merged := v_merged + 1;
      continue;
    end if;
    select * into d from public.app_record_ties x
     where x.workspace_id = v_ws
       and ((x.a_type = p_type and x.a_ref = p_to::text and x.b_type = o_type and x.b_ref = o_ref)
         or (x.b_type = p_type and x.b_ref = p_to::text and x.a_type = o_type and x.a_ref = o_ref));
    if found then
      v_merged := v_merged + 1;
      if d.status = 'dismissed' and t.status = 'confirmed' then
        delete from public.app_record_ties x where x.id = d.id;
      else
        delete from public.app_record_ties x where x.id = t.id;
        continue;
      end if;
    end if;
    if t.a_type = p_type and t.a_ref = p_from::text then
      update public.app_record_ties x set a_ref = p_to::text,
        a_title = case when x.status = 'confirmed' then v_to ->> 'title' end, a_quote = case when x.status = 'confirmed' then v_to ->> 'quote' end
       where x.id = t.id;
    else
      update public.app_record_ties x set b_ref = p_to::text,
        b_title = case when x.status = 'confirmed' then v_to ->> 'title' end, b_quote = case when x.status = 'confirmed' then v_to ->> 'quote' end
       where x.id = t.id;
    end if;
    v_moved := v_moved + 1;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'moved', v_moved, 'merged', v_merged);
end
$$;
revoke all on function public.app_tie_move(text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_move(text, uuid, uuid) to authenticated;

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_record_ties'::regclass)
     or exists (select 1 from pg_class where oid = 'public.app_record_ties'::regclass and relacl::text ~ '(^|[{,])(anon|service_role)?=')
     or has_table_privilege('anon', 'public.app_record_ties', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_record_ties', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('authenticated', 'public.app_record_ties', 'insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('authenticated', 'public.app_record_ties', 'insert,update')
     or not has_table_privilege('authenticated', 'public.app_record_ties', 'select')
     or (select count(*) from pg_policy where polrelid = 'public.app_record_ties'::regclass) <> 1
     or (select count(*) from pg_policy where polrelid = 'public.app_record_ties'::regclass and polcmd = 'r'
         and polroles = array['authenticated'::regrole]::oid[]) <> 1
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in ('app_tie_add', 'app_tie_remove', 'app_ties_read', 'app_tie_move')
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 4
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'private' and p.proname in ('app_tie_line', 'app_tie_ref', 'app_tie_home_trashed', 'app_tie_end')
           and not p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 4 then
    raise exception 'RECORD_TIES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261222233000', 'record_ties', array['LINK-서로잇기 1단계(#4325): app_record_ties (owner RLS select only, one row per unordered pair) + app_tie_add/app_tie_remove/app_ties_read/app_tie_move (DEFINER, authenticated only, endpoints checked against caller workspace)']);
commit;
