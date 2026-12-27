-- SELECT only. Run before dry-run/apply. 개수와 해시만 읽고 줄 값은 읽지 않는다.
-- 예/아니오는 모두 예여야 하고, 개수·해시는 사후 확인과 같아야 한다(기존 줄·칸·정책·권한을 바꾸지 않음).
-- expect: new migration absent = 예
-- expect: prerequisite recorded = 예
-- expect: new columns absent = 예
-- expect: place check without wardrobe = 예
-- expect: RLS enabled on both = 예
-- expect: anon has nothing = 예
-- expect: day picks rows = 기록
-- expect: day picks policies hash = 기록
-- expect: day picks table grants hash = 기록
-- expect: day picks old columns hash = 기록
-- expect: day picks other constraints hash = 기록
-- expect: day picks indexes hash = 기록
-- expect: day picks triggers hash = 기록
-- expect: feedback rows = 기록
-- expect: feedback policies hash = 기록
-- expect: feedback table grants hash = 기록
-- expect: feedback old columns hash = 기록
-- expect: feedback other constraints hash = 기록
-- expect: feedback indexes hash = 기록
-- expect: feedback triggers hash = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229170000') then '예' else '아니오' end as value
union all select 'prerequisite recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261201170000' and name='read_recs')=1 then '예' else '아니오' end as value
union all select 'new columns absent' as item,case when to_regclass('public.app_home_day_picks') is not null and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_home_day_picks') and attname in ('style','style_at','style_run_at') and not attisdropped) then '예' else '아니오' end as value
union all select 'place check without wardrobe' as item,case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_ai_feedback') and conname='app_ai_feedback_place_check' and pg_get_constraintdef(oid) ~ 'note_related' and pg_get_constraintdef(oid) !~ 'wardrobe') then '예' else '아니오' end as value
union all select 'RLS enabled on both' as item,case when (select count(*) from pg_class where oid in (to_regclass('public.app_home_day_picks'),to_regclass('public.app_ai_feedback')) and relrowsecurity)=2 then '예' else '아니오' end as value
union all select 'anon has nothing' as item,case when not has_any_column_privilege('anon','public.app_home_day_picks','select,insert,update') and not has_any_column_privilege('anon','public.app_ai_feedback','select,insert,update') then '예' else '아니오' end as value
union all select 'day picks rows',count(*)::text from public.app_home_day_picks
union all select 'day picks policies hash',md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_home_day_picks')
union all select 'day picks table grants hash',md5(coalesce((select relrowsecurity::text||':'||relforcerowsecurity::text||':'||coalesce(relacl::text,'') from pg_class where oid=to_regclass('public.app_home_day_picks')),''))
union all select 'day picks old columns hash',md5(coalesce(string_agg(attname||':'||format_type(atttypid,atttypmod)||':'||attnotnull::text||':'||coalesce(attacl::text,''),',' order by attname),'')) from pg_attribute where attrelid=to_regclass('public.app_home_day_picks') and attnum>0 and not attisdropped and attname not in ('style','style_at','style_run_at')
union all select 'day picks other constraints hash',md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),',' order by conname),'')) from pg_constraint where conrelid=to_regclass('public.app_home_day_picks') and conname<>'app_home_day_picks_style_check'
union all select 'day picks indexes hash',md5(coalesce(string_agg(indexname||':'||indexdef,',' order by indexname),'')) from pg_indexes where schemaname='public' and tablename='app_home_day_picks'
union all select 'day picks triggers hash',md5(coalesce(string_agg(tgname||':'||tgenabled::text,',' order by tgname),'')) from pg_trigger where tgrelid=to_regclass('public.app_home_day_picks') and not tgisinternal
union all select 'feedback rows',count(*)::text from public.app_ai_feedback
union all select 'feedback policies hash',md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_ai_feedback')
union all select 'feedback table grants hash',md5(coalesce((select relrowsecurity::text||':'||relforcerowsecurity::text||':'||coalesce(relacl::text,'') from pg_class where oid=to_regclass('public.app_ai_feedback')),''))
union all select 'feedback old columns hash',md5(coalesce(string_agg(attname||':'||format_type(atttypid,atttypmod)||':'||attnotnull::text||':'||coalesce(attacl::text,''),',' order by attname),'')) from pg_attribute where attrelid=to_regclass('public.app_ai_feedback') and attnum>0 and not attisdropped and attname not in ('style','style_at','style_run_at')
union all select 'feedback other constraints hash',md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),',' order by conname),'')) from pg_constraint where conrelid=to_regclass('public.app_ai_feedback') and conname<>'app_ai_feedback_place_check'
union all select 'feedback indexes hash',md5(coalesce(string_agg(indexname||':'||indexdef,',' order by indexname),'')) from pg_indexes where schemaname='public' and tablename='app_ai_feedback'
union all select 'feedback triggers hash',md5(coalesce(string_agg(tgname||':'||tgenabled::text,',' order by tgname),'')) from pg_trigger where tgrelid=to_regclass('public.app_ai_feedback') and not tgisinternal;
