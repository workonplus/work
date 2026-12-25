begin;
-- LINK-서로잇기 3단계 DB(요청 #4325, 설계 docs/design/highlight-note-link.md 5-3·17절): 연결 지도가 그릴 것 한 번에 읽기.
-- 앞 단계: 20261223183000_record_ties_more(없으면 멈춤). 20261229060000_ties_similar와는 앞뒤 상관없다.
-- 무엇: 새 함수 하나 public.app_ties_map(p_type text, p_ref text, p_all boolean) — 읽기만. 새 표·칸·색인·정책·트리거·DEFINER 함수 없음.
--   연결 = 연결 표(app_record_ties)의 이은 줄 + 노트가 놓인 조직·사업·사업 보고·업무 자료(app_record_links의 확정 줄).
--   p_all = false(둘레): 물은 기록(d 0) + 바로 이어진 것 8개까지(d 1) + 한 다리 건너 8개까지(d 2).
--   p_all = true(전체): 연결이 하나라도 있는 내 기록을 다섯 칸(밑줄·메모 / 노트 / 조직 / 사업 / 파일·일정·저장한 글)에 8개까지. 넘는 칸은 7개 + 남은 수(more).
--     칸 안 차례: 물은 기록 → 바로 이어진 것 → 연결이 많은 것.
--   답 {nodes: [{type, ref, title, d, col, n(연결 수), place?, calendar?, home_type?, home_ref?, folder_id?, folder?}], edges: [[nodes 차례, nodes 차례]], more: {칸: 남은 수}}.
--   제목은 80자까지, 본문·날짜 없음. 일정은 id만(제목은 화면이 내 구글에서 읽는다). 많아야 41개라 답이 몇 KB다.
-- 안 나오는 것: 휴지통·영구 삭제·다른 작업공간(표의 RLS가 거른다 — 한쪽이라도 없으면 그 선째 뺀다), 거절 기억 줄, 확정 전 줄.
--   잠근 폴더 노트는 연결 줄·모아 보기와 같이 폴더 id만 함께 답하고 화면이 제목을 가린다(설계 11-4).
-- 권한: SECURITY INVOKER·STABLE·search_path 빈칸·authenticated만 실행. 운영자 기능(full_app)이 없는 계정은 자료를 읽기 전에 거절(#5071).
-- 되돌리기: docs/20261229061000_ties_map.rollback.sql(SQL Editor 전용 — 함수와 기록 1행만 지운다).
-- 짝: docs/20261229061000_ties_map.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229061000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261223183000' and name = 'record_ties_more') <> 1
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname = 'app_ties_map')
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_my_features()') and prosecdef and prorettype = 'text[]'::regtype
           and has_function_privilege('authenticated', oid, 'execute'))
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_record_ties'), to_regclass('public.app_record_links'),
           to_regclass('public.app_notes'), to_regclass('public.app_meetings'), to_regclass('public.app_documents'), to_regclass('public.app_reading_items'),
           to_regclass('public.app_suborganizations'), to_regclass('public.app_suborganization_updates'), to_regclass('public.app_spaces'),
           to_regclass('public.app_news_highlights'), to_regclass('public.app_memos'))) <> 11 then
    raise exception 'TIES_MAP_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_ties_map(p_type text, p_ref text, p_all boolean)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_type text := p_type;
  v_ref text := p_ref;
  v_ws uuid;
  v_out jsonb;
  r record;
begin
  -- 운영자 기능(full_app)이 있는 작업공간의 주인만(#5071). 없으면 무엇을 물었든 같은 거절(자료를 읽기 전에).
  if not ('full_app' = any (public.app_my_features())) then
    raise exception using errcode = '42501', message = 'TIE_NOT_ALLOWED';
  end if;
  if p_type is null or p_type not in ('highlight', 'memo', 'note', 'org_record', 'meeting', 'document', 'event', 'reading', 'record_link')
     or p_ref is null or p_all is null
     or (p_type = 'event' and (pg_catalog.char_length(p_ref) not between 1 and 1024 or p_ref ~ '[^!-~]'))
     or (p_type <> 'event' and p_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  if v_type <> 'event' then v_ref := pg_catalog.lower(v_ref); end if;
  -- 같은 기록 맞추기(app_ties_read와 같은 규칙): 직접 쓴 글의 저장한 글 줄 → 그 노트, 사업 보고 거울 노트 → 그 사업 보고.
  if v_type = 'reading' then
    select ri.note_id into r from public.app_reading_items ri where ri.id = v_ref::uuid and ri.note_id is not null;
    if found then v_type := 'note'; v_ref := r.note_id::text; end if;
  end if;
  if v_type = 'note' then
    select n.record_ref into r from public.app_notes n where n.id = v_ref::uuid and n.record_kind = 'report' and n.record_ref is not null;
    if found then v_type := 'meeting'; v_ref := r.record_ref::text; end if;
  end if;

  with raw as (
    select t.a_type, t.a_ref, t.b_type, t.b_ref, t.a_calendar, t.b_calendar from public.app_record_ties t where t.status = 'confirmed'
    union all
    select 'note', l.note_id::text, k.type, k.ref::text, null, null
      from public.app_record_links l
      join public.app_notes n on n.id = l.note_id and n.kind = 'note' and n.record_kind is distinct from 'report' and n.deleted_at is null
      cross join lateral (values ('organization', l.organization_id), ('project', l.project_id), ('meeting', l.meeting_id), ('document', l.document_id)) k(type, ref)
     where l.status = 'confirmed' and k.ref is not null
  ), ends as (
    select x.type, x.ref, pg_catalog.max(x.calendar) as calendar
      from (select a_type as type, a_ref as ref, a_calendar as calendar from raw union all select b_type, b_ref, b_calendar from raw union all select v_type, v_ref, null) x
     group by x.type, x.ref
  ),
  -- 살아 있고 내가 읽을 수 있는 끝점만. 제목 한 줄과 잠금 판정에 쓰는 폴더.
  live as (
    select e.type, e.ref, coalesce(nullif(pg_catalog.btrim(n.title), ''), pg_catalog.split_part(pg_catalog.btrim(coalesce(n.raw_text, '')), pg_catalog.chr(10), 1)) as title,
           null::text as place, null::text as calendar, null::text as home_type, null::text as home_ref, n.metadata ->> 'folder_id' as folder_id, n.metadata ->> 'folder' as folder
      from ends e join public.app_notes n on e.type = 'note' and n.id = case when e.type = 'note' then e.ref::uuid end and n.kind = 'note' and n.deleted_at is null
    union all
    select e.type, e.ref, pg_catalog.concat_ws(' · ', nullif(pg_catalog.btrim(o.name), ''), coalesce(nullif(pg_catalog.btrim(u.one_line), ''), pg_catalog.split_part(pg_catalog.btrim(coalesce(u.raw_text, '')), pg_catalog.chr(10), 1))),
           null, null, null, null, null, null
      from ends e join public.app_suborganization_updates u on u.id = case when e.type = 'org_record' then e.ref::uuid end and u.deleted_at is null
      join public.app_suborganizations o on o.id = u.organization_id and o.deleted_at is null
    union all
    select e.type, e.ref, coalesce(nullif(pg_catalog.btrim(m.title), ''), m.series_name), null, null, null, null, null, null
      from ends e join public.app_meetings m on m.id = case when e.type = 'meeting' then e.ref::uuid end and m.deleted_at is null
    union all
    select e.type, e.ref, coalesce(nullif(pg_catalog.btrim(d.title), ''), d.file_name), null, null, null, null, null, null
      from ends e join public.app_documents d on d.id = case when e.type = 'document' then e.ref::uuid end and d.deleted_at is null
    union all
    select e.type, e.ref, coalesce(nullif(pg_catalog.btrim(ri.title), ''), nullif(pg_catalog.btrim(ri.site), ''), ri.url), null, null, null, null, null, null
      from ends e join public.app_reading_items ri on ri.id = case when e.type = 'reading' then e.ref::uuid end and ri.deleted_at is null
    union all
    select e.type, e.ref, o.name, null, null, null, null, null, null
      from ends e join public.app_suborganizations o on o.id = case when e.type = 'organization' then e.ref::uuid end and o.deleted_at is null
    union all
    select e.type, e.ref, s.name, null, null, null, null, null, null
      from ends e join public.app_spaces s on s.id = case when e.type = 'project' then e.ref::uuid end and s.deleted_at is null and s.status is distinct from 'archived'
    union all
    -- 연결 기록(잊지 말기 업데이트를 조직·사업에 놓은 줄).
    select e.type, e.ref, pg_catalog.concat_ws(' · ', nullif(pg_catalog.btrim(coalesce(o.name, s.name)), ''), coalesce(nullif(pg_catalog.btrim(l.summary), ''), pg_catalog.split_part(pg_catalog.btrim(coalesce(n.raw_text, '')), pg_catalog.chr(10), 1))),
           case when o.id is not null then 'organization' else 'project' end, null, null, null, null, null
      from ends e join public.app_record_links l on l.id = case when e.type = 'record_link' then e.ref::uuid end and l.status = 'confirmed'
      join public.app_notes n on n.id = l.note_id and n.kind = 'basket' and n.deleted_at is null
      left join public.app_suborganizations o on o.id = l.organization_id and o.deleted_at is null
      left join public.app_spaces s on s.id = l.project_id and s.deleted_at is null
     where o.id is not null or (l.organization_id is null and s.id is not null)
    union all
    -- 밑줄·메모: 달려 있는 노트가 휴지통이면 뺀다(연결 줄과 같은 규칙, 다른 종류는 그 표의 RLS·휴지통 규칙대로 아래 조건).
    select e.type, e.ref, k.line, null, null, k.home_type, k.home_ref::text, hn.metadata ->> 'folder_id', hn.metadata ->> 'folder'
      from ends e
      join lateral (
        select h.quote as line, h.source_type as home_type, h.source_id as home_ref from public.app_news_highlights h where e.type = 'highlight' and h.id = case when e.type = 'highlight' then e.ref::uuid end
        union all
        select m.body, m.target_type, m.target_id from public.app_memos m where e.type = 'memo' and m.id = case when e.type = 'memo' then e.ref::uuid end
      ) k on true
      left join public.app_notes hn on k.home_type = 'note' and hn.id = k.home_ref and hn.deleted_at is null
     where (k.home_type <> 'note' or hn.id is not null)
       and (k.home_type <> 'meeting' or exists (select 1 from public.app_meetings x where x.id = k.home_ref and x.deleted_at is null))
       and (k.home_type <> 'document' or exists (select 1 from public.app_documents x where x.id = k.home_ref and x.deleted_at is null))
       and (k.home_type <> 'reading' or exists (select 1 from public.app_reading_items x where x.id = k.home_ref and x.deleted_at is null))
       and (k.home_type <> 'org_record' or exists (select 1 from public.app_suborganization_updates x join public.app_suborganizations y on y.id = x.organization_id
              where x.id = k.home_ref and x.deleted_at is null and y.deleted_at is null))
    union all
    select e.type, e.ref, '', null, coalesce(e.calendar, 'primary'), null, null, null, null from ends e where e.type = 'event'
  ), edge as (
    select distinct least(a.k, b.k) as a, greatest(a.k, b.k) as b
      from raw w
      join (select l.*, l.type || ':' || l.ref as k from live l) a on a.type = w.a_type and a.ref = w.a_ref
      join (select l.*, l.type || ':' || l.ref as k from live l) b on b.type = w.b_type and b.ref = w.b_ref
     where a.k <> b.k
  ), side as (
    select g.a as k, g.b as o from edge g union all select g.b, g.a from edge g
  ),
  -- 연결 수는 한 번에 센다(기록마다 다시 세면 기록이 수천일 때 수십 초가 걸린다).
  deg as (
    select s.k, pg_catalog.count(*) as n from side s group by s.k
  ), node as (
    select l.*, l.type || ':' || l.ref as k, (l.type = v_type and l.ref = v_ref) as me,
           case when l.type in ('highlight', 'memo') then 1 when l.type = 'note' then 2
                when l.type in ('organization', 'org_record') or l.place = 'organization' then 3
                when l.type in ('project', 'meeting') or l.place = 'project' then 4 else 5 end as col,
           coalesce(g.n, 0) as n
      from live l left join deg g on g.k = l.type || ':' || l.ref
  ), base as (select b.k from node b where b.me),
  near as (
    select x.k, pg_catalog.row_number() over (order by x.n desc, x.title, x.k) as i
      from node x where x.k in (select s.o from side s join base b on b.k = s.k)
  ), far as (
    select x.k, pg_catalog.row_number() over (order by x.n desc, x.title, x.k) as i
      from node x where not x.me and x.k not in (select k from near) and x.k in (select s.o from side s join near q on q.k = s.k where q.i <= 8)
  ), ranked as (
    select x.*, case when x.me then 0 when x.k in (select k from near) then 1 else 2 end as d,
           pg_catalog.row_number() over (partition by x.col order by x.me desc, (x.k in (select k from near)) desc, x.n desc, x.title, x.k) as i,
           pg_catalog.count(*) over (partition by x.col) as total
      from node x where x.n > 0 or x.me
  ), pick as (
    select x.*, pg_catalog.row_number() over (order by x.d, x.col, x.i, x.k) - 1 as at
      from ranked x
     where case when p_all then x.i <= case when x.total > 8 then 7 else 8 end
                else x.me or x.k in (select k from near where near.i <= 8) or x.k in (select k from far where far.i <= 8) end
  )
  select case when exists (select 1 from base) then pg_catalog.jsonb_build_object(
      'nodes', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('type', q.type, 'ref', q.ref,
                  'title', pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(q.title, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 80),
                  'd', q.d, 'col', q.col, 'n', q.n, 'place', q.place, 'calendar', q.calendar, 'home_type', q.home_type, 'home_ref', q.home_ref,
                  'folder_id', q.folder_id, 'folder', q.folder)) order by q.at) from pick q),
      'edges', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.at, b.at) order by a.at, b.at)
                  from edge g join pick a on a.k = g.a join pick b on b.k = g.b), '[]'::jsonb),
      'more', case when p_all then coalesce((select pg_catalog.jsonb_object_agg(z.col, z.total - 7) from (select distinct x.col, x.total from ranked x where x.total > 8) z), '{}'::jsonb)
                   else '{}'::jsonb end) end
    into v_out;
  -- 없음·남의 것·휴지통이 같은 답.
  if v_out is null then
    raise exception using errcode = '42501', message = 'TIE_NOT_FOUND';
  end if;
  return v_out;
end
$$;
revoke all on function public.app_ties_map(text, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_ties_map(text, text, boolean) to authenticated;

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_ties_map(text,text,boolean)') and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
         and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
         and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') then
    raise exception 'TIES_MAP_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229061000', 'ties_map', array['LINK 3: app_ties_map(text,text,boolean) SECURITY INVOKER stable read for the link map, operator feature full_app only, titles only, at most 41 nodes']);
commit;
