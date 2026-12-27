begin;
-- 20261229120000_day_looks의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 삭제는 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 데일리룩 후보 읽기 함수와 기록 1행을 지운다. 표·자료는 그대로다. 되돌린 뒤 화면: 코디 달력의 사진 있는 날 표시와 그날 사진의 추천 표시만 사라진다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229120000' and name = 'day_looks') <> 1 then
    raise exception 'DAY_LOOKS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;
drop function public.app_day_looks(date, date, boolean);
delete from supabase_migrations.schema_migrations where version = '20261229120000' and name = 'day_looks';
commit;
