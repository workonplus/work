begin;
-- 20261223150000_onedrive_index_reads의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 새로 만든 읽기 함수 다섯과 기록 1행만 지운다.
-- 순서: Edge onedrive-photos를 앞 커밋으로 먼저 되돌리는 것이 좋다. 먼저 지워도 새 Edge 함수는 옛 읽기 길로 저절로 간다(사진 화면은 그대로).
-- 표·칸·색인·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_onedrive_recent(uuid, text, boolean, text, text, timestamptz, text, integer);
drop function if exists public.app_onedrive_month_rows(uuid, text, boolean, date, text, boolean);
drop function if exists public.app_onedrive_months(uuid, text, boolean, text, boolean);
drop function if exists public.app_onedrive_folder_counts(uuid);
drop function if exists public.app_onedrive_visible_folders(uuid, text, boolean);
delete from supabase_migrations.schema_migrations where version = '20261223150000' and name = 'onedrive_index_reads';
commit;
