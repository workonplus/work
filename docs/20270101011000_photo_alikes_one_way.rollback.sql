begin;
-- 20270101011000_photo_alikes_one_way의 짝 되돌리기. SQL Editor(폰 경로 C) 전용. 트리거와 함수, 기록 1행을 지운다(다시 두 줄씩 들어옴).
-- 지운 옛 줄은 되살리지 않는다 — 같은 짝의 다른 한 줄이 남아 있고 화면과 데일리룩 함수는 양쪽을 다 찾아 결과가 같다.
-- 앞 파일 20270101010000_day_looks_both_ways는 되돌리지 않는다(한 방향만 읽는 판으로 가면 줄어든 짝에서 후보가 빠진다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop trigger if exists app_photo_alikes_one_way on public.app_photo_alikes;
drop function if exists private.app_photo_alikes_one_way();
delete from supabase_migrations.schema_migrations where version = '20270101011000' and name = 'photo_alikes_one_way';
commit;
