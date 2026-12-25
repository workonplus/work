-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229100000') then '예' else '아니오' end as value
union all select 'occasions applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261226160000' and name='occasions')=1 then '예' else '아니오' end
union all select 'date check asks lunar rows to be yearly',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_occasions') and conname='app_occasions_date_check' and contype='c' and convalidated and pg_get_constraintdef(oid) ~ 'AND yearly\)') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
