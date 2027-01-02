begin;
-- 20270213000000_mcp_marks_study의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 먼저 Edge mcp-read를 직전 판으로 되돌린다.
-- 하는 것: 세 함수를 앞 판(20270211000000) 원문으로, 기록 1행 삭제. 댓글·형광펜·호출 기록은 그대로 둔다(AI가 공부 글에 한 일도 앱에서 계속 되돌릴 수 있다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((exists (select 1 from supabase_migrations.schema_migrations where version = '20270213000000' and name = 'mcp_marks_study'))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_target(uuid,text,uuid,boolean)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '49e1efb43860c59b388b7ea3fc9837da') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1de9a49d12b4cadfa53829433f5c88f6') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '883c930968219b967178202fdbde51ba') = 1))) then
    raise exception 'MCP_MARKS_STUDY_ROLLBACK_BLOCKED: migration record or function source differs; stop';
  end if;
end
$$;

create or replace function private.app_mcp_w_marks_target(p_ws uuid, p_kind text, p_id uuid, p_lock boolean)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_note public.app_notes%rowtype;
begin
  if p_kind is distinct from 'note' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_lock then
    perform 1 from public.app_notes n where n.id = p_id and n.workspace_id = p_ws and n.kind = 'note' and n.deleted_at is null for update;
  end if;
  select n.* into v_note from public.app_notes n where n.id = p_id and n.workspace_id = p_ws and n.kind = 'note' and n.deleted_at is null;
  if v_note.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if private.app_mcp_w_note_blocked(v_note.metadata, v_note.ai_export_allowed, private.app_mcp_note_locks()) then
    raise exception using errcode = 'PT403', message = 'LOCKED';
  end if;
  return pg_catalog.jsonb_build_object(
    'title', nullif(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(v_note.title, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), ''),
    'media', '노트', 'date', v_note.updated_at,
    'text_key', pg_catalog.md5(coalesce(v_note.raw_text, '') || '|' || coalesce(v_note.doc::text, '') || '|' || coalesce(v_note.metadata ->> 'markdown', '')),
    'source', pg_catalog.jsonb_build_object('doc', v_note.doc, 'raw_text', v_note.raw_text, 'markdown', v_note.metadata -> 'markdown'));
end
$$;
revoke all on function private.app_mcp_w_marks_target(uuid, text, uuid, boolean) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_target(uuid, text, uuid, boolean) to authenticated;

create or replace function private.app_mcp_w_marks_get(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_kind text;
  v_id uuid;
  v_page integer;
  v_t jsonb;
  v_marks bigint;
  v_memos bigint;
  v_pages integer;
  v_rows jsonb;
  v_head jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['kind', 'id', 'page', 'source']);
  v_ws := private.app_mcp_write_gate('web2_marks_get');
  v_kind := private.app_mcp_w_text(p_args, 'kind', 20, false);
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
  if (p_args ? 'page' and (pg_catalog.jsonb_typeof(p_args -> 'page') <> 'number' or (p_args ->> 'page') !~ '^[1-9][0-9]{0,2}$'))
     or (p_args ? 'source' and pg_catalog.jsonb_typeof(p_args -> 'source') <> 'boolean') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_page := coalesce((p_args ->> 'page')::integer, 1);
  v_t := private.app_mcp_w_marks_target(v_ws, v_kind, v_id, false);
  select pg_catalog.count(*) into v_marks from public.app_news_highlights h where h.workspace_id = v_ws and h.source_type = v_kind and h.source_id = v_id;
  select pg_catalog.count(*) into v_memos from public.app_memos m where m.workspace_id = v_ws and m.target_type = v_kind and m.target_id = v_id;
  v_head := pg_catalog.jsonb_build_object('type', 'marks', 'kind', v_kind, 'id', v_id, 'title', v_t -> 'title',
    'version', private.app_mcp_w_marks_version(v_ws, v_kind, v_id, v_t ->> 'text_key'), 'marks', v_marks, 'comments', v_memos);
  perform private.app_mcp_write_note(v_ws, 'web2_marks_get', 'marks', v_id, null, 'read', null, null, null, null);

  if p_args -> 'source' = 'true'::jsonb then
    return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(v_head || pg_catalog.jsonb_build_object('source', (v_t -> 'source')
      || pg_catalog.jsonb_build_object('marks', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', h.id, 'quote', h.quote,
           'quote_prefix', h.quote_prefix, 'quote_suffix', h.quote_suffix, 'mark_kind', h.mark_kind, 'mark_color', h.mark_color, 'mark_style', h.mark_style) order by h.created_at desc, h.id desc), '[]'::jsonb)
         from public.app_news_highlights h where h.workspace_id = v_ws and h.source_type = v_kind and h.source_id = v_id)))));
  end if;

  with links as materialized (select * from private.app_mcp_w_marks_links(v_ws, v_kind, v_id)),
  items as (
    select h.created_at as t, h.id as thread, 0 as part, h.created_at as at, h.id as id, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
             'type', 'mark', 'id', h.id, 'quote', h.quote, 'color', h.mark_color,
             'style', case when h.mark_kind is null then 'old' else coalesce(h.mark_style, 'fill') end,
             'before', nullif(pg_catalog.right(h.quote_prefix, 30), ''), 'after', nullif(pg_catalog.left(h.quote_suffix, 30), ''),
             'user_comment', h.memo, 'at', h.created_at)) as v
      from public.app_news_highlights h where h.workspace_id = v_ws and h.source_type = v_kind and h.source_id = v_id
    union all
    select coalesce(l.mark_at, m.created_at), coalesce(l.mark_id, m.id), 1, m.created_at, m.id, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
             'type', 'comment', 'id', m.id, 'by', case when m.kind = 'ai' then 'ai' else 'user' end, 'text', m.body,
             'mark_ids', l.ids, 'quote', case when l.mark_id is null then m.quote end,
             'edited', case when m.updated_at > m.created_at + interval '1 second' then true end, 'at', m.created_at))
      from public.app_memos m
      left join lateral (select (pg_catalog.array_agg(k.mark_id order by k.mark_at, k.mark_id))[1] as mark_id, pg_catalog.min(k.mark_at) as mark_at,
                                pg_catalog.jsonb_agg(k.mark_id order by k.mark_at, k.mark_id) as ids
                           from links k where k.memo_id = m.id) l on true
     where m.workspace_id = v_ws and m.target_type = v_kind and m.target_id = v_id),
  sized as (
    select i.*, 1 + ((pg_catalog.sum(pg_catalog.char_length(i.v::text)) over (order by i.t, i.thread, i.part, i.at, i.id)) - pg_catalog.char_length(i.v::text)) / 24000 as page from items i)
  select coalesce(pg_catalog.max(s.page), 1), coalesce(pg_catalog.jsonb_agg(s.v order by s.t, s.thread, s.part, s.at, s.id) filter (where s.page = v_page), '[]'::jsonb)
    into v_pages, v_rows from sized s;
  return pg_catalog.jsonb_build_object('untrusted_text', true,
    'records', pg_catalog.jsonb_build_array(v_head || pg_catalog.jsonb_build_object('page', v_page, 'pages', v_pages)) || v_rows);
end
$$;
revoke all on function private.app_mcp_w_marks_get(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_get(jsonb) to authenticated;

create or replace function private.app_mcp_w_marks_edit(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_kind text;
  v_id uuid;
  v_base text;
  v_t jsonb;
  v_title text;
  v_a jsonb;
  v_i integer;
  v_do text;
  v_text text;
  v_color text;
  v_style text;
  v_quote text;
  v_row_id uuid;
  v_h public.app_news_highlights%rowtype;
  v_m public.app_memos%rowtype;
  v_touched uuid[] := '{}'::uuid[];
  v_undo jsonb := '[]'::jsonb;
  v_added jsonb := '[]'::jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['kind', 'id', 'base_version', 'actions']);
  v_ws := private.app_mcp_write_gate('web2_marks_edit');
  v_kind := private.app_mcp_w_text(p_args, 'kind', 20, false);
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
  v_base := private.app_mcp_w_text(p_args, 'base_version', 32, false);
  if v_base is null or v_base !~ '^[0-9a-f]{32}$' or pg_catalog.jsonb_typeof(p_args -> 'actions') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if pg_catalog.jsonb_array_length(p_args -> 'actions') not between 1 and 50 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_t := private.app_mcp_w_marks_target(v_ws, v_kind, v_id, true);
  v_title := v_t ->> 'title';
  perform 1 from public.app_news_highlights h where h.workspace_id = v_ws and h.source_type = v_kind and h.source_id = v_id order by h.id for update;
  perform 1 from public.app_memos m where m.workspace_id = v_ws and m.target_type = v_kind and m.target_id = v_id order by m.id for update;
  if private.app_mcp_w_marks_version(v_ws, v_kind, v_id, v_t ->> 'text_key') <> v_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;

  for v_a, v_i in select a.v, a.ord::integer from pg_catalog.jsonb_array_elements(p_args -> 'actions') with ordinality as a(v, ord) order by a.ord loop
    v_do := case when pg_catalog.jsonb_typeof(v_a) = 'object' then v_a ->> 'do' end;
    if v_do is null or (v_a - case v_do
         when 'reply' then array['do', 'mark_id', 'comment_id', 'text'] when 'comment' then array['do', 'text'] when 'edit_reply' then array['do', 'comment_id', 'text']
         when 'restyle' then array['do', 'mark_id', 'color', 'style'] when 'highlight' then array['do', 'quote', 'prefix', 'suffix', 'color', 'style'] when 'erase' then array['do', 'mark_id']
         else array[]::text[] end) <> '{}'::jsonb
       or exists (select 1 from pg_catalog.jsonb_each(v_a) e where pg_catalog.jsonb_typeof(e.value) <> 'string')
       or (v_do = 'reply' and (v_a ? 'mark_id') = (v_a ? 'comment_id'))
       or (v_do = 'restyle' and not (v_a ?| array['color', 'style'])) or (v_do = 'highlight' and not (v_a ? 'color')) then
      raise exception using errcode = '22023', message = 'BAD_INPUT item ' || v_i;
    end if;
    v_color := v_a ->> 'color';
    v_style := v_a ->> 'style';
    if (v_color is not null and v_color not in ('yellow', 'green', 'blue', 'pink', 'orange', 'deep_green', 'deep_blue', 'deep_pink')) or (v_style is not null and v_style not in ('fill', 'underline')) then
      raise exception using errcode = '22023', message = 'BAD_INPUT item ' || v_i;
    end if;
    v_text := private.app_mcp_w_text(v_a, 'text', 4000, true);
    if v_do in ('reply', 'comment', 'edit_reply') and v_text is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT item ' || v_i;
    end if;

    -- 가리키는 줄: 같은 작업공간·같은 글의 것만(다른 글·남의 번호는 없는 것과 같다).
    if v_do in ('restyle', 'erase') or v_a ? 'mark_id' then
      v_row_id := private.app_mcp_uuid(private.app_mcp_w_text(v_a, 'mark_id', 36, false));
      select h.* into v_h from public.app_news_highlights h where h.id = v_row_id and h.workspace_id = v_ws and h.source_type = v_kind and h.source_id = v_id;
      if v_h.id is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND item ' || v_i;
      end if;
    elsif v_do = 'edit_reply' or v_a ? 'comment_id' then
      v_row_id := private.app_mcp_uuid(private.app_mcp_w_text(v_a, 'comment_id', 36, false));
      select m.* into v_m from public.app_memos m where m.id = v_row_id and m.workspace_id = v_ws and m.target_type = v_kind and m.target_id = v_id;
      if v_m.id is null then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND item ' || v_i;
      end if;
    end if;
    -- 같은 줄을 한 번에 두 번 바꾸지 않는다(되돌리기가 어느 값인지 갈리지 않게).
    if v_do in ('restyle', 'erase', 'edit_reply') then
      if v_row_id = any (v_touched) then
        raise exception using errcode = '22023', message = 'BAD_INPUT item ' || v_i;
      end if;
      v_touched := v_touched || v_row_id;
    end if;

    if v_do in ('reply', 'comment') then
      v_quote := case when v_do = 'comment' then null when v_a ? 'mark_id' then nullif(pg_catalog.btrim(pg_catalog.left(pg_catalog.btrim(v_h.quote, E' \n\t'), 1000), E' \n\t'), '') else v_m.quote end;
      insert into public.app_memos(workspace_id, target_type, target_id, target_title, body, quote, kind)
      values (v_ws, v_kind, v_id, nullif(pg_catalog.btrim(pg_catalog.left(v_title, 300)), ''), v_text, v_quote, 'ai')
      returning id into v_row_id;
      v_added := v_added || pg_catalog.jsonb_build_object('item', v_i, 'comment_id', v_row_id);
      v_undo := v_undo || pg_catalog.jsonb_build_object('do', 'comment', 'id', v_row_id, 'key', pg_catalog.md5(v_text));
    elsif v_do = 'edit_reply' then
      -- 사용자가 쓴 댓글은 고치지 않는다.
      if v_m.kind is distinct from 'ai' then
        raise exception using errcode = 'PT403', message = 'USER_COMMENT item ' || v_i;
      end if;
      update public.app_memos m set body = v_text, updated_at = pg_catalog.clock_timestamp() where m.id = v_row_id and m.workspace_id = v_ws and m.kind = 'ai';
      if not found then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      v_undo := v_undo || pg_catalog.jsonb_build_object('do', 'edit', 'id', v_row_id, 'key', pg_catalog.md5(v_text), 'was', v_m.body);
    elsif v_do = 'highlight' then
      v_quote := pg_catalog.btrim(v_a ->> 'quote', E' \n\t');
      if pg_catalog.char_length(coalesce(v_quote, '')) not between 1 and 4000 or pg_catalog.char_length(coalesce(v_a ->> 'prefix', '')) > 60 or pg_catalog.char_length(coalesce(v_a ->> 'suffix', '')) > 60 then
        raise exception using errcode = '22023', message = 'BAD_INPUT item ' || v_i;
      end if;
      insert into public.app_news_highlights(workspace_id, source_type, source_id, quote, quote_prefix, quote_suffix, source_title, source_media, source_date, mark_kind, mark_color, mark_style)
      values (v_ws, v_kind, v_id, v_quote, coalesce(v_a ->> 'prefix', ''), coalesce(v_a ->> 'suffix', ''), pg_catalog.left(coalesce(v_title, '제목 없음'), 500), v_t ->> 'media', (v_t ->> 'date')::timestamptz,
              'highlight', v_color, nullif(v_style, 'fill'))
      returning id into v_row_id;
      v_added := v_added || pg_catalog.jsonb_build_object('item', v_i, 'mark_id', v_row_id);
      v_undo := v_undo || pg_catalog.jsonb_build_object('do', 'highlight', 'id', v_row_id, 'color', v_color, 'style', nullif(v_style, 'fill'));
    elsif v_do = 'restyle' then
      -- 옛 '밑줄 저장' 줄에는 색·모양 칸이 없다(표 검사).
      if v_h.mark_kind is distinct from 'highlight' then
        raise exception using errcode = '22023', message = 'OLD_MARK item ' || v_i;
      end if;
      v_color := coalesce(v_color, v_h.mark_color);
      v_style := case when v_style is null then v_h.mark_style else nullif(v_style, 'fill') end;
      update public.app_news_highlights h set mark_color = v_color, mark_style = v_style, updated_at = pg_catalog.clock_timestamp() where h.id = v_row_id and h.workspace_id = v_ws;
      if not found then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      v_undo := v_undo || pg_catalog.jsonb_build_object('do', 'restyle', 'id', v_row_id, 'color', v_color, 'style', v_style, 'was_color', v_h.mark_color, 'was_style', v_h.mark_style);
    else
      -- 지우기: 앱과 같이 줄을 지운다(형광펜에는 휴지통이 없다 — 되돌리기 자료에 30일 둔다). 댓글이 붙어 있으면 하지 않는다.
      if v_h.memo is not null or exists (select 1 from private.app_mcp_w_marks_links(v_ws, v_kind, v_id) l where l.mark_id = v_row_id) then
        raise exception using errcode = '22023', message = 'HAS_COMMENTS item ' || v_i;
      end if;
      delete from public.app_news_highlights h where h.id = v_row_id and h.workspace_id = v_ws;
      if not found then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
      v_undo := v_undo || pg_catalog.jsonb_build_object('do', 'erase', 'id', v_row_id, 'row', pg_catalog.to_jsonb(v_h));
    end if;
  end loop;

  perform private.app_mcp_write_note(v_ws, 'web2_marks_edit', 'marks', v_id, null, 'edit', pg_catalog.jsonb_build_object('kind', v_kind, 'done', v_undo), null, null, null);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'action', 'edit', 'done', pg_catalog.jsonb_array_length(v_undo), 'added', v_added,
    'version', private.app_mcp_w_marks_version(v_ws, v_kind, v_id, v_t ->> 'text_key')));
end
$$;
revoke all on function private.app_mcp_w_marks_edit(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_edit(jsonb) to authenticated;

delete from supabase_migrations.schema_migrations where version = '20270213000000' and name = 'mcp_marks_study';

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_target(uuid,text,uuid,boolean)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '90dd1745beddf8e425557dafeae8759a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '191d49fa59c8e8b969a3597dfff8e515') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '40b5b487da1f0e44af3f383478917df0') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)']) h) and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 3)) then
    raise exception 'MCP_MARKS_STUDY_ROLLBACK_CHECK_FAILED; stop';
  end if;
end
$$;
commit;
