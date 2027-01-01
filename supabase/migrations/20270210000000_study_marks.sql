begin;
-- STUDY-TAB 공부 글에 형광펜·밑줄·댓글(설계 docs/design/study-tab.md 2-4절). '생활 › 공부' 칸에서 읽는 글(이야기·푸는 법·해설·외울 문장)에
-- 노트와 같은 고르기 줄로 칠하고 댓글을 남길 수 있게, 이미 있는 두 표의 종류 검사에 'study' 하나씩을 더한다. 새 저장소를 만들지 않는다.
-- 바꾸는 것(기존 검사 둘 — 새 표·칸·함수·색인·권한·정책 없음):
--   public.app_news_highlights의 app_news_highlights_type_check: 종류(source_type)에 'study'.
--   public.app_memos의 app_memos_target_type_check: 대상 종류(target_type)에 'study'.
--   대상 번호(source_id·target_id)는 공부 글마다 정해진 번호다(과목·갈래·번호·부분을 적은 것, app/study-model.mjs studyId). 외래 키는 두지 않는다(20261108070000·20261125030000과 같음).
-- 앞 단계: 20261125010000_news_highlights_brief, 20261127030000_memos_record_link의 기록이 있어야 한다(없거나 검사가 앞 판과 다르면 멈춘다).
-- 기존 행: 한 줄도 바꾸지 않는다. 권한: RLS·정책·표 권한·칸 권한 그대로(작업공간 주인만, anon·PUBLIC·service_role 없음).
-- 화면보다 먼저 적용한다. 화면이 먼저 나가면 공부 글의 칠하기·댓글 저장만 거절되고(한 줄 안내) 다른 화면의 밑줄·댓글은 그대로다.
-- 짝: docs/20270210000000_study_marks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 확인과 바꾸기 사이에 다른 저장이 끼어들지 않게 쓰기만 잠근다(읽기는 그대로).
lock table public.app_news_highlights, public.app_memos in share row exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270210000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261125010000' and name = 'news_highlights_brief') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261127030000' and name = 'memos_record_link') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_news_highlights') and conname = 'app_news_highlights_type_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''brief''' and pg_get_constraintdef(oid) !~ '''study''') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_memos') and conname = 'app_memos_target_type_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''record_link''' and pg_get_constraintdef(oid) !~ '''study''') <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_news_highlights'))
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_memos'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) <> 4 then
    raise exception 'STUDY_MARKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_news_highlights drop constraint app_news_highlights_type_check;
alter table public.app_news_highlights add constraint app_news_highlights_type_check
  check (source_type in ('news', 'outside', 'telegram', 'note', 'reading', 'brief', 'study'));
alter table public.app_memos drop constraint app_memos_target_type_check;
alter table public.app_memos add constraint app_memos_target_type_check
  check (target_type in ('note', 'news', 'outside', 'reading', 'brief', 'document', 'meeting', 'org_record', 'telegram', 'record_link', 'study'));

-- 사후 확인: 검사 둘만 바뀌고 권한·정책 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_constraint where conrelid = to_regclass('public.app_news_highlights') and conname = 'app_news_highlights_type_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''brief''' and pg_get_constraintdef(oid) ~ '''study''') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_memos') and conname = 'app_memos_target_type_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''record_link''' and pg_get_constraintdef(oid) ~ '''study''') <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_news_highlights'))
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_memos'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_memos')) <> 4
     or has_table_privilege('anon', 'public.app_news_highlights', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_news_highlights', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('anon', 'public.app_memos', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_memos', 'select,insert,update,delete,truncate,references,trigger')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'source_type', 'update')
     or has_column_privilege('authenticated', 'public.app_memos', 'target_type', 'update') then
    raise exception 'STUDY_MARKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270210000000', 'study_marks', array['STUDY-TAB marks: app_news_highlights_type_check and app_memos_target_type_check each accept one more kind, study. Requires 20261125010000 news_highlights_brief and 20261127030000 memos_record_link. No new table/column/function/index/grant/policy, no row change, no anon/PUBLIC/service_role.']);
commit;
