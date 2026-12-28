begin;
-- 20270102010000_list_marks_stored의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 통째로 실행한다.
-- 무엇: 줄 지문 함수 아홉을 앞 판(20261224200000 — 줄의 모든 칸으로 계산) 본문으로 되돌리고, 트리거 아홉·트리거 함수·칸 아홉·기록 1행을 지운다.
-- 순서: 화면·서버는 그대로 두어도 된다. 되돌린 직후에는 모든 지문이 달라지므로 열려 있던 화면은 목록을 한 번 다시 받는다. 판을 묻는 답은 다시 예전 속도가 된다.
-- 줄 값·정책·권한·색인·app_list_stamp는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다. 칸을 지워도 표가 차지한 자리는 바로 줄지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create or replace function public.app_note_folders_mark(t public.app_note_folders) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;
create or replace function public.app_library_folders_mark(t public.app_library_folders) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;
create or replace function public.app_library_folder_items_mark(t public.app_library_folder_items) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;
create or replace function public.app_record_links_mark(t public.app_record_links) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;
create or replace function public.app_spaces_mark(t public.app_spaces) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;
create or replace function public.app_suborganizations_mark(t public.app_suborganizations) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.substr(pg_catalog.md5(t::text), 1, 16) $$;
create or replace function public.app_documents_mark(t public.app_documents) returns text
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.substr(pg_catalog.md5(pg_catalog.jsonb_populate_record(t, '{"extracted_text": null}'::jsonb)::text
    || row(pg_catalog.pg_column_size(t.extracted_text))::text), 1, 16)
$$;
create or replace function public.app_meetings_mark(t public.app_meetings) returns text
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.substr(pg_catalog.md5(pg_catalog.jsonb_populate_record(t, '{"transcript_text": null, "transcript_doc": null, "notes_doc": null}'::jsonb)::text
    || row(pg_catalog.pg_column_size(t.transcript_text), pg_catalog.pg_column_size(t.transcript_doc), pg_catalog.pg_column_size(t.notes_doc))::text), 1, 16)
$$;
create or replace function public.app_notes_mark(t public.app_notes) returns text
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.substr(pg_catalog.md5(pg_catalog.jsonb_populate_record(t,
      case when t.kind = 'basket' then '{"doc": null}'::jsonb else '{"doc": null, "raw_text": null}'::jsonb end)::text
    || row(pg_catalog.pg_column_size(t.doc), case when t.kind = 'basket' then null else pg_catalog.pg_column_size(t.raw_text) end)::text), 1, 16)
$$;
drop trigger if exists zz_app_list_mark on public.app_note_folders;
drop trigger if exists zz_app_list_mark on public.app_library_folders;
drop trigger if exists zz_app_list_mark on public.app_library_folder_items;
drop trigger if exists zz_app_list_mark on public.app_documents;
drop trigger if exists zz_app_list_mark on public.app_meetings;
drop trigger if exists zz_app_list_mark on public.app_notes;
drop trigger if exists zz_app_list_mark on public.app_record_links;
drop trigger if exists zz_app_list_mark on public.app_spaces;
drop trigger if exists zz_app_list_mark on public.app_suborganizations;
drop function if exists private.app_list_mark_touch();
alter table public.app_note_folders drop column if exists list_mark;
alter table public.app_library_folders drop column if exists list_mark;
alter table public.app_library_folder_items drop column if exists list_mark;
alter table public.app_documents drop column if exists list_mark;
alter table public.app_meetings drop column if exists list_mark;
alter table public.app_notes drop column if exists list_mark;
alter table public.app_record_links drop column if exists list_mark;
alter table public.app_spaces drop column if exists list_mark;
alter table public.app_suborganizations drop column if exists list_mark;
delete from supabase_migrations.schema_migrations where version = '20270102010000' and name = 'list_marks_stored';
commit;
