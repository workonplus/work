-- 숫자만 낸다(제목·이름·내용 없음). 요청 #4723: 20261228020000_call_title_person_fix를 넣기 전에 '제목의 사람이 상대 칸과 달라 바뀔 통화'가 몇 건인지 센다. 넣은 뒤에는 would change가 0이어야 한다.
-- SELECT only. SQL Editor(DB 주인)에서 실행한다 — private 글자 함수(20261228010000_call_title_helpers)를 쓰므로 그 migration을 먼저 넣는다.
-- trusted = migration이 고치는 줄(손으로 고친 상대, 또는 근거가 연락처 이름·텔레그램). other = 근거가 분석 본문·일정·없음(고치지 않음 — 참고 숫자).

with calls as (
  select c.id, c.title, c.counterpart, c.counterpart_basis, e.vals from public.app_feed_items c left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id where c.source = 'call' and c.title is not null
  union all
  select c.id, c.title, c.counterpart, c.counterpart_basis, e.vals from public.app_call_personal c left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
), judged as (
  select c.*, coalesce(c.vals ? 'title', false) as title_edited,
         coalesce(case when c.vals ? 'counterpart' and jsonb_typeof(c.vals -> 'counterpart') = 'string' then c.vals ->> 'counterpart' end,
                  case when c.counterpart_basis in ('contact', 'telegram') then c.counterpart end) as trusted,
         private.app_call_person_part(coalesce(case when c.vals ? 'counterpart' and jsonb_typeof(c.vals -> 'counterpart') = 'string' then c.vals ->> 'counterpart' end, c.counterpart)) as pp
    from calls c
), t as (
  select j.*, (j.pp)[1] <> '' and private.app_call_title_person(j.title, (j.pp)[1], (j.pp)[2]) <> j.title as would from judged j
)
select 'calls (all)' as item, count(*)::text as value from t
union all select 'calls whose counterpart has a person name', count(*)::text from t where (pp)[1] <> ''
union all select 'trusted counterpart (user-edited, contact or telegram)', count(*)::text from t where trusted is not null
union all select 'would change: trusted (the migration fixes these)', count(*)::text from t where trusted is not null and would and not title_edited
union all select 'would change but title is user-edited (kept)', count(*)::text from t where trusted is not null and would and title_edited
union all select 'would change: other basis (not fixed, for reference)', count(*)::text from t where trusted is null and would;
