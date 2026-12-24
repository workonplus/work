begin;
-- 20261225000000_photo_people_find의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 이 함수를 부르는 화면이 나갔으면 화면을 먼저 되돌린다.
-- 지우는 것: 읽기 함수 둘, 기록 1행. 사람·얼굴·찾는 말 줄은 그대로.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261225000000' and name = 'photo_people_find') <> 1 then
    raise exception 'PHOTO_PEOPLE_FIND_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_photo_people_find(jsonb, text[], date, date, integer);
drop function public.app_photo_people_with(uuid);
delete from supabase_migrations.schema_migrations where version = '20261225000000' and name = 'photo_people_find';
commit;
