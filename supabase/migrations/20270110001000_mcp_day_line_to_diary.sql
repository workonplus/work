begin;
-- AI 연결의 '한 줄 더하기'를 그날 일기의 '오늘 한 일'로(2026-12-29 사용자 결정, 설계 docs/design/mcp-day-line.md).
--
-- 왜: 2026-12-12부터 홈 '오늘 한 일'의 원본은 그날 일기(app_notes kind='diary')인데, web2_work_line_add는 아직 옛 kind='work' 행에 적어 홈에 보이지 않았다.
-- 무엇: 함수 넷을 같은 이름·같은 서명·SECURITY INVOKER·search_path ''·같은 실행권(authenticated만)으로 다시 만들고, INVOKER 도우미 둘을 더한다.
--   public.app_mcp_write — web2_work_line_add 갈래만 새 도우미로 넘기고, web2_record_get kind 'work'는 그날 일기의 줄을 읽는다. 다른 갈래는 앞 판(20261214150000) 그대로.
--   public.app_mcp_write_undo — kind 'work' 갈래만: 대상이 일기면 더하기 전 글·서식으로, 옛 work 행이면 지금처럼(이미 일기로 옮긴 줄은 CHANGED).
--   public.app_mcp_day_list·app_mcp_day_get — 옛 work 행 읽기(work_line_count·work_lines)를 뺀다. 그 줄은 일기 본문에 들어 있다.
--   private.app_mcp_w_day_lines(text) — 글의 빈 줄이 아닌 줄(앱 dayLines와 같음).
--   private.app_mcp_w_day_line_add(uuid,text,jsonb) — 그날 일기 끝에 한 줄. 없으면 새 일기, 있으면 글·서식을 둔 채 뒤에. 행을 잠그고 읽어 동시에 고쳐도 잃지 않고,
--     10분 안에 두 번 온 같은 줄은 한 번만 적는다. 하루 50줄 상한은 옛 행의 규칙이라 없고 일기 글 상한 20,000자만 본다(넘으면 BAD_INPUT_DAY_FULL).
-- 바꾸지 않는 것: 표·칸·검사·색인·정책·RLS·권한·트리거·행. 문지기(허용 표·쓰기 스위치·1분 상한·연결)·앱 잠금 '일기'·기록 1행도 그대로. 옛 kind='work' 행은 지우지도 고치지도 않는다.
-- 차례: Edge(mcp-read·tg-bot)와 앞뒤 상관없음(주고받는 모양이 같고 더한 칸은 옛 판이 버린다).
-- 안전: 넷의 지금 운영 원문 해시가 저장소 원문과 다르면 멈춘다.
-- 짝: docs/20270110001000_mcp_day_line_to_diary.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270110001000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261213020000' and name = 'day_merge_work_to_diary') <> 1
     or (select count(*) from (values ('public.app_mcp_write(text,jsonb)', 'e5929f85bfd609daca72eecde6c1564a'), ('public.app_mcp_write_undo(uuid)', '656467070a958372b8feac6d236fb5e7'), ('public.app_mcp_day_list(date,date,text,integer)', '26c6dd4d2fa176a22b7f390156b763f0'), ('public.app_mcp_day_get(date,integer)', 'd2d626460961e20e53e58729d7b71883')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f)
           where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) <> 4
     or to_regprocedure('private.app_mcp_w_day_lines(text)') is not null
     or to_regprocedure('private.app_mcp_w_day_line_add(uuid,text,jsonb)') is not null
     or exists (select 1 from pg_constraint where conrelid = 'public.app_notes'::regclass and conname = 'app_notes_diary_private_check')
     or not exists (select 1 from pg_class where oid = 'public.app_notes'::regclass and relrowsecurity) then
    raise exception 'MCP_DAY_LINE_PREREQUISITE_CHANGED: schema differs; stop';
  end if;
end
$$;

create function private.app_mcp_w_day_lines(p_text text)
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select coalesce(pg_catalog.array_agg(x.line order by x.n) filter (where x.line <> ''), '{}'::text[])
    from (select pg_catalog.btrim(l.line, E' \t\n\r\x0b\x0c\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff') as line, l.n
            from pg_catalog.regexp_split_to_table(coalesce(p_text, ''), E'\n') with ordinality l(line, n)) x
$$;
revoke all on function private.app_mcp_w_day_lines(text) from public, anon, service_role;
grant execute on function private.app_mcp_w_day_lines(text) to authenticated;

create function private.app_mcp_w_day_line_add(p_ws uuid, p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sp constant text := E' \t\n\r\x0b\x0c\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  v_day date := private.app_mcp_w_day(p_args);
  v_line text := nullif(pg_catalog.btrim(private.app_mcp_w_text(p_args, 'line', 300, false), v_sp), '');
  v_note public.app_notes%rowtype;
  v_raw text;
  v_doc jsonb;
  v_len integer;
  v_id uuid;
  v_after timestamptz;
begin
  if v_day is null or v_line is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if private.app_mcp_w_diary_locked() then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  -- 그날 일기를 잠그고 읽는다. 없으면 새로 만든다. 같은 때 다른 기기가 먼저 만들었으면(하루 1행) 그 행을 다시 읽어 그 뒤에 더한다.
  for i in 1..3 loop
    select n.* into v_note from public.app_notes n
     where n.workspace_id = p_ws and n.kind = 'diary' and n.journal_day = v_day and n.deleted_at is null
     for update;
    exit when v_note.id is not null;
    insert into public.app_notes(workspace_id, kind, journal_day, raw_text, ai_export_allowed)
    values (p_ws, 'diary', v_day, v_line, true)
    on conflict do nothing
    returning id, updated_at into v_id, v_after;
    if v_id is not null then
      perform private.app_mcp_write_note(p_ws, p_tool, 'work', v_id, v_day, 'append', pg_catalog.jsonb_build_object('raw_text', null), 0, pg_catalog.char_length(v_line), v_after);
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'work', 'id', v_id, 'day', v_day, 'version', v_after, 'action', 'append'));
    end if;
  end loop;
  if v_note.id is null then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;

  -- 두 번 보냄: 10분 안에 이 도구가 이 날 더한 같은 길이의 줄이 있고 그 줄이 지금도 글에 있으면 더하지 않고 그대로 답한다(already).
  v_len := pg_catalog.char_length(v_note.raw_text);
  if v_line = any (private.app_mcp_w_day_lines(v_note.raw_text))
     and exists (select 1 from public.app_mcp_write_log l
                  where l.workspace_id = p_ws and l.tool = p_tool and l.target_id = v_note.id and l.action = 'append' and l.undone_at is null
                    and l.called_at > pg_catalog.now() - interval '10 minutes'
                    and l.chars_after - l.chars_before = pg_catalog.char_length(v_line)) then
    perform private.app_mcp_write_note(p_ws, p_tool, 'work', v_note.id, v_day, 'read', null, null, v_len, v_note.updated_at);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'work', 'id', v_note.id, 'day', v_day,
      'version', v_note.updated_at, 'action', 'append', 'already', true));
  end if;

  -- 홈 '오늘 한 일'의 맨 끝 줄 더하기와 같은 모양(app/day-lines-model.mjs plainApply·docAppend). 있던 글자·문단·사진은 그대로 둔다.
  if pg_catalog.jsonb_typeof(v_note.doc #> '{doc,content}') = 'array' and v_note.doc #>> '{doc,type}' = 'doc' then
    v_doc := pg_catalog.jsonb_set(v_note.doc, '{doc,content}', (v_note.doc #> '{doc,content}') || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('type', 'paragraph', 'attrs', pg_catalog.jsonb_build_object('style', 'body2'),
        'content', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'text', 'text', v_line)))));
    v_raw := pg_catalog.rtrim(v_note.raw_text, v_sp);
    v_raw := case when pg_catalog.btrim(v_raw, v_sp) = '' then v_line else v_raw || E'\n\n' || v_line end;
  else
    v_raw := case when pg_catalog.btrim(v_note.raw_text, v_sp) = '' then v_line
                  else pg_catalog.regexp_replace(v_note.raw_text, E'\n[' || v_sp || ']*$', '') || E'\n' || v_line end;
  end if;
  -- 일기 글 상한(app_notes_raw_text_check 20,000자, app_notes_doc_check 1MiB).
  if pg_catalog.char_length(v_raw) > 20000 or pg_catalog.octet_length(v_doc::text) > 1048576 then
    raise exception using errcode = '22023', message = 'BAD_INPUT_DAY_FULL';
  end if;
  update public.app_notes n
     set raw_text = v_raw, doc = v_doc, updated_at = pg_catalog.clock_timestamp()
   where n.id = v_note.id and n.workspace_id = p_ws
   returning n.id, n.updated_at into v_id, v_after;
  if v_id is null then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  perform private.app_mcp_write_note(p_ws, p_tool, 'work', v_id, v_day, 'append',
    pg_catalog.jsonb_build_object('raw_text', v_note.raw_text, 'doc', v_note.doc), v_len, v_len + pg_catalog.char_length(v_line), v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'work', 'id', v_id, 'day', v_day, 'version', v_after, 'action', 'append'));
end
$$;
revoke all on function private.app_mcp_w_day_line_add(uuid, text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_day_line_add(uuid, text, jsonb) to authenticated;

create or replace function public.app_mcp_write(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_allowed text[];
  v_ws uuid;
  v_locks jsonb;
  v_kind text;
  v_id uuid;
  v_day date;
  v_base timestamptz;
  v_title text;
  v_body text;
  v_folder text;
  v_folder_id uuid;
  v_n integer;
  v_page integer;
  v_note public.app_notes%rowtype;
  v_org_id uuid;
  v_org_name text;
  v_space_id uuid;
  v_space_name text;
  v_old text;
  v_old_doc jsonb;
  v_old_one text;
  v_old_created timestamptz;
  v_old_updated timestamptz;
  v_rec_day date;
  v_after timestamptz;
  v_before jsonb;
  v_meta jsonb;
begin
  -- MCL1: 입력 묶음 크기는 노트 두 도구만 410000바이트(본문 10만 글자 × UTF-8 최대 4바이트 + 제목·폴더·판), 나머지는 60000 그대로.
  if pg_catalog.jsonb_typeof(v_args) <> 'object'
     or pg_catalog.octet_length(v_args::text) > (case when p_tool in ('web2_note_create', 'web2_note_edit') then 410000 else 60000 end) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- MCX 열기: 묶음 도구(원장·통화·가족 줄)는 묶음 갈래로. 그 함수가 칸 검사·문지기·기록을 한다.
  if p_tool = any (private.app_mcp_write_ext_tools()) then
    return private.app_mcp_write_ext(p_tool, v_args);
  end if;
  v_allowed := case p_tool
    when 'web2_record_get' then array['kind', 'id', 'day', 'page', 'ledger_id']
    when 'web2_note_create' then array['title', 'body', 'folder']
    when 'web2_note_edit' then array['note_id', 'base_version', 'title', 'body', 'folder']
    when 'web2_update_create' then array['body', 'day']
    when 'web2_update_edit' then array['item_id', 'base_version', 'body']
    when 'web2_trash' then array['kind', 'id', 'base_version']
    when 'web2_work_line_add' then array['day', 'line']
    when 'web2_org_record_add' then array['organization', 'text', 'day']
    when 'web2_org_record_edit' then array['record_id', 'base_version', 'text']
    when 'web2_business_record_add' then array['project', 'body', 'day']
    when 'web2_business_record_edit' then array['record_id', 'base_version', 'body']
  end;
  if v_allowed is null then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(v_args) k where k <> all (v_allowed)) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  v_ws := private.app_mcp_write_gate(p_tool);
  v_locks := coalesce(private.app_mcp_note_locks(), '{}'::jsonb);

  -- 고치기 전 읽기 ---------------------------------------------------------------------------
  if p_tool = 'web2_record_get' then
    v_kind := private.app_mcp_w_text(v_args, 'kind', 20, false);
    if v_args ? 'page' and (pg_catalog.jsonb_typeof(v_args -> 'page') <> 'number' or (v_args ->> 'page') !~ '^\d{1,3}$') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_page := coalesce((v_args ->> 'page')::integer, 1);
    if v_page < 1 or v_page > 200 or (v_args ? 'ledger_id' and v_kind is distinct from 'ledger') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    -- MCX 열기: 원장(ledger_id)·통화·가족 줄의 고치기 전 읽기.
    if v_kind in ('ledger', 'call', 'family_line') then
      return private.app_mcp_w_record_get_more(v_ws, v_kind, v_args, v_page);
    end if;
    if v_kind in ('note', 'update') then
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
      select n.* into v_note from public.app_notes n
       where n.id = v_id and n.workspace_id = v_ws and n.deleted_at is null
         and n.kind = case v_kind when 'note' then 'note' else 'basket' end;
      if v_note.id is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, v_locks) then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'read', null, null, pg_catalog.char_length(v_note.raw_text), v_note.updated_at);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'type', v_kind, 'id', v_note.id, 'title', v_note.title,
        'folder', nullif(pg_catalog.btrim(coalesce(v_note.metadata ->> 'folder', '')), ''),
        'folder_id', case when v_note.metadata ->> 'folder_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_note.metadata ->> 'folder_id' end,
        'has_format', v_note.doc is not null, 'version', v_note.updated_at,
        'body', private.app_mcp_page(v_note.raw_text, v_page),
        -- IMG1: 첨부 목록(이름·종류·Drive 파일 ID만, 쪽마다 50개) — 본문 그림 `![설명](drive:<ID>)`에 쓴다.
        'attachments_total', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then v_note.attachments else '[]'::jsonb end)),
        'attachments', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'file_name', pg_catalog.left(x.a ->> 'file_name', 200), 'mime_type', pg_catalog.left(x.a ->> 'mime_type', 100), 'drive_file_id', x.a ->> 'drive_file_id')) order by x.n), '[]'::jsonb)
          from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(v_note.attachments) = 'array' then v_note.attachments else '[]'::jsonb end) with ordinality x(a, n)
         where x.n > (v_page - 1) * 50 and x.n <= v_page * 50))));
    elsif v_kind = 'work' then
      -- 그날 '오늘 한 일' = 그날 일기 글의 빈 줄이 아닌 줄(app/day-lines-model.mjs dayLines와 같음).
      v_day := private.app_mcp_w_day(v_args);
      if v_day is null or v_args ? 'id' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      if private.app_mcp_w_diary_locked() then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      select n.* into v_note from public.app_notes n
       where n.workspace_id = v_ws and n.kind = 'diary' and n.journal_day = v_day and n.deleted_at is null;
      perform private.app_mcp_write_note(v_ws, p_tool, 'work', v_note.id, v_day, 'read', null, null, coalesce(pg_catalog.char_length(v_note.raw_text), 0), v_note.updated_at);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', case when v_note.id is null then '[]'::jsonb else pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('type', 'work', 'id', v_note.id, 'day', v_day, 'version', v_note.updated_at,
          'lines', pg_catalog.to_jsonb(private.app_mcp_w_day_lines(v_note.raw_text)))) end);
    elsif v_kind = 'org_record' then
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
      select u.raw_text, coalesce(u.updated_at, u.created_at), o.name, (u.occurred_at at time zone 'Asia/Seoul')::date
        into v_old, v_old_updated, v_org_name, v_rec_day
        from public.app_suborganization_updates u
        join public.app_suborganizations o on o.id = u.organization_id
       where u.id = v_id and o.workspace_id = v_ws and o.deleted_at is null;
      if v_old_updated is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, 'org_record', v_id, null, 'read', null, null, pg_catalog.char_length(v_old), v_old_updated);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'type', 'org_record', 'id', v_id, 'organization', v_org_name, 'date', v_rec_day, 'version', v_old_updated,
        'text', private.app_mcp_page(v_old, v_page))));
    elsif v_kind = 'business_record' then
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
      select r.body, r.updated_at, s.name, r.day into v_old, v_old_updated, v_space_name, v_rec_day
        from public.app_business_records r
        join public.app_spaces s on s.id = r.space_id and s.workspace_id = v_ws and s.deleted_at is null
       where r.id = v_id and r.workspace_id = v_ws;
      if v_old_updated is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, 'business_record', v_id, null, 'read', null, null, pg_catalog.char_length(v_old), v_old_updated);
      return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'type', 'business_record', 'id', v_id, 'project', v_space_name, 'date', v_rec_day, 'version', v_old_updated, 'text', v_old)));
    end if;
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  -- 노트 만들기 -------------------------------------------------------------------------------
  if p_tool = 'web2_note_create' then
    v_title := private.app_mcp_w_text(v_args, 'title', 200, false);
    -- MCL1(사용자 결정 2026-12-10): 노트 본문은 앱 노트 상한(app_notes_raw_text_check kind 'note' ≤ 100000)과 같은 10만 자.
    v_body := coalesce(private.app_mcp_w_text(v_args, 'body', 100000, true), '');
    v_folder := private.app_mcp_w_text(v_args, 'folder', 50, false);
    if v_title is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_meta := '{"markdown": true}'::jsonb;
    if v_folder is not null then
      -- WN-5: 폴더 id(이 작업공간 폴더)면 정확히 그 폴더, 아니면 지금처럼 이름(겹치면 AMBIGUOUS). 남의 폴더 id는 이름 찾기로 넘어가 NOT_FOUND.
      v_n := 0;
      if v_folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and f.id = pg_catalog.lower(v_folder)::uuid;
      end if;
      if v_n = 0 then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and pg_catalog.lower(f.name) = pg_catalog.lower(v_folder);
      end if;
      if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
      if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
      if coalesce(v_locks -> 'covered', '[]'::jsonb) ? v_folder_id::text then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      select v_meta || pg_catalog.jsonb_build_object('folder_id', f.id, 'folder', f.name) into v_meta from public.app_note_folders f where f.id = v_folder_id;
    end if;
    insert into public.app_notes(workspace_id, kind, title, raw_text, metadata)
    values (v_ws, 'note', v_title, v_body, v_meta)
    returning id, updated_at into v_id, v_after;
    perform private.app_mcp_write_note(v_ws, p_tool, 'note', v_id, null, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'note', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  -- 노트·업데이트 고치기, 휴지통 ------------------------------------------------------------------
  if p_tool in ('web2_note_edit', 'web2_update_edit', 'web2_trash') then
    if p_tool = 'web2_trash' then
      v_kind := private.app_mcp_w_text(v_args, 'kind', 20, false);
      if v_kind is null or v_kind not in ('note', 'update') then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'id', 36, false));
    elsif p_tool = 'web2_note_edit' then
      v_kind := 'note';
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'note_id', 36, false));
    else
      v_kind := 'update';
      v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'item_id', 36, false));
    end if;
    v_base := private.app_mcp_w_version(v_args);
    select n.* into v_note from public.app_notes n
     where n.id = v_id and n.workspace_id = v_ws and n.deleted_at is null
       and n.kind = case v_kind when 'note' then 'note' else 'basket' end
     for update;
    if v_note.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, v_locks) then
      raise exception using errcode = 'PT403', message = 'LOCKED';
    end if;
    if v_note.updated_at <> v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;

    if p_tool = 'web2_trash' then
      -- 휴지통 트리거(BEFORE DELETE)가 deleted_at만 채우고 행은 남긴다. 완전 삭제는 없다.
      delete from public.app_notes n where n.id = v_id and n.workspace_id = v_ws and n.updated_at = v_base;
      if exists (select 1 from public.app_notes n where n.id = v_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'trash', null,
        pg_catalog.char_length(v_note.raw_text), pg_catalog.char_length(v_note.raw_text), v_note.updated_at);
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'action', 'trash'));
    end if;

    v_title := case when p_tool = 'web2_note_edit' then private.app_mcp_w_text(v_args, 'title', 200, false) end;
    -- MCL1: 노트 고치기만 10만 자, 업데이트 고치기는 2만 자 그대로(app_notes_raw_text_check 바구니 상한).
    v_body := private.app_mcp_w_text(v_args, 'body', case when v_kind = 'note' then 100000 else 20000 end, true);
    v_folder := case when p_tool = 'web2_note_edit' then private.app_mcp_w_text(v_args, 'folder', 50, false) end;
    if v_args ? 'body' and v_body is null and v_kind = 'note' then
      v_body := '';
    end if;
    if v_title is null and v_body is null and v_folder is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_meta := v_note.metadata;
    if v_folder is not null then
      -- WN-5: 폴더 id(이 작업공간 폴더)면 정확히 그 폴더, 아니면 지금처럼 이름(겹치면 AMBIGUOUS). 남의 폴더 id는 이름 찾기로 넘어가 NOT_FOUND.
      v_n := 0;
      if v_folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and f.id = pg_catalog.lower(v_folder)::uuid;
      end if;
      if v_n = 0 then
        select pg_catalog.count(*)::integer, (pg_catalog.array_agg(f.id))[1] into v_n, v_folder_id
          from public.app_note_folders f where f.workspace_id = v_ws and pg_catalog.lower(f.name) = pg_catalog.lower(v_folder);
      end if;
      if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
      if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
      if coalesce(v_locks -> 'covered', '[]'::jsonb) ? v_folder_id::text then
        raise exception using errcode = 'PT403', message = 'LOCKED';
      end if;
      select (v_meta - 'folder_id' - 'folder') || pg_catalog.jsonb_build_object('folder_id', f.id, 'folder', f.name) into v_meta
        from public.app_note_folders f where f.id = v_folder_id;
    end if;
    v_before := pg_catalog.jsonb_build_object('title', v_note.title, 'raw_text', v_note.raw_text, 'doc', v_note.doc,
      'folder_id', v_note.metadata -> 'folder_id', 'folder', v_note.metadata -> 'folder');
    -- 본문을 바꾸면 편집기 서식(doc)은 비운다(옛 서식은 되돌리기 자료에 남음).
    update public.app_notes n
       set title = case when v_kind = 'note' then coalesce(v_title, n.title) else n.title end,
           raw_text = coalesce(v_body, n.raw_text),
           doc = case when v_body is not null then null else n.doc end,
           metadata = v_meta,
           updated_at = pg_catalog.clock_timestamp()
     where n.id = v_id and n.workspace_id = v_ws and n.updated_at = v_base
     returning n.updated_at into v_after;
    if v_after is null then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'edit', v_before,
      pg_catalog.char_length(v_note.raw_text), pg_catalog.char_length(coalesce(v_body, v_note.raw_text)), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'version', v_after, 'action', 'edit'));
  end if;

  -- 업데이트 만들기 ----------------------------------------------------------------------------
  if p_tool = 'web2_update_create' then
    v_body := private.app_mcp_w_text(v_args, 'body', 20000, true);
    v_day := private.app_mcp_w_day(v_args);
    if v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    insert into public.app_notes(workspace_id, kind, raw_text, occurred_at)
    values (v_ws, 'basket', v_body,
            case when v_day is null then pg_catalog.now() else (v_day::timestamp + interval '12 hours') at time zone 'Asia/Seoul' end)
    returning id, updated_at into v_id, v_after;
    perform private.app_mcp_write_note(v_ws, p_tool, 'update', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'update', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  -- 오늘 한 일 한 줄: 그날 일기 글 끝에 더한다(홈 '오늘 한 일'과 같은 저장 모양, 도우미 한 곳) ------------------------
  if p_tool = 'web2_work_line_add' then
    return private.app_mcp_w_day_line_add(v_ws, p_tool, v_args);
  end if;

  -- 담당조직 기록 ----------------------------------------------------------------------------
  if p_tool = 'web2_org_record_add' then
    v_title := private.app_mcp_w_text(v_args, 'organization', 50, false);
    v_body := private.app_mcp_w_text(v_args, 'text', 4000, true);
    v_day := private.app_mcp_w_day(v_args);
    if v_title is null or v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.count(*)::integer, (pg_catalog.array_agg(o.id))[1] into v_n, v_org_id
      from public.app_suborganizations o
     where o.workspace_id = v_ws and o.deleted_at is null
       and (o.id::text = pg_catalog.lower(v_title) or pg_catalog.lower(o.name) = pg_catalog.lower(v_title));
    if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
    if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
    v_after := pg_catalog.clock_timestamp();
    insert into public.app_suborganization_updates(organization_id, raw_text, occurred_at, created_by, updated_at)
    values (v_org_id, v_body,
            case when v_day is null then pg_catalog.now() else (v_day::timestamp + interval '12 hours') at time zone 'Asia/Seoul' end,
            (select auth.uid()), v_after)
    returning id into v_id;
    perform private.app_mcp_write_note(v_ws, p_tool, 'org_record', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'org_record', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  if p_tool = 'web2_org_record_edit' then
    v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'record_id', 36, false));
    v_base := private.app_mcp_w_version(v_args);
    v_body := private.app_mcp_w_text(v_args, 'text', 4000, true);
    if v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select u.raw_text, u.doc, u.one_line, coalesce(u.updated_at, u.created_at)
      into v_old, v_old_doc, v_old_one, v_old_updated
      from public.app_suborganization_updates u
      join public.app_suborganizations o on o.id = u.organization_id
     where u.id = v_id and o.workspace_id = v_ws and o.deleted_at is null
     for update of u;
    if v_old_updated is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_old_updated <> v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    v_after := pg_catalog.clock_timestamp();
    update public.app_suborganization_updates u
       set raw_text = v_body, doc = null, updated_at = v_after
     where u.id = v_id and coalesce(u.updated_at, u.created_at) = v_base;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, 'org_record', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('raw_text', v_old, 'doc', v_old_doc, 'one_line', v_old_one),
      pg_catalog.char_length(v_old), pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'org_record', 'id', v_id, 'version', v_after, 'action', 'edit'));
  end if;

  -- 사업 기록 --------------------------------------------------------------------------------
  if p_tool = 'web2_business_record_add' then
    v_title := private.app_mcp_w_text(v_args, 'project', 50, false);
    v_body := private.app_mcp_w_text(v_args, 'body', 300, false);
    v_day := coalesce(private.app_mcp_w_day(v_args), (pg_catalog.now() at time zone 'Asia/Seoul')::date);
    if v_title is null or v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.count(*)::integer, (pg_catalog.array_agg(s.id))[1] into v_n, v_space_id
      from public.app_spaces s
     where s.workspace_id = v_ws and s.deleted_at is null
       and (s.id::text = pg_catalog.lower(v_title) or pg_catalog.lower(s.name) = pg_catalog.lower(v_title));
    if v_n = 0 then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
    if v_n > 1 then raise exception using errcode = '22023', message = 'AMBIGUOUS'; end if;
    insert into public.app_business_records(workspace_id, space_id, day, body, source_kind)
    values (v_ws, v_space_id, v_day, v_body, 'user')
    returning id, updated_at into v_id, v_after;
    perform private.app_mcp_write_note(v_ws, p_tool, 'business_record', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'business_record', 'id', v_id, 'version', v_after, 'action', 'create'));
  end if;

  if p_tool = 'web2_business_record_edit' then
    v_id := private.app_mcp_uuid(private.app_mcp_w_text(v_args, 'record_id', 36, false));
    v_base := private.app_mcp_w_version(v_args);
    v_body := private.app_mcp_w_text(v_args, 'body', 300, false);
    if v_body is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select r.body, r.updated_at into v_old, v_old_updated
      from public.app_business_records r
      join public.app_spaces s on s.id = r.space_id and s.workspace_id = v_ws and s.deleted_at is null
     where r.id = v_id and r.workspace_id = v_ws
     for update of r;
    if v_old_updated is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_old_updated <> v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    update public.app_business_records r set body = v_body
     where r.id = v_id and r.workspace_id = v_ws and r.updated_at = v_base
     returning r.updated_at into v_after;
    if v_after is null then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, 'business_record', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('body', v_old), pg_catalog.char_length(v_old), pg_catalog.char_length(v_body), v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'business_record', 'id', v_id, 'version', v_after, 'action', 'edit'));
  end if;

  raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
end
$$;
revoke all on function public.app_mcp_write(text, jsonb) from public, anon, service_role;
grant execute on function public.app_mcp_write(text, jsonb) to authenticated;

create or replace function public.app_mcp_write_undo(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_vals jsonb;
  v_n integer := 0;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select l.* into v_log from public.app_mcp_write_log l
   where l.id = p_log_id and l.action <> 'read' and l.undone_at is null
   for update;
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- MCP-Claude쓰기 ③: 첨부 행은 글 되돌리기가 아니다(첨부 [삭제] 길 + app_mcp_attach_undone).
  if v_log.action = 'attach' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select b.vals into v_vals from public.app_mcp_write_before b where b.log_id = v_log.id;
  if v_log.action in ('edit', 'append') and v_vals is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;

  if v_log.kind in ('note', 'update') then
    if v_log.action = 'create' then
      -- 만든 노트·업데이트는 휴지통으로(트리거가 deleted_at만 채움).
      delete from public.app_notes n
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.updated_at = v_log.after_version;
      if exists (select 1 from public.app_notes n where n.id = v_log.target_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      v_n := 1;
    elsif v_log.action = 'trash' then
      perform public.app_trash_restore('note', v_log.target_id);
      v_n := 1;
    else
      update public.app_notes n
         set title = case when n.kind = 'note' then v_vals ->> 'title' else n.title end,
             raw_text = v_vals ->> 'raw_text',
             doc = case when pg_catalog.jsonb_typeof(v_vals -> 'doc') = 'object' then v_vals -> 'doc' end,
             metadata = case when n.kind = 'note' then
               pg_catalog.jsonb_strip_nulls((n.metadata - 'folder_id' - 'folder')
                 || pg_catalog.jsonb_build_object('folder_id', v_vals -> 'folder_id', 'folder', v_vals -> 'folder'))
               || (n.metadata - 'folder_id' - 'folder')
               else n.metadata end,
             updated_at = pg_catalog.clock_timestamp()
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'work' then
    -- 오늘 한 일 한 줄. 대상은 그날 일기(20270110001000부터) 또는 옛 kind='work' 행(그 전에 적은 기록).
    -- 옛 행은 줄이 이미 일기로 옮겨졌으면(20261213020000) 되돌려도 화면의 줄이 그대로라 '바뀜'으로 거절하고, 옮긴 뒤에 더한 줄만 되돌린다.
    if exists (select 1 from public.app_notes n
                where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'work' and n.metadata ? 'merged_to_diary'
                  and not exists (select 1 from public.app_notes d
                                   where d.id::text = n.metadata ->> 'merged_to_diary' and d.workspace_id = n.workspace_id and d.kind = 'diary'
                                     and (d.metadata -> 'day_merge' ->> 'at')::timestamptz < v_log.called_at)) then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    if v_vals -> 'raw_text' is null or pg_catalog.jsonb_typeof(v_vals -> 'raw_text') = 'null' then
      -- 그 줄이 만든 행: 지운다. 그사이 사진이 붙었으면 행은 남기고 글만 비운다.
      delete from public.app_notes n
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind in ('work', 'diary') and n.updated_at = v_log.after_version
         and n.attachments = '[]'::jsonb;
      get diagnostics v_n = row_count;
      if v_n = 0 then
        update public.app_notes n set raw_text = '', doc = null, updated_at = pg_catalog.clock_timestamp()
         where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'diary' and n.updated_at = v_log.after_version;
        get diagnostics v_n = row_count;
      end if;
    else
      update public.app_notes n
         set raw_text = v_vals ->> 'raw_text',
             doc = case when n.kind = 'diary' and pg_catalog.jsonb_typeof(v_vals -> 'doc') = 'object' then v_vals -> 'doc' end,
             updated_at = pg_catalog.clock_timestamp()
       where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind in ('work', 'diary') and n.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'org_record' then
    if v_log.action = 'create' then
      -- TRASH-조직기록 ②(20261208200000): 만든 조직 기록은 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채움 — 노트·업데이트와 같은 길).
      -- 가로챈 삭제는 0줄로 세어지므로, 지우기 전에 그 판의 기록이 보이는지 세고, 지운 뒤에도 보이면 바뀐 것으로 본다.
      select pg_catalog.count(*)::integer into v_n from public.app_suborganization_updates u
       where u.id = v_log.target_id and u.updated_at = v_log.after_version;
      delete from public.app_suborganization_updates u
       where u.id = v_log.target_id and u.updated_at = v_log.after_version;
      if exists (select 1 from public.app_suborganization_updates u where u.id = v_log.target_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    else
      update public.app_suborganization_updates u
         set raw_text = v_vals ->> 'raw_text',
             doc = case when pg_catalog.jsonb_typeof(v_vals -> 'doc') = 'object' then v_vals -> 'doc' end,
             one_line = v_vals ->> 'one_line',
             updated_at = pg_catalog.clock_timestamp()
       where u.id = v_log.target_id and u.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'business_record' then
    if v_log.action = 'create' then
      -- TRASH-사업기록 ②(20261212003000): 만든 사업 기록 줄은 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채움 — 조직 기록과 같은 길).
      -- 가로챈 삭제는 0줄로 세어지므로, 지우기 전에 그 판의 줄이 보이는지 세고, 지운 뒤에도 보이면 바뀐 것으로 본다.
      select pg_catalog.count(*)::integer into v_n from public.app_business_records r
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version;
      delete from public.app_business_records r
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version;
      if exists (select 1 from public.app_business_records r where r.id = v_log.target_id) then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    else
      update public.app_business_records r set body = v_vals ->> 'body'
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version;
      get diagnostics v_n = row_count;
    end if;
  end if;

  if v_n <> 1 then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  update public.app_mcp_write_log l set undone_at = pg_catalog.now() where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('ok', true, 'kind', v_log.kind, 'id', v_log.target_id);
end
$$;
revoke all on function public.app_mcp_write_undo(uuid) from public, anon, service_role;
grant execute on function public.app_mcp_write_undo(uuid) to authenticated;

create or replace function public.app_mcp_day_list(p_from date default null, p_to date default null, p_query text default null, p_limit integer default 20)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_q text := private.app_mcp_arg(p_query, 100);
  v_limit integer := coalesce(p_limit, 20);
  v_period date[];
  v_words text[];
  v_ws uuid;
  v_records jsonb;
  v_total integer;
begin
  if v_limit < 1 or v_limit > 50 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_period := private.app_mcp_period(p_from, p_to, 14);
  v_words := private.app_mcp_words(v_q);
  v_ws := private.app_mcp_gate('web2_day_list');
  with days as (
    select n.journal_day as day,
           pg_catalog.max(n.raw_text) as diary,
           coalesce(pg_catalog.sum((select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(
             case when pg_catalog.jsonb_typeof(n.attachments) = 'array' then n.attachments else '[]'::jsonb end) a
             where coalesce(a ->> 'mime_type', '') like 'image/%')), 0)::integer as photos
      from public.app_notes n
     where n.workspace_id = v_ws and n.kind = 'diary' and n.deleted_at is null
       and n.journal_day between v_period[1] and v_period[2]
     group by n.journal_day
  ), hits as (
    select d.* from days d where private.app_mcp_hit(coalesce(d.diary, ''), v_words)
  )
  select pg_catalog.count(*)::integer,
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'type', 'day', 'date', k.day,
             'diary_preview', private.app_mcp_clip(k.diary, 200),
             'diary_length', pg_catalog.char_length(coalesce(k.diary, '')),
             'photo_count', k.photos) order by k.day desc)
           from (select h2.* from hits h2 order by h2.day desc limit v_limit) k), '[]'::jsonb)
    into v_total, v_records
    from hits;
  perform private.app_mcp_gate_done('web2_day_list', pg_catalog.jsonb_array_length(v_records), 0);
  return pg_catalog.jsonb_build_object('records', v_records, 'truncated', v_total > v_limit, 'withheld', pg_catalog.jsonb_build_object(),
    'untrusted_text', true, 'period', pg_catalog.jsonb_build_object('from', v_period[1], 'to', v_period[2]));
end
$$;
revoke all on function public.app_mcp_day_list(date, date, text, integer) from public, anon, service_role;
grant execute on function public.app_mcp_day_list(date, date, text, integer) to authenticated;

create or replace function public.app_mcp_day_get(p_day date, p_page integer default 1)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_page integer := coalesce(p_page, 1);
  v_ws uuid;
  v_has_diary boolean := false;
  v_diary text;
  v_photos jsonb := '[]'::jsonb;
  v_records jsonb := '[]'::jsonb;
begin
  if p_day is null or p_day < date '2000-01-01' or p_day > date '2100-12-31' or v_page < 1 or v_page > 200 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ws := private.app_mcp_gate('web2_day_get');
  select n.raw_text, case when pg_catalog.jsonb_typeof(n.attachments) = 'array' then n.attachments else '[]'::jsonb end
    into v_diary, v_photos from public.app_notes n
   where n.workspace_id = v_ws and n.kind = 'diary' and n.journal_day = p_day and n.deleted_at is null limit 1;
  v_has_diary := found;
  v_photos := coalesce(v_photos, '[]'::jsonb);
  if v_has_diary then
    v_records := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'type', 'day', 'date', p_day,
      'diary', private.app_mcp_page(v_diary, v_page),
      'photo_count', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_photos) a
                       where coalesce(a ->> 'mime_type', '') like 'image/%'),
      'photo_names', coalesce((select pg_catalog.jsonb_agg(private.app_mcp_clip(a.v ->> 'file_name', 120) order by a.ord)
                                 from (select e.v, e.ord from pg_catalog.jsonb_array_elements(v_photos) with ordinality e(v, ord)
                                        where coalesce(e.v ->> 'mime_type', '') like 'image/%' order by e.ord limit 20) a), '[]'::jsonb),
      'done_tasks', 'Web2는 그날 끝낸 할 일을 저장하지 않습니다. Google Tasks 커넥터에서 그날 완료한 할 일을 보세요.'));
  end if;
  perform private.app_mcp_gate_done('web2_day_get', pg_catalog.jsonb_array_length(v_records), 0);
  return pg_catalog.jsonb_build_object('records', v_records, 'truncated', false, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_day_get(date, integer) from public, anon, service_role;
grant execute on function public.app_mcp_day_get(date, integer) to authenticated;

do $$
begin
  if (select count(*) from (values ('public.app_mcp_write(text,jsonb)', '123fa6a080ed2577bead976d2423bf70'), ('public.app_mcp_write_undo(uuid)', '00afa3db5a3ebc23c022ae29d9c12c67'), ('public.app_mcp_day_list(date,date,text,integer)', '6dc0ba411adaa4e0abd3053f3186a856'), ('public.app_mcp_day_get(date,integer)', '7243d031704b081ded21deff4557572b')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f)
           where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) <> 4
     or (select count(*) from (values ('private.app_mcp_w_day_lines(text)', '8ff54e08d3f751d090156f7fc60aa192'), ('private.app_mcp_w_day_line_add(uuid,text,jsonb)', '9ddf92736af3620ad3876e5f747f3861')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f)
           where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) <> 2 then
    raise exception 'MCP_DAY_LINE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270110001000', 'mcp_day_line_to_diary', array['AI connection day line: public.app_mcp_write, app_mcp_write_undo, app_mcp_day_list and app_mcp_day_get recreated with the same names, signatures, SECURITY INVOKER, empty search_path and authenticated-only execute; web2_work_line_add now appends to that day diary row (same shape as the home list, row locked, repeated send within 10 minutes kept once), web2_record_get kind work reads the diary lines, undo handles both diary and old work rows, day reads no longer read old work rows; two new INVOKER helpers private.app_mcp_w_day_lines(text) and private.app_mcp_w_day_line_add(uuid,text,jsonb); no table, column, policy, grant widening or row change']);
commit;
