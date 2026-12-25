begin;
-- 20261229140000_diary_tags의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 삭제는 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 읽기 함수 둘과 기록 1행만 지운다. 표·자료는 그대로다. 화면 PR이 들어간 뒤라면 화면 PR을 먼저 되돌린다(아니면 태그 거르기가 '못 불러왔어요'만 보인다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229140000' and name = 'diary_tags') <> 1 then
    raise exception 'DIARY_TAGS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;
drop function public.app_diary_short_rows(uuid, date[]);
drop function public.app_diary_tag_words(uuid);
delete from supabase_migrations.schema_migrations where version = '20261229140000' and name = 'diary_tags';
commit;
