begin;
-- 20261227040000_note_embed_keep_text의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 트리거 지우기는 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 노트 표의 트리거 app_note_embed_keep_text, 그 함수, 기록 1행. 노트 글·다른 트리거·정책·권한은 그대로다.
-- 지운 뒤: 글자만 다시 쓰는 저장(AI 연결의 노트 고치기·자료 요약 노트 다시 만들기)이 넣은 기록이 든 노트의 그 칸을 다시 잃는다(연결 줄과 원본 기록은 남는다). 이미 다시 만든 본문은 그대로 둔다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261227040000' and name = 'note_embed_keep_text') <> 1 then
    raise exception 'NOTE_EMBED_KEEP_TEXT_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop trigger if exists app_note_embed_keep_text on public.app_notes;
drop function if exists private.app_note_embed_keep_text();
delete from supabase_migrations.schema_migrations where version = '20261227040000' and name = 'note_embed_keep_text';
commit;
