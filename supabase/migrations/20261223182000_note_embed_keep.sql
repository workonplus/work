begin;
-- NOTE-기록넣기 DB ②(요청 #4980, 설계 docs/design/note-record-embed.md 2-6절): 옛 판 화면이 저장해도 넣은 기록 자리를 잃지 않게 하는 지킴이.
-- 왜: 넣은 기록 블록(record_embed)을 모르는 옛 판 화면(새 판이 나오기 전에 열어 둔 탭·폰 앱)은 노트를 열 때 그 블록을 버리고, 그대로 저장하면
--   본문에서 블록이 사라진다. 블록은 본문에만 있고 다른 곳에 사본이 없어(종류와 id뿐) 한 번 사라지면 되살릴 근거가 없다.
-- 무엇: 노트 표에 트리거 하나(본문 칸을 고칠 때만 돈다)와 그 함수 하나.
--   - 저장하려는 본문에 '블록 세대 표시'(doc의 맨 위 칸 g, 숫자 2 이상)가 있으면 넣은 기록을 아는 판이다 → 아무것도 하지 않는다(사람이 뺀 것은 빠진다).
--   - 표시가 없으면(옛 판) 지금 본문에 있던 넣은 기록 가운데 새 본문에 없는 것을 새 본문 끝에 다시 붙인다(자리는 끝으로 옮겨지지만 잃지 않는다).
--   - 글·제목·다른 블록은 건드리지 않는다. 본문을 통째로 비우는 저장(doc null — Claude 연결의 글 바꾸기 등)과 새로 만들기는 그대로 둔다.
--   - 보통 노트만(kind 'note'·기록 노트 아님). 조직 노트·사업 보고 노트는 서버 함수가 본문을 다시 짜므로 이번에는 넣은 기록을 두지 않는다.
--   - 이 지킴이는 저장을 막지 않는다: 안에서 오류가 나면 받은 그대로 저장한다.
-- 권한: 함수는 SECURITY INVOKER·search_path 빈칸, 아무도 직접 실행 못 함(트리거로만). 표·정책·권한·행 변경 없음.
-- 되돌리기: docs/20261223182000_note_embed_keep.rollback.sql(SQL Editor 전용 — 트리거·함수·기록 1행을 지운다. 지운 뒤에는 옛 판 저장이 넣은 기록을 다시 잃을 수 있다).
-- 짝: docs/20261223182000_note_embed_keep.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223182000')
     or to_regclass('public.app_notes') is null
     or to_regprocedure('private.app_note_embed_keep()') is not null
     or exists (select 1 from pg_trigger where tgrelid = to_regclass('public.app_notes') and tgname = 'app_note_embed_keep')
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_notes') and not attisdropped
           and ((attname = 'doc' and atttypid = 'jsonb'::regtype) or (attname = 'kind' and atttypid = 'text'::regtype)
             or (attname = 'record_kind' and atttypid = 'text'::regtype))) <> 3
     -- 본문 모양 검사(ed1·content 배열·1MiB)가 그대로 있어야 한다(지킴이가 그 모양을 믿고 끝에 붙인다).
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_notes') and conname = 'app_notes_doc_check' and contype = 'c' and convalidated) <> 1 then
    raise exception 'NOTE_EMBED_KEEP_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function private.app_note_embed_keep()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_lost jsonb;
  v_doc jsonb;
begin
  -- 넣은 기록을 아는 판(블록 세대 2 이상)의 저장은 그대로. 글자를 숫자로 바꾸지 않고 견준다(이 줄은 오류를 낼 수 없다).
  if pg_catalog.jsonb_typeof(new.doc -> 'g') = 'number' and new.doc -> 'g' >= '2'::jsonb then
    return new;
  end if;
  -- 새 본문 모양이 틀리면 손대지 않는다(본문 모양 검사가 지금처럼 거절한다).
  if pg_catalog.jsonb_typeof(new.doc -> 'doc' -> 'content') is distinct from 'array' then
    return new;
  end if;
  begin
    v_old := pg_catalog.jsonb_path_query_array(old.doc, 'strict $.doc.content.** ? (@.type() == "object" && @.type == "record_embed")', '{}'::jsonb, true);
    if v_old is null or pg_catalog.jsonb_array_length(v_old) = 0 then
      return new;
    end if;
    v_new := coalesce(pg_catalog.jsonb_path_query_array(new.doc, 'strict $.doc.content.** ? (@.type() == "object" && @.type == "record_embed")', '{}'::jsonb, true), '[]'::jsonb);
    -- 있던 것 가운데 새 본문에 없는 것(종류·id가 같은 것은 한 번만), 있던 차례대로. 모양이 다른 것은 붙이지 않는다.
    -- 종류는 낱말 모양만 본다(뒤에 넣을 수 있는 종류가 늘어도 이 지킴이를 고치지 않게).
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', 'record_embed', 'attrs', pg_catalog.jsonb_strip_nulls(
             pg_catalog.jsonb_build_object('kind', o.kind, 'id', o.id, 'look', o.look))) order by o.i)
      into v_lost
      from (select distinct on (x.node -> 'attrs' ->> 'kind', x.node -> 'attrs' ->> 'id')
                   x.node -> 'attrs' ->> 'kind' as kind, x.node -> 'attrs' ->> 'id' as id,
                   case when x.node -> 'attrs' ->> 'look' in ('line', 'full') then x.node -> 'attrs' ->> 'look' end as look, x.i
              from pg_catalog.jsonb_array_elements(v_old) with ordinality x(node, i)
             where x.node -> 'attrs' ->> 'kind' ~ '^[a-z_]{1,40}$'
               and x.node -> 'attrs' ->> 'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             order by x.node -> 'attrs' ->> 'kind', x.node -> 'attrs' ->> 'id', x.i) o
     where not exists (select 1 from pg_catalog.jsonb_array_elements(v_new) y(node)
                        where y.node -> 'attrs' ->> 'kind' = o.kind and y.node -> 'attrs' ->> 'id' = o.id);
    if v_lost is null then
      return new;
    end if;
    v_doc := pg_catalog.jsonb_set(new.doc, '{doc,content}', (new.doc -> 'doc' -> 'content') || v_lost);
    -- 붙인 뒤 본문 크기 검사(app_notes_doc_check, 1MiB)를 넘기면 붙이지 않는다(저장이 먼저다).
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
revoke all on function private.app_note_embed_keep() from public, anon, authenticated, service_role;

-- 본문 칸을 고치는 저장에서만, 보통 노트에서만 돈다(고정·폴더·태그 같은 다른 칸 저장에는 돌지 않는다).
-- 넣은 기록을 아는 판의 저장은 함수 첫 줄에서 바로 끝난다(본문을 훑지 않음).
create trigger app_note_embed_keep before update of doc on public.app_notes
  for each row when (old.kind = 'note' and new.kind = 'note' and old.record_kind is null and new.record_kind is null
                     and old.doc is not null and new.doc is not null)
  execute function private.app_note_embed_keep();

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('private.app_note_embed_keep()')
        and not prosecdef and proconfig = array['search_path=""']
        and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')) <> 1
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_notes') and tgname = 'app_note_embed_keep'
        and tgenabled = 'O' and not tgisinternal and tgfoid = to_regprocedure('private.app_note_embed_keep()')) <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_notes')) then
    raise exception 'NOTE_EMBED_KEEP_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223182000', 'note_embed_keep', array['NOTE-기록넣기 DB 2(#4980): before-update-of-doc trigger on app_notes re-appends record_embed blocks that a writer without the block generation mark dropped; plain notes only; fails open; no table, policy, grant or row change']);
commit;
