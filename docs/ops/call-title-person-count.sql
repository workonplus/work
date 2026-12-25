-- 숫자만 낸다(제목·이름·내용 없음). 요청 #4723: 20261228210000_call_title_person_fix를 넣기 전에 '제목의 사람이 상대 칸과 달라 바뀔 통화'가 몇 건인지 규칙별로 센다. 넣은 뒤에는 would change가 0이어야 한다.
-- SELECT only. SQL Editor(DB 주인)에서 실행한다 — private 글자 함수(20261228200000_call_title_helpers)를 쓰므로 그 migration을 먼저 넣는다.
-- 고르는 글(calls ~ cand)은 migration 안의 글과 같다(80자·제어 문자 조건까지, 시험이 본다). 'must be 0' 두 줄은 고르는 글과 다른 길로 다시 센 확인이다.
with -- [고르는 글] docs/ops/call-title-person-count.sql과 글자 그대로 같다(시험이 본다).
calls as (
  select 'work' as box, c.id, c.workspace_id, c.title, c.counterpart, c.counterpart_basis, c.refilled_at, e.vals
    from public.app_feed_items c left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
   where c.source = 'call' and c.title is not null
  union all
  select 'personal', c.id, c.workspace_id, c.title, c.counterpart, c.counterpart_basis, null, e.vals
    from public.app_call_personal c left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
   where c.title is not null
), trust as (
  select c.*, coalesce(c.vals ? 'title', false) as title_edited,
         case when c.vals ? 'counterpart' and jsonb_typeof(c.vals -> 'counterpart') = 'string' then 'edited'
              when c.counterpart_basis in ('contact', 'telegram') then c.counterpart_basis end as basis,
         case when c.vals ? 'counterpart' and jsonb_typeof(c.vals -> 'counterpart') = 'string' then c.vals ->> 'counterpart' else c.counterpart end as who
    from calls c
), judged as (
  select t.*, p.pp, private.app_call_title_person(t.title, (p.pp)[1], (p.pp)[2]) as fixed
    from trust t cross join lateral (select private.app_call_person_part(t.who) as pp) p
), cand as materialized (
  select j.box, j.id, j.workspace_id, j.title as old_title, (j.fixed)[1] as new_title, (j.fixed)[2] as rule, j.basis, j.who, j.refilled_at
    from judged j
   where j.basis is not null and not j.title_edited and (j.fixed)[2] <> '' and (j.fixed)[1] <> j.title
     and char_length(btrim((j.fixed)[1])) between 1 and 80 and (j.fixed)[1] !~ '[[:cntrl:]]'
)
-- [고르는 글 끝]
select 'calls (all)' as item, (select count(*)::text from calls) as value
union all select 'trusted counterpart (user-edited, contact or telegram)', (select count(*)::text from trust where basis is not null)
union all select 'trusted counterpart but its name is not certain (kept)', (select count(*)::text from judged where basis is not null and (pp)[1] = '')
union all select 'trusted counterpart and the title already has that name (kept)', (select count(*)::text from judged where basis is not null and (pp)[1] <> '' and position((pp)[1] in regexp_replace(normalize(title, NFC), '\s+', '', 'g')) > 0)
union all select 'would change: trusted (the migration fixes these)', (select count(*)::text from cand)
union all select 'would change by rule: role glued to the name', (select count(*)::text from cand where rule = 'role_glued')
union all select 'would change by rule: role right after the name', (select count(*)::text from cand where rule = 'role_next')
union all select 'would change by rule: name alone in the middle', (select count(*)::text from cand where rule = 'alone')
union all select 'would change by basis: user-edited counterpart', (select count(*)::text from cand where basis = 'edited')
union all select 'would change by basis: contact name', (select count(*)::text from cand where basis = 'contact')
union all select 'would change by basis: telegram', (select count(*)::text from cand where basis = 'telegram')
union all select 'would change in box: work calls', (select count(*)::text from cand where box = 'work')
union all select 'would change in box: personal calls', (select count(*)::text from cand where box = 'personal')
union all select 'must be 0: would change though the old title already has a name of the counterpart', (select count(*)::text from cand d where exists (select 1 from regexp_split_to_table(d.who, '[\s_·,/()\[\]]+') w
      where private.app_call_name_maybe(w) and position(coalesce((private.app_call_name_glued(w))[1], w) in regexp_replace(normalize(d.old_title, NFC), '\s+', '', 'g')) > 0))
union all select 'must be 0: would change though the counterpart has two names', (select count(*)::text from cand d where (select count(*) from regexp_split_to_table(d.who, '[\s_·,/()\[\]]+') w where private.app_call_name_maybe(w)) <> 1)
union all select 'would change but title is user-edited (kept)', (select count(*)::text from judged where basis is not null and title_edited and (fixed)[2] <> '')
union all select 'would change: other basis (not fixed, for reference)', (select count(*)::text from judged where basis is null and not title_edited and (fixed)[2] <> '');
