begin;
-- 요청(목록 화면이 느림): 목록이 바뀌었는지 묻는 답(app_list_stamp)과 줄 지문을 가볍게. 앞 작업 20261224200000_list_marks의 뒤.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: DB만. 화면·서버 함수는 고치지 않는다(지문 칸 이름·판 함수 이름·인자·답의 모양이 같다).
--
-- 지금: 줄 지문 = 줄의 모든 칸을 글자로 이은 것의 md5. 읽을 때마다 줄마다 계산하고, 줄을 통째로 넘기느라 따로 보관된 큰 글(자료의 추출 글·노트 글·회의 기록)까지 매번 꺼내 온다
--   (로컬: 자료 4,700줄의 판 96ms 가운데 대부분. 운영: 조용할 때 0.3초, 처음 1.5초, 다른 읽기와 겹치면 4.7초).
-- 무엇:
--  1) 목록 표 아홉에 칸 list_mark(글자, 빈 값 허용)를 더한다. 표를 다시 쓰지 않는다(칸만 더하는 일은 바로 끝난다. 옛 줄은 빈 값 그대로 둔다).
--  2) 트리거 zz_app_list_mark(줄 넣기·고치기 앞, 줄마다): 그 줄의 list_mark를 새 무작위 16글자로 바꾼다. 누가 어떤 길로 쓰든(화면·서버·SQL·딸린 고치기) 돈다.
--     이름이 zz_로 시작하는 까닭: 같은 표의 다른 '앞' 트리거가 모두 끝난 뒤 맨 마지막에 돈다(다른 트리거의 견주기에 끼어들지 않는다).
--     복제 모드(session_replication_role = replica)에서도 돌도록 ALWAYS로 켠다.
--  3) 줄 지문 함수 아홉 <표>_mark를 바꾼다: 저장된 list_mark를 그대로 준다. 이 migration 뒤로 한 번도 쓰이지 않은 줄(빈 값)은 열쇠(id)의 md5 앞 16글자 — 줄마다 다르고, 안 바뀐 줄이니 그대로다.
--     본문에 SET을 두지 않는다: SET이 있으면 DB가 이 함수를 질의 안에 펼치지 못해 줄을 통째로 넘기고, 그때 큰 글을 다시 꺼내 온다(이 migration의 뜻이 없어진다).
--     본문은 pg_catalog 함수만 이름째 부르고 연산자를 쓰지 않아 search_path와 무관하다.
--  4) 판 함수 app_list_stamp는 건드리지 않는다(지문 함수를 부르므로 저절로 가벼워진다).
-- 뜻의 바뀜: 지문은 '줄 내용의 요약'에서 '줄이 쓰일 때마다 바뀌는 표'가 된다.
--   · 줄이 하나라도 쓰이면 지문과 판이 달라진다(같은 값으로 고쳐 써도 달라진다 — 화면은 그 줄을 한 번 더 받을 뿐이다).
--   · 큰 글 칸도 이제 빠짐없이 잡는다(전에는 크기로만 보아 같은 길이로 고치면 지문이 같았다).
--   · 값을 되돌려도 앞 지문으로 돌아가지 않는다.
--   · 적용 직후에는 모든 지문이 달라지므로 열려 있던 화면은 목록을 한 번 다시 받는다.
-- 권한: 지문 함수 아홉은 전과 같이 SECURITY INVOKER·authenticated만 실행. 트리거 함수는 누구에게도 실행권을 주지 않는다(트리거로만 돈다).
--   새 칸은 표의 기존 정책·기존 권한 아래에 있다. 화면이 list_mark에 값을 보내도 트리거가 덮어쓴다. 정책·RLS·표 권한 변경 없음.
-- 주의(뒤 작업): 이 표들의 값을 migration으로 바꿀 때는 UPDATE로 한다(트리거가 지문을 바꾼다). ALTER TABLE로 값을 바꾸면(칸 종류 바꾸기 등) 지문이 그대로 남는다.
-- 안 하는 것: 줄 값 변경·옛 줄 채우기·색인·정책·RLS·표 권한·app_list_stamp 변경 없음.
-- 짝: docs/20270102010000_list_marks_stored.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270102010000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261224200000' and name = 'list_marks') <> 1
     or (select count(*) from pg_proc p join (values
         ('app_note_folders_mark', 'd91720fdedb1cfcc61969d23d365aaf6'),
         ('app_library_folders_mark', 'd91720fdedb1cfcc61969d23d365aaf6'),
         ('app_library_folder_items_mark', 'd91720fdedb1cfcc61969d23d365aaf6'),
         ('app_documents_mark', '2e24b8107778c3df0aa7dc6a0d3f092b'),
         ('app_meetings_mark', '15a2ac637d657771d813fe1eaf89a9fb'),
         ('app_notes_mark', '5ab9e9850650ca412a4ce5aa99574b8a'),
         ('app_record_links_mark', 'd91720fdedb1cfcc61969d23d365aaf6'),
         ('app_spaces_mark', 'd91720fdedb1cfcc61969d23d365aaf6'),
         ('app_suborganizations_mark', 'd91720fdedb1cfcc61969d23d365aaf6')) v(n, m) on p.proname = v.n and md5(p.prosrc) = v.m
          where p.pronamespace = 'public'::regnamespace and not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']) <> 9
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_list_stamp(text[])') and md5(prosrc) = '0ac1a0756482175a37d4479bf89c003c') <> 1
     or to_regprocedure('private.app_list_mark_touch()') is not null
     or exists (select 1 from pg_trigger where tgname = 'zz_app_list_mark')
     or (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
          and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')) <> 9
     or exists (select 1 from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attname = 'list_mark' and not a.attisdropped
          and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')) then
    raise exception 'LIST_MARKS_STORED_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function private.app_list_mark_touch()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.list_mark := pg_catalog.substr(pg_catalog.md5(pg_catalog.gen_random_uuid()::text), 1, 16);
  return new;
end
$$;
revoke all on function private.app_list_mark_touch() from public, anon, authenticated, service_role;

alter table public.app_note_folders add column list_mark text;
alter table public.app_library_folders add column list_mark text;
alter table public.app_library_folder_items add column list_mark text;
alter table public.app_documents add column list_mark text;
alter table public.app_meetings add column list_mark text;
alter table public.app_notes add column list_mark text;
alter table public.app_record_links add column list_mark text;
alter table public.app_spaces add column list_mark text;
alter table public.app_suborganizations add column list_mark text;

create trigger zz_app_list_mark before insert or update on public.app_note_folders for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_library_folders for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_library_folder_items for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_documents for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_meetings for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_notes for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_record_links for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_spaces for each row execute function private.app_list_mark_touch();
create trigger zz_app_list_mark before insert or update on public.app_suborganizations for each row execute function private.app_list_mark_touch();

alter table public.app_note_folders enable always trigger zz_app_list_mark;
alter table public.app_library_folders enable always trigger zz_app_list_mark;
alter table public.app_library_folder_items enable always trigger zz_app_list_mark;
alter table public.app_documents enable always trigger zz_app_list_mark;
alter table public.app_meetings enable always trigger zz_app_list_mark;
alter table public.app_notes enable always trigger zz_app_list_mark;
alter table public.app_record_links enable always trigger zz_app_list_mark;
alter table public.app_spaces enable always trigger zz_app_list_mark;
alter table public.app_suborganizations enable always trigger zz_app_list_mark;

create or replace function public.app_note_folders_mark(t public.app_note_folders) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_library_folders_mark(t public.app_library_folders) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_library_folder_items_mark(t public.app_library_folder_items) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.document_id::text), 1, 16)) $$;

create or replace function public.app_documents_mark(t public.app_documents) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_meetings_mark(t public.app_meetings) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_notes_mark(t public.app_notes) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_record_links_mark(t public.app_record_links) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_spaces_mark(t public.app_spaces) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

create or replace function public.app_suborganizations_mark(t public.app_suborganizations) returns text
language sql stable security invoker
as $$ select coalesce(t.list_mark, pg_catalog.substr(pg_catalog.md5(t.id::text), 1, 16)) $$;

revoke all on function public.app_note_folders_mark(public.app_note_folders) from public, anon, authenticated, service_role;
revoke all on function public.app_library_folders_mark(public.app_library_folders) from public, anon, authenticated, service_role;
revoke all on function public.app_library_folder_items_mark(public.app_library_folder_items) from public, anon, authenticated, service_role;
revoke all on function public.app_documents_mark(public.app_documents) from public, anon, authenticated, service_role;
revoke all on function public.app_meetings_mark(public.app_meetings) from public, anon, authenticated, service_role;
revoke all on function public.app_notes_mark(public.app_notes) from public, anon, authenticated, service_role;
revoke all on function public.app_record_links_mark(public.app_record_links) from public, anon, authenticated, service_role;
revoke all on function public.app_spaces_mark(public.app_spaces) from public, anon, authenticated, service_role;
revoke all on function public.app_suborganizations_mark(public.app_suborganizations) from public, anon, authenticated, service_role;
grant execute on function public.app_note_folders_mark(public.app_note_folders) to authenticated;
grant execute on function public.app_library_folders_mark(public.app_library_folders) to authenticated;
grant execute on function public.app_library_folder_items_mark(public.app_library_folder_items) to authenticated;
grant execute on function public.app_documents_mark(public.app_documents) to authenticated;
grant execute on function public.app_meetings_mark(public.app_meetings) to authenticated;
grant execute on function public.app_notes_mark(public.app_notes) to authenticated;
grant execute on function public.app_record_links_mark(public.app_record_links) to authenticated;
grant execute on function public.app_spaces_mark(public.app_spaces) to authenticated;
grant execute on function public.app_suborganizations_mark(public.app_suborganizations) to authenticated;

-- 사후 확인: 지문 함수 아홉 INVOKER·STABLE·SET 없음·authenticated만 실행, 트리거 아홉 ALWAYS, 칸 아홉, 트리거 함수는 API 역할 실행 없음. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_note_folders_mark', 'app_library_folders_mark', 'app_library_folder_items_mark', 'app_documents_mark', 'app_meetings_mark', 'app_notes_mark', 'app_record_links_mark', 'app_spaces_mark', 'app_suborganizations_mark')
        and not prosecdef and provolatile = 's' and proconfig is null and prolang = (select oid from pg_language where lanname = 'sql')
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')
        and coalesce(proacl::text, '=X') !~ '(^|[{,])(anon|service_role)?=') <> 9
     or (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_note_folders_mark', 'app_library_folders_mark', 'app_library_folder_items_mark', 'app_documents_mark', 'app_meetings_mark', 'app_notes_mark', 'app_record_links_mark', 'app_spaces_mark', 'app_suborganizations_mark')) <> 9
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_list_mark_touch()') and not prosecdef and proconfig = array['search_path=""']
        and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute') and coalesce(proacl::text, '=X') !~ '(^|[{,])(anon|authenticated|service_role)?=') <> 1
     or (select count(*) from pg_trigger g join pg_class c on c.oid = g.tgrelid
          where g.tgname = 'zz_app_list_mark' and g.tgenabled = 'A' and not g.tgisinternal and g.tgfoid = to_regprocedure('private.app_list_mark_touch()')
            and c.relnamespace = 'public'::regnamespace and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')) <> 9
     or (select count(*) from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attname = 'list_mark' and not a.attisdropped
          and a.atttypid = 'text'::regtype and not a.attnotnull and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')) <> 9
     or (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
          and c.relname in ('app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_record_links', 'app_spaces', 'app_suborganizations')) <> 9
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_list_stamp(text[])') and md5(prosrc) = '0ac1a0756482175a37d4479bf89c003c') <> 1 then
    raise exception 'LIST_MARKS_STORED_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270102010000', 'list_marks_stored', array['List row marks stored at write time: nullable text column list_mark on the nine list tables, BEFORE INSERT OR UPDATE row trigger zz_app_list_mark (ENABLE ALWAYS) setting a fresh random 16 hex mark on every write, nine public.<table>_mark(table row) functions replaced to return the stored mark (key md5 for rows not written since) as inlinable SQL without SET; app_list_stamp unchanged. SECURITY INVOKER, execute for authenticated only, trigger function not executable by API roles. No table rewrite, backfill, index, policy, RLS, table grant or row value change.']);
commit;
