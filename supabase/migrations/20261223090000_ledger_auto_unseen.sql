begin;
-- 원장 자동 기록(ai-assist ledger_auto)이 '아직 안 본 글'을 고를 때 본문을 내려받지 않게 한다(요청 #4954, 나가는 데이터 줄이기).
-- 지금: 부를 때마다 켠 날 뒤 글(노트 200줄·회의 50줄·조직 기록·사업 기록·통화·주간보고 개인본)을 본문까지 모두 받은 뒤에야 처리 표와 견줘 거의 다 버린다.
--
-- 무엇: 읽기 함수 하나 public.app_auto_ledger_unseen(작업공간, 켠 때, 통화 켠 때, 개인본 켠 때, 알려진 개인본 분류 이름들).
--   처리 표(app_ledger_auto_sources)에 없거나 본 뒤 고쳐진 글의 종류와 id만 돌려준다. 제목·본문은 돌려주지 않는다.
--   보는 범위(종류마다 가장 최근 200·50·20줄, 조직·사업은 50곳 묶음마다 200줄)와 거르는 조건은 지금 서버 함수가 읽던 것과 같다.
--   그 범위 '안'에서 안 본 것을 고른다(범위 밖 옛 글을 새로 기록하지 않는다). 글이 빈 노트·회의는 AI 재료가 아니므로 뺀다.
--   partial = 어느 묶음이든 범위 상한에 닿음.
-- 권한: SECURITY INVOKER·search_path 빈칸·주인 확인·authenticated만 실행(PUBLIC·anon·service_role 회수). 읽기는 부른 사람의 RLS 그대로다
--   (휴지통에 든 글·남의 작업공간·통화 기능이 꺼진 작업공간의 통화는 정책이 가린다).
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·기존 함수·행 변경, rtw_* 객체.
-- 짝: docs/20261223090000_ledger_auto_unseen.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223090000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261110213000')
     or to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])') is not null
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_ledger_auto_sources'), to_regclass('public.app_notes'),
           to_regclass('public.app_meetings'), to_regclass('public.app_suborganizations'), to_regclass('public.app_suborganization_updates'),
           to_regclass('public.app_spaces'), to_regclass('public.app_project_progress_updates'), to_regclass('public.app_business_records'),
           to_regclass('public.app_feed_items'), to_regclass('public.app_documents'), to_regclass('public.app_profiles'))) <> 11 then
    raise exception 'LEDGER_AUTO_UNSEEN_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_auto_ledger_unseen(p_workspace_id uuid, p_since timestamptz, p_call_since timestamptz, p_weekly_since timestamptz, p_weekly_categories text[])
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

  with notes as (
    select case n.kind when 'diary' then 'work' else n.kind end as kind, n.id, n.updated_at as stamp,
           pg_catalog.octet_length(coalesce(n.title, '')) + pg_catalog.octet_length(coalesce(n.raw_text, '')) > 0 as filled
      from public.app_notes n
     where n.workspace_id = p_workspace_id and n.kind in ('basket', 'note', 'diary') and n.archived_at is null and n.ai_export_allowed is true
       and n.updated_at >= p_since
     order by n.updated_at desc limit 200
  ), meetings as (
    select 'meeting'::text as kind, m.id, m.updated_at as stamp, pg_catalog.octet_length(coalesce(m.transcript_text, '')) > 0 as filled
      from public.app_meetings m
     where m.workspace_id = p_workspace_id and m.updated_at >= p_since
     order by m.updated_at desc limit 50
  ), orgs as (
    select o.id, (pg_catalog.row_number() over (order by o.id) - 1) / 50 as part
      from (select x.id from public.app_suborganizations x where x.workspace_id = p_workspace_id order by x.id limit 500) o
  ), org_updates as (
    select 'org_update'::text as kind, u.id, u.occurred_at as stamp, true as filled, o.part,
           pg_catalog.row_number() over (partition by o.part order by u.occurred_at desc) as nth
      from orgs o join public.app_suborganization_updates u on u.organization_id = o.id
     where u.occurred_at >= p_since and u.deleted_at is null and (u.source_kind is null or u.source_kind not in ('status_row', 'weekly_line'))
  ), projects as (
    select p.id, (pg_catalog.row_number() over (order by p.id) - 1) / 50 as part
      from (select x.id from public.app_spaces x where x.workspace_id = p_workspace_id and x.owner_id = (select auth.uid()) order by x.id limit 500) p
  ), project_updates as (
    select 'project_update'::text as kind, u.id, u.created_at as stamp, true as filled, p.part,
           pg_catalog.row_number() over (partition by p.part order by u.created_at desc) as nth
      from projects p join public.app_project_progress_updates u on u.project_id = p.id
     where u.created_at >= p_since and u.deleted_at is null
  ), biz as (
    select 'biz_record'::text as kind, b.id, b.updated_at as stamp, true as filled, p.part,
           pg_catalog.row_number() over (partition by p.part order by b.updated_at desc) as nth
      from projects p join public.app_business_records b on b.space_id = p.id
     where b.workspace_id = p_workspace_id and b.updated_at >= p_since and b.deleted_at is null and b.source_kind <> 'progress'
  ), calls as (
    select 'call'::text as kind, c.id, greatest(c.created_at, c.moved_at) as stamp, true as filled
      from public.app_feed_items c
     where c.workspace_id = p_workspace_id and c.source = 'call' and c.hidden_at is null and (c.created_at >= p_call_since or c.moved_at >= p_call_since)
     order by c.created_at desc limit 200
  ), weekly as (
    select 'weekly_personal'::text as kind, d.id, d.extracted_at as stamp, true as filled
      from public.app_documents d
     where d.workspace_id = p_workspace_id and d.extraction_status = 'ready' and d.extracted_at >= p_weekly_since
       and (d.category = any (p_weekly_categories)
         or d.category = (select f.view_prefs #>> '{category_roles,weekly_personal}' from public.app_profiles f where f.user_id = (select auth.uid())))
     order by d.extracted_at asc limit 20
  ), looked as (
    select kind, id, stamp, filled from notes
    union all select kind, id, stamp, filled from meetings
    union all select kind, id, stamp, filled from org_updates where nth <= 200
    union all select kind, id, stamp, filled from project_updates where nth <= 200
    union all select kind, id, stamp, filled from biz where nth <= 200
    union all select kind, id, stamp, filled from calls
    union all select kind, id, stamp, filled from weekly
  ), unseen as (
    select l.kind, pg_catalog.jsonb_agg(l.id order by l.stamp, l.id) as ids
      from looked l
      left join public.app_ledger_auto_sources s on s.workspace_id = p_workspace_id and s.source_kind = l.kind and s.source_id = l.id
     where l.filled and (s.source_id is null or l.stamp > s.seen_updated_at)
     group by l.kind
  )
  select pg_catalog.jsonb_build_object(
      'unseen', coalesce((select pg_catalog.jsonb_object_agg(u.kind, u.ids) from unseen u), '{}'::jsonb),
      'partial', (select count(*) from notes) >= 200 or (select count(*) from meetings) >= 50 or (select count(*) from calls) >= 200
        or (select count(*) from weekly) >= 20 or exists (select 1 from org_updates where nth >= 200)
        or exists (select 1 from project_updates where nth >= 200) or exists (select 1 from biz where nth >= 200))
    into v_out;
  return v_out;
end
$$;

revoke all on function public.app_auto_ledger_unseen(uuid, timestamptz, timestamptz, timestamptz, text[]) from public, anon, service_role;
grant execute on function public.app_auto_ledger_unseen(uuid, timestamptz, timestamptz, timestamptz, text[]) to authenticated;

-- 사후 확인: INVOKER·search_path 빈칸·authenticated만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])')
           and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')
           and coalesce(proacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 1 then
    raise exception 'LEDGER_AUTO_UNSEEN_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223090000', 'ledger_auto_unseen', array['Ledger auto record egress (request 4954): public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[]) returns only kinds and ids of source rows not yet in app_ledger_auto_sources or changed since, inside the same read windows the Edge function used, plus a partial flag. STABLE, SECURITY INVOKER, empty search_path, owner check, execute for authenticated only (no PUBLIC/anon/service_role). No table, column, index, grant, policy, RLS, trigger or row change.']);
commit;
