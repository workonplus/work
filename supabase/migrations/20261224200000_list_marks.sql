begin;
-- 목록이 바뀌었는지만 묻게 하는 읽기 함수(요청 #4954, 나가는 데이터 줄이기 03, 설계 docs/design/egress/plan.md 4.1절).
-- 지금: 화면에 들어올 때마다 폴더·자료·노트 목록을 통째로 다시 받는다. 이 함수로 '판'(줄 수 + 줄 지문 합)만 물어 같으면 가진 것을 쓰고, 다르면 달라진 줄만 받는다.
--
-- 무엇: 함수만 더한다.
--  1) 줄 지문 public.<표 이름>_mark(표 줄) 아홉 개: 줄의 모든 칸을 글자로 이은 것의 md5 앞 16자.
--     PostgREST에서 계산 칸으로 고른다(select=id,name,app_note_folders_mark). 이름이 표마다 다른 까닭: 승인형 DB workflow가 같은 이름의 함수 둘을 받지 않는다. 칸 이름을 늘어놓지 않고 줄 통째(t::text)로 만들어, 뒤에 칸이 늘어도 저절로 들어간다.
--     큰 글 칸은 내용 대신 저장 크기(pg_column_size)만: app_documents.extracted_text, app_meetings.transcript_text·transcript_doc·notes_doc,
--     app_notes.doc·raw_text(단 kind='basket'은 목록에 보이는 글이라 raw_text 내용 그대로). 이 칸들은 다른 칸이 그대로이고 저장 크기까지 같으면 지문이 같다.
--  2) public.app_list_stamp(목록 이름들): 이름마다 n(줄 수)·x(지문 64비트 XOR, 글자)·b(열쇠 첫 글자별 XOR). 모르는 이름은 답에서 뺀다.
--     목록 이름·표·조건은 함수 안에 고정(동적 SQL 없음). 앱 짝은 app/list-sync.mjs.
-- 권한: 모두 SECURITY INVOKER·STABLE·search_path 빈칸. PUBLIC·anon·service_role 실행권 회수 뒤 authenticated에만 부여.
--   부른 사람의 RLS가 그대로 걸려 남의 줄·휴지통 줄은 지문에도 판에도 없다. 작업공간은 인자로 받지 않고 로그인한 사람이 owner인 하나로 정한다(하나가 아니면 빈 답).
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·표 권한·행 변경.
-- 짝: docs/20261224200000_list_marks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224200000')
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_documents_mark', 'app_library_folder_items_mark', 'app_library_folders_mark', 'app_meetings_mark', 'app_note_folders_mark', 'app_notes_mark', 'app_record_links_mark', 'app_spaces_mark', 'app_suborganizations_mark', 'app_list_stamp'))
     or (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
          and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')
          and has_table_privilege('authenticated', c.oid, 'select')) <> 9
     or exists (select 1 from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attname like 'app\_%\_mark'
          and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')) then
    raise exception 'LIST_MARKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_note_folders_mark(t public.app_note_folders) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;

create function public.app_library_folders_mark(t public.app_library_folders) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;

create function public.app_library_folder_items_mark(t public.app_library_folder_items) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;

create function public.app_record_links_mark(t public.app_record_links) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;

create function public.app_spaces_mark(t public.app_spaces) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;

create function public.app_suborganizations_mark(t public.app_suborganizations) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;

-- 큰 글 칸이 있는 표: 그 칸만 비운 줄 글자 + 그 칸들의 저장 크기.
create function public.app_documents_mark(t public.app_documents) returns text
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.substr(pg_catalog.md5(pg_catalog.jsonb_populate_record(t, '{"extracted_text": null}'::jsonb)::text
    || row(pg_catalog.pg_column_size(t.extracted_text))::text), 1, 16)
$$;

create function public.app_meetings_mark(t public.app_meetings) returns text
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.substr(pg_catalog.md5(pg_catalog.jsonb_populate_record(t, '{"transcript_text": null, "transcript_doc": null, "notes_doc": null}'::jsonb)::text
    || row(pg_catalog.pg_column_size(t.transcript_text), pg_catalog.pg_column_size(t.transcript_doc), pg_catalog.pg_column_size(t.notes_doc))::text), 1, 16)
$$;

create function public.app_notes_mark(t public.app_notes) returns text
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.substr(pg_catalog.md5(pg_catalog.jsonb_populate_record(t,
      case when t.kind = 'basket' then '{"doc": null}'::jsonb else '{"doc": null, "raw_text": null}'::jsonb end)::text
    || row(pg_catalog.pg_column_size(t.doc), case when t.kind = 'basket' then null else pg_catalog.pg_column_size(t.raw_text) end)::text), 1, 16)
$$;

create function public.app_list_stamp(p_lists text[]) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with mine as (
    -- 로그인한 사람이 owner인 작업공간이 정확히 하나일 때만.
    select (pg_catalog.array_agg(m.workspace_id))[1] as id from public.app_workspace_members m
     where m.user_id = (select auth.uid()) and m.role = 'owner' having count(*) = 1
  ), marks (list, cell, mark) as (
    select 'note_folders', pg_catalog.left(t.id::text, 1), public.app_note_folders_mark(t) from public.app_note_folders t
     where 'note_folders' = any (p_lists) and t.workspace_id = (select mine.id from mine)
    union all
    select 'library_folders', pg_catalog.left(t.id::text, 1), public.app_library_folders_mark(t) from public.app_library_folders t
     where 'library_folders' = any (p_lists) and t.workspace_id = (select mine.id from mine)
    union all
    select 'library_items', pg_catalog.left(t.document_id::text, 1), public.app_library_folder_items_mark(t) from public.app_library_folder_items t
     where 'library_items' = any (p_lists) and t.workspace_id = (select mine.id from mine)
    union all
    select 'documents', pg_catalog.left(t.id::text, 1), public.app_documents_mark(t) from public.app_documents t
     where 'documents' = any (p_lists) and t.workspace_id = (select mine.id from mine)
    union all
    select 'meetings', pg_catalog.left(t.id::text, 1), public.app_meetings_mark(t) from public.app_meetings t
     where 'meetings' = any (p_lists) and t.workspace_id = (select mine.id from mine)
    union all
    select 'notes', pg_catalog.left(t.id::text, 1), public.app_notes_mark(t) from public.app_notes t
     where 'notes' = any (p_lists) and t.workspace_id = (select mine.id from mine) and t.kind = 'note'
    union all
    select 'updates', pg_catalog.left(t.id::text, 1), public.app_notes_mark(t) from public.app_notes t
     where 'updates' = any (p_lists) and t.workspace_id = (select mine.id from mine) and t.kind = 'basket'
    union all
    select 'note_links', pg_catalog.left(t.id::text, 1), public.app_record_links_mark(t) from public.app_record_links t
     where 'note_links' = any (p_lists) and t.workspace_id = (select mine.id from mine) and t.note_id is not null
    union all
    select 'spaces', pg_catalog.left(t.id::text, 1), public.app_spaces_mark(t) from public.app_spaces t
     where 'spaces' = any (p_lists) and t.workspace_id = (select mine.id from mine)
    union all
    select 'suborgs', pg_catalog.left(t.id::text, 1), public.app_suborganizations_mark(t) from public.app_suborganizations t
     where 'suborgs' = any (p_lists) and t.workspace_id = (select mine.id from mine)
  ), cells as (
    select marks.list, marks.cell, count(*) as n, pg_catalog.bit_xor(('x' || marks.mark)::bit(64)::bigint) as x from marks group by marks.list, marks.cell
  ), stamps as (
    select cells.list, pg_catalog.sum(cells.n)::bigint as n, pg_catalog.bit_xor(cells.x) as x, pg_catalog.jsonb_object_agg(cells.cell, cells.x::text) as b from cells group by cells.list
  ), asked as (
    select distinct a.list from pg_catalog.unnest(p_lists) as a (list)
     where a.list in ('note_folders', 'library_folders', 'library_items', 'documents', 'meetings', 'notes', 'updates', 'note_links', 'spaces', 'suborgs')
  )
  select coalesce(pg_catalog.jsonb_object_agg(asked.list, pg_catalog.jsonb_build_object('n', coalesce(stamps.n, 0), 'x', coalesce(stamps.x, 0)::text, 'b', coalesce(stamps.b, '{}'::jsonb))), '{}'::jsonb)
    from asked join mine on true left join stamps on stamps.list = asked.list
$$;

revoke all on function public.app_note_folders_mark(public.app_note_folders) from public, anon, authenticated, service_role;
revoke all on function public.app_library_folders_mark(public.app_library_folders) from public, anon, authenticated, service_role;
revoke all on function public.app_library_folder_items_mark(public.app_library_folder_items) from public, anon, authenticated, service_role;
revoke all on function public.app_documents_mark(public.app_documents) from public, anon, authenticated, service_role;
revoke all on function public.app_meetings_mark(public.app_meetings) from public, anon, authenticated, service_role;
revoke all on function public.app_notes_mark(public.app_notes) from public, anon, authenticated, service_role;
revoke all on function public.app_record_links_mark(public.app_record_links) from public, anon, authenticated, service_role;
revoke all on function public.app_spaces_mark(public.app_spaces) from public, anon, authenticated, service_role;
revoke all on function public.app_suborganizations_mark(public.app_suborganizations) from public, anon, authenticated, service_role;
revoke all on function public.app_list_stamp(text[]) from public, anon, authenticated, service_role;
grant execute on function public.app_note_folders_mark(public.app_note_folders) to authenticated;
grant execute on function public.app_library_folders_mark(public.app_library_folders) to authenticated;
grant execute on function public.app_library_folder_items_mark(public.app_library_folder_items) to authenticated;
grant execute on function public.app_documents_mark(public.app_documents) to authenticated;
grant execute on function public.app_meetings_mark(public.app_meetings) to authenticated;
grant execute on function public.app_notes_mark(public.app_notes) to authenticated;
grant execute on function public.app_record_links_mark(public.app_record_links) to authenticated;
grant execute on function public.app_spaces_mark(public.app_spaces) to authenticated;
grant execute on function public.app_suborganizations_mark(public.app_suborganizations) to authenticated;
grant execute on function public.app_list_stamp(text[]) to authenticated;

-- 사후 확인: 열 함수 모두 INVOKER·STABLE·search_path 빈칸·authenticated만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_documents_mark', 'app_library_folder_items_mark', 'app_library_folders_mark', 'app_meetings_mark', 'app_note_folders_mark', 'app_notes_mark', 'app_record_links_mark', 'app_spaces_mark', 'app_suborganizations_mark', 'app_list_stamp')
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')
        and coalesce(proacl::text, '=X') !~ '(^|[{,])(anon|service_role)?=') <> 10
     or (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_documents_mark', 'app_library_folder_items_mark', 'app_library_folders_mark', 'app_meetings_mark', 'app_note_folders_mark', 'app_notes_mark', 'app_record_links_mark', 'app_spaces_mark', 'app_suborganizations_mark', 'app_list_stamp')) <> 10 then
    raise exception 'LIST_MARKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261224200000', 'list_marks', array['List change stamps (request 4954): nine computed-column functions public.<table>_mark(table row) = first 16 hex of md5 over the whole row (large text columns by stored size) and public.app_list_stamp(text[]) = row count, XOR of marks and XOR per first key character for ten fixed lists in the single workspace the caller owns. STABLE, SECURITY INVOKER, empty search_path, execute for authenticated only. No table, column, index, table grant, policy, RLS, trigger or row change.']);
commit;
