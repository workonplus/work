begin;
-- AGREEMENT ① DB(설계 docs/design/agreement-library.md 3·4절, 확정 docs/design/approved/agreement-library.md): 합의서 모음 — 합의서를 조항 단위로 모아 두는 자리.
-- 사용자 결정(일상어 요약, 2026-12-24): 앱 안에서 AI로 비교하지 않는다. 합의서를 조항으로 나눠 모아 두고, 비교는 사용자가 자기 AI 연결(읽기 도구)로 조항을 꺼내서 한다.
--   자리는 교섭 건 안, 조항 나누기 확인은 '나중에 틀린 것만', 교섭 건 구분에 '별도 합의'를 더한다.
-- 무엇:
--   1) 교섭 건 구분 검사에 'separate'(별도 합의)를 더한다(검사 지우고 같은 이름으로 다시 — 옛 값 넷은 그대로).
--   2) 교섭 건 파일 연결 표에 칸 7개(합의서 줄만 씀): doc_kind(단체협약·임금협약·보충협약·별도 합의서)·valid_from·valid_to(비면 교섭 건 유효기간을 따름)·
--      text_state(none 아직·ready 글 있음·scan 글자 없는 스캔본·locked 잠긴 파일·error 읽기 실패)·text_chars·split_rule(나눈 규칙 판)·split_at.
--      조항 표가 겹 열쇠로 묶이도록 (workspace_id, id) 유일 조건을 더한다.
--   3) public.app_bargaining_clauses(조항 줄): 문서 안 차례·종류(전문·조·번호 항목·별표·서명·못 나눈 부분)·장·부칙 여부·조 번호·제목·원문(8,000자까지)·
--      주제 이름표(5개까지)·확인 표시(ok·doubt·unsplit)와 까닭·사람이 고친 줄 표시. 조항 줄은 Drive 원본을 읽기 좋게 옮긴 사본이다(언제든 다시 나눔).
--   4) public.app_bargaining_clauses_replace(연결 줄, 글 상태, 규칙 판, 조항 목록, 덮기): 한 문서의 조항 줄을 한 번에 갈아 끼우고 글 상태를 적는다.
--      SECURITY INVOKER — 표의 주인 + bargaining 두 겹 정책이 그대로 걸린다. 사람이 고친 줄이 있으면 덮기(p_force)가 참일 때만. 글이 없는 결과는 있던 조항을 지우지 않음. AI 연결 열쇠(위임 열쇠)는 거절.
-- 권한(보안 규칙 3절·운영자 작업공간 전용): 새 표는 RLS 켬, 정책 2개(authenticated만) — 허용 = 작업공간 주인, 좁히기 = 서버 허용 표 기능 bargaining.
--   기능이 꺼진 작업공간은 읽기·쓰기 모두 서버가 거절한다(자료는 지우지 않음). 하위 줄은 겹 열쇠로 같은 작업공간의 연결 줄만 가리킨다.
--   칸 단위 권한: workspace_id·id·case_file_id·created_at은 넣을 때만. anon·PUBLIC·service_role 권한 없음. DEFINER 함수·트리거·확장 없음. 새 기능 키 없음(bargaining 그대로).
--   공유(app_collab_*)·운영자 화면·원장 자동 기록·전체 검색은 이 표를 읽지 않는다.
-- 안 하는 것: 기존 줄·기존 정책·기존 표 권한·허용 행 변경, AI 호출, rtw 객체.
-- 적용 차례: 20261214100000(bargaining_cases)·20261217160000(bargaining_trash) 뒤면 된다. 봇·이용자 줄이기 DB와 차례 상관 없음(같은 객체를 만지지 않는다).
-- 짝: docs/20261226170000_agreement_clauses.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226170000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261214100000' and name = 'bargaining_cases') <> 1
     or to_regclass('public.app_bargaining_cases') is null
     or to_regclass('public.app_bargaining_case_files') is null
     or to_regclass('public.app_bargaining_clauses') is not null
     or to_regprocedure('public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)') is not null
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_bargaining_case_files') and not attisdropped
                 and attname in ('doc_kind', 'valid_from', 'valid_to', 'text_state', 'text_chars', 'split_rule', 'split_at'))
     or exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_bargaining_case_files') and conname = 'app_bargaining_case_files_ws_id_key')
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_bargaining_cases')
           and conname = 'app_bargaining_cases_kind_check' and contype = 'c' and convalidated
           and pg_get_constraintdef(oid) ~ '''subcontract''' and pg_get_constraintdef(oid) !~ '''separate''') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or exists (select 1 from pg_class where oid in (to_regclass('public.app_bargaining_cases'), to_regclass('public.app_bargaining_case_files')) and not relrowsecurity)
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_bargaining_case_files')
           and polname in ('bargaining_case_files_owner_all', 'bargaining_case_files_feature')) <> 2 then
    raise exception 'AGREEMENT_CLAUSES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 교섭 건 구분에 '별도 합의'.
alter table public.app_bargaining_cases drop constraint app_bargaining_cases_kind_check;
alter table public.app_bargaining_cases add constraint app_bargaining_cases_kind_check
  check (kind in ('wage', 'collective', 'supplement', 'subcontract', 'separate'));

-- 2) 합의서 문서 칸(연결 표, file_kind = 'agreement' 줄만 씀).
alter table public.app_bargaining_case_files add column doc_kind text;
alter table public.app_bargaining_case_files add column valid_from date;
alter table public.app_bargaining_case_files add column valid_to date;
alter table public.app_bargaining_case_files add column text_state text not null default 'none';
alter table public.app_bargaining_case_files add column text_chars integer;
alter table public.app_bargaining_case_files add column split_rule smallint;
alter table public.app_bargaining_case_files add column split_at timestamptz;
alter table public.app_bargaining_case_files add constraint app_bargaining_case_files_doc_kind_check
  check (doc_kind is null or doc_kind in ('collective', 'wage', 'supplement', 'separate'));
alter table public.app_bargaining_case_files add constraint app_bargaining_case_files_doc_valid_check
  check (valid_to is null or valid_from is null or valid_from <= valid_to);
alter table public.app_bargaining_case_files add constraint app_bargaining_case_files_text_state_check
  check (text_state in ('none', 'ready', 'scan', 'locked', 'error'));
alter table public.app_bargaining_case_files add constraint app_bargaining_case_files_text_chars_check
  check ((text_chars is null or text_chars between 0 and 2000000) and (split_rule is null or split_rule between 1 and 999));
alter table public.app_bargaining_case_files add constraint app_bargaining_case_files_ws_id_key unique (workspace_id, id);
grant insert (doc_kind, valid_from, valid_to) on table public.app_bargaining_case_files to authenticated;
grant update (doc_kind, valid_from, valid_to, text_state, text_chars, split_rule, split_at) on table public.app_bargaining_case_files to authenticated;

-- 3) 조항 줄.
create table public.app_bargaining_clauses (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  case_file_id uuid not null,
  seq integer not null,
  piece_type text not null,
  chapter text,
  in_addendum boolean not null default false,
  article_no text,
  title text,
  body text not null,
  topics text[] not null default '{}',
  topics_by text not null default 'rule',
  flag text not null default 'ok',
  flag_reason text,
  edited_by_user boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_bargaining_clauses_pkey primary key (id),
  constraint app_bargaining_clauses_file_fkey foreign key (workspace_id, case_file_id)
    references public.app_bargaining_case_files (workspace_id, id) on delete cascade,
  constraint app_bargaining_clauses_seq_key unique (case_file_id, seq),
  constraint app_bargaining_clauses_seq_check check (seq between 1 and 2000),
  constraint app_bargaining_clauses_piece_check check (piece_type in ('preamble', 'article', 'item', 'annex', 'sign', 'raw')),
  constraint app_bargaining_clauses_head_check check (
    (chapter is null or (char_length(chapter) <= 80 and chapter !~ '[[:cntrl:]]'))
    and (article_no is null or (char_length(article_no) <= 12 and article_no !~ '[[:cntrl:]]'))
    and (title is null or (char_length(title) <= 80 and title !~ '[[:cntrl:]]'))
    and (flag_reason is null or (char_length(flag_reason) <= 80 and flag_reason !~ '[[:cntrl:]]'))),
  constraint app_bargaining_clauses_body_check check (char_length(body) <= 8000),
  constraint app_bargaining_clauses_topics_check check (
    cardinality(topics) <= 5 and array_position(topics, null) is null
    and array_to_string(topics, chr(31)) !~ ('[^' || chr(31) || ']{21,}')
    and array_to_string(topics, chr(31)) !~ '[[:cntrl:]]{2,}|^[[:cntrl:]]|[[:cntrl:]]$|[\n\r\t]'),
  constraint app_bargaining_clauses_topics_by_check check (topics_by in ('rule', 'user')),
  constraint app_bargaining_clauses_flag_check check (flag in ('ok', 'doubt', 'unsplit'))
);
create index app_bargaining_clauses_file_idx on public.app_bargaining_clauses (workspace_id, case_file_id, seq);
create index app_bargaining_clauses_topics_idx on public.app_bargaining_clauses using gin (topics);

alter table public.app_bargaining_clauses enable row level security;
revoke all on table public.app_bargaining_clauses from public, anon, authenticated, service_role;
grant select, delete on table public.app_bargaining_clauses to authenticated;
grant insert (id, workspace_id, case_file_id, seq, piece_type, chapter, in_addendum, article_no, title, body, topics, topics_by, flag, flag_reason, edited_by_user)
  on table public.app_bargaining_clauses to authenticated;
grant update (chapter, in_addendum, article_no, title, topics, topics_by, flag, flag_reason, edited_by_user, updated_at)
  on table public.app_bargaining_clauses to authenticated;

-- 읽기 조건(USING)은 질의마다 한 번만 묻는 꼴로 쓴다(20261220070100과 같은 규칙). 쓰는 줄 확인(WITH CHECK)은 줄마다 그대로.
create policy bargaining_clauses_owner_all on public.app_bargaining_clauses for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
create policy bargaining_clauses_feature on public.app_bargaining_clauses as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('bargaining'))))
  with check (private.app_workspace_has_feature(workspace_id, 'bargaining'));

-- 4) 한 문서의 조항 줄 갈아 끼우기(INVOKER: 주인 + bargaining 정책 그대로).
--    p_state: ready(조항 있음)·scan·locked·error(조항 0줄이어야 함). p_pieces: 조항 객체 배열(차례 = 배열 차례).
--    사람이 고친 줄(edited_by_user)이 있으면 p_force가 참일 때만 덮는다. AI 연결 열쇠(client_id가 든 위임 열쇠)는 거절한다 — 조항은 AI 연결로 쓰지 않는다.
create function public.app_bargaining_clauses_replace(p_case_file_id uuid, p_state text, p_rule integer, p_pieces jsonb, p_force boolean)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce((select auth.jwt()), '{}'::jsonb);
  v_ws uuid;
  v_n integer;
  v_chars integer;
begin
  if (select auth.uid()) is null or coalesce(v_claims ->> 'client_id', '') <> '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  if p_case_file_id is null or p_state is null or p_state not in ('ready', 'scan', 'locked', 'error')
     or p_rule is null or p_rule < 1 or p_rule > 999
     or p_pieces is null or pg_catalog.jsonb_typeof(p_pieces) <> 'array' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_n := pg_catalog.jsonb_array_length(p_pieces);
  if v_n > 2000 or (p_state = 'ready' and v_n = 0) or (p_state <> 'ready' and v_n <> 0)
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_pieces) e
                 where pg_catalog.jsonb_typeof(e) <> 'object'
                    or pg_catalog.jsonb_typeof(e -> 'body') is distinct from 'string'
                    or (e ? 'topics' and pg_catalog.jsonb_typeof(e -> 'topics') <> 'array')) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- 연결 줄을 잠근다. 주인 아님·기능 꺼짐·없는 줄·합의서 아닌 줄은 모두 '없음'으로 답한다.
  select f.workspace_id into v_ws
    from public.app_bargaining_case_files f
   where f.id = p_case_file_id and f.file_kind = 'agreement'
     for update;
  if v_ws is null then
    raise exception using errcode = 'PT404', message = 'AGREEMENT_NOT_FOUND';
  end if;
  if coalesce(p_force, false) is not true
     and exists (select 1 from public.app_bargaining_clauses c where c.case_file_id = p_case_file_id and c.edited_by_user) then
    raise exception using errcode = 'PT409', message = 'AGREEMENT_EDITED';
  end if;
  -- 글이 없는 결과(스캔본·잠김·읽기 실패)는 이미 있는 조항을 지우지 않는다(덮기여도 — 다시 나누다 못 읽은 것으로 조항을 잃지 않게).
  if p_state <> 'ready' and exists (select 1 from public.app_bargaining_clauses c where c.case_file_id = p_case_file_id) then
    raise exception using errcode = 'PT409', message = 'AGREEMENT_KEPT';
  end if;
  delete from public.app_bargaining_clauses c where c.case_file_id = p_case_file_id;
  insert into public.app_bargaining_clauses(workspace_id, case_file_id, seq, piece_type, chapter, in_addendum, article_no, title, body,
      topics, topics_by, flag, flag_reason, edited_by_user)
  select v_ws, p_case_file_id, x.ord::integer, x.e ->> 'piece_type', x.e ->> 'chapter', coalesce((x.e ->> 'in_addendum')::boolean, false),
         x.e ->> 'article_no', x.e ->> 'title', x.e ->> 'body',
         coalesce((select pg_catalog.array_agg(t.v order by t.o) from pg_catalog.jsonb_array_elements_text(x.e -> 'topics') with ordinality t(v, o)), '{}'::text[]),
         coalesce(x.e ->> 'topics_by', 'rule'), coalesce(x.e ->> 'flag', 'ok'), x.e ->> 'flag_reason', coalesce((x.e ->> 'edited_by_user')::boolean, false)
    from pg_catalog.jsonb_array_elements(p_pieces) with ordinality x(e, ord);
  select coalesce(pg_catalog.sum(pg_catalog.char_length(c.body)), 0)::integer into v_chars
    from public.app_bargaining_clauses c where c.case_file_id = p_case_file_id;
  update public.app_bargaining_case_files f
     set text_state = p_state, text_chars = case when p_state = 'ready' then v_chars end, split_rule = p_rule, split_at = pg_catalog.now()
   where f.id = p_case_file_id;
  return pg_catalog.jsonb_build_object('ok', true, 'state', p_state, 'clauses', v_n, 'chars', v_chars);
end
$$;
revoke all on function public.app_bargaining_clauses_replace(uuid, text, integer, jsonb, boolean) from public, anon, service_role;
grant execute on function public.app_bargaining_clauses_replace(uuid, text, integer, jsonb, boolean) to authenticated;

-- 사후 확인: 새 표 RLS 켬·정책 2개·anon·service_role 없음·연결 열쇠는 못 고침·함수는 INVOKER·authenticated만. 다르면 전체 취소.
do $$
declare
  t regclass := 'public.app_bargaining_clauses'::regclass;
begin
  if not (select relrowsecurity from pg_class where oid = t)
     or has_table_privilege('anon', t, 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('anon', t, 'select,insert,update,references')
     or has_table_privilege('service_role', t, 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('service_role', t, 'select,insert,update,references')
     or not has_table_privilege('authenticated', t, 'select,delete')
     or has_table_privilege('authenticated', t, 'insert,update,truncate,references,trigger')
     or has_column_privilege('authenticated', t, 'workspace_id', 'update')
     or has_column_privilege('authenticated', t, 'case_file_id', 'update')
     or has_column_privilege('authenticated', t, 'id', 'update')
     or has_column_privilege('authenticated', t, 'body', 'update')
     or has_column_privilege('authenticated', t, 'created_at', 'insert')
     or (select count(*) from pg_policy where polrelid = t) <> 2
     or (select count(*) from pg_policy where polrelid = t and polpermissive and polcmd = '*'
           and polroles = array[to_regrole('authenticated')::oid]
           and pg_get_expr(polqual, polrelid) like '%app_my_owner_workspaces()%' and pg_get_expr(polqual, polrelid) not like '%app_is_workspace_owner%'
           and pg_get_expr(polwithcheck, polrelid) = 'private.app_is_workspace_owner(workspace_id)') <> 1
     or (select count(*) from pg_policy where polrelid = t and not polpermissive and polcmd = '*'
           and polroles = array[to_regrole('authenticated')::oid]
           and pg_get_expr(polqual, polrelid) like '%app_my_feature_workspaces(''bargaining''::text)%' and pg_get_expr(polqual, polrelid) not like '%app_workspace_has_feature%'
           and pg_get_expr(polwithcheck, polrelid) = 'private.app_workspace_has_feature(workspace_id, ''bargaining''::text)') <> 1
     or exists (select 1 from pg_trigger where tgrelid = t and not tgisinternal)
     or has_column_privilege('anon', 'public.app_bargaining_case_files', 'text_state', 'select')
     or has_column_privilege('service_role', 'public.app_bargaining_case_files', 'text_state', 'select')
     or has_column_privilege('authenticated', 'public.app_bargaining_case_files', 'case_id', 'update')
     or has_column_privilege('authenticated', 'public.app_bargaining_case_files', 'document_id', 'update')
     or has_column_privilege('authenticated', 'public.app_bargaining_case_files', 'text_state', 'insert')
     or (select count(*) from pg_policy where polrelid = 'public.app_bargaining_case_files'::regclass) <> 2
     or exists (select 1 from pg_proc where oid = to_regprocedure('public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)')
                 and (prosecdef or proconfig is distinct from array['search_path=""']))
     or has_function_privilege('anon', 'public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)', 'execute')
     or has_function_privilege('service_role', 'public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)', 'execute')
     or not has_function_privilege('authenticated', 'public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)', 'execute') then
    raise exception 'AGREEMENT_CLAUSES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226170000', 'agreement_clauses', array['AGREEMENT 1: bargaining case kind check gains separate; app_bargaining_case_files gains doc_kind, valid_from, valid_to, text_state, text_chars, split_rule, split_at and a (workspace_id, id) unique key, with authenticated column grants on the new columns only; new table app_bargaining_clauses (clause rows tied by (workspace_id, case_file_id), owner permissive + bargaining restrictive policies, column grants, no anon/PUBLIC/service_role); SECURITY INVOKER function app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean), authenticated execute only, refuses delegated client keys; no definer function, trigger, extension, feature key or allow row change']);
commit;
