begin;
-- 20270130000000_library_drive_state의 짝 되돌리기. 먼저 Edge 함수 library-files·workspace-drive를 이전 운영 소스로 되돌린다.
-- 새 칸을 지운다. 잃는 것은 '바뀐 것 목록을 어디까지 읽었는지'와 드라이브를 따라 휴지통에 넣은 번호뿐이다(자료·폴더·드라이브 파일은 그대로).
--   칸이 없으면 서버는 전처럼 자료실 나무를 훑는 길로 돈다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270130000000' and name = 'library_drive_state') <> 1 then
    raise exception 'LIBRARY_DRIVE_STATE_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

alter table public.app_drive_settings drop constraint app_drive_settings_library_drive_state_check;
alter table public.app_drive_settings drop column library_drive_state;

delete from supabase_migrations.schema_migrations where version = '20270130000000' and name = 'library_drive_state';
commit;
