begin;
-- 20270204000000_note_share_marks의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C). 새 함수, 새 칸 둘(그 칸 권한 포함), 이번 기록 1행만 지운다.
-- 지우면: 켜 둔 링크의 형광펜·댓글 공유가 모두 꺼진 것과 같아진다(받는 화면은 글만 — 지금과 같은 모양). 링크·노트·형광펜·댓글 자체는 그대로다.
-- 순서: Edge(share-page-read)와 화면을 먼저 되돌리지 않아도 된다 — 함수가 없으면 Edge는 표시 없이 글만 돌려주고, 칸이 없으면 화면은 고르는 칸을 흐리게만 둔다.
-- 다시 적용하면 칸은 모두 false로 새로 생긴다(되돌리기 전에 켜 둔 값은 남지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270204000000' and name = 'note_share_marks') <> 1 then
    raise exception 'NOTE_SHARE_MARKS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_note_share_marks(uuid);
alter table public.app_note_share_pages drop column share_highlights;
alter table public.app_note_share_pages drop column share_comments;
delete from supabase_migrations.schema_migrations where version = '20270204000000' and name = 'note_share_marks';
commit;
