begin;
-- 20261220110000_note_timeline_pieces의 짝 되돌리기(SQL Editor 새 쿼리 창 — 폰 경로 C 가능).
-- 화면은 칸이 없어도 옛 방식(코멘트 + 사진)으로 돌아가므로 앱을 먼저 되돌리지 않아도 된다.
-- 사라지는 것: 조각 순서, 사진마다 붙은 설명의 자리, 기록에 넣은 영상의 이음. 글은 memo에, 사진은 photo_files에 그대로 남고 영상 원본은 Drive와 노트 첨부에 남는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261220110000' and name = 'note_timeline_pieces') <> 1 then
    raise exception 'NOTE_TIMELINE_PIECES_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

revoke insert (pieces) on table public.app_note_timeline from authenticated;
revoke update (pieces) on table public.app_note_timeline from authenticated;
alter table public.app_note_timeline drop constraint app_note_timeline_pieces_check;
alter table public.app_note_timeline drop column pieces;
delete from supabase_migrations.schema_migrations where version = '20261220110000' and name = 'note_timeline_pieces';
commit;
