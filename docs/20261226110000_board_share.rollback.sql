begin;
-- 20261226110000_board_share의 짝 되돌리기. 새 함수(app_board_share_seen)와 새 표(app_board_share_pages)를 지우고 이번 기록 1행만 지운다.
-- 공유 중인 보드(보드가 있고 사본이 있는 줄 — 보드를 지운 줄은 이미 404라 세지 않는다)가 하나라도 있으면 멈춘다(보낸 링크가 몰래 빈 페이지가 되지 않게). 그런 경우 먼저 화면을 되돌리고,
-- 그 공유를 어떻게 할지 사용자가 정한 뒤 다시 계획한다. 공유 페이지·링크·보드 표의 칸·권한·정책·자료에는 손대지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261226110000' and name = 'board_share') <> 1 then
    raise exception 'BOARD_SHARE_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_board_share_pages where board_id is not null and snapshot is not null) then
    raise exception 'BOARD_SHARE_ROLLBACK_BLOCKED: shared boards exist; decide them first';
  end if;
end
$$;

drop function public.app_board_share_seen(uuid);
drop table public.app_board_share_pages;

delete from supabase_migrations.schema_migrations
  where version = '20261226110000' and name = 'board_share';
commit;
