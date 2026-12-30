-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 행 없음). 권한·정책 값은 적용 전과 같아야 한다.
-- expect: history row = 예
-- expect: new column nullable jsonb = 예
-- expect: state check present = 예
-- expect: anon cannot read settings = 예
-- expect: settings grants = 기록
-- expect: settings policies hash = 기록
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270130000000' and name='library_drive_state')=1 then '예' else '아니오' end as value
union all select 'new column nullable jsonb',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_drive_settings') and not attisdropped and attname='library_drive_state' and atttypid='jsonb'::regtype and not attnotnull)=1 then '예' else '아니오' end
union all select 'state check present',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_drive_settings') and conname='app_drive_settings_library_drive_state_check' and contype='c' and convalidated)=1 then '예' else '아니오' end
union all select 'anon cannot read settings',case when not has_table_privilege('anon','public.app_drive_settings','select') then '예' else '아니오' end
union all select 'settings grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_drive_settings'))
union all select 'settings policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_drive_settings'));
