begin;
-- 약속 이력 한 장 DB(요청 #4696, 설계 docs/design/ledger-commitment-auto.md 2.2절·10절 4번·A5, 2026-12-25 사용자 결정).
-- 앞 단계 가운데 이미 운영 코드에 있는 것(더하지 않음): 근거 줄 칸 said_on·said_by·said_where(20261218110000), 대체 때 근거 줄 옮기기
--   (private.app_ledger_copy_lines — 자동 기록·앱 닫기·Claude 연결 고치기 모두, 20261218110100·20261221193000), 확인일 종류 follow_up_basis와 +14일 트리거.
-- 무엇:
--   1) private.app_ledger_promise_due(작업공간, 약속): 말한 기한. 저절로 붙인 확인일(auto)이면 빈 값 — 단 사용자가 '2주 뒤에 다시'로 미룬 것이면 그 앞 약속의 말한 기한.
--   2) public.app_ledger_promise_history(약속): 약속 이력 읽기. 대체된 옛 약속까지 이어 읽고 원문(source_id)마다 한 줄.
--      횟수 = 기다리던 동안의 서로 다른 원문 수(지킴·취소를 알린 원문은 closed 줄로 가르고 세지 않음), 기한 미룸 = 말한 기한이 뒤로 간 수(사용자가 미룬 것·같은 일 묶기는 세지 않음),
--      같은 상대의 다른 약속 개수. 모르는 칸은 null. 글로 복사에 쓸 제목·기한(copy)은 통화·내부 전략(S2)에서 나온 것이면 뺀다. 폐기된 약속은 '없음'.
--   3) 있는 닫기 함수 둘(20261221193000)을 같은 이름·인자로 다시 만들어 'later'(2주 뒤에 다시)를 더한다: 옛 약속은 대체됨 + 확인일만 오늘 + 14일(auto)인 새 약속.
--      새 약속은 아직 기다리는 중이라 근거 줄과 모든 연결(매달린 사건 포함)을 이어받는다. 옛 약속의 연결은 그대로 둔다.
--      지킴·됐어의 동작·답은 그대로라 지금 화면과 텔레그램 봇이 그대로 돈다(봇 도구는 fulfilled·cancelled만 받는다).
-- 권한: 모두 SECURITY INVOKER·search_path 빈칸·authenticated만 실행(PUBLIC·anon·service_role 없음). 표 RLS(주인만)를 그대로 지난다.
--   이력 읽기와 'later'는 운영자 작업공간 기능(full_app)이 없으면 서버가 거절한다. 표·칸·정책·RLS·트리거·표 권한·자료 변경 없음. AI 호출 없음.
-- 되돌리기: docs/20261229070000_ledger_promise_history.rollback.sql(SQL Editor 전용 — 새 함수 둘을 지우고 닫기 함수 둘을 앞 정의로).
-- 짝: docs/20261229070000_ledger_promise_history.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229070000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261221193000' and name = 'ledger_commitment_close') <> 1
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname in ('public', 'private') and p.proname in ('app_ledger_promise_history', 'app_ledger_promise_due'))
     -- 다시 만들 함수 둘이 앞 판(20261221193000) 본문 그대로다.
     or (select count(*) from pg_proc where not prosecdef and proconfig = array['search_path=""'] and (
          (oid = to_regprocedure('public.app_ledger_commitment_close(uuid,text)') and md5(prosrc) = 'db07c46892ab3f632e2c9ab368281a4d')
          or (oid = to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') and md5(prosrc) = '2e79c566e97da16bdfa7451fc954fff7'))) <> 2
     or not has_function_privilege('authenticated', to_regprocedure('private.app_workspace_has_feature(uuid,text)'), 'execute')
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_ledger_record_sources') and attname in ('said_on', 'said_by', 'said_where') and not attisdropped) <> 3
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_ledger_records') and not tgisinternal
           and tgname in ('app_ledger_records_audit', 'app_ledger_records_touch', 'app_ledger_records_assign_id', 'app_ledger_records_follow_up')
           and tgenabled = 'O') <> 4
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_ledger_records'), to_regclass('public.app_ledger_record_sources'),
          to_regclass('public.app_ledger_sources'), to_regclass('public.app_ledger_audit'))) <> 4
     or has_table_privilege('anon', 'public.app_ledger_records', 'select,insert,update,delete') then
    raise exception 'LEDGER_PROMISE_HISTORY_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 말한 기한. '2주 뒤에 다시'로 미룬 약속과, 확인일이 그대로 이어진 약속은 앞 약속으로 거슬러 간다. 새 기한 없이 미뤄진 약속(자동 기록)은 거기서 멈춰 빈 값.
create function private.app_ledger_promise_due(p_workspace_id uuid, p_record_id uuid)
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive back(id, follow_up_on, basis, n) as (
    select r.id, r.follow_up_on, r.follow_up_basis, 0 from public.app_ledger_records r
     where r.workspace_id = p_workspace_id and r.id = p_record_id and r.kind = 'commitment'
    union
    select o.id, o.follow_up_on, o.follow_up_basis, b.n + 1
      from back b join public.app_ledger_records o on o.superseded_by = b.id
     where o.workspace_id = p_workspace_id and o.kind = 'commitment' and b.n < 50 and b.basis = 'auto'
       and (o.supersede_reason = '사용자가 2주 뒤에 다시 보기로 함' or o.follow_up_on = b.follow_up_on)
  )
  select b.follow_up_on from back b where b.basis is distinct from 'auto' and b.follow_up_on is not null order by b.n, b.follow_up_on desc limit 1
$$;

-- 2) 약속 이력 한 장.
create function public.app_ledger_promise_history(p_record_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  c_merge constant text[] := array['같은 일을 대표 기록으로 묶음', '같은 약속을 대표 기록으로 묶음'];
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  r public.app_ledger_records%rowtype;
  nx public.app_ledger_records%rowtype;
  pv public.app_ledger_records%rowtype;
  v_chain uuid[];
  v_unsafe uuid[];
  v_lines jsonb;
  v_count integer;
  v_delays integer;
  v_due date;
  v_others jsonb;
  v_who text;
  v_safe boolean;
  v_title text;
  v_title_done boolean := false;
  v_copy_due date;
  v_due_done boolean;
begin
  if p_record_id is null then
    raise exception using errcode = '22023', message = 'LEDGER_HISTORY_BAD_INPUT';
  end if;
  -- 운영자 기능(full_app)이 있는 작업공간의 주인만. 자료를 읽기 전에 거절한다(#5071).
  if not ('full_app' = any (public.app_my_features())) then
    raise exception using errcode = '42501', message = 'LEDGER_HISTORY_NOT_ALLOWED';
  end if;
  select * into r from public.app_ledger_records x where x.id = p_record_id and x.kind = 'commitment';
  if not found or not private.app_is_workspace_owner(r.workspace_id) or not private.app_workspace_has_feature(r.workspace_id, 'full_app') then
    raise exception using errcode = 'P0002', message = 'LEDGER_HISTORY_NOT_FOUND';
  end if;
  -- 이미 대체된 약속을 물었으면 지금 살아 있는 약속으로.
  for i in 1..50 loop
    exit when r.superseded_by is null;
    select * into nx from public.app_ledger_records x where x.workspace_id = r.workspace_id and x.id = r.superseded_by and x.kind = 'commitment';
    exit when not found;
    r := nx;
  end loop;
  -- 폐기된 약속(되돌린 '2주 뒤에 다시'의 새 약속 등)은 이력을 주지 않는다.
  if r.validity = 'retired' then
    raise exception using errcode = 'P0002', message = 'LEDGER_HISTORY_NOT_FOUND';
  end if;
  with recursive chain(id, n) as (
    select r.id, 0
    union
    select o.id, c.n + 1 from chain c join public.app_ledger_records o on o.superseded_by = c.id
     where o.workspace_id = r.workspace_id and o.kind = 'commitment' and c.n < 50
  )
  select pg_catalog.array_agg(distinct c.id) into v_chain from chain c;

  -- 원문마다 한 줄. 대체 때 옮겨 적은 같은 근거 줄은 한 번만 센다. 처음 적힌 약속이 S2면 그 줄도 내부 줄이다.
  with rs as (
    select s.id, s.source_id, s.locator, s.said_on, s.said_by, s.said_where, s.created_at, x.created_at as rec_at, x.sensitivity, x.commitment_status
      from public.app_ledger_record_sources s join public.app_ledger_records x on x.id = s.record_id and x.workspace_id = s.workspace_id
     where s.workspace_id = r.workspace_id and s.record_id = any (v_chain)
  ), one as (
    select rs.source_id,
           (pg_catalog.array_agg(rs.said_on order by rs.created_at, rs.id) filter (where rs.said_on is not null))[1] as said_on,
           (pg_catalog.array_agg(rs.said_by order by rs.created_at, rs.id) filter (where rs.said_by is not null))[1] as said_by,
           (pg_catalog.array_agg(rs.said_where order by rs.created_at, rs.id) filter (where rs.said_where is not null))[1] as said_where,
           (pg_catalog.array_agg(rs.sensitivity order by rs.created_at, rs.rec_at))[1] as first_sens,
           pg_catalog.bool_or(rs.commitment_status in ('waiting', 'broken')) as while_open,
           pg_catalog.min(rs.created_at) as at
      from rs group by rs.source_id
  ), said as (
    select q.source_id, pg_catalog.jsonb_agg(q.locator order by q.at, q.locator) as quotes
      from (select rs.source_id, rs.locator, pg_catalog.min(rs.created_at) as at from rs where pg_catalog.btrim(rs.locator) <> '' group by rs.source_id, rs.locator) q
     group by q.source_id
  ), line as (
    select o.source_id, coalesce(o.said_on, s.source_date) as day, o.said_by, o.said_where, o.at, s.title, s.doc_type, s.location, s.drive_file_id, d.quotes,
           -- 기다린 적이 없는 약속(처음부터 지킴으로 적힌 것)은 모든 원문이 약속한 자리다.
           not o.while_open and exists (select 1 from public.app_ledger_records x where x.id = any (v_chain) and x.commitment_status in ('waiting', 'broken')) as closed,
           case when s.doc_type = 'call_transcript' or s.location like 'web2:call:%' then 'call' when s.sensitivity = 'S2' or o.first_sens = 'S2' then 'internal' end as skip
      from one o join public.app_ledger_sources s on s.id = o.source_id and s.workspace_id = r.workspace_id left join said d on d.source_id = o.source_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('day', l.day, 'by', l.said_by, 'place', l.said_where, 'quotes', coalesce(l.quotes, '[]'::jsonb),
             'source', l.title, 'doc_type', l.doc_type, 'location', l.location, 'drive_file_id', l.drive_file_id, 'closed', l.closed, 'skip', l.skip)
           order by l.day desc nulls last, l.at desc, l.source_id), '[]'::jsonb),
         (pg_catalog.count(*) filter (where not l.closed))::integer,
         pg_catalog.array_agg(l.source_id) filter (where l.skip is not null)
    into v_lines, v_count, v_unsafe from line l;
  v_unsafe := coalesce(v_unsafe, '{}'::uuid[]);

  -- 기한 미룸: 말한 기한이 뒤로 갔거나, 말한 기한이 있던 약속이 새 기한 없이 미뤄진 것. 같은 미룸은 한 번.
  v_due := private.app_ledger_promise_due(r.workspace_id, r.id);
  select pg_catalog.count(distinct (e.was, e.now_due))::integer into v_delays
    from (select private.app_ledger_promise_due(r.workspace_id, o.id) as was, case when n.follow_up_basis is distinct from 'auto' then n.follow_up_on end as now_due,
                 o.follow_up_on as old_on, n.follow_up_on as new_on, n.commitment_status
            from public.app_ledger_records o join public.app_ledger_records n on n.id = o.superseded_by and n.workspace_id = o.workspace_id and n.kind = 'commitment'
           where o.workspace_id = r.workspace_id and o.id = any (v_chain) and o.id <> r.id
             and coalesce(o.supersede_reason, '') <> all (c_merge || '사용자가 2주 뒤에 다시 보기로 함'::text)) e
   where e.was is not null and (e.now_due > e.was or (e.now_due is null and e.commitment_status = 'waiting' and e.new_on is distinct from e.old_on));

  -- 글로 복사에 쓸 제목·기한: 그 글이 처음 적힌 약속까지 거슬러 가, 내부 전략(S2)이나 통화에서 만들어진 것이면 쓰지 않는다(제목은 더 앞의 것으로).
  v_due_done := v_due is null;
  nx := r;
  for i in 1..50 loop
    select * into pv from public.app_ledger_records o
     where o.workspace_id = r.workspace_id and o.superseded_by = nx.id and o.kind = 'commitment' and coalesce(o.supersede_reason, '') <> all (c_merge)
     order by o.created_at desc, o.id limit 1;
    v_safe := nx.sensitivity <> 'S2' and not exists (
      select 1 from public.app_ledger_record_sources s
       where s.workspace_id = r.workspace_id and s.record_id = nx.id and s.source_id = any (v_unsafe) and s.created_at = nx.created_at
         and not exists (select 1 from public.app_ledger_record_sources b join public.app_ledger_records o on o.id = b.record_id
                          where o.workspace_id = r.workspace_id and o.superseded_by = nx.id and b.source_id = s.source_id and b.created_at < nx.created_at));
    if not v_title_done and (pv.id is null or pv.title is distinct from nx.title) and v_safe then
      v_title := nx.title;
      v_title_done := true;
    end if;
    if not v_due_done and nx.follow_up_basis is distinct from 'auto' and nx.follow_up_on = v_due
       and (pv.id is null or pv.follow_up_on is distinct from nx.follow_up_on or pv.follow_up_basis = 'auto') then
      v_copy_due := case when v_safe then v_due end;
      v_due_done := true;
    end if;
    exit when pv.id is null or (v_title_done and v_due_done);
    nx := pv;
  end loop;

  -- 같은 상대의 다른 약속(띄어쓰기·대소문자만 맞춤). 됐어(취소)·폐기·대체된 것은 뺀다. 안 지킴 = 말한 기한이 지났고 지킨 기록이 없음.
  v_who := pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.normalize(r.counterparty, 'NFKC')), '\s+', '', 'g');
  with o as (
    select x.id, x.title, x.commitment_status, x.follow_up_on, x.follow_up_basis,
           case when x.follow_up_basis = 'auto' then private.app_ledger_promise_due(r.workspace_id, x.id) else x.follow_up_on end as due
      from public.app_ledger_records x
     where x.workspace_id = r.workspace_id and x.kind = 'commitment' and x.id <> r.id and x.superseded_by is null and x.validity in ('current', 'needs_check', 'fulfilled')
       and pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.normalize(x.counterparty, 'NFKC')), '\s+', '', 'g') = v_who
  ), s as (
    select o.*, case when o.commitment_status = 'fulfilled' then 'kept' when o.commitment_status in ('waiting', 'broken') and o.due < v_today then 'late'
                     when o.commitment_status = 'waiting' then 'waiting' end as state from o
  ), n as (
    select s.*, pg_catalog.row_number() over (order by pg_catalog.array_position(array['late', 'waiting', 'kept'], s.state), case when s.state = 'kept' then null else coalesce(s.due, s.follow_up_on) end nulls last,
             s.follow_up_on desc nulls last, s.id) as k from s where s.state is not null
  )
  select pg_catalog.jsonb_build_object('kept', pg_catalog.count(*) filter (where n.state = 'kept'), 'late', pg_catalog.count(*) filter (where n.state = 'late'),
           'waiting', pg_catalog.count(*) filter (where n.state = 'waiting'),
           'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'title', n.title, 'state', n.state, 'due', n.due,
              'check', case when n.commitment_status = 'waiting' and n.follow_up_basis = 'auto' then n.follow_up_on end) order by n.k) filter (where n.k <= 30), '[]'::jsonb))
    into v_others from n;

  return pg_catalog.jsonb_build_object('id', r.id, 'title', r.title, 'counterparty', r.counterparty, 'status', r.commitment_status,
    'due', v_due, 'check', case when r.commitment_status = 'waiting' and r.follow_up_basis = 'auto' then r.follow_up_on end,
    'count', v_count, 'delays', v_delays, 'lines', v_lines, 'others', v_others,
    'copy', pg_catalog.jsonb_build_object('title', v_title, 'due', v_copy_due), 'today', v_today);
end
$$;

-- 3) 약속 닫기: 앞 판 + 'later'(2주 뒤에 다시). 확인필요 표시는 그대로 이어받는다.
create or replace function public.app_ledger_commitment_close(p_record_id uuid, p_to text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  o public.app_ledger_records%rowtype;
  v_new uuid;
  v_new_lid text;
  v_n integer;
begin
  if p_record_id is null or p_to is null or p_to not in ('fulfilled', 'cancelled', 'later') then
    raise exception using errcode = '22023', message = 'LEDGER_CLOSE_BAD_INPUT';
  end if;
  select * into o from public.app_ledger_records r where r.id = p_record_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'LEDGER_CLOSE_NOT_FOUND';
  end if;
  if not private.app_is_workspace_owner(o.workspace_id) then
    raise exception using errcode = '42501', message = 'LEDGER_CLOSE_NOT_OWNER';
  end if;
  if p_to = 'later' and not private.app_workspace_has_feature(o.workspace_id, 'full_app') then
    raise exception using errcode = '42501', message = 'LEDGER_CLOSE_NOT_ALLOWED';
  end if;
  if o.kind <> 'commitment' or o.commitment_status is distinct from 'waiting' or o.superseded_by is not null
     or o.validity not in ('current', 'needs_check') then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_CHANGED';
  end if;

  insert into public.app_ledger_records (workspace_id, kind, title, summary, scope, topic_id, sensitivity, importance, validity,
    confidence, verification, date_start, date_end, date_precision, date_note, event_status, decision_type, decision_reason,
    evidence_type, counterparty, commitment_status, follow_up_on, follow_up_basis, event_turn, note)
  values (o.workspace_id, o.kind, o.title, o.summary, o.scope, o.topic_id, o.sensitivity, o.importance,
    case p_to when 'later' then o.validity else 'current' end,
    o.confidence, o.verification, o.date_start, o.date_end, o.date_precision, o.date_note, o.event_status, o.decision_type, o.decision_reason,
    o.evidence_type, o.counterparty, case p_to when 'later' then 'waiting' else p_to end,
    case p_to when 'later' then (pg_catalog.now() at time zone 'Asia/Seoul')::date + 14 else o.follow_up_on end,
    case p_to when 'later' then 'auto' else o.follow_up_basis end, o.event_turn, o.note)
  returning id, ledger_id into v_new, v_new_lid;

  -- 근거 줄과 조직·사업·회의 연결을 옮겨 적는다(옛 줄 것은 그대로). 다른 원장 기록과의 연결은 지킴·됐어면 옛 줄에 두고,
  -- 'later'면 함께 옮겨 적는다: 새 약속이 아직 기다리는 중이라 매달린 사건(belongs_to)으로 조직을 찾는 곳에서 빠지지 않게(자동 고치기 app_auto_ledger_replace와 같음).
  perform private.app_ledger_copy_lines(o.workspace_id, o.id, v_new);
  insert into public.app_ledger_links (workspace_id, record_id, target_record_id, target_organization_id, target_project_id, target_meeting_id, relation, note)
  select o.workspace_id, v_new, l.target_record_id, l.target_organization_id, l.target_project_id, l.target_meeting_id, l.relation, l.note
    from public.app_ledger_links l
   where l.record_id = o.id and l.workspace_id = o.workspace_id and (p_to = 'later' or l.target_record_id is null);

  update public.app_ledger_records r
     set validity = 'superseded', superseded_by = v_new,
         supersede_reason = case p_to when 'fulfilled' then '사용자가 지킴으로 닫음'
           when 'later' then '사용자가 2주 뒤에 다시 보기로 함' else '사용자가 됐어로 닫음' end
   where r.id = o.id and r.workspace_id = o.workspace_id and r.superseded_by is null and r.commitment_status = 'waiting';
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_CHANGED';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_new, 'ledger_id', v_new_lid, 'replaced', o.ledger_id, 'status', p_to);
end
$$;

-- 4) 닫기 되돌리기: 앞 판 + 'later'로 만든 새 약속.
create or replace function public.app_ledger_commitment_close_undo(p_new_id uuid)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  x public.app_ledger_records%rowtype;
  o public.app_ledger_records%rowtype;
  a public.app_ledger_audit%rowtype;
  v_prev text;
  v_reason text;
  v_n integer;
begin
  if p_new_id is null then
    raise exception using errcode = '22023', message = 'LEDGER_CLOSE_BAD_INPUT';
  end if;
  select * into x from public.app_ledger_records r where r.id = p_new_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'LEDGER_CLOSE_NOT_FOUND';
  end if;
  if not private.app_is_workspace_owner(x.workspace_id) then
    raise exception using errcode = '42501', message = 'LEDGER_CLOSE_NOT_OWNER';
  end if;
  select pg_catalog.count(*)::integer into v_n from public.app_ledger_records r
   where r.workspace_id = x.workspace_id and r.superseded_by = x.id;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  select * into o from public.app_ledger_records r where r.workspace_id = x.workspace_id and r.superseded_by = x.id for update;
  select * into a from public.app_ledger_audit au
   where au.workspace_id = x.workspace_id and au.target_table = 'records' and au.target_id = o.id and au.event = 'row_update'
   order by au.created_at desc limit 1;
  if x.kind <> 'commitment' or x.commitment_status not in ('fulfilled', 'cancelled', 'waiting')
     or not (x.validity = 'current' or (x.commitment_status = 'waiting' and x.validity = 'needs_check'))
     or x.updated_at <> x.created_at
     or o.kind <> 'commitment' or o.validity <> 'superseded' or o.commitment_status is distinct from 'waiting'
     or o.supersede_reason is distinct from (case x.commitment_status when 'fulfilled' then '사용자가 지킴으로 닫음'
          when 'waiting' then '사용자가 2주 뒤에 다시 보기로 함' else '사용자가 됐어로 닫음' end)
     -- 옛 줄의 마지막 감사 기록이 닫은 그 거래(새 줄을 만든 때)의 '대체됨' 바꿈이어야 한다.
     or a.id is null or a.created_at <> x.created_at or not (a.detail -> 'before' ? 'superseded_by')
     or coalesce(a.detail -> 'before' ->> 'validity', '') not in ('current', 'needs_check')
     or exists (select 1 from public.app_ledger_audit au where au.target_id = x.id and au.target_table = 'records')
     or exists (select 1 from public.app_ledger_record_changes c where c.record_id = x.id)
     or exists (select 1 from public.app_ledger_record_sources s where s.record_id = x.id and s.created_at <> x.created_at)
     or exists (select 1 from public.app_ledger_links l where l.record_id = x.id and l.created_at <> x.created_at)
     or exists (select 1 from public.app_ledger_links l where l.target_record_id = x.id) then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  v_prev := a.detail -> 'before' ->> 'validity';
  v_reason := case when a.detail -> 'before' ? 'supersede_reason' then a.detail -> 'before' ->> 'supersede_reason' else o.supersede_reason end;

  update public.app_ledger_records r
     set validity = v_prev, superseded_by = null, supersede_reason = v_reason
   where r.id = o.id and r.workspace_id = x.workspace_id and r.validity = 'superseded' and r.superseded_by = x.id;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  update public.app_ledger_records r set validity = 'retired'
   where r.id = x.id and r.workspace_id = x.workspace_id and r.validity = x.validity;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception using errcode = '55000', message = 'LEDGER_CLOSE_UNDO_CHANGED';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'id', o.id, 'restored', o.ledger_id, 'retired', x.ledger_id);
end
$$;

revoke all on function private.app_ledger_promise_due(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.app_ledger_promise_history(uuid) from public, anon, authenticated, service_role;
revoke all on function public.app_ledger_commitment_close(uuid, text) from public, anon, service_role;
revoke all on function public.app_ledger_commitment_close_undo(uuid) from public, anon, service_role;
grant execute on function private.app_ledger_promise_due(uuid, uuid) to authenticated;
grant execute on function public.app_ledger_promise_history(uuid) to authenticated;
grant execute on function public.app_ledger_commitment_close(uuid, text) to authenticated;
grant execute on function public.app_ledger_commitment_close_undo(uuid) to authenticated;

-- 사후 확인: 네 함수가 INVOKER·search_path 빈칸·authenticated만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_ledger_promise_history(uuid)'), to_regprocedure('private.app_ledger_promise_due(uuid,uuid)'),
           to_regprocedure('public.app_ledger_commitment_close(uuid,text)'), to_regprocedure('public.app_ledger_commitment_close_undo(uuid)'))
           and not prosecdef and proconfig = array['search_path=""']
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')
           and coalesce(proacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 4 then
    raise exception 'LEDGER_PROMISE_HISTORY_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229070000', 'ledger_promise_history', array['LEDGER promise history (request 4696): new read function public.app_ledger_promise_history(uuid) and helper private.app_ledger_promise_due(uuid,uuid); app_ledger_commitment_close and its undo re-created with the extra value later (check again in 14 days, superseded + new record). All SECURITY INVOKER, empty search_path, execute for authenticated only; history and later need the full_app feature. No table, column, grant, policy, RLS, trigger or row change.']);
commit;
