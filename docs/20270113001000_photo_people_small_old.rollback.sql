begin;
-- 20270113001000_photo_people_small_old의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- ★숫자값은 옛 모양으로 돌아가지 않는다(반올림이라 되돌릴 수 없다). 기록 1행만 지운다. 새 폰 앱은 두 모양을 모두 읽으므로 그대로 두어도 된다.
-- 옛 값이 꼭 필요하면 승인형 workflow가 적용 앞에 만든 사본(ops_backup, 7일)을 커맨드센터가 본다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270113001000' and name = 'photo_people_small_old') <> 1 then
    raise exception 'PHOTO_PEOPLE_SMALL_OLD_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20270113001000' and name = 'photo_people_small_old';
commit;
