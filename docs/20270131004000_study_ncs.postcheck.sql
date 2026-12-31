-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음). 적용 뒤 모두 예, 되돌린 뒤에는 첫 두 줄이 아니오.
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270131004000' and name='study_ncs')=1 then '예' else '아니오' end as value
union all select 'topic check accepts history, speaking and ncs',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_study') and conname='app_study_key_check' and contype='c' and convalidated
  and pg_get_constraintdef(oid) like '%''history''%' and pg_get_constraintdef(oid) like '%''speaking''%' and pg_get_constraintdef(oid) like '%''ncs''%' and pg_get_constraintdef(oid) like '%^[a-z0-9][a-z0-9-]{0,39}$%')=1 then '예' else '아니오' end
union all select 'RLS on, two policies',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_study')) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_study'))=2 then '예' else '아니오' end
union all select 'no anon or service_role privilege, no delete',case when not has_any_column_privilege('anon',to_regclass('public.app_study'),'select,insert,update,references')
  and not has_any_column_privilege('service_role',to_regclass('public.app_study'),'select,insert,update,references') and not has_table_privilege('authenticated',to_regclass('public.app_study'),'delete') then '예' else '아니오' end;
