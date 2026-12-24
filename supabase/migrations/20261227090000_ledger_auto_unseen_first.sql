begin;
-- 원장 자동 기록(ai-assist ledger_auto)이 '아직 안 본 글'을 고르는 순서를 바꾼다(요청 #4991, 자동 기록에서 빠지는 것).
-- 지금(20261223090000): 종류마다 정해 둔 범위(노트 최근 200줄, 주간보고 개인본 오래된 20건 등) '안'에서만 안 본 글을 고른다.
--   그래서 개인본이 20건을 넘으면 21번째부터의 새 개인본을 영영 보지 않고, 노트가 한꺼번에 200줄 넘게 바뀌면 오래된 쪽을 영영 보지 않는다.
--
-- 무엇: 같은 이름·같은 인자·같은 답 모양의 읽기 함수 하나를 다시 만든다(create or replace).
--   거르는 조건(켠 날 뒤, 보관·AI 내보내기 비허용·휴지통·옮긴 줄 제외, 글이 빈 노트·회의 제외)은 그대로 두고,
--   '안 본 것'(처리 표 app_ledger_auto_sources에 없거나 본 뒤 고쳐진 것)을 먼저 남긴 뒤 묶음마다 오래된 것부터 200·50·20줄을 준다.
--   조직 기록·프로젝트 기록·사업 기록은 50곳 묶음마다 200줄이던 것을 종류마다 200줄로 맞춘다. partial = 어느 묶음이든 안 본 글이 상한보다 많음(다음 실행이 이어서 본다).
--   제목·본문은 여전히 돌려주지 않는다.
-- 권한: 그대로(SECURITY INVOKER·search_path 빈칸·주인 확인·authenticated만 실행). 권한 줄은 앞 판과 같은 것을 다시 적는다(넓히지 않음).
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·권한·행 변경, 다른 함수, rtw_* 객체.
-- 짝: docs/20261227090000_ledger_auto_unseen_first.{precheck,snapshot,postcheck,rollback}.sql, .summary.md / 밀린 글 수 세기(숫자만): docs/ops/ledger-auto-backlog-count.sql
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227090000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261223090000')
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')
           and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']) <> 1
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_ledger_auto_sources'), to_regclass('public.app_notes'),
           to_regclass('public.app_meetings'), to_regclass('public.app_suborganizations'), to_regclass('public.app_suborganization_updates'),
           to_regclass('public.app_spaces'), to_regclass('public.app_project_progress_updates'), to_regclass('public.app_business_records'),
           to_regclass('public.app_feed_items'), to_regclass('public.app_documents'), to_regclass('public.app_profiles'))) <> 11 then
    raise exception 'LEDGER_AUTO_UNSEEN_FIRST_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function public.app_auto_ledger_unseen(p_workspace_id uuid, p_since timestamptz, p_call_since timestamptz, p_weekly_since timestamptz, p_weekly_categories text[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if p_workspace_id is null or not private.app_is_workspace_owner(p_workspace_id) then
    raise exception using errcode = '42501', message = 'LEDGER_AUTO_NOT_OWNER';
  end if;
  if p_since is null or p_call_since is null or p_weekly_since is null or p_weekly_categories is null then
    raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_INPUT';
  end if;

  -- grp = 상한(cap)을 함께 쓰는 묶음. 노트 셋(업데이트·노트·하루 기록)은 한 묶음이다.
  with orgs as (
    select x.id from public.app_suborganizations x where x.workspace_id = p_workspace_id order by x.id limit 500
  ), projects as (
    select x.id from public.app_spaces x where x.workspace_id = p_workspace_id and x.owner_id = (select auth.uid()) order by x.id limit 500
  ), cand as (
    select 'notes'::text as grp, 200 as cap, case n.kind when 'diary' then 'work' else n.kind end as kind, n.id, n.updated_at as stamp
      from public.app_notes n
     where n.workspace_id = p_workspace_id and n.kind in ('basket', 'note', 'diary') and n.archived_at is null and n.ai_export_allowed is true
       and n.updated_at >= p_since
       and pg_catalog.octet_length(coalesce(n.title, '')) + pg_catalog.octet_length(coalesce(n.raw_text, '')) > 0
    union all
    select 'meeting', 50, 'meeting', m.id, m.updated_at
      from public.app_meetings m
     where m.workspace_id = p_workspace_id and m.updated_at >= p_since and pg_catalog.octet_length(coalesce(m.transcript_text, '')) > 0
    union all
    select 'org_update', 200, 'org_update', u.id, u.occurred_at
      from orgs o join public.app_suborganization_updates u on u.organization_id = o.id
     where u.occurred_at >= p_since and u.deleted_at is null and (u.source_kind is null or u.source_kind not in ('status_row', 'weekly_line'))
    union all
    select 'project_update', 200, 'project_update', u.id, u.created_at
      from projects p join public.app_project_progress_updates u on u.project_id = p.id
     where u.created_at >= p_since and u.deleted_at is null
    union all
    select 'biz_record', 200, 'biz_record', b.id, b.updated_at
      from projects p join public.app_business_records b on b.space_id = p.id
     where b.workspace_id = p_workspace_id and b.updated_at >= p_since and b.deleted_at is null and b.source_kind <> 'progress'
    union all
    select 'call', 200, 'call', c.id, greatest(c.created_at, c.moved_at)
      from public.app_feed_items c
     where c.workspace_id = p_workspace_id and c.source = 'call' and c.hidden_at is null and (c.created_at >= p_call_since or c.moved_at >= p_call_since)
    union all
    select 'weekly_personal', 20, 'weekly_personal', d.id, d.extracted_at
      from public.app_documents d
     where d.workspace_id = p_workspace_id and d.extraction_status = 'ready' and d.extracted_at >= p_weekly_since
       and (d.category = any (p_weekly_categories)
         or d.category = (select f.view_prefs #>> '{category_roles,weekly_personal}' from public.app_profiles f where f.user_id = (select auth.uid())))
  ), fresh as (
    -- 안 본 것(처리 표에 없거나 본 뒤 고쳐진 것)만 먼저 남기고, 묶음마다 오래된 것부터 번호를 매긴다.
    select c.kind, c.id, c.stamp, c.cap, pg_catalog.row_number() over (partition by c.grp order by c.stamp, c.id) as nth
      from cand c
      left join public.app_ledger_auto_sources s on s.workspace_id = p_workspace_id and s.source_kind = c.kind and s.source_id = c.id
     where s.source_id is null or c.stamp > s.seen_updated_at
  ), unseen as (
    select f.kind, pg_catalog.jsonb_agg(f.id order by f.stamp, f.id) as ids from fresh f where f.nth <= f.cap group by f.kind
  )
  select pg_catalog.jsonb_build_object(
      'unseen', coalesce((select pg_catalog.jsonb_object_agg(u.kind, u.ids) from unseen u), '{}'::jsonb),
      'partial', exists (select 1 from fresh f where f.nth > f.cap))
    into v_out;
  return v_out;
end
$$;

revoke all on function public.app_auto_ledger_unseen(uuid, timestamptz, timestamptz, timestamptz, text[]) from public, anon, service_role;
grant execute on function public.app_auto_ledger_unseen(uuid, timestamptz, timestamptz, timestamptz, text[]) to authenticated;

-- 사후 확인: 여전히 INVOKER·search_path 빈칸·authenticated만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')
           and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')
           and coalesce(proacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 1 then
    raise exception 'LEDGER_AUTO_UNSEEN_FIRST_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227090000', 'ledger_auto_unseen_first', array['Ledger auto record misses (request 4991): public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[]) replaced in place. Same filters and answer shape; it now keeps unseen rows first (absent from app_ledger_auto_sources or changed since) and returns the oldest 200/50/20 per group instead of looking only inside the newest 200 notes or the oldest 20 personal weekly copies. Still STABLE, SECURITY INVOKER, empty search_path, owner check, execute for authenticated only. No table, column, index, grant, policy, RLS, trigger or row change.']);
commit;
