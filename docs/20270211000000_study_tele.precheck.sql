-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270211000000') then '예' else '아니오' end as value
union all select 'study plant migration recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20270209000000' and name='study_plant')=1 then '예' else '아니오' end
union all select 'topic check is the previous shape',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_study') and conname='app_study_key_check' and contype='c' and convalidated
  and pg_get_constraintdef(oid) like '%''history''%' and pg_get_constraintdef(oid) like '%''speaking''%' and pg_get_constraintdef(oid) like '%^[a-z0-9][a-z0-9-]{0,39}$%' and pg_get_constraintdef(oid) like '%''ncs''%' and pg_get_constraintdef(oid) like '%''plant''%' and pg_get_constraintdef(oid) not like '%''tele''%')=1 then '예' else '아니오' end
union all select 'RLS on, two policies',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_study')) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_study'))=2 then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
