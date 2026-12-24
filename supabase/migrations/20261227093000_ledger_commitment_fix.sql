begin;
-- 이미 쌓인 원장 약속 한 번 바로잡기(요청 #4723의 남은 것 + 요청 #4696의 겹친 약속). 원장 규칙(AGENTS.md 2절) 그대로: 지우지 않고 '대체됨', 제목·요지는 덮어쓰지 않는다.
-- 새로 생기는 것은 서버 AI 자동 기록(ai-assist)이 이미 막는다(통화 재료에 '통화 상대' 줄·방향 규칙, 같은 상대·같은 제목의 기다리는 약속은 근거만 더함).
--
-- 범위: 운영자 기능(통화)이 켜진 작업공간의 '기다리는 약속'(kind commitment, waiting, 현재유효·확인필요, 대체 아님)만.
--   사용자가 Claude 대화로 직접 넣거나 고친 기록(private.app_ledger_user_touched_at)은 건드리지 않는다(같은 약속 묶기에서는 대표로만 쓴다).
-- A) 통화 한 건에서만 나온 약속인데, 상대(counterparty)의 사람 이름이 그 통화의 상대 칸(손으로 고친 값, 또는 근거가 연락처 이름·텔레그램) 사람과 다른 것
--    → 상대만 통화 상대 칸 글로 바꾼 새 약속(확인필요)을 더하고, 옛 약속은 '대체됨'. 근거 줄·연결은 새 약속에 옮겨 적는다(옛 줄은 그대로).
--    그 틀린 이름이 통화 제목·요점에 아직 남아 있으면(제3자 약속일 수 있음) 건드리지 않는다 → 20261227092000(통화 제목 맞추기)을 먼저 넣는다.
--    제목·요지 글 속의 이름이나 '누가 누구에게 부탁했나'는 SQL로 고칠 수 없어 그대로다(새 약속을 '확인필요'로 두는 까닭). 남은 것은 사용자 대화로 고친다.
-- B) 같은 상대·같은 제목(공백·문장부호·대소문자만 다른 것)의 기다리는 약속이 여러 건 → 가장 새 것(사용자가 손댄 것이 있으면 그것)을 대표로 남기고
--    나머지는 대표로 '대체됨'. 근거 줄·조직/사업/회의 연결을 대표에 옮겨 적는다. 한 번 정리 함수(app_ledger_tidy)의 '같은 일 묶기'와 같은 자국을 남긴다.
-- 자국: 작업공간마다 실행 한 줄(app_ledger_auto_runs, run_kind tidy, counts.one_time_fix = 1)과 변화 기록(app_ledger_record_changes, route auto).
--    자국 모양이 자동 기록과 같아, 주인 로그인의 app_auto_ledger_undo(실행)로도 되돌릴 수 있다. 짝 rollback은 같은 일을 SQL로 한다.
-- 멈춤: 대체됨으로 바뀌는 약속이 100건을 넘거나 자국과 결과가 어긋나면 전체 취소.
-- 안 하는 것: 기록 지우기, 제목·요지 덮어쓰기, 폐기, 표·칸·정책·권한·트리거·함수 변경, rtw_* 객체.
-- 짝: docs/20261227093000_ledger_commitment_fix.{precheck,snapshot,postcheck,rollback}.sql, .summary.md / 건수 세기(숫자만): docs/ops/ledger-commitment-fix-count.sql
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227093000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261218110100')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261227091000')
     or to_regprocedure('private.app_call_person_part(text)') is null or to_regprocedure('private.app_call_name_clean(text,integer)') is null
     or to_regprocedure('private.app_ledger_user_touched_at(uuid)') is null
     or to_regclass('public.app_operator_features') is null or to_regclass('public.app_call_edits') is null
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_ledger_auto_runs') and attname in ('run_kind', 'counts') and not attisdropped) <> 2
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_ledger_records') and attname in ('follow_up_basis', 'event_turn') and not attisdropped) <> 2
     or exists (select 1 from public.app_ledger_auto_runs where status = 'running' and started_at > now() - interval '2 minutes') then
    raise exception 'LEDGER_COMMITMENT_FIX_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 0) 실행 자국: 바로잡을 것이 있는 작업공간마다 한 줄.
insert into public.app_ledger_auto_runs (workspace_id, run_kind, status, started_at, finished_at, counts)
select u.workspace_id, 'tidy', 'done', now(), now(), '{"one_time_fix": 1}'::jsonb
  from (select x.workspace_id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
  ) x
        union select t.workspace_id from (
      select t.id, t.workspace_id, t.validity, t.supersede_reason, t.rep_id, t.rep_ledger_id
        from (
          select r.id, r.workspace_id, r.validity, r.supersede_reason, private.app_ledger_user_touched_at(r.id) is not null as touched,
                 first_value(r.id) over w as rep_id, first_value(r.ledger_id) over w as rep_ledger_id, count(*) over (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) as n
            from public.app_ledger_records r
           where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
             and char_length(regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) >= 4 and regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g') <> ''
             -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
             and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
             and r.id not in (select x.id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
      ) x)
          window w as (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')
                       order by (private.app_ledger_user_touched_at(r.id) is not null) desc, r.created_at desc, r.id desc)
        ) t
       where t.n > 1 and t.id <> t.rep_id and not t.touched
  ) t) u
 where u.workspace_id is not null;

-- A-1) 상대만 바로잡은 새 약속(확인필요). id는 옛 id와 이 거래의 시각에서 정해진 값(뒤 문장들이 같은 짝을 찾게, 다시 적용해도 겹치지 않게).
insert into public.app_ledger_records (id, workspace_id, kind, title, summary, scope, topic_id, sensitivity, importance, validity,
  confidence, verification, date_start, date_end, date_precision, date_note, event_status, decision_type, decision_reason,
  evidence_type, counterparty, commitment_status, follow_up_on, follow_up_basis, event_turn, note)
select x.new_id, o.workspace_id, o.kind, o.title, o.summary, o.scope, o.topic_id, o.sensitivity, o.importance, 'needs_check',
  o.confidence, o.verification, o.date_start, o.date_end, o.date_precision, o.date_note, o.event_status, o.decision_type, o.decision_reason,
  o.evidence_type, x.who, o.commitment_status, o.follow_up_on, o.follow_up_basis, o.event_turn, o.note
  from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
  ) x join public.app_ledger_records o on o.id = x.id;

-- A-2) 근거 줄·연결을 새 약속에 옮겨 적는다.
insert into public.app_ledger_record_sources (workspace_id, record_id, source_id, locator, note, said_on, said_by, said_where)
select s.workspace_id, x.new_id, s.source_id, s.locator, s.note, s.said_on, s.said_by, s.said_where
  from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
  ) x join public.app_ledger_record_sources s on s.record_id = x.id and s.workspace_id = x.workspace_id
on conflict on constraint app_ledger_record_sources_key do nothing;

insert into public.app_ledger_links (workspace_id, record_id, target_record_id, target_organization_id, target_project_id, target_meeting_id, relation, note)
select l.workspace_id, x.new_id, l.target_record_id, l.target_organization_id, l.target_project_id, l.target_meeting_id, l.relation, l.note
  from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
  ) x join public.app_ledger_links l on l.record_id = x.id and l.workspace_id = x.workspace_id
on conflict on constraint app_ledger_links_unique do nothing;

-- A-3) 변화 기록: 새 약속 created, 옛 약속 replaced(자동 기록의 '대체됨 + 새 기록'과 같은 모양).
insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, detail)
select x.workspace_id, x.new_id, 'created', 'auto', (select a.id from public.app_ledger_auto_runs a where a.workspace_id = x.workspace_id and a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'),
       jsonb_build_object('replaces', x.ledger_id, 'replaces_id', x.id, 'fix', 'call_counterparty')
  from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
  ) x
 where x.id is not null;

insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, detail)
select x.workspace_id, x.id, 'replaced', 'auto', (select a.id from public.app_ledger_auto_runs a where a.workspace_id = x.workspace_id and a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'),
       jsonb_build_object('prev_validity', x.validity, 'prev_supersede_reason', x.supersede_reason,
         'replaced_by', (select n.ledger_id from public.app_ledger_records n where n.id = x.new_id), 'replaced_by_id', x.new_id, 'fix', 'call_counterparty')
  from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
  ) x
 where x.id is not null;

-- B-1) 같은 약속: 근거 줄·연결을 대표에 옮겨 적는다(옛 줄은 그대로).
insert into public.app_ledger_record_sources (workspace_id, record_id, source_id, locator, note, said_on, said_by, said_where)
select s.workspace_id, t.rep_id, s.source_id, s.locator, s.note, s.said_on, s.said_by, s.said_where
  from (
      select t.id, t.workspace_id, t.validity, t.supersede_reason, t.rep_id, t.rep_ledger_id
        from (
          select r.id, r.workspace_id, r.validity, r.supersede_reason, private.app_ledger_user_touched_at(r.id) is not null as touched,
                 first_value(r.id) over w as rep_id, first_value(r.ledger_id) over w as rep_ledger_id, count(*) over (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) as n
            from public.app_ledger_records r
           where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
             and char_length(regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) >= 4 and regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g') <> ''
             -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
             and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
             and r.id not in (select x.id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
      ) x)
          window w as (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')
                       order by (private.app_ledger_user_touched_at(r.id) is not null) desc, r.created_at desc, r.id desc)
        ) t
       where t.n > 1 and t.id <> t.rep_id and not t.touched
  ) t join public.app_ledger_record_sources s on s.record_id = t.id and s.workspace_id = t.workspace_id
on conflict on constraint app_ledger_record_sources_key do nothing;

insert into public.app_ledger_links (workspace_id, record_id, target_organization_id, target_project_id, target_meeting_id, relation, note)
select l.workspace_id, t.rep_id, l.target_organization_id, l.target_project_id, l.target_meeting_id, l.relation, l.note
  from (
      select t.id, t.workspace_id, t.validity, t.supersede_reason, t.rep_id, t.rep_ledger_id
        from (
          select r.id, r.workspace_id, r.validity, r.supersede_reason, private.app_ledger_user_touched_at(r.id) is not null as touched,
                 first_value(r.id) over w as rep_id, first_value(r.ledger_id) over w as rep_ledger_id, count(*) over (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) as n
            from public.app_ledger_records r
           where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
             and char_length(regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) >= 4 and regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g') <> ''
             -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
             and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
             and r.id not in (select x.id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
      ) x)
          window w as (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')
                       order by (private.app_ledger_user_touched_at(r.id) is not null) desc, r.created_at desc, r.id desc)
        ) t
       where t.n > 1 and t.id <> t.rep_id and not t.touched
  ) t join public.app_ledger_links l on l.record_id = t.id and l.workspace_id = t.workspace_id
 where l.target_record_id is null
on conflict on constraint app_ledger_links_unique do nothing;

-- B-2) 변화 기록: 대표에 더한 줄(source_added·classified), 묶인 약속 replaced(app_ledger_tidy의 merge와 같은 모양).
insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, line_table, line_id, detail)
select s.workspace_id, s.record_id, 'source_added', 'auto', (select a.id from public.app_ledger_auto_runs a where a.workspace_id = s.workspace_id and a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'), 'record_sources', s.id, '{}'::jsonb
  from public.app_ledger_record_sources s
 where s.created_at = now() and s.record_id in (select t.rep_id from (
      select t.id, t.workspace_id, t.validity, t.supersede_reason, t.rep_id, t.rep_ledger_id
        from (
          select r.id, r.workspace_id, r.validity, r.supersede_reason, private.app_ledger_user_touched_at(r.id) is not null as touched,
                 first_value(r.id) over w as rep_id, first_value(r.ledger_id) over w as rep_ledger_id, count(*) over (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) as n
            from public.app_ledger_records r
           where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
             and char_length(regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) >= 4 and regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g') <> ''
             -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
             and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
             and r.id not in (select x.id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
      ) x)
          window w as (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')
                       order by (private.app_ledger_user_touched_at(r.id) is not null) desc, r.created_at desc, r.id desc)
        ) t
       where t.n > 1 and t.id <> t.rep_id and not t.touched
  ) t);

insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, line_table, line_id, detail)
select l.workspace_id, l.record_id, 'classified', 'auto', (select a.id from public.app_ledger_auto_runs a where a.workspace_id = l.workspace_id and a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'), 'links', l.id, '{}'::jsonb
  from public.app_ledger_links l
 where l.created_at = now() and l.record_id in (select t.rep_id from (
      select t.id, t.workspace_id, t.validity, t.supersede_reason, t.rep_id, t.rep_ledger_id
        from (
          select r.id, r.workspace_id, r.validity, r.supersede_reason, private.app_ledger_user_touched_at(r.id) is not null as touched,
                 first_value(r.id) over w as rep_id, first_value(r.ledger_id) over w as rep_ledger_id, count(*) over (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) as n
            from public.app_ledger_records r
           where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
             and char_length(regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) >= 4 and regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g') <> ''
             -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
             and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
             and r.id not in (select x.id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
      ) x)
          window w as (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')
                       order by (private.app_ledger_user_touched_at(r.id) is not null) desc, r.created_at desc, r.id desc)
        ) t
       where t.n > 1 and t.id <> t.rep_id and not t.touched
  ) t);

insert into public.app_ledger_record_changes (workspace_id, record_id, action, route, run_id, detail)
select t.workspace_id, t.id, 'replaced', 'auto', (select a.id from public.app_ledger_auto_runs a where a.workspace_id = t.workspace_id and a.run_kind = 'tidy' and a.started_at = now() and a.counts ? 'one_time_fix'),
       jsonb_build_object('prev_validity', t.validity, 'prev_supersede_reason', t.supersede_reason, 'replaced_by', t.rep_ledger_id, 'replaced_by_id', t.rep_id, 'tidy', 'merge')
  from (
      select t.id, t.workspace_id, t.validity, t.supersede_reason, t.rep_id, t.rep_ledger_id
        from (
          select r.id, r.workspace_id, r.validity, r.supersede_reason, private.app_ledger_user_touched_at(r.id) is not null as touched,
                 first_value(r.id) over w as rep_id, first_value(r.ledger_id) over w as rep_ledger_id, count(*) over (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) as n
            from public.app_ledger_records r
           where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
             and char_length(regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')) >= 4 and regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g') <> ''
             -- 한 번 되살린 약속은 다시 묶지 않는다(대표로도 쓰지 않는다).
             and not exists (select 1 from public.app_ledger_record_changes ch where ch.record_id = r.id and ch.workspace_id = r.workspace_id and ch.action = 'restored')
             and r.id not in (select x.id from (
      select r.id, r.workspace_id, r.ledger_id, r.validity, r.supersede_reason,
             md5(r.id::text || ':callfix:' || now()::text)::uuid as new_id, private.app_call_name_clean(w.who, 100) as who
        from public.app_ledger_records r
        join lateral (
          select min(s.location) as location, count(distinct s.location) as calls,
                 count(*) filter (where s.location !~ '^web2:call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') as others
            from public.app_ledger_record_sources rs join public.app_ledger_sources s on s.id = rs.source_id and s.workspace_id = rs.workspace_id
           where rs.record_id = r.id and rs.workspace_id = r.workspace_id) src on src.calls = 1 and src.others = 0
        join public.app_feed_items c on c.id = (case when src.location ~ '^web2:call:[0-9a-f-]{36}$' then substr(src.location, 11)::uuid end) and c.workspace_id = r.workspace_id and c.source = 'call'
        left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
        cross join lateral (select coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                                            case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as who) w
       where r.kind = 'commitment' and r.commitment_status = 'waiting' and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.counterparty is not null and r.created_at < now() and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')
         and (private.app_call_person_part(w.who))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> ''
         and (private.app_call_person_part(r.counterparty))[1] <> (private.app_call_person_part(w.who))[1]
         -- 그 이름이 통화 제목·요점에 아직 남아 있으면 제3자 약속일 수 있어 건드리지 않는다.
         and position((private.app_call_person_part(r.counterparty))[1] in coalesce(c.title, '') || ' ' || c.points::text) = 0
         and private.app_ledger_user_touched_at(r.id) is null
      ) x)
          window w as (partition by r.workspace_id, regexp_replace(lower(normalize(r.title, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g'), regexp_replace(lower(normalize(r.counterparty, NFKC)), '[[:space:][:punct:]·‧․…“”‘’「」『』〈〉《》、。，]+', '', 'g')
                       order by (private.app_ledger_user_touched_at(r.id) is not null) desc, r.created_at desc, r.id desc)
        ) t
       where t.n > 1 and t.id <> t.rep_id and not t.touched
  ) t
 where t.id is not null;

-- 마지막) 옛 약속을 '대체됨'으로. 위에서 남긴 변화 기록(이 거래의 replaced)이 가리키는 짝 그대로만 바꾼다.
update public.app_ledger_records r
   set validity = 'superseded', superseded_by = (c.detail ->> 'replaced_by_id')::uuid,
       supersede_reason = case when c.detail ? 'fix' then '통화 상대 칸과 다른 사람으로 적힌 약속을 바로잡음' else '같은 약속을 대표 기록으로 묶음' end
  from public.app_ledger_record_changes c
 where c.record_id = r.id and c.workspace_id = r.workspace_id and c.action = 'replaced' and c.route = 'auto' and c.created_at = now()
   and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.commitment_status = 'waiting';

-- 멈춤: 자국과 결과가 어긋나거나(대체됨이 안 된 replaced 자국, 실행 없는 자국) 100건을 넘으면 전체 취소.
do $$
begin
  if (select count(*) from public.app_ledger_record_changes c where c.action = 'replaced' and c.created_at = now()) > 100
     or exists (select 1 from public.app_ledger_record_changes c join public.app_ledger_records r on r.id = c.record_id
                 where c.action = 'replaced' and c.created_at = now()
                   and (r.validity <> 'superseded' or r.superseded_by is distinct from (c.detail ->> 'replaced_by_id')::uuid))
     or exists (select 1 from public.app_ledger_record_changes c where c.created_at = now() and c.run_id is null)
     or exists (select 1 from public.app_ledger_records r where r.validity = 'superseded' and r.superseded_by is not null
                 and not exists (select 1 from public.app_ledger_records n where n.id = r.superseded_by and n.workspace_id = r.workspace_id)) then
    raise exception 'LEDGER_COMMITMENT_FIX_MISMATCH; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227093000', 'ledger_commitment_fix', array['Ledger commitment one-time fix (requests 4723 and 4696), operator workspaces only, waiting commitments only, never deletes or rewrites title or summary: (A) a commitment taken from a single call whose counterparty person differs from that call''s trusted counterpart is superseded by a needs_check copy that carries the call counterpart; (B) waiting commitments with the same normalized title and counterparty are superseded by the newest one, with source lines and links copied to it. One app_ledger_auto_runs row per workspace (run_kind tidy, counts.one_time_fix) and app_ledger_record_changes rows in the same shape as the auto recorder, so the run can be undone. No table, column, policy, grant, trigger or function change.']);
commit;
