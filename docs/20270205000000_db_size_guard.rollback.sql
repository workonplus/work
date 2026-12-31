begin;
-- 20270205000000_db_size_guard 되돌리기(SQL Editor 전용). 예약 넷을 예전 명령으로, 매일 정리 함수를 이전 판(7일)으로 돌리고, 새 함수 넷과 크기 기록 표를 지운다.
-- 되살릴 수 없는 것: 이미 지운 실행 기록·백업 사본, 날마다 적은 크기. 이미 넣은 텔레그램 알림 줄은 그대로 둔다(한 번 울리고 끝난다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20270205000000' and name = 'db_size_guard') then
    raise exception 'DB_SIZE_GUARD_ROLLBACK: not applied; stop';
  end if;
end
$$;
select cron.unschedule('web2_feed_tick');
select cron.schedule('web2_feed_tick', '* * * * *', $cmd$
do $tick$
declare
  r record;
  v_job jsonb;
  v_req bigint;
  v_key text;
  v_base text;
  v_collector text;
begin
  -- 1) 받은 응답 정리: 보낸 일의 응답(net._http_response)을 건수·코드만 남기고 일 결과로 옮긴다(응답 원문은 함수 밖으로 안 나감).
  for r in
    select j.request_id, h.status_code, h.content
      from public.app_feed_jobs j
      join net._http_response h on h.id = j.request_id
     where j.state = 'sent' and j.request_id is not null
     order by j.request_id
     limit 20
  loop
    perform private.app_feed_settle(r.request_id, case when r.status_code between 100 and 599 then r.status_code end, r.content);
  end loop;
  -- 2) 1분 정리: 응답 없는 '보냄' 시간 초과, 2시간 넘은 칸 '늦음', 30일 지난 칸 지움.
  perform private.app_feed_tidy();
  -- 3) 꺼내 보내기: 금고에서 열쇠·주소를 읽어 요청 헤더·주소에만 쓴다. 모양이 틀리면 보내지 않는다.
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'web2_feed_cron' limit 1;
  select s.decrypted_secret into v_base from vault.decrypted_secrets s where s.name = 'web2_feed_project_url' limit 1;
  if v_key is null or length(v_key) < 32 or v_base is null or v_base !~ '^https://[a-z0-9]{20}\.supabase\.co$' then
    return;
  end if;
  foreach v_collector in array array['outside', 'news'] loop
    v_job := private.app_feed_claim(v_collector);
    if v_job is not null then
      v_req := net.http_post(
        url := v_base || case when v_collector = 'outside' then '/functions/v1/outside-feed' else '/functions/v1/news-feed' end
               || '?action=' || (v_job ->> 'action'),
        body := v_job -> 'body',
        params := '{}'::jsonb,
        headers := jsonb_build_object('Content-Type', 'application/json',
                     case when v_collector = 'outside' then 'x-outside-feed-cron-secret' else 'x-news-feed-cron-secret' end, v_key),
        timeout_milliseconds := 150000);
      perform private.app_feed_sent((v_job ->> 'id')::uuid, v_req);
    end if;
  end loop;
end
$tick$;
$cmd$);
select cron.unschedule('web2_tgb_alert_tick');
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
select cron.unschedule('web2_tg_contacts_auto_tick');
select cron.schedule('web2_tg_contacts_auto_tick', '8,18,28,38,48,58 * * * *', $cmd$
do $tick$
declare
  v_key text;
  v_base text;
begin
  -- 차례인 작업공간이 없으면 Edge를 부르지 않는다.
  if private.app_tg_contacts_auto_next() is null then
    return;
  end if;
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'web2_tg_contacts_tick' limit 1;
  select s.decrypted_secret into v_base from vault.decrypted_secrets s where s.name = 'web2_feed_project_url' limit 1;
  if v_key is null or length(v_key) < 32 or v_base is null or v_base !~ '^https://[a-z0-9]{20}\.supabase\.co$' then
    return;
  end if;
  perform net.http_post(
    url := v_base || '/functions/v1/tg-send?action=contacts-tick',
    body := '{}'::jsonb,
    params := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tg-Contacts-Tick', v_key),
    timeout_milliseconds := 150000);
end
$tick$;
$cmd$);
select cron.unschedule('web2_cron_history_trim');
select cron.schedule('web2_cron_history_trim', '43 18 * * *', $cmd$delete from cron.job_run_details where end_time < now() - interval '3 days'$cmd$);

create or replace function private.app_retention_daily()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $retention$
declare
  v_news integer := 0;
  v_outside integer := 0;
  v_bodies integer := 0;
  v_cron integer := 0;
  v_backups integer := 0;
  v_n integer;
  r record;
begin
  for i in 1..20 loop
    v_n := public.app_news_prune(pg_catalog.now(), 5000);
    v_news := v_news + v_n;
    exit when v_n = 0;
  end loop;
  -- S73-01: 지우지 않고 남은 언론 기사 가운데 받은 지 24시간 지난 것의 본문만 비운다(남길 것 규칙은 함수 안).
  for i in 1..20 loop
    v_n := public.app_news_trim_bodies(pg_catalog.now(), 5000);
    v_bodies := v_bodies + v_n;
    exit when v_n = 0;
  end loop;
  for i in 1..20 loop
    v_n := public.app_outside_prune(pg_catalog.now(), 5000);
    v_outside := v_outside + v_n;
    exit when v_n = 0;
  end loop;

  delete from cron.job_run_details where coalesce(end_time, start_time) < pg_catalog.now() - interval '7 days';
  get diagnostics v_cron = row_count;

  if pg_catalog.to_regnamespace('ops_backup') is not null then
    insert into private.app_ops_backup_seen (name)
      select c.relname from pg_catalog.pg_class c
       where c.relnamespace = pg_catalog.to_regnamespace('ops_backup') and c.relkind = 'r'
         and c.relname ~ '^[0-9]{14}_[a-z0-9_]+_[0-9]+$' and pg_catalog.char_length(c.relname) <= 63
      on conflict do nothing;
    for r in
      select s.name from private.app_ops_backup_seen s
        join pg_catalog.pg_class c on c.relname = s.name and c.relnamespace = pg_catalog.to_regnamespace('ops_backup') and c.relkind = 'r'
       where s.first_seen_at < pg_catalog.now() - interval '7 days'
         and exists (select 1 from supabase_migrations.schema_migrations m where m.version = pg_catalog.left(s.name, 14))
       order by s.name
    loop
      execute pg_catalog.format('drop table ops_backup.%I', r.name);
      v_backups := v_backups + 1;
    end loop;
    delete from private.app_ops_backup_seen s
     where not exists (select 1 from pg_catalog.pg_class c where c.relname = s.name and c.relnamespace = pg_catalog.to_regnamespace('ops_backup'));
  end if;

  return pg_catalog.jsonb_build_object('news', v_news, 'news_bodies', v_bodies, 'outside', v_outside, 'cron_runs', v_cron, 'backups', v_backups);
end
$retention$;
revoke all on function private.app_retention_daily() from public, anon, authenticated, service_role;
drop function private.app_feed_tick();
drop function private.app_tgb_alert_tick();
drop function private.app_tg_contacts_auto_tick();
drop function private.app_db_size_watch(integer);
drop table private.app_db_size_days;
delete from supabase_migrations.schema_migrations where version = '20270205000000' and name = 'db_size_guard';
do $$
begin
  if not exists (select 1 from cron.job where jobname = 'web2_feed_tick' and md5(btrim(command, E' \n\t')) = 'f2ee94b1aadec1e05479e94f74c95539') or not exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick' and md5(btrim(command, E' \n\t')) = 'e96a0a09cdb514a45995c9b9bd25d15a') or not exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick' and md5(btrim(command, E' \n\t')) = '083a1c2460ee9e47f39e301b8ae43f0c') or not exists (select 1 from cron.job where jobname = 'web2_cron_history_trim' and md5(btrim(command, E' \n\t')) = '43dfefc7ce0ad45a12005b485461c33e')
     or (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.app_retention_daily()')) <> '942ed305dc70a22e1ede8851e0b93952' then
    raise exception 'DB_SIZE_GUARD_ROLLBACK_INCOMPLETE; stop';
  end if;
end
$$;
commit;
