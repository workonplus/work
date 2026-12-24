begin;
-- 20261226130000_mind_tab의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 함수 둘, 새 표 다섯(정책·트리거·색인은 표와 함께), 기록 1행. 기존 표·정책·권한은 이 migration이 바꾸지 않아 되돌릴 것이 없다.
-- 적은 줄이 하나라도 있으면 멈춘다(줄 수만 본다, 내용은 읽지 않는다). 설정 표(알림 켬)는 글이 아니라 막지 않는다. 화면이 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌리고,
--   지워도 되는지는 사용자가 정한 뒤에 다시 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226130000' and name = 'mind_tab') <> 1 then
    raise exception 'MIND_TAB_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 확인과 삭제 사이에 새 줄이 들어오지 않게 먼저 잠근다.
  lock table public.app_mind_pauses, public.app_mind_controls, public.app_mind_moods, public.app_mind_texts, public.app_mind_prefs in access exclusive mode;
  if exists (select 1 from public.app_mind_pauses) or exists (select 1 from public.app_mind_controls)
     or exists (select 1 from public.app_mind_moods) or exists (select 1 from public.app_mind_texts) then
    raise exception 'MIND_TAB_ROLLBACK_BLOCKED: rows exist';
  end if;
end
$$;

drop function if exists public.app_mind_delete_all();
drop table if exists public.app_mind_pauses;
drop table if exists public.app_mind_controls;
drop table if exists public.app_mind_moods;
drop table if exists public.app_mind_texts;
drop table if exists public.app_mind_prefs;
drop function if exists private.app_mind_cap();
delete from supabase_migrations.schema_migrations where version = '20261226130000' and name = 'mind_tab';
commit;
