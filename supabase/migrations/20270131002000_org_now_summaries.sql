begin;
-- Drive 읽기용 사본의 조직 '현재 요약'에 '지금' 문단이 들어가게 하는 읽기 전용 함수 하나(ORGNOW ⑤ 고침, 설계 docs/design/org-now-summary.md 2-6절).
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 왜: 예약으로 도는 Edge drive-summary는 로그인한 주인이 없어 서버 키로 app_org_key_people_briefs를 읽는데, 이 표는 service_role 권한이 없다(20261029014700).
--   그래서 늘 거절되고 옛 요약만 나갔다. 표 권한을 넓히지 않고, 필요한 세 칸만 돌려주는 좁은 길을 둔다.
-- 무엇: public.app_org_now_summaries(p_workspace uuid) → (organization_id, now_text, now_at)
--   그 작업공간에서 '지금' 문단이 있는 줄만. 조직 이름은 읽지 않는다(휴지통 조직은 Edge가 조직 목록에서 이미 빼므로 문단이 실리지 않음). SECURITY DEFINER·빈 search_path·STABLE(쓰기 없음), service_role만 실행.
--   주요 인물 '요즘'(brief·detail·people_ids)·근거·사용자가 직접 쓴 글(now_edited)은 돌려주지 않는다. 같은 모양: public.app_bargaining_hints_ready(uuid).
-- 안 하는 것: 표·칸·행·정책·RLS·표 권한 변경, 기존 함수 변경, rtw_*.
-- 짝: docs/20270131002000_org_now_summaries.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270131002000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261215230000' and name = 'org_now_columns') <> 1
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_org_key_people_briefs') and not attisdropped
           and attname in ('organization_id', 'workspace_id', 'now_text', 'now_at')) <> 4
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_org_key_people_briefs'))
     or has_table_privilege('service_role', 'public.app_org_key_people_briefs', 'select')
     or to_regprocedure('public.app_org_now_summaries(uuid)') is not null then
    raise exception 'ORG_NOW_SUMMARIES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_org_now_summaries(p_workspace uuid)
returns table (organization_id uuid, now_text text, now_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.organization_id, b.now_text, b.now_at
    from public.app_org_key_people_briefs b
   where b.workspace_id = p_workspace and b.now_text is not null
$$;
revoke all on function public.app_org_now_summaries(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_org_now_summaries(uuid) to service_role;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270131002000', 'org_now_summaries', array['ORGNOW 5 fix: new read-only SECURITY DEFINER function public.app_org_now_summaries(uuid) returns organization_id, now_text and now_at for one workspace, empty search_path, service_role execute only; no table grant, policy, column or row changed']);
commit;
