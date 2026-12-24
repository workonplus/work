-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). Aggregates only; no row values. pg_catalog·migration 기록·개수만 읽는다(작업공간 id·이름 없음).
-- 적용 전 기대: 예 6개, ai_no_cap·calls가 같은 1곳, ai_on·full_app 0줄. 나머지 개수는 기록만(줄어들 작업공간 수를 보고 판단하는 재료).
-- expect: calls rows = 1
-- expect: ai_no_cap rows = 1
-- expect: ai_no_cap rows on calls workspace = 1
-- expect: ai_on rows = 0
-- expect: full_app rows = 0
-- expect: workspaces = 기록
-- expect: workspaces that lose AI = 기록
-- expect: non-operator workspaces with any feature row = 기록
-- expect: per-workspace cap rows = 기록
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261225020000') then '예' else '아니오' end as value
union all select 'prerequisites recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261113160000' and name='ai_user_cap')
  and exists(select 1 from supabase_migrations.schema_migrations where version='20261221110000' and name='life_weekly_features') then '예' else '아니오' end
union all select 'feature check has 22 keys without ai_on/full_app',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_operator_features')
  and conname='app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''weekly_report''' and pg_get_constraintdef(oid) !~ '''(ai_on|full_app)'''
  and length(regexp_replace(pg_get_constraintdef(oid),'[^'']','','g'))=44)=1 then '예' else '아니오' end
union all select 'month function is the old one',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_ai_month_usage(uuid)')
  and prosecdef and prosrc ~ 'ai_no_cap' and prosrc !~ 'ai_off')=1 then '예' else '아니오' end
union all select 'month readers present',case when to_regprocedure('public.app_my_ai_month(uuid)') is not null
  and to_regprocedure('public.app_workspace_ai_month(uuid)') is not null then '예' else '아니오' end
union all select 'full check function absent',case when to_regprocedure('public.app_workspace_is_full(uuid)') is null then '예' else '아니오' end
union all select 'calls rows',(select count(*) from public.app_operator_features where feature='calls')::text
union all select 'ai_no_cap rows',(select count(*) from public.app_operator_features where feature='ai_no_cap')::text
union all select 'ai_no_cap rows on calls workspace',(select count(*) from public.app_operator_features a join public.app_operator_features c
  on c.workspace_id=a.workspace_id and c.feature='calls' where a.feature='ai_no_cap')::text
union all select 'ai_on rows',(select count(*) from public.app_operator_features where feature::text='ai_on')::text
union all select 'full_app rows',(select count(*) from public.app_operator_features where feature::text='full_app')::text
union all select 'workspaces',(select count(*) from public.app_workspaces)::text
union all select 'workspaces that lose AI',(select count(*) from public.app_workspaces w
  where not exists(select 1 from public.app_operator_features f where f.workspace_id=w.id and f.feature::text in ('ai_no_cap','ai_on')))::text
union all select 'non-operator workspaces with any feature row',(select count(distinct f.workspace_id) from public.app_operator_features f
  where not exists(select 1 from public.app_operator_features c where c.workspace_id=f.workspace_id and c.feature='calls'))::text
union all select 'per-workspace cap rows',(select count(*) from public.app_workspace_ai_caps)::text
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
