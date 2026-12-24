begin;
-- NOTE-기록넣기 DB ⑤(요청 #4980·#5071): 노트 본문에 기록 넣기는 새 기능이라 운영자 기능 키(full_app)가 있는 작업공간에서만 서버가 답한다.
-- 무엇: 공개 함수 둘(public.app_embed_read·public.app_embed_pick)을 같은 이름·같은 인자·같은 성질(SECURITY INVOKER·STABLE·search_path 빈칸)로 다시 만들며
--   맨 앞에 확인 한 줄을 더한다 — 부른 사람의 운영자 기능 목록(public.app_my_features(), 서버 허용 표 app_operator_features)에 full_app이 없으면 EMBED_NOT_ALLOWED(42501).
--   그 아래 본문은 20261223181000_note_embed_read가 만든 그대로다(한 글자도 바꾸지 않음 — 시험이 견준다). 도우미 private.app_embed_hidden은 그대로.
-- 권한: 실행권은 그대로(authenticated만, anon·PUBLIC·service_role 없음 — 모두 거둔 뒤 앞 판과 같은 한 줄만 다시 주고, 사후 확인이 다시 본다). 좁히기만 한다.
--   표·칸·정책·RLS·트리거·행 변경 없음. 허용 표에 줄을 넣지 않는다(키 full_app과 운영자 줄은 20261225020000_slim_users_ai_off가 넣는다 — 그 전에는 아무에게도 열리지 않는다).
-- 화면: 넣은 기록 칸 그리기와 [기록 넣기]는 같은 키가 있을 때만 보인다(app/embed-read.js embedOn). 화면 숨김은 보안이 아니라 이 함수가 거절한다.
-- 되돌리기: docs/20261227041000_embed_operator_only.rollback.sql(SQL Editor 전용 — 두 함수를 앞 판 본문으로 다시 만들고 기록 1행을 지운다).
-- 짝: docs/20261227041000_embed_operator_only.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227041000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261223181000' and name = 'note_embed_read')
     or (select count(*) from pg_proc where oid in (to_regprocedure('public.app_embed_read(jsonb)'), to_regprocedure('public.app_embed_pick(text,text)'))
           and not prosecdef and proconfig = array['search_path=""'] and provolatile = 's') <> 2
     or to_regprocedure('private.app_embed_hidden(text,uuid)') is null
     -- 기능 목록 함수: text[]를 답하는 DEFINER, 로그인한 사람이 부를 수 있어야 한다.
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_my_features()') and prosecdef and prorettype = 'text[]'::regtype
           and has_function_privilege('authenticated', oid, 'execute')) then
    raise exception 'EMBED_OPERATOR_ONLY_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function public.app_embed_read(p_refs jsonb)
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
  -- 운영자 기능(full_app)이 있는 작업공간의 주인만(요청 #5071). 없으면 무엇을 물었든 같은 거절(자료를 읽기 전에).
  if not ('full_app' = any (public.app_my_features())) then
    raise exception using errcode = '42501', message = 'EMBED_NOT_ALLOWED';
  end if;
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

create or replace function public.app_embed_pick(p_q text, p_kind text)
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
  -- 운영자 기능(full_app)이 있는 작업공간의 주인만(요청 #5071). 없으면 무엇을 물었든 같은 거절(자료를 읽기 전에).
  if not ('full_app' = any (public.app_my_features())) then
    raise exception using errcode = '42501', message = 'EMBED_NOT_ALLOWED';
  end if;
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
        and pg_catalog.strpos(prosrc, 'EMBED_NOT_ALLOWED') > 0 and pg_catalog.strpos(prosrc, 'public.app_my_features()') > 0
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')) <> 2
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_embed\_%') <> 3
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_embed\_%' and p.proacl::text ~ '(^|[{,])(anon|service_role)?=') then
    raise exception 'EMBED_OPERATOR_ONLY_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227041000', 'embed_operator_only', array['NOTE-기록넣기 DB 5(#4980, #5071): app_embed_read and app_embed_pick recreated with the same signature and attributes plus one leading check - callers without the operator feature full_app get EMBED_NOT_ALLOWED; grants unchanged; no table, policy, trigger or row change']);
commit;
