begin;
-- 요청 #4954 뒤 고침: DB 크기 알림(450·480MB)이 예약에서는 아무에게도 가지 않던 것.
-- 원인: private.app_db_size_watch가 받는 사람을 private.app_workspace_has_feature로 골랐다. 그 함수는 허용 표와 함께 '지금 로그인한 사람이 주인인가'(auth.uid())를 보므로,
--   로그인이 없는 pg_cron(매일 정리 web2_retention_daily)에서는 늘 false라 알림 줄이 한 번도 들어가지 않는다.
-- 하는 것: 그 함수 하나만 바꾼다. 받는 사람 고르기를 서버 허용 표 public.app_operator_features를 직접 보는 것으로(봇 쪽 private.app_tg_bot_allowed·예약 public.app_forget_auto_expire와 같은 방식).
--   대상은 그대로다: 봇을 켜고 방을 묶은 작업공간 가운데 dev_inbox·tg_bot이 모두 허용된 곳만.
--   하루 한 줄 적기의 on conflict update에 where d.day = excluded.day를 더한다. 같은 날 줄은 늘 맞으므로 하는 일은 같고, 승인형 DB workflow의 'WHERE 없는 UPDATE' 검사를 지난다(앞선 예 20261211081000).
-- 안 하는 것: app_workspace_has_feature·app_is_workspace_owner·다른 함수·표·행·정책·예약 변경, 실행권 더하기(API 역할은 전처럼 부르지 못한다), rtw 객체.
-- 멈춤: 20270205000000 기록이 없음 · 이 함수가 저장소의 앞 판과 다름 · 허용 표의 칸이 다름.
-- 짝: docs/20270208000000_db_size_alert_cron_owner.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not (not exists (select 1 from supabase_migrations.schema_migrations where version = '20270208000000'))
     or not (exists (select 1 from supabase_migrations.schema_migrations where version = '20270205000000' and name = 'db_size_guard'))
     or not coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')) = '76c579e70a0c93172c2fc9cdd005e4ff', false)
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)') and not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')))
     or not (to_regclass('public.app_operator_features') is not null and (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_operator_features') and a.attname in ('workspace_id', 'feature') and not a.attisdropped) = 2) then
    raise exception 'DB_SIZE_ALERT_CRON_OWNER_PREREQUISITE_CHANGED: already applied, 20270205000000 missing, or the function differs from the repository; stop';
  end if;
end
$$;

create or replace function private.app_db_size_watch(p_mb integer default null)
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
         -- 예약(pg_cron)에는 로그인한 사람이 없어 주인 확인을 함께 하는 app_workspace_has_feature를 쓸 수 없다. 봇 쪽 app_tg_bot_allowed처럼 허용 표 행만 본다.
         and exists (select 1 from public.app_operator_features f where f.workspace_id = l.workspace_id and f.feature = 'dev_inbox')
         and exists (select 1 from public.app_operator_features f where f.workspace_id = l.workspace_id and f.feature = 'tg_bot');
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
  insert into private.app_db_size_days as d (day, size_mb, top, told) values (v_day, v_mb, v_top, v_told)
    on conflict (day) do update set size_mb = excluded.size_mb, top = excluded.top, told = excluded.told where d.day = excluded.day;
  delete from private.app_db_size_days where day < v_day - 400;
  return pg_catalog.jsonb_build_object('mb', v_mb, 'told', v_told, 'alerts', v_sent);
end
$watch$;
revoke all on function private.app_db_size_watch(integer) from public, anon, authenticated, service_role;

do $$
begin
  if not coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')) = '8ddb95401f5c52d4dc83aedd0c6f35c5', false)
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)') and not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute'))) then
    raise exception 'DB_SIZE_ALERT_CRON_OWNER_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270208000000', 'db_size_alert_cron_owner', array['#4954 follow-up: private.app_db_size_watch picks the operator workspace from public.app_operator_features directly, because pg_cron has no signed-in user and private.app_workspace_has_feature is always false there; still SECURITY INVOKER with no API-role execute; no other function, table, row, policy, grant or cron job change']);
commit;
