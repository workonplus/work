begin;
-- 일정 전 한 장(이슈 #4696, 2026-12-25 사용자 결정: 전용 텔레그램 봇으로 보낸다). 설계: docs/design/ledger-commitment-auto.md 2.3절, 고른 안: docs/design/approved/event-sheet-bot.md.
-- 하는 것(둘):
--   1) 새 읽기 함수 private.app_mcp_tgb_event_sheet(작업공간, 일정 제목, 붙인 조직): 조직 하나의 지난 경과·안 지킨 약속·쓸 근거와 할 일을 찾을 재료를 고른다.
--      SECURITY INVOKER라 봇의 위임 열쇠(주인 로그인)와 원장 표의 주인만 정책으로만 읽는다. 아무것도 저장하지 않고 AI를 부르지 않는다.
--   2) 있는 봇 도구 tgb_meeting_brief에 입력 모양 하나를 더한다: {sheet: true, title, orgs?}. 앞 모양({title, since?, limit?})의 답은 글자까지 그대로다.
-- 왜 새 도구 이름을 만들지 않나: 이름을 더하면 문지기·도구 목록·기록 표 제약을 모두 다시 만들어야 한다. 같은 '회의 준비 읽기'이므로
--   지금 문지기(봇 연결만·tg_bot 작업공간만·읽기 상한·읽기 기록)를 그대로 지나는 있는 도구를 넓힌다.
-- 권한 길: 아침 알림의 지난 약속(tgb_alerts_due)과 같다. 예약은 서버 키로 깰 시각만 보고, 원장은 봇 연결의 위임 열쇠로만 읽는다.
--   service_role에 원장 권한을 주지 않고 RLS·정책·표 권한·문지기를 바꾸지 않는다.
-- 통화에서 나온 줄(call)·내부 전략 줄(S2, internal)은 본인 전용 봇이라 보이되 표시를 함께 준다. 폐기·대체 기록은 뺀다.
-- 이 파일만 먼저 들어가도 지금 봇은 그대로 돈다(새 입력을 보내지 않음).
-- 승인형 DB workflow 확장 규칙 대상. 짝: docs/20261229080000_tgb_event_sheet.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version in ('20261218110000', '20261226000000', '20261226010000')) <> 3
     or exists (select 1 from supabase_migrations.schema_migrations where version = '20261229080000') then
    raise exception 'TGB_EVENT_SHEET_PREREQUISITE_CHANGED: migration records; stop';
  end if;
  if (select pg_catalog.md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.app_mcp_w_tgb_meeting_brief(jsonb)')) is distinct from 'd3a3812223f7a885b5a490abe5b4ae7a'
     or pg_catalog.to_regprocedure('private.app_mcp_tgb_event_sheet(uuid,text,uuid[])') is not null
     or pg_catalog.to_regprocedure('private.app_mcp_tgb_read_gate(text)') is null
     or pg_catalog.to_regprocedure('private.app_mcp_clip(text,integer)') is null
     or pg_catalog.to_regprocedure('private.app_mcp_w_text(jsonb,text,integer,boolean)') is null then
    raise exception 'TGB_EVENT_SHEET_PREREQUISITE_CHANGED: function source; stop';
  end if;
  -- 읽을 칸이 있고, 원장 표는 주인만(RLS 켬)이며 서버 키에는 닫혀 있어야 한다.
  if (select count(*) from pg_catalog.pg_attribute a where not a.attisdropped and (a.attrelid, a.attname) in (
        (pg_catalog.to_regclass('public.app_ledger_records'), 'event_turn'), (pg_catalog.to_regclass('public.app_ledger_records'), 'superseded_by'), (pg_catalog.to_regclass('public.app_ledger_records'), 'follow_up_basis'),
        (pg_catalog.to_regclass('public.app_ledger_organizations'), 'suborganization_id'), (pg_catalog.to_regclass('public.app_ledger_links'), 'target_organization_id'),
        (pg_catalog.to_regclass('public.app_ledger_record_sources'), 'source_id'), (pg_catalog.to_regclass('public.app_ledger_sources'), 'doc_type'),
        (pg_catalog.to_regclass('public.app_record_links'), 'google_task_id'), (pg_catalog.to_regclass('public.app_record_links'), 'organization_id'),
        (pg_catalog.to_regclass('public.app_suborganizations'), 'aliases'))) <> 10
     or (select count(*) from pg_catalog.pg_class c where c.relrowsecurity and c.oid in (pg_catalog.to_regclass('public.app_ledger_records'),
        pg_catalog.to_regclass('public.app_ledger_organizations'), pg_catalog.to_regclass('public.app_ledger_links'),
        pg_catalog.to_regclass('public.app_ledger_record_sources'), pg_catalog.to_regclass('public.app_ledger_sources'))) <> 5
     or pg_catalog.has_table_privilege('service_role', 'public.app_ledger_records', 'select')
     or pg_catalog.has_table_privilege('anon', 'public.app_ledger_records', 'select') then
    raise exception 'TGB_EVENT_SHEET_PREREQUISITE_CHANGED: tables; stop';
  end if;
end
$$;

-- 1) 한 장 고르기.
create function private.app_mcp_tgb_event_sheet(p_ws uuid, p_title text, p_orgs uuid[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_title text;
  v_match text;
  v_ids uuid[];
  v_names jsonb;
  v_recs uuid[];
  v_past jsonb;
  v_promises jsonb;
  v_count integer;
  v_evidence jsonb;
  v_tasks jsonb;
  v_words jsonb;
begin
  -- 1) 조직: 일정에 붙인 조직이 먼저다. 없으면 제목에 이름·다른 이름이 든 담당조직이 하나일 때만
  --    (app/record-window-model.mjs의 linkedOrgs·titleOrg와 같은 판정: 띄어쓰기·문장부호 무시, 두 글자 이상).
  if pg_catalog.cardinality(coalesce(p_orgs, '{}'::uuid[])) > 0 then
    v_match := 'attached';
    select pg_catalog.array_agg(k.id order by k.name, k.id), pg_catalog.jsonb_agg(private.app_mcp_clip(k.name, 100) order by k.name, k.id)
      into v_ids, v_names
      from (select o.id, o.name from public.app_suborganizations o
             where o.workspace_id = p_ws and o.deleted_at is null and o.id = any (p_orgs)) k;
  else
    v_match := 'title';
    v_title := pg_catalog.regexp_replace(p_title, '[[:space:]·.,()\[\]]', '', 'g');
    select pg_catalog.array_agg(k.id order by k.name, k.id), pg_catalog.jsonb_agg(private.app_mcp_clip(k.name, 100) order by k.name, k.id)
      into v_ids, v_names
      from (select o.id, o.name from public.app_suborganizations o
             where o.workspace_id = p_ws and o.deleted_at is null and o.active is not false
               and exists (select 1 from pg_catalog.unnest(pg_catalog.array_append(coalesce(o.aliases, '{}'::text[]), o.name)) x
                            where pg_catalog.char_length(pg_catalog.regexp_replace(x, '[[:space:]·.,()\[\]]', '', 'g')) >= 2
                              and pg_catalog.strpos(v_title, pg_catalog.regexp_replace(x, '[[:space:]·.,()\[\]]', '', 'g')) > 0)
             order by o.name, o.id limit 5) k;
  end if;
  if pg_catalog.cardinality(coalesce(v_ids, '{}'::uuid[])) = 0 or (v_match = 'title' and pg_catalog.cardinality(v_ids) > 1) then
    return pg_catalog.jsonb_build_object('ok', true, 'sheet', true, 'found', false,
      'match', case when pg_catalog.cardinality(coalesce(v_ids, '{}'::uuid[])) = 0 then 'none' else 'many' end, 'orgs', coalesce(v_names, '[]'::jsonb));
  end if;

  -- 2) 그 조직의 원장 기록: 폐기·대체된 것은 뺀다. 조직 연결이 하나도 없는 기록은 매달린 사건(belongs_to)의 조직을 따른다.
  select coalesce(pg_catalog.array_agg(r.id), '{}'::uuid[]) into v_recs
    from public.app_ledger_records r
   where r.workspace_id = p_ws and r.superseded_by is null and r.validity in ('current', 'fulfilled', 'needs_check')
     and (exists (select 1 from public.app_ledger_links l
                    join public.app_ledger_organizations g on g.id = l.target_organization_id and g.workspace_id = p_ws
                   where l.workspace_id = p_ws and l.record_id = r.id and g.status = 'active' and g.suborganization_id = any (v_ids))
       or (not exists (select 1 from public.app_ledger_links l
                        where l.workspace_id = p_ws and l.record_id = r.id and l.target_organization_id is not null)
           and exists (select 1 from public.app_ledger_links b
                         join public.app_ledger_links l on l.workspace_id = p_ws and l.record_id = b.target_record_id
                         join public.app_ledger_organizations g on g.id = l.target_organization_id and g.workspace_id = p_ws
                        where b.workspace_id = p_ws and b.record_id = r.id and b.relation = 'belongs_to'
                          and g.status = 'active' and g.suborganization_id = any (v_ids))));

  -- 3) 지난 경과 5줄: 최근 90일의 바뀐 일(타결·결렬·가결·후퇴)을 먼저 고르고 나머지는 최근 것부터. 보이는 차례는 날짜 역순.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', k.kind, 'title', private.app_mcp_clip(k.title, 200),
           'date', k.date_start, 'precision', k.date_precision, 'turn', k.event_turn, 'call', k.is_call, 'internal', k.sensitivity = 'S2',
           'check', k.validity = 'needs_check') order by k.date_start desc nulls last, k.created_at desc, k.id), '[]'::jsonb) into v_past
    from (select r.*, exists (select 1 from public.app_ledger_record_sources c join public.app_ledger_sources s on s.id = c.source_id and s.workspace_id = p_ws
                               where c.workspace_id = p_ws and c.record_id = r.id and (s.doc_type = 'call_transcript' or s.location like 'web2:call:%')) as is_call
            from public.app_ledger_records r
           where r.id = any (v_recs) and r.workspace_id = p_ws and r.kind in ('event', 'change', 'decision') and (r.date_start is null or r.date_start <= v_today)
           order by (r.event_turn is not null and coalesce(r.date_start >= v_today - 90, false)) desc, r.date_start desc nulls last, r.created_at desc, r.id
           limit 5) k;

  -- 4) 상대가 안 지킨 약속: 기한이 지났고 지킨 기록이 없음(또는 어김으로 적힘). 몇 번 약속했나 = 대체된 앞 약속까지 거슬러 서로 다른 원문 수.
  --    지난 약속 목록과 같은 조건이라 저절로 붙은 확인일(auto)이 지난 것도 든다. 말한 기한이 아니므로 auto 표시를 함께 준다.
  select pg_catalog.count(*)::integer into v_count from public.app_ledger_records r
   where r.id = any (v_recs) and r.workspace_id = p_ws and r.kind = 'commitment'
     and (r.commitment_status = 'broken' or (r.commitment_status = 'waiting' and r.follow_up_on < v_today));
  with recursive late as (
    select r.id, r.title, r.counterparty, r.follow_up_on, r.follow_up_basis, r.sensitivity, r.validity, r.created_at from public.app_ledger_records r
     where r.id = any (v_recs) and r.workspace_id = p_ws and r.kind = 'commitment'
       and (r.commitment_status = 'broken' or (r.commitment_status = 'waiting' and r.follow_up_on < v_today))
     order by r.follow_up_on desc nulls last, r.created_at desc, r.id limit 5
  ), chain(root, id) as (
    select l.id, l.id from late l
    union
    select c.root, p.id from chain c join public.app_ledger_records p on p.workspace_id = p_ws and p.superseded_by = c.id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', private.app_mcp_clip(l.title, 200), 'who', private.app_mcp_clip(l.counterparty, 60),
           'due', l.follow_up_on, 'auto', coalesce(l.follow_up_basis = 'auto', false),
           'times', greatest(1, (select pg_catalog.count(distinct s.source_id) from chain c
                                   join public.app_ledger_record_sources s on s.workspace_id = p_ws and s.record_id = c.id where c.root = l.id)),
           'call', exists (select 1 from public.app_ledger_record_sources c join public.app_ledger_sources s on s.id = c.source_id and s.workspace_id = p_ws
                            where c.workspace_id = p_ws and c.record_id = l.id and (s.doc_type = 'call_transcript' or s.location like 'web2:call:%')),
           'internal', l.sensitivity = 'S2', 'check', l.validity = 'needs_check')
           order by l.follow_up_on desc nulls last, l.created_at desc, l.id), '[]'::jsonb) into v_promises
    from late l;

  -- 5) 쓸 근거 5줄: 최근 것부터. 출처 이름은 근거 줄의 첫 출처.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', private.app_mcp_clip(k.title, 200), 'date', k.date_start, 'precision', k.date_precision,
           'source', private.app_mcp_clip(k.source_title, 60), 'call', k.is_call, 'internal', k.sensitivity = 'S2', 'check', k.validity = 'needs_check')
           order by k.date_start desc nulls last, k.created_at desc, k.id), '[]'::jsonb) into v_evidence
    from (select r.*, (select s.title from public.app_ledger_record_sources c join public.app_ledger_sources s on s.id = c.source_id and s.workspace_id = p_ws
                        where c.workspace_id = p_ws and c.record_id = r.id and s.status = 'active' order by c.created_at, c.id limit 1) as source_title,
                 exists (select 1 from public.app_ledger_record_sources c join public.app_ledger_sources s on s.id = c.source_id and s.workspace_id = p_ws
                          where c.workspace_id = p_ws and c.record_id = r.id and (s.doc_type = 'call_transcript' or s.location like 'web2:call:%')) as is_call
            from public.app_ledger_records r
           where r.id = any (v_recs) and r.workspace_id = p_ws and r.kind = 'evidence'
           order by r.date_start desc nulls last, r.created_at desc, r.id limit 5) k;

  -- 6) 우리 할 일의 재료: 그 조직에 이어진 구글 할 일 번호와, 할 일 제목에서 찾을 이름(조직·다른 이름·기다리는 약속의 상대 — '회사'처럼 짧은 말은 뺌). 할 일 글은 여기 없다.
  select coalesce(pg_catalog.jsonb_agg(k.google_task_id), '[]'::jsonb) into v_tasks
    from (select distinct l.google_task_id from public.app_record_links l
           where l.workspace_id = p_ws and l.organization_id = any (v_ids) and l.google_task_id is not null and l.status = 'confirmed' limit 200) k;
  select coalesce(pg_catalog.jsonb_agg(k.word), '[]'::jsonb) into v_words
    from (select distinct private.app_mcp_clip(x.word, 100) as word
            from (select o.name as word from public.app_suborganizations o where o.workspace_id = p_ws and o.id = any (v_ids)
                  union all select a.v from public.app_suborganizations o cross join lateral pg_catalog.unnest(coalesce(o.aliases, '{}'::text[])) a(v)
                             where o.workspace_id = p_ws and o.id = any (v_ids)
                  union all select r.counterparty from public.app_ledger_records r
                             where r.id = any (v_recs) and r.workspace_id = p_ws and r.kind = 'commitment' and r.commitment_status in ('waiting', 'broken')
                               and pg_catalog.char_length(pg_catalog.regexp_replace(r.counterparty, '[[:space:]·.,()\[\]]', '', 'g')) >= 3) x
           where pg_catalog.char_length(pg_catalog.regexp_replace(x.word, '[[:space:]·.,()\[\]]', '', 'g')) >= 2 limit 60) k;

  return pg_catalog.jsonb_build_object('ok', true, 'sheet', true, 'match', v_match, 'orgs', v_names,
    'found', pg_catalog.jsonb_array_length(v_past) + v_count + pg_catalog.jsonb_array_length(v_evidence) > 0,
    'past', v_past, 'promises', v_promises, 'promise_count', v_count, 'evidence', v_evidence, 'task_ids', v_tasks, 'task_words', v_words);
end
$$;
revoke all on function private.app_mcp_tgb_event_sheet(uuid, text, uuid[]) from public, anon, service_role;
grant execute on function private.app_mcp_tgb_event_sheet(uuid, text, uuid[]) to authenticated;

-- 2) 봇 도구에 한 장 입력을 더한다(앞 모양은 그대로).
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
  v_orgs uuid[];
begin
  perform private.app_mcp_w_keys(p_args, array['title', 'since', 'limit', 'sheet', 'orgs']);
  v_ws := private.app_mcp_tgb_read_gate('tgb_meeting_brief');
  -- 일정 전 한 장: {sheet: true, title, orgs?: 일정에 붙인 조직 id}. 고르기만 하고 저장하지 않는다.
  if p_args ? 'sheet' or p_args ? 'orgs' then
    if (p_args -> 'sheet') is distinct from 'true'::jsonb or p_args ? 'since' or p_args ? 'limit'
       or (p_args ? 'orgs' and pg_catalog.jsonb_typeof(p_args -> 'orgs') <> 'array') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if pg_catalog.jsonb_array_length(coalesce(p_args -> 'orgs', '[]'::jsonb)) > 10
       or exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(p_args -> 'orgs', '[]'::jsonb)) e
                   where pg_catalog.jsonb_typeof(e.value) <> 'string'
                      or (e.value #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select coalesce(pg_catalog.array_agg((e.value #>> '{}')::uuid), '{}'::uuid[]) into v_orgs
      from pg_catalog.jsonb_array_elements(coalesce(p_args -> 'orgs', '[]'::jsonb)) e;
    v_title := private.app_mcp_w_text(p_args, 'title', 200, false);
    if v_title is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    return pg_catalog.jsonb_build_object('result', private.app_mcp_tgb_event_sheet(v_ws, v_title, v_orgs));
  end if;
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

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229080000', 'tgb_event_sheet', array['Event sheet for the owner telegram bot (issue 4696): new read-only INVOKER function private.app_mcp_tgb_event_sheet; tgb_meeting_brief accepts sheet and orgs keys; no table, policy, grant, gate or service_role change']);
commit;
