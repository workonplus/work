begin;
-- 20261220100000_plant_asks의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: '이 식물 같은 사진' 물음과 답(맞음·아님) 표, 기록 1행. 이미 식물 기록에 들어간 사진은 그대로 남는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261220100000' and name = 'plant_asks') <> 1 then
    raise exception 'PLANT_ASKS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop table if exists public.app_plant_asks;
delete from supabase_migrations.schema_migrations where version = '20261220100000' and name = 'plant_asks';
commit;
