-- SELECT only. 숫자만 낸다(제목·이름·내용 없음). 요청 #4723·#4696: 20261228220000_ledger_commitment_fix가 바로잡을 약속 수를 규칙별로 먼저 센다. 넣은 뒤에는 A would fix가 0이어야 한다. B would merge는 0이거나, 바로잡은 새 약속이 이미 있던 같은 약속과 겹친 수만큼(적용 전 A 이하) 남을 수 있다.
-- SQL Editor(DB 주인)에서 실행한다 — private 글자 함수(20261228200000_call_title_helpers)를 쓰므로 그 migration을 먼저 넣고, 통화 제목 맞추기(20261228210000)도 먼저 넣는다
-- (틀린 이름이 통화 제목에 남아 있으면 A에서 빠진다). 고르는 글(waiting ~ b)은 migration 안의 글과 같다(시험이 본다). 'kept' 줄은 건드리지 않는 수(참고, 서로 겹쳐 셀 수 있음).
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
select 'waiting commitments (operator workspaces)' as item, (select count(*)::text from waiting) as value
union all select 'waiting commitments without a confirm date', (select count(*)::text from waiting where follow_up_on is null)
union all select 'A would fix: call commitment whose person differs from the call counterpart', (select count(*)::text from a)
union all select 'A by basis: user-edited counterpart', (select count(*)::text from a where basis = 'edited')
union all select 'A by basis: contact name', (select count(*)::text from a where basis = 'contact')
union all select 'A by basis: telegram', (select count(*)::text from a where basis = 'telegram')
union all select 'A kept: that name is in the call title or points', (select count(*)::text from differs where named_in_call)
union all select 'A kept: that name is in the commitment itself', (select count(*)::text from differs where named_in_own)
union all select 'A kept: the organization words differ', (select count(*)::text from differs where other_org)
union all select 'must be 0: A would fix though that name is in the call or the commitment', (select count(*)::text from a join differs d on d.id = a.id where d.named_in_call or d.named_in_own or d.other_org)
union all select 'B would merge: same counterpart, title and due date (rows that become superseded)', (select count(*)::text from b)
union all select 'B groups (representatives kept)', (select count(distinct rep_id)::text from b)
union all select 'must be 0: B groups with different due dates', (select count(distinct b.rep_id)::text from b join public.app_ledger_records x on x.id = b.id join public.app_ledger_records y on y.id = b.rep_id
      where x.follow_up_on is distinct from y.follow_up_on or x.date_end is distinct from y.date_end)
union all select 'B kept apart: same text but different due dates (groups)', (select count(*)::text from (select k.workspace_id, k.title_key, k.who_key, count(distinct (k.follow_up_on, k.date_end)) as dues, count(distinct k.follow_up_on) filter (where k.follow_up_basis is distinct from 'auto') as stated from keyed k where char_length(k.title_key) >= 4 and k.who_key <> '' group by 1, 2, 3 having count(*) > 1) g where g.dues > 1)
union all select 'B kept apart: of those, only dates set by the server differ (groups)', (select count(*)::text from (select k.workspace_id, k.title_key, k.who_key, count(distinct (k.follow_up_on, k.date_end)) as dues, count(distinct k.follow_up_on) filter (where k.follow_up_basis is distinct from 'auto') as stated from keyed k where char_length(k.title_key) >= 4 and k.who_key <> '' group by 1, 2, 3 having count(*) > 1) g where g.dues > 1 and g.stated = 0);
