begin;
-- LINK-서로잇기 2단계 DB(요청 #4325, 설계 docs/design/highlight-note-link.md 5-2·16절): 비슷한 기록 찾기.
-- 앞 단계: 20261223183000_record_ties_more · 20261211091000_note_related_hidden · 20261220070100_rls_owner_once_rest(그 표의 읽기 조건).
-- 무엇:
--   1) 새 함수 public.app_ties_similar(p_type text, p_ref text) — 기록 하나와 낱말이 많이 겹치는 내 기록 6개까지. 읽기만 한다. AI를 부르지 않는다.
--      묻는 기록·답하는 기록의 종류 다섯: 노트·조직 기록·사업 보고·업무 자료·저장한 글.
--      답 {rows: [{type, ref, title, why: [겹친 낱말 1~2개]}]} — 본문·폴더·날짜는 싣지 않는다(화면이 글을 받지 않게).
--      고르는 법: 묻는 기록의 제목 낱말 3점 + 본문 낱말 나온 횟수(3까지)로 대표 낱말 16개 → 흔한 낱말일수록 낮게(기록 수로 나눔) 후보마다 더한다.
--      낱말 둘이 겹치거나, 세 글자 이상 제목 낱말이 제목끼리 겹쳐야 후보다. 낱말 자르기·버리는 낱말은 화면 app/note-related-model.mjs words()와 같다(시험이 견준다).
--      빼는 것: 자기 자신, 휴지통, 다른 작업공간, 이미 이은 것, [아니요]·'관련' ✕로 뺀 것, 잠근 폴더 노트(지금 풀려 있어도), 생활 폴더(옷장·식물) 노트,
--               '잊지 말기' 노트, 사업 보고·조직 노트의 거울(원본이 따로 나온다), 직접 쓴 글의 저장한 글 줄(그 노트로 나온다).
--   2) 표 app_note_related_hidden의 대상 종류에 'meeting'(사업 보고) 하나를 더한다: 노트 ↔ 사업 보고 제안의 [아니요]를 둘 자리(설계 11-1이 2단계로 미룬 것).
--      검사 하나와 주인 정책의 넣기 확인만 바뀐다(같은 작업공간의 그 사업 보고여야 함). 읽기 조건(20261220070100 rls_owner_once_rest가 바꾼 한 번만 묻기)·표 권한·줄은 그대로.
-- 권한: 함수는 SECURITY INVOKER·STABLE·search_path 빈칸·authenticated만 실행. 표의 주인 RLS를 그대로 지나므로 남의 기록은 '없음'과 같은 답이다.
--   운영자 기능(full_app)이 없는 계정은 자료를 읽기 전에 거절(#5071). 새 표·색인·트리거·DEFINER 함수 없음.
-- 되돌리기: docs/20261229060000_ties_similar.rollback.sql(SQL Editor 전용 — 함수를 지우고 검사·정책을 앞 판으로. 'meeting' 줄이 있으면 멈춤).
-- 짝: docs/20261229060000_ties_similar.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229060000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261223183000' and name = 'record_ties_more') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261211091000' and name = 'note_related_hidden') <> 1
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname = 'app_ties_similar')
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_note_related_hidden') and conname = 'app_note_related_hidden_kind_check'
           and contype = 'c' and convalidated and pg_get_constraintdef(oid) ~ '''document''' and pg_get_constraintdef(oid) !~ '''meeting''') <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_note_related_hidden')) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_note_related_hidden') and polname = 'note_related_hidden_owner_all'
           and polpermissive and polcmd = '*' and polroles = array['authenticated'::regrole]::oid[]
           and pg_get_expr(polqual, polrelid) ~ 'app_my_owner_workspaces' and pg_get_expr(polwithcheck, polrelid) !~ 'app_meetings') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_my_features()') and prosecdef and prorettype = 'text[]'::regtype
           and has_function_privilege('authenticated', oid, 'execute'))
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_mcp_note_locks()') and prorettype = 'jsonb'::regtype
           and has_function_privilege('authenticated', oid, 'execute'))
     -- 읽는 표는 모두 RLS가 켜져 있어야 한다(함수가 부른 사람의 권한으로 읽는다).
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_notes'), to_regclass('public.app_meetings'),
           to_regclass('public.app_documents'), to_regclass('public.app_reading_items'), to_regclass('public.app_suborganizations'),
           to_regclass('public.app_suborganization_updates'), to_regclass('public.app_record_links'), to_regclass('public.app_record_ties'),
           to_regclass('public.app_note_folders'), to_regclass('public.app_note_related_hidden'))) <> 10
     or (select count(*) from pg_attribute a join (values
           ('app_notes', 'metadata', 'jsonb'), ('app_notes', 'raw_text', 'text'), ('app_notes', 'record_kind', 'text'), ('app_notes', 'record_ref', 'uuid'),
           ('app_notes', 'deleted_at', 'timestamptz'), ('app_notes', 'updated_at', 'timestamptz'),
           ('app_meetings', 'series_name', 'text'), ('app_meetings', 'transcript_text', 'text'), ('app_meetings', 'notes', 'text'), ('app_meetings', 'next_plan', 'text'),
           ('app_meetings', 'meeting_at', 'timestamptz'), ('app_meetings', 'deleted_at', 'timestamptz'),
           ('app_suborganization_updates', 'raw_text', 'text'), ('app_suborganization_updates', 'detail_text', 'text'), ('app_suborganization_updates', 'one_line', 'text'),
           ('app_suborganization_updates', 'deleted_at', 'timestamptz'), ('app_suborganizations', 'deleted_at', 'timestamptz'),
           ('app_documents', 'description', 'text'), ('app_documents', 'extracted_text', 'text'), ('app_documents', 'extraction_status', 'text'),
           ('app_documents', 'file_name', 'text'), ('app_documents', 'deleted_at', 'timestamptz'),
           ('app_reading_items', 'body', 'text'), ('app_reading_items', 'note_id', 'uuid'), ('app_reading_items', 'deleted_at', 'timestamptz'),
           ('app_note_folders', 'table_view', 'jsonb'), ('app_note_folders', 'parent_id', 'uuid')
         ) v(t, c, y) on a.attrelid = to_regclass('public.' || v.t) and a.attname = v.c and a.atttypid = to_regtype(v.y) and not a.attisdropped) <> 27 then
    raise exception 'TIES_SIMILAR_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 비슷한 기록.
create function public.app_ties_similar(p_type text, p_ref text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_type text := p_type;
  v_id uuid;
  v_ws uuid;
  v_org uuid;    -- 조직 노트로 물었을 때 그 조직(그 노트에 이미 있는 기록은 답하지 않는다)
  v_title text;
  v_body text;
  v_locks jsonb;
  v_rows jsonb;
  r record;
begin
  -- 운영자 기능(full_app)이 있는 작업공간의 주인만(#5071). 없으면 무엇을 물었든 같은 거절(자료를 읽기 전에).
  if not ('full_app' = any (public.app_my_features())) then
    raise exception using errcode = '42501', message = 'TIE_NOT_ALLOWED';
  end if;
  if p_type is null or p_type not in ('note', 'org_record', 'meeting', 'document', 'reading')
     or p_ref is null or p_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'TIE_BAD_INPUT';
  end if;
  v_id := p_ref::uuid;
  -- 같은 기록 맞추기(app_tie_end와 같은 규칙): 직접 쓴 글의 저장한 글 줄 → 그 노트, 사업 보고 거울 노트 → 그 사업 보고.
  if v_type = 'reading' then
    select ri.note_id into r from public.app_reading_items ri where ri.id = v_id and ri.note_id is not null and ri.deleted_at is null;
    if found then v_type := 'note'; v_id := r.note_id; end if;
  end if;
  if v_type = 'note' then
    select n.record_ref into r from public.app_notes n where n.id = v_id and n.record_kind = 'report' and n.record_ref is not null and n.deleted_at is null;
    if found then v_type := 'meeting'; v_id := r.record_ref; end if;
  end if;

  if v_type = 'note' then
    select n.workspace_id, n.title, pg_catalog.left(n.raw_text, 20000), case when n.record_kind = 'org' then n.record_ref end
      into v_ws, v_title, v_body, v_org
      from public.app_notes n where n.id = v_id and n.kind = 'note' and n.deleted_at is null;
  elsif v_type = 'org_record' then
    select o.workspace_id, o.name, pg_catalog.left(pg_catalog.concat_ws(' ', u.raw_text, u.detail_text), 20000) into v_ws, v_title, v_body
      from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
     where u.id = v_id and u.deleted_at is null and o.deleted_at is null;
  elsif v_type = 'meeting' then
    select m.workspace_id, pg_catalog.concat_ws(' ', m.title, m.series_name),
           pg_catalog.left(pg_catalog.concat_ws(' ', m.transcript_text, m.notes, m.next_plan), 20000) into v_ws, v_title, v_body
      from public.app_meetings m where m.id = v_id and m.deleted_at is null;
  elsif v_type = 'document' then
    select d.workspace_id, coalesce(d.title, d.file_name),
           pg_catalog.left(pg_catalog.concat_ws(' ', d.description, case when d.extraction_status = 'ready' then d.extracted_text end), 20000) into v_ws, v_title, v_body
      from public.app_documents d where d.id = v_id and d.deleted_at is null;
  else
    select ri.workspace_id, ri.title, pg_catalog.left(ri.body, 20000) into v_ws, v_title, v_body
      from public.app_reading_items ri where ri.id = v_id and ri.deleted_at is null;
  end if;
  -- 없음·남의 것·휴지통이 같은 답.
  if v_ws is null then
    raise exception using errcode = '42501', message = 'TIE_NOT_FOUND';
  end if;
  v_locks := coalesce(private.app_mcp_note_locks(), '{}'::jsonb);

  with recursive
  -- 묻는 기록의 대표 낱말.
  raw as (
    select 3 as at_title, m.w[1] as w
      from pg_catalog.regexp_matches(pg_catalog.regexp_replace(pg_catalog.lower(coalesce(v_title, '')), 'https?://\S+', ' ', 'g'), '[0-9a-z가-힣]{2,}', 'g') m(w)
    union all
    select 0, m.w[1]
      from pg_catalog.regexp_matches(pg_catalog.regexp_replace(pg_catalog.lower(coalesce(v_body, '')), 'https?://\S+', ' ', 'g'), '[0-9a-z가-힣]{2,}', 'g') m(w)
  ), stem as (
    -- 한글 뒤 조사 한 번 떼기(세 글자 이상일 때만). 숫자뿐인 낱말은 버린다.
    select x.at_title, case when x.w ~ '[가-힣]$' and pg_catalog.char_length(x.w) > 2
        then pg_catalog.regexp_replace(x.w, '(으로|에서|에게|까지|부터|처럼|보다|이랑|하고|이나|은|는|이|가|을|를|에|의|로|와|과|도|만|나)$', '') else x.w end as w
      from raw x where x.w !~ '^[0-9]+$'
  ), word as (
    select s.w, pg_catalog.max(s.at_title) as at_title,
           pg_catalog.max(s.at_title) + least(3, pg_catalog.count(*) filter (where s.at_title = 0)) as wt
      from stem s
     where pg_catalog.char_length(s.w) between 2 and 30
       and s.w <> all (array['그리고', '그래서', '하지만', '그러나', '또는', '이것', '저것', '그것', '여기', '거기', '오늘', '내일', '어제', '이번', '다음', '지난',
         '있다', '없다', '했다', '한다', '하는', '하고', '해서', '했고', '위해', '대한', '관련', '통해', '정도', '부분', '경우', '때문', '노트', '메모', '사진',
         'the', 'and', 'for', 'with', 'that', 'this', 'from', 'https', 'http', 'www', 'com'])
     group by s.w
     order by wt desc, pg_catalog.count(*) desc, pg_catalog.char_length(s.w) desc, s.w
     limit 16
  ),
  -- 생활(옷장·식물) 폴더와 그 아래.
  life as (
    select f.id from public.app_note_folders f where f.workspace_id = v_ws and f.table_view ->> 'life' is not null
    union
    select f.id from public.app_note_folders f join life l on f.parent_id = l.id where f.workspace_id = v_ws
  ),
  -- 이미 이은 것·거절한 것(양쪽 어느 쪽에서 이었든).
  known as (
    select t.b_type as type, t.b_ref as ref from public.app_record_ties t where t.workspace_id = v_ws and t.a_type = v_type and t.a_ref = v_id::text
    union
    select t.a_type, t.a_ref from public.app_record_ties t where t.workspace_id = v_ws and t.b_type = v_type and t.b_ref = v_id::text
    union
    select k.type, k.ref::text from public.app_record_links l
      cross join lateral (values ('note', l.note_id), ('meeting', l.meeting_id), ('document', l.document_id)) k(type, ref)
     where l.workspace_id = v_ws and l.status = 'confirmed' and k.ref is not null and k.type <> v_type
       and v_id = case v_type when 'note' then l.note_id when 'meeting' then l.meeting_id when 'document' then l.document_id end
    union
    select h.target_kind, h.target_id::text from public.app_note_related_hidden h where v_type = 'note' and h.workspace_id = v_ws and h.note_id = v_id
    union
    select 'note', h.note_id::text from public.app_note_related_hidden h where h.workspace_id = v_ws and h.target_kind = v_type and h.target_id = v_id
  ),
  cand as (
    select 'note'::text as type, n.id, nullif(pg_catalog.btrim(n.title), '') as title, pg_catalog.left(n.raw_text, 4000) as body, n.updated_at as at, null::text as head
      from public.app_notes n
     where n.workspace_id = v_ws and n.kind = 'note' and n.deleted_at is null and n.record_kind is null
       and not (coalesce(n.metadata, '{}'::jsonb) @> any (array['{"family_list":true}', '{"family_past":true}', '{"work_list":true}', '{"work_past":true}']::jsonb[]))
       -- 잠근 폴더(화면 feature-lock.js noteHidden과 같은 판정): 폴더 id가 있으면 덮인 폴더인지, 없으면 옛 폴더 이름이 잠근 맨 위 폴더인지.
       and case when n.metadata ->> 'folder_id' is not null then not coalesce(v_locks -> 'covered', '[]'::jsonb) ? (n.metadata ->> 'folder_id')
                else not coalesce(v_locks -> 'top_names', '[]'::jsonb) ? pg_catalog.btrim(coalesce(n.metadata ->> 'folder', '')) end
       and not exists (select 1 from life where life.id::text = n.metadata ->> 'folder_id')
    union all
    select 'org_record', u.id, o.name, pg_catalog.left(pg_catalog.concat_ws(' ', u.raw_text, u.detail_text), 4000), u.occurred_at,
           coalesce(nullif(pg_catalog.btrim(u.one_line), ''), pg_catalog.split_part(pg_catalog.btrim(coalesce(u.raw_text, '')), pg_catalog.chr(10), 1))
      from public.app_suborganization_updates u join public.app_suborganizations o on o.id = u.organization_id
     where o.workspace_id = v_ws and u.deleted_at is null and o.deleted_at is null and o.id is distinct from v_org
    union all
    select 'meeting', m.id, coalesce(nullif(pg_catalog.btrim(m.title), ''), m.series_name),
           pg_catalog.left(pg_catalog.concat_ws(' ', m.transcript_text, m.notes, m.next_plan), 4000), m.meeting_at, null
      from public.app_meetings m where m.workspace_id = v_ws and m.deleted_at is null
    union all
    select 'document', d.id, coalesce(nullif(pg_catalog.btrim(d.title), ''), d.file_name),
           pg_catalog.left(pg_catalog.concat_ws(' ', d.description, case when d.extraction_status = 'ready' then pg_catalog.left(d.extracted_text, 4000) end), 4000),
           d.created_at::timestamptz, null
      from public.app_documents d where d.workspace_id = v_ws and d.deleted_at is null
    union all
    select 'reading', ri.id, coalesce(nullif(pg_catalog.btrim(ri.title), ''), nullif(pg_catalog.btrim(ri.site), ''), ri.url), pg_catalog.left(ri.body, 4000), ri.saved_at, null
      from public.app_reading_items ri where ri.workspace_id = v_ws and ri.deleted_at is null and ri.note_id is null
  ), low as materialized (
    select c.type, c.id, c.at, c.head, c.title, pg_catalog.lower(coalesce(c.title, '')) as t, pg_catalog.lower(coalesce(c.body, '')) as b,
           pg_catalog.count(*) over () as n
      from cand c where not (c.type = v_type and c.id = v_id)
  ), hit0 as materialized (
    -- 겹친 줄만 좁은 칸으로 먼저 굳힌다(긴 본문을 든 채 정렬하면 기록이 수천일 때 몇 초가 더 걸린다).
    select l.type, l.id, l.at, l.n, w.w, w.wt, w.at_title > 0 and pg_catalog.strpos(l.t, w.w) > 0 as both_titles, pg_catalog.strpos(l.t, w.w) > 0 as in_title,
           pg_catalog.char_length(l.b) as len
      from low l join word w on pg_catalog.strpos(l.t, w.w) > 0 or pg_catalog.strpos(l.b, w.w) > 0
  ), hit as (
    select h0.*, pg_catalog.count(*) over (partition by h0.w) as df from hit0 h0
  ), point as (
    -- 흔한 낱말일수록 낮게, 제목에 있으면 두 배, 긴 글은 우연히 겹치기 쉬워 조금 낮게. 스무 개 넘는 기록의 절반보다 많이 나오는 낱말은 세지 않는다.
    select h.*, h.wt * pg_catalog.ln((h.n + 2)::numeric / (h.df + 1)) * case when h.in_title then 2 else greatest(0.4, least(1, 1500.0 / greatest(h.len, 1))) end as p
      from hit h where h.n < 20 or h.df * 2 <= h.n
  ), ranked as (
    select p.type, p.id, p.at, pg_catalog.sum(p.p) as score,
           (pg_catalog.array_agg(p.w order by p.p desc, p.w))[1:2] as why
      from point p
     where not exists (select 1 from known k where k.type = p.type and k.ref = p.id::text)
     group by p.type, p.id, p.at
    having pg_catalog.count(*) >= 2 or pg_catalog.bool_or(p.both_titles and pg_catalog.char_length(p.w) >= 3)
     order by score desc, p.at desc nulls last, p.id
     limit 6
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('type', k.type, 'ref', k.id::text,
           'title', pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
              case when l.type = 'org_record' then pg_catalog.concat_ws(' · ', l.title, nullif(l.head, ''))
                   else coalesce(l.title, (select nullif(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(n.raw_text), pg_catalog.chr(10), 1), 120), '') from public.app_notes n where n.id = l.id and l.type = 'note'), '제목 없음') end,
              '[[:cntrl:][:space:]]+', ' ', 'g')), 120),
           'why', pg_catalog.to_jsonb(k.why)) order by k.score desc, k.at desc nulls last, k.id), '[]'::jsonb)
    into v_rows
    from ranked k join low l on l.type = k.type and l.id = k.id;
  return pg_catalog.jsonb_build_object('rows', v_rows);
end
$$;
revoke all on function public.app_ties_similar(text, text) from public, anon, authenticated, service_role;
grant execute on function public.app_ties_similar(text, text) to authenticated;

-- 2) 노트 ↔ 사업 보고 제안의 [아니요] 자리.
alter table public.app_note_related_hidden drop constraint app_note_related_hidden_kind_check;
alter table public.app_note_related_hidden add constraint app_note_related_hidden_kind_check check (target_kind in ('note', 'document', 'meeting'));
drop policy note_related_hidden_owner_all on public.app_note_related_hidden;
create policy note_related_hidden_owner_all on public.app_note_related_hidden for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (
    private.app_is_workspace_owner(workspace_id)
    and exists (
      select 1 from public.app_notes n
      where n.id = note_id and n.workspace_id = app_note_related_hidden.workspace_id and n.kind = 'note')
    and (
      (target_kind = 'note' and exists (
        select 1 from public.app_notes n
        where n.id = target_id and n.workspace_id = app_note_related_hidden.workspace_id and n.kind = 'note'))
      or (target_kind = 'document' and exists (
        select 1 from public.app_documents d
        where d.id = target_id and d.workspace_id = app_note_related_hidden.workspace_id))
      or (target_kind = 'meeting' and exists (
        select 1 from public.app_meetings m
        where m.id = target_id and m.workspace_id = app_note_related_hidden.workspace_id))));

-- 사후 확인: 다르면 전체 취소.
do $$
declare f regprocedure := to_regprocedure('public.app_ties_similar(text,text)');
begin
  if not exists (select 1 from pg_proc where oid = f and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
         and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
         and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=')
     or (select count(*) from pg_policy where polrelid = 'public.app_note_related_hidden'::regclass) <> 1
     or (select count(*) from pg_policy where polrelid = 'public.app_note_related_hidden'::regclass and polroles = array['authenticated'::regrole]::oid[]
           and pg_get_expr(polqual, polrelid) ~ 'app_my_owner_workspaces' and pg_get_expr(polwithcheck, polrelid) ~ 'app_is_workspace_owner'
           and pg_get_expr(polwithcheck, polrelid) ~ 'app_meetings') <> 1
     or (select count(*) from pg_constraint where conrelid = 'public.app_note_related_hidden'::regclass and conname = 'app_note_related_hidden_kind_check' and convalidated) <> 1
     or not (select relrowsecurity from pg_class where oid = 'public.app_note_related_hidden'::regclass)
     or has_table_privilege('anon', 'public.app_note_related_hidden', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.app_note_related_hidden', 'update') then
    raise exception 'TIES_SIMILAR_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229060000', 'ties_similar', array['LINK 2: app_ties_similar(text,text) SECURITY INVOKER stable read, operator feature full_app only, titles and overlapping words only; app_note_related_hidden also accepts target_kind meeting (same workspace)']);
commit;
