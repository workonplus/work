-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 행 없음).
-- expect: new migration absent = 예
-- expect: earlier library migrations applied = 예
-- expect: settings table rls on = 예
-- expect: anon cannot read settings = 예
-- expect: new column absent = 예
-- expect: settings grants = 기록
-- expect: settings policies hash = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270130000000') then '예' else '아니오' end as value
union all select 'earlier library migrations applied',case when (select count(*) from supabase_migrations.schema_migrations where version in ('20261211010000','20261227020000'))=2 then '예' else '아니오' end
union all select 'settings table rls on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_drive_settings')) then '예' else '아니오' end
union all select 'anon cannot read settings',case when not has_table_privilege('anon','public.app_drive_settings','select') then '예' else '아니오' end
union all select 'new column absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_drive_settings') and not attisdropped and attname='library_drive_state') then '예' else '아니오' end
union all select 'settings grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_drive_settings'))
union all select 'settings policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_drive_settings'));
