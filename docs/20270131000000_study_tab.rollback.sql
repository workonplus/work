begin;
-- 20270131000000_study_tab의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 새 표 하나(정책·트리거·색인은 표와 함께), 함수 하나, 기록 1행. 기존 표·정책·권한은 이 migration이 바꾸지 않아 되돌릴 것이 없다.
-- 줄이 하나라도 있으면멈춘다(줄 수만 본다, 내용은 읽지 않는다). 화면이 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌리고,
--   지워도 되는지는 사용자가 정한 뒤에 다시 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270131000000' and name = 'study_tab') <> 1 then
    raise exception 'STUDY_TAB_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 확인과 삭제 사이에 새 줄이 들어오지 않게 먼저 잠근다.
  lock table public.app_study in access exclusive mode;
  if exists (select 1 from public.app_study) then
    raise exception 'STUDY_TAB_ROLLBACK_BLOCKED: rows exist';
  end if;
end
$$;

drop table if exists public.app_study;
drop function if exists private.app_study_guard();
delete from supabase_migrations.schema_migrations where version = '20270131000000' and name = 'study_tab';
commit;
