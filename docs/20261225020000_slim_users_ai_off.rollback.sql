begin;
-- 20261225020000_slim_users_ai_off의 짝 되돌리기. full_app·ai_on 허용 줄, 키 검사(옛 22개로), 이번 달 AI 함수 본문(옛 것), 새 함수, 이번 기록 1행만 되돌린다.
-- 다른 허용 줄(ai_no_cap 포함)·작업공간별 한도 표·사용 기록·이용자 자료는 그대로.
-- 이용자 AI만 다시 켜려면 이 파일 대신 summary의 한 문장(ai_on 줄 넣기)이 먼저다. 이 파일은 구조까지 없앨 때만 쓴다.
-- app_workspace_is_full을 부르는 서버 함수나 full_app을 보는 화면이 이미 배포돼 있으면 그쪽을 먼저 되돌린다(아니면 닫힌 쪽으로 거절된다).
-- 이 뒤에 키를 더 넣은 migration이 있으면 멈춘다(그 키를 잃지 않게).
-- SQL Editor(폰 경로 C) 전용이다(승인형 DB workflow rollback 모드는 자료 행 delete를 받지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_operator_features in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261225020000' and name = 'slim_users_ai_off') <> 1 then
    raise exception 'SLIM_USERS_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
      and conname = 'app_operator_features_feature_check'
      and pg_get_constraintdef(oid) ~ '''full_app'''
      and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 48) <> 1 then
    raise exception 'SLIM_USERS_ROLLBACK_BLOCKED: feature keys changed later';
  end if;
end
$$;

drop function public.app_workspace_is_full(uuid);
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
  )
  select pg_catalog.jsonb_build_object(
    'month', pg_catalog.to_char(r.m0, 'YYYY-MM'),
    'exempt', exists (select 1 from public.app_operator_features f
                       where f.workspace_id = p_workspace and f.feature = 'ai_no_cap'),
    'cap_krw', coalesce((select c.monthly_cap_krw from public.app_workspace_ai_caps c where c.workspace_id = p_workspace), 3000),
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
  from r
$$;
revoke all on function private.app_ai_month_usage(uuid) from public, anon, authenticated, service_role;

delete from public.app_operator_features where feature::text in ('full_app', 'ai_on');
alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report'));

delete from supabase_migrations.schema_migrations
  where version = '20261225020000' and name = 'slim_users_ai_off';
commit;
