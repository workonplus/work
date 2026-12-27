-- SELECT only. Works after apply (record + check with day_plan) and after rollback/dry-run (no record + forget_seen check without it).
-- The hash/count items must equal the precheck values of the same name (no grant, policy or index change; no row added or removed). Triggers other than the gate are hashed ('other triggers hash'); the gate itself is checked by 'day plan gate and history agree'.
-- expect: view prefs check and history agree = 예
-- expect: day plan gate and history agree = 예
-- expect: RLS still enabled = 예
-- expect: two owner policies = 예
-- expect: no anon or public table privilege = 예
with history as (
  select count(*) as n,count(*) filter(where name='profile_view_prefs_day_plan') as named from supabase_migrations.schema_migrations where version='20261226140000'
), checks as (
  select count(*) filter(where c.convalidated) as valid,count(*) as n,
    count(*) filter(where pg_get_constraintdef(c.oid) ~ 'day_plan') as with_new,
    count(*) filter(where pg_get_constraintdef(c.oid) !~ 'day_plan') as with_old,
    count(*) filter(where pg_get_constraintdef(c.oid) ~ '<= 16000\D' and pg_get_constraintdef(c.oid) ~ 'forget_seen' and pg_get_constraintdef(c.oid) ~ 'upcoming_done' and pg_get_constraintdef(c.oid) ~ 'ed_grips_off' and pg_get_constraintdef(c.oid) ~ 'voice_dest' and pg_get_constraintdef(c.oid) ~ 'resurface' and pg_get_constraintdef(c.oid) ~ 'forget_shut' and pg_get_constraintdef(c.oid) ~ 'split_shut' and pg_get_constraintdef(c.oid) ~ '"plants"' and pg_get_constraintdef(c.oid) ~ '"wardrobe"' and pg_get_constraintdef(c.oid) ~ '> 19\D' and pg_get_constraintdef(c.oid) ~ '"brief"' and pg_get_constraintdef(c.oid) ~ '"reading"' and pg_get_constraintdef(c.oid) ~ 'home_cards') as with_rest
  from pg_constraint c where c.conrelid=to_regclass('public.app_profiles') and c.conname='app_profiles_view_prefs_check'
)
select 'view prefs check and history agree' as item,case when checks.n=1 and checks.valid=1 and checks.with_rest=1 and (
  (history.n=0 and checks.with_new=0 and checks.with_old=1) or (history.n=1 and history.named=1 and checks.with_new=1 and checks.with_old=0)) then '예' else '아니오' end as value
  from history,checks
union all select 'day plan gate and history agree',case when (select count(*) from supabase_migrations.schema_migrations where version='20261226140000')
  = (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_profiles') and tgname='app_profiles_day_plan_gate' and tgenabled='O' and not tgisinternal and tgfoid=to_regprocedure('private.app_profile_day_plan_gate()'))
  and (select count(*) from supabase_migrations.schema_migrations where version='20261226140000')
  = (select count(*) from pg_proc where oid=to_regprocedure('private.app_profile_day_plan_gate()') and prosecdef and proconfig=array['search_path=""'] and coalesce(proacl::text,'') !~ '(^|[{,])(anon|authenticated|service_role)?=')
  and (select count(*) from supabase_migrations.schema_migrations where version='20261226140000')
  = (select count(*) from pg_proc where oid=to_regprocedure('private.app_day_plan_allowed(uuid)') and prosecdef and proconfig=array['search_path=""'] and coalesce(proacl::text,'') !~ '(^|[{,])(anon|authenticated|service_role)?=')
  and (select count(*) from supabase_migrations.schema_migrations where version='20261226140000')
  = (select count(*) from pg_proc where oid=to_regprocedure('public.app_day_plan_on()') and prosecdef and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and coalesce(proacl::text,'') !~ '(^|[{,])(anon|service_role)?=') then '예' else '아니오' end
union all select 'RLS still enabled',case when exists(select 1 from pg_class where oid=to_regclass('public.app_profiles') and relrowsecurity) then '예' else '아니오' end
union all select 'two owner policies',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_profiles'))=2 then '예' else '아니오' end
union all select 'no anon or public table privilege',case when not has_table_privilege('anon','public.app_profiles','select,insert,update,delete')
  and not exists(select 1 from pg_class where oid=to_regclass('public.app_profiles') and relacl::text ~ '(^|[{,])(anon)?=') then '예' else '아니오' end
union all select 'profiles rows',count(*)::text from public.app_profiles
union all select 'other constraints hash',md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),',' order by conname),'')) from pg_constraint where conrelid=to_regclass('public.app_profiles') and conname<>'app_profiles_view_prefs_check'
union all select 'indexes hash',md5(coalesce(string_agg(indexname||':'||indexdef,',' order by indexname),'')) from pg_indexes where schemaname='public' and tablename='app_profiles'
union all select 'owner RLS grants hash',md5(coalesce(string_agg(relowner::text||':'||relrowsecurity::text||':'||relforcerowsecurity::text||':'||coalesce(relacl::text,''),''),''))
  from pg_class where oid=to_regclass('public.app_profiles')
union all select 'column grants hash',md5(coalesce(string_agg(attname||':'||coalesce(attacl::text,''),',' order by attname),'')) from pg_attribute where attrelid=to_regclass('public.app_profiles') and attnum>0 and not attisdropped
union all select 'policies hash',md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),''))
  from pg_policy where polrelid=to_regclass('public.app_profiles')
union all select 'other triggers hash',md5(coalesce(string_agg(tgname||':'||tgenabled::text||':'||pg_get_triggerdef(oid),',' order by tgname),'')) from pg_trigger where tgrelid=to_regclass('public.app_profiles') and not tgisinternal and tgname<>'app_profiles_day_plan_gate';
