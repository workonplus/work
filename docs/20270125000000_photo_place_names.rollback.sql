begin;
-- 20270125000000_photo_place_names의 짝 되돌리기. 새 표 둘·함수 여섯과 기록 1행만 지운다. 자동 이름은 다시 구할 수 있지만, 직접 바꾼 이름이 하나라도 있으면 멈춘다.
-- 화면·Edge 함수 photo-places가 이 길을 쓰고 있으면 먼저 화면을 되돌린다(장소 보기만 안 되고 다른 사진 보기는 그대로).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270125000000' and name = 'photo_place_names') <> 1 then
    raise exception 'PHOTO_PLACE_NAMES_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_photo_place_names where custom_name is not null) then
    raise exception 'PHOTO_PLACE_NAMES_ROLLBACK_BLOCKED: renamed places saved; decide them first';
  end if;
end
$$;
drop function public.app_photo_place_points(boolean, text, integer);
drop function public.app_photo_place_rename(text, text);
drop function public.app_photo_place_names_put(jsonb);
drop function public.app_photo_place_names_take(text[]);
drop function public.app_photo_place_names_read();
drop function private.app_photo_place_workspace();
drop table public.app_photo_place_usage;
drop table public.app_photo_place_names;
delete from supabase_migrations.schema_migrations where version = '20270125000000' and name = 'photo_place_names';
commit;
