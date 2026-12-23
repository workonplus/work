begin;
-- 20261224200000_list_marks의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 새로 만든 읽기 함수 열과 기록 1행만 지운다.
-- 순서: 앱(Pages)을 앞 커밋으로 먼저 되돌리는 것이 좋다. 먼저 지워도 새 앱은 목록을 예전처럼 통째로 읽는다(느려질 뿐 틀리지 않는다).
-- 표·칸·색인·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_list_stamp(text[]);
drop function if exists public.app_suborganizations_mark(public.app_suborganizations);
drop function if exists public.app_spaces_mark(public.app_spaces);
drop function if exists public.app_record_links_mark(public.app_record_links);
drop function if exists public.app_notes_mark(public.app_notes);
drop function if exists public.app_meetings_mark(public.app_meetings);
drop function if exists public.app_documents_mark(public.app_documents);
drop function if exists public.app_library_folder_items_mark(public.app_library_folder_items);
drop function if exists public.app_library_folders_mark(public.app_library_folders);
drop function if exists public.app_note_folders_mark(public.app_note_folders);
delete from supabase_migrations.schema_migrations where version = '20261224200000' and name = 'list_marks';
commit;
