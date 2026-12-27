begin;
-- 이용자 기능 줄이기 PR 1(이슈 #5071, 2026-12-24 사용자 결정 "이용자 AI 모두 끄기", 설계 docs/design/slim-users.md 1·2-1·5절):
-- 적용하는 순간, 허용 줄이 없는 작업공간의 AI 월 한도가 0원이 되어 지금 배포된 서버 함수가 AI를 부르지 않고 거절한다(배포 필요 없음). 운영자 작업공간은 그대로다.
--  1) 허용 표 키 검사에 키 둘을 더한다(옛 키 22개 그대로): 'ai_on'(AI 켬, 월 한도는 적용 — 되돌리기·예외용, 줄은 넣지 않음), 'full_app'(줄이지 않은 전체 기능).
--  2) 'full_app' 줄은 통화(calls)가 허용된 작업공간 한 곳에만 넣는다(고정 id·이름 없음). 'ai_no_cap' 줄은 손대지 않는다.
--  3) private.app_ai_month_usage 본문: 허용('ai_no_cap' 또는 'ai_on')이 아니면 cap_krw 0, 새 칸 ai_off true. 작업공간별 한도 표에 줄이 있어도 0이 먼저다.
--     허용이면 전과 같은 값 + ai_off false. 이름·인자·돌려주는 모양·실행권(아무 API 역할도 직접 못 부름)은 그대로.
--  4) 새 함수 public.app_workspace_is_full(p_workspace): 'full_app' 줄이 있으면 참. service_role만(다음 단계의 서버 함수가 물음), 읽기만.
-- 안전판: 통화 작업공간이 정확히 1곳이고 거기에 ai_no_cap(전체에서 1줄)이 있을 때만 시작하고, 끝에서 ai_no_cap·full_app이 그 한 곳에만 있는지 다시 본다. 아니면 전체 취소.
-- 안 하는 것: 기존 허용 줄·한도 표·사용 기록·이용자 자료 변경, 정책 변경, anon·authenticated·PUBLIC 권한 추가, rtw_* 객체.
-- 짝: docs/20261225020000_slim_users_ai_off.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_operator_features in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261225020000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261113160000' and name = 'ai_user_cap') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261221110000' and name = 'life_weekly_features') <> 1
     or to_regclass('public.app_operator_features') is null
     or to_regclass('public.app_workspace_ai_caps') is null
     or to_regprocedure('public.app_my_ai_month(uuid)') is null
     or to_regprocedure('public.app_workspace_ai_month(uuid)') is null
     or to_regprocedure('public.app_workspace_is_full(uuid)') is not null
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_ai_month_usage(uuid)')
         and prosecdef and prosrc ~ 'ai_no_cap' and prosrc !~ 'ai_off') <> 1
     or (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''weekly_report'''
         and pg_get_constraintdef(oid) !~ '''(ai_on|full_app)'''
         and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 44) <> 1 then
    raise exception 'SLIM_USERS_PREREQUISITE_CHANGED; stop';
  end if;
  if (select count(*) from public.app_operator_features where feature = 'calls') <> 1
     or (select count(*) from public.app_operator_features where feature = 'ai_no_cap') <> 1
     or (select count(*) from public.app_operator_features a join public.app_operator_features c
           on c.workspace_id = a.workspace_id and c.feature = 'calls' where a.feature = 'ai_no_cap') <> 1 then
    raise exception 'SLIM_USERS_OPERATOR_NOT_SINGLE; stop';
  end if;
end
$$;

-- 1) 키 목록 넓히기(옛 키 22개 그대로, 권한·정책 아님)
alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report', 'ai_on', 'full_app'));

-- 2) 운영자 작업공간(통화 허용 작업공간 하나)에만 전체 기능
insert into public.app_operator_features (workspace_id, feature)
  select f.workspace_id, 'full_app' from public.app_operator_features f where f.feature = 'calls';

-- 3) 이번 달 AI 합계·한도: 허용이 아니면 한도 0원 + ai_off
create or replace function private.app_ai_month_usage(p_workspace uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select pg_catalog.date_trunc('month', pg_catalog.timezone('Asia/Seoul', pg_catalog.now()))::date as m0
  ), r as (
    select b.m0, (b.m0 + interval '1 month')::date as m1 from b
  ), a as (
    select exists (select 1 from public.app_operator_features f
                    where f.workspace_id = p_workspace and f.feature in ('ai_no_cap', 'ai_on')) as ai_allowed
  )
  select pg_catalog.jsonb_build_object(
    'month', pg_catalog.to_char(r.m0, 'YYYY-MM'),
    'exempt', exists (select 1 from public.app_operator_features f
                       where f.workspace_id = p_workspace and f.feature = 'ai_no_cap'),
    'ai_off', not a.ai_allowed,
    'cap_krw', case when a.ai_allowed
      then coalesce((select c.monthly_cap_krw from public.app_workspace_ai_caps c where c.workspace_id = p_workspace), 3000)
      else 0 end,
    'openai_input_tokens',
      coalesce((select pg_catalog.sum(u.input_tokens) from public.app_ai_daily_usage u
                 where u.workspace_id = p_workspace and u.day >= r.m0 and u.day < r.m1), 0)
      + coalesce((select pg_catalog.sum(n.ai_input_tokens) from public.app_news_days n
                 where n.workspace_id = p_workspace and n.day >= r.m0 and n.day < r.m1), 0),
    'openai_output_tokens',
      coalesce((select pg_catalog.sum(u.output_tokens) from public.app_ai_daily_usage u
                 where u.workspace_id = p_workspace and u.day >= r.m0 and u.day < r.m1), 0)
      + coalesce((select pg_catalog.sum(n.ai_output_tokens) from public.app_news_days n
                 where n.workspace_id = p_workspace and n.day >= r.m0 and n.day < r.m1), 0),
    'gemini', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('model', g.model, 'input_tokens', g.i, 'audio_tokens', g.a, 'output_tokens', g.o) order by g.model)
        from (select e.model, pg_catalog.sum(e.input_tokens) as i, pg_catalog.sum(e.audio_tokens) as a, pg_catalog.sum(e.output_tokens) as o
                from public.app_ai_external_usage e
               where e.workspace_id = p_workspace and e.day >= r.m0 and e.day < r.m1
               group by e.model) g), '[]'::jsonb))
  from r cross join a
$$;
revoke all on function private.app_ai_month_usage(uuid) from public, anon, authenticated, service_role;

-- 4) 전체 기능 작업공간인가(서버 함수 전용, 읽기만)
create function public.app_workspace_is_full(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_workspace is not null
     and exists (select 1 from public.app_operator_features f
                  where f.workspace_id = p_workspace and f.feature = 'full_app')
$$;
revoke all on function public.app_workspace_is_full(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_workspace_is_full(uuid) to service_role;

-- 사후 확인: 통화 작업공간 1곳에 ai_no_cap·full_app이 하나씩만, ai_on 0줄, 키 24개, 표 권한·정책 그대로, 함수 권한 좁은 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from public.app_operator_features where feature = 'calls') <> 1
     or (select count(*) from public.app_operator_features where feature = 'ai_no_cap') <> 1
     or (select count(*) from public.app_operator_features where feature = 'full_app') <> 1
     or (select count(*) from public.app_operator_features where feature = 'ai_on') <> 0
     or (select count(*) from public.app_operator_features a join public.app_operator_features c
           on c.workspace_id = a.workspace_id and c.feature = 'calls' where a.feature in ('ai_no_cap', 'full_app')) <> 2 then
    raise exception 'SLIM_USERS_OPERATOR_ROWS_WRONG; stop';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.app_operator_features'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_operator_features'::regclass)
     or exists (select 1 from pg_class where oid = 'public.app_operator_features'::regclass and relacl::text ~ '(^|[{,])(anon)?=')
     or has_table_privilege('authenticated', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('anon', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 48) <> 1
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_ai_month_usage(uuid)'), to_regprocedure('public.app_workspace_is_full(uuid)'))
         and prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and proacl::text !~ '(^|[{,])(anon)?=') <> 2
     or has_function_privilege('service_role', 'private.app_ai_month_usage(uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.app_ai_month_usage(uuid)', 'execute')
     or has_function_privilege('anon', 'private.app_ai_month_usage(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.app_workspace_is_full(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.app_workspace_is_full(uuid)', 'execute')
     or has_function_privilege('anon', 'public.app_workspace_is_full(uuid)', 'execute') then
    raise exception 'SLIM_USERS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261225020000', 'slim_users_ai_off', array['Slim users step 1: feature check adds ai_on and full_app (old 22 keys kept); one full_app row on the single calls workspace; private.app_ai_month_usage returns cap_krw 0 and ai_off true unless the workspace has ai_no_cap or ai_on; new service_role-only read function public.app_workspace_is_full; no policy change, no anon/authenticated/PUBLIC grants, no user data change']);
commit;
