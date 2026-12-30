begin;
-- 봇 `습관` 답에서 걷기 숫자가 빠지던 고장(동그라미는 차는데 글은 '기록 없음').
-- 원인: private.app_mcp_w_tgb_habits_week(20261226040000_tg_bot_life)가 기록 줄을 네 종류만 골라 걷기('steps', 20261221090000_repeat_steps) 줄을 빼고 준다.
-- 무엇: 같은 서명·INVOKER·search_path ''·같은 실행권으로 다시 만들고 종류 목록에 'steps' 하나만 더한다. 나머지 글자는 그대로다.
-- 지키는 것: 봇 읽기 문지기·생활 허용 확인·입력 검사(62일까지)·주인 RLS 그대로. 표·칸·정책·권한·행 변경 없음. 기간 안 걷기 줄은 하루 한 줄이다.
-- 운영 함수가 저장소 판(원문 md5)과 다르면 멈춘다.
-- 짝: docs/20270131001000_tg_bot_habit_steps.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270131001000')
     or not ((select count(*) from supabase_migrations.schema_migrations where (version = '20261226040000' and name = 'tg_bot_life') or (version = '20261221090000' and name = 'repeat_steps')) = 2)
     or not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and not p.prosecdef and p.provolatile = 'v' and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '1a17ada0f55c77da9fc2925ef03604e6') = 1)
     or not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)) = 1)
     or not ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_repeat_entries') and c.conname = 'app_repeat_entries_kind_check' and c.convalidated and pg_get_constraintdef(c.oid) like '%''steps''%') = 1) then
    raise exception 'TG_BOT_HABIT_STEPS_PREREQUISITE_CHANGED; stop';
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
                 and e.kind in ('distance', 'meal', 'drink', 'sets', 'steps')), '[]'::jsonb)));
end
$$;
revoke all on function private.app_mcp_w_tgb_habits_week(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_habits_week(jsonb) to authenticated;

do $$
begin
  if not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and not p.prosecdef and p.provolatile = 'v' and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'eabd73ad87954b80f75493d37bf56fd0') = 1)
     or not ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)') and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)) = 1) then
    raise exception 'TG_BOT_HABIT_STEPS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270131001000', 'tg_bot_habit_steps', array['private.app_mcp_w_tgb_habits_week (bot habit week read) also returns steps rows of app_repeat_entries; same signature, invoker, search_path, gate, feature check, limits and execute grant; no table, policy, grant or row change']);
commit;
