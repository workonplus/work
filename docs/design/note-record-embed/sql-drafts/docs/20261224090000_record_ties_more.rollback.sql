begin;
-- 20261224090000_record_ties_more의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수를 앞 판으로 다시 만들므로 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 잇기 함수 여섯을 20261222233000_record_ties의 본문 그대로 다시 만들고, 종류 검사를 일곱 종류로 되돌리고, home 칸 넷과 그 검사를 지우고, 기록 1행을 지운다.
-- 멈추는 때: 새 종류(reading·record_link)로 이은 줄이 하나라도 있으면 멈춘다(옛 검사에 걸려 줄을 잃게 됨). 정말 지울지 사용자가 정한 뒤 백업을 남기고 그 줄을 지운 다음 다시 실행한다.
-- 잃는 것: home 칸에 적어 둔 '밑줄·메모가 달려 있던 기록'(지워진 밑줄·메모 줄의 가림 판정에 쓰던 값). 이은 줄 자체는 그대로 남는다.
-- 화면이 새 종류를 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌린다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_record_ties in share row exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261224090000' and name = 'record_ties_more') <> 1 then
    raise exception 'RECORD_TIES_MORE_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_record_ties where a_type in ('reading', 'record_link') or b_type in ('reading', 'record_link')) then
    raise exception 'RECORD_TIES_MORE_ROLLBACK_BLOCKED: ties of the new kinds exist';
  end if;
end
$$;

create or replace function private.app_tie_ref(p_type text, p_ref text)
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
    else false end
$$;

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

-- 실행권은 create or replace가 그대로 두지만, 앞 단계와 같은 모양임을 분명히 한다.
revoke all on function private.app_tie_ref(text, text) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_home_trashed(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function private.app_tie_end(uuid[], text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_tie_add(jsonb, jsonb, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_add(jsonb, jsonb, text, boolean) to authenticated;
revoke all on function public.app_ties_read(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_ties_read(jsonb) to authenticated;
revoke all on function public.app_tie_move(text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_tie_move(text, uuid, uuid) to authenticated;

alter table public.app_record_ties drop constraint app_record_ties_type_check;
alter table public.app_record_ties add constraint app_record_ties_type_check check (
  a_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event')
  and b_type in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event'));
alter table public.app_record_ties drop constraint app_record_ties_home_check;
alter table public.app_record_ties
  drop column a_home_type,
  drop column a_home_ref,
  drop column b_home_type,
  drop column b_home_ref;
delete from supabase_migrations.schema_migrations where version = '20261224090000' and name = 'record_ties_more';
commit;
