begin;
-- 20261227090000_ledger_auto_unseen_first의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 읽기 함수 하나를 앞 판(20261223090000) 본문으로 되돌리고 기록 1행을 지운다.
-- 서버(ai-assist)는 두 판의 답 모양이 같아 되돌리지 않아도 돈다. 되돌리면 다시 '정해 둔 범위 안에서만' 고른다(범위 밖으로 밀린 안 본 글은 기록되지 않음).
-- 표·칸·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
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

delete from supabase_migrations.schema_migrations where version = '20261227090000' and name = 'ledger_auto_unseen_first';
commit;
