begin;
-- 20261222233000_record_ties의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 새 표 app_record_ties, 공개 함수 넷, private 도우미 넷, 기록 1행. 기존 표·정책·권한은 이 migration이 바꾸지 않아 되돌릴 것이 없다.
-- 이은 줄은 이 표가 원본이라 지우면 되살릴 수 없다 → 줄이 하나라도 있으면 멈춘다. 정말 지울지 사용자가 정한 뒤에만
--   백업을 남기고 표를 비운 다음 다시 실행한다. 화면이 이 함수를 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌린다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261222233000' and name = 'record_ties') <> 1 then
    raise exception 'RECORD_TIES_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_record_ties) then
    raise exception 'RECORD_TIES_ROLLBACK_BLOCKED: ties exist';
  end if;
end
$$;

drop function if exists public.app_tie_add(jsonb, jsonb, text, boolean);
drop function if exists public.app_tie_remove(uuid);
drop function if exists public.app_ties_read(jsonb);
drop function if exists public.app_tie_move(text, uuid, uuid);
drop function if exists private.app_tie_end(uuid[], text, text);
drop function if exists private.app_tie_home_trashed(uuid, text, uuid);
drop function if exists private.app_tie_ref(text, text);
drop function if exists private.app_tie_line(text);
drop table if exists public.app_record_ties;
delete from supabase_migrations.schema_migrations where version = '20261222233000' and name = 'record_ties';
commit;
