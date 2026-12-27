-- TGBOT 6-alerts: 5분마다 알림 예약(pg_cron). 설계 docs/design/tg-bot-commands.md 4절 '예약 알림', 2.5절.
-- 앞 단계: 20261226010000_tgb_alerts(깨우기 함수 public.app_tg_bot_alerts_wake) 적용, Edge tg-bot 배포(action=tick 길, 비밀값 TG_BOT_TICK_SECRET).
--
-- ★ SQL Editor(폰 경로 C) 전용 ★ 예약 명령 안에 Edge 주소 호출(net.http_post)과 금고 읽기가 있어 승인형 DB workflow가 거절한다
--   (docs/ops-db-workflow.md 거절 목록 cron-command: 예약 명령 안 net.*·vault·주소). 기존에 허용된 길은 20261106070000_feed_cron_schedule과 같은
--   'SQL Editor에서 조각 실행'뿐이라 그 방식을 그대로 본떴다. 표·함수(20261226010000)는 승인형 workflow로 적용한다.
-- 조각 하나(begin … commit). 새 쿼리 창(+)에 붙여 넣고 첫 줄·마지막 줄 commit;·대상 프로젝트를 확인한 뒤 실행한다.
--
-- 먼저 사용자가(CC 안내) 할 것 — 값은 채팅·저장소·SQL에 쓰지 않는다:
--   Supabase 대시보드 Vault에 이름 web2_tgb_tick으로 Edge 비밀값 TG_BOT_TICK_SECRET과 같은 값(32자 이상)을 넣는다.
--   운영 프로젝트 주소는 이미 있는 금고 이름 web2_feed_project_url을 같이 쓴다(20261106070000이 넣음).
-- 예약: web2_tgb_alert_tick '*/5 * * * *' — 5분마다:
--   1) 깰 시각이 된 사람이 있는지 DB 안에서 먼저 본다(public.app_tg_bot_alerts_wake). 없으면 아무것도 부르지 않는다.
--   2) 있으면 POST {프로젝트 주소}/functions/v1/tg-bot?action=tick, 머리글 X-Tg-Bot-Tick = 금고 값. 몸통은 빈 객체(사람·기록 정보 없음).
--   값은 예약 명령 본문에 없다(돌 때마다 금고에서 읽어 요청 머리글에만 넣음). 응답은 pg_net이 잠깐 두었다 지운다(읽지 않음).
-- 안 하는 것: 표·칸·정책·권한·함수 변경, 금고 값 만들기·바꾸기, 확장 켜기·끄기, 다른 예약 변경, rtw 객체.
-- 짝: docs/20261226010100_tgb_alert_cron.{precheck,snapshot,postcheck,rollback}.sql, .summary.md

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226010100')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226010000' and name = 'tgb_alerts') <> 1
     or to_regprocedure('public.app_tg_bot_alerts_wake()') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null
     or to_regclass('vault.decrypted_secrets') is null
     or coalesce(current_setting('cron.timezone', true), '') not in ('GMT', 'UTC', 'Etc/UTC')
     or exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick')
     or (select count(*) from vault.decrypted_secrets where name = 'web2_tgb_tick' and length(decrypted_secret) >= 32) <> 1
     or (select count(*) from vault.decrypted_secrets
          where name = 'web2_feed_project_url' and decrypted_secret ~ '^https://[a-z0-9]{20}\.supabase\.co$') <> 1 then
    raise exception 'TGB_ALERT_CRON_PREREQUISITE_CHANGED: apply 20261226010000 and put the tick value in Vault first, or the job already exists; stop';
  end if;
end
$$;

select cron.schedule('web2_tgb_alert_tick', '*/5 * * * *', $cmd$
do $tick$
declare
  v_key text;
  v_base text;
begin
  -- 깰 사람이 없으면 Edge를 부르지 않는다.
  if pg_catalog.jsonb_array_length(public.app_tg_bot_alerts_wake()) = 0 then
    return;
  end if;
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'web2_tgb_tick' limit 1;
  select s.decrypted_secret into v_base from vault.decrypted_secrets s where s.name = 'web2_feed_project_url' limit 1;
  if v_key is null or length(v_key) < 32 or v_base is null or v_base !~ '^https://[a-z0-9]{20}\.supabase\.co$' then
    return;
  end if;
  perform net.http_post(
    url := v_base || '/functions/v1/tg-bot?action=tick',
    body := '{}'::jsonb,
    params := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tg-Bot-Tick', v_key),
    timeout_milliseconds := 120000);
end
$tick$;
$cmd$);

do $$
begin
  if (select count(*) from cron.job where jobname = 'web2_tgb_alert_tick' and schedule = '*/5 * * * *' and active) <> 1
     or exists (select 1 from cron.job j, vault.decrypted_secrets s
                 where j.jobname = 'web2_tgb_alert_tick' and s.name in ('web2_tgb_tick', 'web2_feed_project_url')
                   and position(s.decrypted_secret in j.command) > 0) then
    raise exception 'TGB_ALERT_CRON_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226010100', 'tgb_alert_cron', array['TGBOT 6-alerts (SQL Editor only): schedule cron job web2_tgb_alert_tick every 5 minutes: if public.app_tg_bot_alerts_wake() is empty do nothing, else net.http_post to the tg-bot Edge function tick path with the vault value web2_tgb_tick in the X-Tg-Bot-Tick header (value never in the job text); no table, policy, grant, function or vault change']);
commit;
