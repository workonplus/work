begin;
-- 20270131001000_tg_bot_habit_steps의 짝 되돌리기. 함수를 앞 판(20261226040000_tg_bot_life) 원문으로 돌리고 이번 기록 1행만 지운다. 습관 기록은 건드리지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270131001000' and name = 'tg_bot_habit_steps') <> 1
     or not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and not p.prosecdef and p.provolatile = 'v' and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'eabd73ad87954b80f75493d37bf56fd0') = 1) then
    raise exception 'TG_BOT_HABIT_STEPS_ROLLBACK_BLOCKED: record or function differs';
  end if;
end
$$;

create or replace function private.app_mcp_w_tgb_habits_week(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_from date;
  v_to date;
begin
  perform private.app_mcp_w_keys(p_args, array['from', 'to']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_habits_week');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_from := coalesce(private.app_mcp_w_tgb_life_day(p_args, 'from'), v_today - pg_catalog.date_part('dow', v_today)::integer);
  v_to := coalesce(private.app_mcp_w_tgb_life_day(p_args, 'to'), least(v_from + 6, v_today));
  if v_to < v_from or v_to - v_from > 61 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
    'ok', true, 'today', v_today, 'from', v_from, 'to', v_to,
    'tracks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'name', t.name, 'shape', t.shape, 'cadence', t.cadence,
                 'per_week', t.per_week, 'weekdays', t.weekdays, 'fields', t.fields) order by t.sort, t.created_at)
                from public.app_repeat_tracks t
               where t.workspace_id = v_ws and t.archived_at is null and t.deleted_at is null), '[]'::jsonb),
    'checks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('track_id', c.track_id, 'day', c.day, 'num', c.num,
                 'minutes', c.minutes, 'memo', c.memo, 'version', c.updated_at) order by c.day, c.track_id)
                from public.app_repeat_checks c
                join public.app_repeat_tracks t on t.id = c.track_id and t.archived_at is null and t.deleted_at is null
               where c.workspace_id = v_ws and c.day between v_from and v_to), '[]'::jsonb),
    'entries', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', e.id, 'track_id', e.track_id, 'day', e.day, 'kind', e.kind,
                 'data', e.data, 'version', e.updated_at) order by e.day, e.sort, e.created_at)
                from public.app_repeat_entries e
                join public.app_repeat_tracks t on t.id = e.track_id and t.archived_at is null and t.deleted_at is null
               where e.workspace_id = v_ws and e.day between v_from and v_to and e.deleted_at is null
                 and e.kind in ('distance', 'meal', 'drink', 'sets')), '[]'::jsonb)));
end
$$;
revoke all on function private.app_mcp_w_tgb_habits_week(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habits_week(jsonb) to authenticated;

do $$
begin
  if not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and not p.prosecdef and p.provolatile = 'v' and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1a17ada0f55c77da9fc2925ef03604e6') = 1) then
    raise exception 'TG_BOT_HABIT_STEPS_ROLLBACK_BLOCKED: restored function differs';
  end if;
end
$$;
delete from supabase_migrations.schema_migrations where version = '20270131001000' and name = 'tg_bot_habit_steps';
commit;
