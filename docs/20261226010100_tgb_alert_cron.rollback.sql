begin;
-- 20261226010100_tgb_alert_cron의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 하는 것: 예약 web2_tgb_alert_tick을 지우고 기록 1행을 지운다. 금고 값(web2_tgb_tick)은 그대로 둔다(지울지는 사용자가 대시보드에서 정한다).
-- 결과: 봇이 먼저 알려 주지 않는다. 명령과 단추는 그대로 된다. 알림 설정·예약된 알림은 남아 있어 예약을 다시 걸면 이어진다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226010100' and name = 'tgb_alert_cron') <> 1 then
    raise exception 'TGB_ALERT_CRON_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick') then
    perform cron.unschedule('web2_tgb_alert_tick');
  end if;
end
$$;
delete from supabase_migrations.schema_migrations where version = '20261226010100' and name = 'tgb_alert_cron';
commit;
