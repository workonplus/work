begin;
-- 20261220003000_weather_days의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 예보 표와 읽는 함수만 지운다. 옷·코디·지역 설정은 그대로이고, 화면은 날씨 대신 계절로 고른다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261220003000' and name = 'weather_days') <> 1 then
    raise exception 'WEATHER_DAYS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function if exists public.app_weather_today();
drop table if exists public.app_weather_days;
delete from supabase_migrations.schema_migrations where version = '20261220003000' and name = 'weather_days';
commit;
