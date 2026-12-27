begin;
-- 20261227020000_library_auto_asks의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 새로 만든 읽기 함수 둘과 기록 1행만 지운다.
-- 순서: Edge library-files를 앞 커밋으로 먼저 되돌리는 것이 좋다. 먼저 지워도 새 Edge 함수는 옛 읽기 길(전부 읽기)로 저절로 간다.
-- 표·칸·색인·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_library_auto_known(uuid, text[]);
drop function if exists public.app_library_auto_spots(uuid, jsonb, jsonb);
delete from supabase_migrations.schema_migrations where version = '20261227020000' and name = 'library_auto_asks';
commit;
