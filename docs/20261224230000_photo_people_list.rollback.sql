begin;
-- 20261224230000_photo_people_list의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 이 함수를 부르는 화면이 나갔으면 화면을 먼저 되돌린다.
-- 지우는 것: 목록 함수, 대표 얼굴 칸(고른 표시), 기록 1행. 사람·얼굴 줄은 그대로.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261224230000' and name = 'photo_people_list') <> 1 then
    raise exception 'PHOTO_PEOPLE_LIST_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_photo_people_list();
alter table public.app_photo_people drop constraint app_photo_people_cover_fkey;
alter table public.app_photo_people drop column cover_face_id;
delete from supabase_migrations.schema_migrations where version = '20261224230000' and name = 'photo_people_list';
commit;
