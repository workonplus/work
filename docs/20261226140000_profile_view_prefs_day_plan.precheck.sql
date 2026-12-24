-- SELECT only. Aggregates and hashes; no profile text. Run before dry-run/apply (also the dry-run before/after comparison).
-- 적용 전 기대: 앞 단계(profile_view_prefs_forget_seen) 기록 예 / 이번 기록 없음 예 / 화면 기억 검사가 한도 16000이고 forget_seen이 있고 day_plan이 없음 예 /
--   day_plan 값 저장 0 / RLS 예 / anon 아니오 / 정책 2개 예. 내용은 읽지 않는다(개수·해시만).
-- 이 값이 다르면 적용하지 않고 멈춘다(권한·정책을 넓히지 않는다).
-- read_only 요청은 표 소유자가 아닌 역할로 돈다. pg_constraint·pg_get_constraintdef로 읽는다(information_schema 안 씀).
-- expect: prerequisite recorded = 예
-- expect: new migration absent = 예
-- expect: view prefs check with 16000 limit and without day_plan = 예
-- expect: day plan saved = 0
-- expect: day plan gate absent = 예
-- expect: allow table and member table present = 예
-- expect: RLS enabled = 예
-- expect: anon or public table privilege = 아니오
-- expect: two owner policies = 예
-- expect: profiles rows = 기록
-- expect: view prefs check definition hash = 기록
-- expect: other constraints hash = 기록
-- expect: policies hash = 기록
-- expect: owner RLS grants hash = 기록
-- expect: column grants hash = 기록
-- expect: other triggers hash = 기록
-- expect: indexes hash = 기록
select 'prerequisite recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261221170000' and name='profile_view_prefs_forget_seen')=1 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226140000') then '예' else '아니오' end
union all select 'view prefs check with 16000 limit and without day_plan',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_profiles') and conname='app_profiles_view_prefs_check' and contype='c' and convalidated
  and pg_get_constraintdef(oid) ~ '<= 16000\D' and pg_get_constraintdef(oid) ~ 'upcoming_done' and pg_get_constraintdef(oid) ~ 'split_shut' and pg_get_constraintdef(oid) ~ '"plants"' and pg_get_constraintdef(oid) ~ '"wardrobe"'
  and pg_get_constraintdef(oid) ~ 'forget_seen' and pg_get_constraintdef(oid) !~ 'day_plan')=1 then '예' else '아니오' end
union all select 'day plan saved',count(*)::text from public.app_profiles where view_prefs ? 'day_plan'
union all select 'day plan gate absent',case when to_regprocedure('private.app_profile_day_plan_gate()') is null and to_regprocedure('private.app_day_plan_allowed(uuid)') is null and to_regprocedure('public.app_day_plan_on()') is null and not exists(select 1 from pg_trigger where tgrelid=to_regclass('public.app_profiles') and tgname='app_profiles_day_plan_gate') then '예' else '아니오' end
union all select 'allow table and member table present',case when to_regclass('public.app_operator_features') is not null and to_regclass('public.app_workspace_members') is not null then '예' else '아니오' end
union all select 'RLS enabled',case when exists(select 1 from pg_class where oid=to_regclass('public.app_profiles') and relrowsecurity) then '예' else '아니오' end
union all select 'anon or public table privilege',case when has_table_privilege('anon','public.app_profiles','select,insert,update,delete')
  or exists(select 1 from pg_class where oid=to_regclass('public.app_profiles') and relacl::text ~ '(^|[{,])(anon)?=') then '예' else '아니오' end
union all select 'two owner policies',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_profiles'))=2
  and exists(select 1 from pg_policies where schemaname='public' and tablename='app_profiles' and policyname='task12a_owner_all' and cmd='ALL' and roles=array['authenticated']::name[])
  and exists(select 1 from pg_policies where schemaname='public' and tablename='app_profiles' and policyname='task12a_profile_self_select' and cmd='SELECT' and roles=array['authenticated']::name[]) then '예' else '아니오' end
union all select 'view prefs check definition hash',md5(coalesce(string_agg(pg_get_constraintdef(oid),',' order by conname),'')) from pg_constraint where conrelid=to_regclass('public.app_profiles') and conname='app_profiles_view_prefs_check'
union all select 'profiles rows',count(*)::text from public.app_profiles
union all select 'other constraints hash',md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),',' order by conname),'')) from pg_constraint where conrelid=to_regclass('public.app_profiles') and conname<>'app_profiles_view_prefs_check'
union all select 'indexes hash',md5(coalesce(string_agg(indexname||':'||indexdef,',' order by indexname),'')) from pg_indexes where schemaname='public' and tablename='app_profiles'
union all select 'owner RLS grants hash',md5(coalesce(string_agg(relowner::text||':'||relrowsecurity::text||':'||relforcerowsecurity::text||':'||coalesce(relacl::text,''),''),''))
  from pg_class where oid=to_regclass('public.app_profiles')
union all select 'column grants hash',md5(coalesce(string_agg(attname||':'||coalesce(attacl::text,''),',' order by attname),'')) from pg_attribute where attrelid=to_regclass('public.app_profiles') and attnum>0 and not attisdropped
union all select 'policies hash',md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),''))
  from pg_policy where polrelid=to_regclass('public.app_profiles')
union all select 'other triggers hash',md5(coalesce(string_agg(tgname||':'||tgenabled::text||':'||pg_get_triggerdef(oid),',' order by tgname),'')) from pg_trigger where tgrelid=to_regclass('public.app_profiles') and not tgisinternal and tgname<>'app_profiles_day_plan_gate';
