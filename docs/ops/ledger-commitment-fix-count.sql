-- SELECT only. 숫자만 낸다(제목·이름·내용 없음). 요청 #4723·#4696: 20261228030000_ledger_commitment_fix가 바로잡을 약속 수를 먼저 센다. 넣은 뒤에는 A would fix가 0이어야 한다. B would merge는 0이거나, 바로잡은 새 약속이 이미 있던 같은 약속과 겹친 수만큼(적용 전 A 이하) 남을 수 있다.
-- SQL Editor(DB 주인)에서 실행한다 — private 글자 함수(20261228010000_call_title_helpers)를 쓰므로 그 migration을 먼저 넣고, 통화 제목 맞추기(20261228020000)도 먼저 넣는다
-- (틀린 이름이 통화 제목에 남아 있으면 A에서 빠진다). 고르는 조건은 migration 파일과 같은 글이다(시험이 본다).
select 'waiting commitments (operator workspaces)' as item, (select count(*)::text from public.app_ledger_records r where r.kind = 'commitment' and r.commitment_status = 'waiting'
    and r.validity in ('current', 'needs_check') and r.superseded_by is null and exists (select 1 from public.app_operator_features f where f.workspace_id = r.workspace_id and f.feature = 'calls')) as value
union all select 'waiting commitments without a confirm date', (select count(*)::text from public.app_ledger_records r where r.kind = 'commitment' and r.commitment_status = 'waiting'
    and r.validity in ('current', 'needs_check') and r.superseded_by is null and r.follow_up_on is null)
union all select 'A would fix: call commitment whose person differs from the call counterpart', (select count(*)::text from (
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
union all select 'B would merge: same counterpart and same title (rows that become superseded)', (select count(*)::text from (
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
  ) t)
union all select 'B groups (representatives kept)', (select count(distinct t.rep_id)::text from (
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
