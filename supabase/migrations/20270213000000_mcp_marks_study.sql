begin;
-- AI 연결로 공부 글(생활 › 공부)의 형광펜·댓글 읽기와 정리(요청 5575번, 설계 docs/design/mcp-claude-write.md 21-1절).
-- 무엇: 있는 도구 둘(web2_marks_get·web2_marks_edit)의 대상 종류에 'study'를 더한다. 함수 셋을 같은 서명·INVOKER·실행권으로 다시 만든다(앞 판은 20270211000000).
--   private.app_mcp_w_marks_target: study 갈래 — 전체 기능(full_app) 작업공간 + 내 작업공간에 그 번호의 표시나 댓글이 있을 때만.
--   private.app_mcp_w_marks_get: study에서 번호를 주지 않으면 표시가 있는 공부 글 목록(번호·제목 사본·개수·마지막 시각).
--   private.app_mcp_w_marks_edit: 글 원문을 모르는 종류의 새로 칠하기와 모양 바꾸기를 거절(NO_TEXT).
-- 지키는 것: 문지기·쓰기 스위치·1분 10번·판 확인·모두 아니면 전무·사용자 댓글 그대로·댓글 붙은 형광펜 안 지움·되돌리기. 노트의 동작은 그대로다.
-- 안 하는 것: 새 함수·도구·표·칸·정책·RLS·권한·DEFINER. 공부 진도 표는 읽지 않는다(그 표는 위임 열쇠를 막아 둔다).
-- 차례: 20270210000000·20270211000000 뒤. 짝: docs/20270213000000_mcp_marks_study.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270213000000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20270210000000' and name = 'study_marks') or (version = '20270211000000' and name = 'mcp_marks')) = 2)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_target(uuid,text,uuid,boolean)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '90dd1745beddf8e425557dafeae8759a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '191d49fa59c8e8b969a3597dfff8e515') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '40b5b487da1f0e44af3f383478917df0') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)']) h) and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 3)
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_news_highlights') and c.conname = 'app_news_highlights_type_check' and c.convalidated and pg_get_constraintdef(c.oid) like '%''study''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_memos') and c.conname = 'app_memos_target_type_check' and c.convalidated and pg_get_constraintdef(c.oid) like '%''study''%') = 1))
     and (to_regprocedure('private.app_workspace_has_feature(uuid,text)') is not null)
     and (((select count(*) from pg_class c where c.oid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and c.relrowsecurity) = 2 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) = 4 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) = 1 and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and polroles <> array['authenticated'::regrole]::oid[]) and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'insert') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'update') and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'body', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'target_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'workspace_id', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'insert') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_color', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'source_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'workspace_id', 'update') and not has_any_column_privilege('anon', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('anon', to_regclass('public.app_news_highlights'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_news_highlights'), 'select,insert,update,references')))) then
    raise exception 'MCP_MARKS_STUDY_PREREQUISITE_CHANGED; stop';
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
  v_title text;
  v_found boolean;
begin
  if p_kind = 'study' then
    -- 공부 글(생활 › 공부): 글은 앱 코드에 있고 서버에는 번호만 온다. 전체 기능 작업공간에서, 내 작업공간에 그 번호의 표시나 댓글이 있을 때만 있는 글로 본다.
    -- 제목은 그 줄에 남은 사본, 글 원문(source)은 없음 — 새로 칠하기와 모양 바꾸기는 _edit가 거절한다. 줄 잠그기는 _edit가 표시·댓글 줄로 한다.
    if not private.app_workspace_has_feature(p_ws, 'full_app') then
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    select true, x.title into v_found, v_title from (
      select h.source_title as title, h.created_at as at, h.id from public.app_news_highlights h where h.workspace_id = p_ws and h.source_type = 'study' and h.source_id = p_id
      union all
      select m.target_title, m.created_at, m.id from public.app_memos m where m.workspace_id = p_ws and m.target_type = 'study' and m.target_id = p_id) x
     order by (x.title is null), x.at desc, x.id limit 1;
    if v_found is not true then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    return pg_catalog.jsonb_build_object('title', v_title, 'media', '공부', 'date', null, 'text_key', 'study', 'source', null);
  end if;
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
  v_id := case when v_kind = 'study' and not (p_args ? 'id') then null else private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false)) end;
  if (p_args ? 'page' and (pg_catalog.jsonb_typeof(p_args -> 'page') <> 'number' or (p_args ->> 'page') !~ '^[1-9][0-9]{0,2}$'))
     or (p_args ? 'source' and pg_catalog.jsonb_typeof(p_args -> 'source') <> 'boolean') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_page := coalesce((p_args ->> 'page')::integer, 1);
  if v_id is null then
    -- 표시나 댓글이 있는 공부 글 목록(번호를 주지 않은 study만): 마지막으로 손댄 것이 먼저, 한 쪽 100개.
    if p_args ? 'source' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if not private.app_workspace_has_feature(v_ws, 'full_app') then
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    with x as materialized (
      select h.source_id as id, h.source_title as title, 1 as mark, 0 as memo, h.created_at as at, greatest(h.created_at, h.updated_at) as last_at
        from public.app_news_highlights h where h.workspace_id = v_ws and h.source_type = 'study'
      union all
      select m.target_id, m.target_title, 0, 1, m.created_at, greatest(m.created_at, m.updated_at)
        from public.app_memos m where m.workspace_id = v_ws and m.target_type = 'study'),
    g as (
      select x.id, (pg_catalog.array_agg(x.title order by x.at desc, x.title) filter (where x.title is not null))[1] as title,
             pg_catalog.sum(x.mark) as marks, pg_catalog.sum(x.memo) as comments, pg_catalog.max(x.last_at) as last_at
        from x group by x.id),
    n as (select g.*, pg_catalog.row_number() over (order by g.last_at desc, g.id) as n from g)
    select pg_catalog.count(*), coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
             'type', 'study', 'id', n.id, 'title', n.title, 'marks', n.marks, 'comments', n.comments, 'last_at', n.last_at)) order by n.n)
             filter (where n.n > (v_page - 1) * 100 and n.n <= v_page * 100), '[]'::jsonb)
      into v_marks, v_rows from n;
    perform private.app_mcp_write_note(v_ws, 'web2_marks_get', 'marks', null, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'type', 'marks_list', 'kind', v_kind, 'total', v_marks, 'page', v_page, 'pages', greatest(1, (v_marks + 99) / 100))) || v_rows);
  end if;
  v_t := private.app_mcp_w_marks_target(v_ws, v_kind, v_id, false);
  select pg_catalog.count(*) into v_marks from public.app_news_highlights h where h.workspace_id = v_ws and h.source_type = v_kind and h.source_id = v_id;
  select pg_catalog.count(*) into v_memos from public.app_memos m where m.workspace_id = v_ws and m.target_type = v_kind and m.target_id = v_id;
  v_head := pg_catalog.jsonb_build_object('type', 'marks', 'kind', v_kind, 'id', v_id, 'title', v_t -> 'title',
    'version', private.app_mcp_w_marks_version(v_ws, v_kind, v_id, v_t ->> 'text_key'), 'marks', v_marks, 'comments', v_memos);
  perform private.app_mcp_write_note(v_ws, 'web2_marks_get', 'marks', v_id, null, 'read', null, null, null, null);

  if p_args -> 'source' = 'true'::jsonb and v_t -> 'source' = 'null'::jsonb then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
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
    -- 글 원문을 서버가 모르는 종류(공부 글)는 자리나 겹침을 확인할 수 없어 새로 칠하기와 모양 바꾸기를 하지 않는다.
    if v_t -> 'source' = 'null'::jsonb and (v_do = 'highlight' or v_a ? 'style') then
      raise exception using errcode = '22023', message = 'NO_TEXT item ' || v_i;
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

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_target(uuid,text,uuid,boolean)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '49e1efb43860c59b388b7ea3fc9837da') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1de9a49d12b4cadfa53829433f5c88f6') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '883c930968219b967178202fdbde51ba') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)']) h) and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 3)
     and ((select count(*) from pg_proc p where (p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and p.prosrc like '%private.app_mcp_write_gate(''web2_marks_get'')%') or (p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and p.prosrc like '%private.app_mcp_write_gate(''web2_marks_edit'')%')) = 2)
     and (((select count(*) from pg_class c where c.oid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and c.relrowsecurity) = 2 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) = 4 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) = 1 and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and polroles <> array['authenticated'::regrole]::oid[]) and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'insert') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'update') and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'body', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'target_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'workspace_id', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'insert') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_color', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'source_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'workspace_id', 'update') and not has_any_column_privilege('anon', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('anon', to_regclass('public.app_news_highlights'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_news_highlights'), 'select,insert,update,references')))) then
    raise exception 'MCP_MARKS_STUDY_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270213000000', 'mcp_marks_study', array['MCP marks for study texts: the two existing tools accept the kind study for full_app workspaces. Lists study texts that have marks or comments, reads one, replies, edits AI comments, recolors and erases; new highlights and style changes are refused because the server has no text. Three invoker functions recreated with the same signatures and grants. No table, column, policy, RLS, grant, definer function or gate change.']);
commit;
