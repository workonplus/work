begin;
-- 요청 #4954: 무료 한도(500MB) 안에 머물게. 다시 만들 수 있는 것만 줄이고, 크기를 날마다 재서 한도에 가까워지면 운영자에게 한 번 알린다.
-- 근거·숫자·잠금: docs/qa/db-size-20270101.md. 하는 것:
--  1) 1분·5분·10분마다 도는 예약 셋의 명령을 한 줄(함수 부르기)로: 실행 기록(cron.job_run_details)에 긴 명령(약 2KB)이 돌 때마다 통째로 복사돼 18MB가 됐다.
--     하는 일은 그대로다 — 새 함수 private.app_feed_tick·app_tgb_alert_tick·app_tg_contacts_auto_tick의 본문은 지금 명령의 DO 본문과 한 글자도 다르지 않다.
--  2) 실행 기록 보관: 성공한 것 하루, 실패한 것 이레(전에는 모두 사흘).
--  3) 매일 정리(private.app_retention_daily): 백업 사본(ops_backup) 가운데 5MB 넘는 것은 7일 대신 3일. 그 밖의 규칙은 그대로.
--  4) 크기 재기: private.app_db_size_days(하루 한 줄)·private.app_db_size_watch(). 매일 정리 끝에서 함께 돈다(새 예약 없음). 450·480MB를 넘으면 기존 텔레그램 봇 예약 알림으로 한 번.
-- 안 하는 것: 사용자 기록·색인·정책·기존 표 권한 변경, anon·authenticated·service_role에 새 실행권, 새 외부 주소, rtw 객체.
-- ★ SQL Editor(폰 경로 C) 전용 ★ 외부 부르기가 든 함수·매일 정리 함수 교체가 있어 승인형 DB workflow가 거절한다(앞선 예 20261106070000·20261217130000).
-- 사용법: precheck 캡처 → 시험 적용(맨 끝 commit;을 rollback;으로 바꿔 한 번) → 새 쿼리 창(+)에 begin;~commit; → 실행 → postcheck 캡처.
-- 짝: docs/20270205000000_db_size_guard.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270205000000')
     or to_regprocedure('private.app_retention_daily()') is null
     or (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.app_retention_daily()')) <> '942ed305dc70a22e1ede8851e0b93952'
     or to_regclass('private.app_db_size_days') is not null or to_regclass('public.app_tg_bot_alert_items') is null
     or to_regclass('public.app_tg_bot_links') is null or to_regclass('public.app_tg_bot_alert_state') is null
     or to_regprocedure('private.app_workspace_has_feature(uuid,text)') is null
     or not exists (select 1 from cron.job where jobname = 'web2_feed_tick' and schedule = '* * * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = 'f2ee94b1aadec1e05479e94f74c95539') 
     or not exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick' and schedule = '*/5 * * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = 'e96a0a09cdb514a45995c9b9bd25d15a') 
     or not exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick' and schedule = '8,18,28,38,48,58 * * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = '083a1c2460ee9e47f39e301b8ae43f0c') 
     or not exists (select 1 from cron.job where jobname = 'web2_cron_history_trim' and schedule = '43 18 * * *' and active and md5(btrim(replace(command, chr(13), ''), E' \n\t')) = '43dfefc7ce0ad45a12005b485461c33e') then
    raise exception 'DB_SIZE_GUARD_PREREQUISITE_CHANGED: already applied, a cron command or the retention function differs from the repository; stop';
  end if;
end
$$;

create function private.app_feed_tick()
returns void
language plpgsql
security invoker
set search_path = ''
as $tick$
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
revoke all on function private.app_feed_tick() from public, anon, authenticated, service_role;

create function private.app_tgb_alert_tick()
returns void
language plpgsql
security invoker
set search_path = ''
as $tick$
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
revoke all on function private.app_tgb_alert_tick() from public, anon, authenticated, service_role;

create function private.app_tg_contacts_auto_tick()
returns void
language plpgsql
security invoker
set search_path = ''
as $tick$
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
revoke all on function private.app_tg_contacts_auto_tick() from public, anon, authenticated, service_role;

-- 하루 한 번 크기 기록(날짜·MB·표 다섯 개 크기만 — 기록 내용 없음)과 알림 기억. API 역할은 볼 수 없다(private).
create table private.app_db_size_days (
  day date primary key,
  size_mb integer not null,
  top jsonb not null default '[]'::jsonb,
  told smallint not null default 0,
  constraint app_db_size_days_told_check check (told in (0, 1, 2))
);
alter table private.app_db_size_days enable row level security;
revoke all on table private.app_db_size_days from public, anon, authenticated, service_role;

-- 450MB·480MB(무료 한도 500MB)를 넘으면 단계마다 한 번, 운영자 본인의 텔레그램 봇 예약 알림(app_tg_bot_alert_items 'once')에 한 줄을 넣는다.
--   받는 사람: 봇을 켜고 방을 묶은 작업공간 가운데 서버 허용 표에 dev_inbox·tg_bot이 모두 있는 곳만(= 운영자). 없으면 아무것도 넣지 않고, 다음 날 다시 본다.
--   시각: 다음 서울 오전 9시(정리는 새벽에 돈다). 봇을 깨울 시각(wake_at)이 그보다 늦으면 그때로 당긴다.
--   한 번만: 알린 단계(told)를 날마다 이어 적는다. 440·470MB 아래로 내려가면 그 단계를 잊어, 다시 넘으면 또 한 번 알린다(경계에서 오르내릴 때 날마다 울리지 않게).
create function private.app_db_size_watch(p_mb integer default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $watch$
declare
  v_mb integer := coalesce(p_mb, (pg_catalog.pg_database_size(pg_catalog.current_database()) / 1048576)::integer);
  v_day date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_told smallint;
  v_level smallint;
  v_at timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date + case when (pg_catalog.now() at time zone 'Asia/Seoul')::time < time '09:00' then 0 else 1 end + time '09:00') at time zone 'Asia/Seoul';
  v_top jsonb;
  v_sent integer := 0;
begin
  select d.told into v_told from private.app_db_size_days d order by d.day desc limit 1;
  v_told := coalesce(v_told, 0);
  if v_told = 2 and v_mb < 470 then v_told := 1; end if;
  if v_told >= 1 and v_mb < 440 then v_told := 0; end if;
  v_level := case when v_mb >= 480 then 2 when v_mb >= 450 then 1 else 0 end;

  if v_level > v_told then
    insert into public.app_tg_bot_alert_items (workspace_id, kind, body, due_at)
      select l.workspace_id, 'once',
             'DB 크기 ' || v_mb || 'MB — 무료 한도 500MB' || case when v_level = 2 then ' 바로 앞입니다. 오늘 줄여야 합니다' else '에 가까워졌습니다' end || ' (이슈 4954번)', v_at
        from public.app_tg_bot_links l
       where l.enabled is true and l.tg_chat_id is not null
         and private.app_workspace_has_feature(l.workspace_id, 'dev_inbox') and private.app_workspace_has_feature(l.workspace_id, 'tg_bot');
    get diagnostics v_sent = row_count;
    if v_sent > 0 then
      update public.app_tg_bot_alert_state s set wake_at = v_at
       where s.wake_at > v_at and exists (select 1 from public.app_tg_bot_alert_items i where i.workspace_id = s.workspace_id and i.kind = 'once' and i.state = 'waiting' and i.due_at = v_at);
      v_told := v_level;
    end if;
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(t.name, t.mb) order by t.mb desc), '[]'::jsonb) into v_top
    from (select n.nspname || '.' || c.relname as name, (pg_catalog.pg_total_relation_size(c.oid) / 1048576)::integer as mb
            from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where c.relkind = 'r' and n.nspname in ('public', 'private', 'ops_backup', 'cron')
           order by pg_catalog.pg_total_relation_size(c.oid) desc limit 5) t;
  insert into private.app_db_size_days (day, size_mb, top, told) values (v_day, v_mb, v_top, v_told)
    on conflict (day) do update set size_mb = excluded.size_mb, top = excluded.top, told = excluded.told;
  delete from private.app_db_size_days where day < v_day - 400;
  return pg_catalog.jsonb_build_object('mb', v_mb, 'told', v_told, 'alerts', v_sent);
end
$watch$;
revoke all on function private.app_db_size_watch(integer) from public, anon, authenticated, service_role;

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
  v_size jsonb;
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
       where s.first_seen_at < pg_catalog.now() - case when pg_catalog.pg_total_relation_size(c.oid) > 5 * 1048576 then interval '3 days' else interval '7 days' end
         and exists (select 1 from supabase_migrations.schema_migrations m where m.version = pg_catalog.left(s.name, 14))
       order by s.name
    loop
      execute pg_catalog.format('drop table ops_backup.%I', r.name);
      v_backups := v_backups + 1;
    end loop;
    delete from private.app_ops_backup_seen s
     where not exists (select 1 from pg_catalog.pg_class c where c.relname = s.name and c.relnamespace = pg_catalog.to_regnamespace('ops_backup'));
  end if;

  -- 정리가 끝난 뒤의 DB 크기를 적고, 한도에 가까우면 운영자에게 한 번 알린다. 여기서 실패해도 위 정리는 그대로 남는다.
  begin
    v_size := private.app_db_size_watch();
  exception when others then
    v_size := pg_catalog.jsonb_build_object('error', sqlstate);
  end;

  return pg_catalog.jsonb_build_object('news', v_news, 'news_bodies', v_bodies, 'outside', v_outside, 'cron_runs', v_cron, 'backups', v_backups, 'size', v_size);
end
$retention$;
revoke all on function private.app_retention_daily() from public, anon, authenticated, service_role;

select cron.unschedule('web2_feed_tick');
select cron.schedule('web2_feed_tick', '* * * * *', $cmd$select private.app_feed_tick()$cmd$);
select cron.unschedule('web2_tgb_alert_tick');
select cron.schedule('web2_tgb_alert_tick', '*/5 * * * *', $cmd$select private.app_tgb_alert_tick()$cmd$);
select cron.unschedule('web2_tg_contacts_auto_tick');
select cron.schedule('web2_tg_contacts_auto_tick', '8,18,28,38,48,58 * * * *', $cmd$select private.app_tg_contacts_auto_tick()$cmd$);
select cron.unschedule('web2_cron_history_trim');
select cron.schedule('web2_cron_history_trim', '43 18 * * *', $cmd$delete from cron.job_run_details where end_time < now() - interval '1 day' and (status = 'succeeded' or end_time < now() - interval '7 days')$cmd$);

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'web2_feed_tick' and schedule = '* * * * *' and active and command = 'select private.app_feed_tick()') or not exists (select 1 from cron.job where jobname = 'web2_tgb_alert_tick' and schedule = '*/5 * * * *' and active and command = 'select private.app_tgb_alert_tick()') or not exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick' and schedule = '8,18,28,38,48,58 * * * *' and active and command = 'select private.app_tg_contacts_auto_tick()')
     or not exists (select 1 from cron.job where jobname = 'web2_cron_history_trim' and schedule = '43 18 * * *' and active and command like '%interval ''1 day''%')
     or (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('private.app_retention_daily()')) <> '95847b76bde5bd2e0bbc85aab54dd575'
     or exists (select 1 from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('app_feed_tick','app_tgb_alert_tick','app_tg_contacts_auto_tick','app_db_size_watch','app_retention_daily')
          and (p.prosecdef or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')))
     or has_table_privilege('authenticated', 'private.app_db_size_days', 'select') or has_table_privilege('anon', 'private.app_db_size_days', 'select') then
    raise exception 'DB_SIZE_GUARD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270205000000', 'db_size_guard', array['#4954 (SQL Editor only): three frequent cron jobs call private functions with the same bodies instead of long inline commands; cron run history keeps successes 1 day and failures 7 days; private.app_retention_daily drops ops_backup copies over 5 MB after 3 days and records the database size daily in private.app_db_size_days, telling the operator once at 450 and 480 MB through the existing Telegram bot alert items; no user data, index, policy or API-role grant change']);
commit;
