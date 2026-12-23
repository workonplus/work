begin;
-- 20261224100000_note_embed_read의 짝 되돌리기(SQL Editor·폰 경로 C 전용: DEFINER 도우미가 있어 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 새 함수 셋과 기록 1행. 표·정책·권한·행은 이 migration이 바꾸지 않아 되돌릴 것이 없다.
-- 화면이 이 함수를 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌린다(안 그러면 넣은 기록 칸이 '읽지 못했어요'로 보인다 — 노트 글 자체는 그대로).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261224100000' and name = 'note_embed_read') <> 1 then
    raise exception 'NOTE_EMBED_READ_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function if exists public.app_embed_read(jsonb);
drop function if exists public.app_embed_pick(text, text);
drop function if exists private.app_embed_hidden(text, uuid);
delete from supabase_migrations.schema_migrations where version = '20261224100000' and name = 'note_embed_read';
commit;
