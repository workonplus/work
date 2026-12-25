begin;
-- 20261229080000_tgb_event_sheet의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 다시 만들기·삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 것: tgb_meeting_brief를 앞 migration(20261226010000)의 글자 그대로 되돌리고, 한 장 고르기 함수를 지우고, 기록 1행을 지운다.
-- 그 뒤: 봇이 저녁 한 장을 보내지 않고 `한장` 명령은 '아직 준비 중'으로 답한다. 다른 알림·회의 준비는 그대로다. Edge를 먼저 되돌릴 필요는 없다.
-- 사라지는 것: 없음(저장한 것이 없다).
-- 순서: 20261229070000_ledger_promise_history와 20261226010000_tgb_alerts의 rollback보다 먼저 실행한다(둘 다 이 기록이 있으면 멈춘다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229080000' and name = 'tgb_event_sheet') <> 1 then
    raise exception 'TGB_EVENT_SHEET_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_meeting_brief(jsonb)')) is distinct from '02fb5287377c0ae5ea26c2dd9ec84502'
     or (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_tgb_event_sheet(uuid,text,uuid[])')) is distinct from '9a70d30033377f03495cd5b1375227fb' then
    raise exception 'TGB_EVENT_SHEET_ROLLBACK_BLOCKED: function source changed after this migration';
  end if;
end
$$;

create or replace function private.app_mcp_w_tgb_meeting_brief(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_title text;
  v_since timestamptz;
  v_limit integer;
  v_names jsonb;
  v_ids uuid[];
  v_records jsonb := '[]'::jsonb;
  v_last jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['title', 'since', 'limit']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_meeting_brief');
  v_title := pg_catalog.lower(private.app_mcp_w_text(p_args, 'title', 200, false));
  if v_title is null or (p_args ? 'since' and pg_catalog.jsonb_typeof(p_args -> 'since') <> 'string')
     or (p_args ? 'limit' and pg_catalog.jsonb_typeof(p_args -> 'limit') <> 'number') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  if p_args ? 'since' then
    if (p_args ->> 'since') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,15}(Z|[+-][0-9]{2}:[0-9]{2})$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_since := (p_args ->> 'since')::timestamptz;
  end if;
  v_limit := greatest(1, least(coalesce((p_args ->> 'limit')::numeric::integer, 3), 8));
  select pg_catalog.array_agg(k.id order by k.name), coalesce(pg_catalog.jsonb_agg(private.app_mcp_clip(k.name, 100) order by k.name), '[]'::jsonb)
    into v_ids, v_names
    from (select o.id, o.name from public.app_suborganizations o
           where o.workspace_id = v_ws and o.deleted_at is null and o.active is not false
             and ((pg_catalog.char_length(pg_catalog.btrim(o.name)) >= 2 and pg_catalog.strpos(v_title, pg_catalog.lower(pg_catalog.btrim(o.name))) > 0)
               or exists (select 1 from pg_catalog.unnest(coalesce(o.aliases, '{}'::text[])) x
                           where pg_catalog.char_length(pg_catalog.btrim(x)) >= 2 and pg_catalog.strpos(v_title, pg_catalog.lower(pg_catalog.btrim(x))) > 0))
           order by o.name limit 5) k;
  if pg_catalog.cardinality(coalesce(v_ids, '{}'::uuid[])) = 1 then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', (k.occurred_at at time zone 'Asia/Seoul')::date,
             'text', private.app_mcp_clip(k.raw_text, 300)) order by k.occurred_at desc), '[]'::jsonb) into v_records
      from (select u.occurred_at, u.raw_text from public.app_suborganization_updates u
             where u.organization_id = v_ids[1] and u.deleted_at is null
               and u.occurred_at > coalesce(v_since, pg_catalog.now() - interval '90 days')
             order by u.occurred_at desc limit v_limit) k;
  end if;
  select pg_catalog.jsonb_build_object('date', k.day, 'text', private.app_mcp_clip(k.body, 300)) into v_last
    from (select r.day, r.body from public.app_business_records r
            join public.app_spaces sp on sp.id = r.space_id and sp.workspace_id = v_ws and sp.deleted_at is null
           where r.workspace_id = v_ws and r.deleted_at is null and r.day < (pg_catalog.now() at time zone 'Asia/Seoul')::date
             and pg_catalog.char_length(pg_catalog.btrim(sp.name)) >= 2 and pg_catalog.strpos(v_title, pg_catalog.lower(pg_catalog.btrim(sp.name))) > 0
           order by r.day desc, r.id limit 1) k;
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'orgs', coalesce(v_names, '[]'::jsonb),
    'records', v_records, 'last', v_last));
end
$$;
revoke all on function private.app_mcp_w_tgb_meeting_brief(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_meeting_brief(jsonb) to authenticated;

drop function private.app_mcp_tgb_event_sheet(uuid, text, uuid[]);

delete from supabase_migrations.schema_migrations where version = '20261229080000' and name = 'tgb_event_sheet';
commit;
