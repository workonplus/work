begin;
-- 20270208000000_db_size_alert_cron_owner 되돌리기(SQL Editor 전용): private.app_db_size_watch를 앞 판(20270205000000)으로 돌린다. 되돌리면 예약에서 크기 알림이 다시 가지 않는다(크기 기록은 계속된다).
-- 이미 넣은 텔레그램 알림 줄과 크기 기록은 그대로 둔다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20270208000000' and name = 'db_size_alert_cron_owner')
     or not coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')) = '8ddb95401f5c52d4dc83aedd0c6f35c5', false) then
    raise exception 'DB_SIZE_ALERT_CRON_OWNER_ROLLBACK: not applied or the function changed since; stop';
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
delete from supabase_migrations.schema_migrations where version = '20270208000000' and name = 'db_size_alert_cron_owner';
do $$
begin
  if not coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')) = '76c579e70a0c93172c2fc9cdd005e4ff', false)
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)') and not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute'))) then
    raise exception 'DB_SIZE_ALERT_CRON_OWNER_ROLLBACK_INCOMPLETE; stop';
  end if;
end
$$;
commit;
