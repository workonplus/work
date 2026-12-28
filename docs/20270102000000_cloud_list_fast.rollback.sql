begin;
-- 20270102000000_cloud_list_fast의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 통째로 실행한다.
-- 무엇: 새 본문의 app_cloud_list_page를 지우고, 그대로 남겨 둔 예전 본문(app_cloud_list_page_plain)의 이름을 되돌린다. 새 색인·새 칸 넷·도우미 함수·기록 1행을 지운다.
-- 순서: 화면·서버는 그대로 두어도 된다(함수 이름·인자·답이 같다). 되돌린 뒤에는 큰 폴더가 다시 예전 속도로 열린다.
-- 주의: 칸을 지워도 표가 차지한 자리는 바로 줄지 않는다(뒤에 쓰는 줄이 그 자리를 다시 쓴다). 줄 값·정책·권한·기존 색인은 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
-- 예전 본문 함수가 없으면(이미 되돌렸으면) 이름 바꾸기에서 멈추고 전부 취소된다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text);
alter function public.app_cloud_list_page_plain(text, text, text, boolean, integer, integer, text, text) rename to app_cloud_list_page;
drop index if exists public.app_cloud_items_list_idx;
alter table public.app_cloud_items drop column if exists list_key, drop column if exists list_grp, drop column if exists list_at, drop column if exists list_mark;
drop function if exists public.app_cloud_name_key(text);
delete from supabase_migrations.schema_migrations where version = '20270102000000' and name = 'cloud_list_fast';
commit;
