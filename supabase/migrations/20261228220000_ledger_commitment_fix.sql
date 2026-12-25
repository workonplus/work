begin;
-- 이미 쌓인 원장 약속 한 번 바로잡기(요청 #4723의 남은 것 + 요청 #4696의 겹친 약속). 원장 규칙(AGENTS.md 2절) 그대로: 지우지 않고 '대체됨', 제목·요지는 덮어쓰지 않는다.
-- 새로 생기는 것은 서버 AI 자동 기록(ai-assist)이 이미 막는다(통화 재료에 '통화 상대' 줄·방향 규칙, 같은 상대·같은 제목의 기다리는 약속은 근거만 더함).
--
-- 범위: 운영자 기능(통화)이 켜진 작업공간의 '기다리는 약속'(kind commitment, waiting, 현재유효·확인필요, 대체 아님)만.
--   사용자가 Claude 대화로 직접 넣거나 고친 기록(private.app_ledger_user_touched_at)은 건드리지 않는다(같은 약속 묶기에서는 대표로만 쓴다).
-- A) 통화 한 건에서만 나온 약속인데, 상대(counterparty)의 사람 이름이 그 통화의 상대 칸(손으로 고친 값, 또는 근거가 연락처 이름·텔레그램) 사람과 다른 것
--    → 상대만 통화 상대 칸 글로 바꾼 새 약속(확인필요)을 더하고, 옛 약속은 '대체됨'. 근거 줄·연결은 새 약속에 옮겨 적는다(옛 줄은 그대로).
--    두 이름 모두 확실할 때만(20261228200000의 app_call_person_part — 뒤에서부터 읽고 애매하면 빈칸).
--    제3자에게 한 약속일 수 있으면 건드리지 않는다: 그 이름이 통화 제목·요점(사용자가 고친 값 포함)이나 약속 자체의 제목·요지·메모에 있음 / 약속의 소속 글이 통화 상대 글에 없음.
--    → 통화 제목 맞추기(20261228210000)를 먼저 넣고, 사용자가 통화 목록을 훑어본 다음 넣는다.
--    제목·요지 글 속의 이름이나 '누가 누구에게 부탁했나'는 SQL로 고칠 수 없어 그대로다(새 약속을 '확인필요'로 두는 까닭). 남은 것은 사용자 대화로 고친다.
-- B) 같은 상대·같은 제목(공백·문장부호·대소문자만 다른 것)·같은 기한의 기다리는 약속이 여러 건 → 가장 새 것(사용자가 손댄 것이 있으면 그것)을 대표로 남기고
--    나머지는 대표로 '대체됨'. 근거 줄·조직/사업/회의 연결을 대표에 옮겨 적는다. 한 번 정리 함수(app_ledger_tidy)의 '같은 일 묶기'와 같은 자국을 남긴다.
--    기한이 서로 다르면(한쪽만 비어 있어도) 묶지 않는다. 숫자 사이 부호는 남겨 '1/23'과 '12/3'을 다른 글로 본다.
-- 고르기는 한 번: 원장 다섯 표의 쓰기를 먼저 잠그고, private 함수 app_ledger_commitment_fix_run()의 한 문장이 후보를 고르면서 실행 줄·새 약속을 넣고 변화 기록이 될 줄을 돌려준다. 뒤 문장들은 그 변화 기록만 보고 움직인다(다시 고르지 않는다).
-- 자국: 작업공간마다 실행 한 줄(app_ledger_auto_runs, run_kind tidy, counts.one_time_fix = 1)과 변화 기록(app_ledger_record_changes, route auto).
--    자국 모양이 자동 기록과 같아, 주인 로그인의 app_auto_ledger_undo(실행)로도 되돌릴 수 있다. 짝 rollback은 같은 일을 SQL로 한다.
-- 멈춤: 대체됨으로 바뀌는 약속이 100건을 넘거나, 이 거래에서 만든 기록·바뀐 기록·옮긴 줄의 수가 표시한 수와 하나라도 다르면 전체 취소.
-- 안 하는 것: 기록 지우기, 제목·요지 덮어쓰기, 폐기, 기존 표·칸·정책·권한·트리거·함수 변경, rtw_* 객체.
-- 짝: docs/20261228220000_ledger_commitment_fix.{precheck,snapshot,postcheck,rollback}.sql, .summary.md / 건수 세기(숫자만): docs/ops/ledger-commitment-fix-count.sql
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- 쓰기만 잠근다(읽기는 그대로). 다른 저장이 도는 중이면 5초 기다렸다가 전체 취소한다.
lock table public.app_ledger_auto_runs, public.app_ledger_records, public.app_ledger_record_sources, public.app_ledger_links, public.app_ledger_record_changes in share row exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261228220000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261218110100')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261228200000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261228210000')
     or to_regprocedure('private.app_call_person_part(text)') is null or to_regprocedure('private.app_call_name_clean(text,integer)') is null
     or to_regprocedure('private.app_ledger_user_touched_at(uuid)') is null or to_regprocedure('private.app_ledger_commitment_fix_run()') is not null
     or to_regclass('public.app_operator_features') is null or to_regclass('public.app_call_edits') is null
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_ledger_auto_runs') and attname in ('run_kind', 'counts') and not attisdropped) <> 2
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_ledger_records') and attname in ('follow_up_basis', 'event_turn') and not attisdropped) <> 2
     or exists (select 1 from public.app_ledger_auto_runs where status = 'running' and started_at > now() - interval '2 minutes') then
    raise exception 'LEDGER_COMMITMENT_FIX_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 한 문장: 후보를 한 번 고르고(a·b), 바로잡을 것이 있는 작업공간마다 실행 한 줄, A의 새 약속(상대만 바꾼 사본, 확인필요)을 넣고, 변화 기록(새 약속 created · 옛 약속 replaced)이 될 줄을 돌려준다.
--    새 약속의 id는 옛 id와 이 거래의 시각에서 정해진 값이다.
--    DB 주인만 부를 수 있고 이 거래에서 한 번만 쓴다. 치우기는 docs/20261228200000_call_title_helpers.rollback.sql(또는 짝 rollback)이 함께 한다.
create function private.app_ledger_commitment_fix_run()
returns table (workspace_id uuid, record_id uuid, action text, run_id uuid, detail jsonb)
language sql
volatile
security invoker
set search_path = ''
as $f$
with -- [고르는 글] docs/ops/ledger-commitment-fix-count.sql과 글자 그대로 같다(시험이 본다).
waiting as (
  select r.*, private.app_ledger_user_touched_at(r.id) is not null as touched, private.app_call_person_part(r.counterparty) as pp
    from public.app_ledger_records r
   where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null
     and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
), from_call as (
  -- 근거가 통화 한 건뿐인 약속과 그 통화의 믿을 만한 상대(손으로 고친 값, 또는 근거가 연락처 이름·텔레그램).
  select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason, r.counterparty, r.pp,
         w.basis, private.app_call_name_clean(w.who, 100) as who, private.app_call_person_part(w.who) as call_pp,
         regexp_replace(normalize(coalesce(c.title, '') || ' ' || c.points::text || ' ' || coalesce((e.vals - 'counterpart')::text, ''), NFC), '\s+', '', 'g') as call_words,
         regexp_replace(normalize(r.title || ' ' || r.summary || ' ' || r.note || ' ' || coalesce(r.decision_reason, ''), NFC), '\s+', '', 'g') as own_words
    from waiting r
    join lateral (
      select min(s.location) as location, count(distinct s.location) as calls,
             count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
        from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
       where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
    join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
    left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
    cross join lateral (select case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then 'edited' when c.counterpart_basis in ('contact', 'telegram') then c.counterpart_basis end as basis,
                               case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' else c.counterpart end as who) w
   where not r.touched and w.basis is not null
), differs as (
  -- 두 사람 이름이 모두 확실하고 서로 다른 것. 아래 세 표시 가운데 하나라도 있으면 통화 상대가 아닌 제3자에게 한 약속일 수 있다.
  select f.*, position((f.pp)[1] in f.call_words) > 0 as named_in_call, position((f.pp)[1] in f.own_words) > 0 as named_in_own,
         exists (select 1 from regexp_split_to_table(private.app_call_name_clean(f.counterparty, 200), '[\s_·,/()\[\]]+') o
                  where o <> '' and private.app_call_name_sure(o) = '' and not (o = any (private.app_call_name_roles())) and position(o in f.who) = 0) as other_org
    from from_call f
   where (f.pp)[1] <> '' and (f.call_pp)[1] <> '' and (f.pp)[1] <> (f.call_pp)[1]
     and position((f.call_pp)[1] in f.counterparty) = 0 and position((f.pp)[1] in f.who) = 0
), a as materialized (
  select d.id, d.workspace_id, d.ledger_id, d.validity, d.supersede_reason, d.basis, d.who, md5(d.id::text || ':callfix:' || now()::text)::uuid as new_id
    from differs d
   where not d.named_in_call and not d.named_in_own and not d.other_org
), keyed as (
  -- 같은 약속인지 견주는 글: 공백·문장부호·대소문자를 뺀다. 숫자와 숫자 사이의 부호는 남긴다('1/23'과 '12/3'은 다른 글).
  select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason, r.touched, r.created_at, r.follow_up_on, r.date_end, r.follow_up_basis,
         regexp_replace(lower(normalize(r.title, NFKC)), '(?<![0-9[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，])[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+|[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+(?![0-9[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，])', '', 'g') as title_key,
         regexp_replace(lower(normalize(r.counterparty, NFKC)), '(?<![0-9[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，])[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+|[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+(?![0-9[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，])', '', 'g') as who_key
    from waiting r
   where r.counterparty is not null and r.id not in (select x.id from a x)
     -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
     and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
), grouped as (
  -- 기한(확인일·끝 날짜)이 서로 다르면(한쪽만 비어 있어도) 묶지 않는다.
  select k.*, first_value(k.id) over w as rep_id, first_value(k.ledger_id) over w as rep_ledger_id
    from keyed k where char_length(k.title_key) >= 4 and k.who_key <> ''
  window w as (partition by k.workspace_id, k.title_key, k.who_key, k.follow_up_on, k.date_end order by k.touched desc, k.created_at desc, k.id desc)
), b as materialized (
  select g.id, g.workspace_id, g.validity, g.supersede_reason, g.rep_id, g.rep_ledger_id from grouped g where g.id <> g.rep_id and not g.touched
)
-- [고르는 글 끝]
, runs as (
  insert into public.app_ledger_auto_runs (workspace_id, run_kind, status, started_at, finished_at, counts)
  select u.workspace_id, 'tidy', 'done', now(), now(), '{"one_time_fix": 1}'::jsonb from (select a.workspace_id from a union select b.workspace_id from b) u
  returning id, workspace_id
), made as (
  insert into public.app_ledger_records (id, workspace_id, kind, title, summary, scope, topic_id, sensitivity, importance, validity,
    confidence, verification, date_start, date_end, date_precision, date_note, event_status, decision_type, decision_reason,
    evidence_type, counterparty, commitment_status, follow_up_on, follow_up_basis, event_turn, note)
  select a.new_id, o.workspace_id, o.kind, o.title, o.summary, o.scope, o.topic_id, o.sensitivity, o.importance, 'needs_check',
    o.confidence, o.verification, o.date_start, o.date_end, o.date_precision, o.date_note, o.event_status, o.decision_type, o.decision_reason,
    o.evidence_type, a.who, o.commitment_status, o.follow_up_on, o.follow_up_basis, o.event_turn, o.note
    from a join public.app_ledger_records o on o.id = a.id
  returning id, workspace_id, ledger_id
)
select a.workspace_id, a.new_id, 'created', u.id, jsonb_build_object('replaces', a.ledger_id, 'replaces_id', a.id, 'fix', 'call_counterparty')
  from a join runs u on u.workspace_id = a.workspace_id
union all
select a.workspace_id, a.id, 'replaced', u.id,
       jsonb_build_object('prev_validity', a.validity, 'prev_supersede_reason', a.supersede_reason, 'replaced_by', m.ledger_id, 'replaced_by_id', a.new_id, 'fix', 'call_counterparty')
  from a join runs u on u.workspace_id = a.workspace_id join made m on m.id = a.new_id
union all
select b.workspace_id, b.id, 'replaced', u.id,
       jsonb_build_object('prev_validity', b.validity, 'prev_supersede_reason', b.supersede_reason, 'replaced_by', b.rep_ledger_id, 'replaced_by_id', b.rep_id, 'tidy', 'merge')
  from b join runs u on u.workspace_id = b.workspace_id
$f$;
revoke all on function private.app_ledger_commitment_fix_run() from public, anon, authenticated, service_role;

insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, detail)
select f.workspace_id, f.record_id, f.action, 'auto', f.run_id, f.detail from private.app_ledger_commitment_fix_run() f;

-- 2) 근거 줄·연결을 새 약속(A)·대표(B)에 옮겨 적는다(옛 줄은 그대로). B는 다른 기록을 가리키는 연결은 옮기지 않는다.
insert into public.app_ledger_record_sources (workspace_id, record_id, source_id, locator, note, said_on, said_by, said_where)
select s.workspace_id, (c.detail ->> 'replaced_by_id')::uuid, s.source_id, s.locator, s.note, s.said_on, s.said_by, s.said_where
  from public.app_ledger_record_changes c join public.app_ledger_record_sources s on s.record_id = c.record_id and s.workspace_id = c.workspace_id
 where c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')
on conflict on constraint app_ledger_record_sources_key do nothing;

insert into public.app_ledger_links (workspace_id, record_id, target_record_id, target_organization_id, target_project_id, target_meeting_id, relation, note)
select l.workspace_id, (c.detail ->> 'replaced_by_id')::uuid, l.target_record_id, l.target_organization_id, l.target_project_id, l.target_meeting_id, l.relation, l.note
  from public.app_ledger_record_changes c join public.app_ledger_links l on l.record_id = c.record_id and l.workspace_id = c.workspace_id
 where c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')
   and (c.detail ? 'fix' or l.target_record_id is null)
on conflict on constraint app_ledger_links_unique do nothing;

-- 3) 대표(B)에 더한 줄의 변화 기록(source_added·classified — app_ledger_tidy의 merge와 같은 모양).
insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, line_table, line_id, detail)
select s.workspace_id, s.record_id, 'source_added', 'auto', u.id, 'record_sources', s.id, '{}'::jsonb
  from public.app_ledger_record_sources s join public.app_ledger_auto_runs u on u.workspace_id = s.workspace_id and u.id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')
 where s.created_at = now()
   and s.record_id in (select (c.detail ->> 'replaced_by_id')::uuid from public.app_ledger_record_changes c where c.run_id = u.id and c.action = 'replaced' and c.detail ? 'tidy');

insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, line_table, line_id, detail)
select l.workspace_id, l.record_id, 'classified', 'auto', u.id, 'links', l.id, '{}'::jsonb
  from public.app_ledger_links l join public.app_ledger_auto_runs u on u.workspace_id = l.workspace_id and u.id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')
 where l.created_at = now()
   and l.record_id in (select (c.detail ->> 'replaced_by_id')::uuid from public.app_ledger_record_changes c where c.run_id = u.id and c.action = 'replaced' and c.detail ? 'tidy');

-- 4) 옛 약속을 '대체됨'으로. 위에서 남긴 변화 기록(이 실행의 replaced)이 가리키는 짝 그대로만 바꾼다.
update public.app_ledger_records r
   set validity = 'superseded', superseded_by = (c.detail ->> 'replaced_by_id')::uuid,
       supersede_reason = case when c.detail ? 'fix' then '통화 상대 칸과 다른 사람으로 적힌 약속을 바로잡음' else '같은 약속을 대표 기록으로 묶음' end
  from public.app_ledger_record_changes c
 where c.record_id = r.id and c.workspace_id = r.workspace_id and c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')
   and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.commitment_status = 'waiting';

-- 멈춤: 100건을 넘거나, 이 거래에서 만든·바꾼 수와 표시한 수가 하나라도 다르면 전체 취소.
do $$
begin
  if (select count(*) from public.app_ledger_record_changes c where c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')) > 100 then
    raise exception 'LEDGER_COMMITMENT_FIX_TOO_MANY; stop';
  end if;
  -- 이 거래에서 만든 기록 수 = 표시한 새 약속 수 = 상대를 바로잡은 옛 약속 수.
  if (select count(*) from public.app_ledger_records r where r.created_at = now())
       <> (select count(*) from public.app_ledger_record_changes c where c.action = 'created' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'))
     or (select count(*) from public.app_ledger_records r where r.created_at = now())
       <> (select count(*) from public.app_ledger_record_changes c where c.action = 'replaced' and c.detail ? 'fix' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'))
     -- 표시한 대로 '대체됨'이 된 기록 수 = 표시한 수(한 기록에 표시 하나), 대표는 살아 있는 기다리는 약속.
     or (select count(distinct r.id) from public.app_ledger_record_changes c
           join public.app_ledger_records r on r.id = c.record_id and r.validity = 'superseded' and r.superseded_by = (c.detail ->> 'replaced_by_id')::uuid
           join public.app_ledger_records n on n.id = r.superseded_by and n.workspace_id = r.workspace_id and n.superseded_by is null and n.commitment_status = 'waiting' and n.validity in ('current', 'needs_check')
          where c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'))
       <> (select count(*) from public.app_ledger_record_changes c where c.action = 'replaced' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'))
     -- 이 거래에서 남긴 변화 기록은 모두 이 실행의 것이고, 실행 줄마다 바로잡은 것이 있다.
     or exists (select 1 from public.app_ledger_record_changes c where c.created_at = now() and (c.run_id is null or c.run_id not in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix')))
     or exists (select 1 from public.app_ledger_auto_runs u where u.id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix') and not exists (select 1 from public.app_ledger_record_changes c where c.run_id = u.id and c.action = 'replaced'))
     -- 묶인 약속의 기한은 대표와 같다.
     or exists (select 1 from public.app_ledger_record_changes c join public.app_ledger_records r on r.id = c.record_id join public.app_ledger_records n on n.id = r.superseded_by
                 where c.action = 'replaced' and c.detail ? 'tidy' and c.run_id in (select a.id from public.app_ledger_auto_runs a where a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix') and (r.follow_up_on is distinct from n.follow_up_on or r.date_end is distinct from n.date_end)) then
    raise exception 'LEDGER_COMMITMENT_FIX_MISMATCH; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261228220000', 'ledger_commitment_fix', array['Ledger commitment one-time fix (requests 4723 and 4696), operator workspaces only, waiting commitments only, never deletes or rewrites title or summary: (A) a commitment taken from a single call whose counterparty person certainly differs from that call''s trusted counterpart, and is named neither in the call title or points nor in the commitment itself, is superseded by a needs_check copy that carries the call counterpart; (B) waiting commitments with the same normalized title, counterparty and due date are superseded by the newest one, with source lines and links copied to it. Candidates are picked once under a write lock. One app_ledger_auto_runs row per workspace (run_kind tidy, counts.one_time_fix) and app_ledger_record_changes rows in the same shape as the auto recorder, so the run can be undone. Adds only the owner-only function private.app_ledger_commitment_fix_run. No table, column, policy, grant or trigger change.']);
commit;
