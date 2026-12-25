begin;
-- 20261229061000_ties_map의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 삭제는 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 연결 지도 읽기 함수와 기록 1행을 지운다. 표·자료는 그대로다. 되돌린 뒤 화면: [지도]가 '연결을 못 읽었어요 [다시]'만 보인다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229061000' and name = 'ties_map') <> 1 then
    raise exception 'TIES_MAP_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;
drop function public.app_ties_map(text, text, boolean);
delete from supabase_migrations.schema_migrations where version = '20261229061000' and name = 'ties_map';
commit;
