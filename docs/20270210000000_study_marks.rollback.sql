begin;
-- 20270210000000_study_marks의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: 두 표의 종류 검사를 앞 판 문구로, 이번 기록 1행. 줄은 지우지 않는다.
-- 공부 글에 남긴 형광펜·밑줄·댓글이 하나라도 있으면 멈춘다(줄 수만 본다, 내용은 읽지 않는다). 지워도 되는지는 사용자가 정한 뒤에 다시 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

lock table public.app_news_highlights, public.app_memos in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270210000000' and name = 'study_marks') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_news_highlights') and conname = 'app_news_highlights_type_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''brief''' and pg_get_constraintdef(oid) ~ '''study''') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_memos') and conname = 'app_memos_target_type_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''record_link''' and pg_get_constraintdef(oid) ~ '''study''') <> 1 then
    raise exception 'STUDY_MARKS_ROLLBACK_BLOCKED: migration record or check differs';
  end if;
  if exists (select 1 from public.app_news_highlights where source_type = 'study') or exists (select 1 from public.app_memos where target_type = 'study') then
    raise exception 'STUDY_MARKS_ROLLBACK_BLOCKED: rows exist';
  end if;
end
$$;

alter table public.app_news_highlights drop constraint app_news_highlights_type_check;
alter table public.app_news_highlights add constraint app_news_highlights_type_check
  check (source_type in ('news', 'outside', 'telegram', 'note', 'reading', 'brief'));
alter table public.app_memos drop constraint app_memos_target_type_check;
alter table public.app_memos add constraint app_memos_target_type_check
  check (target_type in ('note', 'news', 'outside', 'reading', 'brief', 'document', 'meeting', 'org_record', 'telegram', 'record_link'));
delete from supabase_migrations.schema_migrations where version = '20270210000000' and name = 'study_marks';
commit;
