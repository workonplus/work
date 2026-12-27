begin;
-- 20261223120000_tg_send_close_old의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 바꾼 함수를 앞 원문(20261215030000_tg_send_db)으로, 거둔 실행 권한 하나를 앞과 같게 되돌리고 기록 1행을 지운다.
-- ★ 보통은 실행하지 않는다: 이 SQL은 닫은 옛 갈래를 DB에서 다시 연다. 새 2단계에 문제가 생겨도 Edge만 직전 ref로 되돌리면 되고, DB는 닫힌 채로 둔다.
-- 꼭 되돌려야 하면 Edge(tg-send·mcp-read)는 이 변경이 든 판 그대로 둔다(그러면 옛 이름은 계속 USE_PREPARE). 표·행은 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create or replace function private.app_mcp_w_tg_send(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_text text;
  v_users bigint[];
  v_ready text;
  v_r jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['text', 'recipients']);
  v_ws := private.app_mcp_write_gate('web2_tg_send');
  v_text := private.app_mcp_w_text(p_args, 'text', 4096, true);
  if v_text is null or pg_catalog.jsonb_typeof(p_args -> 'recipients') is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_args -> 'recipients') not between 1 and 20
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_args -> 'recipients') e
                 where pg_catalog.jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[1-9][0-9]{0,15}$') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select pg_catalog.array_agg((e #>> '{}')::bigint order by o) into v_users
    from pg_catalog.jsonb_array_elements(p_args -> 'recipients') with ordinality x(e, o);
  if (select pg_catalog.count(distinct u) from pg_catalog.unnest(v_users) u) <> pg_catalog.cardinality(v_users) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ready := private.app_tg_send_ready(v_ws, true);
  if v_ready <> 'ok' then
    raise exception using errcode = 'PT403', message = v_ready;
  end if;
  v_r := private.app_tg_send_enqueue(v_ws, v_text, v_users);
  perform private.app_mcp_write_note(v_ws, 'web2_tg_send', 'tg_send', (v_r ->> 'job_id')::uuid, null, 'send', null,
    pg_catalog.cardinality(v_users), pg_catalog.char_length(v_text), null);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'tg_send', 'action', 'send',
    'job_id', v_r -> 'job_id', 'recipients', v_r -> 'recipients'));
end
$$;
revoke all on function private.app_mcp_w_tg_send(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tg_send(jsonb) to authenticated;
grant execute on function private.app_tg_send_enqueue(uuid, text, bigint[]) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261223120000' and name = 'tg_send_close_old';
commit;
