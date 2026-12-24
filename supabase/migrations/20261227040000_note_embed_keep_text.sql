begin;
-- NOTE-기록넣기 DB ④(요청 #4980 댓글 4번, 설계 docs/design/note-record-embed.md 2-5절 14·15번·2-7절): 본문을 비우고 글자만 다시 쓰는 저장에서도 넣은 기록을 잃지 않게 하는 지킴이.
-- 왜: 앞 지킴이(20261223182000_note_embed_keep)는 새 본문이 있는 저장만 본다. 그런데 AI 연결의 노트 고치기(서버 함수)와 자료 요약 노트 다시 만들기(서버)는
--   글자(raw_text)만 새로 쓰고 본문(doc)을 통째로 비운다. 그러면 본문에만 있는 넣은 기록 블록(record_embed — 종류와 id뿐, 다른 곳에 사본 없음)이 함께 사라진다.
-- 무엇: 노트 표에 트리거 하나(본문 칸을 비우는 저장에서만 돈다)와 그 함수 하나.
--   - 옛 본문에 넣은 기록이 없으면 아무것도 하지 않는다(지금처럼 본문이 비워진다 — 거의 모든 노트).
--   - 있으면 본문을 비우는 대신, 새 글자를 줄마다 보통 문단으로 옮기고 그 끝에 있던 넣은 기록을 붙인 본문을 적는다(있던 차례·같은 기록은 한 번·모양 맞는 것만).
--     이 본문에는 '글자에서 다시 만든 본문' 표시(doc의 맨 위 칸 k = 1)를 남긴다. 글자 칸(raw_text)·제목·다른 칸은 받은 그대로다.
--   - 보통 노트만(kind 'note'·기록 노트 아님). 업데이트·하루 기록·조직 노트·사업 보고 노트는 넣은 기록을 두지 않는다.
--   - 이 지킴이는 저장을 막지 않는다: 안에서 오류가 나거나 본문 크기 검사(1MiB)를 넘기면 받은 그대로(비워서) 저장한다.
-- 권한: 함수는 SECURITY INVOKER·search_path 빈칸, 아무도 직접 실행 못 함(트리거로만). 표·칸·정책·권한·행·앞 지킴이 변경 없음.
-- 되돌리기: docs/20261227040000_note_embed_keep_text.rollback.sql(SQL Editor 전용 — 트리거·함수·기록 1행을 지운다. 지운 뒤에는 글자만 다시 쓰는 저장이 넣은 기록을 다시 잃는다).
-- 짝: docs/20261227040000_note_embed_keep_text.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227040000')
     or to_regclass('public.app_notes') is null
     or to_regprocedure('private.app_note_embed_keep_text()') is not null
     or exists (select 1 from pg_trigger where tgrelid = to_regclass('public.app_notes') and tgname = 'app_note_embed_keep_text')
     -- 앞 지킴이가 있어야 한다(새 본문이 있는 저장은 그쪽이 맡는다).
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261223182000' and name = 'note_embed_keep')
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_notes') and tgname = 'app_note_embed_keep' and tgenabled = 'O' and not tgisinternal) <> 1
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_notes') and not attisdropped
           and ((attname = 'doc' and atttypid = 'jsonb'::regtype) or (attname = 'kind' and atttypid = 'text'::regtype)
             or (attname = 'record_kind' and atttypid = 'text'::regtype) or (attname = 'raw_text' and atttypid = 'text'::regtype))) <> 4
     -- 본문 모양 검사(ed1·content 배열·1MiB)가 그대로 있어야 한다(지킴이가 그 모양으로 본문을 적는다).
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_notes') and conname = 'app_notes_doc_check' and contype = 'c' and convalidated) <> 1 then
    raise exception 'NOTE_EMBED_KEEP_TEXT_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function private.app_note_embed_keep_text()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old jsonb;
  v_keep jsonb;
  v_lines jsonb;
  v_doc jsonb;
begin
  begin
    v_old := pg_catalog.jsonb_path_query_array(old.doc, 'strict $.doc.content.** ? (@.type() == "object" && @.type == "record_embed")', '{}'::jsonb, true);
    if v_old is null or pg_catalog.jsonb_array_length(v_old) = 0 then
      return new;
    end if;
    -- 있던 넣은 기록(종류·id가 같은 것은 한 번만), 있던 차례대로. 모양이 다른 것은 옮기지 않는다(앞 지킴이와 같은 규칙).
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'record_embed', 'attrs', pg_catalog.jsonb_strip_nulls(
             pg_catalog.jsonb_build_object('kind', o.kind, 'id', o.id, 'look', o.look))) order by o.i)
      into v_keep
      from (select distinct on (x.node -> 'attrs' ->> 'kind', x.node -> 'attrs' ->> 'id')
                   x.node -> 'attrs' ->> 'kind' as kind, x.node -> 'attrs' ->> 'id' as id,
                   case when x.node -> 'attrs' ->> 'look' in ('line', 'full') then x.node -> 'attrs' ->> 'look' end as look, x.i
              from pg_catalog.jsonb_array_elements(v_old) with ordinality x(node, i)
             where x.node -> 'attrs' ->> 'kind' ~ '^[a-z_]{1,40}$'
               and x.node -> 'attrs' ->> 'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             order by x.node -> 'attrs' ->> 'kind', x.node -> 'attrs' ->> 'id', x.i) o;
    if v_keep is null then
      return new;
    end if;
    -- 새 글자를 줄마다 보통 문단으로(빈 줄은 빈 문단). 글자가 없으면 문단 없이 넣은 기록만.
    if pg_catalog.btrim(coalesce(new.raw_text, ''), E' \t\r\n') = '' then
      v_lines := '[]'::jsonb;
    else
      select pg_catalog.jsonb_agg(case when l.line = '' then pg_catalog.jsonb_build_object('type', 'paragraph')
               else pg_catalog.jsonb_build_object('type', 'paragraph', 'content',
                      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'text', 'text', l.line))) end order by l.i)
        into v_lines
        from pg_catalog.regexp_split_to_table(new.raw_text, E'\r?\n') with ordinality l(line, i);
    end if;
    v_doc := pg_catalog.jsonb_build_object('v', 'ed1', 'k', 1, 'doc',
               pg_catalog.jsonb_build_object('type', 'doc', 'content', coalesce(v_lines, '[]'::jsonb) || v_keep));
    -- 본문 크기 검사(app_notes_doc_check, 1MiB)를 넘기면 적지 않는다(저장이 먼저다).
    if v_doc is null or pg_catalog.octet_length(v_doc::text) > 1048576 then
      return new;
    end if;
  exception when others then
    -- 지킴이가 저장을 막지 않는다: 받은 그대로 저장.
    return new;
  end;
  new.doc := v_doc;
  return new;
end
$$;
revoke all on function private.app_note_embed_keep_text() from public, anon, authenticated, service_role;

-- 본문 칸을 비우는 저장에서만, 보통 노트에서만 돈다. 새 본문이 있는 저장은 앞 지킴이(app_note_embed_keep)가 맡아 둘이 함께 돌지 않는다.
create trigger app_note_embed_keep_text before update of doc on public.app_notes
  for each row when (old.kind = 'note' and new.kind = 'note' and old.record_kind is null and new.record_kind is null
                     and old.doc is not null and new.doc is null)
  execute function private.app_note_embed_keep_text();

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('private.app_note_embed_keep_text()')
        and not prosecdef and proconfig = array['search_path=""']
        and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_notes') and tgname = 'app_note_embed_keep_text'
        and tgenabled = 'O' and not tgisinternal and tgfoid = to_regprocedure('private.app_note_embed_keep_text()')) <> 1
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_notes') and tgname = 'app_note_embed_keep'
        and tgenabled = 'O' and not tgisinternal and tgfoid = to_regprocedure('private.app_note_embed_keep()')) <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_notes')) then
    raise exception 'NOTE_EMBED_KEEP_TEXT_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227040000', 'note_embed_keep_text', array['NOTE-기록넣기 DB 4(#4980): before-update-of-doc trigger on app_notes for saves that clear doc: when the old doc held record_embed blocks, writes a doc of the new raw_text lines as paragraphs plus those blocks instead of null; plain notes only; fails open; no table, policy, grant or row change']);
commit;
