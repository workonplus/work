begin;
-- 20261229100000_occasion_lunar_once의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 검사를 앞 판으로 다시 만든다). 새 쿼리 창(+)에서 실행한다.
-- 음력인데 해마다가 아닌 줄이 하나라도 있으면(휴지통 포함) 멈춘다(있고 없음만 본다). 화면 PR을 먼저 되돌린 뒤 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229100000' and name = 'occasion_lunar_once') <> 1 then
    raise exception 'OCCASION_LUNAR_ONCE_ROLLBACK_BLOCKED: migration record differs';
  end if;
  lock table public.app_occasions in access exclusive mode;
  if exists (select 1 from public.app_occasions where lunar_month is not null and not yearly) then
    raise exception 'OCCASION_LUNAR_ONCE_ROLLBACK_BLOCKED: rows exist';
  end if;
end
$$;

alter table public.app_occasions drop constraint app_occasions_date_check;
alter table public.app_occasions add constraint app_occasions_date_check check (
  (lunar_month is null) = (lunar_day is null)
  and (lunar_month is null or (lunar_month between 1 and 12 and lunar_day between 1 and 30 and kind = 'birthday' and yearly))
  and (on_date is not null or lunar_month is not null)
  and (on_date is null or on_date between date '1900-01-01' and date '2200-12-31')
  and (at_time is null or on_date is not null));
delete from supabase_migrations.schema_migrations where version = '20261229100000' and name = 'occasion_lunar_once';
commit;
