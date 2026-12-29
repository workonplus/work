begin;
-- 20270113000000_photo_people_small의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 이 함수를 부르는 폰 앱이 나갔으면, 되돌린 뒤 그 앱은 얼굴 모으기만 한 시간씩 쉰다(다른 기능은 그대로).
-- 지우는 것: 함수 둘, 훑은 개수 표(숫자만), 기록 1행. 사람·묶음·얼굴 줄은 하나도 지우지 않는다. 이미 비운 숫자값은 돌아오지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270113000000' and name = 'photo_people_small') <> 1
     or exists (select 1 from supabase_migrations.schema_migrations where version = '20270113001000') then
    raise exception 'PHOTO_PEOPLE_SMALL_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_photo_people_known(text, text, boolean);
drop function public.app_photo_people_trim(jsonb);
drop table public.app_photo_people_scan;
delete from supabase_migrations.schema_migrations where version = '20270113000000' and name = 'photo_people_small';
commit;
