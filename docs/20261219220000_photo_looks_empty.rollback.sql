begin;
-- 20261219220000_photo_looks_empty의 짝 되돌리기. 기록 1행만 지운다. 비운 줄은 되살리지 않는다 — 같은 숫자가 본인 드라이브 '사진 뜻 숫자' 폴더와 폰 사본에 있고,
-- 꼭 DB에 다시 필요하면 DB 전체 백업(docs/ops-db-backup-setup.md)에서 이 표만 꺼낸다.
set local lock_timeout = '5s';
delete from supabase_migrations.schema_migrations where version = '20261219220000' and name = 'photo_looks_empty';
commit;
