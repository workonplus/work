begin;
-- INPUT-쓰던글임시저장 DB(요청 #5020, 설계 docs/design/input-resume.md 3절). 2026-12-23 사용자 결정: 만든다 · 본인만 본다 ·
--   [저장]·닫기 때 바로 지운다 · 남은 것은 7일 뒤 지운다. 화면 부품은 다음 PR(이 파일만으로는 아무것도 보이지 않음).
-- 무엇: 새 표 public.app_input_drafts, 부르는 함수 넷(save·drop·take·list), 안쪽 도우미 하나, 하루 한 번 정리 예약 하나.
--
-- 줄 하나 = 입력 창 하나가 쓰던 글. id는 창이 열릴 때 화면이 만든 열쇠(uuid)다.
--   - 새 글(target null)은 창마다 열쇠가 달라 두 기기·두 탭이 서로 덮지 않는다(unique가 null을 서로 다르게 보는 함정도 없음).
--   - 고치던 기록(target 있음)은 (작업공간, 종류, 대상)에 살아 있는 줄 하나만. 다른 창의 초안이 있으면 덮지 않고 'other'로 답한다.
--   - seq는 그 창이 1부터 올리는 번호다. 늦게 닿은 옛 저장(번호가 같거나 작음)은 'stale'로 버린다.
--   - 지운 줄은 글·종류·대상을 모두 비우고 열쇠만 남긴다(지운 표시). 뒤늦게 닿은 저장은 'closed'로 버려 되살아나지 않는다.
--     저장보다 지우기가 먼저 닿아도 표시가 남아 같다. 표시도 7일 뒤 지우고, 작업공간마다 최근 500개만 둔다.
-- 권한: RLS 켬 + 정책 없음 + 표 권한 없음(API 역할 누구도 표를 직접 읽거나 쓰지 못함). 함수 넷만 authenticated가 부르고 작업공간은
--   auth.uid()로 서버가 정한다. 바깥 앱에 내준 위임 열쇠(AI 연결)는 거절한다. anon·PUBLIC·service_role 권한 없음.
-- 로그·전송: 저장 답은 낱말 하나뿐. 상한·늦은 저장은 오류가 아니라 답으로 알리고, 표 검사에 걸리기 전에 함수가 먼저 거른다
--   (표 검사에 걸리면 서버 오류 기록에 줄 내용이 찍힐 수 있다). 감사·updated_at 트리거 없음, 글이 그대로면 글 칸은 다시 쓰지 않는다.
-- 정리: 작업공간을 지우면(탈퇴) 외래 키로 함께 사라진다. 예약은 날짜만 보고 지운다.
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·예약·행 변경, 공유(app_collab_*)·운영자·백업 읽기 길, rtw 객체.
-- 짝: docs/20261223190000_input_drafts.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223190000')
     or to_regclass('public.app_input_drafts') is not null
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and p.proname like 'app\_input\_draft%')
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or to_regprocedure('auth.jwt()') is null
     or to_regclass('public.app_workspaces') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or exists (select 1 from cron.job where jobname = 'web2_input_drafts_expire') then
    raise exception 'INPUT_DRAFTS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 표. 살아 있는 초안은 body가 있고, 지운 표시는 body·kind·target·base가 모두 null이다.
--    kind: 1단계 report(사업 보고)·update(잊지 말기)·note(노트)·task(할 일)·event(일정)·diary(하루 기록),
--          2단계 org_record(조직 기록)·project_record(사업 기록).
--    target: 고치는 기록의 id 글자(할 일·일정은 Google id). 색인에 들어가므로 길이는 글자 수가 아니라 바이트로 막는다(1,024바이트). base: 고치기 시작할 때 그 기록의 판(updated_at 등, 받은 글자 그대로).
create table public.app_input_drafts (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null,
  kind text,
  target text,
  base text,
  body jsonb,
  seq bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint app_input_drafts_pkey primary key (workspace_id, id),
  constraint app_input_drafts_kind_check check (
    kind is null or kind in ('report', 'update', 'note', 'task', 'event', 'diary', 'org_record', 'project_record')),
  constraint app_input_drafts_shape_check check (
    (body is null and kind is null and target is null and base is null)
    or (body is not null and kind is not null and (target is null) = (base is null))),
  constraint app_input_drafts_size_check check (
    (body is null or (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 262144))
    and (target is null or octet_length(target) between 1 and 1024)
    and (base is null or char_length(base) between 1 and 200)
    and seq >= 0)
);
-- 고치던 기록 하나에 살아 있는 초안 하나.
create unique index app_input_drafts_target_unique on public.app_input_drafts (workspace_id, kind, target) where target is not null;

alter table public.app_input_drafts enable row level security;
revoke all on table public.app_input_drafts from public, anon, authenticated, service_role;

-- 2) 도우미(아무도 직접 실행 못 함): 부른 사람이 주인인 작업공간 하나. 비로그인·위임 열쇠·작업공간 없음은 거절.
create function private.app_input_draft_ws()
returns uuid
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_ws uuid[];
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    raise exception using errcode = '42501', message = 'DRAFT_REFUSED';
  end if;
  v_ws := array(select private.app_my_owner_workspaces());
  if pg_catalog.cardinality(v_ws) <> 1 then
    raise exception using errcode = '42501', message = 'DRAFT_REFUSED';
  end if;
  return v_ws[1];
end
$$;
revoke all on function private.app_input_draft_ws() from public, anon, authenticated, service_role;

-- 3) 저장. 답은 낱말 하나: saved | stale(더 새 저장이 이미 있음) | closed(지웠거나 다른 창이 이어받은 열쇠) |
--    other(그 기록에 다른 창의 초안이 있음, 저장 안 함) | full(살아 있는 초안 50개) | too_big(256KB 넘음, 앞 저장은 그대로).
--    오류: DRAFT_REFUSED(42501) · DRAFT_BAD_INPUT(22023, 글 내용은 넣지 않음).
create function public.app_input_draft_save(p_id uuid, p_seq bigint, p_kind text, p_target text, p_base text, p_body jsonb)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_input_draft_ws();
  r public.app_input_drafts%rowtype;
begin
  if p_id is null or p_seq is null or p_seq < 1
     or p_kind is null or p_kind not in ('report', 'update', 'note', 'task', 'event', 'diary', 'org_record', 'project_record')
     or (p_target is null) <> (p_base is null)
     or (p_target is not null and (pg_catalog.octet_length(p_target) not between 1 and 1024 or p_target ~ '[[:cntrl:]]'))
     or (p_base is not null and (pg_catalog.char_length(p_base) not between 1 and 200 or p_base ~ '[[:cntrl:]]'))
     or p_body is null or pg_catalog.jsonb_typeof(p_body) <> 'object' then
    raise exception using errcode = '22023', message = 'DRAFT_BAD_INPUT';
  end if;
  if pg_catalog.octet_length(p_body::text) > 262144 then
    return 'too_big';
  end if;
  -- 같은 작업공간의 저장·지우기·이어받기는 한 번에 하나씩.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_input_drafts:' || v_ws::text, 0));
  -- 하루 정리는 이 잠금을 모르므로 줄도 잠근다. 정리가 먼저면 기다렸다가 '줄 없음'으로 보고 아래에서 새로 넣고,
  -- 저장이 먼저면 정리가 새 날짜를 보고 남긴다. 어느 쪽이든 'saved'면 줄이 있다.
  select * into r from public.app_input_drafts d where d.workspace_id = v_ws and d.id = p_id for update;
  if found then
    if r.body is null then
      return 'closed';
    end if;
    if r.kind <> p_kind or r.target is distinct from p_target then
      raise exception using errcode = '22023', message = 'DRAFT_BAD_INPUT';
    end if;
    if p_seq <= r.seq then
      return 'stale';
    end if;
    if r.body = p_body then
      update public.app_input_drafts d set seq = p_seq, base = p_base, updated_at = pg_catalog.now()
       where d.workspace_id = v_ws and d.id = p_id;
    else
      update public.app_input_drafts d set seq = p_seq, base = p_base, body = p_body, updated_at = pg_catalog.now()
       where d.workspace_id = v_ws and d.id = p_id;
    end if;
    return 'saved';
  end if;
  -- 처음 저장. 기한 지난 내 줄이 예약 전까지 자리를 막지 않게 먼저 치운다.
  delete from public.app_input_drafts d where d.workspace_id = v_ws and d.updated_at < pg_catalog.now() - interval '7 days';
  if p_target is not null and exists (select 1 from public.app_input_drafts d
      where d.workspace_id = v_ws and d.kind = p_kind and d.target = p_target) then
    return 'other';
  end if;
  if (select pg_catalog.count(*) from public.app_input_drafts d where d.workspace_id = v_ws and d.body is not null) >= 50 then
    return 'full';
  end if;
  insert into public.app_input_drafts (workspace_id, id, kind, target, base, body, seq)
  values (v_ws, p_id, p_kind, p_target, p_base, p_body, p_seq);
  return 'saved';
end
$$;
revoke all on function public.app_input_draft_save(uuid, bigint, text, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_input_draft_save(uuid, bigint, text, text, text, jsonb) to authenticated;

-- 4) 지우기([저장]·[취소]·닫기·[버리기]). 글을 바로 비우고 지운 표시만 남긴다. 줄이 있든 없든 답은 늘 'dropped'(두 번 불러도 같음).
create function public.app_input_draft_drop(p_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_input_draft_ws();
begin
  if p_id is null then
    raise exception using errcode = '22023', message = 'DRAFT_BAD_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_input_drafts:' || v_ws::text, 0));
  update public.app_input_drafts d set kind = null, target = null, base = null, body = null, seq = 0, updated_at = pg_catalog.now()
   where d.workspace_id = v_ws and d.id = p_id and d.body is not null;
  if not found then
    if exists (select 1 from public.app_input_drafts d where d.workspace_id = v_ws and d.id = p_id) then
      return 'dropped';
    end if;
    insert into public.app_input_drafts (workspace_id, id) values (v_ws, p_id);
  end if;
  delete from public.app_input_drafts d where d.workspace_id = v_ws and d.id in (
    select x.id from public.app_input_drafts x where x.workspace_id = v_ws and x.body is null
     order by x.updated_at desc, x.id offset 500);
  return 'dropped';
end
$$;
revoke all on function public.app_input_draft_drop(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_input_draft_drop(uuid) to authenticated;

-- 5) 이어받기([이어 쓰기]). 초안을 새 창의 열쇠(p_new_id)로 옮기고 글을 한 번 돌려준다. 옛 열쇠는 지운 표시가 되어,
--    아직 살아 있던 옛 창의 저장이 이어 쓰는 글을 덮지 못한다. 새 창의 번호는 다시 1부터.
--    7일도 이어받은 때부터 다시 센다. 하루 정리와 겹치면 줄을 잠가 한쪽만 이긴다(정리가 먼저면 'gone').
--    답 {result:'taken', kind, target, base, updated_at(이어받은 때), body} | {result:'gone'}. 'taken'이면 body는 늘 있다. 답을 못 받아 같은 짝으로 다시 불러도 같은 글이 온다.
create function public.app_input_draft_take(p_id uuid, p_new_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_input_draft_ws();
  r public.app_input_drafts%rowtype;
  v_new public.app_input_drafts%rowtype;
begin
  if p_id is null or p_new_id is null or p_id = p_new_id then
    raise exception using errcode = '22023', message = 'DRAFT_BAD_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_input_drafts:' || v_ws::text, 0));
  select * into r from public.app_input_drafts d where d.workspace_id = v_ws and d.id = p_id for update;
  select * into v_new from public.app_input_drafts d where d.workspace_id = v_ws and d.id = p_new_id for update;
  if r.body is not null then
    if v_new.id is not null then
      raise exception using errcode = '22023', message = 'DRAFT_BAD_INPUT';
    end if;
    update public.app_input_drafts d set id = p_new_id, seq = 0, updated_at = pg_catalog.now()
     where d.workspace_id = v_ws and d.id = p_id returning d.* into r;
    insert into public.app_input_drafts (workspace_id, id) values (v_ws, p_id);
  elsif r.id is not null and v_new.body is not null then
    r := v_new;
  else
    return pg_catalog.jsonb_build_object('result', 'gone');
  end if;
  return pg_catalog.jsonb_build_object('result', 'taken', 'kind', r.kind, 'target', r.target, 'base', r.base,
    'updated_at', r.updated_at, 'body', r.body);
end
$$;
revoke all on function public.app_input_draft_take(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_input_draft_take(uuid, uuid) to authenticated;

-- 6) 남은 초안 목록(글 없이). 답 {now, rows: [{id, kind, target, base, label, updated_at}]} 새 것이 위. 7일 지난 줄은 정리 전이라도 뺀다.
--    label = 화면이 body.label에 넣은 짧은 이름 앞 80자(없으면 null).
create function public.app_input_draft_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws uuid := private.app_input_draft_ws();
begin
  return pg_catalog.jsonb_build_object('now', pg_catalog.now(), 'rows', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', d.id, 'kind', d.kind, 'target', d.target, 'base', d.base,
             'label', pg_catalog.left(d.body ->> 'label', 80), 'updated_at', d.updated_at) order by d.updated_at desc, d.id)
      from public.app_input_drafts d
     where d.workspace_id = v_ws and d.body is not null and d.updated_at >= pg_catalog.now() - interval '7 days'), '[]'::jsonb));
end
$$;
revoke all on function public.app_input_draft_list() from public, anon, authenticated, service_role;
grant execute on function public.app_input_draft_list() to authenticated;

-- 7) 정리 예약: 매일 03:53 KST, 마지막으로 고친 지 7일 지난 줄(지운 표시 포함)을 날짜로만 지운다.
select cron.schedule('web2_input_drafts_expire', '53 18 * * *', $cmd$delete from public.app_input_drafts where updated_at < now() - interval '7 days'$cmd$);

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if not exists (select 1 from pg_class where oid = to_regclass('public.app_input_drafts') and relrowsecurity
         and relacl::text !~ '(^|[{,])(anon|authenticated|service_role)?=')
     or exists (select 1 from pg_policy where polrelid = to_regclass('public.app_input_drafts'))
     or exists (select 1 from pg_trigger where tgrelid = to_regclass('public.app_input_drafts') and not tgisinternal)
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in ('app_input_draft_save', 'app_input_draft_drop', 'app_input_draft_take', 'app_input_draft_list')
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 4
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'private' and p.proname = 'app_input_draft_ws' and not p.prosecdef and p.proconfig = array['search_path=""']
           and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
           and not has_function_privilege('service_role', p.oid, 'execute')) <> 1
     or (select count(*) from cron.job where jobname = 'web2_input_drafts_expire' and schedule = '53 18 * * *' and active
           and command = $cmd$delete from public.app_input_drafts where updated_at < now() - interval '7 days'$cmd$) <> 1 then
    raise exception 'INPUT_DRAFTS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223190000', 'input_drafts', array['INPUT-쓰던글임시저장(#5020): app_input_drafts (RLS on, no policy, no table privilege; one row per input window key, one live row per edited record, emptied row kept as closed mark) + app_input_draft_save/drop/take/list (DEFINER, authenticated only, caller workspace, delegated tokens refused) + pg_cron web2_input_drafts_expire daily 18:53 UTC deleting rows older than 7 days by date']);
commit;
