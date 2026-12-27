-- SELECT only. Save before apply. 두 표의 칸·제약·정책·권한 정의와 migration 기록만 읽는다(줄 값 없음).
select 'column' as kind,c.relname||'.'||a.attname as name,format_type(a.atttypid,a.atttypmod)||':required='||a.attnotnull::text||':default='||coalesce(pg_get_expr(d.adbin,d.adrelid),'none')||':acl='||coalesce(a.attacl::text,'none') as definition
from pg_attribute a join pg_class c on c.oid=a.attrelid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
where a.attrelid in (to_regclass('public.app_home_day_picks'),to_regclass('public.app_ai_feedback')) and a.attnum>0 and not a.attisdropped
union all select 'constraint',conrelid::regclass::text||'.'||conname,pg_get_constraintdef(oid) from pg_constraint where conrelid in (to_regclass('public.app_home_day_picks'),to_regclass('public.app_ai_feedback'))
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in (to_regclass('public.app_home_day_picks'),to_regclass('public.app_ai_feedback'))
union all select 'table RLS grants',relname,relrowsecurity::text||':'||coalesce(relacl::text,'none') from pg_class where oid in (to_regclass('public.app_home_day_picks'),to_regclass('public.app_ai_feedback'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261201170000','20261229170000')
order by 1,2;
