begin;
-- 20261223200000_cloud_list_page의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 새로 만든 읽기 함수 둘과 기록 1행만 지운다.
-- 순서: 화면은 그대로 두어도 된다 — 함수가 없다는 답을 받으면 지금까지의 길(app_cloud_list, 앞 5,000개)로 저절로 읽는다.
-- 표·칸·색인·정책·기존 함수·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_cloud_names_in(text, text, text[]);
drop function if exists public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text);
delete from supabase_migrations.schema_migrations where version = '20261223200000' and name = 'cloud_list_page';
commit;
