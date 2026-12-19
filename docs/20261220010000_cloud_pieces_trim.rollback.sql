begin;
-- 20261220010000_cloud_pieces_trim의 짝 되돌리기. SQL Editor(폰 경로 C) 전용. 지운 줄은 사본이 없고, 드라이브를 다시 훑으면 되살아난다.
-- ★ 먼저 Edge cloud-files를 이전 판(규칙이 없는 커밋)으로 다시 배포한다 ★ 새 판이면 다시 훑어도 조각은 빠진 채다.
-- 이 SQL은 수집 폴더가 있는 작업공간의 구글 맞추기를 '처음부터'로 돌리고 기록 1행을 지운다. 그 뒤 파일 화면을 열어 두면 이어서 훑는다(수십 분, DB가 다시 커짐).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
update public.app_cloud_sync s set cursor = null, next_page = null, scan_started_at = null, index_done_at = null, updated_at = now()
 where s.source = 'gd' and exists (select 1 from public.app_cloud_items h where h.workspace_id = s.workspace_id and h.source = 'gd' and h.is_folder and h.name = 'messages')
   and exists (select 1 from supabase_migrations.schema_migrations where version = '20261220010000' and name = 'cloud_pieces_trim');
delete from supabase_migrations.schema_migrations where version = '20261220010000' and name = 'cloud_pieces_trim';
commit;
