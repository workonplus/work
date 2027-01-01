begin;
-- AI 연결로 노트의 형광펜·밑줄·댓글 읽기와 댓글 달기·형광펜 정리(요청 5575번, 설계 docs/design/mcp-claude-write.md 21절).
-- 무엇: 쓰기 묶음에 도구 이름 둘(web2_marks_get 읽기, web2_marks_edit 한 번에 50가지까지)과 호출 기록 종류 하나(marks)를 더한다. 있는 입구 public.app_mcp_write로 불린다.
--   새 함수 일곱(모두 INVOKER): private.app_mcp_w_marks_target(대상 한 곳 — 종류를 더할 때 고칠 곳)·_version(글과 표시 전체의 판)·_links(댓글이 어느 형광펜 것인가)·_flat·_get·_edit·_undo.
--   되돌리기 public.app_mcp_write_undo_ext(화면 전용)에 갈래 하나.
-- 누가 썼나: 새 칸 없이 댓글 표의 있는 칸(app_memos.kind)에 'ai'를 적는다. 넣을 때만 쓸 수 있고 고치기 권한이 없는 칸이라 사용자 댓글이 AI 것으로 바뀌지 않는다.
-- 지키는 것: 위임 열쇠·주인·연결 켜짐·쓰기 스위치·기능 mcp_write(문지기 그대로), 1분 10번, 잠근 폴더, 읽은 판이 다르면 CHANGED, 하나라도 어긋나면 모두 취소,
--   사용자 댓글은 고치지도 지우지도 않음, 댓글이 붙은 형광펜은 지우지 않음, 표의 RLS·칸 권한·모양 검사 그대로, 봇·사진 연결은 못 씀.
-- 안 하는 것: SECURITY DEFINER, 표·칸·정책·RLS·표 권한 변경, anon·PUBLIC 권한, 문지기 변경, rtw_* 없음.
-- 차례: 20270201001000·20270206000000 뒤. DB만 먼저 들어가도 지금 앱·연결은 그대로 돈다(도구 목록은 Edge mcp-read가 정한다).
-- 짝: docs/20270211000000_mcp_marks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270211000000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20270201001000' and name = 'mcp_outfit_add') or (version = '20270206000000' and name = 'news_highlights_underline')) = 2)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '8142dde00d3d941e0ceef46074383467') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'c762bd818790ea56fb9717423cefb4e1') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'ef3a1259767adca983d955642bdc6841') = 1))
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 128 and pg_get_constraintdef(c.oid) not like '%''web2_marks_edit''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 44 and pg_get_constraintdef(c.oid) not like '%''marks''%') = 1))
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_mcp_note_locks()', 'private.app_mcp_w_note_blocked(jsonb,boolean,jsonb)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_mcp_w_text(jsonb,text,integer,boolean)', 'private.app_mcp_uuid(text)', 'public.app_tie_move(text,uuid,uuid)']) h where to_regprocedure(h) is not null) = 8)
     and (not exists (select 1 from unnest(array['private.app_mcp_w_marks_flat(text)', 'private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_version(uuid,text,uuid,text)', 'private.app_mcp_w_marks_links(uuid,text,uuid)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)', 'private.app_mcp_w_marks_undo(uuid,jsonb)']) h where to_regprocedure(h) is not null))
     and (((select count(*) from pg_class c where c.oid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and c.relrowsecurity) = 2 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) = 4 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) = 1 and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and polroles <> array['authenticated'::regrole]::oid[]) and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'insert') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'update') and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'body', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'target_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'workspace_id', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'insert') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_color', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'source_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'workspace_id', 'update') and not has_any_column_privilege('anon', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('anon', to_regclass('public.app_news_highlights'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_news_highlights'), 'select,insert,update,references')))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_marks%') = 1)) then
    raise exception 'MCP_MARKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 호출 기록이 받는 도구 이름 둘(64 → 66)과 종류 하나(marks)를 더한다(앞 목록은 그대로).
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'web2_meal_add', 'web2_plant_record_add', 'web2_report_add', 'web2_photo_upload', 'web2_meals_get', 'web2_meal_edit', 'web2_meal_trash', 'web2_outfit_add', 'web2_marks_get', 'web2_marks_edit', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger',
    'call', 'family_line', 'tg_send', 'tg_contact', 'alert', 'commitment',
    'document', 'reading', 'habit', 'plant', 'plant_record', 'meal', 'outfit', 'marks', 'report',
    'google', 'cloth'));

-- 자리 견주기용 글자: 빈칸을 모두 뺀다(앱 text-highlights-model.mjs strip과 같은 뜻).
create function private.app_mcp_w_marks_flat(p_text text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select pg_catalog.regexp_replace(coalesce(p_text, ''), '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')
$$;
revoke all on function private.app_mcp_w_marks_flat(text) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_flat(text) to authenticated;

-- 형광펜·댓글이 달린 글 하나. 종류를 더할 때는 여기에 갈래 하나(내 작업공간 것인지·휴지통·잠금 확인과 제목·출처·글 열쇠)만 더한다.
-- p_lock이면 그 글 줄을 잠가 같은 글의 고치기를 한 줄로 세운다.
create function private.app_mcp_w_marks_target(p_ws uuid, p_kind text, p_id uuid, p_lock boolean)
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

-- 판: 글·형광펜·댓글 전체의 지문. 읽은 뒤 글이 바뀌거나 형광펜·댓글이 하나라도 생기고 바뀌고 없어지면 달라진다.
create function private.app_mcp_w_marks_version(p_ws uuid, p_kind text, p_id uuid, p_text_key text)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.md5(p_text_key || '|' || coalesce((
      select pg_catalog.string_agg(h.id::text || ':' || extract(epoch from h.updated_at)::text || ':' || coalesce(h.mark_color, '') || ':' || coalesce(h.mark_style, ''), ',' order by h.id)
        from public.app_news_highlights h where h.workspace_id = p_ws and h.source_type = p_kind and h.source_id = p_id), '')
    || '|' || coalesce((
      select pg_catalog.string_agg(m.id::text || ':' || extract(epoch from m.updated_at)::text || ':' || pg_catalog.md5(m.body), ',' order by m.id)
        from public.app_memos m where m.workspace_id = p_ws and m.target_type = p_kind and m.target_id = p_id), ''))
$$;
revoke all on function private.app_mcp_w_marks_version(uuid, text, uuid, text) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_version(uuid, text, uuid, text) to authenticated;

-- 댓글이 붙은 형광펜: 앱과 같은 규칙(text-highlights-model.mjs memosOfRow) — 댓글의 고른 글이 칠한 글 안에 들고, 더 짧게 덮는 다른 형광 줄이 없다.
create function private.app_mcp_w_marks_links(p_ws uuid, p_kind text, p_id uuid)
returns table(memo_id uuid, mark_id uuid, mark_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with h as materialized (
    select x.id, x.created_at, x.mark_kind, private.app_mcp_w_marks_flat(x.quote) as q
      from public.app_news_highlights x where x.workspace_id = p_ws and x.source_type = p_kind and x.source_id = p_id),
  m as materialized (
    select y.id, private.app_mcp_w_marks_flat(y.quote) as q
      from public.app_memos y where y.workspace_id = p_ws and y.target_type = p_kind and y.target_id = p_id and y.quote is not null)
  select m.id, h.id, h.created_at from m join h on m.q <> '' and pg_catalog.strpos(h.q, m.q) > 0
   where not exists (select 1 from h r where r.id <> h.id and r.mark_kind = 'highlight' and pg_catalog.char_length(r.q) < pg_catalog.char_length(h.q) and pg_catalog.strpos(r.q, m.q) > 0)
$$;
revoke all on function private.app_mcp_w_marks_links(uuid, text, uuid) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_links(uuid, text, uuid) to authenticated;

-- 읽기: 첫 줄은 그 글(제목·판·개수·쪽), 다음은 형광펜과 그에 붙은 댓글, 글 전체 댓글을 시각 차례로. 쪽은 글자 수로 나눈다(한 쪽 약 24,000자, 줄은 자르지 않음).
-- source(참)은 입구가 새로 칠할 자리를 셈할 때만 쓴다: 글 원문과 형광펜 자리 실마리를 첫 줄의 source에 싣고, 입구는 그 칸을 AI에게 주지 않는다.
create function private.app_mcp_w_marks_get(p_args jsonb)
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

-- 쓰기: 한 글의 일 1~50가지를 차례로. 하나라도 어긋나면 오류로 끝나 모두 취소된다(오류 글 끝 'item n' = 몇 번째 일인지).
--   reply 형광펜(mark_id)이나 댓글(comment_id)에 이어 댓글 · comment 글 전체 댓글 · edit_reply AI가 단 댓글 고치기 · restyle 색·모양 · highlight 새로 칠하기 · erase 형광펜 지우기.
-- 이어 다는 댓글은 앱과 같이 고른 글 사본(quote)으로 같은 자리에 붙는다. AI 것만 kind 'ai'. 새로 칠할 자리(quote·prefix·suffix)는 입구가 글에서 찾아 준다.
create function private.app_mcp_w_marks_edit(p_args jsonb)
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

-- 되돌리기(화면 전용 app_mcp_write_undo_ext가 부른다): 한 번에 한 일을 뒤에서부터 거꾸로. 그 뒤 그 줄이 바뀌었으면 CHANGED로 모두 취소.
-- 지운 형광펜은 앱의 [되돌리기]와 같이 새 줄로 다시 칠하고 이어 둔 연결을 옮긴다.
create function private.app_mcp_w_marks_undo(p_ws uuid, p_vals jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_d jsonb;
  v_id uuid;
  v_new uuid;
  v_n integer;
begin
  for v_d in select d.v from pg_catalog.jsonb_array_elements(p_vals -> 'done') with ordinality as d(v, ord) order by d.ord desc loop
    v_id := (v_d ->> 'id')::uuid;
    if v_d ->> 'do' = 'comment' then
      delete from public.app_memos m where m.id = v_id and m.workspace_id = p_ws and m.kind = 'ai' and pg_catalog.md5(m.body) = v_d ->> 'key';
    elsif v_d ->> 'do' = 'edit' then
      update public.app_memos m set body = v_d ->> 'was', updated_at = pg_catalog.clock_timestamp()
       where m.id = v_id and m.workspace_id = p_ws and m.kind = 'ai' and pg_catalog.md5(m.body) = v_d ->> 'key';
    elsif v_d ->> 'do' = 'highlight' then
      -- 칠한 뒤에 사람이 그 자리에 댓글을 달았거나 다른 기록과 이었으면 지우지 않는다(CHANGED). 칠하기 전부터 있던 댓글과 같은 한 번에 단 댓글은 막지 않는다.
      delete from public.app_news_highlights h where h.id = v_id and h.workspace_id = p_ws and h.mark_color = v_d ->> 'color' and h.mark_style is not distinct from v_d ->> 'style'
         and h.memo is null
         and not exists (select 1 from private.app_mcp_w_marks_links(p_ws, h.source_type, h.source_id) l join public.app_memos m on m.id = l.memo_id
                          where l.mark_id = h.id and m.created_at > h.created_at)
         and not exists (select 1 from public.app_record_ties t where t.workspace_id = p_ws
                          and ((t.a_type = 'highlight' and t.a_ref = h.id::text) or (t.b_type = 'highlight' and t.b_ref = h.id::text)));
    elsif v_d ->> 'do' = 'restyle' then
      update public.app_news_highlights h set mark_color = v_d ->> 'was_color', mark_style = v_d ->> 'was_style', updated_at = pg_catalog.clock_timestamp()
       where h.id = v_id and h.workspace_id = p_ws and h.mark_color = v_d ->> 'color' and h.mark_style is not distinct from v_d ->> 'style';
    else
      insert into public.app_news_highlights(workspace_id, source_type, source_id, source_part, quote, quote_prefix, quote_suffix, source_title, source_media, source_date, source_url, mark_kind, mark_color, mark_style)
      select p_ws, r.source_type, r.source_id, r.source_part, r.quote, r.quote_prefix, r.quote_suffix, r.source_title, r.source_media, r.source_date, r.source_url, r.mark_kind, r.mark_color, r.mark_style
        from pg_catalog.jsonb_populate_record(null::public.app_news_highlights, v_d -> 'row') r
      returning id into v_new;
    end if;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    if v_d ->> 'do' = 'erase' and exists (select 1 from public.app_record_ties t where t.workspace_id = p_ws
         and ((t.a_type = 'highlight' and t.a_ref = v_id::text) or (t.b_type = 'highlight' and t.b_ref = v_id::text))) then
      perform public.app_tie_move('highlight', v_id, v_new);
    end if;
  end loop;
  return 1;
end
$$;
revoke all on function private.app_mcp_w_marks_undo(uuid, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_marks_undo(uuid, jsonb) to authenticated;

-- 도구 이름·갈래·되돌리기: 앞 판(20270201001000) 원문에 형광펜·댓글 갈래만 더한다.
create or replace function private.app_mcp_write_ext_tools()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set',
               'web2_tg_recipients_find', 'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve',
               'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare', 'web2_tg_send_confirm',
               'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file',
               'web2_meal_add', 'web2_plant_record_add', 'web2_photo_upload',
               'web2_meals_get', 'web2_meal_edit', 'web2_meal_trash', 'web2_outfit_add', 'web2_marks_get', 'web2_marks_edit',
               'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
               'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find',
               'tgb_library_file', 'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open',
               'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
               'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close',
               'tgb_library_file_add', 'tgb_reading_add', 'tgb_habit_set', 'tgb_plant_add',
               'tgb_plant_record_add', 'tgb_report_add']::text[]
$$;
revoke all on function private.app_mcp_write_ext_tools() from public, anon, service_role;
grant execute on function private.app_mcp_write_ext_tools() to authenticated;

create or replace function private.app_mcp_write_ext(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_tool = 'web2_ledger_add' then
    return private.app_mcp_w_ledger_add(p_args);
  elsif p_tool = 'web2_ledger_supersede' then
    return private.app_mcp_w_ledger_supersede(p_args);
  elsif p_tool = 'web2_call_edit' then
    return private.app_mcp_w_call_edit(p_args);
  elsif p_tool = 'web2_family_line_set' then
    return private.app_mcp_w_family_line_set(p_args);
  elsif p_tool = 'web2_tg_recipients_find' then
    return private.app_mcp_w_tg_find(p_args);
  elsif p_tool = 'web2_tg_send' then
    return private.app_mcp_w_tg_send(p_args);
  elsif p_tool = 'web2_tg_sends_list' then
    return private.app_mcp_w_tg_sends_list(p_args);
  elsif p_tool = 'web2_tg_contacts_resolve' then
    return private.app_mcp_w_tg_contacts_resolve(p_args);
  elsif p_tool = 'web2_tg_contact_save' then
    return private.app_mcp_w_tg_contact_save(p_args);
  elsif p_tool = 'web2_tg_contact_trash' then
    return private.app_mcp_w_tg_contact_trash(p_args);
  elsif p_tool = 'web2_tg_send_prepare' then
    return private.app_mcp_w_tg_send_prepare(p_args);
  elsif p_tool = 'web2_tg_send_confirm' then
    return private.app_mcp_w_tg_send_confirm(p_args);
  elsif p_tool = 'web2_tg_send_cancel' then
    return private.app_mcp_w_tg_send_cancel(p_args);
  elsif p_tool = 'web2_clothes_find' then
    return private.app_mcp_w_clothes_find(p_args);
  elsif p_tool = 'web2_cloth_care_set' then
    return private.app_mcp_w_cloth_care_set(p_args);
  elsif p_tool in ('web2_library_add_file', 'web2_library_add_drive_file') then
    return private.app_mcp_w_library_add(p_tool, p_args);
  elsif p_tool = 'web2_meal_add' then
    return private.app_mcp_w_meal_add(p_args);
  elsif p_tool = 'web2_plant_record_add' then
    return private.app_mcp_w_life_add(p_tool, p_args);
  elsif p_tool = 'web2_meals_get' then
    return private.app_mcp_w_meals_get(p_args);
  elsif p_tool = 'web2_meal_edit' then
    return private.app_mcp_w_meal_edit(p_args);
  elsif p_tool = 'web2_meal_trash' then
    return private.app_mcp_w_meal_trash(p_args);
  elsif p_tool = 'web2_outfit_add' then
    return private.app_mcp_w_outfit_add(p_args);
  elsif p_tool = 'web2_photo_upload' then
    return private.app_mcp_w_photo_upload(p_args);
  elsif p_tool = 'web2_marks_get' then
    return private.app_mcp_w_marks_get(p_args);
  elsif p_tool = 'web2_marks_edit' then
    return private.app_mcp_w_marks_edit(p_args);
  elsif p_tool = 'tgb_names_find' then
    return private.app_mcp_w_tgb_names_find(p_args);
  elsif p_tool = 'tgb_recent_targets' then
    return private.app_mcp_w_tgb_recent_targets(p_args);
  elsif p_tool = 'tgb_alerts_get' then
    return private.app_mcp_w_tgb_alerts_get(p_args);
  elsif p_tool = 'tgb_alerts_due' then
    return private.app_mcp_w_tgb_alerts_due(p_args);
  elsif p_tool = 'tgb_waiting_list' then
    return private.app_mcp_w_tgb_waiting_list(p_args);
  elsif p_tool = 'tgb_meeting_brief' then
    return private.app_mcp_w_tgb_meeting_brief(p_args);
  elsif p_tool = 'tgb_library_list' then
    return private.app_mcp_w_tgb_library_list(p_args);
  elsif p_tool = 'tgb_library_find' then
    return private.app_mcp_w_tgb_library_find(p_args);
  elsif p_tool = 'tgb_library_file' then
    return private.app_mcp_w_tgb_library_file(p_args);
  elsif p_tool = 'tgb_note_folders' then
    return private.app_mcp_w_tgb_note_folders(p_args);
  elsif p_tool = 'tgb_notes_list' then
    return private.app_mcp_w_tgb_notes_list(p_args);
  elsif p_tool = 'tgb_note_open' then
    return private.app_mcp_w_tgb_note_open(p_args);
  elsif p_tool = 'tgb_habits_week' then
    return private.app_mcp_w_tgb_habits_week(p_args);
  elsif p_tool = 'tgb_plants_list' then
    return private.app_mcp_w_tgb_plants_list(p_args);
  elsif p_tool = 'tgb_undo' then
    return private.app_mcp_w_tgb_undo(p_args);
  elsif p_tool = 'tgb_google_gate' then
    return private.app_mcp_w_tgb_google_gate(p_args);
  elsif p_tool = 'tgb_alerts_set' then
    return private.app_mcp_w_tgb_alerts_set(p_args);
  elsif p_tool = 'tgb_alert_time_set' then
    return private.app_mcp_w_tgb_alert_time_set(p_args);
  elsif p_tool = 'tgb_alert_mark' then
    return private.app_mcp_w_tgb_alert_mark(p_args);
  elsif p_tool = 'tgb_commitment_close' then
    return private.app_mcp_w_tgb_commitment_close(p_args);
  elsif p_tool = 'tgb_library_file_add' then
    return private.app_mcp_w_tgb_library_file_add(p_args);
  elsif p_tool = 'tgb_reading_add' then
    return private.app_mcp_w_tgb_reading_add(p_args);
  elsif p_tool = 'tgb_habit_set' then
    return private.app_mcp_w_tgb_habit_set(p_args);
  elsif p_tool = 'tgb_plant_add' then
    return private.app_mcp_w_tgb_plant_add(p_args);
  elsif p_tool = 'tgb_plant_record_add' then
    return private.app_mcp_w_tgb_plant_record_add(p_args);
  elsif p_tool = 'tgb_report_add' then
    return private.app_mcp_w_tgb_report_add(p_args);
  end if;
  raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
end
$$;
revoke all on function private.app_mcp_write_ext(text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_write_ext(text, jsonb) to authenticated;

create or replace function public.app_mcp_write_undo_ext(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_vals jsonb;
  v_n integer := 0;
  v_patch jsonb;
  v_gone text[];
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  select l.* into v_log from public.app_mcp_write_log l
   where l.id = p_log_id and l.action <> 'read' and l.undone_at is null
   for update;
  if v_log.id is null or not private.app_is_workspace_owner(v_log.workspace_id) or v_log.kind not in ('ledger', 'call', 'family_line', 'cloth', 'document', 'habit', 'plant_record', 'meal', 'outfit', 'marks')
     or (v_log.kind in ('habit', 'plant_record', 'outfit') and (v_log.action <> 'attach' or v_log.files is null)) then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  select b.vals into v_vals from public.app_mcp_write_before b where b.log_id = v_log.id;
  if (v_log.action in ('edit', 'supersede') or v_log.kind in ('habit', 'plant_record')) and v_vals is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;

  if v_log.kind = 'ledger' and v_log.action = 'create' then
    update public.app_ledger_records r set validity = 'retired'
     where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version and r.validity <> 'superseded';
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'ledger' and v_log.action = 'supersede' then
    update public.app_ledger_records r set validity = v_vals ->> 'validity', superseded_by = null, supersede_reason = null
     where r.id = (v_vals ->> 'old_id')::uuid and r.workspace_id = v_log.workspace_id and r.superseded_by = v_log.target_id
       and r.updated_at = (v_vals ->> 'old_after')::timestamptz;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      update public.app_ledger_records r set validity = 'retired'
       where r.id = v_log.target_id and r.workspace_id = v_log.workspace_id and r.updated_at = v_log.after_version and r.validity <> 'superseded';
      get diagnostics v_n = row_count;
    end if;
  elsif v_log.kind = 'call' then
    if (select e.updated_at from public.app_call_edits e where e.call_id = v_log.target_id and e.workspace_id = v_log.workspace_id)
         is not distinct from v_log.after_version then
      select coalesce(pg_catalog.jsonb_object_agg(k, v_vals -> 'vals' -> k) filter (where (v_vals -> 'vals') ? k), '{}'::jsonb)
               || pg_catalog.jsonb_build_object('reset', coalesce(pg_catalog.jsonb_agg(k) filter (where not ((v_vals -> 'vals') ? k)), '[]'::jsonb))
        into v_patch
        from pg_catalog.unnest(array['title', 'counterpart', 'points']) k;
      perform public.app_call_edit(v_log.target_id, coalesce(v_patch, '{}'::jsonb));
      v_n := 1;
    end if;
  elsif v_log.kind = 'family_line' then
    update public.app_family_notes f
       set status = v_vals ->> 'status', decided_at = (v_vals ->> 'decided_at')::timestamptz, updated_at = pg_catalog.clock_timestamp()
     where f.id = v_log.target_id and f.workspace_id = v_log.workspace_id and f.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'meal' and v_log.action = 'edit' then
    -- AI 연결이 고친 식사: 내용과 '추정' 표시만 고치기 전 값으로(사진·날짜는 고치기가 손대지 않는다). 그 뒤 또 바뀌었으면 CHANGED.
    update public.app_repeat_entries e set data = v_vals -> 'data', estimated = (v_vals ->> 'estimated')::boolean
     where e.id = v_log.target_id and e.workspace_id = v_log.workspace_id and e.kind = 'meal' and e.deleted_at is null and e.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'meal' and v_log.action = 'trash' then
    -- 휴지통으로 보낸 식사: 앱의 [되돌리기]와 같이 deleted_at만 비운다.
    update public.app_repeat_entries e set deleted_at = null
     where e.id = v_log.target_id and e.workspace_id = v_log.workspace_id and e.kind = 'meal' and e.deleted_at is not null and e.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'marks' then
    -- AI 연결이 한 번에 한 형광펜·댓글 일 전부를 거꾸로(하나라도 그 뒤 바뀌었으면 CHANGED로 모두 취소).
    v_n := private.app_mcp_w_marks_undo(v_log.workspace_id, v_vals);
  elsif v_log.kind = 'cloth' then
    -- 이 쓰기가 바꾼 칸만 전 값으로(전에 비어 있던 칸은 다시 비움). 그사이 옷을 고쳤으면 판이 달라 CHANGED.
    update public.app_notes n
       set props = nullif((coalesce(n.props, '{}'::jsonb) - coalesce((select pg_catalog.array_agg(k) from pg_catalog.jsonb_object_keys(v_vals -> 'props') k), '{}'::text[]))
                          || pg_catalog.jsonb_strip_nulls(v_vals -> 'props'), '{}'::jsonb),
           updated_at = pg_catalog.clock_timestamp()
     where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'note' and n.deleted_at is null
       and n.updated_at = v_log.after_version;
    get diagnostics v_n = row_count;
  elsif v_log.kind = 'document' and v_log.action in ('create', 'attach') then
    -- 올린 자료를 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채운다 — 되살릴 수 있고 드라이브 파일은 그대로).
    -- 판은 견주지 않는다: 올린 직후 AI 정리가 제목·분류를 채워 판이 늘 바뀌고, 휴지통은 바뀐 내용을 잃지 않는다.
    if not exists (select 1 from public.app_documents d where d.id = v_log.target_id and d.workspace_id = v_log.workspace_id and d.deleted_at is null) then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    delete from public.app_documents d where d.id = v_log.target_id and d.workspace_id = v_log.workspace_id and d.deleted_at is null;
    if not exists (select 1 from public.app_documents d where d.id = v_log.target_id and d.deleted_at is null) then
      v_n := 1;
    end if;
  elsif v_log.kind = 'outfit' and v_log.action = 'attach' then
    -- 올린 입은 옷 사진: 기록(노트)을 앱의 [삭제]와 같이 휴지통으로(삭제 가로채기 트리거가 deleted_at만 채운다). 입은 날은 그 기록에만 적혀 있어 함께 빠진다.
    -- 그 뒤 사람이 옷을 고르거나 날짜·사진을 바꿨으면 CHANGED — 앱의 [삭제]가 옷에 적힌 입은 날까지 함께 정리한다. 판은 견주지 않는다(사진 글자 읽기처럼 내용이 그대로인 저장에도 바뀐다).
    if private.app_mcp_w_life_row(v_log.workspace_id, 'outfit', v_log.target_id) is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    delete from public.app_notes n
     where n.id = v_log.target_id and n.workspace_id = v_log.workspace_id and n.kind = 'note' and pg_catalog.btrim(n.raw_text) = ''
       and n.metadata #> '{wardrobe,worn}' = pg_catalog.jsonb_build_array(v_log.target_day)
       and coalesce(n.metadata #> '{wardrobe,outfit}', '[]'::jsonb) = '[]'::jsonb
       and (select coalesce(pg_catalog.jsonb_agg(a.v -> 'drive_file_id' order by a.ord), '[]'::jsonb) from pg_catalog.jsonb_array_elements(n.attachments) with ordinality as a(v, ord))
           = (select pg_catalog.jsonb_agg(f.v -> 'drive_file_id' order by f.ord) from pg_catalog.jsonb_array_elements(v_log.files) with ordinality as f(v, ord));
    if private.app_mcp_w_life_row(v_log.workspace_id, 'outfit', v_log.target_id) is null then
      v_n := 1;
    end if;
  elsif v_log.kind in ('habit', 'plant_record') and v_log.action = 'attach' then
    -- AI 연결로 올린 식사·식물 기록: 새로 넣은 줄은 휴지통 칸으로, 그날 기록에 더한 것은 더하기 전 값으로. 그 뒤 고쳤으면 판이 달라 CHANGED.
    if v_log.kind = 'habit' then
      update public.app_repeat_entries e set deleted_at = pg_catalog.now()
       where e.id = v_log.target_id and e.workspace_id = v_log.workspace_id and e.deleted_at is null and e.updated_at = v_log.after_version;
    elsif v_vals -> 'before' is null then
      update public.app_note_timeline t set deleted_at = pg_catalog.now()
       where t.id = v_log.target_id and t.workspace_id = v_log.workspace_id and t.deleted_at is null and t.updated_at = v_log.after_version;
    else
      update public.app_note_timeline t set memo = v_vals -> 'before' ->> 'memo', photo_files = v_vals -> 'before' -> 'photo_files', pieces = nullif(v_vals -> 'before' -> 'pieces', 'null'::jsonb)
       where t.id = v_log.target_id and t.workspace_id = v_log.workspace_id and t.deleted_at is null and t.updated_at = v_log.after_version;
    end if;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    -- 이 올리기가 만든 '했음'은 그날 다른 기록이 없고 사람이 손대지 않았을 때만 함께 푼다.
    if (v_vals ->> 'check_new')::boolean then
      delete from public.app_repeat_checks k
       where k.track_id = (v_vals ->> 'track_id')::uuid and k.day = v_log.target_day and k.workspace_id = v_log.workspace_id
         and k.num is null and k.minutes is null and k.memo is null and k.updated_at = k.created_at
         and not exists (select 1 from public.app_repeat_entries e where e.track_id = k.track_id and e.day = k.day and e.deleted_at is null);
    end if;
    -- 붙인 사진도 뗀다(다른 기록이 가리키는 사진은 남김). 이 올리기가 만든 일기가 그대로 비면 일기도 지운다(앱의 빈 일기 지우기와 같음).
    select coalesce(pg_catalog.array_agg(f.v ->> 'drive_file_id'), '{}'::text[]) into v_gone from pg_catalog.jsonb_array_elements(v_log.files) as f(v)
     where not exists (select 1 from public.app_repeat_entries e where v_log.kind = 'habit' and e.workspace_id = v_log.workspace_id and e.deleted_at is null
                          and e.photo @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', (v_vals ->> 'note_id') || ':' || (f.v ->> 'drive_file_id'))))
       and not exists (select 1 from public.app_note_timeline t where t.note_id = (v_vals ->> 'note_id')::uuid and t.deleted_at is null and t.photo_files ? (f.v ->> 'drive_file_id'));
    if pg_catalog.cardinality(v_gone) > 0 then
      delete from public.app_notes n
       where n.id = (v_vals ->> 'note_id')::uuid and n.workspace_id = v_log.workspace_id and n.kind = 'diary' and (v_vals ->> 'diary_new')::boolean
         and pg_catalog.btrim(n.raw_text) = '' and n.doc is null and n.metadata = '{}'::jsonb
         and not exists (select 1 from pg_catalog.jsonb_array_elements(n.attachments) as a(v) where not (a.v ->> 'drive_file_id' = any (v_gone)));
      update public.app_notes n
         set attachments = (select coalesce(pg_catalog.jsonb_agg(a.v order by a.ord), '[]'::jsonb) from pg_catalog.jsonb_array_elements(n.attachments) with ordinality as a(v, ord)
                             where not coalesce(a.v ->> 'drive_file_id' = any (v_gone), false)),
             updated_at = pg_catalog.clock_timestamp()
       where n.id = (v_vals ->> 'note_id')::uuid and n.workspace_id = v_log.workspace_id
         and (n.kind = 'note' or pg_catalog.btrim(n.raw_text) <> ''
              or exists (select 1 from pg_catalog.jsonb_array_elements(n.attachments) as a(v) where not coalesce(a.v ->> 'drive_file_id' = any (v_gone), false)));
    end if;
  end if;

  if v_n <> 1 then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  update public.app_mcp_write_log l set undone_at = pg_catalog.now() where l.id = v_log.id;
  return pg_catalog.jsonb_build_object('ok', true, 'kind', v_log.kind, 'id', v_log.target_id)
    || case when v_gone is null then '{}'::jsonb else pg_catalog.jsonb_build_object('photos', pg_catalog.to_jsonb(v_gone)) end;
end
$$;
revoke all on function public.app_mcp_write_undo_ext(uuid) from public, anon, service_role;
grant execute on function public.app_mcp_write_undo_ext(uuid) to authenticated;

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'af505a54f26fac0b9ef36a3eaf6c20a0') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'eeeb08992dd0bda32cbeb1ed86f0ffbe') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_write_undo_ext(uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '54a3e15222b8d8fc9d870ba68c20a987') = 1))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_flat(text)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'a9acb945289df020e4f1fd1d4ad083bc') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_target(uuid,text,uuid,boolean)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '90dd1745beddf8e425557dafeae8759a') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_version(uuid,text,uuid,text)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '5a1003d20ca0be9d10da34b651947a8d') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_links(uuid,text,uuid)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '5353a0321c180ea3e61e7208011b0094') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '191d49fa59c8e8b969a3597dfff8e515') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '40b5b487da1f0e44af3f383478917df0') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_marks_undo(uuid,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'fff699f5a5d8f87ea929bcca77d06678') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_marks_flat(text)', 'private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_version(uuid,text,uuid,text)', 'private.app_mcp_w_marks_links(uuid,text,uuid)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)', 'private.app_mcp_w_marks_undo(uuid,jsonb)', 'private.app_mcp_write_ext_tools()', 'private.app_mcp_write_ext(text,jsonb)', 'public.app_mcp_write_undo_ext(uuid)']) h) and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 10)
     and ((select count(*) from pg_proc p where (p.oid = to_regprocedure('private.app_mcp_w_marks_get(jsonb)') and p.prosrc like '%private.app_mcp_write_gate(''web2_marks_get'')%') or (p.oid = to_regprocedure('private.app_mcp_w_marks_edit(jsonb)') and p.prosrc like '%private.app_mcp_write_gate(''web2_marks_edit'')%')) = 2)
     and (((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 132 and pg_get_constraintdef(c.oid) like '%''web2_marks_get''%''web2_marks_edit''%') = 1 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_kind_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 46 and pg_get_constraintdef(c.oid) like '%''marks''%') = 1))
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_marks%') = 1)
     and (((select count(*) from pg_class c where c.oid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and c.relrowsecurity) = 2 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) = 4 and (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) = 1 and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and polroles <> array['authenticated'::regrole]::oid[]) and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'insert') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'kind', 'update') and has_column_privilege('authenticated', to_regclass('public.app_memos'), 'body', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'target_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_memos'), 'workspace_id', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'insert') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_style', 'update') and has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'mark_color', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'quote', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'source_id', 'update') and not has_column_privilege('authenticated', to_regclass('public.app_news_highlights'), 'workspace_id', 'update') and not has_any_column_privilege('anon', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('anon', to_regclass('public.app_news_highlights'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_memos'), 'select,insert,update,references') and not has_any_column_privilege('service_role', to_regclass('public.app_news_highlights'), 'select,insert,update,references')))) then
    raise exception 'MCP_MARKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270211000000', 'mcp_marks', array['MCP marks: two bundle tools (web2_marks_get, web2_marks_edit) behind the existing write entry to read and edit highlights and comments of one note. Seven invoker functions, tool name check 64 to 66, log kind check plus marks, undo gains one branch. AI comments use the existing app_memos.kind column. No table, column, policy, RLS, table grant, definer function, gate or anon/PUBLIC privilege change.']);
commit;
