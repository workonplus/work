-- SELECT only. pg_catalog·migration 기록·개수만 읽는다(작업공간 id 값은 보이지 않음). 적용 뒤 모두 예, 되돌린 뒤·dry-run 뒤에도 모두 예.
-- 적용 뒤: 기록 1행 + 키 24개 + 통화 작업공간에 ai_no_cap·full_app 하나씩 + 새 함수 본문. 되돌린 뒤·dry-run 뒤: 기록 없음 + 키 22개 + full_app·ai_on 0줄 + 옛 함수 본문.
-- AI가 남는 작업공간은 적용 직후 1이어야 한다(ai_on으로 다시 켜면 는다).
-- expect: workspaces = 기록
-- expect: workspaces with AI allowed = 1
-- expect: workspaces with full_app = 기록
with o as (select to_regclass('public.app_operator_features') as r),
history as (select count(*) filter(where name='slim_users_ai_off') as named,count(*) as n from supabase_migrations.schema_migrations where version='20261225020000'),
chk as (select count(*) filter(where pg_get_constraintdef(oid) ~ '''ai_on''' and pg_get_constraintdef(oid) ~ '''full_app''' and length(regexp_replace(pg_get_constraintdef(oid),'[^'']','','g'))=48) as on24,
  count(*) filter(where pg_get_constraintdef(oid) !~ '''(ai_on|full_app)''' and length(regexp_replace(pg_get_constraintdef(oid),'[^'']','','g'))=44) as on22,count(*) as n
  from pg_constraint where conrelid=(select r from o) and conname='app_operator_features_feature_check'),
op as (select count(*) filter(where p.feature='calls') as calls,count(*) filter(where p.feature='ai_no_cap') as nocap,
  count(*) filter(where p.feature::text='full_app') as full_n,count(*) filter(where p.feature::text='ai_on') as on_n,
  count(*) filter(where p.feature::text in ('ai_no_cap','full_app') and exists(select 1 from public.app_operator_features c where c.workspace_id=p.workspace_id and c.feature='calls')) as same
  from public.app_operator_features p),
fn as (select count(*) filter(where p.oid=to_regprocedure('private.app_ai_month_usage(uuid)')) as usage_n,
  count(*) filter(where p.oid=to_regprocedure('private.app_ai_month_usage(uuid)') and p.prosrc ~ 'ai_off' and p.prosrc ~ '''ai_on''') as usage_new,
  count(*) filter(where p.oid=to_regprocedure('public.app_workspace_is_full(uuid)')) as full_fn,
  count(*) filter(where p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'] and coalesce(p.proacl::text,'=') !~ '(^|[{,])(anon)?=') as safe,count(*) as n
  from pg_proc p where p.oid in (to_regprocedure('private.app_ai_month_usage(uuid)'),to_regprocedure('public.app_workspace_is_full(uuid)')))
select 'keys, rows, functions and history agree' as item,case when chk.n=1 and op.calls=1 and op.nocap=1 and fn.usage_n=1 and fn.safe=fn.n and (
  (history.n=0 and chk.on22=1 and op.full_n=0 and op.on_n=0 and op.same=1 and fn.usage_new=0 and fn.full_fn=0)
  or (history.n=1 and history.named=1 and chk.on24=1 and op.full_n=1 and op.on_n=0 and op.same=2 and fn.usage_new=1 and fn.full_fn=1))
  then '예' else '아니오' end as ok
  from history,chk,op,fn
union all select 'operator table: RLS on, no policies',case when (select relrowsecurity from pg_class where oid=(select r from o))
  and not exists(select 1 from pg_policy where polrelid=(select r from o)) then '예' else '아니오' end
union all select 'operator table: no API role or PUBLIC privileges',case when
  not has_table_privilege('authenticated',(select r from o),'select,insert,update,delete,truncate,references,trigger')
  and not has_table_privilege('anon',(select r from o),'select,insert,update,delete,truncate,references,trigger')
  and not has_table_privilege('service_role',(select r from o),'select,insert,update,delete,truncate,references,trigger')
  and not exists(select 1 from pg_class where oid=(select r from o) and relacl::text ~ '(^|[{,])=') then '예' else '아니오' end
union all select 'month function: closed to API roles',case when
  not has_function_privilege('service_role','private.app_ai_month_usage(uuid)','execute')
  and not has_function_privilege('authenticated','private.app_ai_month_usage(uuid)','execute')
  and not has_function_privilege('anon','private.app_ai_month_usage(uuid)','execute') then '예' else '아니오' end
union all select 'full check function: absent, or service_role only',case when to_regprocedure('public.app_workspace_is_full(uuid)') is null or (
  has_function_privilege('service_role',to_regprocedure('public.app_workspace_is_full(uuid)'),'execute')
  and not has_function_privilege('authenticated',to_regprocedure('public.app_workspace_is_full(uuid)'),'execute')
  and not has_function_privilege('anon',to_regprocedure('public.app_workspace_is_full(uuid)'),'execute')) then '예' else '아니오' end
union all select 'workspaces',(select count(*) from public.app_workspaces)::text
union all select 'workspaces with AI allowed',(select count(distinct workspace_id) from public.app_operator_features where feature::text in ('ai_no_cap','ai_on'))::text
union all select 'workspaces with full_app',(select count(*) from public.app_operator_features where feature::text='full_app')::text;
