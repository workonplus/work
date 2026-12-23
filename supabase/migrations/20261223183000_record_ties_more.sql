begin;
-- LINK-서로잇기 DB 보강(요청 #4977·#4325, 설계 docs/design/highlight-note-link.md 11-4 + docs/design/note-record-embed.md 4절).
-- 앞 단계: 20261222233000_record_ties 기록이 있어야 한다(없거나 그 함수가 달라졌으면 멈춘다).
-- 무엇:
--   1) 끝점 종류 둘 더하기
--      - reading     = 저장한 글 한 줄(app_reading_items.id). 휴지통이면 숨고, 영구 삭제면 글 사본 줄.
--                      직접 쓴 글 줄(note_id가 있는 줄)은 그 노트와 같은 기록이다 → 서버가 끝점을 note로 바꿔 저장·읽기 한다(사업 보고 거울 노트와 같은 규칙).
--      - record_link = 잊지 말기 업데이트를 조직·사업에 놓은 기록 한 줄(app_record_links.id, 확정 줄·업데이트 줄만 — 사진·파일을 넣어 저장한 조직 기록이 이 모양).
--                      메모 대상 종류(app_memos target_type 'record_link')와 같은 낱말·같은 id. 노트를 놓은 줄(노트가 kind 'note')은 받지 않는다(그 기록은 노트다).
--   2) 밑줄·메모 끝점이 달려 있던 기록(home)을 줄에 함께 남긴다: 칸 a_home_type·a_home_ref·b_home_type·b_home_ref.
--      밑줄·메모가 영구 삭제된 뒤에도 읽기 답(state gone)에 home_type·home_ref가 실려, 화면이 잠근 폴더 노트의 글 사본을 가릴 수 있다.
--      달려 있던 기록이 휴지통이면 그 회색 줄도 숨긴다(살아 있는 밑줄·메모 줄과 같은 규칙).
--   3) 함수 여섯을 같은 이름·같은 인자로 다시 만든다(app_tie_remove·app_tie_line은 그대로):
--      private.app_tie_ref · private.app_tie_home_trashed · private.app_tie_end · public.app_tie_add · public.app_ties_read · public.app_tie_move
--      (app_tie_move는 옮긴 줄의 home 칸을 새 밑줄·메모 것으로 맞추는 것만 다르다.)
--   4) 이미 있는 줄: 지금 살아 있는 밑줄·메모 끝점의 home 칸을 채운다(없는 것은 비워 둠). 그 밖의 칸·줄 수는 그대로.
-- 권한: 표 RLS·정책·표 권한 그대로(authenticated 읽기만). 새 칸은 표 단위 읽기 권한에 딸려 읽히고, 쓰기 권한은 여전히 아무에게도 없다.
--   공개 함수 넷은 DEFINER·search_path 빈칸·authenticated만 실행, private 도우미 넷은 아무도 직접 실행 못 함 — 그대로.
-- 안 하는 것: 다른 표·정책·트리거 변경, 공유(app_collab_*)·운영자 읽기 길, rtw 객체. origin 낱말(continue·manual·ai)도 그대로.
-- 되돌리기: docs/20261223183000_record_ties_more.rollback.sql(SQL Editor 전용 — 함수를 앞 판으로 다시 만들고 새 칸을 지운다. 새 종류 줄이 있으면 멈춤).
-- 짝: docs/20261223183000_record_ties_more.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_record_ties in share row exclusive mode;

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223183000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261222233000' and name = 'record_ties') <> 1
     or to_regclass('public.app_record_ties') is null
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_record_ties') and not attisdropped
                 and attname in ('a_home_type', 'a_home_ref', 'b_home_type', 'b_home_ref'))
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_record_ties') and conname = 'app_record_ties_type_check'
           and contype = 'c' and convalidated and pg_get_constraintdef(oid) ~ '''event''' and pg_get_constraintdef(oid) !~ '''reading''') <> 1
     or exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_record_ties') and conname = 'app_record_ties_home_check')
     -- 다시 만들 함수 여섯이 앞 단계가 만든 그 본문 그대로인지(그사이 다른 변경이 끼었으면 멈춤).
     or (select count(*) from pg_proc p where
              (p.oid = to_regprocedure('private.app_tie_ref(text,text)') and pg_catalog.md5(p.prosrc) = '65a0a7874ae6fd47c249a9cf54ffda57')
           or (p.oid = to_regprocedure('private.app_tie_home_trashed(uuid,text,uuid)') and pg_catalog.md5(p.prosrc) = '1079dfcf5123e67c245f0d2396e3a459')
           or (p.oid = to_regprocedure('private.app_tie_end(uuid[],text,text)') and pg_catalog.md5(p.prosrc) = '3832f2e5a4fec382c3cf54056d928435')
           or (p.oid = to_regprocedure('public.app_tie_add(jsonb,jsonb,text,boolean)') and pg_catalog.md5(p.prosrc) = '0485995f702d9d90013037366d5c29a4')
           or (p.oid = to_regprocedure('public.app_ties_read(jsonb)') and pg_catalog.md5(p.prosrc) = '7c517e841f6427e9cc484e02a0e0a3d8')
           or (p.oid = to_regprocedure('public.app_tie_move(text,uuid,uuid)') and pg_catalog.md5(p.prosrc) = '9a990a45f5c158a0fbe7d27da9ec49f8')) <> 6
     -- 새 끝점이 읽는 칸과 그 모양.
     or (select count(*) from pg_attribute a join (values
           ('app_reading_items', 'id', 'uuid'), ('app_reading_items', 'workspace_id', 'uuid'), ('app_reading_items', 'title', 'text'),
           ('app_reading_items', 'site', 'text'), ('app_reading_items', 'url', 'text'), ('app_reading_items', 'saved_at', 'timestamptz'),
           ('app_reading_items', 'note_id', 'uuid'), ('app_reading_items', 'deleted_at', 'timestamptz'),
           ('app_record_links', 'id', 'uuid'), ('app_record_links', 'workspace_id', 'uuid'), ('app_record_links', 'note_id', 'uuid'),
           ('app_record_links', 'organization_id', 'uuid'), ('app_record_links', 'project_id', 'uuid'), ('app_record_links', 'status', 'text'),
           ('app_record_links', 'summary', 'text'),
           ('app_spaces', 'id', 'uuid'), ('app_spaces', 'workspace_id', 'uuid'), ('app_spaces', 'name', 'text'), ('app_spaces', 'deleted_at', 'timestamptz'),
           ('app_notes', 'occurred_at', 'timestamptz')
         ) v(t, c, y) on a.attrelid = to_regclass('public.' || v.t) and a.attname = v.c and a.atttypid = to_regtype(v.y) and not a.attisdropped) <> 20
     -- 함수 주인이 될 이 역할이 새로 읽는 표의 주인이거나 RLS를 건너뛰는 역할이어야 한다(휴지통 행을 가려내려면).
     or (select count(*) from pg_class c join pg_roles r on r.rolname = current_user and (r.rolbypassrls or r.oid = c.relowner)
         where c.oid in (to_regclass('public.app_record_ties'), to_regclass('public.app_reading_items'), to_regclass('public.app_record_links'),
           to_regclass('public.app_spaces'))) <> 4 then
    raise exception 'RECORD_TIES_MORE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 칸·검사. home = 밑줄이 그어진·메모가 달린 기록(밑줄·메모 끝점에만, 거절 기억 줄에는 없음).
alter table public.app_record_ties
  add column a_home_type text,
  add column a_home_ref text,
  add column b_home_type text,
  add column b_home_ref text;
alter table public.app_record_ties add constraint app_record_ties_home_check check (
  (a_home_type is null) = (a_home_ref is null) and (b_home_type is null) = (b_home_ref is null)
  and (a_home_ref is null or (a_type in ('highlight', 'memo') and char_length(a_home_type) between 1 and 40 and a_home_type ~ '^[a-z_]+$'
        and a_home_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
  and (b_home_ref is null or (b_type in ('highlight', 'memo') and char_length(b_home_type) between 1 and 40 and b_home_type ~ '^[a-z_]+$'
        and b_home_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')));
alter table public.app_record_ties drop constraint app_record_ties_type_check;
alter table public.app_record_ties add constraint app_record_ties_type_check check (
  a_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event', 'reading', 'record_link')
  and b_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event', 'reading', 'record_link'));

-- 2) 도우미(아무도 직접 실행 못 함 — 그대로).
create or replace function private.app_tie_ref(p_type text, p_ref text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when p_type = 'event' then case when pg_catalog.char_length(p_ref) between 1 and 1024 and p_ref !~ '[^!-~]' then p_ref end
    when p_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'reading', 'record_link')
      then case when p_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then pg_catalog.lower(p_ref) end
  end
$$;

-- 밑줄이 그어진·메모가 달린 기록이 휴지통에 있는지. record_link(연결 기록에 단 메모)를 더했다: 그 업데이트나 놓인 조직·사업이 휴지통이면 참.
create or replace function private.app_tie_home_trashed(p_ws uuid, p_type text, p_id uuid)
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
    when 'record_link' then exists (select 1 from public.app_record_links l
      join public.app_notes n on n.id = l.note_id and n.workspace_id = l.workspace_id
      left join public.app_suborganizations o on o.id = l.organization_id
      left join public.app_spaces s on s.id = l.project_id
      where l.id = p_id and l.workspace_id = p_ws and (n.deleted_at is not null or o.deleted_at is not null or s.deleted_at is not null))
    else false end
$$;

-- 끝점 하나를 원문에서 읽는다. p_ws 밖이거나 없으면 null — '없음'과 '남의 것'이 같은 답.
-- {ws, type, ref, state 'live'|'trash', title, quote, at, home_type, home_ref, place}. 휴지통 기록은 상태만 답하고 글은 비운다.
-- 같은 기록 맞추기: 사업 보고 거울 노트 → meeting, 직접 쓴 글의 저장한 글 줄 → 그 note.
-- place = record_link가 놓인 곳('organization'|'project', 화면 꼬리표용). 다른 종류는 없음.
create or replace function private.app_tie_end(p_ws uuid[], p_type text, p_ref text)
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
  if v_type = 'reading' then
    select ri.note_id into r from public.app_reading_items ri
     where ri.id = v_id and ri.workspace_id = any (p_ws) and ri.note_id is not null;
    if found then
      v_type := 'note';
      v_id := r.note_id;
    end if;
  end if;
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
           h.source_title as title, h.quote as quote, null::timestamptz as at, h.source_type as home_type, h.source_id as home_id, null::text as place
      into r from public.app_news_highlights h where h.id = v_id and h.workspace_id = any (p_ws);
  elsif v_type = 'memo' then
    select m.workspace_id as ws, private.app_tie_home_trashed(m.workspace_id, m.target_type, m.target_id) as trashed,
           m.target_title as title, m.body as quote, null::timestamptz as at, m.target_type as home_type, m.target_id as home_id, null::text as place
      into r from public.app_memos m where m.id = v_id and m.workspace_id = any (p_ws);
  elsif v_type = 'note' then
    select n.workspace_id as ws, n.deleted_at is not null as trashed,
           coalesce(private.app_tie_line(n.title), private.app_tie_line(n.raw_text)) as title, null::text as quote,
           null::timestamptz as at, null::text as home_type, null::uuid as home_id, null::text as place
      into r from public.app_notes n where n.id = v_id and n.workspace_id = any (p_ws) and n.kind = 'note';
  elsif v_type = 'org_record' then
    select o.workspace_id as ws, (u.deleted_at is not null or o.deleted_at is not null) as trashed,
           pg_catalog.concat_ws(' · ', private.app_tie_line(o.name), private.app_tie_line(u.raw_text)) as title, null::text as quote,
           u.occurred_at as at, null::text as home_type, null::uuid as home_id, null::text as place
      into r from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
     where u.id = v_id and o.workspace_id = any (p_ws);
  elsif v_type = 'meeting' then
    select m.workspace_id as ws, m.deleted_at is not null as trashed, m.title as title, null::text as quote,
           m.meeting_at as at, null::text as home_type, null::uuid as home_id, null::text as place
      into r from public.app_meetings m where m.id = v_id and m.workspace_id = any (p_ws);
  elsif v_type = 'reading' then
    select ri.workspace_id as ws, ri.deleted_at is not null as trashed,
           coalesce(private.app_tie_line(ri.title), private.app_tie_line(ri.site), private.app_tie_line(ri.url)) as title, null::text as quote,
           ri.saved_at as at, null::text as home_type, null::uuid as home_id, null::text as place
      into r from public.app_reading_items ri where ri.id = v_id and ri.workspace_id = any (p_ws);
  elsif v_type = 'record_link' then
    select l.workspace_id as ws, (n.deleted_at is not null or o.deleted_at is not null or s.deleted_at is not null) as trashed,
           pg_catalog.concat_ws(' · ', private.app_tie_line(coalesce(o.name, s.name)),
             coalesce(private.app_tie_line(l.summary), private.app_tie_line(n.raw_text))) as title, null::text as quote,
           n.occurred_at as at, null::text as home_type, null::uuid as home_id,
           case when l.organization_id is not null then 'organization' else 'project' end as place
      into r from public.app_record_links l
      join public.app_notes n on n.id = l.note_id and n.workspace_id = l.workspace_id and n.kind = 'basket'
      left join public.app_suborganizations o on o.id = l.organization_id and o.workspace_id = l.workspace_id
      left join public.app_spaces s on s.id = l.project_id and s.workspace_id = l.workspace_id
     where l.id = v_id and l.workspace_id = any (p_ws) and l.status = 'confirmed'
       and ((l.organization_id is not null and o.id is not null) or (l.organization_id is null and l.project_id is not null and s.id is not null));
  else
    select d.workspace_id as ws, d.deleted_at is not null as trashed,
           coalesce(private.app_tie_line(d.title), d.file_name) as title, null::text as quote,
           null::timestamptz as at, null::text as home_type, null::uuid as home_id, null::text as place
      into r from public.app_documents d where d.id = v_id and d.workspace_id = any (p_ws);
  end if;
  if not found then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('ws', r.ws, 'type', v_type, 'ref', v_id::text,
    'state', case when r.trashed then 'trash' else 'live' end,
    'title', case when not r.trashed then private.app_tie_line(r.title) end,
    'quote', case when not r.trashed then private.app_tie_line(r.quote) end, 'at', case when not r.trashed then r.at end,
    'home_type', r.home_type, 'home_ref', r.home_id::text)
    || case when r.place is not null then pg_catalog.jsonb_build_object('place', r.place) else '{}'::jsonb end;
end
$$;

revoke all on function private.app_tie_ref(text, text) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_home_trashed(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_end(uuid[], text, text) from public, anon, authenticated, service_role;

-- 3) 더하기. 앞 판과 다른 점: 밑줄·메모 끝점의 home을 줄에 함께 적는다(거절 기억 줄에는 적지 않음). 그 밖의 규칙·답·오류는 그대로.
create or replace function public.app_tie_add(p_a jsonb, p_b jsonb, p_origin text, p_dismiss boolean)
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
  -- 같은 기록으로 맞춘 뒤(거울 노트 → 사업 보고, 직접 쓴 글 줄 → 노트) 다시 본다: 같은 기록, 밑줄·메모와 그것이 달린 기록, 기존 표가 맡는 짝.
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
      a_home_type = v_ends[1] ->> 'home_type', a_home_ref = v_ends[1] ->> 'home_ref',
      b_type = v_types[2], b_ref = v_refs[2], b_calendar = v_cals[2], b_title = v_ends[2] ->> 'title', b_quote = v_ends[2] ->> 'quote',
      b_home_type = v_ends[2] ->> 'home_type', b_home_ref = v_ends[2] ->> 'home_ref',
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
  insert into public.app_record_ties (workspace_id, a_type, a_ref, a_calendar, a_title, a_quote, a_home_type, a_home_ref,
    b_type, b_ref, b_calendar, b_title, b_quote, b_home_type, b_home_ref, origin, status)
  values (v_ws,
    v_types[1], v_refs[1], v_cals[1], case when not v_dismiss then v_ends[1] ->> 'title' end, case when not v_dismiss then v_ends[1] ->> 'quote' end,
    case when not v_dismiss then v_ends[1] ->> 'home_type' end, case when not v_dismiss then v_ends[1] ->> 'home_ref' end,
    v_types[2], v_refs[2], v_cals[2], case when not v_dismiss then v_ends[2] ->> 'title' end, case when not v_dismiss then v_ends[2] ->> 'quote' end,
    case when not v_dismiss then v_ends[2] ->> 'home_type' end, case when not v_dismiss then v_ends[2] ->> 'home_ref' end,
    p_origin, case when v_dismiss then 'dismissed' else 'confirmed' end)
  returning * into t;
  return pg_catalog.jsonb_build_object('ok', true, 'id', t.id, 'status', t.status, 'origin', t.origin,
    'result', case when v_dismiss then 'dismissed' else 'added' end);
end
$$;
revoke all on function public.app_tie_add(jsonb, jsonb, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_add(jsonb, jsonb, text, boolean) to authenticated;

-- 4) 읽기. 앞 판과 다른 점:
--    - 직접 쓴 글의 저장한 글 줄로 물으면 그 노트의 연결을 답한다(거울 노트 → 사업 보고와 같은 맞추기).
--    - 영구 삭제된 밑줄·메모(state gone)의 답에 home_type·home_ref를 싣고, 그 달려 있던 기록이 휴지통이면 줄을 뺀다.
--    - record_link 끝점은 other.place(organization|project)가 함께 온다.
create or replace function public.app_ties_read(p_refs jsonb)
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
    ), noted as (
      -- 직접 쓴 글의 저장한 글 줄로 물으면 그 노트로.
      select a.f_type, a.f_ref, case when ri.id is null then a.f_type else 'note' end as type, coalesce(ri.note_id::text, a.ref) as ref
        from asked a
        left join public.app_reading_items ri on ri.id = case when a.f_type = 'reading' then a.ref::uuid end and ri.workspace_id = any (v_mine)
         and ri.note_id is not null
    ), keyed as (
      -- 사업 보고 거울 노트로 물으면 그 사업 보고의 연결을 답한다.
      select a.f_type, a.f_ref, case when n.id is null then a.type else 'meeting' end as type, coalesce(n.record_ref::text, a.ref) as ref
        from noted a
        left join public.app_notes n on n.id = case when a.type = 'note' then a.ref::uuid end and n.workspace_id = any (v_mine)
         and n.record_kind = 'report' and n.record_ref is not null
    ), hit as (
      select k.f_type, k.f_ref, true as started, t.id, t.workspace_id as ws, t.origin, t.created_at,
             t.b_type as o_type, t.b_ref as o_ref, t.b_calendar as o_calendar, t.b_title as o_title, t.b_quote as o_quote,
             t.b_home_type as o_home_type, t.b_home_ref as o_home_ref
        from keyed k join public.app_record_ties t on t.workspace_id = any (v_mine) and t.a_type = k.type and t.a_ref = k.ref
       where t.status = 'confirmed'
      union all
      select k.f_type, k.f_ref, false, t.id, t.workspace_id, t.origin, t.created_at, t.a_type, t.a_ref, t.a_calendar, t.a_title, t.a_quote,
             t.a_home_type, t.a_home_ref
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
        -- 원문이 영구 삭제됨: 글 사본 줄. 달려 있던 기록이 휴지통이면 살아 있는 밑줄·메모처럼 숨긴다.
        if r.o_home_ref is not null and private.app_tie_home_trashed(r.ws, r.o_home_type, r.o_home_ref::uuid) then
          continue;
        end if;
        v_end := pg_catalog.jsonb_build_object('type', r.o_type, 'ref', r.o_ref, 'state', 'gone', 'title', r.o_title, 'quote', r.o_quote,
          'home_type', r.o_home_type, 'home_ref', r.o_home_ref);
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

-- 5) 옮기기. 앞 판과 다른 점: 옮긴 줄의 home 칸도 새 밑줄·메모 것으로 맞춘다.
create or replace function public.app_tie_move(p_type text, p_from uuid, p_to uuid)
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
        a_title = case when x.status = 'confirmed' then v_to ->> 'title' end, a_quote = case when x.status = 'confirmed' then v_to ->> 'quote' end,
        a_home_type = case when x.status = 'confirmed' then v_to ->> 'home_type' end,
        a_home_ref = case when x.status = 'confirmed' then v_to ->> 'home_ref' end
       where x.id = t.id;
    else
      update public.app_record_ties x set b_ref = p_to::text,
        b_title = case when x.status = 'confirmed' then v_to ->> 'title' end, b_quote = case when x.status = 'confirmed' then v_to ->> 'quote' end,
        b_home_type = case when x.status = 'confirmed' then v_to ->> 'home_type' end,
        b_home_ref = case when x.status = 'confirmed' then v_to ->> 'home_ref' end
       where x.id = t.id;
    end if;
    v_moved := v_moved + 1;
  end loop;
  return pg_catalog.jsonb_build_object('ok', true, 'moved', v_moved, 'merged', v_merged);
end
$$;
revoke all on function public.app_tie_move(text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_move(text, uuid, uuid) to authenticated;

-- 6) 이미 있는 줄: 지금 살아 있는 밑줄·메모 끝점의 home을 채운다(같은 작업공간 것만). 거절 기억 줄·이미 지워진 밑줄·메모는 비워 둔다.
update public.app_record_ties t set a_home_type = h.source_type, a_home_ref = h.source_id::text
  from public.app_news_highlights h
 where t.a_type = 'highlight' and t.status = 'confirmed' and t.a_home_ref is null and h.id::text = t.a_ref and h.workspace_id = t.workspace_id
   and h.source_type ~ '^[a-z_]{1,40}$';
update public.app_record_ties t set b_home_type = h.source_type, b_home_ref = h.source_id::text
  from public.app_news_highlights h
 where t.b_type = 'highlight' and t.status = 'confirmed' and t.b_home_ref is null and h.id::text = t.b_ref and h.workspace_id = t.workspace_id
   and h.source_type ~ '^[a-z_]{1,40}$';
update public.app_record_ties t set a_home_type = m.target_type, a_home_ref = m.target_id::text
  from public.app_memos m
 where t.a_type = 'memo' and t.status = 'confirmed' and t.a_home_ref is null and m.id::text = t.a_ref and m.workspace_id = t.workspace_id
   and m.target_type ~ '^[a-z_]{1,40}$';
update public.app_record_ties t set b_home_type = m.target_type, b_home_ref = m.target_id::text
  from public.app_memos m
 where t.b_type = 'memo' and t.status = 'confirmed' and t.b_home_ref is null and m.id::text = t.b_ref and m.workspace_id = t.workspace_id
   and m.target_type ~ '^[a-z_]{1,40}$';

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_record_ties'::regclass)
     or exists (select 1 from pg_class where oid = 'public.app_record_ties'::regclass and relacl::text ~ '(^|[{,])(anon|service_role)?=')
     or exists (select 1 from pg_attribute where attrelid = 'public.app_record_ties'::regclass and attacl is not null)
     or has_table_privilege('anon', 'public.app_record_ties', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_record_ties', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('authenticated', 'public.app_record_ties', 'insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('authenticated', 'public.app_record_ties', 'insert,update')
     or not has_table_privilege('authenticated', 'public.app_record_ties', 'select')
     or (select count(*) from pg_policy where polrelid = 'public.app_record_ties'::regclass) <> 1
     or (select count(*) from pg_policy where polrelid = 'public.app_record_ties'::regclass and polcmd = 'r'
         and polroles = array['authenticated'::regrole]::oid[]) <> 1
     or (select count(*) from pg_attribute where attrelid = 'public.app_record_ties'::regclass and not attisdropped and atttypid = 'text'::regtype
         and attname in ('a_home_type', 'a_home_ref', 'b_home_type', 'b_home_ref')) <> 4
     or (select count(*) from pg_constraint where conrelid = 'public.app_record_ties'::regclass and contype = 'c' and convalidated
         and ((conname = 'app_record_ties_type_check' and pg_get_constraintdef(oid) ~ '''reading''' and pg_get_constraintdef(oid) ~ '''record_link'''
               and pg_get_constraintdef(oid) ~ '''event''' and pg_get_constraintdef(oid) ~ '''highlight''')
           or conname = 'app_record_ties_home_check')) <> 2
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in ('app_tie_add', 'app_tie_remove', 'app_ties_read', 'app_tie_move')
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 4
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'private' and p.proname in ('app_tie_line', 'app_tie_ref', 'app_tie_home_trashed', 'app_tie_end')
           and not p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 4
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and (p.proname like 'app\_tie\_%' or p.proname like 'app\_ties\_%')) <> 8 then
    raise exception 'RECORD_TIES_MORE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223183000', 'record_ties_more', array['LINK-서로잇기 DB 보강(#4977): app_record_ties endpoints reading + record_link, home columns for highlight/memo endpoints (kept for gone rows, hidden while home is trashed), six tie functions replaced with the same signatures and grants, existing rows backfilled where the highlight/memo still exists']);
commit;
