begin;
-- NOTE-기록넣기 DB ①(요청 #4980, 설계 docs/design/note-record-embed.md 3절): 노트 본문에 넣은 기록을 읽는 함수.
-- 무엇: 새 함수 셋. 표·칸·정책·권한·트리거·기존 함수·행은 하나도 바꾸지 않는다.
--   public.app_embed_read(p_refs jsonb)            넣은 기록 여러 개의 제목·앞 몇 줄(300자)을 한 번에. full을 켠 것(한 번에 3개까지)만 전체 글(2만 자)·서식.
--   public.app_embed_pick(p_q text, p_kind text)   [기록 넣기] 고르기 목록: 조직 기록·사업 보고·저장한 글을 종류마다 최근 20개(찾는 말이 있으면 제목·이름에 든 것).
--   private.app_embed_hidden(p_type text, p_id uuid) 내 휴지통에 든 기록이면 {state:'trash', title, via?, folder_id?, folder?}만(글 없음), 아니면 null.
--                                                    노트(와 직접 쓴 글의 노트)는 폴더 두 칸을 함께 답한다 — 잠근 폴더의 노트면 화면이 제목을 가린다.
--                                                    via = 그 기록이 아니라 담긴 곳이 휴지통일 때('organization' 조직 · 'note' 직접 쓴 글의 노트) — 화면이 [되살리기]를 그 기록에 달지 않는다.
-- 권한: 공개 함수 둘은 SECURITY INVOKER — 부른 사람의 기존 RLS(작업공간 주인만 + 휴지통 숨김)를 그대로 지난다(휴지통 밖 조건은 함수도 직접 건다). 그래서 남의 기록·공유로만 보이는 기록·
--   휴지통 기록의 '글'은 이 함수로 나오지 않는다. 휴지통인지와 그 제목만 DEFINER 도우미가 답한다(주인 확인은 auth.uid()의 주인 작업공간으로, 없음·남의 것은 같은 답 null).
--   세 함수 모두 search_path 빈칸, 실행은 authenticated만(anon·PUBLIC·service_role 없음). 노트는 잠금 판정에 쓸 폴더 두 칸을 함께 답한다(잠금은 화면이 가린다).
-- 받는 종류: note(노트) · org_record(담당조직 기록) · meeting(사업 보고) · reading(저장한 글). 텔레그램·통화·메일 원문은 받지 않는다.
-- 안 하는 것: 쓰기, 공유(app_collab_*)·운영자 읽기 길, rtw 객체.
-- 되돌리기: docs/20261224100000_note_embed_read.rollback.sql(SQL Editor 전용 — 함수 셋과 기록 1행을 지운다. 화면이 쓰기 시작했으면 화면 PR 먼저).
-- 짝: docs/20261224100000_note_embed_read.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224100000')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_embed\_%')
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_tie_line(text)') and not prosecdef)
     -- INVOKER 함수가 기대는 RLS가 다섯 표에 모두 켜져 있어야 한다.
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates'),
           to_regclass('public.app_suborganizations'), to_regclass('public.app_meetings'), to_regclass('public.app_reading_items'))) <> 5
     -- 함수가 읽는 칸과 그 모양.
     or (select count(*) from pg_attribute a join (values
           ('app_notes', 'id', 'uuid'), ('app_notes', 'workspace_id', 'uuid'), ('app_notes', 'kind', 'text'), ('app_notes', 'title', 'text'),
           ('app_notes', 'raw_text', 'text'), ('app_notes', 'doc', 'jsonb'), ('app_notes', 'metadata', 'jsonb'), ('app_notes', 'updated_at', 'timestamptz'),
           ('app_notes', 'occurred_at', 'timestamptz'), ('app_notes', 'deleted_at', 'timestamptz'), ('app_notes', 'record_kind', 'text'), ('app_notes', 'record_ref', 'uuid'),
           ('app_suborganization_updates', 'id', 'uuid'), ('app_suborganization_updates', 'organization_id', 'uuid'), ('app_suborganization_updates', 'raw_text', 'text'),
           ('app_suborganization_updates', 'detail_text', 'text'), ('app_suborganization_updates', 'doc', 'jsonb'), ('app_suborganization_updates', 'one_line', 'text'),
           ('app_suborganization_updates', 'occurred_at', 'timestamptz'), ('app_suborganization_updates', 'updated_at', 'timestamptz'),
           ('app_suborganization_updates', 'created_at', 'timestamptz'), ('app_suborganization_updates', 'deleted_at', 'timestamptz'),
           ('app_suborganizations', 'id', 'uuid'), ('app_suborganizations', 'workspace_id', 'uuid'), ('app_suborganizations', 'name', 'text'),
           ('app_suborganizations', 'deleted_at', 'timestamptz'),
           ('app_meetings', 'id', 'uuid'), ('app_meetings', 'workspace_id', 'uuid'), ('app_meetings', 'title', 'text'), ('app_meetings', 'series_name', 'text'),
           ('app_meetings', 'meeting_at', 'timestamptz'), ('app_meetings', 'updated_at', 'timestamptz'), ('app_meetings', 'transcript_text', 'text'),
           ('app_meetings', 'notes', 'text'), ('app_meetings', 'next_plan', 'text'), ('app_meetings', 'deleted_at', 'timestamptz'),
           ('app_reading_items', 'id', 'uuid'), ('app_reading_items', 'workspace_id', 'uuid'), ('app_reading_items', 'title', 'text'), ('app_reading_items', 'site', 'text'),
           ('app_reading_items', 'body', 'text'), ('app_reading_items', 'saved_at', 'timestamptz'), ('app_reading_items', 'updated_at', 'timestamptz'),
           ('app_reading_items', 'note_id', 'uuid'), ('app_reading_items', 'deleted_at', 'timestamptz')
         ) v(t, c, y) on a.attrelid = to_regclass('public.' || v.t) and a.attname = v.c and a.atttypid = to_regtype(v.y) and not a.attisdropped) <> 45
     -- 도우미 주인이 될 이 역할이 읽는 표의 주인이거나 RLS를 건너뛰는 역할이어야 한다(휴지통 행을 가려내려면).
     or (select count(*) from pg_class c join pg_roles r on r.rolname = current_user and (r.rolbypassrls or r.oid = c.relowner)
         where c.oid in (to_regclass('public.app_notes'), to_regclass('public.app_suborganization_updates'), to_regclass('public.app_suborganizations'),
           to_regclass('public.app_meetings'), to_regclass('public.app_reading_items'))) <> 5 then
    raise exception 'NOTE_EMBED_READ_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 휴지통인지와 제목만(글 없음). 부른 사람이 주인인 작업공간 것만, 그 밖(없음·남의 것·살아 있는 것)은 null.
create function private.app_embed_hidden(p_type text, p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'note' then (
      select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('state', 'trash', 'title', coalesce(private.app_tie_line(n.title), private.app_tie_line(n.raw_text)),
               'folder_id', n.metadata ->> 'folder_id', 'folder', n.metadata ->> 'folder'))
        from public.app_notes n
       where n.id = p_id and n.kind = 'note' and n.deleted_at is not null
         and n.workspace_id = any (array(select private.app_my_owner_workspaces())))
    when 'org_record' then (
      select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('state', 'trash', 'title',
               pg_catalog.concat_ws(' · ', private.app_tie_line(o.name), private.app_tie_line(coalesce(nullif(pg_catalog.btrim(u.one_line), ''), u.raw_text))),
               'via', case when o.deleted_at is not null then 'organization' end))
        from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
       where u.id = p_id and (u.deleted_at is not null or o.deleted_at is not null)
         and o.workspace_id = any (array(select private.app_my_owner_workspaces())))
    when 'meeting' then (
      select pg_catalog.jsonb_build_object('state', 'trash', 'title', coalesce(private.app_tie_line(m.title), private.app_tie_line(m.series_name)))
        from public.app_meetings m
       where m.id = p_id and m.deleted_at is not null
         and m.workspace_id = any (array(select private.app_my_owner_workspaces())))
    when 'reading' then (
      select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('state', 'trash', 'title',
               coalesce(private.app_tie_line(n.title), private.app_tie_line(ri.title), private.app_tie_line(ri.site)),
               'via', case when n.deleted_at is not null then 'note' end,
               'folder_id', n.metadata ->> 'folder_id', 'folder', n.metadata ->> 'folder'))
        from public.app_reading_items ri left join public.app_notes n on n.id = ri.note_id and n.workspace_id = ri.workspace_id
       where ri.id = p_id and (ri.deleted_at is not null or n.deleted_at is not null)
         and ri.workspace_id = any (array(select private.app_my_owner_workspaces())))
  end
$$;
revoke all on function private.app_embed_hidden(text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.app_embed_hidden(text, uuid) to authenticated;

-- 2) 읽기. p_refs = [{"type", "ref", "full"?: true, "head"?: false}, …] 1~50개. full은 한 번에 3개까지.
--    답 {rows: [{type, ref, state, title, sub, at, rev, head, more, …}]} — 물은 차례 그대로. sub = 저장한 글의 사이트 이름(제목이 따로 있을 때만).
--      state  live(지금 내용) | trash(내 휴지통 — 제목만, 담긴 곳이 휴지통이면 via도) | gone(없음·남의 것·영구 삭제가 모두 같은 답, 글자 없음)
--      head   앞 300자(글자 그대로, 화면이 줄여 보인다). "head": false로 물으면 뺀다(제목·상태만).
--      more   글이 head보다 길다.
--      full일 때: doc(편집기 서식, 10만 바이트까지) 또는 text(글자 2만 자까지), cut(잘렸음). 조직 기록은 lead(한 줄 기록 글)도.
--      노트·직접 쓴 글: folder_id·folder(잠금 판정용 — 잠금은 화면이 가린다). 직접 쓴 글의 저장한 글 줄은 note_id도.
--    오류: EMBED_BAD_INPUT(22023).
create function public.app_embed_read(p_refs jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  q record;
  r record;
  v_type text;
  v_id uuid;
  v_full boolean;
  v_head boolean;
  v_text text;
  v_doc jsonb;
  v_row jsonb;
  v_gone jsonb;
  v_rows jsonb[] := '{}';
begin
  if p_refs is null or pg_catalog.jsonb_typeof(p_refs) <> 'array' then
    raise exception using errcode = '22023', message = 'EMBED_BAD_INPUT';
  end if;
  if pg_catalog.jsonb_array_length(p_refs) not between 1 and 50
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_refs) x(v)
                 where pg_catalog.jsonb_typeof(x.v) <> 'object'
                    or pg_catalog.jsonb_typeof(x.v -> 'type') is distinct from 'string' or pg_catalog.jsonb_typeof(x.v -> 'ref') is distinct from 'string'
                    or (x.v ->> 'type') not in ('note', 'org_record', 'meeting', 'reading')
                    or (x.v ->> 'ref') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    or (x.v ? 'full' and pg_catalog.jsonb_typeof(x.v -> 'full') <> 'boolean')
                    or (x.v ? 'head' and pg_catalog.jsonb_typeof(x.v -> 'head') <> 'boolean'))
     or (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(p_refs) x(v) where x.v -> 'full' = 'true'::jsonb) > 3 then
    raise exception using errcode = '22023', message = 'EMBED_BAD_INPUT';
  end if;
  for q in select x.v, x.i from pg_catalog.jsonb_array_elements(p_refs) with ordinality x(v, i) order by x.i loop
    v_type := q.v ->> 'type';
    v_id := pg_catalog.lower(q.v ->> 'ref')::uuid;
    v_full := coalesce(q.v -> 'full' = 'true'::jsonb, false);
    v_head := coalesce(q.v -> 'head' <> 'false'::jsonb, true);
    v_text := null;
    v_doc := null;
    v_row := null;
    if v_type = 'note' then
      select n.title, n.raw_text, n.doc, n.updated_at, n.occurred_at, n.metadata ->> 'folder_id' as folder_id, n.metadata ->> 'folder' as folder
        into r from public.app_notes n where n.id = v_id and n.kind = 'note' and n.deleted_at is null;
      if found then
        v_text := r.raw_text;
        v_doc := r.doc;
        v_row := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'title', coalesce(nullif(pg_catalog.btrim(r.title), ''),
                     nullif(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(coalesce(r.raw_text, '')), pg_catalog.chr(10), 1), 120), '')),
          'at', r.occurred_at, 'rev', r.updated_at, 'folder_id', r.folder_id, 'folder', r.folder));
      end if;
    elsif v_type = 'org_record' then
      select o.name, u.raw_text, u.detail_text, u.doc, u.one_line, u.occurred_at, coalesce(u.updated_at, u.created_at) as rev
        into r from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
       where u.id = v_id and u.deleted_at is null and o.deleted_at is null;
      if found then
        v_text := pg_catalog.concat_ws(pg_catalog.chr(10), nullif(pg_catalog.btrim(r.raw_text), ''), nullif(pg_catalog.btrim(r.detail_text), ''));
        v_doc := r.doc;
        v_row := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'title', pg_catalog.concat_ws(' · ', nullif(pg_catalog.btrim(r.name), ''),
                     nullif(pg_catalog.left(coalesce(nullif(pg_catalog.btrim(r.one_line), ''),
                       pg_catalog.split_part(pg_catalog.btrim(coalesce(r.raw_text, '')), pg_catalog.chr(10), 1)), 80), '')),
          'at', r.occurred_at, 'rev', r.rev,
          'lead', case when v_full then pg_catalog.left(pg_catalog.btrim(coalesce(r.raw_text, '')), 20000) end));
      end if;
    elsif v_type = 'meeting' then
      select m.title, m.series_name, m.meeting_at, m.updated_at, m.transcript_text, m.notes, m.next_plan
        into r from public.app_meetings m where m.id = v_id and m.deleted_at is null;
      if found then
        v_text := pg_catalog.concat_ws(pg_catalog.chr(10) || pg_catalog.chr(10),
          nullif(pg_catalog.btrim(r.transcript_text), ''),
          case when pg_catalog.btrim(coalesce(r.notes, '')) <> '' then '특이사항' || pg_catalog.chr(10) || pg_catalog.btrim(r.notes) end,
          case when pg_catalog.btrim(coalesce(r.next_plan, '')) <> '' then '다음 할 일' || pg_catalog.chr(10) || pg_catalog.btrim(r.next_plan) end);
        if v_full then
          -- 서식은 이 보고의 거울 노트에 서버가 이미 맞춰 둔 결과 블록(record_body)에서. 없으면 글자만.
          select pg_catalog.jsonb_build_object('v', 'ed1', 'doc', pg_catalog.jsonb_build_object('type', 'doc', 'content', b.node -> 'content'))
            into v_doc
            from public.app_notes n
            cross join lateral pg_catalog.jsonb_array_elements(
              case when pg_catalog.jsonb_typeof(n.doc -> 'doc' -> 'content') = 'array' then n.doc -> 'doc' -> 'content' else '[]'::jsonb end) b(node)
           where n.kind = 'note' and n.record_kind = 'report' and n.record_ref = v_id and n.deleted_at is null
             and b.node ->> 'type' = 'record_body' and pg_catalog.jsonb_typeof(b.node -> 'content') = 'array'
           limit 1;
        end if;
        v_row := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'title', coalesce(nullif(pg_catalog.btrim(r.title), ''), nullif(pg_catalog.btrim(r.series_name), '')),
          'at', r.meeting_at, 'rev', r.updated_at));
      end if;
    else
      select ri.title, ri.site, ri.saved_at, ri.updated_at, ri.body, ri.note_id,
             n.title as n_title, n.raw_text as n_text, n.doc as n_doc, n.updated_at as n_rev,
             n.metadata ->> 'folder_id' as folder_id, n.metadata ->> 'folder' as folder, (ri.note_id is not null and n.id is null) as lost
        into r from public.app_reading_items ri left join public.app_notes n on n.id = ri.note_id and n.kind = 'note' and n.deleted_at is null
       where ri.id = v_id and ri.deleted_at is null;
      -- 직접 쓴 글인데 그 노트를 읽을 수 없으면(휴지통) 없는 것으로 본다.
      if found and not r.lost then
        v_text := coalesce(r.n_text, r.body);
        v_doc := r.n_doc;
        v_row := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'title', coalesce(nullif(pg_catalog.btrim(r.n_title), ''), nullif(pg_catalog.btrim(r.title), ''), nullif(pg_catalog.btrim(r.site), '')),
          'sub', case when r.note_id is null and nullif(pg_catalog.btrim(r.title), '') is not null then nullif(pg_catalog.btrim(r.site), '') end,
          'at', r.saved_at, 'rev', greatest(r.updated_at, r.n_rev),
          'note_id', r.note_id, 'folder_id', r.folder_id, 'folder', r.folder));
      end if;
    end if;

    if v_row is null then
      v_gone := private.app_embed_hidden(v_type, v_id);
      v_rows := pg_catalog.array_append(v_rows, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'type', v_type, 'ref', v_id::text, 'state', coalesce(v_gone ->> 'state', 'gone'), 'title', v_gone ->> 'title', 'via', v_gone ->> 'via',
        'folder_id', v_gone ->> 'folder_id', 'folder', v_gone ->> 'folder')));
      continue;
    end if;
    v_text := pg_catalog.btrim(coalesce(v_text, ''));
    v_row := pg_catalog.jsonb_build_object('type', v_type, 'ref', v_id::text, 'state', 'live') || v_row;
    if v_head then
      v_row := v_row || pg_catalog.jsonb_build_object('head', pg_catalog.left(v_text, 300), 'more', pg_catalog.char_length(v_text) > 300);
    end if;
    if v_full then
      if v_doc is not null and pg_catalog.octet_length(v_doc::text) <= 100000 then
        v_row := v_row || pg_catalog.jsonb_build_object('doc', v_doc);
      else
        v_row := v_row || pg_catalog.jsonb_build_object('text', pg_catalog.left(v_text, 20000),
          'cut', pg_catalog.char_length(v_text) > 20000 or v_doc is not null);
      end if;
    end if;
    v_rows := pg_catalog.array_append(v_rows, v_row);
  end loop;
  return pg_catalog.jsonb_build_object('rows', pg_catalog.to_jsonb(v_rows));
end
$$;
revoke all on function public.app_embed_read(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_embed_read(jsonb) to authenticated;

-- 3) 고르기 목록. p_q = 찾는 말(60자까지, 비면 최근 것), p_kind = '' | org_record | meeting | reading.
--    답 {rows: [{type, ref, title, sub, at}]} — 종류마다 최근 20개(한 종류만 물으면 40개). 띄어쓰기·대소문자는 가리지 않는다. 글(본문)은 답하지 않는다.
--    노트는 화면이 이미 가진 목록에서 고르므로 여기 없다. 오류: EMBED_BAD_INPUT(22023).
create function public.app_embed_pick(p_q text, p_kind text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_q text := pg_catalog.left(pg_catalog.regexp_replace(pg_catalog.lower(coalesce(p_q, '')), '[[:space:]]+', '', 'g'), 60);
  v_kind text := coalesce(p_kind, '');
  v_like text;
  v_n integer;
  v_rows jsonb := '[]'::jsonb;
  v_part jsonb;
begin
  if v_kind not in ('', 'org_record', 'meeting', 'reading') or pg_catalog.char_length(coalesce(p_q, '')) > 200 then
    raise exception using errcode = '22023', message = 'EMBED_BAD_INPUT';
  end if;
  v_n := case when v_kind = '' then 20 else 40 end;
  v_like := '%' || pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  if v_kind in ('', 'org_record') then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('type', 'org_record', 'ref', x.id,
             'title', pg_catalog.concat_ws(' · ', nullif(pg_catalog.btrim(x.name), ''), nullif(pg_catalog.left(x.line, 80), '')), 'at', x.occurred_at))
             order by x.occurred_at desc, x.id desc), '[]'::jsonb)
      into v_part
      from (select u.id, o.name, u.occurred_at,
                   coalesce(nullif(pg_catalog.btrim(u.one_line), ''), pg_catalog.split_part(pg_catalog.btrim(coalesce(u.raw_text, '')), pg_catalog.chr(10), 1)) as line
              from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
             where u.deleted_at is null and o.deleted_at is null
               and (v_q = '' or pg_catalog.regexp_replace(pg_catalog.lower(coalesce(o.name, '') || coalesce(u.one_line, '') || pg_catalog.left(coalesce(u.raw_text, ''), 400)),
                     '[[:space:]]+', '', 'g') like v_like)
             order by u.occurred_at desc, u.id desc limit v_n) x;
    v_rows := v_rows || v_part;
  end if;
  if v_kind in ('', 'meeting') then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('type', 'meeting', 'ref', x.id,
             'title', coalesce(nullif(pg_catalog.btrim(x.title), ''), nullif(pg_catalog.btrim(x.series_name), '')), 'at', x.meeting_at))
             order by x.meeting_at desc nulls last, x.id desc), '[]'::jsonb)
      into v_part
      from (select m.id, m.title, m.series_name, m.meeting_at
              from public.app_meetings m
             where m.deleted_at is null
               and (v_q = '' or pg_catalog.regexp_replace(pg_catalog.lower(coalesce(m.title, '') || coalesce(m.series_name, '')), '[[:space:]]+', '', 'g') like v_like)
             order by m.meeting_at desc nulls last, m.id desc limit v_n) x;
    v_rows := v_rows || v_part;
  end if;
  if v_kind in ('', 'reading') then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('type', 'reading', 'ref', x.id,
             'title', x.title, 'sub', x.sub, 'at', x.saved_at, 'note_id', x.note_id, 'folder_id', x.folder_id, 'folder', x.folder))
             order by x.saved_at desc, x.id desc), '[]'::jsonb)
      into v_part
      from (select ri.id, ri.saved_at, ri.note_id, n.metadata ->> 'folder_id' as folder_id, n.metadata ->> 'folder' as folder,
                   coalesce(nullif(pg_catalog.btrim(n.title), ''), nullif(pg_catalog.btrim(ri.title), ''), nullif(pg_catalog.btrim(ri.site), '')) as title,
                   case when ri.note_id is null and nullif(pg_catalog.btrim(ri.title), '') is not null then nullif(pg_catalog.btrim(ri.site), '') end as sub
              from public.app_reading_items ri left join public.app_notes n on n.id = ri.note_id and n.kind = 'note' and n.deleted_at is null
             where ri.deleted_at is null and (ri.note_id is null or n.id is not null)
               and (v_q = '' or pg_catalog.regexp_replace(pg_catalog.lower(coalesce(n.title, '') || coalesce(ri.title, '') || coalesce(ri.site, '')), '[[:space:]]+', '', 'g') like v_like)
             order by ri.saved_at desc, ri.id desc limit v_n) x;
    v_rows := v_rows || v_part;
  end if;
  return pg_catalog.jsonb_build_object('rows', v_rows);
end
$$;
revoke all on function public.app_embed_pick(text, text) from public, anon, authenticated, service_role;
grant execute on function public.app_embed_pick(text, text) to authenticated;

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_embed_read(jsonb)'), to_regprocedure('public.app_embed_pick(text,text)'))
        and not prosecdef and proconfig = array['search_path=""'] and provolatile = 's'
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')) <> 2
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_embed_hidden(text,uuid)')
        and prosecdef and proconfig = array['search_path=""'] and provolatile = 's'
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_embed\_%') <> 3
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_embed\_%' and p.proacl::text ~ '(^|[{,])(anon|service_role)?=') then
    raise exception 'NOTE_EMBED_READ_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261224100000', 'note_embed_read', array['NOTE-기록넣기 DB 1(#4980): app_embed_read + app_embed_pick (INVOKER, caller RLS, authenticated only) and private.app_embed_hidden (DEFINER, trash state and title of the caller own rows only); no table, policy, trigger or row change']);
commit;
